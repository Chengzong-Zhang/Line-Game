"""Isolated numerical forward check for a sealed, trained C candidate.

This does not prove native game semantics, candidate strength, or product admission.
Reads one UTF-8 request from stdin and writes a single JSON result to stdout.
"""
import hashlib
import json
import math
import platform
import sys
import time
from pathlib import Path

import torch
import native_policy_value_core_v1 as core


DEADLINE = 1794985492103
REPO = Path(__file__).resolve().parents[2]
SOURCES = ('web/tools/verify_native_trained_forward_v1.py', 'web/tools/native_policy_value_core_v1.py',
           'web/tools/train_defensive_neural_v1.py')


def check(condition, message):
    if not condition:
        raise ValueError(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def before_deadline():
    check(time.time() * 1000 < DEADLINE, 'Engineering window deadline expired')


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        check(key not in result, 'Duplicate JSON key')
        result[key] = value
    return result


def load_json(text):
    return json.loads(text, object_pairs_hook=unique_object,
                      parse_constant=lambda value: (_ for _ in ()).throw(ValueError('Nonfinite JSON number')))


def main(request, request_sha):
    before_deadline()
    check(isinstance(request, dict) and set(request) == {'schema', 'candidate_json', 'candidate_sha256', 'samples', 'deadline_epoch_ms'}
          and request['schema'] == 'native-trained-forward-request-v1'
          and type(request['deadline_epoch_ms']) is int and request['deadline_epoch_ms'] == DEADLINE
          and isinstance(request['candidate_json'], str) and isinstance(request['candidate_sha256'], str)
          and len(request['candidate_sha256']) == 64
          and all(c in '0123456789abcdef' for c in request['candidate_sha256'])
          and isinstance(request['samples'], list) and 0 < len(request['samples']) <= 32,
          'Invalid request')
    candidate_bytes = request['candidate_json'].encode('utf-8', errors='strict')
    check(sha(candidate_bytes) == request['candidate_sha256'], 'Candidate original bytes hash mismatch')
    body = core.unseal(load_json(request['candidate_json']))
    config = body.get('config') if isinstance(body, dict) else None
    check(isinstance(config, dict) and body.get('schema') == 'lifeline-native-relation-policy-value-trained-v1'
          and body.get('status') == 'FIT_PENDING_STRENGTH_VERIFICATION'
          and body.get('runtime_admitted') is False and body.get('value_head_trained') is True
          and type(body.get('size')) is int and body['size'] in (5, 11)
          and type(config.get('testOnly')) is bool and config.get('size') == body['size']
          and body['size'] == (5 if config['testOnly'] else 11)
          and config.get('mode') in ('head_only', 'joint')
          and type(config.get('totalUpdates')) is int and config['totalUpdates'] > 0
          and type(body.get('step')) is int and body['step'] == config['totalUpdates'],
          'Invalid trained candidate metadata')
    check(torch.cuda.is_available(), 'CUDA is required for the CPU/CUDA comparison')
    source_hashes = {path: sha((REPO / path).read_bytes()) for path in SOURCES}
    sample_hashes = [sha(core.canonical(sample)) for sample in request['samples']]
    environment = {'python': platform.python_version(), 'python_executable_sha256': sha(Path(sys.executable).read_bytes()),
                   'torch': str(torch.__version__), 'cuda': torch.version.cuda,
                   'gpu': torch.cuda.get_device_name(0), 'cudnn': torch.backends.cudnn.version()}
    results = []
    for device in ('cpu', 'cuda'):
        before_deadline()
        model = core.NativePolicyValue()
        keys = set(model.state_dict())
        check(len(keys) == 24, 'Unexpected native model tensor count')
        model.load_state_dict(core.state_from_weights(model, body.get('weights'), keys), strict=True)
        model.to(device).eval()
        for i, sample in enumerate(request['samples']):
            before_deadline()
            tensors = core.encoded_tensors(sample, body['size'], device)
            with torch.no_grad():
                logits, probabilities, value = core.scores(model, tensors)
            if device == 'cuda':
                torch.cuda.synchronize()
            before_deadline()
            result = {'sample_index': i, 'sample_sha256': sample_hashes[i], 'device': device,
                      'logits': logits.detach().cpu()[0].tolist(),
                      'probabilities': probabilities.detach().cpu()[0].tolist(),
                      'value': float(value.detach().cpu()[0])}
            check(all(math.isfinite(x) for x in result['logits'] + result['probabilities'])
                  and math.isfinite(result['value']), 'Nonfinite output')
            results.append(result)
        before_deadline()
    check(source_hashes == {path: sha((REPO / path).read_bytes()) for path in SOURCES}, 'Source changed during check')
    before_deadline()
    return {'schema': 'native-trained-forward-result-v1', 'candidate_sha256': request['candidate_sha256'],
            'request_sha256': request_sha, 'sample_sha256': sample_hashes, 'source_sha256': source_hashes,
            'environment': environment, 'results': results,
            'scope': 'Synthetic recovery-trained weights numerical check only; not product admission or strength verification. Actor and rule semantics depend on upstream encoding.'}


if __name__ == '__main__':
    try:
        check(len(sys.argv) == 1, 'Pass one JSON request on stdin')
        raw = sys.stdin.buffer.read()
        response = main(load_json(raw.decode('utf-8', errors='strict')), sha(raw))
        print(json.dumps(response, ensure_ascii=False, allow_nan=False, separators=(',', ':')))
    except Exception as exc:
        print(f'{type(exc).__name__}: {exc}', file=sys.stderr)
        sys.exit(1)
