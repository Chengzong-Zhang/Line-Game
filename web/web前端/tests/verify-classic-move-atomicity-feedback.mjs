import assert from "node:assert/strict";
import GameEngine from "../GameEngine.js";
import GameController from "../GameController.js";

function interruptedPlacement(engine, point, stage, label) {
  const snapshotBefore = engine.getSnapshot();
  const before = engine._captureReplayState();
  const historyBefore = engine.historyHashes;
  const original = engine[stage];
  const controlledError = new Error(`CONTROLLED_${stage}`);
  engine[stage] = function (...args) {
    original.apply(this, args);
    throw controlledError;
  };
  const controller = Object.assign(Object.create(GameController.prototype), {
    engine, lastAction: null, renderer: { render() {} }, _emitActionFeedback() {},
  });
  try { assert.throws(() => controller._applyMove(point), error => error === controlledError); }
  finally { engine[stage] = original; }
  assert.deepEqual(engine._captureReplayState(), before, `${label}: interrupted placement changes no rule/cache state`);
  assert.deepEqual(historyBefore, before.historyHashes, `${label}: shared original history loses no entries`);
  assert.deepEqual(engine.getSnapshot(), snapshotBefore, `${label}: snapshot and legal moves recover`);
  assert.equal(controller.lastAction, null, `${label}: a failed move must not publish an action`);
  const recovered = engine.playMove(point);
  assert.equal(recovered.success, true, `${label}: the exact move is still retryable`);
  return recovered;
}

let cases = 0;
for (const rootMode of ["classic", "fixed-double", "add", "relocate"]) {
  for (const stage of ["_addNode", "_checkAndAutoSkip", "_updateTerritories", "getSnapshot"]) {
    const engine = new GameEngine({ gridSize: 9, playerCount: 2, rootMode,
      rulesVersion: "territory-v3", deferTerritoryUpdates: false });
    interruptedPlacement(engine, engine.getLegalMoves()[0].point, stage, `${rootMode}/${stage}`);
    cases++;
  }
}
for (const rootMode of ["classic", "add"]) {
  const engine = new GameEngine({ gridSize: 9, playerCount: 2, rootMode,
    rulesVersion: "territory-v3", deferTerritoryUpdates: true });
  assert.equal(engine.skipTurn().success, true);
  assert.equal(engine.consecutiveSkips, 1);
  const recovered = interruptedPlacement(engine, engine.getLegalMoves()[0].point, "getSnapshot", `${rootMode}/prior-PASS-deferred`);
  assert.equal(engine.consecutiveSkips, 0, "successful retry resets prior PASS exactly once");
  assert.equal(recovered.snapshot.territoryPending, true, "nonterminal retry retains deferred territory semantics");
  cases++;
}

// The last placement naturally exhausts both actors. Exact terminal scoring
// stays synchronous even when ordinary nonterminal territory was deferred.
const terminalPrefix = [[2,0],[0,4],[2,2],[3,0],[0,2],[2,1],[0,3],[1,2],[0,4],[1,3]];
const terminal = new GameEngine({ gridSize: 5, playerCount: 2, rulesVersion: "territory-v3", deferTerritoryUpdates: true });
for (const point of terminalPrefix) assert.equal(terminal.playMove(point).success, true);
assert.equal(terminal.gameOver, false);
const terminalResult = interruptedPlacement(terminal, [1, 1], "_updateTerritories", "terminal-deferred");
assert.equal(terminal.gameOver, true);
assert.equal(terminal.hasPendingTerritoryUpdate(), false);
assert.equal(terminalResult.snapshot.winner, terminal.getWinner());
cases++;
console.log(JSON.stringify({ status: "PASS_CLASSIC_MOVE_ATOMICITY", cases,
  scope: "real controller placement entry, root-v1/v2, complete history/cache rollback, prior PASS, deferred and terminal scoring" }));
