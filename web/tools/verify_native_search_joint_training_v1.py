"""Future bounded joint-fit engineering fixture; run only with fresh authorization.

Input is the retained root from verify-native-search-dataset-v1.mjs and an
already trained test-only g5 C candidate. The source fixture uses synthetic
visits and native replay, not a strength or product-admission result. This
script starts two tiny fits, so it must not be run in a closed compute window.
"""
import argparse
import copy
import hashlib
import json
import shutil
import tempfile
import time
from pathlib import Path
from unittest.mock import patch

import torch
import native_policy_value_core_v1 as core
import train_native_policy_value_v1 as trainer
from verify_native_policy_value_training_v1 import assert_tree_equal


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def tensor_tree_equal(left, right):
    # Reuse the existing recovery fixture's strict tensor/tree comparator.
    class AssertAdapter:
        assertIsInstance = staticmethod(lambda value, kind: check(isinstance(value, kind), 'Tensor type mismatch'))
        assertTrue = staticmethod(lambda value: check(bool(value), 'Tensor mismatch'))
        assertEqual = staticmethod(lambda a, b: check(a == b, 'State tree mismatch'))
    assert_tree_equal(AssertAdapter(), left, right)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fixture-root', type=Path, required=True)
    parser.add_argument('--parent-candidate', type=Path, required=True)
    parser.add_argument('--absolute-deadline-ms', type=int, required=True)
    parser.add_argument('--max-seconds', type=float, required=True,
                        help='One shared wall-clock cap for the complete fixture, not a per-fit budget')
    parser.add_argument('--device', choices=('cpu', 'cuda'), required=True)
    args = parser.parse_args()
    started = time.monotonic()
    check(args.fixture_root.is_absolute() and args.parent_candidate.is_absolute(), 'Use absolute paths')
    fixture = args.fixture_root.resolve(strict=True)
    scratch = (trainer.REPO / 'working/tmp').resolve(strict=True)
    check(scratch in fixture.parents and trainer.finite(args.max_seconds) and args.max_seconds > 0
          and time.time() * 1000 < args.absolute_deadline_ms, 'Fixture must be under scratch and inside the authorized budget')
    dataset = (fixture / 'dataset').resolve(strict=True)
    prepared = (fixture / 'prepared-run').resolve(strict=True)
    manifest_path = dataset / 'manifest.json'
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    index_path = prepared / 'prepared-index.json'
    index = json.loads(index_path.read_text(encoding='utf-8'))
    check(manifest['test_only'] is True and manifest['domain']['gridSize'] == 5
          and index['manifest_sha256'] == sha(manifest_path)
          and any(r['kind'] == trainer.SEARCH_KIND and r['split'] == 'train' for r in index['records'])
          and any(r['kind'] == trainer.SEARCH_KIND and r['split'] == 'validation' for r in index['records']),
          'Expected prepared g5 search-policy data in both splits')
    parent_path = args.parent_candidate.resolve(strict=True)
    parent_bytes = parent_path.read_bytes()
    parent = json.loads(parent_bytes.decode('utf-8', errors='strict'))
    parent_body = core.unseal(parent)
    check(parent_body.get('schema') == trainer.SCHEMA and parent_body.get('value_head_trained') is True
          and parent_body.get('config', {}).get('testOnly') is True and parent_body.get('size') == 5,
          'Expected an already trained test-only g5 C parent')
    config = {'testOnly': True, 'size': 5, 'mode': 'joint', 'device': args.device, 'seed': 17,
              'batchSize': 2, 'learningRate': .001, 'policyWeight': 1, 'valueWeight': 1,
              'totalUpdates': 2, 'absoluteDeadlineEpochMs': args.absolute_deadline_ms}
    sources = dict(manifest['source_hashes'])
    for name in (*trainer.SOURCE_REQUIRED, 'web/tools/qualify-native-search-policy-v1.mjs'):
        actual = sha(trainer.REPO / name)
        check(name not in sources or sources[name] == actual, f'Fixture source drift: {name}')
        sources[name] = actual
    for name, expected in sources.items():
        check(sha(trainer.REPO / name) == expected, f'Fixture source drift: {name}')
    # A new fit loads only these 24 tensors and initializes a fresh optimizer.
    model = core.NativePolicyValue()
    trainer.load_parent_candidate(parent, model, config)
    expected = core.state_from_weights(model, parent_body['weights'], set(model.state_dict()))
    check(len(expected) == 24 and all(torch.equal(model.state_dict()[key], value) for key, value in expected.items()),
          'Trained parent weights were not inherited exactly')
    check(any(bool(torch.count_nonzero(expected[name])) for name in ('value2.weight', 'value2.bias')),
          'Use a g5 parent with a non-neutral trained value head')
    optimizer = torch.optim.Adam(model.parameters(), lr=config['learningRate'])
    check(not optimizer.state, 'Weights-only migration unexpectedly inherited Adam state')
    before_weights = {name: value.detach().cpu().clone() for name, value in model.state_dict().items()}

    root = Path(tempfile.mkdtemp(prefix='native-search-joint-fixture-', dir=fixture)).resolve()
    def request_for(name):
        run = root / name
        shutil.copytree(prepared, run)
        return {'schema': 'lifeline-native-policy-value-train-request-v1', 'runRoot': str(run),
                'datasetRoot': str(dataset), 'manifestPath': str(manifest_path), 'manifestSha256': sha(manifest_path),
                'preparedIndexPath': str(run / 'prepared-index.json'), 'preparedIndexSha256': sha(index_path),
                'parentCandidatePath': str(parent_path), 'parentCandidateSha256': hashlib.sha256(parent_bytes).hexdigest(),
                'sourceHashes': sources, 'config': config, 'resume': False, 'maxNewUpdates': 2, 'maxSeconds': 0}
    clean, resumed = request_for('clean'), request_for('interrupted')
    def budget(request):
        remaining = min(args.max_seconds - (time.monotonic() - started),
                        (args.absolute_deadline_ms - time.time() * 1000) / 1000)
        check(remaining > 0, 'Authorized fixture budget expired; retained evidence is incomplete')
        request['maxSeconds'] = remaining

    budget(clean)
    check(trainer.run(clean) == 0, 'Clean two-update fit did not finish in budget')
    clean_root = Path(clean['runRoot'])
    clean_envelope = trainer.read_sealed(clean_root / 'native-pv-checkpoint.json')
    clean_state = trainer._load_checkpoint(clean_root / 'native-pv-checkpoint.json', clean_envelope['identity'], 2)
    check(clean_state['step'] == 2 and clean_state['update_counts']['policy_updates'] == 2
          and clean_state['update_counts']['value_updates'] == 2
          and clean_state['update_counts']['sampled_by_kind'].get(trainer.SEARCH_KIND) == 4,
          'Expected two actual search-policy and value updates')
    check(any(not torch.equal(clean_state['model'][name], before_weights[name]) for name in core.VALUE_KEYS)
          and any(not torch.equal(clean_state['model'][name], before_weights[name])
                  for name in set(before_weights) - core.VALUE_KEYS), 'Both policy and value weights must actually change')

    budget(resumed)
    try:
        trainer.run(resumed, fault='after_step_checkpoint_before_progress')
    except RuntimeError as exc:
        check(str(exc) == 'Injected after_step_checkpoint_before_progress', 'Unexpected interruption')
    else:
        raise AssertionError('Expected the first committed update to be interrupted')
    interrupted_root = Path(resumed['runRoot'])
    interrupted = trainer._load_checkpoint(interrupted_root / 'native-pv-checkpoint.json', clean_envelope['identity'], 2)
    check(interrupted['step'] == 1, 'Expected exactly one committed update before interruption')
    resumed['resume'] = True
    budget(resumed)
    check(trainer.run(resumed) == 0, 'Interrupted fit did not resume to completion')
    resumed_state = trainer._load_checkpoint(interrupted_root / 'native-pv-checkpoint.json', clean_envelope['identity'], 2)
    tensor_tree_equal(clean_state, resumed_state)  # model, Adam, both RNG families, step and update counts
    check((clean_root / 'candidate.json').read_bytes() == (interrupted_root / 'candidate.json').read_bytes(),
          'Clean and resumed candidates differ')

    files = ('native-pv-checkpoint.json', 'progress.json', 'candidate.json')
    original = {name: (clean_root / name).read_bytes() for name in files}
    reentry = copy.deepcopy(clean); reentry.update(resume=False, maxNewUpdates=0, maxSeconds=0)
    with patch.object(trainer.time, 'time', return_value=args.absolute_deadline_ms / 1000 + 10), \
         patch.object(trainer.torch.optim, 'Adam', side_effect=AssertionError('optimizer constructed on COMPLETE')), \
         patch.object(core, 'NativePolicyValue', side_effect=AssertionError('model constructed on COMPLETE')):
        check(trainer.run(reentry) == 0, 'COMPLETE read-only reentry failed')
    check(all((clean_root / name).read_bytes() == original[name] for name in files), 'COMPLETE artifacts changed')
    check(parent_path.read_bytes() == parent_bytes, 'Parent candidate changed')
    print(json.dumps({'status': 'PASS_SYNTHETIC_SEARCH_JOINT_RECOVERY', 'fixture_root': str(root),
                      'completed_updates': 2, 'sampled_search_units': 4,
                      'parent_sha256': hashlib.sha256(parent_bytes).hexdigest(),
                      'scope': 'g5 synthetic search labels; native replay; no strength or product admission'}))


if __name__ == '__main__':
    main()
