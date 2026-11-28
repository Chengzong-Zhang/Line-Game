import * as parent from './MultiplayerEdgeGeometrySearch.generated.mjs';
import { withDeltaEdgeCleanup } from './NativeDeltaEdgeCleanupV1.mjs';
export const isolatedSearchEngine = parent.isolatedSearchEngine;
export const multiplayerMetrics = parent.multiplayerMetrics;
export function visitPolicyCandidates(engine, player, visit, options = {}) {
  return withDeltaEdgeCleanup(engine, () => parent.visitPolicyCandidates(engine, player, visit, options), options.deltaEdgeDiagnostics);
}
export function fastPolicyCandidates(source, player = source.currentPlayer, options = {}) {
  const engine = isolatedSearchEngine(source), candidates = [];
  visitPolicyCandidates(engine, player, candidate => candidates.push(candidate), options);
  return candidates;
}
