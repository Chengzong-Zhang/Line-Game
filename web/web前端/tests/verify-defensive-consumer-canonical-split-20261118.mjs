import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadDefensiveDataset } from '../../tools/train-defensive-policy-v1.mjs';
import { root, sealed, sha, unseal } from '../../tools/neural-posttraining-data-v2.mjs';

const args = process.argv.slice(2), index = args.indexOf('--data-root');
assert.ok(index >= 0 && args[index + 1], 'Supply an existing qualified fixture dataset');
const source = resolve(args[index + 1]);
const original = await loadDefensiveDataset(source);
const sample = original.samples.find(row => row.split === 'train');
assert.ok(sample);
const reorder = value => Array.isArray(value) ? value.map(reorder)
  : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().reverse().map(key => [key, reorder(value[key])])) : value;
const duplicate = { ...structuredClone(sample), id: 'reordered-validation', split: 'validation',
  sourceState: reorder(sample.sourceState) };
duplicate.sourceStateHash = sha(JSON.stringify(duplicate.sourceState));
assert.deepEqual(duplicate.sourceState, sample.sourceState, 'Only JSON object-key order may change');
assert.notEqual(duplicate.sourceStateHash, sample.sourceStateHash);
const base = resolve(root, 'working/tmp/high-level-ai-20261117/consumer-canonical-split');
await mkdir(base, { recursive: true });
const run = await mkdtemp(resolve(base, 'case-'));
await mkdir(resolve(run, 'samples'));
const samples = [];
for (const value of [sample, duplicate]) {
  const path = `samples/${value.id}.json`, bytes = JSON.stringify(sealed(value));
  await writeFile(resolve(run, path), bytes, { flag: 'wx' });
  samples.push({ id: value.id, split: value.split, path, sha256: sha(bytes) });
}
await writeFile(resolve(run, 'manifest.json'), JSON.stringify({ ...original.manifest, samples }), { flag: 'wx' });
let accepted = false, error = null;
try { await loadDefensiveDataset(run); accepted = true; } catch (caught) { error = caught.message; }
if (args.includes('--expect-accept')) assert.equal(accepted, true, `Red reproduction unexpectedly rejected: ${error}`);
else { assert.equal(accepted, false, 'Equivalent full state crossed the train/validation boundary');
  assert.match(error, /same full position cannot enter both train and validation/); }
const result = { status: args.includes('--expect-accept') ? 'REPRODUCED_DUPLICATE_ACCEPTANCE' : 'PASS_DUPLICATE_REJECTED',
  sourceData: source, originalManifestSha256: sha(await readFile(resolve(source, 'manifest.json'))),
  runRoot: run, originalStateHash: sample.sourceStateHash, reorderedStateHash: duplicate.sourceStateHash,
  accepted, error, scope: 'Full qualified loader; object-key order only. Array/set semantic equivalence is outside this fixture.' };
await writeFile(resolve(run, 'result.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
