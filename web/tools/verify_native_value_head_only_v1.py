"""Bounded, single-observation Adam contrast; never exports updated weights."""
import argparse
import hashlib
import json
import math
import os
import sys
import time
from pathlib import Path

DEADLINE_EPOCH_MS = 1794981188343
REFERENCE_SHA256 = '1f883f4701f2893420101a44ed558a03ac99ec99a4418607b686d22c6ad96760'
ROOT = Path(__file__).resolve().parents[2]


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
    guard()  # Reject expired runs before importing torch or constructing models.
    parser = argparse.ArgumentParser()
    for flag in ('candidate', 'sample', 'reference-report', 'out'):
        parser.add_argument('--' + flag, required=True)
    args = parser.parse_args()
    for field in ('candidate', 'sample', 'reference_report', 'out'):
        require(Path(getattr(args, field)).is_absolute(), f'Absolute --{field} required')
    candidate_path = Path(args.candidate).resolve(strict=True)
    sample_path = Path(args.sample).resolve(strict=True)
    ref_path = Path(args.reference_report).resolve(strict=True)
    output = Path(args.out)
    scratch = (ROOT / 'working/tmp').resolve(strict=True)
    parent = output.parent.resolve(strict=True)
    require(normalized(parent) == normalized(output.parent) and scratch in parent.parents,
            'Output parent must be a physical directory within local scratch')
    require(not output.exists(), 'Output already exists')
    started = time.monotonic()
    ref_raw, candidate_raw, sample_raw = read(ref_path), read(candidate_path), read(sample_path)
    require(sha(ref_raw) == REFERENCE_SHA256, 'Reference report bytes differ from accepted numerical probe')
    reference, candidate, sample_record = map(parse, (ref_raw, candidate_raw, sample_raw))
    require(reference.get('schema') == 'native-policy-value-core-bounded-verification-v1'
            and reference.get('status') == 'PASS_NUMERICAL_FIXTURE_NOT_TRAINED', 'Invalid reference status')
    require(sha(candidate_raw) == reference.get('candidate_sha256'), 'Candidate differs from numerical probe')
    first = reference['prepared'][0]
    require(first.get('filename') == '00000000.json' and first.get('split') == 'train'
            and sample_path.name == first['filename'] and sha(sample_raw) == first['sha256']
            and sample_record.get('id') == first['id'] and sample_record.get('split') == 'train'
            and sample_record.get('sourceStateHash') == first['state_sha256'], 'First training fixture identity mismatch')
    sample = sample_record['encoded']
    require(sample.get('id') == first['id'] and sample.get('split') == 'train', 'Encoded fixture identity mismatch')

    # Match the exact same numerical core, predecessor, helper, Python executable,
    # and JS orchestrator captured by the prior run. Do not certify their provenance
    # beyond the accepted report's own hashes.
    references = {normalized(path): digest for path, digest in reference['source_and_input_hashes'].items()}
    source_paths = [ROOT / 'web/tools/native_policy_value_core_v1.py',
                    ROOT / 'web/tools/train_defensive_neural_v1.py',
                    ROOT / 'web/tools/verify_native_policy_value_core_v1.py',
                    ROOT / 'web/tools/verify-native-policy-value-core-v1.mjs', Path(sys.executable)]
    bound = {}
    for path in source_paths:
        actual = path.resolve(strict=True)
        digest = sha(read(actual))
        require(references.get(normalized(actual)) == digest, f'Reference source drift: {actual}')
        bound[str(actual)] = digest
    self_path = Path(__file__).resolve(strict=True)
    bound[str(self_path)] = sha(read(self_path))

    guard()
    import torch
    import native_policy_value_core_v1 as core
    guard()
    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    require(torch.cuda.is_available() and torch.__version__ == reference['torch_version']
            and torch.version.cuda == reference['cuda_version']
            and torch.cuda.get_device_name(0) == reference['cuda_device'], 'Reference compute environment differs')
    value_keys = core.VALUE_KEYS
    fixture_device = {}

    def evaluate(model, tensors):
        with torch.no_grad():
            logits, _, value = core.scores(model, tensors)
        return logits.detach().cpu().clone(), float(value.detach().cpu()[0])

    def experiment(device_name, mode):
        guard()
        device = core.device_for(device_name)
        model = core.NativePolicyValue()
        body = core.validate_candidate(candidate, model)
        model.to(device)
        tensors = core.encoded_tensors(sample, body['size'], device)
        params = dict(model.named_parameters())
        policy_keys = set(params) - value_keys
        require(len(policy_keys) == 20 and len(value_keys) == 4, 'Unexpected network parameters')
        if mode == 'head_only':
            for name, param in params.items():
                param.requires_grad_(name in value_keys)
        else:
            require(mode == 'end_to_end', 'Unknown fixture mode')
        before_policy = {name: params[name].detach().cpu().clone() for name in policy_keys}
        before_logits, before_value = evaluate(model, tensors)
        require(before_value == 0, 'Initial value should be neutral')
        optimizer = torch.optim.Adam([p for p in params.values() if p.requires_grad], lr=0.001)
        steps = []
        for _ in range(2):
            guard()
            optimizer.zero_grad(set_to_none=True)
            _, _, value = core.scores(model, tensors)
            loss = (value - 1).square().mean()
            require(bool(torch.isfinite(loss)), 'Nonfinite loss')
            loss.backward()
            norms = {}
            for key in ('input.weight', 'value1.weight', 'value1.bias', 'value2.weight', 'value2.bias'):
                grad = params[key].grad
                norms[key] = None if grad is None else float(grad.detach().norm().cpu())
                require(norms[key] is None or math.isfinite(norms[key]), 'Nonfinite gradient')
            steps.append({'value_before_step': float(value.detach().cpu()[0]), 'loss': float(loss.detach().cpu()),
                          'gradient_norms': norms})
            optimizer.step()
            guard()
        after_logits, after_value = evaluate(model, tensors)
        drift = float((after_logits - before_logits).abs().max())
        require(math.isfinite(drift) and math.isfinite(after_value), 'Nonfinite result')
        exact = all(torch.equal(params[name].detach().cpu(), before_policy[name]) for name in policy_keys)
        if mode == 'head_only':
            require(exact and drift <= 1e-6, 'Head-only fixture changed policy parameters or logits')
            require(all(row['gradient_norms']['input.weight'] is None for row in steps), 'Frozen trunk received gradient')
        else:
            require(steps[0]['gradient_norms']['input.weight'] == 0, 'Initial neutral trunk gradient not zero')
        require(steps[0]['gradient_norms']['value1.weight'] == 0
                and steps[0]['gradient_norms']['value2.bias'] > 0, 'Unexpected neutral-head first gradient')
        guard()
        return {'mode': mode, 'value_before': before_value, 'value_after': after_value,
                'steps': steps, 'policy_tensor_count': len(policy_keys), 'policy_tensors_unchanged_exact': exact,
                'same_sample_policy_logit_max_drift': drift, 'updated_weights_exported': False}

    for name in ('cpu', 'cuda'):
        guard()
        e2e, head = experiment(name, 'end_to_end'), experiment(name, 'head_only')
        prior = reference['gradient_and_two_step_adam'][name]['adam_two_steps']['policy_logit_max_drift']
        require(math.isfinite(prior), 'Invalid reference policy drift')
        e2e['reference_same_fixture_max_drift'] = prior
        e2e['absolute_difference_from_reference'] = abs(e2e['same_sample_policy_logit_max_drift'] - prior)
        require(e2e['absolute_difference_from_reference'] <= 1e-4, 'Prior same-fixture drift did not reproduce')
        fixture_device[name] = {'end_to_end': e2e, 'head_only': head}
        guard()
    for path, expected in bound.items():
        require(sha(read(Path(path))) == expected, f'Source drift: {path}')
    require(sha(read(candidate_path)) == sha(candidate_raw) and sha(read(sample_path)) == sha(sample_raw)
            and sha(read(ref_path)) == REFERENCE_SHA256, 'Input changed during probe')
    guard()
    report = {'schema': 'native-value-head-only-adam-fixture-v1', 'status': 'PASS_BOUNDED_CONTRAST_NOT_TRAINED',
              'candidate_sha256': sha(candidate_raw), 'sample_sha256': sha(sample_raw),
              'sample_id': first['id'], 'reference_report_sha256': REFERENCE_SHA256, 'source_hashes': bound,
              'devices': fixture_device, 'optimizer': {'name': 'Adam', 'learning_rate': 0.001, 'steps': 2,
                  'value_target': 1, 'target_type': 'supplied diagnostic fixture, not observed outcome'},
              'deadline_epoch_ms': DEADLINE_EPOCH_MS, 'elapsed_seconds': time.monotonic() - started,
              'torch_version': torch.__version__, 'cuda_version': torch.version.cuda,
              'cuda_device': torch.cuda.get_device_name(0), 'python_version': sys.version,
              'scope': 'Same candidate and single already-observed training fixture, two isolated value-only Adam updates on each mode/device.',
              'limitations': ['Diagnostic comparison only; no new candidate, formal training, independent strength or resume validation.',
                              'Policy preservation measured on one input plus exact tensor equality; not a general numerical or strength claim.',
                              'The supplied +1 is a fixture, not an authenticated terminal target.',
                              'The absolute deadline is cooperative between steps and cannot preempt a single torch operation.']}
    payload = (json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False) + '\n').encode('utf-8')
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
