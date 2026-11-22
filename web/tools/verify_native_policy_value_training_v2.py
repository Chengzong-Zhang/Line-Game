"""Test-only synthetic metadata/targets: numerical/recovery fixtures, not game evidence.

Run only in an explicitly authorized compute window. Real dataset qualification,
native replay, supervisor/guardian recovery and strength are separate gates.
"""
import copy
import json
import os
import socket
import tempfile
import time
import unittest
from unittest.mock import patch
from pathlib import Path

import torch
import native_policy_value_core_v1 as core
import train_native_policy_value_v2 as trainer


def raw(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode('utf-8')


def put(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    data = raw(value)
    path.write_bytes(data)
    return trainer.hash_bytes(data)


def sample_observation():
    n = 15
    actions = [[0] * 17 for _ in range(n + 1)]
    actions[-1][-1] = 1
    return {'size': 5, 'nodes': [[0] * 13 for _ in range(n)],
            'relations': [[[] for _ in range(n)] for _ in range(3)],
            'actions': actions, 'legal': [True] + [False] * (n - 1) + [True]}


def data_fixture(base, mode, device, *, cross_non_genesis=False, shared_only_validation=False):
    dataset, run = base / 'dataset', base / 'run'
    dataset.mkdir(parents=True); run.mkdir(parents=True)
    domain = {**trainer.DOMAIN, 'gridSize': 5}
    sources = {name: trainer.hash_bytes((trainer.REPO / name).read_bytes()) for name in trainer.SOURCE_REQUIRED}
    initial_shared = {'currentPlayer': 'BLACK', 'fixture': 'shared-genesis'}
    mid = {'currentPlayer': 'BLACK', 'fixture': 'mid-state'}
    nonshared = {'currentPlayer': 'BLACK', 'fixture': 'separate-validation'}
    def state_hash(state):
        return trainer.hash_bytes(trainer._identity_json(state))
    shared_hash = state_hash(initial_shared)
    specifications = [('a', 'train', initial_shared, 0), ('b', 'validation', initial_shared, 0),
                      ('c', 'validation', mid if cross_non_genesis else nonshared, 1),
                      ('d', 'train', mid, 1), ('e', 'train', mid, 1)]
    if shared_only_validation:
        specifications = [x for x in specifications if x[0] != 'c']
    records, index_rows = [], []
    identity = 'a' * 64
    for i, (name, split, state, step) in enumerate(specifications):
        start = state if step == 0 else {'currentPlayer': 'BLACK', 'fixture': 'start-' + name}
        start_hash, digest = state_hash(start), state_hash(state)
        actions = [{'actor': 'BLACK', 'before_sha256': start_hash, 'after_sha256': digest}]
        if step:
            actions.append({'actor': 'BLACK', 'before_sha256': digest, 'after_sha256': 'f' * 64})
        trajectory = {'schema': 'lifeline-native-terminal-trajectory-v1', 'run_id': 'test_only', 'game_id': name,
                      'settings': domain, 'initial_state': start, 'initial_state_sha256': start_hash, 'actions': actions,
                      'result': {'kind': 'natural_terminal', 'area': {'BLACK': 2, 'WHITE': 1}, 'leaders': ['BLACK']}}
        trajectory_name = f'trajectories/{name}.json'
        trajectory_hash = put(dataset / trajectory_name, trajectory)
        record = {'id': name, 'split': split, 'game_group': 'game-' + name, 'opening_group': 'opening-' + name,
                  'kind': 'native_terminal_value', 'trajectory': {'path': trajectory_name, 'sha256': trajectory_hash},
                  'states': [{'decision_index': step, 'source_state_sha256': digest, 'actor': 'BLACK'}]}
        records.append(record)
        observation = sample_observation()
        unit = {'target_kind': 'native_terminal_value', 'test_only': True, 'runtime_admitted': False,
                'trajectory_sha256': trajectory_hash, 'decision_index': step, 'actor': 'BLACK',
                'source_state_sha256': digest, 'state': state, 'legal_mask': observation['legal'],
                'observation': observation, 'policy_mask': False, 'policy_target': None,
                'value_mask': True, 'value_target': 1, 'source_claims': {'synthetic': True}}
        prepared = {'schema': 'lifeline-native-policy-value-prepared-record-v1', 'identity': identity, 'index': i,
                    'id': name, 'split': split, 'game_group': record['game_group'], 'opening_group': record['opening_group'],
                    'kind': record['kind'], 'trajectory_sha256': trajectory_hash, 'proof_sha256': None, 'units': [unit]}
        prepared_name = f'prepared/{i:08d}.json'
        unit_hash = put(run / prepared_name, prepared)
        index_rows.append({'index': i, 'id': name, 'split': split, 'game_group': record['game_group'],
                           'opening_group': record['opening_group'], 'kind': record['kind'], 'path': prepared_name,
                           'sha256': unit_hash, 'unit_count': 1, 'trajectory_sha256': trajectory_hash, 'proof_sha256': None})
    manifest = {'schema': 'lifeline-native-policy-value-dataset-v1', 'status': 'FROZEN_DATA_NOT_TRAINED',
                'test_only': True, 'domain': domain, 'source_hashes': sources,
                'shared_initial_states': [shared_hash], 'records': records}
    manifest_path = dataset / 'manifest.json'; manifest_hash = put(manifest_path, manifest)
    val_units = sum(item['split'] == 'validation' for item in specifications_as_dict(specifications))
    audit = {'shared_genesis_cross_split_states': 1, 'shared_genesis_cross_split_units': 2,
             'validation_units': val_units, 'shared_genesis_validation_units': 1,
             'shared_genesis_validation_fraction': 1 / val_units, 'same_split_duplicate_units': 1}
    index = {'schema': 'lifeline-native-policy-value-prepared-index-v1', 'status': 'PREPARED_NOT_TRAINED',
             'identity': identity, 'manifest_sha256': manifest_hash, 'test_only': True, 'domain': domain,
             'source_hashes': sources, 'shared_initial_states': [shared_hash], 'split_audit': audit, 'records': index_rows}
    index_path = run / 'prepared-index.json'; index_hash = put(index_path, index)
    parent = core.init_candidate(7, 5)
    parent_path = base / 'parent.json'; parent_raw = core.canonical(parent); parent_path.write_bytes(parent_raw)
    config = {'testOnly': True, 'size': 5, 'mode': mode, 'device': device, 'seed': 17, 'batchSize': 2,
              'learningRate': 0.001, 'policyWeight': 1, 'valueWeight': 1, 'totalUpdates': 2,
              'absoluteDeadlineEpochMs': int(time.time() * 1000) + 600000}
    return {'schema': 'lifeline-native-policy-value-train-request-v1', 'runRoot': str(run), 'datasetRoot': str(dataset),
            'manifestPath': str(manifest_path), 'manifestSha256': manifest_hash, 'preparedIndexPath': str(index_path),
            'preparedIndexSha256': index_hash, 'parentCandidatePath': str(parent_path),
            'parentCandidateSha256': trainer.hash_bytes(parent_raw), 'sourceHashes': sources,
            'config': config, 'resume': False, 'maxNewUpdates': 2, 'maxSeconds': 300, 'v8SourceConfigs': []}


def specifications_as_dict(specifications):
    return [{'split': spec[1]} for spec in specifications]


def copy_run_fixture(reference, destination):
    import shutil
    shutil.copytree(reference['runRoot'], destination)
    request = copy.deepcopy(reference)
    request['runRoot'] = str(destination)
    request['preparedIndexPath'] = str(destination / 'prepared-index.json')
    return request


def assert_tree_equal(test, left, right):
    if isinstance(left, torch.Tensor):
        test.assertIsInstance(right, torch.Tensor)
        test.assertTrue(torch.equal(left, right))
    elif isinstance(left, dict):
        test.assertEqual(set(left), set(right))
        for key in left:
            assert_tree_equal(test, left[key], right[key])
    elif isinstance(left, (list, tuple)):
        test.assertEqual(len(left), len(right))
        for a, b in zip(left, right):
            assert_tree_equal(test, a, b)
    else:
        test.assertEqual(left, right)


class NativeTrainerFixtures(unittest.TestCase):
    def setUp(self):
        base = trainer.REPO / 'working/tmp'
        self.base = Path(tempfile.mkdtemp(prefix='native-pv-test-only-', dir=base)).resolve()
        if base.resolve() not in self.base.parents:
            raise ValueError('Test evidence root escaped local scratch')

    def tearDown(self):
        # Keep checkpoints and interrupted evidence for later independent audit.
        # The directory is ignored local scratch, never a production dataset.
        print(json.dumps({'test': self.id(), 'retained_fixture_root': str(self.base),
                          'scope': 'synthetic engineering evidence only'}), flush=True)

    def test_validation_and_split_audit(self):
        request = data_fixture(self.base / 'valid', 'head_only', 'cpu')
        index, rows, _ = trainer.validate_dataset(request, request['config'])
        self.assertEqual(len(rows), 5)
        self.assertEqual(sum(row['shared_genesis'] for row in rows), 2)
        self.assertEqual(index['split_audit']['same_split_duplicate_units'], 1)
        self.assertEqual(sum(not r['shared_genesis'] for r in rows if r['split'] == 'validation'), 1)
        bad = data_fixture(self.base / 'cross', 'head_only', 'cpu', cross_non_genesis=True)
        with self.assertRaisesRegex(ValueError, 'Cross-split'):
            trainer.validate_dataset(bad, bad['config'])
        no_val = data_fixture(self.base / 'no_val', 'head_only', 'cpu', shared_only_validation=True)
        with self.assertRaisesRegex(ValueError, 'nonshared validation'):
            trainer.validate_dataset(no_val, no_val['config'])

    def test_masks_and_value_weight(self):
        request = data_fixture(self.base / 'masks', 'joint', 'cpu')
        bad = copy.deepcopy(request['config']); bad['valueWeight'] = 0
        with self.assertRaisesRegex(ValueError, 'configuration'):
            trainer.validate_config(bad)
        _, rows, _ = trainer.validate_dataset(request, request['config'])
        sample = copy.deepcopy(rows[0]); sample['value_target'] = 0.5
        with self.assertRaisesRegex(ValueError, 'terminal-value kind'):
            trainer.validate_targets(sample)
        sample = copy.deepcopy(rows[0]); sample['policy_mask'] = True
        sample['policy_target'] = [0] * 16; sample['policy_target'][-1] = 1
        sample['target_kind'] = 'native_immediate_win_proof-v1'
        trainer.validate_targets(sample)
        model = core.NativePolicyValue()
        total, metrics = trainer.batch_loss(model, [rows[0], sample], torch.device('cpu'), 5, 'joint', 1, 1)
        self.assertTrue(torch.isfinite(total)); self.assertEqual(metrics['policy_count'], 1)
        self.assertEqual(metrics['value_count'], 2)
        bad = copy.deepcopy(sample); bad['policy_target'][1] = 1
        with self.assertRaisesRegex(ValueError, 'policy target'):
            trainer.validate_targets(bad)

    def test_checkpoint_resume_faults(self):
        for device in (['cpu', 'cuda'] if torch.cuda.is_available() else ['cpu']):
            for mode in ('head_only', 'joint'):
                with self.subTest(device=device, mode=mode):
                    case = self.base / f'{device}-{mode}'
                    request = data_fixture(case, mode, device)
                    branches = [copy_run_fixture(request, case / f'interrupted-{n}') for n in range(4)]
                    self.assertEqual(trainer.run(request), 0)
                    ref_body = trainer.read_sealed(Path(request['runRoot']) / 'native-pv-checkpoint.json')
                    ref_state = trainer._load_checkpoint(Path(request['runRoot']) / 'native-pv-checkpoint.json',
                                                         ref_body['identity'], 2)
                    ref_candidate = (Path(request['runRoot']) / 'candidate.json').read_bytes()
                    for branch, fault in zip(branches, ('after_initial_checkpoint', 'after_step_before_checkpoint',
                                                       'after_step_checkpoint_before_progress', 'after_candidate_before_progress')):
                        with self.assertRaisesRegex(RuntimeError, 'Injected'):
                            trainer.run(branch, fault=fault)
                        branch['resume'] = True
                        self.assertEqual(trainer.run(branch), 0)
                        cp = trainer._load_checkpoint(Path(branch['runRoot']) / 'native-pv-checkpoint.json', ref_body['identity'], 2)
                        assert_tree_equal(self, ref_state, cp)
                        self.assertEqual(ref_candidate, (Path(branch['runRoot']) / 'candidate.json').read_bytes())
                        progress = trainer.read_progress(Path(branch['runRoot']) / 'progress.json')
                        self.assertEqual(progress['completed_updates'], 2)
                        self.assertEqual(progress['progress_units'], progress['total_samples'] + 2)
                    if mode == 'head_only':
                        candidate = core.unseal(json.loads(ref_candidate))
                        self.assertEqual(candidate['primary_validation'], 'excluding_shared_genesis')
                        self.assertEqual(candidate['validation']['shared_genesis']['rows'], 1)
                        self.assertEqual(candidate['validation']['excluding_shared_genesis']['rows'], 1)
                        self.assertEqual(candidate['anchor_policy_logit_max_drift'], 0)
                    artifact_names = ('native-pv-checkpoint.json', 'progress.json', 'candidate.json')
                    original = {name: (Path(request['runRoot']) / name).read_bytes() for name in artifact_names}
                    completed_request = copy.deepcopy(request)
                    completed_request['resume'] = False
                    completed_request['maxNewUpdates'] = 0
                    completed_request['maxSeconds'] = 0
                    late = request['config']['absoluteDeadlineEpochMs'] / 1000 + 10
                    with patch.object(trainer.time, 'time', return_value=late), \
                         patch.object(trainer.torch.optim, 'Adam', side_effect=AssertionError('optimizer construction')), \
                         patch.object(core, 'NativePolicyValue', side_effect=AssertionError('model construction')):
                        self.assertEqual(trainer.run(completed_request), 0)
                    self.assertEqual(original, {name: (Path(request['runRoot']) / name).read_bytes() for name in artifact_names})

    def test_zero_seconds_yields_and_rejects_bad_progress(self):
        request = data_fixture(self.base / 'zero-seconds', 'head_only', 'cpu')
        request['maxSeconds'] = 0
        self.assertEqual(trainer.run(request), 75)
        root = Path(request['runRoot'])
        progress_path = root / 'progress.json'
        cp_path = root / 'native-pv-checkpoint.json'
        progress = trainer.read_progress(progress_path)
        self.assertEqual(progress['status'], 'YIELDED')
        self.assertEqual(progress['completed_updates'], 0)
        self.assertEqual(trainer._load_checkpoint(cp_path, progress['training_identity'], 2)['step'], 0)
        progress['completed_updates'] = 1
        progress['progress_units'] += 1
        progress_path.write_bytes(trainer.progress_bytes(progress))
        original = (progress_path.read_bytes(), cp_path.read_bytes())
        request['resume'] = True
        with self.assertRaisesRegex(ValueError, 'Progress mismatch'):
            trainer.run(request)
        self.assertEqual(original, (progress_path.read_bytes(), cp_path.read_bytes()))

    def test_pause_drift_and_socket_lease(self):
        request = data_fixture(self.base / 'controls', 'head_only', 'cpu')
        run = Path(request['runRoot']); (run / 'PAUSE').write_text('fixture', encoding='utf-8')
        self.assertEqual(trainer.run(request), 75)
        self.assertEqual(trainer.read_progress(run / 'progress.json')['status'], 'PAUSED')
        (run / 'PAUSE').unlink(); request['resume'] = True
        changed = copy.deepcopy(request); changed['config']['seed'] += 1
        with self.assertRaisesRegex(ValueError, 'identity'):
            trainer.run(changed)
        changed = copy.deepcopy(request); changed['config']['absoluteDeadlineEpochMs'] += 60000
        with self.assertRaisesRegex(ValueError, 'identity'):
            trainer.run(changed)
        port = 15000 + int(trainer.hash_bytes(os.path.normcase(str(run)).encode('utf-8'))[:8], 16) % 5000
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as occupied:
            if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
                occupied.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            occupied.bind(('127.0.0.1', port)); occupied.listen(1)
            with self.assertRaises(OSError):
                trainer.run(request)
        self.assertEqual(trainer.run(request), 0)

    def test_stop_and_corrupt_resume(self):
        stopped = data_fixture(self.base / 'stop', 'head_only', 'cpu')
        stop_root = Path(stopped['runRoot']); (stop_root / 'STOP').write_text('fixture', encoding='utf-8')
        self.assertEqual(trainer.run(stopped), 75)
        self.assertEqual(trainer.read_progress(stop_root / 'progress.json')['status'], 'STOPPED')
        (stop_root / 'STOP').unlink(); stopped['resume'] = True
        self.assertEqual(trainer.run(stopped), 0)

        partial = data_fixture(self.base / 'partial', 'head_only', 'cpu')
        partial['maxNewUpdates'] = 1
        self.assertEqual(trainer.run(partial), 75)
        bad_cp = copy_run_fixture(partial, self.base / 'partial' / 'bad-cp')
        bad_progress = copy_run_fixture(partial, self.base / 'partial' / 'bad-progress')
        bad_source = copy_run_fixture(partial, self.base / 'partial' / 'bad-source')
        for req in (bad_cp, bad_progress, bad_source):
            req['resume'] = True
            req['maxNewUpdates'] = 2
        cp_path = Path(bad_cp['runRoot']) / 'native-pv-checkpoint.json'
        body = trainer.read_sealed(cp_path); body['payload_sha256'] = '0' * 64
        cp_path.write_bytes(trainer.sealed_bytes(body))
        with self.assertRaisesRegex(ValueError, 'payload hash'):
            trainer.run(bad_cp)
        progress_path = Path(bad_progress['runRoot']) / 'progress.json'
        progress = json.loads(progress_path.read_text(encoding='utf-8')); progress['completed_updates'] += 1
        progress_path.write_bytes(raw(progress))
        with self.assertRaisesRegex(ValueError, 'Progress seal'):
            trainer.run(bad_progress)
        source_path = Path(bad_source['runRoot']) / 'prepared/00000000.json'
        source_path.write_bytes(source_path.read_bytes() + b' ')
        with self.assertRaisesRegex(ValueError, 'Prepared record bytes changed'):
            trainer.run(bad_source)


if __name__ == '__main__':
    unittest.main()
