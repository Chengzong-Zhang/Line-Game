import assert from "node:assert/strict";
import { GameEngine } from "../GameEngine.js";
import { MinimaxAI, saveState, restoreState } from "../AIEngine.js?v=20261029-unified-r1";
import { serializeEngineState } from "../AIStateProtocol.js";

// Seed 20261117 / oracle 086; each action is replayed through native rules.
const prefix = [
  ["BLACK", [1, 0]], ["WHITE", [0, 4]], ["BLACK", [1, 2]],
  ["WHITE", [3, 0]], ["BLACK", [2, 2]],
];
const settings = { gridSize: 5, playerCount: 2, boardShape: "triangle", rulesVersion: "territory-v3", deferTerritoryUpdates: true };
function make(count = prefix.length, overrides = {}) {
  const engine = new GameEngine({ ...settings, ...overrides });
  engine._isReplayingBatch = true;
  for (const [actor, point] of prefix.slice(0, count)) {
    assert.equal(engine.currentPlayer, actor);
    assert.equal(engine.playMove(point).success, true);
  }
  return engine;
}
function state(engine) { return serializeEngineState(engine); }
function compareLeaves(engine, label, entry = "recursive") {
  const ai = new MinimaxAI(1), actor = engine.currentPlayer;
  const before = state(engine), initial = saveState(engine);
  const actions = [...ai.orderMoves(engine, ai.getLegalMoves(engine, actor), actor), null];
  const expected = [];
  for (const point of actions) {
    const ok = point === null ? engine.skipTurn() : engine.playMove(point);
    assert.equal(ok.success, true, `${label}: native action`);
    const value = ai.evaluate(engine, actor);
    expected.push({ point, state: state(engine), value });
    restoreState(engine, initial);
  }
  let index = 0;
  const evaluate = ai.evaluate;
  ai.evaluate = function (e, player) {
    const actual = state(e), value = evaluate.call(this, e, player);
    const item = expected[index++];
    assert.deepEqual(actual, item.state, `${label}: native state at ${JSON.stringify(item.point)}`);
    assert.equal(value, item.value, `${label}: native value at ${JSON.stringify(item.point)}`);
    return value;
  };
  if (entry === "root") ai.searchAtDepth(engine, actor, actions.length);
  else ai.minimax(engine, 1, -Infinity, Infinity, actor);
  assert.equal(index, expected.length, `${label}: all roots including PASS`);
  assert.deepEqual(state(engine), before, `${label}: restored after search`);
  return expected;
}
const preSkip = make(4);
const actor = preSkip.currentPlayer;
const beforeSkip = saveState(preSkip);
assert.equal(preSkip.playMove([2, 2]).success, true);
assert.equal(preSkip.currentPlayer, actor, "automatic skip returns to same actor");
assert.equal(preSkip.consecutiveSkips, 1);
assert.equal(preSkip.gameOver, false);
restoreState(preSkip, beforeSkip);
compareLeaves(preSkip, "same actor after forced skip");
const terminal = compareLeaves(make(), "automatic terminal");
compareLeaves(make(), "root automatic terminal", "root");
const finish = terminal.find(x => JSON.stringify(x.point) === "[0,4]");
assert.equal(finish.state.gameOver, true);
assert.equal(finish.state.consecutiveSkips, 2);
assert.equal(finish.state.currentPlayer, "BLACK");
assert.equal(finish.value, 1_000_000);
const native = make();
assert.equal(native.playMove([0, 4]).success, true);
assert.equal(native.getWinner(), "BLACK");
assert.deepEqual(native.activePlayers.map(p => native.cachedTerritories[p].area), [10, 2]);
compareLeaves(make(0), "nonterminal and PASS");
const passed = make(0);
assert.equal(passed.skipTurn().success, true);
assert.equal(passed.consecutiveSkips, 1);
const passLeaves = compareLeaves(passed, "terminal PASS boundary");
assert.equal(passLeaves.find(x => x.point === null).state.gameOver, true);
for (const rulesVersion of ["territory-v1", "territory-v2"]) {
  compareLeaves(make(0, { rulesVersion }), rulesVersion);
}
// Exception during a speculative leaf must restore the original complete state.
const failure = make(), prior = state(failure), originalAutoSkip = failure._checkAndAutoSkip;
const crashingAI = new MinimaxAI(1);
crashingAI.evaluate = () => { throw new Error("leaf test exception"); };
assert.throws(() => crashingAI.minimax(failure, 1, -Infinity, Infinity, failure.currentPlayer), /leaf test exception/);
assert.deepEqual(state(failure), prior);
assert.equal(failure._checkAndAutoSkip, originalAutoSkip);
// Failure inside the native transition also restores both search and engine state.
const transitionFailure = make(), transitionBefore = transitionFailure._captureReplayState(), transitionBatch = transitionFailure._isReplayingBatch;
const injected = () => { throw new Error("auto-skip test exception"); };
transitionFailure._checkAndAutoSkip = injected;
assert.throws(() => new MinimaxAI(1).minimax(transitionFailure, 1, -Infinity, Infinity, transitionFailure.currentPlayer), /auto-skip test exception/);
assert.deepEqual(transitionFailure._captureReplayState(), transitionBefore);
assert.equal(transitionFailure._isReplayingBatch, transitionBatch);
assert.equal(transitionFailure._checkAndAutoSkip, injected);
// Exercise real terminal scoring, including the deferred territory cache refresh.
// Root search owns the replay flag; recursive search inherits a replay context.
for (const entry of ["root", "recursive"]) {
  for (const failAfterScoring of [false, true]) {
    const e = make();
    e._isReplayingBatch = entry === "recursive";
    const before = e._captureReplayState(), priorBatch = e._isReplayingBatch;
    assert.notEqual(e._territoryCacheRevision, e._territoryStateRevision, "fixture must have stale territory cache");
    const ai = new MinimaxAI(1), originalEvaluate = ai.evaluate;
    let observedTerminal = false;
    ai.evaluate = function (engine, player) {
      const value = originalEvaluate.call(this, engine, player);
      if (engine.gameOver && engine.consecutiveSkips === 2
        && engine._getState([0, 4]) === engine._getPlayerStates("BLACK").node) {
        observedTerminal = true;
        assert.equal(engine.getWinner(), "BLACK");
        assert.deepEqual(engine.activePlayers.map(p => engine.cachedTerritories[p].area), [10, 2]);
        assert.equal(engine._territoryCacheRevision, engine._territoryStateRevision);
        if (failAfterScoring) throw new Error("post-score exception");
      }
      return value;
    };
    const run = () => entry === "root"
      ? ai.searchAtDepth(e, e.currentPlayer, 2)
      : ai.minimax(e, 1, -Infinity, Infinity, e.currentPlayer);
    if (failAfterScoring) assert.throws(run, /post-score exception/);
    else run();
    assert.equal(observedTerminal, true, `${entry}: exercised real terminal scoring`);
    assert.deepEqual(e._captureReplayState(), before, `${entry}: complete replay state and territory cache restored`);
    assert.equal(e._isReplayingBatch, priorBatch, `${entry}: replay flag restored`);
    assert.equal(e._territoryStateRevision, before.territoryStateRevision);
    assert.equal(e._territoryCacheRevision, before.territoryCacheRevision);
    assert.deepEqual(e.cachedTerritories, before.cachedTerritories);
  }
}
console.log("native leaf transitions: PASS");
