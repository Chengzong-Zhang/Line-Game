import assert from 'node:assert/strict';
import { createPinnedNativePolicyValueReference } from '../../tools/pinned-native-policy-value-reference-v1.mjs';

const zeros = (rows, columns) => columns === undefined
  ? Array(rows).fill(0) : Array.from({ length: rows }, () => Array(columns).fill(0));
function candidate() {
  const weights = { 'input.weight': zeros(64,13), 'input.bias': zeros(64),
    'point1.weight': zeros(64,145), 'point1.bias': zeros(64),
    'point2.weight': zeros(1,64), 'point2.bias': zeros(1),
    'pass1.weight': zeros(64,81), 'pass1.bias': zeros(64),
    'pass2.weight': zeros(1,64), 'pass2.bias': zeros(1),
    'value1.weight': zeros(64,64), 'value1.bias': zeros(64),
    'value2.weight': zeros(1,64), 'value2.bias': zeros(1) };
  for (let l = 0; l < 2; l++) {
    weights[`selfs.${l}.weight`] = zeros(64,64); weights[`selfs.${l}.bias`] = zeros(64);
    for (let r = 0; r < 3; r++) weights[`relations.${l}.${r}.weight`] = zeros(64,64);
  }
  assert.equal(Object.keys(weights).length, 24);
  // Deliberately syntactic placeholder: the wrapper does not claim that the
  // Python canonical seal is correct, even though raw bytes are pinned.
  return { body: { schema: 'lifeline-native-relation-policy-value-v1', size: 5,
    status: 'UNTRAINED_VALUE_HEAD', runtime_admitted: false, value_head_trained: false, weights },
    sha256: '0'.repeat(64) };
}
const encode = object => new TextEncoder().encode(JSON.stringify(object));
const hash = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
  b => b.toString(16).padStart(2, '0')).join('');
const create = async object => { const bytes = encode(object); return createPinnedNativePolicyValueReference(bytes, await hash(bytes)); };
const n = 15, sample = { size: 5, nodes: Array.from({ length: n }, () => zeros(13)),
  relations: Array.from({ length: 3 }, () => Array.from({ length: n }, () => [])),
  legal: [...Array(n).fill(false), true],
  actions: [...Array.from({ length: n }, () => zeros(17)), [...zeros(16), 1]] };
const fixture = candidate(), bytes = encode(fixture), expected = await hash(bytes), before = structuredClone(sample);
const reference = await createPinnedNativePolicyValueReference(bytes, expected);
assert.equal(Object.isFrozen(reference), true); assert.equal(Object.isFrozen(reference.metadata), true);
assert.deepEqual(Object.keys(reference).sort(), ['metadata', 'scores']);
assert.equal(reference.metadata.raw_sha256, expected);
assert.equal(reference.metadata.runtime_admitted, false);
assert.equal(reference.metadata.source_authenticated, false);
assert.equal(reference.metadata.python_canonical_seal_verified, false);
assert.equal(reference.body, undefined);
const first = reference.scores(sample);
assert.equal(first.value, 0); assert.equal(first.probabilities[n], 1);
assert.ok(first.probabilities.slice(0,n).every(value => value === 0));
assert.deepEqual(sample, before);

// Mutating caller objects, original bytes or returned scores cannot change the
// privately parsed pinned candidate.
fixture.body.weights['value2.bias'][0] = 1;
bytes.fill(0);
first.logits[0] = 123; first.probabilities[n] = 0;
assert.equal(reference.scores(sample).value, 0);
assert.equal(reference.scores(sample).probabilities[n], 1);
assert.throws(() => { reference.metadata.size = 11; }, TypeError);
const invalidSample = structuredClone(sample); invalidSample.legal[n] = false;
assert.throws(() => reference.scores(invalidSample));

// Copy must occur before the digest awaits. Even a concurrent caller mutation
// immediately after invocation cannot change the candidate used by scoring.
const concurrent = encode(candidate()), concurrentHash = await hash(concurrent);
const pending = createPinnedNativePolicyValueReference(concurrent, concurrentHash);
concurrent.fill(0);
const safe = await pending;
assert.equal(safe.metadata.raw_sha256, concurrentHash);
assert.equal(safe.scores(sample).value, 0);

const original = encode(candidate());
await assert.rejects(createPinnedNativePolicyValueReference(original, 'f'.repeat(64)), /SHA-256 mismatch/);
const changed = original.slice(); changed[0] ^= 1;
await assert.rejects(createPinnedNativePolicyValueReference(changed, await hash(original)), /SHA-256 mismatch/);
const invalidUtf8 = new Uint8Array([0xc3, 0x28]);
await assert.rejects(createPinnedNativePolicyValueReference(invalidUtf8, await hash(invalidUtf8)));
await assert.rejects(createPinnedNativePolicyValueReference(Buffer.from(original), await hash(original)), /exact Uint8Array/);
await assert.rejects(createPinnedNativePolicyValueReference(original, 'BAD'), /lowercase SHA-256/);
if (typeof SharedArrayBuffer !== 'undefined') {
  const shared = new Uint8Array(new SharedArrayBuffer(original.length)); shared.set(original);
  await assert.rejects(createPinnedNativePolicyValueReference(shared, await hash(original)), /Shared candidate/);
}
for (const alter of [
  x => { x.body.status = 'TRAINED'; },
  x => { x.body.runtime_admitted = true; },
  x => { x.body.value_head_trained = true; },
  x => { x.body.size = 9; },
  x => { x.body.weights['value2.bias'][0] = 1; },
  x => { x.body.weights['value1.bias'].pop(); },
  x => { x.body.weights.extra = []; },
  x => { x.sha256 = 'invalid'; },
]) {
  const bad = candidate(); alter(bad);
  await assert.rejects(create(bad));
}
console.log(JSON.stringify({ status: 'PASS_PINNED_NATIVE_POLICY_VALUE_REFERENCE',
  scope: 'bounded g5 zero-tensor reference; raw pin is not Python-seal, fit-source or admission verification' }));
