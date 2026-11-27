// Isolated allocation experiment; no production module imports this file.
import { createResearchModel, researchRelations } from '../../web前端/ResearchAI.js';
import { encodeMultiplayerPosition } from '../../web前端/MultiplayerModel.js';

const FEATURE_COUNT = 11, EPSILON = 1e-5;
const relu = value => value > 0 ? value : 0;

// The inner reduction stays a JS Number and the result is written to Float32
// exactly where the old linear() returned its newly allocated typed array.
export function linearAt(input, inputOffset, inputSize, outputSize, weight, bias, output, outputOffset = 0) {
  for (let out = 0; out < outputSize; out++) {
    let total = bias ? bias[out] : 0;
    const offset = out * inputSize;
    for (let index = 0; index < inputSize; index++) total += weight[offset + index] * input[inputOffset + index];
    output[outputOffset + out] = total;
  }
}

export function scratchHeads(model, hidden, nodes) {
  const channels = model.channels, pointScores = new Float32Array(nodes);
  const first = new Float32Array(channels), scalar = new Float32Array(1), pooled = new Float32Array(channels);
  const pointFirstWeight = model.tensor('point_policy.0.weight'), pointFirstBias = model.tensor('point_policy.0.bias');
  const pointFinalWeight = model.tensor('point_policy.2.weight'), pointFinalBias = model.tensor('point_policy.2.bias');
  for (let node = 0; node < nodes; node++) {
    linearAt(hidden, node * channels, channels, channels, pointFirstWeight, pointFirstBias, first);
    for (let index = 0; index < channels; index++) first[index] = relu(first[index]);
    linearAt(first, 0, channels, 1, pointFinalWeight, pointFinalBias, scalar);
    pointScores[node] = scalar[0];
  }
  // Preserve the per-contribution Float32 rounding and pooling iteration order.
  for (let index = 0; index < hidden.length; index++) pooled[index % channels] += hidden[index] / nodes;
  linearAt(pooled, 0, channels, channels, model.tensor('value_head.0.weight'), model.tensor('value_head.0.bias'), first);
  for (let index = 0; index < channels; index++) first[index] = relu(first[index]);
  linearAt(first, 0, channels, 1, model.tensor('value_head.2.weight'), model.tensor('value_head.2.bias'), scalar);
  const value = Math.tanh(scalar[0]);
  linearAt(pooled, 0, channels, channels, model.tensor('pass_policy.0.weight'), model.tensor('pass_policy.0.bias'), first);
  for (let index = 0; index < channels; index++) first[index] = relu(first[index]);
  linearAt(first, 0, channels, 1, model.tensor('pass_policy.2.weight'), model.tensor('pass_policy.2.bias'), scalar);
  const passScore = scalar[0];
  return { pointScores, passScore, value };
}

export function forwardScratchGnn(model, engine, encoded, { optimizeHeads = true, observeHidden = null } = {}) {
  const nodes = engine.validPositions.length, channels = model.channels;
  let hidden = new Float32Array(nodes * channels), update = new Float32Array(nodes * channels);
  const aggregate = new Float32Array(channels), projected = new Float32Array(channels);
  const inputWeight = model.tensor('input_projection.weight'), inputBias = model.tensor('input_projection.bias');
  for (let node = 0; node < nodes; node++) {
    const offset = node * channels;
    linearAt(encoded.features, node * FEATURE_COUNT, FEATURE_COUNT, channels, inputWeight, inputBias, hidden, offset);
    for (let channel = 0; channel < channels; channel++) hidden[offset + channel] = relu(hidden[offset + channel]);
  }
  const relations = researchRelations(engine, encoded.player, model.spec.model_kind === 'topology_gnn');
  const relationCount = model.spec.model_kind === 'topology_gnn' ? 3 : 1;
  for (let layer = 0; layer < model.layers; layer++) {
    const selfWeight = model.tensor(`blocks.${layer}.self_projection.weight`), selfBias = model.tensor(`blocks.${layer}.self_projection.bias`);
    for (let node = 0; node < nodes; node++) {
      const offset = node * channels;
      linearAt(hidden, offset, channels, channels, selfWeight, selfBias, update, offset);
    }
    for (let relation = 0; relation < relationCount; relation++) {
      const weight = model.tensor(`blocks.${layer}.relation_projections.${relation}.weight`);
      for (let node = 0; node < nodes; node++) {
        const neighbors = relations[relation][node], offset = node * channels;
        if (!neighbors.length) {
          // Match the live sparse kernel's +0 write, including signed zero.
          for (let channel = 0; channel < channels; channel++) update[offset + channel] += 0;
          continue;
        }
        aggregate.fill(0);
        for (const neighbor of neighbors) for (let channel = 0; channel < channels; channel++)
          aggregate[channel] += hidden[neighbor * channels + channel] / neighbors.length;
        linearAt(aggregate, 0, channels, channels, weight, null, projected);
        for (let channel = 0; channel < channels; channel++) update[offset + channel] += projected[channel];
      }
    }
    for (let index = 0; index < update.length; index++) update[index] = hidden[index] + relu(update[index]);
    const normWeight = model.tensor(`blocks.${layer}.normalization.weight`), normBias = model.tensor(`blocks.${layer}.normalization.bias`);
    for (let offset = 0; offset < update.length; offset += channels) {
      let mean = 0;
      for (let channel = 0; channel < channels; channel++) mean += update[offset + channel];
      mean /= channels;
      let variance = 0;
      for (let channel = 0; channel < channels; channel++) {
        const delta = update[offset + channel] - mean; variance += delta * delta;
      }
      const scale = 1 / Math.sqrt(variance / channels + EPSILON);
      for (let channel = 0; channel < channels; channel++)
        update[offset + channel] = (update[offset + channel] - mean) * scale * normWeight[channel] + normBias[channel];
    }
    const previous = hidden; hidden = update; update = previous;
  }
  observeHidden?.(hidden);
  return optimizeHeads ? scratchHeads(model, hidden, nodes) : model.applyHeads(hidden, nodes);
}

// Match the live evaluator's legal-mask, all-opponents view, finite checks and
// softmax reduction exactly; only the supplied forward kernel is different.
export function createScratchMultiplayerModel(spec, raw, options = {}) {
  if (!['grid_gnn', 'topology_gnn'].includes(spec.model_kind)) throw new Error('Unsupported multiplayer network');
  const inherited = createResearchModel(spec, raw);
  return { spec, evaluate(engine) {
    if (![3,4,5,6].includes(engine.playerCount) || engine.rulesVersion !== 'territory-v2' || engine.gameOver
      || engine.boardShape !== (engine.playerCount === 3 ? 'triangle' : 'hexagon')) throw new Error('Unsupported multiplayer model position');
    const encoded = encodeMultiplayerPosition(engine), view = Object.create(engine), union = new Set();
    for (const player of engine.activePlayers) if (player !== encoded.player) for (const edge of engine.edges[player]) union.add(edge);
    view.edges = { ...engine.edges, ALL_OPPONENTS: union }; view._getOpponents = () => ['ALL_OPPONENTS'];
    const result = forwardScratchGnn(inherited, view, encoded, options);
    if (![...result.pointScores, result.value, result.passScore].every(Number.isFinite)) throw new Error('Nonfinite multiplayer inference');
    const maximum = Math.max(...encoded.legal.map(index => result.pointScores[index]));
    const exp = encoded.legal.map(index => Math.exp(result.pointScores[index] - maximum));
    const total = exp.reduce((sum, value) => sum + value, 0);
    return { ...result, priors: encoded.legal.map((index, i) => ({ point: [...engine.validPositions[index]],
      actionIndex: index, prior: exp[i] / total, logit: result.pointScores[index] })) };
  } };
}
