import assert from "node:assert/strict";
import { GameEngine } from "../GameEngine.js";
import { saveState } from "../AIEngine.js";
import { serializeEngineState } from "../AIStateProtocol.js";
import { auditDefensiveReplyCoverage } from "../DefensiveReplyCoverage.js";

function position() {
  const engine = new GameEngine({ gridSize: 5, playerCount: 2, boardShape: "triangle",
    rulesVersion: "territory-v3", deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  for (const [actor, point] of [["BLACK", [1, 0]], ["WHITE", [0, 4]],
    ["BLACK", [1, 2]], ["WHITE", [3, 0]]]) {
    assert.equal(engine.currentPlayer, actor);
    assert.equal(engine.playMove(point).success, true);
  }
  return engine;
}
const engine = position();
const before = saveState(engine), serializedBefore = serializeEngineState(engine);
const rootKeys = [...engine.getLegalMoves().map(move => move.point.join(",")), "PASS"];
const result = auditDefensiveReplyCoverage(engine, { depth: 4, maxNodes: 10000, timeMs: 8000 });
assert.equal(result.status, "COMPLETE_COVERAGE");
assert.equal(result.complete, true);
assert.deepEqual(result.rootActionKeys, rootKeys);
assert.equal(result.rootsCompleted, rootKeys.length);
assert.equal(result.observed.nonterminalInsufficientLeaves, 1);
assert.equal(result.observed.nonterminalMinActions.WHITE, 1);
assert.deepEqual(result.observed.insufficientWitness.actions, [
  { actor: "BLACK", point: null }, { actor: "WHITE", point: [1, 3] },
  { actor: "BLACK", point: [0, 2] }, { actor: "BLACK", point: [2, 2] },
]);
assert.ok(result.observed.terminalLeaves > 0);
assert.ok(result.observed.terminalWitness);
const terminalReplay = position();
const terminalCounts = { BLACK: 0, WHITE: 0 };
for (const { actor, point } of result.observed.terminalWitness.actions) {
  assert.equal(terminalReplay.currentPlayer, actor);
  assert.equal((point === null ? terminalReplay.skipTurn() : terminalReplay.playMove(point)).success, true);
  terminalCounts[actor]++;
}
assert.equal(terminalReplay.gameOver, true);
assert.deepEqual(terminalCounts, result.observed.terminalWitness.counts);
// Reproduce the incomplete nonterminal witness using actual native actions.
const replay = position();
for (const { actor, point } of result.observed.insufficientWitness.actions) {
  assert.equal(replay.currentPlayer, actor);
  assert.equal((point === null ? replay.skipTurn() : replay.playMove(point)).success, true);
}
assert.equal(replay.gameOver, false);
const extended = auditDefensiveReplyCoverage(engine, { depth: 4, extendUntilReplies: true,
  maxNodes: 10000, timeMs: 8000 });
assert.equal(extended.complete, true);
assert.equal(extended.observed.nonterminalInsufficientLeaves, 0);
assert.ok(extended.observed.maxReachedPly > 4);
assert.ok(extended.observed.nonterminalMinActions.WHITE >= 2);
assert.ok(extended.observed.terminalLeaves > 0);
const capped = auditDefensiveReplyCoverage(engine, { depth: 4, extendUntilReplies: true,
  maxPly: 4, maxNodes: 10000, timeMs: 8000 });
assert.equal(capped.status, "UNKNOWN_BUDGET");
assert.equal(capped.complete, false);
assert.equal(capped.unknownReason, "PLY_LIMIT");
// The PASS/PASS branch terminates natively before two WHITE actions.
const opening = new GameEngine({ gridSize: 5, playerCount: 2, boardShape: "triangle",
  rulesVersion: "territory-v3", deferTerritoryUpdates: true });
const pass = auditDefensiveReplyCoverage(opening, { depth: 2, maxNodes: 10000, timeMs: 8000 });
assert.equal(pass.complete, true);
assert.ok(pass.observed.terminalLeaves > 0);
assert.equal(pass.observed.terminalMinActions.WHITE, 1);
const nativePass = new GameEngine({ gridSize: 5, playerCount: 2, boardShape: "triangle",
  rulesVersion: "territory-v3", deferTerritoryUpdates: true });
assert.equal(nativePass.skipTurn().success, true);
assert.equal(nativePass.skipTurn().success, true);
assert.equal(nativePass.gameOver, true);
const three = new GameEngine({ gridSize: 5, playerCount: 3, rulesVersion: "territory-v3",
  deferTerritoryUpdates: true });
const threeBefore = saveState(three);
const threeResult = auditDefensiveReplyCoverage(three, { depth: 1, maxNodes: 10000, timeMs: 8000 });
assert.equal(threeResult.complete, true);
assert.deepEqual(threeResult.observed.nonterminalMinActions, { BLACK: 1, WHITE: 0, PURPLE: 0 });
assert.deepEqual(saveState(three), threeBefore);
const limited = auditDefensiveReplyCoverage(engine, { depth: 4, maxNodes: 4, timeMs: 8000 });
assert.equal(limited.status, "UNKNOWN_BUDGET");
assert.equal(limited.complete, false);
assert.equal(limited.unknownReason, "NODE_BUDGET");
assert.ok(limited.rootsCompleted < rootKeys.length);
const timeLimited = auditDefensiveReplyCoverage(engine, { depth: 4, maxNodes: 10000, timeMs: 0 });
assert.equal(timeLimited.status, "UNKNOWN_BUDGET");
assert.equal(timeLimited.unknownReason, "TIME_BUDGET");
assert.equal(timeLimited.rootActionKeys, null);
let calls = 0;
assert.throws(() => auditDefensiveReplyCoverage(engine, { depth: 4, timeMs: 8000,
  now: () => { if (++calls === 12) throw new Error("injected clock fault"); return 0; } }), /injected clock fault/);
assert.deepEqual(saveState(engine), before);
assert.deepEqual(serializeEngineState(engine), serializedBefore);
assert.throws(() => auditDefensiveReplyCoverage(engine, { depth: 0 }), /Invalid/);
assert.deepEqual(saveState(engine), before);
console.log(JSON.stringify({ status: "PASS", nodes: result.nodes, roots: result.rootsCompleted,
  nonterminalLeaves: result.observed.nonterminalLeaves, terminalLeaves: result.observed.terminalLeaves,
  nonterminalInsufficientLeaves: result.observed.nonterminalInsufficientLeaves,
  nonterminalMinActions: result.observed.nonterminalMinActions,
  terminalMinActions: result.observed.terminalMinActions,
  extendedNodes: extended.nodes, extendedMaxPly: extended.observed.maxReachedPly,
  limitedStatus: limited.status, timeLimitedStatus: timeLimited.status }));
