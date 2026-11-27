// Isolated experiment only. This does not alter the live model or runtime.
import { GameEngine } from '../../web前端/GameEngine.js';
import { isolatedSearchEngine } from '../../web前端/MultiplayerSearch.js';

// Deliberately conservative: far larger than double-precision exp/division
// rounding near the maximum. This is not an approximate tie comparator.
// Distinct logits inside this band use the complete original evaluator.
export const LAZY_GNN_NEAR_TIE_GAP = 1e-6;
const coordinateOrder = (a, b) => a.point[1] - b.point[1] || a.point[0] - b.point[0];
const finite = value => Number.isFinite(value);

export function inferMultiplayerLogitsWithoutLegalMask(model, ownedEngine) {
  const view = Object.create(ownedEngine);
  let emptyMaskCalls = 0;
  Object.defineProperty(view, 'getLegalMoves', { value() { emptyMaskCalls++; return []; } });
  // The current 11 features and graph relations do not consume the legal mask.
  // evaluate's empty-mask priors are intentionally discarded, never exposed as
  // a distribution over the real legal actions.
  const result = model.evaluate(view);
  if (emptyMaskCalls !== 1 || result.priors?.length !== 0
      || !(result.pointScores instanceof Float32Array)
      || result.pointScores.length !== ownedEngine.validPositions.length
      || ![...result.pointScores, result.value, result.passScore].every(finite))
    throw new Error('Original multiplayer unmasked-forward contract changed');
  return { pointScores: result.pointScores, value: result.value, passScore: result.passScore,
    distribution: 'not-returned', emptyMaskCalls };
}

function originalPriorArgmax(output) {
  let best = null;
  for (const candidate of output.priors) {
    if (!finite(candidate.prior) || candidate.prior < 0 || !finite(candidate.logit))
      throw new Error('Invalid original legal distribution');
    if (!best || candidate.prior > best.prior
        || candidate.prior === best.prior && coordinateOrder(candidate, best) < 0) best = candidate;
  }
  return best;
}

// Read-only with respect to source, including its history and object references.
// A bounded caller may throw from check(); interruption returns no guessed move
// and, in particular, never means that PASS has been proved legal/necessary.
export function selectLazyMultiplayerArgmax(model, source, { check = () => {} } = {}) {
  if (!Number.isInteger(source.gridSize) || source.gridSize < 5 || source.gridSize > 15)
    throw new Error('Lazy GNN experiment is scoped to board sizes 5 through 15');
  check();
  const engine = isolatedSearchEngine(source);
  const inference = inferMultiplayerLogitsWithoutLegalMask(model, engine);
  const ranked = engine.validPositions.map((point, actionIndex) => ({ point, actionIndex,
    logit: inference.pointScores[actionIndex] })).sort((a, b) => b.logit - a.logit || coordinateOrder(a, b));
  const stats = { nativeLegalProbes: 0, superkoRejected: 0, originalFullEvaluations: 0,
    ambiguousLogitFallback: false, rankedPositions: ranked.length, emptyMaskCalls: inference.emptyMaskCalls,
    exactOriginalPriorArgmax: true, completeLegalDistributionReturned: false };
  const nodes = engine._getPlayerNodes(engine.currentPlayer), hashOrder = engine._getStateHashOrder();
  let best = null, bestRank = -1;
  for (let index = 0; index < ranked.length; index++) {
    check();
    const candidate = ranked[index];
    const evaluation = GameEngine.prototype._evaluateMove.call(engine, candidate.point,
      engine.currentPlayer, nodes, hashOrder);
    stats.nativeLegalProbes++;
    if (evaluation.reason === 'SUPERKO_VIOLATION') stats.superkoRejected++;
    if (evaluation.legal) { best = candidate; bestRank = index; break; }
  }
  if (best) {
    // Equal logits already use the exact original coordinate tie order. The
    // first lower distinct score bounds every remaining distinct candidate,
    // including those whose legality has intentionally not been checked.
    const nextDistinct = ranked.slice(bestRank + 1).find(candidate => candidate.logit !== best.logit);
    if (nextDistinct && best.logit - nextDistinct.logit <= LAZY_GNN_NEAR_TIE_GAP) {
      check();
      stats.originalFullEvaluations++;
      stats.ambiguousLogitFallback = true;
      const output = model.evaluate(engine);
      if (output.pointScores.length !== inference.pointScores.length
          || output.pointScores.some((value, index) => !Object.is(value, inference.pointScores[index]))
          || !Object.is(output.value, inference.value) || !Object.is(output.passScore, inference.passScore))
        throw new Error('Legal-mask enumeration changed model inference');
      best = originalPriorArgmax(output);
      if (!best) throw new Error('Original evaluator lost a witnessed legal placement');
    }
  }
  check();
  const move = best ? { type: 'move', point: [...best.point], actionIndex: best.actionIndex,
    score: best.logit, policyLogit: best.logit, scoreKind: 'policy-logit', visits: 1 }
    : { type: 'pass', point: null, score: 0, scoreKind: 'no-legal-placement', visits: 1 };
  return { move, pointScores: inference.pointScores, value: inference.value, passScore: inference.passScore,
    distribution: 'not-returned', stats };
}
