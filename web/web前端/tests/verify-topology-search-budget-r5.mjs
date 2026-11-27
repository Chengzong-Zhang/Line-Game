import assert from "node:assert/strict";
import "../TopologyGameEngine.js";
import { GameEngine } from "../GameEngine.js";
import { searchTopologyMoves } from "../TopologySearchAI.js";
import { makeTriangularPatchDefinition } from "./fixtures/board-topology-v1-fixtures.mjs";

const game = new GameEngine({ boardDefinition: makeTriangularPatchDefinition({ width: 5, height: 3 }) });
const before = game._captureTopologyState();
const depthOne = searchTopologyMoves(game, { maxDepth: 1, topN: 10, timeLimitMs: 5000 });
assert.equal(depthOne.searchInfo.completedDepth, 1);
assert.equal(depthOne.searchInfo.legalEnumerationComplete, true);
const interrupted = searchTopologyMoves(game, {
  maxDepth: 3, maxNodes: depthOne.searchInfo.nodes + 2, topN: 10, timeLimitMs: 5000,
});
assert.equal(interrupted.searchInfo.completedDepth, 1);
assert.equal(interrupted.searchInfo.budgetExceeded, true);
assert.deepEqual(interrupted.moves, depthOne.moves, "an interrupted iteration must not replace the completed one");

const expired = searchTopologyMoves(game, { deadline: performance.now() - 1, maxDepth: 3 });
assert.deepEqual(expired.moves, [], "an exhausted deadline must not be turned into a PASS");
assert.equal(expired.searchInfo.legalEnumerationComplete, false);
assert.equal(expired.searchInfo.fallbackReason, "no-action-before-budget");
assert.equal(expired.searchInfo.selective, true);
assert.deepEqual(game._captureTopologyState(), before);
assert.equal(Object.hasOwn(game, "_hasValidMoves"), false);

// Force expiration partway through the rule probes after finding a legal move.
const evaluate = game._evaluateMove;
let probes = 0;
game._evaluateMove = function (...args) {
  const result = evaluate.apply(this, args);
  probes++;
  if (result.legal) {
    const until = performance.now() + 50;
    while (performance.now() < until) { /* one slow, non-preemptible rule probe */ }
  }
  return result;
};
try {
  const bounded = searchTopologyMoves(game, { timeLimitMs: 25 });
  assert.ok(probes > 0);
  assert.equal(bounded.searchInfo.legalEnumerationComplete, false);
  assert.equal(bounded.moves[0]?.type, "move");
  assert.equal(evaluate.call(game, bounded.moves[0].vertexId).legal, true);
  assert.equal(bounded.searchInfo.fallbackReason, "legal-action-after-budget");
} finally { game._evaluateMove = evaluate; }
assert.deepEqual(game._captureTopologyState(), before);
console.log("PASS topology shared deadline, completed iteration preservation, legal timeout fallback, restored state");
