"""Isolated policy-only fit, called by the qualified JS loader; no game simulation."""
import base64
import hashlib
import io
import json
import math
import os
import platform
import sys
import time
import uuid
from pathlib import Path

os.environ.setdefault('CUBLAS_WORKSPACE_CONFIG', ':4096:8')
import torch
from torch import nn


def canonical(obj):
    return json.dumps(obj, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode('utf-8')


def sha(data):
    return hashlib.sha256(data).hexdigest()


def seal(obj):
    return {'body': obj, 'sha256': sha(canonical(obj))}


def unseal(obj):
    if set(obj) != {'body', 'sha256'} or sha(canonical(obj['body'])) != obj['sha256']:
        raise ValueError('Corrupt sealed record')
    return obj['body']


def read_record(path):
    return unseal(json.loads(path.read_text(encoding='utf-8')))


def atomic_value(path, value):
    raw = canonical(value)
    tmp = path.with_name(path.name + '.' + uuid.uuid4().hex + '.tmp')
    with tmp.open('xb') as f:
        f.write(raw)
        f.flush()
        os.fsync(f.fileno())
    if json.loads(tmp.read_text(encoding='utf-8')) != value:
        raise ValueError('Temporary record validation failed')
    os.replace(tmp, path)


def atomic(path, record):
    atomic_value(path, seal(record))


def read_progress(path):
    value = json.loads(path.read_text(encoding='utf-8'))
    integrity = value.pop('integrity', None)
    if integrity != sha(canonical(value)):
        raise ValueError('Corrupt progress record')
    return value


class Policy(nn.Module):
    def __init__(self):
        super().__init__()
        self.input = nn.Linear(13, 64)
        self.selfs = nn.ModuleList([nn.Linear(64, 64) for _ in range(2)])
        self.relations = nn.ModuleList([nn.ModuleList([nn.Linear(64, 64, bias=False) for _ in range(3)]) for _ in range(2)])
        self.point1 = nn.Linear(64 + 64 + 17, 64)
        self.point2 = nn.Linear(64, 1)
        self.pass1 = nn.Linear(64 + 17, 64)
        self.pass2 = nn.Linear(64, 1)

    def forward(self, nodes, adjacency, actions):
        h = torch.relu(self.input(nodes))
        for layer in range(2):
            update = self.selfs[layer](h)
            for relation in range(3):
                update = update + self.relations[layer][relation](torch.bmm(adjacency[:, relation], h))
            h = torch.relu(update)
        pooled = h.mean(dim=1)
        point = self.point2(torch.relu(self.point1(torch.cat((h, pooled[:, None, :].expand_as(h), actions[:, :-1]), dim=-1)))).squeeze(-1)
        pas = self.pass2(torch.relu(self.pass1(torch.cat((pooled, actions[:, -1]), dim=-1))))
        return torch.cat((point, pas), dim=1)


def make_tensors(rows, device):
    n = len(rows[0]['nodes'])
    nodes, adj, acts, mask, target = [], [], [], [], []
    for row in rows:
        if len(row['nodes']) != n or len(row['relations']) != 3 or len(row['actions']) != n + 1:
            raise ValueError('Mixed or malformed board shapes')
        if len(row['legal']) != n + 1 or len(row['target']) != n + 1 or not row['legal'][-1]:
            raise ValueError('Malformed legal actions')
        if any(len(a) != 17 for a in row['actions']) or any(len(v) != 13 for v in row['nodes']):
            raise ValueError('Malformed feature vectors')
        if any(not math.isfinite(x) for seq in (row['nodes'] + row['actions']) for x in seq):
            raise ValueError('Nonfinite features')
        if any(not math.isfinite(x) or x < 0 or (x and not valid) for x, valid in zip(row['target'], row['legal'])) or abs(sum(row['target']) - 1) > 1e-5:
            raise ValueError('Invalid teacher distribution')
        matrices = []
        for relation in row['relations']:
            if len(relation) != n:
                raise ValueError('Invalid relation')
            matrix = [[0.0] * n for _ in range(n)]
            for i, neighbors in enumerate(relation):
                if len(set(neighbors)) != len(neighbors) or any(type(j) is not int or j < 0 or j >= n or j == i for j in neighbors):
                    raise ValueError('Invalid relation neighbor')
                for j in neighbors:
                    if i not in relation[j]:
                        raise ValueError('Asymmetric relation')
                    matrix[i][j] = 1 / len(neighbors)
            matrices.append(matrix)
        nodes.append(row['nodes']); adj.append(matrices); acts.append(row['actions'])
        mask.append(row['legal']); target.append(row['target'])
    return tuple(torch.tensor(x, device=device, dtype=dtype) for x, dtype in
                 ((nodes, torch.float32), (adj, torch.float32), (acts, torch.float32),
                  (mask, torch.bool), (target, torch.float32)))


def loss(model, tensors):
    nodes, adj, actions, legal, target = tensors
    logits = model(nodes, adj, actions).masked_fill(~legal, -1e9)
    value = -(target * torch.log_softmax(logits, dim=1)).sum(dim=1).mean()
    if not torch.isfinite(value):
        raise ValueError('Nonfinite loss')
    return value


def mean_loss(model, rows, device, batch_size):
    total = 0.0
    for start in range(0, len(rows), batch_size):
        chunk = rows[start:start + batch_size]
        total += float(loss(model, make_tensors(chunk, device)).cpu()) * len(chunk)
    return total / len(rows)


def verify_candidate():
    raw = sys.stdin.buffer.read()
    candidate = unseal(json.loads(raw.decode('utf-8', errors='strict')))
    if candidate.get('schema') != 'lifeline-defensive-relation-policy-v1' or candidate.get('runtime_admitted') is not False:
        raise ValueError('Invalid candidate schema')
    weights = candidate['weights']
    model = Policy()
    tensors = {name: torch.tensor(value, dtype=torch.float32) for name, value in weights.items()}
    if any(not torch.isfinite(tensor).all() for tensor in tensors.values()):
        raise ValueError('Nonfinite candidate tensor')
    model.load_state_dict(tensors, strict=True)
    print(json.dumps({'sha256': sha(raw), 'identity': candidate['identity']}))
    return 0


def inspect_checkpoint():
    supplied = json.loads(sys.stdin.buffer.read().decode('utf-8', errors='strict'))
    proof = unseal(supplied['proof'])
    raw = base64.b64decode(supplied['checkpoint'], validate=True)
    if sha(raw) != proof['checkpoint_sha256']:
        raise ValueError('Kill proof checkpoint mismatch')
    envelope = unseal(json.loads(raw))
    payload = base64.b64decode(envelope['payload'], validate=True)
    if sha(payload) != envelope['payload_sha256']:
        raise ValueError('Checkpoint payload corruption')
    state = torch.load(io.BytesIO(payload), map_location='cpu', weights_only=True)
    if (state['identity'] != envelope['identity'] or state['identity'] != proof['identity']
            or type(state['step']) is not int or state['step'] != proof['step']):
        raise ValueError('Checkpoint identity or step mismatch')
    for name in ('model', 'optimizer', 'cpu_rng', 'cuda_rng', 'generator_rng'):
        if name not in state:
            raise ValueError('Checkpoint lacks required recovery state')
    print(json.dumps({'sha256': sha(raw), 'identity': state['identity'], 'step': state['step'], 'proof': proof}))
    return 0


def kill_test_parent_in_guardian(run, job_name, step, identity, progress_identity, cp_path):
    """Test-only crash after a durable update; the guardian must drain this child."""
    if os.name != 'nt' or not isinstance(job_name, str) or not job_name.startswith('Local\\LIFELINE-J-'):
        raise ValueError('Test kill requires the named Windows guardian job')
    import ctypes
    from ctypes import wintypes
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    kernel.OpenJobObjectW.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.LPCWSTR]
    kernel.OpenJobObjectW.restype = wintypes.HANDLE
    kernel.GetCurrentProcess.restype = wintypes.HANDLE
    kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.IsProcessInJob.argtypes = [wintypes.HANDLE, wintypes.HANDLE, ctypes.POINTER(wintypes.BOOL)]
    kernel.IsProcessInJob.restype = wintypes.BOOL
    kernel.TerminateProcess.argtypes = [wintypes.HANDLE, wintypes.UINT]
    kernel.TerminateProcess.restype = wintypes.BOOL
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    job = kernel.OpenJobObjectW(4, False, job_name)
    parent_pid = os.getppid()
    parent = kernel.OpenProcess(0x1001, False, parent_pid)  # QUERY_LIMITED_INFORMATION | TERMINATE
    if not job or not parent:
        raise ValueError('Cannot open test guardian job or parent')
    try:
        for handle in (kernel.GetCurrentProcess(), parent):
            inside = wintypes.BOOL()
            if not kernel.IsProcessInJob(handle, job, ctypes.byref(inside)) or not inside.value:
                raise ValueError('Test process tree is outside the guardian job')
        snapshot = cp_path.read_bytes()
        snapshot_tmp = run / 'test-kill-checkpoint.json.tmp'
        with snapshot_tmp.open('xb') as f:
            f.write(snapshot); f.flush(); os.fsync(f.fileno())
        os.replace(snapshot_tmp, run / 'test-kill-checkpoint.json')
        atomic(run / 'test-kill-proof.json', {'identity': identity, 'progress_identity': progress_identity,
               'step': step, 'checkpoint_sha256': sha(snapshot), 'parent_pid': parent_pid,
               'python_pid': os.getpid(), 'guardian_job': job_name})
        if not kernel.TerminateProcess(parent, 79):
            raise OSError(ctypes.get_last_error(), 'Cannot terminate test worker')
        # The Job Object guardian must terminate this still-live Python child.
        time.sleep(30)
        raise RuntimeError('Guardian did not terminate test child')
    finally:
        kernel.CloseHandle(parent)
        kernel.CloseHandle(job)


def main():
    run = Path(sys.argv[1]).resolve()
    request = json.loads(sys.stdin.buffer.read().decode('utf-8', errors='strict'))
    config, rows = request['config'], request['samples']
    test_kill_step = request.get('testKillStep')
    if test_kill_step is not None and (not config['testOnly'] or type(test_kill_step) is not int
                                       or not 0 < test_kill_step < config['totalUpdates']):
        raise ValueError('Invalid test kill configuration')
    prepared_units, progress_identity = request['preparedUnits'], request['progressIdentity']
    if prepared_units != len(rows) or not isinstance(progress_identity, str) or len(progress_identity) != 64:
        raise ValueError('Invalid preparation/progress identity')
    sizes = {r['size'] for r in rows}
    if len(sizes) != 1 or sizes != ({5} if config['testOnly'] else {11}):
        raise ValueError('Unsupported or mixed board sizes')
    train = [r for r in rows if r['split'] == 'train']
    val = [r for r in rows if r['split'] == 'validation']
    if not train or not val or len(train) + len(val) != len(rows):
        raise ValueError('Invalid data splits')
    device = torch.device(config['device'])
    if device.type == 'cuda' and not torch.cuda.is_available():
        raise ValueError('CUDA requested but unavailable')
    environment = {'python': platform.python_version(), 'torch': torch.__version__,
                   'cuda': torch.version.cuda, 'device': str(device),
                   'python_executable_sha256': sha(Path(sys.executable).read_bytes()),
                   'cudnn': torch.backends.cudnn.version(),
                   'cublas_workspace_config': os.environ['CUBLAS_WORKSPACE_CONFIG'],
                   'gpu': torch.cuda.get_device_name(device) if device.type == 'cuda' else None}
    identity = sha(canonical({'config': config, 'environment': environment, 'encoded': sha(canonical(rows))}))
    cp_path, progress_path, candidate_path = (run / x for x in ('neural-checkpoint.json', 'progress.json', 'candidate.json'))
    # Preserve incomplete temporary writes instead of mistaking them for commits.
    for name in ('neural-checkpoint.json', 'progress.json', 'candidate.json'):
        for tmp in run.glob(name + '.*.tmp'):
            os.replace(tmp, tmp.with_name(tmp.name + '.orphan-' + uuid.uuid4().hex))
    if cp_path.exists() and not request['resume']:
        raise ValueError('Existing checkpoint requires explicit --resume')
    if not cp_path.exists() and candidate_path.exists():
        raise ValueError('Candidate exists without checkpoint')
    torch.manual_seed(config['seed'])
    if device.type == 'cuda':
        torch.cuda.manual_seed_all(config['seed'])
    torch.use_deterministic_algorithms(True)
    model = Policy().to(device)
    optimizer = torch.optim.Adam(model.parameters(), lr=config['learningRate'])
    generator = torch.Generator(device='cpu').manual_seed(config['seed'] + 1)
    step = 0
    if cp_path.exists():
        envelope = read_record(cp_path)
        if envelope['identity'] != identity:
            raise ValueError('Checkpoint identity mismatch')
        raw = base64.b64decode(envelope['payload'], validate=True)
        if sha(raw) != envelope['payload_sha256']:
            raise ValueError('Checkpoint payload corruption')
        state = torch.load(io.BytesIO(raw), map_location='cpu', weights_only=True)
        if state['identity'] != identity or not 0 <= state['step'] <= config['totalUpdates']:
            raise ValueError('Checkpoint state mismatch')
        model.load_state_dict(state['model'], strict=True)
        optimizer.load_state_dict(state['optimizer'])
        torch.set_rng_state(state['cpu_rng'])
        if device.type == 'cuda':
            torch.cuda.set_rng_state_all(state['cuda_rng'])
        generator.set_state(state['generator_rng'])
        step = state['step']
    if progress_path.exists():
        progress = read_progress(progress_path)
        if (progress['identity'] != progress_identity or progress['total_samples'] != prepared_units
                or progress['completed_samples'] != prepared_units or progress['total_updates'] != config['totalUpdates']
                or not 0 <= progress['completed_updates'] <= step
                or progress['progress_units'] != prepared_units + progress['completed_updates']
                or progress.get('training_identity', identity) != identity):
            raise ValueError('Progress identity or sequence corruption')
    else:
        raise ValueError('Missing preparation progress')
    if candidate_path.exists():
        old = read_record(candidate_path)
        if old['identity'] != identity or step != config['totalUpdates']:
            raise ValueError('Candidate identity or sequence corruption')
        if old['weights'] != {name: tensor.detach().cpu().tolist() for name, tensor in model.state_dict().items()}:
            raise ValueError('Candidate weights disagree with checkpoint')
    def save(status):
        state = {'identity': identity, 'step': step, 'model': model.state_dict(), 'optimizer': optimizer.state_dict(),
                 'cpu_rng': torch.get_rng_state(), 'cuda_rng': torch.cuda.get_rng_state_all() if device.type == 'cuda' else [],
                 'generator_rng': generator.get_state()}
        buffer = io.BytesIO(); torch.save(state, buffer); raw = buffer.getvalue()
        atomic(cp_path, {'identity': identity, 'payload_sha256': sha(raw), 'payload': base64.b64encode(raw).decode('ascii')})
        progress = {'identity': progress_identity, 'training_identity': identity, 'status': status,
                    'progress_units': prepared_units + step, 'completed_samples': prepared_units,
                    'total_samples': prepared_units, 'completed_updates': step, 'total_updates': config['totalUpdates']}
        atomic_value(progress_path, {**progress, 'integrity': sha(canonical(progress))})
    started, units = time.monotonic(), 0
    while step < config['totalUpdates']:
        for flag, status in (('STOP', 'STOPPED'), ('PAUSE', 'PAUSED')):
            if (run / flag).exists():
                save(status); return 75
        if units >= request['maxUnits'] or time.monotonic() - started >= request['maxSeconds']:
            save('YIELDED'); return 75
        indices = torch.randint(len(train), (config['batchSize'],), generator=generator).tolist()
        batch = make_tensors([train[i] for i in indices], device)
        optimizer.zero_grad(set_to_none=True)
        v = loss(model, batch); v.backward()
        if any(p.grad is not None and not torch.isfinite(p.grad).all() for p in model.parameters()):
            raise ValueError('Nonfinite gradient')
        optimizer.step()
        if any(not torch.isfinite(p).all() for p in model.parameters()):
            raise ValueError('Nonfinite model')
        step += 1; units += 1; save('RUNNING')
        if test_kill_step is not None and step == test_kill_step:
            kill_test_parent_in_guardian(run, request.get('testGuardianJob'), step, identity, progress_identity, cp_path)
    with torch.no_grad():
        training_loss = mean_loss(model, train, device, config['batchSize'])
        validation_loss = mean_loss(model, val, device, config['batchSize'])
    weights = {name: tensor.detach().cpu().tolist() for name, tensor in model.state_dict().items()}
    candidate = {'schema': 'lifeline-defensive-relation-policy-v1', 'identity': identity,
                 'config': config, 'environment': environment, 'size': next(iter(sizes)),
                 'training_loss': training_loss, 'validation_loss': validation_loss, 'weights': weights,
                 'status': 'FIT_PENDING_SOURCE_RECEIPT_AND_STRENGTH_VERIFICATION', 'runtime_admitted': False,
                 'history_representation': 'native legality only; no complete history in neural features'}
    atomic(candidate_path, candidate)
    save('COMPLETE')
    return 0


if __name__ == '__main__':
    try:
        sys.exit(verify_candidate() if sys.argv[1:] == ['--verify-candidate'] else
                 inspect_checkpoint() if sys.argv[1:] == ['--inspect-checkpoint'] else main())
    except Exception as exc:
        print(f'{type(exc).__name__}: {exc}', file=sys.stderr)
        sys.exit(78)
