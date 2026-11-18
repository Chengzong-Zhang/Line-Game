"""Isolated C policy/value numerical core; no optimizer, trainer or game runner.

JSON stdin / stdout operations: init, migrate, forward, grad_smoke. The caller
validates source trajectories, native legal mask, candidate provenance and
any eventual training eligibility; a valid seal is not a fit receipt.
"""
import hashlib
import json
import math
import sys

import torch
from torch import nn

from train_defensive_neural_v1 import Policy, canonical, seal, unseal

SCHEMA = 'lifeline-native-relation-policy-value-v1'
B_SCHEMA = 'lifeline-defensive-relation-policy-v1'
VALUE_KEYS = {'value1.weight', 'value1.bias', 'value2.weight', 'value2.bias'}


def check(ok, message):
    if not ok:
        raise ValueError(message)


def finite_number(x):
    return type(x) in (int, float) and math.isfinite(x)


class NativePolicyValue(Policy):
    def __init__(self):
        super().__init__()
        self.value1 = nn.Linear(64, 64)
        self.value2 = nn.Linear(64, 1)
        # Neutral initial prediction, not an observed draw or a value label.
        nn.init.zeros_(self.value2.weight)
        nn.init.zeros_(self.value2.bias)

    def forward(self, nodes, adjacency, actions):
        h = torch.relu(self.input(nodes))
        for layer in range(2):
            update = self.selfs[layer](h)
            for relation in range(3):
                update = update + self.relations[layer][relation](torch.bmm(adjacency[:, relation], h))
            h = torch.relu(update)
        pooled = h.mean(dim=1)
        point = self.point2(torch.relu(self.point1(torch.cat(
            (h, pooled[:, None, :].expand_as(h), actions[:, :-1]), dim=-1)))).squeeze(-1)
        pas = self.pass2(torch.relu(self.pass1(torch.cat((pooled, actions[:, -1]), dim=-1))))
        value = torch.tanh(self.value2(torch.relu(self.value1(pooled)))).squeeze(-1)
        return torch.cat((point, pas), dim=1), value


def device_for(name):
    check(name in ('cpu', 'cuda'), 'device must be cpu or cuda')
    check(name != 'cuda' or torch.cuda.is_available(), 'CUDA unavailable')
    return torch.device(name)


def state_from_weights(model, weights, expected_keys):
    check(isinstance(weights, dict) and set(weights) == expected_keys, 'Unexpected or missing weight keys')
    reference = model.state_dict()
    state = {}
    for key in sorted(expected_keys):
        def valid_shape(value, shape):
            if not shape:
                return finite_number(value)
            return isinstance(value, list) and len(value) == shape[0] and all(valid_shape(x, shape[1:]) for x in value)
        check(valid_shape(weights[key], tuple(reference[key].shape)), f'Invalid shape or scalar {key}')
        try:
            tensor = torch.tensor(weights[key], dtype=torch.float32)
        except (TypeError, ValueError, RuntimeError, OverflowError) as exc:
            raise ValueError(f'Invalid tensor {key}') from exc
        check(tensor.shape == reference[key].shape and bool(torch.isfinite(tensor).all()), f'Invalid shape or nonfinite {key}')
        # Old candidate exports float32 lists; reject silent dtype/precision changes.
        check(tensor.tolist() == weights[key], f'Weight is not an exact float32 export: {key}')
        state[key] = tensor
    return state


def validate_candidate(envelope, model):
    check(isinstance(envelope, dict), 'Missing sealed candidate')
    body = unseal(envelope)
    check(isinstance(body, dict) and body.get('schema') == SCHEMA and body.get('runtime_admitted') is False
          and body.get('value_head_trained') is False and body.get('status') == 'UNTRAINED_VALUE_HEAD'
          and type(body.get('size')) is int and body['size'] in (5, 11), 'Invalid candidate scope')
    state = state_from_weights(model, body.get('weights'), set(model.state_dict()))
    check(bool(torch.count_nonzero(state['value2.weight']) == 0)
          and bool(torch.count_nonzero(state['value2.bias']) == 0),
          'Untrained neutral candidate must have zero value2 weight and bias')
    model.load_state_dict(state, strict=True)
    return body


def encoded_tensors(sample, size, device):
    check(isinstance(sample, dict) and sample.get('size') == size, 'Invalid observation size')
    n = size * (size + 1) // 2
    nodes, actions, legal, relations = (sample.get(k) for k in ('nodes', 'actions', 'legal', 'relations'))
    check(isinstance(nodes, list) and len(nodes) == n and all(isinstance(row, list) and len(row) == 13
          and all(finite_number(v) for v in row) for row in nodes), 'Invalid nodes')
    check(isinstance(actions, list) and len(actions) == n + 1 and all(isinstance(row, list) and len(row) == 17
          and all(finite_number(v) for v in row) for row in actions), 'Invalid action features')
    check(all(row[16] == 0 for row in actions[:-1]) and actions[-1] == [0] * 16 + [1], 'Invalid PASS feature')
    check(isinstance(legal, list) and len(legal) == n + 1 and all(type(v) is bool for v in legal)
          and legal[-1], 'Invalid native legal mask')
    check(isinstance(relations, list) and len(relations) == 3, 'Invalid relation count')
    matrices = []
    for relation in relations:
        check(isinstance(relation, list) and len(relation) == n, 'Invalid adjacency shape')
        for i, neighbors in enumerate(relation):
            check(isinstance(neighbors, list) and all(type(j) is int and 0 <= j < n and j != i for j in neighbors)
                  and len(set(neighbors)) == len(neighbors), 'Invalid adjacency neighbor')
        for i, neighbors in enumerate(relation):
            check(all(i in relation[j] for j in neighbors), 'Asymmetric relation')
        matrix = [[0.0] * n for _ in range(n)]
        for i, neighbors in enumerate(relation):
            for j in neighbors:
                matrix[i][j] = 1 / len(neighbors)
        matrices.append(matrix)
    tensors = tuple(torch.tensor([x], device=device, dtype=dtype) for x, dtype in
                    ((nodes, torch.float32), (matrices, torch.float32), (actions, torch.float32), (legal, torch.bool)))
    check(all(bool(torch.isfinite(t).all()) for t in tensors[:3]), 'Observation overflows float32')
    return tensors


def init_candidate(seed, size, old=None, parent_sha=None):
    check(type(seed) is int and 0 <= seed <= 2147483647 and type(size) is int and size in (5, 11), 'Invalid seed or size')
    torch.manual_seed(seed)
    model = NativePolicyValue()
    if old is not None:
        check(isinstance(old, dict) and old.get('schema') == B_SCHEMA and old.get('runtime_admitted') is False
              and old.get('status') == 'FIT_PENDING_SOURCE_RECEIPT_AND_STRENGTH_VERIFICATION'
              and old.get('size') == size and isinstance(old.get('identity'), str)
              and len(old['identity']) == 64 and all(c in '0123456789abcdef' for c in old['identity']), 'Invalid parent scope')
        old_keys = set(model.state_dict()) - VALUE_KEYS
        state = state_from_weights(model, old.get('weights'), old_keys)
        combined = model.state_dict()
        combined.update(state)
        model.load_state_dict(combined, strict=True)
    body = {'schema': SCHEMA, 'size': size, 'runtime_admitted': False, 'value_head_trained': False,
            'status': 'UNTRAINED_VALUE_HEAD', 'initialization': {'seed': seed,
                'mode': 'weights-only-policy-parent' if old is not None else 'random',
                'parent_candidate_sha256': parent_sha, 'parent_identity': old['identity'] if old is not None else None,
                'value2': 'zero-weight-and-bias-neutral-not-a-draw-label',
                'optimizer_and_rng_state_inherited': False},
            'weights': {key: value.detach().cpu().tolist() for key, value in model.state_dict().items()}}
    return seal(body)


def candidate_response(candidate, scope=None):
    # Preserve Python's exact canonical spelling of all floats across a JS
    # transport; re-stringifying the parsed object changes its sealed bytes.
    raw = canonical(candidate)
    result = {'candidate': candidate, 'candidate_json': raw.decode('utf-8'),
              'candidate_sha256': hashlib.sha256(raw).hexdigest()}
    if scope is not None:
        result['scope'] = scope
    return result


def scores(model, tensors):
    nodes, adjacency, actions, legal = tensors
    logits, value = model(nodes, adjacency, actions)
    check(bool(torch.isfinite(logits).all()) and bool(torch.isfinite(value).all()), 'Nonfinite output')
    probabilities = torch.softmax(logits.masked_fill(~legal, -torch.inf), dim=1)
    check(bool(torch.isfinite(probabilities).all()), 'Nonfinite probabilities')
    return logits, probabilities, value


def main(request):
    check(isinstance(request, dict), 'Request must be an object')
    op = request.get('op')
    if op == 'init':
        return candidate_response(init_candidate(request.get('seed'), request.get('size')))
    if op == 'migrate':
        raw = request.get('old_candidate_json')
        check(isinstance(raw, str) and isinstance(request.get('parent_sha256'), str), 'Missing original parent bytes/hash')
        raw_bytes = raw.encode('utf-8')
        actual = hashlib.sha256(raw_bytes).hexdigest()
        check(actual == request['parent_sha256'], 'Parent byte hash mismatch')
        old = unseal(json.loads(raw))
        return candidate_response(init_candidate(request.get('seed'), request.get('size'), old, actual),
                                  'weights only; parent seal/hash checked, source fit receipt not independently verified')
    check(op in ('forward', 'grad_smoke'), 'Unknown operation')
    device = device_for(request.get('device', 'cpu'))
    model = NativePolicyValue()
    candidate_json = request.get('candidate_json')
    candidate_sha256 = request.get('candidate_sha256')
    check(isinstance(candidate_json, str) and isinstance(candidate_sha256, str)
          and hashlib.sha256(candidate_json.encode('utf-8')).hexdigest() == candidate_sha256,
          'Exact candidate_json and its original byte hash are required')
    candidate = json.loads(candidate_json)
    body = validate_candidate(candidate, model)
    model.to(device)
    tensors = encoded_tensors(request.get('sample'), body['size'], device)
    logits, probabilities, value = scores(model, tensors)
    answer = {'logits': logits.detach().cpu()[0].tolist(), 'probabilities': probabilities.detach().cpu()[0].tolist(),
              'value': float(value.detach().cpu()[0]), 'value_perspective': 'actual_actor',
              'scope': 'untrained value prediction, not a win probability'}
    if op == 'grad_smoke':
        pm, vm = request.get('policy_mask'), request.get('value_mask')
        check(type(pm) is bool and type(vm) is bool and (pm or vm), 'Specify at least one valid target')
        loss = None
        if pm:
            target = request.get('policy_target')
            legal = request['sample']['legal']
            check(isinstance(target, list) and len(target) == len(legal) and all(finite_number(x) and x >= 0 for x in target)
                  and all(valid or x == 0 for x, valid in zip(target, legal)) and abs(sum(target) - 1) <= 1e-6,
                  'Invalid policy target')
            policy = torch.tensor([target], device=device, dtype=torch.float32)
            log_policy = torch.log_softmax(logits.masked_fill(~tensors[3], -torch.inf), dim=1)
            loss = -(policy * log_policy.masked_fill(~tensors[3], 0)).sum()
        else:
            check(request.get('policy_target') is None, 'Masked policy target must be null')
        if vm:
            target = request.get('value_target')
            check(finite_number(target) and -1 <= target <= 1, 'Invalid actor value target')
            value_loss = (value - float(target)).square().mean()
            loss = value_loss if loss is None else loss + value_loss
        else:
            check(request.get('value_target') is None, 'Masked value target must be null')
        check(bool(torch.isfinite(loss)), 'Nonfinite smoke loss')
        loss.backward()
        norms = {name: None if p.grad is None else float(p.grad.detach().norm().cpu()) for name, p in model.named_parameters()}
        check(all(v is None or math.isfinite(v) for v in norms.values()), 'Nonfinite smoke gradient')
        answer.update({'loss': float(loss.detach().cpu()), 'gradient_norms': norms,
                       'scope': 'one supplied-target gradient smoke; no optimizer step or training'})
    return answer


if __name__ == '__main__':
    try:
        request = json.loads(sys.stdin.buffer.read().decode('utf-8', errors='strict'))
        print(json.dumps(main(request), separators=(',', ':'), ensure_ascii=False, allow_nan=False))
    except Exception as exc:
        print(f'{type(exc).__name__}: {exc}', file=sys.stderr)
        sys.exit(1)
