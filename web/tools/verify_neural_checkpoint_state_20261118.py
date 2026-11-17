"""Compare two sealed fitting checkpoints without running a model or training.

The supervisor owns the wall limit and process tree. This worker loads both
payloads with weights_only=True and map_location=cpu, compares every retained
field, and writes only a bounded report and supervisor progress to run_root.
"""
import argparse
import base64
import copy
import hashlib
import io
import json
import math
import os
import platform
import sys
import uuid
from pathlib import Path

torch = None


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode('utf-8', 'strict')


def unseal(value):
    if not isinstance(value, dict) or set(value) != {'body', 'sha256'}:
        raise ValueError('Invalid checkpoint envelope')
    if value['sha256'] != sha(canonical(value['body'])):
        raise ValueError('Checkpoint envelope seal mismatch')
    return value['body']


def atomic(path, obj):
    raw = canonical(obj)
    temporary = path.with_name(path.name + '.' + uuid.uuid4().hex + '.tmp')
    with temporary.open('xb') as stream:
        stream.write(raw)
        stream.flush()
        os.fsync(stream.fileno())
    if json.loads(temporary.read_bytes().decode('utf-8', 'strict')) != obj:
        raise ValueError('Temporary output validation failed')
    os.replace(temporary, path)


def progress(path, identity, status, units, error=None):
    body = {'identity': identity, 'status': status, 'progress_units': units}
    if error is not None:
        body['error'] = error
    atomic(path, {**body, 'integrity': sha(canonical(body))})


def read_checkpoint(path, expected_hash):
    raw = path.read_bytes()
    actual = sha(raw)
    if actual != expected_hash:
        raise ValueError('Checkpoint bytes changed since job creation')
    envelope = unseal(json.loads(raw.decode('utf-8', 'strict')))
    if not isinstance(envelope, dict) or set(envelope) != {'identity', 'payload_sha256', 'payload'}:
        raise ValueError('Unexpected checkpoint body')
    payload = base64.b64decode(envelope['payload'], validate=True)
    payload_hash = sha(payload)
    if payload_hash != envelope['payload_sha256']:
        raise ValueError('Checkpoint payload SHA-256 mismatch')
    state = torch.load(io.BytesIO(payload), map_location='cpu', weights_only=True)
    required = {'model', 'optimizer', 'cpu_rng', 'cuda_rng', 'generator_rng', 'step', 'identity'}
    if not isinstance(state, dict) or not required.issubset(state) or state['identity'] != envelope['identity']:
        raise ValueError('Checkpoint state fields or identity invalid')
    if type(state['step']) is not int or state['step'] < 0:
        raise ValueError('Checkpoint step invalid')
    return state, {'path': str(path), 'sha256': actual, 'payload_sha256': payload_hash,
                   'identity': state['identity'], 'step': state['step']}


def key_token(value):
    # Dict keys in these checkpoint formats are scalars or tuples. Comparing
    # type as well as value avoids Python treating True and 1 as the same key.
    if type(value) in (str, int, bool, bytes, type(None)):
        return (type(value).__name__, value)
    if type(value) is float and math.isfinite(value):
        return ('float', value)
    if type(value) is tuple:
        return ('tuple', tuple(key_token(part) for part in value))
    raise ValueError('Unsupported checkpoint mapping key type: ' + type(value).__name__)


def compare(left, right, path, stats):
    stats['nodes'] += 1
    if type(left) is not type(right):
        stats['mismatches'].append(path + ': different types')
        return
    if isinstance(left, torch.Tensor):
        stats['tensors'] += 1
        if (left.dtype != right.dtype or left.shape != right.shape or left.layout != right.layout
                or left.requires_grad != right.requires_grad):
            stats['mismatches'].append(path + ': tensor dtype, shape, layout or grad flag differs')
        elif not torch.equal(left, right):
            stats['mismatches'].append(path + ': tensor values differ under torch.equal')
        return
    if isinstance(left, dict):
        left_keys = {key_token(key): key for key in left}
        right_keys = {key_token(key): key for key in right}
        if left_keys.keys() != right_keys.keys():
            stats['mismatches'].append(path + ': mapping keys differ')
            return
        for token, key in left_keys.items():
            compare(left[key], right[right_keys[token]], path + '[' + repr(key) + ']', stats)
        left_attrs = getattr(left, '__dict__', {})
        right_attrs = getattr(right, '__dict__', {})
        if left_attrs or right_attrs:
            compare(left_attrs, right_attrs, path + '.__dict__', stats)
        return
    if isinstance(left, (list, tuple)):
        if len(left) != len(right):
            stats['mismatches'].append(path + ': sequence lengths differ')
            return
        for index, (a, b) in enumerate(zip(left, right)):
            compare(a, b, path + '[' + str(index) + ']', stats)
        return
    if type(left) in (str, int, float, bool, bytes, type(None)) or isinstance(left, (torch.dtype, torch.device)):
        if left != right:
            stats['mismatches'].append(path + ': scalar values differ')
        return
    raise ValueError('Unsupported checkpoint value type at ' + path + ': ' + type(left).__name__)


def verify_negative_controls(state):
    # Work on deep copies of the real checkpoint components. Neither the
    # original object nor either on-disk checkpoint is modified.
    original_state_snapshot = copy.deepcopy(state)
    original_optimizer = state['optimizer']
    altered_optimizer = copy.deepcopy(original_optimizer)
    original_average = None
    changed_average = None
    for key, original_entry in original_optimizer['state'].items():
        if isinstance(original_entry, dict) and isinstance(original_entry.get('exp_avg'), torch.Tensor):
            original_average = original_entry['exp_avg']
            changed_average = altered_optimizer['state'][key]['exp_avg']
            if original_average.numel():
                break
    if (original_average is None or not original_average.numel() or not original_average.is_floating_point()
            or changed_average is None):
        raise ValueError('Negative control requires a nonempty floating Adam exp_avg tensor')
    original_snapshot = original_average.clone()
    index = (0,) * changed_average.ndim
    first = changed_average[index].item()
    if not math.isfinite(first):
        raise ValueError('Negative control Adam element is nonfinite')
    changed_average[index] = -first if first != 0 else 1
    stats = {'nodes': 0, 'tensors': 0, 'mismatches': []}
    compare(original_optimizer, altered_optimizer, 'optimizer', stats)
    if not any('tensor values differ under torch.equal' in entry for entry in stats['mismatches']):
        raise ValueError('Comparator failed to reject altered Adam tensor')
    if not torch.equal(original_average, original_snapshot):
        raise ValueError('Negative control modified original optimizer')
    optimizer_control = {'rejected': True, 'mismatch_count': len(stats['mismatches']),
                         'examples': stats['mismatches'][:20]}

    original_rng = state['generator_rng']
    altered_rng = copy.deepcopy(original_rng)
    if (not isinstance(original_rng, torch.Tensor) or original_rng.dtype != torch.uint8
            or original_rng.ndim != 1 or not original_rng.numel()):
        raise ValueError('Negative control requires a nonempty byte generator RNG tensor')
    original_rng_snapshot = original_rng.clone()
    altered_rng[0] = int(altered_rng[0].item()) ^ 1
    stats = {'nodes': 0, 'tensors': 0, 'mismatches': []}
    compare(original_rng, altered_rng, 'generator_rng', stats)
    if not any('tensor values differ under torch.equal' in entry for entry in stats['mismatches']):
        raise ValueError('Comparator failed to reject altered generator RNG byte')
    if not torch.equal(original_rng, original_rng_snapshot):
        raise ValueError('Negative control modified original generator RNG')
    state_check = {'nodes': 0, 'tensors': 0, 'mismatches': []}
    compare(state, original_state_snapshot, 'original_state', state_check)
    if state_check['mismatches']:
        raise ValueError('Negative controls changed the original checkpoint state')
    return {'optimizer_tensor_alteration': optimizer_control,
            'generator_rng_byte_alteration': {'rejected': True, 'mismatch_count': len(stats['mismatches']),
                                              'examples': stats['mismatches'][:20]},
            'original_state_unchanged': {'equal': True, 'nodes': state_check['nodes'], 'tensors': state_check['tensors']}}


def parser():
    result = argparse.ArgumentParser()
    for key in ('pair', 'run-root', 'left', 'right', 'left-sha256', 'right-sha256',
                'checker-sha256', 'python-sha256', 'identity'):
        result.add_argument('--' + key, required=True)
    return result


def main(args):
    global torch
    import torch as torch_module
    torch = torch_module
    run = Path(args.run_root).resolve()
    run.mkdir(parents=True, exist_ok=True)
    progress_path = run / 'progress.json'
    report_path = run / 'comparison.json'
    python_path = Path(sys.executable).resolve()
    checker_path = Path(__file__).resolve()
    sources = ((checker_path, args.checker_sha256), (python_path, args.python_sha256))
    for source, expected in sources:
        if sha(source.read_bytes()) != expected:
            raise ValueError('Checker or Python executable changed')
    torch.set_num_threads(1)
    left, left_meta = read_checkpoint(Path(args.left).resolve(), args.left_sha256)
    right, right_meta = read_checkpoint(Path(args.right).resolve(), args.right_sha256)
    if left_meta['identity'] != right_meta['identity']:
        raise ValueError('Checkpoint training identities differ')
    prior_units = 0
    if progress_path.exists():
        previous = json.loads(progress_path.read_bytes().decode('utf-8', 'strict'))
        integrity = previous.pop('integrity', None)
        if (integrity != sha(canonical(previous)) or previous.get('identity') != args.identity
                or type(previous.get('progress_units')) is not int or previous['progress_units'] not in (0, 1)
                or previous.get('status') not in ('RUNNING', 'COMPLETE')):
            raise ValueError('Existing progress identity or integrity invalid')
        prior_units = previous['progress_units']
    progress(progress_path, args.identity, 'RUNNING', prior_units)
    negative_controls = verify_negative_controls(left)
    names = sorted(set(left) | set(right))
    fields = {}
    equal = True
    for name in names:
        stats = {'nodes': 0, 'tensors': 0, 'mismatches': []}
        if name not in left or name not in right:
            stats['mismatches'].append(name + ': field missing')
        else:
            compare(left[name], right[name], name, stats)
        equal = equal and not stats['mismatches']
        fields[name] = {'equal': not stats['mismatches'], 'nodes': stats['nodes'], 'tensors': stats['tensors'],
                        'mismatch_count': len(stats['mismatches']), 'examples': stats['mismatches'][:20]}
    for source, expected in (*sources, (Path(args.left).resolve(), args.left_sha256),
                             (Path(args.right).resolve(), args.right_sha256)):
        if sha(source.read_bytes()) != expected:
            raise ValueError('Source bytes changed while comparing')
    body = {'schema': 'lifeline-neural-checkpoint-state-comparison-v1', 'identity': args.identity,
            'pair': args.pair, 'status': 'EQUAL' if equal else 'MISMATCH', 'left': left_meta, 'right': right_meta,
            'fields': fields, 'negative_controls': negative_controls,
            'comparison': 'recursive exact types, tensor dtype/shape/layout/grad and torch.equal',
            'checker_sha256': args.checker_sha256, 'python_sha256': args.python_sha256,
            'environment': {'python': platform.python_version(), 'torch': str(torch.__version__), 'map_location': 'cpu'},
            'scope': 'final saved checkpoints; no training, teacher replay, game or strength evaluation'}
    envelope = {'body': body, 'sha256': sha(canonical(body))}
    if report_path.exists():
        old = json.loads(report_path.read_bytes().decode('utf-8', 'strict'))
        if old != envelope:
            raise ValueError('Existing comparison receipt differs or is corrupt')
    else:
        atomic(report_path, envelope)
    if not equal:
        progress(progress_path, args.identity, 'FATAL', prior_units, 'Checkpoint state mismatch')
        return 78
    progress(progress_path, args.identity, 'COMPLETE', 1)
    print(json.dumps({'status': 'EQUAL', 'pair': args.pair, 'report_sha256': sha(report_path.read_bytes())}))
    return 0


if __name__ == '__main__':
    parsed = parser().parse_args()
    try:
        sys.exit(main(parsed))
    except Exception as exc:
        message = type(exc).__name__ + ': ' + str(exc)
        try:
            # Preserve monotonic progress if a previously completed job is
            # rechecked and subsequently detects corruption.
            current = Path(parsed.run_root) / 'progress.json'
            units = 0
            if current.exists():
                previous_bytes = current.read_bytes()
                try:
                    previous = json.loads(previous_bytes.decode('utf-8', 'strict'))
                    integrity = previous.pop('integrity', None)
                    if integrity != sha(canonical(previous)) or previous.get('identity') != parsed.identity:
                        raise ValueError('Previous progress identity or integrity invalid')
                    if previous.get('progress_units') == 1:
                        units = 1
                except Exception:
                    # Keep the original evidence if it cannot safely be used.
                    rejected = current.with_name('progress-rejected-' + uuid.uuid4().hex + '.json')
                    with rejected.open('xb') as stream:
                        stream.write(previous_bytes)
                        stream.flush()
                        os.fsync(stream.fileno())
            progress(current, parsed.identity, 'FATAL', units, message[:1000])
        except Exception as progress_error:
            print('Unable to record FATAL progress: ' + str(progress_error), file=sys.stderr)
        print(message, file=sys.stderr)
        sys.exit(78)
