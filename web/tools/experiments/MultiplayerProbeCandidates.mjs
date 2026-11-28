// Isolated experiment. Production Engine/Search/Runtime do not import this file.
import { isolatedSearchEngine, potentialMoves, multiplayerMetrics, multiplayerMoveFeatures } from "../../web前端/MultiplayerSearch.js";
import { FastMultiplayerPolicy } from "../../web前端/MultiplayerRuntime.js";

const defaultFeatures = (engine, player, point, before, previous) =>
  multiplayerMoveFeatures(engine, player, point, before, multiplayerMetrics(engine), previous);

// The caller must own this engine. The public wrapper below creates a private
// search engine first. No history/board result cache survives an enumeration.
export function visitProbePolicyCandidates(engine, player, visit, {
  before = multiplayerMetrics(engine), beforeCandidate = null,
  featureReader = defaultFeatures, diagnostics = null
} = {}) {
  if (player !== engine.currentPlayer) throw new Error("Only the current player can be analysed");
  const sourceNodes = engine._getPlayerNodes(player), hashOrder = engine._getStateHashOrder();
  const originalHash = engine._computeStateHash;
  const descriptor = Object.getOwnPropertyDescriptor(engine, "_computeStateHash");
  const stats = diagnostics ?? {};
  Object.assign(stats, { potentialCandidates: 0, legalCandidates: 0, hashProbes: 0,
    superkoRejected: 0, sampledLegalPositions: 0, nodeEnumerations: 1, hashOrderEnumerations: 1 });
  let pending = null, features, readingFeatures = false;
  // Native _evaluateMove calls this only after its real _addNode succeeds.
  // Check exactly the same complete Superko hash before reading features; its
  // own history check remains authoritative, and only its legal result emits.
  // This avoids changing or copying GameEngine's rule implementation.
  engine._computeStateHash = function (nextPlayer, orderedPoints) {
    const identity = originalHash.call(this, nextPlayer, orderedPoints);
    if (pending && !readingFeatures) {
      pending.hashCalls++;
      if (pending.hashCalls !== 1 || this !== engine || orderedPoints !== hashOrder)
        throw new Error("Native move-probe hash contract changed");
      stats.hashProbes++;
      if (!this.historyHashes.has(identity)) {
        readingFeatures = true;
        try {
          features = featureReader(this, player, pending.point, before, pending.previous);
          stats.sampledLegalPositions++;
        } finally { readingFeatures = false; }
      }
    }
    return identity;
  };
  try {
    for (const point of potentialMoves(engine, player)) {
      beforeCandidate?.(point);
      stats.potentialCandidates++;
      pending = { point, previous: engine._getState(point), hashCalls: 0 }; features = undefined;
      const result = engine._evaluateMove(point, player, sourceNodes, hashOrder);
      pending = null;
      if (result.legal) {
        if (!Array.isArray(features) || features.length !== 16 || !features.every(Number.isFinite))
          throw new Error("Native probe did not produce the complete finite 16-feature vector");
        stats.legalCandidates++;
        visit({ point: [...point], features });
      } else {
        if (features !== undefined) throw new Error("Native probe legality changed after feature sampling");
        if (result.reason === "SUPERKO_VIOLATION") stats.superkoRejected++;
      }
    }
  } finally {
    pending = null;
    if (descriptor) Object.defineProperty(engine, "_computeStateHash", descriptor);
    else delete engine._computeStateHash;
  }
  return stats;
}

export function probePolicyCandidates(source, player = source.currentPlayer, options = {}) {
  if (player !== source.currentPlayer) throw new Error("Only the current player can be analysed");
  const engine = isolatedSearchEngine(source), candidates = [];
  visitProbePolicyCandidates(engine, player, candidate => candidates.push(candidate), options);
  return candidates;
}

export class ProbeFastMultiplayerPolicy extends FastMultiplayerPolicy {
  getTopMoves(engine, player = engine.currentPlayer, topN = 5) {
    const start = performance.now(), diagnostics = {};
    const moves = probePolicyCandidates(engine, player, { diagnostics }).map(move => ({ point: move.point,
      score: move.features.reduce((value, feature, i) => value + feature * this.spec.weights[i], 0) / (this.spec.temperature ?? 1),
      visits: 1 })).sort((a,b) => b.score-a.score || a.point[1]-b.point[1] || a.point[0]-b.point[0]);
    const maximum = moves[0]?.score ?? 0, total = moves.reduce((value, move) => value + Math.exp(move.score-maximum), 0);
    moves.forEach(move => { move.prior = Math.exp(move.score-maximum)/total; });
    this.lastSearch = { elapsedMs: performance.now()-start, algorithm: "trained-linear-policy",
      legalCandidates: moves.length, candidateBackend: "native-legality-probe-experiment", ...diagnostics };
    return moves.slice(0,topN);
  }
}
