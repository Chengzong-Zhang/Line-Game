"""Bounded numerical helper; orchestrator owns input identities and deadlines.

No generated weights leave this process. The two-step optimizer is an isolated
fixture, not training, a candidate, or checkpoint/resume evidence.
"""
import copy
import hashlib
import json
import math
import sys

import torch
import native_policy_value_core_v1 as core

torch.set_num_threads(1)
torch.set_num_interop_threads(1)


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def rejects(name, fn):
    try:
        fn()
    except (ValueError, TypeError, RuntimeError, KeyError, OverflowError):
        return name
    raise AssertionError(f'Expected rejection: {name}')


def sealed_text(body):
    raw = core.canonical(core.seal(body)).decode('utf-8')
    return raw, hashlib.sha256(raw.encode('utf-8')).hexdigest()


def evaluate(model, tensors):
    with torch.no_grad():
        logits, probs, value = core.scores(model, tensors)
    return {'logits': logits[0].cpu().tolist(), 'probabilities': probs[0].cpu().tolist(),
            'value': float(value[0].cpu())}


def main(request):
    text, sha = request['candidate_json'], request['candidate_sha256']
    require(hashlib.sha256(text.encode('utf-8')).hexdigest() == sha, 'Candidate transport hash mismatch')
    envelope = json.loads(text)
    model = core.NativePolicyValue()
    body = core.validate_candidate(envelope, model)
    samples, test_weights = request['samples'], request['test_weights']
    require(len(samples) == 6, 'Exactly six selected samples required')
    require(torch.cuda.is_available(), 'CUDA required for this validation')
    test_state = core.state_from_weights(model, test_weights, set(model.state_dict()))
    results = {}
    for device_name in ('cpu', 'cuda'):
        device = core.device_for(device_name)
        normal = core.NativePolicyValue()
        core.validate_candidate(envelope, normal)
        normal.to(device)
        altered = core.NativePolicyValue()
        altered.load_state_dict(test_state, strict=True)
        altered.to(device)
        rows = []
        for sample in samples:
            tensors = core.encoded_tensors(sample, body['size'], device)
            rows.append({'normal': evaluate(normal, tensors), 'test_only_nonzero_value': evaluate(altered, tensors)})
        first = samples[0]
        common = {'candidate_json': text, 'candidate_sha256': sha, 'sample': first, 'device': device_name}
        value_grad = core.main({**common, 'op': 'grad_smoke', 'policy_mask': False, 'policy_target': None,
                                'value_mask': True, 'value_target': 1})
        vg = value_grad['gradient_norms']
        require(vg['value2.bias'] > 0 and math.isfinite(vg['value2.bias']), 'Missing value2 bias gradient')
        require(vg['value1.weight'] == 0 and vg['input.weight'] == 0, 'Neutral value gradient isolation failed')
        policy_grad = core.main({**common, 'op': 'grad_smoke', 'policy_mask': True, 'policy_target': first['target'],
                                 'value_mask': False, 'value_target': None})
        require(all(policy_grad['gradient_norms'][key] is None for key in core.VALUE_KEYS), 'Policy-only reached value head')
        combined = core.main({**common, 'op': 'grad_smoke', 'policy_mask': True, 'policy_target': first['target'],
                              'value_mask': True, 'value_target': 1})
        require(math.isfinite(combined['loss']) and math.isclose(combined['loss'], policy_grad['loss'] + value_grad['loss'],
                rel_tol=1e-5, abs_tol=1e-5), 'Combined loss differs from policy-only + value-only')

        # Actual two bounded Adam steps: keep only diagnostic scalars, never a candidate.
        demo = core.NativePolicyValue()
        core.validate_candidate(envelope, demo)
        demo.to(device)
        tensors = core.encoded_tensors(first, body['size'], device)
        baseline = evaluate(demo, tensors)['logits']
        optimizer = torch.optim.Adam(demo.parameters(), lr=0.001)
        step_norms = []
        for _ in range(2):
            optimizer.zero_grad(set_to_none=True)
            _, _, prediction = core.scores(demo, tensors)
            loss = (prediction - 1).square().mean()
            require(bool(torch.isfinite(loss)), 'Nonfinite optimizer fixture loss')
            loss.backward()
            params = dict(demo.named_parameters())
            norms = {key: float(params[key].grad.detach().norm().cpu())
                     for key in ('value2.bias', 'value2.weight', 'value1.weight', 'input.weight')}
            require(all(math.isfinite(x) for x in norms.values()), 'Nonfinite optimizer fixture gradients')
            step_norms.append(norms)
            optimizer.step()
        updated = evaluate(demo, tensors)['logits']
        drift = max(abs(a - b) for a, b in zip(baseline, updated))
        require(math.isfinite(drift), 'Nonfinite policy drift')
        results[device_name] = {'rows': rows,
            'value_only_grad': {k: vg[k] for k in ('value2.bias', 'value2.weight', 'value1.weight', 'input.weight')},
            'policy_only_value_grads_are_none': True, 'combined_loss': {'policy_only': policy_grad['loss'],
                'value_only': value_grad['loss'], 'combined': combined['loss']},
            'adam_two_steps': {'gradient_norms': step_norms,
                'policy_logit_max_drift': drift, 'candidate_exported': False}}

    sample = samples[0]
    common = {'op': 'forward', 'candidate_json': text, 'candidate_sha256': sha, 'sample': sample, 'device': 'cpu'}
    neg = []
    neg.append(rejects('wrong_candidate_text_hash', lambda: core.main({**common, 'candidate_sha256': '0' * 64})))
    broken = copy.deepcopy(envelope); broken['sha256'] = '0' * 64
    broken_text = json.dumps(broken, separators=(',', ':'))
    neg.append(rejects('bad_seal_with_matching_outer_hash', lambda: core.main({**common, 'candidate_json': broken_text,
        'candidate_sha256': hashlib.sha256(broken_text.encode()).hexdigest()})))
    for name, mutate in [
        ('nonzero_neutral_value2', lambda b: b['weights']['value2.bias'].__setitem__(0, 0.125)),
        ('wrong_weight_shape', lambda b: b['weights']['value1.bias'].pop()),
        ('extra_weight', lambda b: b['weights'].__setitem__('extra', [0])),
    ]:
        changed = copy.deepcopy(body); mutate(changed); changed_text, changed_hash = sealed_text(changed)
        neg.append(rejects(name, lambda: core.main({**common, 'candidate_json': changed_text, 'candidate_sha256': changed_hash})))
    nan_weights = copy.deepcopy(body['weights']); nan_weights['value1.bias'][0] = float('nan')
    neg.append(rejects('nan_weight', lambda: core.state_from_weights(model, nan_weights, set(model.state_dict()))))
    for name, mutate in [
        ('illegal_mask', lambda x: x['legal'].__setitem__(-1, False)),
        ('nan_node', lambda x: x['nodes'][0].__setitem__(0, float('nan'))),
    ]:
        changed = copy.deepcopy(sample); mutate(changed)
        neg.append(rejects(name, lambda: core.encoded_tensors(changed, body['size'], torch.device('cpu'))))
    changed = copy.deepcopy(sample)
    pair = next(((r, i, ns[0]) for r, rel in enumerate(changed['relations'])
                 for i, ns in enumerate(rel) if ns), None)
    require(pair is not None, 'No relation for asymmetric negative')
    r, i, j = pair; changed['relations'][r][j].remove(i)
    neg.append(rejects('asymmetric_relation', lambda: core.encoded_tensors(changed, body['size'], torch.device('cpu'))))
    neg.append(rejects('all_target_masks_false', lambda: core.main({**common, 'op': 'grad_smoke',
        'policy_mask': False, 'policy_target': None, 'value_mask': False, 'value_target': None})))
    neg.append(rejects('masked_policy_target_not_null', lambda: core.main({**common, 'op': 'grad_smoke',
        'policy_mask': False, 'policy_target': [1], 'value_mask': True, 'value_target': 1})))
    neg.append(rejects('masked_value_target_not_null', lambda: core.main({**common, 'op': 'grad_smoke',
        'policy_mask': True, 'policy_target': sample['target'], 'value_mask': False, 'value_target': 0})))
    legal = sample['legal']
    legal_indices = [i for i, allowed in enumerate(legal) if allowed]
    illegal_indices = [i for i, allowed in enumerate(legal) if not allowed]
    require(len(legal_indices) >= 2 and illegal_indices, 'Target negatives require two legal and one illegal action')
    illegal_target = [0] * len(legal); illegal_target[illegal_indices[0]] = 1
    negative_target = [0] * len(legal); negative_target[legal_indices[0]] = -0.1; negative_target[legal_indices[1]] = 1.1
    nonunit_target = [0] * len(legal); nonunit_target[legal_indices[0]] = 0.5
    for name, target in [('policy_mass_on_illegal_action', illegal_target),
                         ('negative_policy_mass', negative_target), ('nonunit_policy_sum', nonunit_target)]:
        neg.append(rejects(name, lambda: core.main({**common, 'op': 'grad_smoke', 'policy_mask': True,
            'policy_target': target, 'value_mask': False, 'value_target': None})))
    return {'status': 'PY_BOUNDED_NUMERICAL_PROBE', 'torch_version': torch.__version__,
            'cuda_version': torch.version.cuda, 'cuda_device': torch.cuda.get_device_name(0),
            'devices': results, 'rejected': neg,
            'scope': 'fixed development observations, not training, resume, provenance admission or strength'}


if __name__ == '__main__':
    try:
        request = json.loads(sys.stdin.buffer.read().decode('utf-8', errors='strict'))
        print(json.dumps(main(request), separators=(',', ':'), allow_nan=False))
    except Exception as exc:
        print(f'{type(exc).__name__}: {exc}', file=sys.stderr)
        sys.exit(1)
