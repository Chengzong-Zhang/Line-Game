// Isolated numerical reference for candidate testing; this is not a product AI.
// The caller must verify the candidate record's SHA-256 seal before use and
// obtain its legal mask from the native engine for the current full history.
const requireShape = (a, dims, name) => {
  if (!Array.isArray(a) || a.length !== dims[0]) throw new Error(`Invalid ${name} shape`);
  if (dims.length > 1) a.forEach(x => requireShape(x, dims.slice(1), name));
  else if (a.some(x => !Number.isFinite(x))) throw new Error(`Nonfinite ${name}`);
};
const linear = (v, w, b = null) => w.map((row, i) => {
  let result = b ? b[i] : 0;
  for (let j = 0; j < v.length; j++) result += row[j] * v[j];
  return result;
});
const relu = a => a.map(v => Math.max(0, v));
export function defensiveNeuralScores(candidate, sample) {
  if (candidate.schema !== 'lifeline-defensive-relation-policy-v1' || candidate.runtime_admitted !== false)
    throw new Error('Wrong candidate schema');
  const n = sample.nodes.length, w = candidate.weights;
  if (!n || sample.size !== candidate.size || sample.legal.length !== n + 1 || !sample.legal[n])
    throw new Error('Incompatible candidate observation');
  const shapes = { 'input.weight': [64, 13], 'input.bias': [64],
    'point1.weight': [64, 145], 'point1.bias': [64], 'point2.weight': [1, 64], 'point2.bias': [1],
    'pass1.weight': [64, 81], 'pass1.bias': [64], 'pass2.weight': [1, 64], 'pass2.bias': [1] };
  for (let i = 0; i < 2; i++) {
    shapes[`selfs.${i}.weight`] = [64, 64]; shapes[`selfs.${i}.bias`] = [64];
    for (let r = 0; r < 3; r++) shapes[`relations.${i}.${r}.weight`] = [64, 64];
  }
  if (Object.keys(w).length !== Object.keys(shapes).length) throw new Error('Unexpected tensors');
  for (const [key, shape] of Object.entries(shapes)) requireShape(w[key], shape, key);
  sample.nodes.forEach(v => requireShape(v, [13], 'nodes'));
  sample.actions.forEach(v => requireShape(v, [17], 'actions'));
  if (sample.actions.length !== n + 1 || sample.relations.length !== 3) throw new Error('Invalid observation');
  let hidden = sample.nodes.map(v => relu(linear(v, w['input.weight'], w['input.bias'])));
  for (let layer = 0; layer < 2; layer++) {
    const updates = hidden.map(h => linear(h, w[`selfs.${layer}.weight`], w[`selfs.${layer}.bias`]));
    for (let relation = 0; relation < 3; relation++) {
      const adjacency = sample.relations[relation];
      if (adjacency.length !== n) throw new Error('Invalid adjacency');
      for (let i = 0; i < n; i++) {
        const neighbors = adjacency[i];
        if (!Array.isArray(neighbors) || new Set(neighbors).size !== neighbors.length
          || neighbors.some(j => !Number.isInteger(j) || j < 0 || j >= n || j === i || !adjacency[j].includes(i)))
          throw new Error('Invalid relation neighbor');
        const mean = Array(64).fill(0);
        for (const j of neighbors) for (let c = 0; c < 64; c++) mean[c] += hidden[j][c] / neighbors.length;
        const msg = linear(mean, w[`relations.${layer}.${relation}.weight`]);
        for (let c = 0; c < 64; c++) updates[i][c] += msg[c];
      }
    }
    hidden = updates.map(relu);
  }
  const pooled = Array(64).fill(0);
  for (const h of hidden) for (let c = 0; c < 64; c++) pooled[c] += h[c] / n;
  const scores = hidden.map((h, i) => linear(relu(linear([...h, ...pooled, ...sample.actions[i]],
    w['point1.weight'], w['point1.bias'])), w['point2.weight'], w['point2.bias'])[0]);
  scores.push(linear(relu(linear([...pooled, ...sample.actions[n]], w['pass1.weight'], w['pass1.bias'])),
    w['pass2.weight'], w['pass2.bias'])[0]);
  if (scores.some(x => !Number.isFinite(x))) throw new Error('Nonfinite logits');
  const maximum = Math.max(...scores.filter((_, i) => sample.legal[i]));
  const probs = scores.map((s, i) => sample.legal[i] ? Math.exp(s - maximum) : 0);
  const total = probs.reduce((a, b) => a + b, 0);
  return { logits: scores, probabilities: probs.map(x => x / total) };
}
