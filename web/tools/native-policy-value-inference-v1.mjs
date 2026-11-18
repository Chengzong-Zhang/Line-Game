// Browser-safe isolated C forward reference. The caller must independently
// verify candidate seal/source and supply a native legal mask and encoded state.
const check = (ok, message) => { if (!ok) throw new Error(message); };
const shape = (value, dims, name, exactFloat32 = false) => {
  check(Array.isArray(value) && value.length === dims[0], `Invalid ${name} shape`);
  if (dims.length > 1) value.forEach(x => shape(x, dims.slice(1), name, exactFloat32));
  else check(value.every(x => Number.isFinite(x) && Number.isFinite(Math.fround(x))
    && (!exactFloat32 || Math.fround(x) === x)), `Invalid ${name} scalar`);
};
const linear = (value, weights, bias = null) => weights.map((row, i) => {
  let sum = bias ? bias[i] : 0;
  for (let j = 0; j < value.length; j++) sum += row[j] * value[j];
  return sum;
});
const relu = value => value.map(x => Math.max(0, x));

function forward(weights, sample, size, neutralOnly) {
  check([5, 11].includes(size) && sample && sample.size === size, 'Invalid observation size');
  const n = size * (size + 1) / 2;
  check(Array.isArray(sample.nodes) && sample.nodes.length === n
    && Array.isArray(sample.actions) && sample.actions.length === n + 1
    && Array.isArray(sample.legal) && sample.legal.length === n + 1
    && sample.legal.every(x => typeof x === 'boolean') && sample.legal[n]
    && Array.isArray(sample.relations) && sample.relations.length === 3, 'Invalid observation');
  sample.nodes.forEach(row => shape(row, [13], 'node'));
  sample.actions.forEach(row => shape(row, [17], 'action'));
  check(sample.actions.slice(0, n).every(row => row[16] === 0)
    && sample.actions[n].slice(0, 16).every(x => x === 0) && sample.actions[n][16] === 1, 'Invalid PASS feature');
  for (const adjacency of sample.relations) {
    check(Array.isArray(adjacency) && adjacency.length === n, 'Invalid relation shape');
    for (let i = 0; i < n; i++) {
      const neighbors = adjacency[i];
      check(Array.isArray(neighbors) && new Set(neighbors).size === neighbors.length
        && neighbors.every(j => Number.isInteger(j) && j >= 0 && j < n && j !== i), 'Invalid relation neighbor');
    }
    for (let i = 0; i < n; i++)
      check(adjacency[i].every(j => adjacency[j].includes(i)), 'Asymmetric relation');
  }
  const w = weights;
  const shapes = { 'input.weight': [64, 13], 'input.bias': [64],
    'point1.weight': [64, 145], 'point1.bias': [64], 'point2.weight': [1, 64], 'point2.bias': [1],
    'pass1.weight': [64, 81], 'pass1.bias': [64], 'pass2.weight': [1, 64], 'pass2.bias': [1],
    'value1.weight': [64, 64], 'value1.bias': [64], 'value2.weight': [1, 64], 'value2.bias': [1] };
  for (let i = 0; i < 2; i++) {
    shapes[`selfs.${i}.weight`] = [64, 64]; shapes[`selfs.${i}.bias`] = [64];
    for (let r = 0; r < 3; r++) shapes[`relations.${i}.${r}.weight`] = [64, 64];
  }
  check(w && typeof w === 'object' && !Array.isArray(w)
    && Object.keys(w).length === Object.keys(shapes).length, 'Unexpected weights');
  for (const [key, dims] of Object.entries(shapes)) shape(w[key], dims, key, true);
  if (neutralOnly) check(w['value2.weight'][0].every(x => x === 0) && w['value2.bias'][0] === 0,
    'Untrained neutral candidate must have zero value2 weight and bias');

  let hidden = sample.nodes.map(row => relu(linear(row, w['input.weight'], w['input.bias'])));
  for (let layer = 0; layer < 2; layer++) {
    const updates = hidden.map(row => linear(row, w[`selfs.${layer}.weight`], w[`selfs.${layer}.bias`]));
    for (let relation = 0; relation < 3; relation++) {
      const adjacency = sample.relations[relation];
      for (let i = 0; i < n; i++) {
        const neighbors = adjacency[i], mean = Array(64).fill(0);
        for (const j of neighbors) for (let c = 0; c < 64; c++) mean[c] += hidden[j][c] / neighbors.length;
        const message = linear(mean, w[`relations.${layer}.${relation}.weight`]);
        for (let c = 0; c < 64; c++) updates[i][c] += message[c];
      }
    }
    hidden = updates.map(relu);
  }
  const pooled = Array(64).fill(0);
  for (const row of hidden) for (let c = 0; c < 64; c++) pooled[c] += row[c] / n;
  const logits = hidden.map((row, i) => linear(relu(linear([...row, ...pooled, ...sample.actions[i]],
    w['point1.weight'], w['point1.bias'])), w['point2.weight'], w['point2.bias'])[0]);
  logits.push(linear(relu(linear([...pooled, ...sample.actions[n]], w['pass1.weight'], w['pass1.bias'])),
    w['pass2.weight'], w['pass2.bias'])[0]);
  const value = Math.tanh(linear(relu(linear(pooled, w['value1.weight'], w['value1.bias'])),
    w['value2.weight'], w['value2.bias'])[0]);
  check(logits.every(Number.isFinite) && Number.isFinite(value), 'Nonfinite output');
  const max = Math.max(...logits.filter((_, i) => sample.legal[i]));
  const exp = logits.map((score, i) => sample.legal[i] ? Math.exp(score - max) : 0);
  const total = exp.reduce((a, b) => a + b, 0);
  check(Number.isFinite(total) && total > 0, 'Invalid normalized policy');
  return { logits, probabilities: exp.map(x => x / total), value, value_perspective: 'actual_actor',
    scope: neutralOnly ? 'untrained value prediction, not a win probability'
      : 'test-only numerical forward; no candidate, training or win-probability claim' };
}

export function nativePolicyValueScores(candidate, sample) {
  check(candidate && candidate.schema === 'lifeline-native-relation-policy-value-v1'
    && candidate.runtime_admitted === false && candidate.value_head_trained === false
    && candidate.status === 'UNTRAINED_VALUE_HEAD' && [5, 11].includes(candidate.size), 'Invalid candidate scope');
  return forward(candidate.weights, sample, candidate.size, true);
}

// Numerical probes only. It accepts raw tensors rather than a candidate or a
// training status, and must not be used as an ordinary model-loading path.
export function nativePolicyValueTensorScoresForTest(weights, sample, size, options) {
  check(options && options.testOnly === true && Object.keys(options).length === 1, 'Explicit test-only opt-in required');
  return forward(weights, sample, size, false);
}
