"""Source-pinned, deterministic fixed-real-data cohort; no model execution.

The caller must first run the original strict V2 dataset validator. This module
adds cohort-specific provenance checks and never constructs or changes labels.
"""
import hashlib
import json
import math
from pathlib import Path

SEARCH_KIND = 'native_search_policy-v1'
ACTORS = ('BLACK', 'WHITE')
DISTANCES = ('1-3', '4-7', '8+', 'unknown')


def _check(condition, message):
    if not condition:
        raise ValueError(message)


def _digest(data):
    return hashlib.sha256(data).hexdigest()


def canonical_bytes(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode('utf-8')


def plan_sha256(plan):
    return _digest(canonical_bytes(plan))


def _hash(s):
    return isinstance(s, str) and len(s) == 64 and all(c in '0123456789abcdef' for c in s)


def _read(path, expected):
    raw = Path(path).read_bytes()
    _check(_hash(expected) and _digest(raw) == expected, 'Input byte hash mismatch: ' + str(path))
    return json.loads(raw)


def _child(root, relative):
    _check(isinstance(relative, str) and relative and '\\' not in relative and ':' not in relative,
           'Invalid relative path')
    parts = relative.split('/')
    _check(all(p not in ('', '.', '..') for p in parts), 'Invalid relative path')
    root = Path(root).resolve(strict=True)
    path = (root / relative).resolve(strict=True)
    _check(root in path.parents, 'Path outside root')
    return path


def _dist(n):
    if n is None:
        return 'unknown'
    _check(type(n) is int and n > 0, 'Invalid terminal distance')
    return '1-3' if n <= 3 else '4-7' if n <= 7 else '8+'


def select_cohort(rows, metadata, train_limit=32, validation_limit=32):
    """Select rows already validated by V2; metadata contains manifest/index/trajectories.

    Equal actor/outcome quotas; within each, distance buckets are round-robin.
    Missing quotas are reported, with redistribution explicit. Duplicate
    source hashes are counted once, with a deterministic source identity tie-break.
    """
    _check(all(type(n) is int and n >= 0 for n in (train_limit, validation_limit)), 'Invalid limit')
    manifest, index, trajectories = metadata['manifest'], metadata['index'], metadata['trajectories']
    records, prepared = manifest['records'], index['records']
    _check(len(records) == len(prepared), 'Record count mismatch')
    _check(manifest.get('source_hashes') == index.get('source_hashes'), 'Source hash mismatch')
    by_id = {}
    groups = ({}, {}, {})
    for number, (record, item) in enumerate(zip(records, prepared)):
        rid, split = record.get('id'), record.get('split')
        _check(isinstance(rid, str) and rid and rid not in by_id and split in ('train', 'validation'), 'Invalid record')
        _check(item.get('index') == number and all(item.get(k) == record.get(k) for k in ('id', 'split', 'game_group', 'opening_group', 'kind')), 'Prepared record metadata mismatch')
        th = record.get('trajectory', {}).get('sha256')
        _check(_hash(th) and item.get('trajectory_sha256') == th and th in trajectories, 'Trajectory mismatch')
        for group, key in zip(groups, (record.get('game_group'), record.get('opening_group'), th)):
            _check(isinstance(key, str) and key, 'Missing group')
            _check(key not in group or group[key] == split, 'Group or trajectory spans splits')
            group[key] = split
        by_id[rid] = record
    shared = set(manifest.get('shared_initial_states', []))
    _check(manifest.get('shared_initial_states') == index.get('shared_initial_states'), 'Shared genesis mismatch')
    candidates, all_states = [], {}
    for row in rows:
        rid = row.get('record_id')
        _check(rid in by_id, 'Unknown record')
        record = by_id[rid]
        split, th = record['split'], record['trajectory']['sha256']
        _check(row.get('split') == split and row.get('trajectory_sha256') == th, 'Row identity mismatch')
        step, state, actor = row.get('decision_index'), row.get('source_state_sha256'), row.get('actor')
        _check(type(step) is int and step >= 0 and _hash(state) and actor in ACTORS, 'Invalid decision identity')
        _check({'decision_index': step, 'source_state_sha256': state, 'actor': actor} in record.get('states', []), 'Declared actor/hash mismatch')
        trajectory = trajectories[th]
        actions = trajectory.get('actions')
        _check(isinstance(actions, list) and step <= len(actions), 'Decision outside trajectory')
        if step < len(actions):
            action = actions[step]
            _check(action.get('before_sha256') == state and action.get('actor') == actor, 'Trajectory actor/hash mismatch')
        else:
            _check(record.get('kind') == 'native_immediate_win_proof-v1' and trajectory.get('result', {}).get('final_state_sha256') == state, 'Invalid trajectory endpoint')
        previous = all_states.setdefault(state, set())
        previous.add(split)
        if len(previous) > 1:
            _check(state in shared and step == 0 and row.get('shared_genesis') is True, 'Cross-split state leakage')
        if row.get('shared_genesis') or state in shared or step == 0:
            continue
        if record.get('kind') != SEARCH_KIND or trajectory.get('result', {}).get('kind') != 'natural_terminal':
            continue
        if row.get('policy_mask') is not True or row.get('value_mask') is not True:
            continue
        z = row.get('value_target')
        _check(type(z) is int and z in (-1, 0, 1), 'Invalid terminal label')
        result = trajectory['result']
        leaders, area = result.get('leaders'), result.get('area')
        _check(isinstance(area, dict) and set(area) == set(ACTORS) and all(type(area[a]) is int and area[a] >= 0 for a in ACTORS), 'Invalid terminal area')
        _check(leaders == [a for a in ACTORS if area[a] == max(area.values())], 'Invalid terminal leaders')
        _check(z == (0 if len(leaders) == 2 else 1 if leaders[0] == actor else -1), 'Terminal label mismatch')
        target, legal = row.get('policy_target'), row.get('legal_mask')
        _check(isinstance(target, list) and isinstance(legal, list) and len(target) == len(legal) and len(target) > 0
               and all(type(v) in (int, float) and math.isfinite(v) and v >= 0 and (legal[i] or v == 0) for i, v in enumerate(target))
               and abs(sum(target) - 1) <= 1e-6, 'Invalid full policy distribution')
        if z == 0:
            continue
        distance = len(actions) - step
        observation = row.get('observation')
        _check(isinstance(observation, dict) and isinstance(observation.get('nodes'), list) and isinstance(observation.get('relations'), list), 'Missing value observation')
        value_hash = _digest(canonical_bytes({'nodes': observation['nodes'], 'relations': observation['relations']}))
        ref = {'value_input_sha256': value_hash, 'record_id': rid, 'decision_index': step, 'source_state_sha256': state, 'actor': actor,
               'value_target': z, 'trajectory_sha256': th, 'terminal_distance': distance,
               'distance_bucket': _dist(distance)}
        candidates.append((split, ref))
    # Cross-split genesis is the sole permitted duplicate across split boundaries.
    _check(all(len(splits) == 1 or state in shared for state, splits in all_states.items()), 'Cross-split state leakage')
    candidates.sort(key=lambda p: (p[0], _digest(canonical_bytes(p[1])), canonical_bytes(p[1])))
    unique, seen = [], set()
    for split, ref in candidates:
        state = ref['source_state_sha256']
        if state not in seen:
            seen.add(state)
            unique.append((split, ref))
    # Prefer distinct value-head inputs within each split. The dropped duplicate
    # and label-conflict counts remain visible; never pool across splits.
    input_groups = {}
    for split, ref in unique:
        input_groups.setdefault((split, ref['value_input_sha256']), []).append(ref)
    input_stats = {}
    for split in ('train', 'validation'):
        groups_for_split = [v for (s, _), v in input_groups.items() if s == split]
        input_stats[split] = {'duplicate_rows_removed': sum(len(g)-1 for g in groups_for_split),
                              'conflicting_input_groups_before_dedup': sum(len({r['value_target'] for r in g}) > 1 for g in groups_for_split)}
    unique = [(s, r) for s, r in unique if input_groups[(s, r['value_input_sha256'])][0] is r]
    cross_split_inputs = {h for (s, h) in input_groups if s == 'train' and ('validation', h) in input_groups}
    output = {}
    for split, limit in (('train', train_limit), ('validation', validation_limit)):
        strata = [(a, z) for a in ACTORS for z in (-1, 1)]
        base, rem = divmod(limit, len(strata))
        quotas = {s: base + (i < rem) for i, s in enumerate(strata)}
        chosen, stats, remainders = [], {}, {}
        for actor, z in strata:
            pools = {d: [r for s, r in unique if s == split and r['actor'] == actor and r['value_target'] == z and r['distance_bucket'] == d] for d in DISTANCES}
            available = {d: len(v) for d, v in pools.items()}
            picked = []
            while len(picked) < quotas[(actor, z)] and any(pools.values()):
                for d in DISTANCES:
                    if len(picked) == quotas[(actor, z)]:
                        break
                    if pools[d]:
                        picked.append(pools[d].pop(0))
            chosen.extend(picked)
            remainders[(actor, z)] = pools
            stats[f'{actor}:{z:+d}'] = {'quota': quotas[(actor, z)], 'available_by_distance': available,
                                        'selected_by_distance': {d: sum(r['distance_bucket'] == d for r in picked) for d in DISTANCES},
                                        'deficit': quotas[(actor, z)] - len(picked)}
        # Report original quota deficits before explicitly redistributing spare capacity.
        redistributed = 0
        while len(chosen) < limit and any(any(p.values()) for p in remainders.values()):
            for actor, z in strata:
                for d in DISTANCES:
                    if len(chosen) >= limit:
                        break
                    pool = remainders[(actor, z)][d]
                    if pool:
                        chosen.append(pool.pop(0))
                        redistributed += 1
                        stats[f'{actor}:{z:+d}']['selected_by_distance'][d] += 1
        selected_groups = {}
        for ref in chosen:
            selected_groups.setdefault(ref['value_input_sha256'], []).append(ref['value_target'])
        squared_error = sum(sum((z - sum(v)/len(v)) ** 2 for z in v) for v in selected_groups.values())
        audit = {**input_stats[split], 'cross_split_input_groups_before_dedup': len(cross_split_inputs),
                 'selected_inputs_present_in_other_split': sum(h in cross_split_inputs for h in selected_groups),
                 'selected_duplicate_rows': len(chosen) - len(selected_groups),
                 'selected_conflicting_input_groups': sum(len(set(v)) > 1 for v in selected_groups.values()),
                 'selected_empirical_mse_lower_bound': squared_error / len(chosen) if chosen else None,
                 'selected_game_groups': len({by_id[r['record_id']]['game_group'] for r in chosen}),
                 'selected_opening_groups': len({by_id[r['record_id']]['opening_group'] for r in chosen}),
                 'selected_trajectories': len({r['trajectory_sha256'] for r in chosen})}
        output[split] = {'requested': limit, 'selected': len(chosen), 'deficit': limit - len(chosen), 'redistributed': redistributed, 'value_input_audit': audit,
                         'strata': stats, 'references': chosen}
    return {'schema': 'lifeline-native-value-study-cohort-v1', 'selection': 'actor-outcome-quotas-distance-round-robin-v1',
            'splits': output}


def build_plan_from_frozen_g2(rows, dataset_root, run_root, manifest_path, index_path,
                              expected_manifest_sha256, expected_index_sha256,
                              train_limit=32, validation_limit=32):
    """Hash-check frozen metadata and referenced artifacts; caller runs V2 first."""
    dataset_root, run_root = Path(dataset_root).resolve(strict=True), Path(run_root).resolve(strict=True)
    manifest_path, index_path = Path(manifest_path).resolve(strict=True), Path(index_path).resolve(strict=True)
    _check(dataset_root in manifest_path.parents and run_root in index_path.parents, 'Metadata outside roots')
    manifest, index = _read(manifest_path, expected_manifest_sha256), _read(index_path, expected_index_sha256)
    _check(index.get('manifest_sha256') == expected_manifest_sha256, 'Manifest binding mismatch')
    trajectories, frozen_rows, inputs = {}, {}, {'manifest_sha256': expected_manifest_sha256, 'prepared_index_sha256': expected_index_sha256,
                                'source_hashes': manifest.get('source_hashes')}
    _check(len(manifest['records']) == len(index['records']), 'Record count mismatch')
    for record, item in zip(manifest['records'], index['records']):
        ref = record['trajectory']
        trajectory = _read(_child(dataset_root, ref['path']), ref['sha256'])
        trajectories[ref['sha256']] = trajectory
        prepared = _read(_child(run_root, item['path']), item['sha256'])
        _check(prepared.get('id') == record['id'] and prepared.get('identity') == index.get('identity'), 'Prepared identity mismatch')
        for unit in prepared.get('units', []):
            key = (record['id'], unit['decision_index'])
            _check(key not in frozen_rows, 'Duplicate prepared identity')
            frozen_rows[key] = unit
    _check(len(rows) == len(frozen_rows), 'Validated rows differ from prepared count')
    seen_rows = set()
    for row in rows:
        key = (row.get('record_id'), row.get('decision_index'))
        _check(key in frozen_rows and key not in seen_rows, 'Validated row identity mismatch')
        seen_rows.add(key)
        original = {k: v for k, v in row.items() if k not in ('split', 'record_id', 'shared_genesis')}
        _check(original == frozen_rows[key], 'Validated row differs from frozen prepared bytes')
    plan = select_cohort(rows, {'manifest': manifest, 'index': index, 'trajectories': trajectories}, train_limit, validation_limit)
    plan['input_hashes'] = inputs
    return plan


def main():
    """Build an offline plan; V2 verification remains mandatory before fitting."""
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dataset-root', required=True)
    parser.add_argument('--run-root', required=True)
    parser.add_argument('--manifest', required=True)
    parser.add_argument('--index', required=True)
    parser.add_argument('--manifest-sha256', required=True)
    parser.add_argument('--index-sha256', required=True)
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    manifest = _read(args.manifest, args.manifest_sha256)
    index = _read(args.index, args.index_sha256)
    rows = []
    for item in index['records']:
        prepared = _read(_child(args.run_root, item['path']), item['sha256'])
        rows.extend({**unit, 'split': item['split'], 'record_id': item['id'],
                     'shared_genesis': unit['source_state_sha256'] in manifest['shared_initial_states']}
                    for unit in prepared['units'])
    plan = build_plan_from_frozen_g2(rows, args.dataset_root, args.run_root, args.manifest, args.index,
                                     args.manifest_sha256, args.index_sha256)
    out = Path(args.output)
    _check(not out.exists(), 'Output already exists')
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(canonical_bytes(plan) + b'\n')
    print(json.dumps({'output': str(out), 'canonical_sha256': plan_sha256(plan),
                      'file_sha256': _digest(out.read_bytes()), 'requires_strict_v2_before_fit': True}, sort_keys=True))


if __name__ == '__main__':
    main()
