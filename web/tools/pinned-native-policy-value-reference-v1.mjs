import { nativePolicyValueScores } from './native-policy-value-inference-v1.mjs';

const check = (ok, message) => { if (!ok) throw new Error(message); };
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const shapes = { 'input.weight': [64, 13], 'input.bias': [64],
  'point1.weight': [64, 145], 'point1.bias': [64], 'point2.weight': [1, 64], 'point2.bias': [1],
  'pass1.weight': [64, 81], 'pass1.bias': [64], 'pass2.weight': [1, 64], 'pass2.bias': [1],
  'value1.weight': [64, 64], 'value1.bias': [64], 'value2.weight': [1, 64], 'value2.bias': [1] };
for (let layer = 0; layer < 2; layer++) {
  shapes[`selfs.${layer}.weight`] = [64, 64]; shapes[`selfs.${layer}.bias`] = [64];
  for (let relation = 0; relation < 3; relation++) shapes[`relations.${layer}.${relation}.weight`] = [64, 64];
}
function validateShape(value, dims, name) {
  check(Array.isArray(value) && value.length === dims[0], `Invalid tensor shape: ${name}`);
  if (dims.length === 2) {
    for (const row of value) validateShape(row, [dims[1]], name);
  } else {
    check(value.every(x => typeof x === 'number' && Number.isFinite(x)
      && Number.isFinite(Math.fround(x)) && Math.fround(x) === x), `Invalid float32 tensor: ${name}`);
  }
}

// expectedSha256 must come independently from a trusted receipt, not from
// this candidate. Raw pinning alone authenticates neither origin nor the
// Python canonical seal, fit or runtime admission.
export async function createPinnedNativePolicyValueReference(rawBytes, expectedSha256) {
  check(Object.getPrototypeOf(rawBytes ?? null) === Uint8Array.prototype && hex(expectedSha256),
    'Expected exact Uint8Array and independent lowercase SHA-256');
  const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
  const buffer = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'buffer').get.call(rawBytes);
  const byteLength = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'byteLength').get.call(rawBytes);
  check(!(typeof SharedArrayBuffer !== 'undefined' && buffer instanceof SharedArrayBuffer),
    'Shared candidate bytes are unsupported');
  check(byteLength > 0 && byteLength <= 8 * 1024 * 1024, 'Invalid candidate byte length');
  // This copy is synchronous and occurs before the first await.
  const privateBytes = new Uint8Array(rawBytes);
  check(globalThis.crypto?.subtle, 'WebCrypto SHA-256 is unavailable');
  const hash = Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', privateBytes)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  check(hash === expectedSha256, 'Candidate raw-byte SHA-256 mismatch');
  const envelope = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(privateBytes));
  check(envelope && typeof envelope === 'object' && !Array.isArray(envelope)
    && Object.keys(envelope).length === 2 && Object.hasOwn(envelope, 'body')
    && Object.hasOwn(envelope, 'sha256') && hex(envelope.sha256), 'Invalid candidate envelope');
  const body = envelope.body, weights = body?.weights;
  check(body && typeof body === 'object' && !Array.isArray(body)
    && body.schema === 'lifeline-native-relation-policy-value-v1'
    && body.status === 'UNTRAINED_VALUE_HEAD' && body.runtime_admitted === false
    && body.value_head_trained === false && [5, 11].includes(body.size), 'Unsupported candidate scope');
  check(weights && typeof weights === 'object' && !Array.isArray(weights)
    && Object.keys(weights).length === Object.keys(shapes).length
    && Object.keys(shapes).every(key => Object.hasOwn(weights, key)), 'Unexpected candidate tensors');
  for (const [name, dims] of Object.entries(shapes)) validateShape(weights[name], dims, name);
  check(weights['value2.weight'][0].every(x => x === 0) && weights['value2.bias'][0] === 0,
    'Untrained candidate requires zero value2');
  const metadata = Object.freeze({ schema: body.schema, size: body.size, raw_sha256: hash,
    status: 'UNTRAINED_VALUE_HEAD', runtime_admitted: false, value_head_trained: false,
    source_authenticated: false, python_canonical_seal_verified: false,
    scope: 'Pinned raw bytes; unadmitted numerical reference only' });
  // body never leaves the closure. The scoring function returns fresh outputs.
  return Object.freeze({ metadata, scores: sample => nativePolicyValueScores(body, sample) });
}
