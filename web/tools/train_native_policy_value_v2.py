"""Isolated static-data C trainer. Does not generate or qualify native labels.

The supervisor and an independent data preparer must bind and verify the
producer evidence. Runtime/strength admission is deliberately out of scope.
"""
import base64
import errno
import hashlib
import io
import json
import math
import os
import platform
import socket
import sys
import time
import uuid
from pathlib import Path

os.environ.setdefault('CUBLAS_WORKSPACE_CONFIG', ':4096:8')
import torch
import native_policy_value_core_v1 as core
import native_pv_v8_evidence_v2 as v8_evidence

SCHEMA = 'lifeline-native-relation-policy-value-trained-v1'
SEARCH_KIND = 'native_search_policy-v1'
BASE_KINDS = ('native_terminal_value', 'native_immediate_win_proof-v1')


class LeaseBusy(OSError):
    """An OS-owned run-root lease is already held or unavailable."""


class TransientCheckpointIOError(OSError):
    """A bounded Windows atomic-replace retry budget was exhausted."""


def check(ok, message):
    if not ok:
        raise ValueError(message)


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def hash_bytes(raw):
    return hashlib.sha256(raw).hexdigest()


def validate_targets(row):
    observation = row['observation']
    policy_mask, value_mask = row['policy_mask'], row['value_mask']
    check(type(policy_mask) is bool and type(value_mask) is bool and (policy_mask or value_mask), 'Invalid target masks')
    target, legal = row.get('policy_target'), observation.get('legal')
    if policy_mask:
        check(isinstance(target, list) and isinstance(legal, list) and len(target) == len(legal)
              and all(finite(x) and x >= 0 for x in target)
              and all(allowed or x == 0 for x, allowed in zip(target, legal))
              and abs(sum(target) - 1) <= 1e-6, 'Invalid policy target')
    else:
        check(target is None, 'Disabled policy target must be null')
    value = row.get('value_target')
    if value_mask:
        check(finite(value) and -1 <= value <= 1, 'Invalid actor value target')
    else:
        check(value is None, 'Disabled value target must be null')
    kind = row.get('target_kind')
    if kind == 'native_terminal_value':
        check(not policy_mask and value_mask and type(value) is int and value in (-1, 0, 1), 'Invalid terminal-value kind')
    elif kind == 'native_immediate_win_proof-v1':
        check(policy_mask and value_mask and type(value) is int and value == 1, 'Invalid immediate-win kind')
    elif kind == SEARCH_KIND:
        check(policy_mask and (not value_mask or type(value) is int and value in (-1, 0, 1)),
              'Invalid search policy/value kind')
    else:
        raise ValueError('Unsupported/unqualified target kind')


def batch_loss(model, rows, device, size, mode, policy_weight, value_weight, allow_empty=False):
    check(rows and mode in ('head_only', 'joint'), 'Invalid batch or mode')
    for row in rows:
        validate_targets(row)
    items = [core.encoded_tensors(row['observation'], size, device) for row in rows]
    nodes, adjacency, actions, legal = (torch.cat([item[k] for item in items], dim=0) for k in range(4))
    logits, values = model(nodes, adjacency, actions)
    check(bool(torch.isfinite(logits).all()) and bool(torch.isfinite(values).all()), 'Nonfinite output')
    p_indices = [i for i, row in enumerate(rows) if row['policy_mask']]
    v_indices = [i for i, row in enumerate(rows) if row['value_mask']]
    check(allow_empty or mode != 'head_only' or v_indices, 'Head-only batch needs a value target')
    policy_loss = value_loss = None
    if p_indices:
        selected_logits, selected_legal = logits[p_indices], legal[p_indices]
        target = torch.tensor([rows[i]['policy_target'] for i in p_indices], dtype=torch.float32, device=device)
        logs = torch.log_softmax(selected_logits.masked_fill(~selected_legal, -torch.inf), dim=1)
        policy_loss = -(target * logs.masked_fill(~selected_legal, 0)).sum(dim=1).mean()
    if v_indices:
        target = torch.tensor([rows[i]['value_target'] for i in v_indices], dtype=torch.float32, device=device)
        value_loss = (values[v_indices] - target).square().mean()
    terms = []
    if mode == 'joint' and policy_loss is not None and policy_weight > 0:
        terms.append(policy_weight * policy_loss)
    if value_loss is not None and value_weight > 0:
        terms.append(value_weight * value_loss)
    check(terms or allow_empty, 'Batch has no positively weighted trainable objective')
    total = sum(terms) if terms else None
    check(total is None or bool(torch.isfinite(total)), 'Nonfinite masked loss')
    return total, {'policy_count': len(p_indices), 'value_count': len(v_indices),
                   'policy_loss': None if policy_loss is None else float(policy_loss.detach().cpu()),
                   'value_loss': None if value_loss is None else float(value_loss.detach().cpu())}


REPO = Path(__file__).resolve().parents[2]
HEX = set('0123456789abcdef')
SOURCE_REQUIRED = ('web/tools/train_native_policy_value_v2.py', 'web/tools/native_pv_v8_evidence_v2.py', 'web/tools/train_native_policy_value_v1.py', 'web/tools/native_policy_value_core_v1.py',
                   'web/tools/train_defensive_neural_v1.py', 'web/tools/native-policy-value-target-unit-v1.mjs',
                   'web/tools/prepare-native-policy-value-data-v1.mjs')
DOMAIN = {'playerCount': 2, 'boardShape': 'triangle', 'rulesVersion': 'territory-v3',
          'rootMode': 'classic', 'rootRulesVersion': 'root-v1', 'protectionRule': 'duel-first-unprotected-v1'}


def is_hash(value):
    return isinstance(value, str) and len(value) == 64 and all(c in HEX for c in value)


def raw_json(path):
    data = path.read_bytes()
    return data, json.loads(data.decode('utf-8', errors='strict'))


def child_path(base, name):
    check(isinstance(name, str) and name and '\\' not in name and not name.startswith('/')
          and all(part not in ('', '.', '..') for part in name.split('/')), 'Invalid relative path')
    path = (base / name).resolve(strict=True)
    check(base in path.parents and path.is_file(), 'Referenced file escaped root')
    return path


def validate_source_hashes(sources):
    check(isinstance(sources, dict) and all(key in sources for key in SOURCE_REQUIRED), 'Missing required source binding')
    for name, expected in sources.items():
        check(is_hash(expected), 'Invalid source hash')
        check(hash_bytes(child_path(REPO, name).read_bytes()) == expected, f'Source drift: {name}')


def _identity_json(value):
    # Native JS serialization order is preserved by JSON parsing. Native state
    # contains integral rule values; reject floats rather than silently claim
    # equivalence across JS/Python numeric formatting.
    def check_numbers(x):
        if isinstance(x, float):
            raise ValueError('State contains non-integral JS numeric representation')
        if isinstance(x, list):
            for item in x:
                check_numbers(item)
        elif isinstance(x, dict):
            for item in x.values():
                check_numbers(item)
    check_numbers(value)
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode('utf-8')


def sampled_kind_keys(rows):
    """Keep legacy two-key counters for datasets that have no search labels."""
    return set(BASE_KINDS) | ({SEARCH_KIND} if any(row['target_kind'] == SEARCH_KIND for row in rows) else set())


def validate_terminal_decision_selection(record, item, prepared_record, trajectory):
    """Bind optional terminal-only indices across manifest, index and units."""
    key = 'terminal_decision_indices'
    present = key in record
    check((key in item) == present and (key in prepared_record) == present,
          'Terminal selection presence mismatch')
    if not present:
        return
    indices = record[key]
    check(record.get('kind') == 'native_terminal_value' and isinstance(indices, list) and indices
          and isinstance(trajectory.get('actions'), list)
          and trajectory.get('result', {}).get('kind') == 'natural_terminal'
          and all(type(value) is int and 0 <= value <= 9007199254740991 and value < len(trajectory['actions'])
                  and (i == 0 or value > indices[i - 1]) for i, value in enumerate(indices))
          and all(isinstance(value, list) and len(value) == len(indices)
                  and all(type(n) is int and n == indices[i] for i, n in enumerate(value))
                  for value in (item[key], prepared_record[key]))
          and isinstance(record.get('states'), list) and isinstance(prepared_record.get('units'), list)
          and all(isinstance(row, dict) and type(row.get('decision_index')) is int
                  for row in record['states'] + prepared_record['units'])
          and [row.get('decision_index') for row in record['states']] == indices
          and [row.get('decision_index') for row in prepared_record['units']] == indices,
          'Invalid terminal decision selection or unit mismatch')


def validated_parent_body(parent, config):
    """Validate parent scope; weights are checked separately before loading.

    Trained C v1 stores only a dataset manifest hash, not the manifest domain.
    The caller must independently verify that parent manifest when required.
    """
    body = core.unseal(parent)
    check(isinstance(body, dict) and body.get('size') == config['size']
          and body.get('runtime_admitted') is False and isinstance(body.get('weights'), dict), 'Invalid parent candidate')
    if body.get('schema') == core.SCHEMA:
        check(body.get('status') == 'UNTRAINED_VALUE_HEAD' and body.get('value_head_trained') is False,
              'Invalid untrained parent candidate')
    else:
        parent_config = body.get('config')
        check(body.get('schema') == SCHEMA and body.get('status') == 'FIT_PENDING_STRENGTH_VERIFICATION'
              and body.get('value_head_trained') is True and isinstance(parent_config, dict)
              and type(parent_config.get('testOnly')) is bool and parent_config['testOnly'] is config['testOnly']
              and parent_config.get('size') == config['size'] and parent_config.get('mode') in ('head_only', 'joint')
              and type(body.get('step')) is int and body['step'] > 0
              and parent_config.get('totalUpdates') == body['step']
              and all(is_hash(body.get(key)) for key in ('identity', 'parent_candidate_sha256',
                      'dataset_manifest_sha256', 'prepared_index_sha256')), 'Invalid trained parent candidate')
    return body


def load_parent_candidate(parent, model, config):
    """Initialize weights only; never inherit optimizer or RNG state."""
    body = validated_parent_body(parent, config)
    if body['schema'] == core.SCHEMA:
        return core.validate_candidate(parent, model)
    state = core.state_from_weights(model, body['weights'], set(model.state_dict()))
    model.load_state_dict(state, strict=True)
    return body


def validate_search_policy(unit, decision, search_hash, action, config, game_id):
    """Validate recorded visits, not native replay or the quality of the search."""
    check(isinstance(decision, dict) and {'decision_index', 'profile', 'worker_evidence'} <= set(decision)
          and set(decision) <= {'decision_index', 'profile', 'worker_evidence', 'selection', 'transport'}
          and decision['decision_index'] == unit['decision_index'] and unit.get('search_sha256') == search_hash,
          'Search decision identity mismatch')
    profile, evidence = decision['profile'], decision['worker_evidence']
    check(isinstance(profile, dict) and profile.get('strategy') == 'native-pv-puct-v1'
          and profile.get('testOnly') is config['testOnly'] and is_hash(profile.get('candidateSha256'))
          and isinstance(evidence, dict) and evidence.get('candidateSha256') == profile['candidateSha256']
          and evidence.get('stateHash') == unit['source_state_sha256'] and evidence.get('actor') == unit['actor'],
          'Search profile, candidate, actor or state mismatch')
    search = evidence.get('search')
    check(isinstance(search, dict) and search.get('schema') == 'lifeline-native-policy-value-search-v1'
          and search.get('decision_source') == 'PUCT_APPROX_VISITS'
          and search.get('root_state_sha256') == unit['source_state_sha256']
          and search.get('root_player') == unit['actor'] and search.get('legal_mask') == unit['legal_mask']
          and search.get('test_only') is config['testOnly'] and search.get('runtime_admitted') is False,
          'Search root or legal mask mismatch')
    legal = unit['legal_mask']
    check(isinstance(legal, list) and legal and all(type(v) is bool for v in legal) and legal[-1],
          'Invalid search legal mask')
    expected_indices = [i for i, allowed in enumerate(legal) if allowed]
    roots, budget = search.get('roots'), search.get('budget')
    check(isinstance(roots, list) and len(roots) == len(expected_indices) and isinstance(budget, dict),
          'Invalid search roots or budget')
    visits = {}
    for root in roots:
        check(isinstance(root, dict) and type(root.get('index')) is int and root['index'] in expected_indices
              and root['index'] not in visits and type(root.get('visits')) is int and root['visits'] >= 1,
              'Search must visit every legal root')
        n = root['visits']
        check(all(type(root.get(k)) is int and root[k] >= 0 for k in ('network_leaves', 'terminal_leaves', 'proven_leaves'))
              and sum(root[k] for k in ('network_leaves', 'terminal_leaves', 'proven_leaves')) == n
              and finite(root.get('valueSum')) and abs(root['valueSum']) <= n + 1e-9,
              'Search root count or value mismatch')
        visits[root['index']] = n
    total = sum(visits.values())
    check(set(visits) == set(expected_indices) and budget.get('forceRootCoverage') is True
          and budget.get('rootCoverageComplete') is True
          and type(budget.get('rootLegalActions')) is int and budget['rootLegalActions'] == len(expected_indices)
          and type(budget.get('rootVisitedActions')) is int and budget['rootVisitedActions'] == len(expected_indices)
          and type(budget.get('simulations')) is int and budget['simulations'] == total
          and type(profile.get('maxSimulations')) is int and budget.get('maxSimulations') == profile['maxSimulations']
          and total <= profile['maxSimulations']
          and all(budget.get(key) == profile.get(key) and key in profile
                  for key in ('maxNodes', 'maxDepth', 'cPuct', 'priorMix'))
          and type(search.get('selected_index')) is int and search['selected_index'] in visits,
          'Search coverage or simulation mismatch')
    selected = next(root for root in roots if root['index'] == search['selected_index'])
    max_visits = max(visits.values())
    check(selected.get('action') == search['selected_action']
          and search['selected_index'] == min(i for i, n in visits.items() if n == max_visits),
          'Search selected root mismatch')
    selection = decision.get('selection')
    actual_index = search['selected_index']
    if 'selection' in decision:
        check(isinstance(selection, dict) and selection.get('schema') == 'lifeline-native-search-sampling-v1'
              and selection.get('method') == 'sha256_uint52_cdf_v1'
              and type(selection.get('run_seed')) is int and abs(selection['run_seed']) <= 9007199254740991
              and isinstance(game_id, str) and game_id and selection.get('game_id') == game_id
              and type(selection.get('decision_index')) is int and selection['decision_index'] == unit['decision_index']
              and selection.get('state_sha256') == unit['source_state_sha256'] and is_hash(selection.get('draw_sha256'))
              and type(selection.get('sampled_index')) is int and selection['sampled_index'] in visits,
              'Search sampling identity mismatch')
        actual_index = selection['sampled_index']
    actual = next(root for root in roots if root['index'] == actual_index)
    check(actual.get('action') == {'type': action.get('type'), 'point': action.get('point')},
          'Search chosen action does not match trajectory')
    target = unit.get('search_target')
    check(isinstance(target, dict) and set(target) == {'method', 'approximate', 'total_visits', 'roots'}
          and target.get('method') == 'root_visits_temperature_1' and target.get('approximate') is True
          and type(target.get('total_visits')) is int and target['total_visits'] == total
          and isinstance(target.get('roots'), list) and len(target['roots']) == len(visits)
          and all(isinstance(item, dict) and set(item) == {'index', 'visits'}
                  and type(item['index']) is int and type(item['visits']) is int for item in target['roots'])
          and len({item['index'] for item in target['roots']}) == len(visits)
          and {item['index']: item['visits'] for item in target['roots']} == visits, 'Search target provenance mismatch')
    policy = unit.get('policy_target')
    check(isinstance(policy, list) and len(policy) == len(legal)
          and all(finite(probability) and abs(probability - visits.get(i, 0) / total) <= 1e-9
                  for i, probability in enumerate(policy)), 'Search visit policy mismatch')


def validate_dataset(request, config):
    dataset = Path(request['datasetRoot']).resolve(strict=True)
    run = Path(request['runRoot']).resolve(strict=True)
    manifest_path = Path(request['manifestPath']).resolve(strict=True)
    index_path = Path(request['preparedIndexPath']).resolve(strict=True)
    check(dataset in manifest_path.parents and run in index_path.parents, 'Manifest or index outside root')
    manifest_raw, manifest = raw_json(manifest_path)
    index_raw, index = raw_json(index_path)
    check(hash_bytes(manifest_raw) == request['manifestSha256'] and hash_bytes(index_raw) == request['preparedIndexSha256'],
          'Manifest or prepared index byte hash mismatch')
    domain = {**DOMAIN, 'gridSize': config['size']}
    check(manifest.get('schema') == 'lifeline-native-policy-value-dataset-v1'
          and manifest.get('status') == 'FROZEN_DATA_NOT_TRAINED' and manifest.get('test_only') is config['testOnly']
          and manifest.get('domain') == domain, 'Invalid dataset manifest')
    check(index.get('schema') == 'lifeline-native-policy-value-prepared-index-v1'
          and index.get('status') == 'PREPARED_NOT_TRAINED' and index.get('manifest_sha256') == request['manifestSha256']
          and index.get('test_only') is config['testOnly'] and index.get('domain') == domain
          and is_hash(index.get('identity')), 'Invalid prepared index')
    check(index.get('source_hashes') == manifest.get('source_hashes')
          and all(request['sourceHashes'].get(k) == v for k, v in manifest['source_hashes'].items()), 'Target producer source mismatch')
    shared = manifest.get('shared_initial_states')
    check(isinstance(shared, list) and all(is_hash(x) for x in shared) and len(shared) == len(set(shared))
          and index.get('shared_initial_states') == shared, 'Invalid shared initial exception')
    declared, prepared = manifest.get('records'), index.get('records')
    check(isinstance(declared, list) and len(declared) > 0 and isinstance(prepared, list)
          and len(prepared) == len(declared), 'Invalid record list')
    groups, openings, trajectories, states, ids = {}, {}, {}, {}, set()
    source_configs, config_paths = v8_evidence.configs(request.get('v8SourceConfigs', []))
    rows, paths = [], {manifest_path: hash_bytes(manifest_raw), index_path: hash_bytes(index_raw), **config_paths}
    source_cache, candidate_cache = {}, {}
    for i, (record, item) in enumerate(zip(declared, prepared)):
        check(isinstance(record, dict) and isinstance(item, dict) and item.get('index') == i
              and isinstance(record.get('id'), str) and record['id'] and record['id'] not in ids
              and record.get('split') in ('train', 'validation')
              and all(isinstance(record.get(k), str) and record[k] for k in ('game_group', 'opening_group'))
              and record.get('kind') in (*BASE_KINDS, SEARCH_KIND), 'Invalid record metadata')
        ids.add(record['id'])
        for key in ('id', 'split', 'game_group', 'opening_group', 'kind'):
            check(item.get(key) == record[key], f'Prepared index {key} mismatch')
        for lookup, key in ((groups, record['game_group']), (openings, record['opening_group']),
                            (trajectories, record['trajectory']['sha256'])):
            check(key not in lookup or lookup[key] == record['split'], 'Group/trajectory spans splits')
            lookup[key] = record['split']
        trajectory_ref = record['trajectory']
        check(is_hash(trajectory_ref.get('sha256')) and item.get('trajectory_sha256') == trajectory_ref['sha256'], 'Trajectory identity mismatch')
        trajectory_path = child_path(dataset, trajectory_ref['path'])
        trajectory_raw, trajectory = raw_json(trajectory_path)
        check(hash_bytes(trajectory_raw) == trajectory_ref['sha256'], 'Trajectory byte hash mismatch')
        paths[trajectory_path] = hash_bytes(trajectory_raw)
        check(trajectory.get('schema') == 'lifeline-native-terminal-trajectory-v1'
              and all(trajectory.get('settings', {}).get(k) == v for k, v in domain.items())
              and isinstance(trajectory.get('actions'), list) and is_hash(trajectory.get('initial_state_sha256'))
              and isinstance(trajectory.get('initial_state'), dict)
              and hash_bytes(_identity_json(trajectory['initial_state'])) == trajectory['initial_state_sha256'],
              'Invalid trajectory domain')
        proof = None
        if record['kind'] == 'native_immediate_win_proof-v1':
            proof_ref = record.get('proof')
            check(isinstance(proof_ref, dict) and is_hash(proof_ref.get('sha256'))
                  and item.get('proof_sha256') == proof_ref['sha256'], 'Proof identity mismatch')
            proof_path = child_path(dataset, proof_ref['path'])
            proof_raw, proof = raw_json(proof_path)
            check(hash_bytes(proof_raw) == proof_ref['sha256']
                  and proof.get('schema') == 'lifeline-native-terminal-root-proof-v1', 'Proof byte hash or schema mismatch')
            paths[proof_path] = hash_bytes(proof_raw)
        else:
            check('proof' not in record and item.get('proof_sha256') is None, 'Unexpected terminal proof')
        search_decisions = {}
        if record['kind'] == SEARCH_KIND:
            check('web/tools/qualify-native-search-policy-v1.mjs' in request['sourceHashes'],
                  'Missing search producer source binding')
            search_ref = record.get('search')
            check(isinstance(search_ref, dict) and is_hash(search_ref.get('sha256'))
                  and item.get('search_sha256') == search_ref['sha256'], 'Search sidecar identity mismatch')
            search_path = child_path(dataset, search_ref.get('path'))
            search_raw, sidecar = raw_json(search_path)
            check(hash_bytes(search_raw) == search_ref['sha256'] and isinstance(sidecar, dict)
                  and sidecar.get('schema') == 'lifeline-native-search-policy-evidence-v1'
                  and sidecar.get('trajectory_sha256') == trajectory_ref['sha256'], 'Search sidecar byte hash or trajectory mismatch')
            paths[search_path] = hash_bytes(search_raw)
            source = sidecar.get('source')
            check(isinstance(source, dict) and all(is_hash(source.get(k)) for k in
                  ('config_sha256', 'arena_checkpoint_sha256', 'generator_source_sha256'))
                  and isinstance(trajectory.get('source'), dict)
                  and all(source[k] == trajectory['source'].get(k) for k in ('config_sha256', 'arena_checkpoint_sha256'))
                  and isinstance(source.get('search_source_hashes'), dict) and source['search_source_hashes']
                  and all(isinstance(k, str) and k and '\\' not in k and ':' not in k and not k.startswith('/')
                          and all(part not in ('', '.', '..') for part in k.split('/')) and is_hash(v)
                          for k, v in source['search_source_hashes'].items()), 'Invalid search source identity')
            decisions = sidecar.get('decisions')
            check(isinstance(decisions, list) and decisions, 'Missing search decisions')
            for decision in decisions:
                check(isinstance(decision, dict) and type(decision.get('decision_index')) is int
                      and 0 <= decision['decision_index'] < len(trajectory['actions'])
                      and decision['decision_index'] not in search_decisions, 'Invalid or duplicate search decision')
                search_decisions[decision['decision_index']] = decision
        else:
            check('search' not in record and item.get('search_sha256') is None, 'Unexpected search sidecar')
        check(item.get('path') == f'prepared/{i:08d}.json' and is_hash(item.get('sha256')),
              'Invalid prepared unit path or hash')
        unit_path = child_path(run, item['path'])
        unit_raw, prepared_record = raw_json(unit_path)
        check(hash_bytes(unit_raw) == item['sha256'], 'Prepared record bytes changed')
        paths[unit_path] = hash_bytes(unit_raw)
        check(prepared_record.get('schema') == 'lifeline-native-policy-value-prepared-record-v1'
              and prepared_record.get('identity') == index['identity'] and prepared_record.get('index') == i,
              'Prepared record identity mismatch')
        for key in ('id', 'split', 'game_group', 'opening_group', 'kind', 'trajectory_sha256', 'proof_sha256'):
            check(prepared_record.get(key) == item.get(key), f'Prepared record {key} mismatch')
        check(prepared_record.get('search_sha256') == item.get('search_sha256'), 'Prepared record search identity mismatch')
        units, declared_states = prepared_record.get('units'), record.get('states')
        check(isinstance(units, list) and isinstance(declared_states, list) and len(units) == item.get('unit_count')
              and len(units) == len(declared_states), 'Prepared row count mismatch')
        validate_terminal_decision_selection(record, item, prepared_record, trajectory)
        previous = -1
        for unit, expected in zip(units, declared_states):
            step, state_hash, actor = unit.get('decision_index'), unit.get('source_state_sha256'), unit.get('actor')
            check(type(step) is int and step > previous and is_hash(state_hash) and actor in ('BLACK', 'WHITE')
                  and expected == {'decision_index': step, 'source_state_sha256': state_hash, 'actor': actor},
                  'Declared decision identity mismatch')
            previous = step
            state = unit.get('state')
            check(isinstance(state, dict) and state.get('currentPlayer') == actor
                  and hash_bytes(_identity_json(state)) == state_hash
                  and unit.get('legal_mask') == unit.get('observation', {}).get('legal')
                  and unit.get('target_kind') == record['kind'] and unit.get('test_only') is config['testOnly']
                  and unit.get('runtime_admitted') is False and unit.get('trajectory_sha256') == trajectory_ref['sha256'],
                  'Prepared state or source identity mismatch')
            check(step <= len(trajectory['actions']), 'Decision index outside trajectory')
            if step == 0:
                check(state_hash == trajectory['initial_state_sha256'], 'Genesis hash mismatch')
            if step < len(trajectory['actions']):
                action = trajectory['actions'][step]
                check(action.get('before_sha256') == state_hash and action.get('actor') == actor,
                      'Trajectory decision mismatch')
            else:
                check(record['kind'] == 'native_immediate_win_proof-v1'
                      and trajectory.get('result', {}).get('final_state_sha256') == state_hash,
                      'Prefix endpoint mismatch')
            if record['kind'] == 'native_terminal_value' or (record['kind'] == SEARCH_KIND
                    and trajectory.get('result', {}).get('kind') == 'natural_terminal'):
                result = trajectory.get('result', {})
                leaders, area = result.get('leaders'), result.get('area')
                check(result.get('kind') == 'natural_terminal' and isinstance(leaders, list)
                      and len(leaders) in (1, 2) and len(set(leaders)) == len(leaders)
                      and all(p in ('BLACK', 'WHITE') for p in leaders)
                      and isinstance(area, dict) and set(area) == {'BLACK', 'WHITE'}
                      and all(type(v) is int and v >= 0 for v in area.values())
                      and leaders == [p for p in ('BLACK', 'WHITE') if area[p] == max(area.values())],
                      'Invalid terminal metadata')
                value = 0 if len(leaders) == 2 else 1 if leaders[0] == actor else -1
                check(unit.get('value_mask') is True and unit.get('value_target') == value, 'Terminal actor value mismatch')
            elif record['kind'] == 'native_immediate_win_proof-v1':
                check(unit.get('proof_sha256') == record['proof']['sha256']
                      and proof.get('root_state_sha256') == state_hash and proof.get('root_player') == actor
                      and proof.get('legal_mask') == unit['legal_mask'], 'Proof source mismatch')
                wins = [entry['index'] for entry in proof.get('roots', [])
                        if entry.get('status') == 'TERMINAL' and entry.get('value') == 1 and entry.get('winner') == actor]
                check(wins and len(wins) == len(set(wins)), 'No unique declared winning roots')
                target = unit.get('policy_target')
                check(isinstance(target, list) and len(target) == len(unit['legal_mask'])
                      and all(type(idx) is int and 0 <= idx < len(target) and unit['legal_mask'][idx] for idx in wins)
                      and all(abs(x - (1 / len(wins) if j in wins else 0)) <= 1e-6 for j, x in enumerate(target)),
                      'Immediate proof target mismatch')
            elif record['kind'] == SEARCH_KIND:
                check(unit.get('value_mask') is False and unit.get('value_target') is None,
                      'Nonterminal search unit must not claim a value target')
            if record['kind'] == SEARCH_KIND:
                check(unit.get('proof_sha256') is None and unit.get('search_source_claims', source) == source
                      and step < len(trajectory['actions']) and step in search_decisions,
                      'Missing search decision or unexpected proof')
                decision = search_decisions[step]
                is_v8 = trajectory.get('source', {}).get('generator') == 'native_arena_search_converter_v8'
                check(('transport' in decision) == is_v8, 'Transport provenance/generator mismatch')
                if is_v8:
                    v8_evidence.validate(unit, decision, trajectory['actions'][step], config, trajectory,
                                         source, source_configs, paths, source_cache, candidate_cache)
                validate_search_policy(unit, decision, record['search']['sha256'],
                                       trajectory['actions'][step], config, trajectory.get('game_id'))
            else:
                check(unit.get('search_sha256') is None and unit.get('search_target') is None,
                      'Unexpected search data in non-search unit')
            validate_targets(unit)
            # Validate every prepared observation at the Python boundary, not
            # only rows later chosen by a random minibatch.
            core.encoded_tensors(unit['observation'], config['size'], torch.device('cpu'))
            identity = hash_bytes(core.canonical(state))
            genesis = state_hash in shared and step == 0 and state_hash == trajectory['initial_state_sha256']
            prior = states.get(identity)
            if prior is None:
                prior = {'splits': set(), 'shareable': genesis, 'by_split': {'train': 0, 'validation': 0}, 'rows': []}
                states[identity] = prior
            else:
                if len(prior['splits']) > 1 or record['split'] not in prior['splits']:
                    check(genesis and prior['shareable'], 'Cross-split state outside shared genesis exception')
                prior['shareable'] = prior['shareable'] and genesis
            prior['splits'].add(record['split'])
            prior['by_split'][record['split']] += 1
            row = {**unit, 'split': record['split'], 'record_id': record['id'], 'shared_genesis': False}
            prior['rows'].append(row)
            rows.append(row)
    shared_states = [item for item in states.values() if len(item['splits']) > 1]
    for item in shared_states:
        for row in item['rows']:
            row['shared_genesis'] = True
    val_count = sum(item['by_split']['validation'] for item in states.values())
    shared_val = sum(item['by_split']['validation'] for item in shared_states)
    audit = index.get('split_audit')
    check(isinstance(audit, dict) and audit.get('shared_genesis_cross_split_states') == len(shared_states)
          and audit.get('shared_genesis_cross_split_units') == sum(len(item['rows']) for item in shared_states)
          and audit.get('validation_units') == val_count and audit.get('shared_genesis_validation_units') == shared_val
          and audit.get('shared_genesis_validation_fraction') == (shared_val / val_count if val_count else None)
          and audit.get('same_split_duplicate_units') == sum(max(0, item['by_split']['train'] - 1)
              + max(0, item['by_split']['validation'] - 1) for item in states.values()), 'Split audit mismatch')
    train = [row for row in rows if row['split'] == 'train']
    validation = [row for row in rows if row['split'] == 'validation']
    check(train and validation and any(not row['shared_genesis'] for row in validation),
          'Train and nonshared validation rows are required')
    return index, rows, paths


def atomic(path, data):
    tmp = path.with_name(path.name + '.' + uuid.uuid4().hex + '.tmp')
    with tmp.open('xb') as file:
        file.write(data)
        file.flush()
        os.fsync(file.fileno())
    # Windows readers can briefly block replacement without FILE_SHARE_DELETE.
    # Reuse the fully fsynced temp; do not remove evidence after exhaustion.
    for attempt in range(8):
        try:
            os.replace(tmp, path)
            return
        except OSError as exc:
            if os.name != 'nt' or getattr(exc, 'winerror', None) not in (5, 32, 33):
                raise
            if attempt == 7:
                raise TransientCheckpointIOError(f'Atomic replace retry limit: {path}; preserved {tmp}') from exc
            time.sleep(.01 * (attempt + 1))


def sealed_bytes(body):
    return core.canonical(core.seal(body))


def read_sealed(path):
    _, obj = raw_json(path)
    return core.unseal(obj)


def progress_bytes(body):
    return core.canonical({**body, 'integrity': hash_bytes(core.canonical(body))})


def read_progress(path):
    _, obj = raw_json(path)
    check(isinstance(obj, dict) and 'integrity' in obj, 'Missing progress seal')
    integrity = obj.pop('integrity')
    check(integrity == hash_bytes(core.canonical(obj)), 'Progress seal mismatch')
    return obj


def validate_config(config):
    keys = {'testOnly', 'size', 'mode', 'device', 'seed', 'batchSize', 'learningRate',
            'policyWeight', 'valueWeight', 'totalUpdates', 'absoluteDeadlineEpochMs'}
    check(isinstance(config, dict) and set(config) == keys and type(config['testOnly']) is bool
          and type(config['size']) is int and config['size'] == (5 if config['testOnly'] else 11)
          and config['mode'] in ('head_only', 'joint') and config['device'] in ('cpu', 'cuda')
          and type(config['seed']) is int and 0 <= config['seed'] <= 2147483646
          and type(config['batchSize']) is int and 1 <= config['batchSize'] <= 256
          and finite(config['learningRate']) and 0 < config['learningRate'] <= 1
          and finite(config['policyWeight']) and config['policyWeight'] >= 0
          and finite(config['valueWeight']) and config['valueWeight'] >= 0
          and (config['policyWeight'] > 0 or config['valueWeight'] > 0)
          and config['valueWeight'] > 0
          and type(config['totalUpdates']) is int and config['totalUpdates'] > 0
          and type(config['absoluteDeadlineEpochMs']) is int and config['absoluteDeadlineEpochMs'] > 0,
          'Invalid training configuration')


def _loss_metrics(model, rows, device, config, deadline_check):
    totals = {'rows': len(rows), 'policy_count': 0, 'value_count': 0, 'policy_sum': 0.0, 'value_sum': 0.0}
    with torch.no_grad():
        for row in rows:
            deadline_check()
            _, metric = batch_loss(model, [row], device, config['size'], config['mode'],
                                   config['policyWeight'], config['valueWeight'], allow_empty=True)
            for kind in ('policy', 'value'):
                if metric[kind + '_count']:
                    totals[kind + '_count'] += 1
                    totals[kind + '_sum'] += metric[kind + '_loss']
    return {'rows': totals['rows'], 'policy_count': totals['policy_count'], 'value_count': totals['value_count'],
            'policy_loss': totals['policy_sum'] / totals['policy_count'] if totals['policy_count'] else None,
            'value_loss': totals['value_sum'] / totals['value_count'] if totals['value_count'] else None}


def _checkpoint_payload(identity, step, model, optimizer, generator, device, update_counts):
    state = {'schema': 'lifeline-native-policy-value-checkpoint-payload-v1', 'identity': identity, 'step': step,
             'model': model.state_dict(), 'optimizer': optimizer.state_dict(), 'scheduler': None, 'scaler': None,
             'cpu_rng': torch.get_rng_state(),
             'cuda_rng': torch.cuda.get_rng_state_all() if device.type == 'cuda' else [],
             'sampling_rng': generator.get_state(), 'update_counts': update_counts}
    buffer = io.BytesIO()
    torch.save(state, buffer)
    raw = buffer.getvalue()
    return {'schema': 'lifeline-native-policy-value-checkpoint-v1', 'identity': identity, 'step': step,
            'payload_sha256': hash_bytes(raw), 'payload': base64.b64encode(raw).decode('ascii')}


def _load_checkpoint(path, identity, total):
    envelope = read_sealed(path)
    check(envelope.get('schema') == 'lifeline-native-policy-value-checkpoint-v1'
          and envelope.get('identity') == identity and type(envelope.get('step')) is int
          and 0 <= envelope['step'] <= total, 'Checkpoint metadata or identity mismatch')
    raw = base64.b64decode(envelope['payload'], validate=True)
    check(hash_bytes(raw) == envelope['payload_sha256'], 'Checkpoint payload hash mismatch')
    state = torch.load(io.BytesIO(raw), map_location='cpu', weights_only=True)
    check(state.get('schema') == 'lifeline-native-policy-value-checkpoint-payload-v1'
          and state.get('identity') == identity and state.get('step') == envelope['step']
          and state.get('scheduler') is None and state.get('scaler') is None,
          'Checkpoint payload identity mismatch')
    return state


def _validate_optimizer_state(saved, optimizer, active_parameters, step):
    baseline = optimizer.state_dict()
    check(isinstance(saved, dict) and set(saved) == {'state', 'param_groups'}
          and isinstance(saved['param_groups'], list) and len(saved['param_groups']) == 1
          and isinstance(saved['state'], dict), 'Invalid optimizer state')
    group, expected = saved['param_groups'][0], baseline['param_groups'][0]
    check(set(group) == set(expected) and group['params'] == expected['params']
          and all(group[key] == expected[key] for key in expected if key != 'params'), 'Optimizer group drift')
    ids = group['params']
    check(len(ids) == len(active_parameters) and set(saved['state']).issubset(set(ids)), 'Optimizer parameter IDs mismatch')
    by_id = dict(zip(ids, active_parameters))
    for key, value in saved['state'].items():
        check(isinstance(value, dict) and set(value) == {'step', 'exp_avg', 'exp_avg_sq'}, 'Invalid Adam slots')
        counter = value['step']
        check(isinstance(counter, torch.Tensor) and counter.numel() == 1 and bool(torch.isfinite(counter).all())
              and 0 <= float(counter.item()) <= step and float(counter.item()).is_integer(), 'Invalid Adam step')
        for name in ('exp_avg', 'exp_avg_sq'):
            tensor = value[name]
            check(isinstance(tensor, torch.Tensor) and tensor.shape == by_id[key].shape
                  and bool(torch.isfinite(tensor).all()), f'Invalid Adam {name}')
            if name == 'exp_avg_sq':
                check(bool((tensor >= 0).all()), 'Negative Adam variance')


def _weight_shapes():
    shapes = {'input.weight': (64, 13), 'input.bias': (64,)}
    for layer in range(2):
        shapes[f'selfs.{layer}.weight'] = (64, 64)
        shapes[f'selfs.{layer}.bias'] = (64,)
    for layer in range(2):
        for relation in range(3):
            shapes[f'relations.{layer}.{relation}.weight'] = (64, 64)
    for name, shape in [('point1', (64, 145)), ('point2', (1, 64)), ('pass1', (64, 81)),
                        ('pass2', (1, 64)), ('value1', (64, 64)), ('value2', (1, 64))]:
        shapes[name + '.weight'] = shape
        shapes[name + '.bias'] = (shape[0],)
    return shapes


def _check_completed_readonly(cp_path, candidate_path, progress, parent, identity, immutable, index, rows, config, device):
    """Validate a committed COMPLETE run without optimizer construction or writes."""
    check(progress.get('schema') == 'lifeline-native-policy-value-progress-v1'
          and progress.get('identity') == index['identity'] and progress.get('stage') == 'train'
          and progress.get('status') == 'COMPLETE' and progress.get('training_identity') == identity
          and progress.get('completed_updates') == config['totalUpdates'] == progress.get('total_updates')
          and progress.get('completed_samples') == len(index['records']) == progress.get('total_samples')
          and progress.get('progress_units') == len(index['records']) + config['totalUpdates']
          and progress.get('training_rows') == len(rows)
          and progress.get('train_rows') == sum(r['split'] == 'train' for r in rows)
          and progress.get('validation_rows') == sum(r['split'] == 'validation' for r in rows), 'Complete progress mismatch')
    check(cp_path.exists() and candidate_path.exists(), 'Completed run is missing committed evidence')
    state = _load_checkpoint(cp_path, identity, config['totalUpdates'])
    check(state['step'] == config['totalUpdates'], 'Completed checkpoint step mismatch')
    counts = state.get('update_counts')
    check(isinstance(counts, dict) and set(counts) == {'value_updates', 'policy_updates', 'sampled_by_kind'}
          and type(counts['value_updates']) is int and 0 < counts['value_updates'] <= state['step']
          and type(counts['policy_updates']) is int and 0 <= counts['policy_updates'] <= state['step']
          and isinstance(counts['sampled_by_kind'], dict)
          and set(counts['sampled_by_kind']) == sampled_kind_keys(rows)
          and all(type(v) is int and v >= 0 for v in counts['sampled_by_kind'].values())
          and sum(counts['sampled_by_kind'].values()) == state['step'] * config['batchSize'], 'Invalid complete update counters')
    if config['mode'] == 'head_only':
        check(counts['policy_updates'] == 0, 'Head-only run claims policy updates')
    shapes = _weight_shapes()
    model = state.get('model')
    check(isinstance(model, dict) and set(model) == set(shapes), 'Completed model key mismatch')
    for name, shape in shapes.items():
        tensor = model[name]
        check(isinstance(tensor, torch.Tensor) and tensor.dtype == torch.float32 and tuple(tensor.shape) == shape
              and bool(torch.isfinite(tensor).all()), f'Invalid completed model tensor: {name}')
    parent_body = validated_parent_body(parent, config)
    check(set(parent_body['weights']) == set(shapes), 'Invalid parent candidate weights')
    parent_tensors = {}
    for name, shape in shapes.items():
        tensor = torch.tensor(parent_body['weights'][name], dtype=torch.float32)
        check(tuple(tensor.shape) == shape and bool(torch.isfinite(tensor).all())
              and tensor.tolist() == parent_body['weights'][name], f'Invalid parent tensor: {name}')
        parent_tensors[name] = tensor
    if parent_body['schema'] == core.SCHEMA:
        check(bool(torch.count_nonzero(parent_tensors['value2.weight']) == 0)
              and bool(torch.count_nonzero(parent_tensors['value2.bias']) == 0), 'Parent value head not neutral')
    if config['mode'] == 'head_only':
        check(all(torch.equal(model[name], parent_tensors[name]) for name in set(shapes) - core.VALUE_KEYS),
              'Completed head-only policy differs from parent')
    saved = state.get('optimizer')
    check(isinstance(saved, dict) and set(saved) == {'state', 'param_groups'}
          and isinstance(saved['param_groups'], list) and len(saved['param_groups']) == 1
          and isinstance(saved['state'], dict), 'Invalid completed optimizer')
    group = saved['param_groups'][0]
    names = list(shapes) if config['mode'] == 'joint' else [name for name in shapes if name in core.VALUE_KEYS]
    check(group.get('params') == list(range(len(names))) and group.get('lr') == config['learningRate']
          and tuple(group.get('betas', ())) == (0.9, 0.999) and group.get('eps') == 1e-8
          and group.get('weight_decay') == 0 and group.get('amsgrad') is False
          and group.get('maximize') is False and group.get('capturable') is False
          and group.get('differentiable') is False and group.get('foreach') is None and group.get('fused') is None
          and set(saved['state']).issubset(set(range(len(names)))), 'Completed Adam parameter group mismatch')
    for key, slots in saved['state'].items():
        check(isinstance(slots, dict) and set(slots) == {'step', 'exp_avg', 'exp_avg_sq'}, 'Invalid completed Adam slots')
        counter = slots['step']
        check(isinstance(counter, torch.Tensor) and counter.numel() == 1 and bool(torch.isfinite(counter).all())
              and 0 <= float(counter.item()) <= state['step'] and float(counter.item()).is_integer(), 'Invalid Adam step')
        for field in ('exp_avg', 'exp_avg_sq'):
            tensor = slots[field]
            check(isinstance(tensor, torch.Tensor) and tensor.dtype == torch.float32
                  and tuple(tensor.shape) == shapes[names[key]] and bool(torch.isfinite(tensor).all())
                  and (field != 'exp_avg_sq' or bool((tensor >= 0).all())), 'Invalid completed Adam moment')
    for key in ('cpu_rng', 'sampling_rng'):
        rng = state.get(key)
        check(isinstance(rng, torch.Tensor) and rng.dtype == torch.uint8 and rng.device.type == 'cpu', 'Invalid CPU RNG')
        torch.Generator(device='cpu').set_state(rng)
    cuda_rng = state.get('cuda_rng')
    check(isinstance(cuda_rng, list) and len(cuda_rng) == (torch.cuda.device_count() if device.type == 'cuda' else 0),
          'Invalid CUDA RNG count')
    for i, rng in enumerate(cuda_rng):
        check(isinstance(rng, torch.Tensor) and rng.dtype == torch.uint8 and rng.device.type == 'cpu', 'Invalid CUDA RNG')
        torch.Generator(device=f'cuda:{i}').set_state(rng)
    candidate = read_sealed(candidate_path)
    check(candidate.get('schema') == SCHEMA and candidate.get('status') == 'FIT_PENDING_STRENGTH_VERIFICATION'
          and candidate.get('runtime_admitted') is False and candidate.get('value_head_trained') is True
          and candidate.get('size') == config['size'] and candidate.get('step') == state['step']
          and candidate.get('identity') == identity and candidate.get('config') == config
          and candidate.get('environment') == immutable['environment']
          and candidate.get('parent_candidate_sha256') == immutable['parent_candidate_sha256']
          and candidate.get('dataset_manifest_sha256') == immutable['manifest_sha256']
          and candidate.get('prepared_index_sha256') == immutable['prepared_index_sha256']
          and candidate.get('update_counts') == counts and isinstance(candidate.get('weights'), dict)
          and set(candidate['weights']) == set(shapes)
          and all(candidate['weights'][name] == model[name].tolist() for name in shapes),
          'Completed candidate identity or tensor mismatch')
    validation = candidate.get('validation')
    check(candidate.get('primary_validation') == 'excluding_shared_genesis'
          and isinstance(validation, dict)
          and set(validation) == {'overall', 'excluding_shared_genesis', 'shared_genesis'},
          'Completed validation metadata mismatch')
    val = [row for row in rows if row['split'] == 'validation']
    subsets = {'overall': val, 'excluding_shared_genesis': [row for row in val if not row['shared_genesis']],
               'shared_genesis': [row for row in val if row['shared_genesis']]}
    for name, subset in subsets.items():
        metric = validation[name]
        check(isinstance(metric, dict) and set(metric) == {'rows', 'policy_count', 'value_count', 'policy_loss', 'value_loss'}
              and metric['rows'] == len(subset), 'Completed validation row mismatch')
        for kind in ('policy', 'value'):
            count = sum(bool(row[kind + '_mask']) for row in subset)
            loss = metric[kind + '_loss']
            check(metric[kind + '_count'] == count
                  and (loss is None if count == 0 else finite(loss) and loss >= 0),
                  'Completed validation metric mismatch')
    drift = candidate.get('anchor_policy_logit_max_drift')
    check(finite(drift) and drift >= 0 and (config['mode'] != 'head_only' or drift == 0),
          'Completed policy drift mismatch')


def _run_locked(request, *, fault=None):
    started = time.monotonic()
    required = {'schema', 'runRoot', 'datasetRoot', 'manifestPath', 'manifestSha256', 'preparedIndexPath',
                'preparedIndexSha256', 'parentCandidatePath', 'parentCandidateSha256', 'sourceHashes',
                'config', 'resume', 'maxNewUpdates', 'maxSeconds', 'v8SourceConfigs'}
    check(isinstance(request, dict) and set(request) == required
          and request['schema'] == 'lifeline-native-policy-value-train-request-v1'
          and type(request['resume']) is bool and type(request['maxNewUpdates']) is int and request['maxNewUpdates'] >= 0
          and finite(request['maxSeconds']) and request['maxSeconds'] >= 0
          and all(Path(request[key]).is_absolute() for key in ('runRoot', 'datasetRoot', 'manifestPath',
              'preparedIndexPath', 'parentCandidatePath'))
          and all(is_hash(request[key]) for key in ('manifestSha256', 'preparedIndexSha256', 'parentCandidateSha256')),
          'Invalid training request')
    config = request['config']
    validate_config(config)
    check(fault is None or config['testOnly'] and fault in ('after_initial_checkpoint', 'after_step_before_checkpoint',
          'after_step_checkpoint_before_progress', 'after_candidate_before_progress'), 'Fault injection is test-only')
    run_root = Path(request['runRoot']).resolve(strict=True)
    scratch = (REPO / 'working/tmp').resolve(strict=True)
    artifacts = (REPO / 'working/local_artifacts').resolve(strict=True)
    check((scratch in run_root.parents or artifacts in run_root.parents) and run_root.is_dir(), 'Run root outside local artifacts')
    validate_source_hashes(request['sourceHashes'])
    index, rows, data_paths = validate_dataset(request, config)
    parent_path = Path(request['parentCandidatePath']).resolve(strict=True)
    parent_raw, parent = raw_json(parent_path)
    check(hash_bytes(parent_raw) == request['parentCandidateSha256'], 'Parent candidate bytes changed')
    data_paths[parent_path] = hash_bytes(parent_raw)
    device = core.device_for(config['device'])
    environment = {'python': platform.python_version(), 'torch': str(torch.__version__), 'cuda': torch.version.cuda,
                   'device': str(device), 'gpu': torch.cuda.get_device_name(device) if device.type == 'cuda' else None,
                   'cudnn': torch.backends.cudnn.version(), 'cublas_workspace_config': os.environ['CUBLAS_WORKSPACE_CONFIG'],
                   'python_executable_sha256': hash_bytes(Path(sys.executable).read_bytes())}
    immutable = {'schema': request['schema'], 'config': config, 'manifest_sha256': request['manifestSha256'],
                 'prepared_index_sha256': request['preparedIndexSha256'], 'parent_candidate_sha256': request['parentCandidateSha256'],
                 'source_hashes': request['sourceHashes'], 'v8_source_configs': request['v8SourceConfigs'], 'environment': environment}
    identity = hash_bytes(core.canonical(immutable))
    train = [r for r in rows if r['split'] == 'train']
    val = [r for r in rows if r['split'] == 'validation']
    usable = [r for r in train if (config['mode'] == 'joint' and config['policyWeight'] > 0 and r['policy_mask'])
              or (config['valueWeight'] > 0 and r['value_mask'])]
    check(usable, 'No eligible training rows for mode and weights')
    records = len(index['records'])
    cp_path, progress_path, candidate_path = (run_root / name for name in
        ('native-pv-checkpoint.json', 'progress.json', 'candidate.json'))
    progress = read_progress(progress_path) if progress_path.exists() else None
    if progress is not None and progress.get('status') == 'COMPLETE':
        evidence_paths = (cp_path, progress_path, candidate_path)
        evidence_hashes = {path: hash_bytes(path.read_bytes()) for path in evidence_paths}
        check(read_progress(progress_path) == progress, 'Completed progress changed during validation')
        _check_completed_readonly(cp_path, candidate_path, progress, parent, identity, immutable, index, rows, config, device)
        validate_source_hashes(request['sourceHashes'])
        for path, expected in data_paths.items():
            check(hash_bytes(path.read_bytes()) == expected, f'Input drift: {path}')
        for path, expected in evidence_hashes.items():
            check(hash_bytes(path.read_bytes()) == expected, f'Completed evidence drift: {path}')
        return 0
    # A completed run can be inspected after the deadline; no incomplete run
    # may initialize or mutate a training checkpoint beyond its frozen budget.
    check(config['testOnly'] or (os.environ.get('LIFELINE_SUPERVISOR_ATTEMPT', '').isdigit()
          and int(os.environ['LIFELINE_SUPERVISOR_ATTEMPT']) > 0),
          'Non-test runs require supervised worker launch; env marker alone is not a supervision proof')
    if time.time() * 1000 >= config['absoluteDeadlineEpochMs']:
        return 75
    torch.manual_seed(config['seed'])
    if device.type == 'cuda':
        torch.cuda.manual_seed_all(config['seed'])
    torch.use_deterministic_algorithms(True)
    model = core.NativePolicyValue()
    parent_body = load_parent_candidate(parent, model, config)
    model.to(device)
    params = dict(model.named_parameters())
    policy_keys = set(params) - core.VALUE_KEYS
    check(len(policy_keys) == 20 and len(core.VALUE_KEYS) == 4, 'Unexpected tensor set')
    reference_weights = {name: params[name].detach().cpu().clone() for name in policy_keys}
    if config['mode'] == 'head_only':
        for name, param in params.items():
            param.requires_grad_(name in core.VALUE_KEYS)
    active_parameters = [p for p in params.values() if p.requires_grad]
    optimizer = torch.optim.Adam(active_parameters, lr=config['learningRate'])
    generator = torch.Generator(device='cpu').manual_seed(config['seed'] + 1)
    step = 0
    sampled_kinds = sampled_kind_keys(rows)
    update_counts = {'value_updates': 0, 'policy_updates': 0,
                     'sampled_by_kind': {kind: 0 for kind in BASE_KINDS}}
    if SEARCH_KIND in sampled_kinds:
        update_counts['sampled_by_kind'][SEARCH_KIND] = 0
    if cp_path.exists():
        check(request['resume'], 'Existing checkpoint requires explicit resume')
        state = _load_checkpoint(cp_path, identity, config['totalUpdates'])
        model.load_state_dict(state['model'], strict=True)
        check(all(bool(torch.isfinite(p).all()) for p in model.parameters()), 'Nonfinite checkpoint model')
        _validate_optimizer_state(state['optimizer'], optimizer, active_parameters, state['step'])
        optimizer.load_state_dict(state['optimizer'])
        torch.set_rng_state(state['cpu_rng'])
        if device.type == 'cuda':
            torch.cuda.set_rng_state_all(state['cuda_rng'])
        else:
            check(state['cuda_rng'] == [], 'Unexpected CUDA RNG in CPU checkpoint')
        generator.set_state(state['sampling_rng'])
        step = state['step']
        update_counts = state['update_counts']
        check(isinstance(update_counts, dict) and set(update_counts) == {'value_updates', 'policy_updates', 'sampled_by_kind'}
              and all(type(update_counts[key]) is int and 0 <= update_counts[key] <= step for key in ('value_updates', 'policy_updates'))
              and isinstance(update_counts['sampled_by_kind'], dict)
              and set(update_counts['sampled_by_kind']) == sampled_kinds
              and all(type(v) is int and v >= 0 for v in update_counts['sampled_by_kind'].values())
              and sum(update_counts['sampled_by_kind'].values()) == step * config['batchSize'], 'Invalid update counters')
    else:
        check(not candidate_path.exists(), 'Candidate exists without checkpoint')
    if progress is None:
        check(step == 0, 'Missing progress after committed updates')
    else:
        check(progress.get('schema') == 'lifeline-native-policy-value-progress-v1'
              and progress.get('identity') == index['identity']
              and progress.get('stage') in ('prepare', 'train')
              and progress.get('status') in ('RUNNING', 'YIELDED', 'PAUSED', 'STOPPED', 'COMPLETE')
              and progress.get('total_samples') == records and progress.get('completed_samples') == records
              and progress.get('total_updates') == config['totalUpdates']
              and type(progress.get('completed_updates')) is int and 0 <= progress['completed_updates'] <= step
              and step - progress['completed_updates'] <= 1
              and progress.get('progress_units') == records + progress['completed_updates'], 'Progress mismatch')
        check(progress['status'] not in ('PAUSED', 'STOPPED') or request['resume'],
              'Paused/stopped progress requires explicit resume')
        check(progress['stage'] != 'train' or progress['status'] != 'COMPLETE' or step == config['totalUpdates'],
              'Complete progress without completed checkpoint')
        check(progress['stage'] != 'train' or progress['status'] != 'COMPLETE' or candidate_path.exists(),
              'Complete progress without committed candidate')
        if progress['stage'] == 'prepare':
            check(progress['completed_updates'] == 0 and not progress.get('training_identity') and step == 0,
                  'Invalid prepare-to-train transition')
        else:
            check(cp_path.exists() and progress.get('training_identity') == identity
                  and progress.get('training_rows') == len(rows) and progress.get('train_rows') == len(train)
                  and progress.get('validation_rows') == len(val), 'Training progress identity mismatch')
    def check_inputs():
        validate_source_hashes(request['sourceHashes'])
        for path, expected in data_paths.items():
            check(hash_bytes(path.read_bytes()) == expected, f'Input drift: {path}')
    def save(status):
        check_inputs()
        atomic(cp_path, sealed_bytes(_checkpoint_payload(identity, step, model, optimizer, generator, device, update_counts)))
        if fault == 'after_initial_checkpoint' and step == 0:
            raise RuntimeError('Injected after_initial_checkpoint')
        if fault == 'after_step_checkpoint_before_progress' and step > 0:
            raise RuntimeError('Injected after_step_checkpoint_before_progress')
        body = {'schema': 'lifeline-native-policy-value-progress-v1', 'identity': index['identity'], 'stage': 'train',
                'status': status, 'progress_units': records + step, 'completed_samples': records, 'total_samples': records,
                'completed_updates': step, 'total_updates': config['totalUpdates'], 'training_identity': identity,
                'training_rows': len(rows), 'train_rows': len(train), 'validation_rows': len(val)}
        atomic(progress_path, progress_bytes(body))
    if time.time() * 1000 >= config['absoluteDeadlineEpochMs']:
        return 75
    if time.monotonic() - started >= request['maxSeconds']:
        save('STOPPED' if (run_root / 'STOP').exists() else 'PAUSED' if (run_root / 'PAUSE').exists() else 'YIELDED')
        return 75
    # A fresh run may inherit a preparation-only progress record; a committed
    # step-zero checkpoint without progress is the only accepted missing record.
    if not cp_path.exists() or progress is None or progress.get('stage') == 'prepare' or progress['completed_updates'] < step:
        save('RUNNING')
    start, new_updates = started, 0
    while step < config['totalUpdates']:
        if (run_root / 'STOP').exists():
            save('STOPPED'); return 75
        if (run_root / 'PAUSE').exists():
            save('PAUSED'); return 75
        if new_updates >= request['maxNewUpdates'] or time.monotonic() - start >= request['maxSeconds'] \
                or time.time() * 1000 >= config['absoluteDeadlineEpochMs']:
            save('YIELDED'); return 75
        chosen = torch.randint(len(usable), (config['batchSize'],), generator=generator).tolist()
        batch = [usable[i] for i in chosen]
        optimizer.zero_grad(set_to_none=True)
        loss, batch_metric = batch_loss(model, batch, device, config['size'], config['mode'], config['policyWeight'], config['valueWeight'])
        loss.backward()
        check(all(p.grad is None or bool(torch.isfinite(p.grad).all()) for p in params.values()), 'Nonfinite gradient')
        optimizer.step()
        check(all(bool(torch.isfinite(p).all()) for p in params.values()), 'Nonfinite model')
        update_counts['value_updates'] += int(config['valueWeight'] > 0 and batch_metric['value_count'] > 0)
        update_counts['policy_updates'] += int(config['mode'] == 'joint' and config['policyWeight'] > 0
                                                and batch_metric['policy_count'] > 0)
        for row in batch:
            update_counts['sampled_by_kind'][row['target_kind']] += 1
        step += 1
        new_updates += 1
        if fault == 'after_step_before_checkpoint':
            raise RuntimeError('Injected after_step_before_checkpoint')
        save('RUNNING')
    if (run_root / 'STOP').exists() or (run_root / 'PAUSE').exists() \
            or time.time() * 1000 >= config['absoluteDeadlineEpochMs']:
        save('STOPPED' if (run_root / 'STOP').exists() else 'PAUSED' if (run_root / 'PAUSE').exists() else 'YIELDED')
        return 75
    check(update_counts['value_updates'] > 0, 'No value update was performed; trained value candidate cannot be exported')
    def evaluation_deadline():
        if time.time() * 1000 >= config['absoluteDeadlineEpochMs'] or time.monotonic() - start >= request['maxSeconds']:
            raise TimeoutError('Budget expired during validation')
    try:
        metrics = {'overall': _loss_metrics(model, val, device, config, evaluation_deadline),
                   'excluding_shared_genesis': _loss_metrics(model, [r for r in val if not r['shared_genesis']], device, config, evaluation_deadline),
                   'shared_genesis': _loss_metrics(model, [r for r in val if r['shared_genesis']], device, config, evaluation_deadline)}
    except TimeoutError:
        save('YIELDED')
        return 75
    check(metrics['excluding_shared_genesis']['rows'] > 0, 'No nonshared validation')
    anchor = core.encoded_tensors(train[0]['observation'], config['size'], device)
    with torch.no_grad():
        current_logits, _ = model(*anchor[:3])
        reference = core.NativePolicyValue()
        load_parent_candidate(parent, reference, config)
        reference.to(device)
        reference_logits, _ = reference(*anchor[:3])
        drift = float((current_logits - reference_logits).abs().max().cpu())
    check(math.isfinite(drift), 'Nonfinite policy drift')
    if config['mode'] == 'head_only':
        check(all(torch.equal(params[name].detach().cpu(), reference_weights[name]) for name in policy_keys),
              'Head-only changed policy parameters')
    candidate = {'schema': SCHEMA, 'status': 'FIT_PENDING_STRENGTH_VERIFICATION', 'value_head_trained': True,
                 'runtime_admitted': False, 'size': config['size'], 'identity': identity, 'config': config,
                 'environment': environment, 'parent_candidate_sha256': request['parentCandidateSha256'],
                 'dataset_manifest_sha256': request['manifestSha256'], 'prepared_index_sha256': request['preparedIndexSha256'],
                 'step': step, 'validation': metrics, 'primary_validation': 'excluding_shared_genesis',
                 'update_counts': update_counts,
                 'anchor_policy_logit_max_drift': drift,
                 'weights': {name: value.detach().cpu().tolist() for name, value in model.state_dict().items()}}
    candidate_raw = sealed_bytes(candidate)
    check_inputs()
    try:
        evaluation_deadline()
    except TimeoutError:
        save('YIELDED')
        return 75
    if candidate_path.exists():
        check(candidate_path.read_bytes() == candidate_raw, 'Existing candidate differs from completed checkpoint')
    else:
        atomic(candidate_path, candidate_raw)
    if fault == 'after_candidate_before_progress':
        raise RuntimeError('Injected after_candidate_before_progress')
    if time.time() * 1000 >= config['absoluteDeadlineEpochMs'] or time.monotonic() - start >= request['maxSeconds']:
        save('YIELDED')
        return 75
    save('COMPLETE')
    return 0


def run(request, *, fault=None):
    check(isinstance(request, dict) and isinstance(request.get('runRoot'), str)
          and Path(request['runRoot']).is_absolute(), 'Absolute run root required')
    run_root = Path(request['runRoot']).resolve(strict=True)
    name = os.path.normcase(str(run_root))
    port = 15000 + int(hash_bytes(name.encode('utf-8'))[:8], 16) % 5000
    # Same physical-root key as the preparer; OS lifetime releases it on exit.
    # A hash collision rejects work rather than permitting duplicate workers.
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as lease:
        if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            lease.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        try:
            lease.bind(('127.0.0.1', port))
        except OSError as exc:
            if exc.errno in (errno.EADDRINUSE, errno.EACCES) or getattr(exc, 'winerror', None) in (10048, 10013):
                raise LeaseBusy('Run-root lease busy or unavailable') from exc
            raise
        lease.listen(1)
        return _run_locked(request, fault=fault)


if __name__ == '__main__':
    try:
        check(len(sys.argv) == 1 or sys.argv[1:] == ['--verify-only'], 'Use no argument or --verify-only')
        payload = json.loads(sys.stdin.buffer.read().decode('utf-8', errors='strict'))
        if sys.argv[1:] == ['--verify-only']:
            validate_config(payload['config'])
            validate_source_hashes(payload['sourceHashes'])
            idx, rows, paths = validate_dataset(payload, payload['config'])
            validate_source_hashes(payload['sourceHashes'])
            for path, expected in paths.items():
                check(hash_bytes(path.read_bytes()) == expected, f'Input drift: {path}')
            print(json.dumps({'status':'VERIFIED_ONLY_NO_TRAINING','records':len(idx['records']),
                              'rows':len(rows),'v8_config_count':len(payload.get('v8SourceConfigs', []))},separators=(',',':')))
            sys.exit(0)
        code = run(payload)
        if code == 0:
            path = Path(payload['runRoot']) / 'candidate.json'
            candidate_raw = path.read_bytes()
            candidate = core.unseal(json.loads(candidate_raw.decode('utf-8', errors='strict')))
            check(candidate.get('schema') == SCHEMA and candidate.get('status') == 'FIT_PENDING_STRENGTH_VERIFICATION'
                  and candidate.get('runtime_admitted') is False and candidate.get('step') == payload['config']['totalUpdates']
                  and is_hash(candidate.get('identity')), 'Completed candidate summary mismatch')
            print(json.dumps({'status': 'COMPLETE_FIT_NOT_ADMITTED', 'candidate_sha256': hash_bytes(candidate_raw),
                              'identity': candidate['identity'], 'step': candidate['step']}, separators=(',', ':')))
        sys.exit(code)
    except TransientCheckpointIOError as exc:
        print(f'TransientCheckpointIOError: {exc}', file=sys.stderr)
        sys.exit(77)
    except LeaseBusy as exc:
        print(f'{type(exc).__name__}: {exc}', file=sys.stderr)
        sys.exit(76)
    except Exception as exc:
        print(f'{type(exc).__name__}: {exc}', file=sys.stderr)
        sys.exit(78)
