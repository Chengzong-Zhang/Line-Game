import assert from 'node:assert/strict';
import { nativeTrainedPolicyValueScores, createPinnedTrainedNativePolicyValueReference }
  from '../../tools/native-policy-value-trained-inference-v1.mjs';

const zeros = (rows, cols) => cols === undefined ? Array(rows).fill(0)
  : Array.from({ length: rows }, () => Array(cols).fill(0));
function fixture() {
  const weights = { 'input.weight': zeros(64,13), 'input.bias': zeros(64),
    'point1.weight': zeros(64,145), 'point1.bias': zeros(64), 'point2.weight': zeros(1,64), 'point2.bias': [.25],
    'pass1.weight': zeros(64,81), 'pass1.bias': zeros(64), 'pass2.weight': zeros(1,64), 'pass2.bias': [.5],
    'value1.weight': zeros(64,64), 'value1.bias': zeros(64), 'value2.weight': zeros(1,64), 'value2.bias': [.125] };
  for (let layer = 0; layer < 2; layer++) {
    weights[`selfs.${layer}.weight`] = zeros(64,64); weights[`selfs.${layer}.bias`] = zeros(64);
    weights[`selfs.${layer}.weight`][0][0] = 1;
    for (let r = 0; r < 3; r++) weights[`relations.${layer}.${r}.weight`] = zeros(64,64);
  }
  weights['input.bias'][0] = .5;
  weights['value1.weight'][0][0] = .25;
  weights['value2.weight'][0][0] = .5;
  // Synthetic tensors and placeholder metadata, never a fitted candidate.
  return { schema: 'lifeline-native-relation-policy-value-trained-v1',
    status: 'FIT_PENDING_STRENGTH_VERIFICATION', runtime_admitted: false,
    value_head_trained: true, size: 5, identity: 'a'.repeat(64), step: 2,
    parent_candidate_sha256: 'b'.repeat(64), dataset_manifest_sha256: 'c'.repeat(64),
    prepared_index_sha256: 'd'.repeat(64), config: { size:5, totalUpdates:2, testOnly:true, mode:'head_only' }, weights };
}
const n = 15, sample = { size:5, nodes:Array.from({ length:n }, () => zeros(13)),
  relations:Array.from({ length:3 }, () => Array.from({ length:n }, () => [])),
  actions:[...Array.from({ length:n }, () => zeros(17)), [...zeros(16),1]],
  legal:[true,...Array(n-1).fill(false),true] };
const candidate = fixture(), before = structuredClone(candidate), observation = structuredClone(sample);
const scores = nativeTrainedPolicyValueScores(candidate, sample);
assert.deepEqual(candidate, before); assert.deepEqual(sample, observation);
assert.ok(Math.abs(scores.value-Math.tanh(.1875)) < 1e-14);
assert.equal(scores.logits[0], .25); assert.equal(scores.logits[n], .5);
assert.ok(Math.abs(scores.probabilities[n]-1/(1+Math.exp(-.25))) < 1e-14);
assert.equal(scores.probabilities.slice(1,n).reduce((a,b)=>a+b,0), 0);
assert.equal(scores.value_perspective, 'actual_actor');
assert.ok(!scores.scope.includes('test-only'));

const encode = x => new TextEncoder().encode(JSON.stringify(x));
const hash = async b => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b)),
  x=>x.toString(16).padStart(2,'0')).join('');
const raw = encode({ body:candidate, sha256:'0'.repeat(64) }), expected = await hash(raw);
const pending = createPinnedTrainedNativePolicyValueReference(raw, expected);
raw.fill(0); // The same copied bytes must be checked and parsed.
const reference = await pending;
assert.ok(Object.isFrozen(reference) && Object.isFrozen(reference.metadata));
assert.equal(reference.metadata.raw_sha256, expected);
assert.equal(reference.metadata.runtime_admitted, false);
assert.equal(reference.metadata.python_canonical_seal_verified, false);
assert.equal(reference.metadata.source_authenticated, false);
assert.equal(reference.body, undefined);
candidate.weights['value2.bias'][0] = -.5;
scores.probabilities[n] = 0;
assert.ok(Math.abs(reference.scores(sample).value-Math.tanh(.1875)) < 1e-14);
assert.throws(()=>{ reference.metadata.size=11; }, TypeError);

// Completed updates and provenance receipts, rather than a nonzero tensor, are
// the eventual evidence of fitting. An all-draw fit may legitimately stay zero.
const zero = fixture(); zero.weights['value2.weight'][0].fill(0); zero.weights['value2.bias'][0]=0;
assert.equal(nativeTrainedPolicyValueScores(zero,sample).value,0);
for (const modify of [
  x=>{ x.schema='lifeline-native-relation-policy-value-v1'; },
  x=>{ x.status='UNTRAINED_VALUE_HEAD'; },
  x=>{ x.value_head_trained=false; }, x=>{ x.runtime_admitted=true; },
  x=>{ x.step=0; }, x=>{ x.step=1; }, x=>{ x.parent_candidate_sha256='bad'; },
  x=>{ x.config.testOnly=false; }, x=>{ x.config.mode='anything'; },
  x=>{ x.weights['value1.bias'].pop(); },
  x=>{ x.weights['value2.bias'][0]=.1; }, // not an exact exported float32
]) { const bad=fixture(); modify(bad); assert.throws(()=>nativeTrainedPolicyValueScores(bad,sample)); }
const badSample=structuredClone(sample); badSample.legal[n]=false;
assert.throws(()=>reference.scores(badSample));
const original=encode({body:fixture(),sha256:'0'.repeat(64)});
await assert.rejects(createPinnedTrainedNativePolicyValueReference(original,'f'.repeat(64)),/SHA-256 mismatch/);
const utf8=new Uint8Array([0xc3,0x28]);
await assert.rejects(createPinnedTrainedNativePolicyValueReference(utf8,await hash(utf8)));
console.log(JSON.stringify({ status:'PASS_TRAINED_INFERENCE_MATH_FIXTURE',
  scope:'Synthetic normal nonzero-value arithmetic only; no fitted weights, torch, game, seal or strength validation' }));
