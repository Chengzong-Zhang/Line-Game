// Constructor-only checks: this script never calls scores or runs inference.
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createPinnedTrainedNativePolicyValueReferenceV2 as createReference } from './native-policy-value-trained-inference-v2.mjs';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const vector = n => Array(n).fill(0);
const matrix = (n, m) => Array.from({ length: n }, () => vector(m));
function fixture() {
  const weights = {
    'input.weight': matrix(64, 13), 'input.bias': vector(64),
    'point1.weight': matrix(64, 145), 'point1.bias': vector(64),
    'point2.weight': matrix(1, 64), 'point2.bias': vector(1),
    'pass1.weight': matrix(64, 81), 'pass1.bias': vector(64),
    'pass2.weight': matrix(1, 64), 'pass2.bias': vector(1),
    'value1.weight': matrix(64, 64), 'value1.bias': vector(64),
    'value2.weight': matrix(1, 64), 'value2.bias': vector(1)
  };
  for (let i = 0; i < 2; i++) {
    weights[`selfs.${i}.weight`] = matrix(64, 64);
    weights[`selfs.${i}.bias`] = vector(64);
    for (let r = 0; r < 3; r++) weights[`relations.${i}.${r}.weight`] = matrix(64, 64);
  }
  return { sha256: 'a'.repeat(64), body: {
    schema: 'lifeline-native-relation-policy-value-trained-v1',
    status: 'FIT_PENDING_STRENGTH_VERIFICATION', runtime_admitted: false,
    value_head_trained: true, size: 5, identity: 'b'.repeat(64),
    parent_candidate_sha256: 'c'.repeat(64), dataset_manifest_sha256: 'd'.repeat(64),
    prepared_index_sha256: 'e'.repeat(64), step: 1,
    config: { size: 5, totalUpdates: 1, testOnly: true, mode: 'joint' }, weights
  } };
}
const encode = value => new TextEncoder().encode(JSON.stringify(value));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function rejectsFixture(mutate, pattern) {
  const candidate = fixture();
  mutate(candidate);
  const bytes = encode(candidate);
  await assert.rejects(createReference(bytes, hash(bytes)), pattern);
}

const bytes = encode(fixture());
const expected = hash(bytes);
await assert.rejects(createReference(bytes, '0'.repeat(64)), /SHA-256 mismatch/);
await assert.rejects(createReference(bytes, expected.toUpperCase()), /lowercase SHA-256/);
await assert.rejects(createReference(Buffer.from(bytes), expected), /exact Uint8Array/);
if (typeof SharedArrayBuffer !== 'undefined') {
  const shared = new Uint8Array(new SharedArrayBuffer(bytes.length));
  shared.set(bytes);
  await assert.rejects(createReference(shared, expected), /byte storage/);
}
// The synchronous snapshot must survive caller mutation while hashing is pending.
const pending = createReference(bytes, expected);
bytes.fill(0);
const reference = await pending;
assert.deepEqual(Object.keys(reference).sort(), ['metadata', 'scores']);
assert(Object.isFrozen(reference));
assert(Object.isFrozen(reference.metadata));
assert.equal(reference.metadata.raw_sha256, expected);
assert.equal(reference.metadata.identity, 'b'.repeat(64));
assert.equal(reference.metadata.schema, 'lifeline-native-relation-policy-value-trained-v1');
assert.equal(reference.metadata.size, 5);
assert.equal(reference.metadata.test_only, true);
assert.equal(reference.metadata.step, 1);
assert.equal(reference.metadata.mode, 'joint');
assert.equal(reference.metadata.status, 'FIT_PENDING_STRENGTH_VERIFICATION');
assert.equal(reference.metadata.runtime_admitted, false);
assert.equal(reference.metadata.strength_verified, false);
assert.equal(reference.metadata.reference_version, 2);
assert.equal(typeof reference.scores, 'function');
assert(!('weights' in reference) && !('body' in reference) && !('weights' in reference.metadata));
assert.throws(() => { reference.metadata.size = 11; }, TypeError);

await rejectsFixture(x => { x.body.schema = 'wrong'; }, /Invalid isolated trained candidate/);
await rejectsFixture(x => { x.body.config.mode = 'wrong'; }, /Invalid isolated trained candidate/);
await rejectsFixture(x => { x.body.config.testOnly = false; }, /Invalid isolated trained candidate/);
await rejectsFixture(x => { delete x.body.weights['input.bias']; }, /Unexpected weights/);
await rejectsFixture(x => { x.body.weights['input.weight'][0].pop(); }, /shape/);
await rejectsFixture(x => { x.body.weights['input.weight'][0][0] = NaN; }, /scalar/);
await rejectsFixture(x => { x.body.weights['input.weight'][0][0] = 0.1; }, /scalar/);
await rejectsFixture(x => { x.extra = true; }, /Invalid Python candidate envelope/);

// Textual structural guard only: this is not numerical parity verification.
const v1 = await readFile(new URL('./native-policy-value-trained-inference-v1.mjs', import.meta.url), 'utf8');
const v2 = await readFile(new URL('./native-policy-value-trained-inference-v2.mjs', import.meta.url), 'utf8');
const forward = source => source.slice(source.indexOf('function forward('), source.indexOf('\n\n\nfunction validateWeights('));
assert.equal(forward(v2), forward(v1).replace('  const w = validateWeights(weights);', '  const w = weights;'));
console.log('Constructor-only checks and structural forward comparison passed; no scores called.');
