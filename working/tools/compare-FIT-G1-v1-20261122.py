"""Read-only, same-heldout parent/candidate loss comparison; no optimizer."""
import hashlib
import json
import math
import sys
import time
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / 'web/tools'))
import torch
import train_native_policy_value_v2 as trainer
import native_policy_value_core_v1 as core

MASTER = REPO / 'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000'
FIT = MASTER / 'generalization-loop-v4-recovery/g001/fit'
DEADLINE = 1795365000000
started = time.monotonic()
def deadline():
    if time.time() * 1000 >= DEADLINE or time.monotonic() - started > 180:
        raise TimeoutError('Shared deadline or 180 second read-only comparison limit')
def read(path):
    raw = Path(path).read_bytes()
    return raw, json.loads(raw)
def sha(raw):
    return hashlib.sha256(raw).hexdigest()

deadline()
config_raw, config = read(FIT / 'config.json')
receipt_raw, receipt = read(FIT / 'fit-receipt.json')
assert receipt['status'] == 'FIT_COMPLETE_NOT_ADMITTED' and receipt['completed_updates'] == 400
assert sha(config_raw) == receipt['config_sha256']
index_raw, _ = read(FIT / 'prepared-index.json')
assert sha(index_raw) == receipt['prepared_index_sha256']
request = {**config, 'preparedIndexPath': str(FIT / 'prepared-index.json'),
           'preparedIndexSha256': sha(index_raw), 'config': config['fit'],
           'sourceHashes': {k: v for k, v in receipt['source_hashes'].items() if not Path(k).is_absolute()}}
trainer.validate_source_hashes(request['sourceHashes'])
_, rows, pins = trainer.validate_dataset(request, config['fit'])
validation = [r for r in rows if r['split'] == 'validation' and not r['shared_genesis']]
assert len(validation) == 604
device = core.device_for('cuda')
torch.set_num_threads(1)
results = {}
bodies = {}
for name, path, expected in [
    ('parent', config['parentCandidatePath'], receipt['parent_candidate_sha256']),
    ('candidate', FIT / 'candidate.json', receipt['candidate_sha256'])]:
    deadline()
    raw, envelope = read(path)
    assert sha(raw) == expected
    model = core.NativePolicyValue()
    body = trainer.load_parent_candidate(envelope, model, config['fit'])
    model.to(device).eval()
    results[name] = trainer._loss_metrics(model, validation, device, config['fit'], deadline)
    bodies[name] = body
    del model
for key in ('policy_loss', 'value_loss'):
    assert abs(results['candidate'][key] - receipt['validation']['excluding_shared_genesis'][key]) < 1e-6
zero = sum(r['value_target'] ** 2 for r in validation if r['value_mask']) / sum(r['value_mask'] for r in validation)
policy_rows = [r for r in validation if r['policy_mask']]
uniform_ce = sum(math.log(sum(r['observation']['legal'])) for r in policy_rows) / len(policy_rows)
target_entropy = sum(-sum(p * math.log(p) for p in r['policy_target'] if p > 0) for r in policy_rows) / len(policy_rows)
for path, expected in pins.items():
    assert sha(path.read_bytes()) == expected
assert (FIT / 'config.json').read_bytes() == config_raw
assert (FIT / 'fit-receipt.json').read_bytes() == receipt_raw
deadline()
result = {'schema': 'lifeline-same-heldout-loss-comparison-v1', 'status': 'COMPLETE_READ_ONLY_NOT_STRENGTH',
          'source_sha256': sha(Path(__file__).read_bytes()), 'receipt_sha256': sha(receipt_raw),
          'candidate_sha256': receipt['candidate_sha256'], 'parent_sha256': receipt['parent_candidate_sha256'],
          'validation_rows': len(validation), 'device': str(device), 'results': results,
          'zero_value_mse': zero, 'uniform_legal_policy_cross_entropy': uniform_ce,
          'policy_target_entropy': target_entropy,
          'changed_parameter_tensors': sum(bodies['parent']['weights'][k] != v for k, v in bodies['candidate']['weights'].items()),
          'elapsed_seconds': time.monotonic() - started,
          'limitation': 'Same retained heldout targets; correlated rows and prior training selection are not independent strength evidence.'}
out = MASTER / 'g1-same-heldout-readonly.json'
with out.open('x', encoding='utf-8', newline='\n') as stream:
    json.dump(result, stream, ensure_ascii=False, indent=2, allow_nan=False)
    stream.write('\n')
print(json.dumps(result, ensure_ascii=False, separators=(',', ':'), allow_nan=False))
