import * as parent from './MultiplayerEdgeGeometrySearch.generated.mjs';
import { withSettledNonattackCrawl } from './NativeSettledCrawlV1.mjs';
export const isolatedSearchEngine = parent.isolatedSearchEngine;
export const multiplayerMetrics = parent.multiplayerMetrics;
export function visitPolicyCandidates(engine, player, visit, options = {}) {
  return withSettledNonattackCrawl(engine, () => parent.visitPolicyCandidates(engine, player, visit, options),
    options.crawlDiagnostics);
}
export function fastPolicyCandidates(source, player = source.currentPlayer, options = {}) {
  const engine = isolatedSearchEngine(source), candidates = [];
  visitPolicyCandidates(engine, player, candidate => candidates.push(candidate), options);
  return candidates;
}
