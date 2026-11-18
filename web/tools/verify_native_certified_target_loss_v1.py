"""Bounded loss/gradient check on two already-verified immediate-win examples.

Consumes bridge artifacts; does not replay the native engine or update weights.
"""
import argparse
import hashlib
import json
import math
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEADLINE_EPOCH_MS = 1794981188343
BRIDGE_SHA = 'eadeb7755b1cb44ed6037e78a07cf88d113d8f9d640968eab6f2ef25d3383516'
NUMERICAL_SHA = '1f883f4701f2893420101a44ed558a03ac99ec99a4418607b686d22c6ad96760'


def require(ok, message):
    if not ok:
        raise ValueError(message)


def guard():
    require(time.time() * 1000 < DEADLINE_EPOCH_MS, 'Original absolute deadline reached')


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def read(path):
    guard()
    raw = path.read_bytes()
    guard()
    return raw


def parse(raw):
    return json.loads(raw.decode('utf-8', errors='strict'))


def normalized(path):
    return os.path.normcase(str(Path(path).resolve()))


def main():
    guard()  # before torch import/model construction
    parser = argparse.ArgumentParser()
    for flag in ('bridge-report', 'candidate', 'numerical-report', 'out'):
        parser.add_argument('--' + flag, required=True)
    args = parser.parse_args()
    for field in ('bridge_report', 'candidate', 'numerical_report', 'out'):
        require(Path(getattr(args, field)).is_absolute(), f'Absolute --{field} required')
    bridge_path = Path(args.bridge_report).resolve(strict=True)
    candidate_path = Path(args.candidate).resolve(strict=True)
    numerical_path = Path(args.numerical_report).resolve(strict=True)
    output = Path(args.out)
    scratch = (ROOT / 'working/tmp').resolve(strict=True)
    parent = output.parent.resolve(strict=True)
    require(normalized(parent) == normalized(output.parent) and scratch in parent.parents,
            'Output must be in a physical local scratch directory')
    require(not output.exists(), 'Output already exists')
    started = time.monotonic()
    bridge_raw, candidate_raw, numerical_raw = map(read, (bridge_path, candidate_path, numerical_path))
    require(sha(bridge_raw) == BRIDGE_SHA and sha(numerical_raw) == NUMERICAL_SHA, 'Report identity mismatch')
    bridge, numerical = parse(bridge_raw), parse(numerical_raw)
    require(bridge.get('schema') == 'native-immediate-win-encoding-verification-report-v1'
            and bridge.get('status') == 'COMPLETE_BRIDGE_VERIFICATION_ONLY'
            and bridge.get('count') == 2 and len(bridge.get('reports', [])) == 2,
            'Unexpected bridge report')
    require(numerical.get('schema') == 'native-policy-value-core-bounded-verification-v1'
            and numerical.get('status') == 'PASS_NUMERICAL_FIXTURE_NOT_TRAINED'
            and numerical.get('candidate_sha256') == sha(candidate_raw), 'Candidate/numerical report mismatch')
    bridge_dir = bridge_path.parent
    require(normalized(bridge_dir) == normalized(bridge['output_root']), 'Bridge output identity mismatch')
    protocol_path = bridge_dir / 'protocol.json'
    protocol_raw = read(protocol_path)
    require(sha(protocol_raw) == bridge['protocol_sha256'], 'Bridge protocol hash mismatch')
    protocol = parse(protocol_raw)
    require(protocol.get('schema') == 'native-immediate-win-encoding-verification-v1'
            and len(protocol.get('states', [])) == 2, 'Unexpected bridge protocol')
    protocol_states = {item['id']: item for item in protocol['states']}
    require(len(protocol_states) == 2, 'Duplicate bridge state')
    artifacts = {str(protocol_path): sha(protocol_raw)}
    cases = []
    for row in bridge['reports']:
        guard()
        state, actor = row['state_sha256'], row['actor']
        require(row['state'] in protocol_states and protocol_states[row['state']]['state_sha256'] == state
                and protocol_states[row['state']]['actor'] == actor and actor == 'BLACK'
                and row['state_preserved'] is True, 'Protocol state identity mismatch')
        parts = {}
        for kind in ('prefix', 'proof', 'qualification', 'encoded'):
            name = row[kind]
            require(isinstance(name, str) and name == Path(name).name and name not in ('.', '..'), 'Invalid bridge filename')
            path = (bridge_dir / name).resolve(strict=True)
            require(path.parent == bridge_dir, 'Bridge artifact escaped its directory')
            raw = read(path)
            require(sha(raw) == row[kind + '_sha256'], f'Bridge {kind} byte hash mismatch')
            artifacts[str(path)] = sha(raw)
            parts[kind] = parse(raw)
        prefix, proof, qualification, encoded = (parts[x] for x in ('prefix', 'proof', 'qualification', 'encoded'))
        require(prefix.get('schema') == 'lifeline-native-terminal-trajectory-v1'
                and prefix.get('result', {}).get('kind') == 'truncated'
                and prefix['result'].get('final_state_sha256') == state, 'Prefix identity mismatch')
        require(proof.get('schema') == 'lifeline-native-terminal-root-proof-v1'
                and proof.get('root_state_sha256') == state and proof.get('root_player') == actor
                and proof.get('proof_kind') == 'IMMEDIATE_NATURAL_WIN'
                and proof.get('proven_winning_index') == 66
                and proof.get('proven_winning_action') == {'type': 'pass', 'point': None}, 'Proof identity mismatch')
        require(qualification.get('schema') == 'lifeline-native-immediate-win-qualification-v1'
                and qualification.get('target_kind') == 'native_immediate_win_proof-v1'
                and qualification.get('root_state_sha256') == state and qualification.get('root_actor') == actor
                and qualification.get('root_state', {}).get('currentPlayer') == actor, 'Qualification identity mismatch')
        require(encoded.get('schema') == 'native-immediate-win-encoded-example-v1'
                and encoded.get('source_state_sha256') == state and encoded.get('root_actor') == actor
                and encoded.get('target_kind') == qualification['target_kind'], 'Encoded identity mismatch')
        observation = encoded['observation']
        require(observation.get('size') == 11 and len(observation.get('legal', [])) == 67
                and all(type(x) is bool for x in observation['legal']) and observation['legal'][66]
                and observation['legal'] == qualification['legal_mask'] == proof['legal_mask']
                and sum(observation['legal']) == row['legal_roots'], 'Native mask identities disagree')
        wins = qualification['verified_terminal_roots']
        require(row['verified_winning_indices'] == [66] and len(wins) == 1 and wins[0]['index'] == 66
                and wins[0]['action'] == {'type': 'pass', 'point': None} and wins[0]['value'] == 1
                and wins[0]['winner'] == actor and wins[0]['leaders'] == [actor], 'Qualification win mismatch')
        proof_roots = [item for item in proof['roots'] if item['index'] == 66]
        require(len(proof_roots) == 1 and proof_roots[0]['status'] == 'TERMINAL'
                and proof_roots[0]['value'] == 1 and proof_roots[0]['winner'] == actor
                and proof_roots[0]['after_sha256'] == wins[0]['after_sha256']
                and proof_roots[0]['area'] == wins[0]['area'], 'Proof and qualification win disagree')
        expected_policy = [0] * 67
        expected_policy[66] = 1
        require(encoded.get('policy_mask') is True and encoded.get('value_mask') is True
                and qualification.get('policy_mask') is True and qualification.get('value_mask') is True
                and type(encoded.get('value_target')) is int and encoded['value_target'] == 1
                and qualification.get('value_target') == 1
                and encoded.get('policy_target') == expected_policy == qualification.get('policy_target'),
                'Target mask or immediate-win target mismatch')
        cases.append({'row': row, 'encoded': encoded})

    # Check exact Python core, B source and interpreter bytes used in numerical
    # report. The upstream bridge independently established its own closure.
    ref_sources = {normalized(path): digest for path, digest in numerical['source_and_input_hashes'].items()}
    source_paths = [ROOT / 'web/tools/native_policy_value_core_v1.py',
                    ROOT / 'web/tools/train_defensive_neural_v1.py', Path(sys.executable)]
    bound = {}
    for source in source_paths:
        path = source.resolve(strict=True)
        digest = sha(read(path))
        require(ref_sources.get(normalized(path)) == digest, f'Numerical source drift: {path}')
        bound[str(path)] = digest
    self_path = Path(__file__).resolve(strict=True)
    bound[str(self_path)] = sha(read(self_path))
    guard()
    import torch
    import native_policy_value_core_v1 as core
    guard()
    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    require(torch.cuda.is_available() and torch.__version__ == numerical['torch_version']
            and torch.version.cuda == numerical['cuda_version']
            and torch.cuda.get_device_name(0) == numerical['cuda_device'], 'Numerical environment drift')
    candidate_text = candidate_raw.decode('utf-8', errors='strict')
    results = []
    for case in cases:
        for device in ('cpu', 'cuda'):
            guard()
            row, encoded = case['row'], case['encoded']
            result = core.main({'op': 'grad_smoke', 'candidate_json': candidate_text,
                'candidate_sha256': sha(candidate_raw), 'sample': encoded['observation'], 'device': device,
                'policy_mask': encoded['policy_mask'], 'policy_target': encoded['policy_target'],
                'value_mask': encoded['value_mask'], 'value_target': encoded['value_target']})
            values = (result['loss'], result['value'], result['probabilities'][66], result['gradient_norms']['value2.bias'])
            require(all(isinstance(x, (int, float)) and math.isfinite(x) for x in values)
                    and result['gradient_norms']['value2.bias'] > 0, 'Invalid loss/value/probability/gradient')
            results.append({'state': row['state'], 'source_state_sha256': row['state_sha256'],
                'root_actor': row['actor'], 'device': device, 'target_kind': encoded['target_kind'],
                'combined_loss': result['loss'], 'initial_value_prediction': result['value'],
                'pass_prior': result['probabilities'][66], 'value2_bias_gradient_norm': result['gradient_norms']['value2.bias'],
                'optimizer_step': False})
            guard()
    for path, expected in {**bound, **artifacts, str(bridge_path): BRIDGE_SHA,
                           str(numerical_path): NUMERICAL_SHA, str(candidate_path): sha(candidate_raw)}.items():
        require(sha(read(Path(path))) == expected, f'Source/input drift: {path}')
    guard()
    report = {'schema': 'native-certified-target-loss-smoke-v1', 'status': 'PASS_LOSS_GRADIENT_NOT_TRAINED',
              'bridge_report_sha256': BRIDGE_SHA, 'bridge_protocol_sha256': sha(protocol_raw),
              'numerical_report_sha256': NUMERICAL_SHA, 'candidate_sha256': sha(candidate_raw),
              'source_hashes': bound, 'bridge_artifact_hashes': artifacts, 'results': results,
              'deadline_epoch_ms': DEADLINE_EPOCH_MS, 'elapsed_seconds': time.monotonic() - started,
              'torch_version': torch.__version__, 'cuda_version': torch.version.cuda,
              'cuda_device': torch.cuda.get_device_name(0), 'python_version': sys.version,
              'scope': 'Two previously verified development immediate-PASS wins; combined supplied-target loss and gradients only.',
              'limitations': ['No native replay performed here; the same-engine upstream bridge and its frozen artifacts are trusted.',
                              'No optimizer step, training, updated candidate, independent strength, holdout, or recovery verification.',
                              'The original deadline is cooperative and cannot preempt an individual torch operation.']}
    payload = (json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False) + '\n').encode('utf-8')
    guard()
    with output.open('xb') as file:
        file.write(payload)
        file.flush()
        os.fsync(file.fileno())
    guard()
    print(json.dumps({'status': report['status'], 'output': str(output), 'sha256': sha(payload)}, ensure_ascii=False))


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print(f'{type(exc).__name__}: {exc}', file=sys.stderr)
        sys.exit(1)
