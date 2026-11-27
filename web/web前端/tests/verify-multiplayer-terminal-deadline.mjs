import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { GameEngine } from "../GameEngine.js";
import { saveState, restoreState } from "../AIEngine.js";
import { serializeEngineState } from "../AIStateProtocol.js";
import { MultiplayerMinimaxAI } from "../MultiplayerSearch.js";
import { loadMultiplayerRuntime } from "../MultiplayerRuntime.js";

const fixtureUrl = new URL("./fixtures/multiplayer-terminal-deadline.json", import.meta.url);
const sources = ["../GameEngine.js", "../AIEngine.js", "../AIStateProtocol.js", "../MultiplayerSearch.js", "../MultiplayerRuntime.js", "./verify-multiplayer-terminal-deadline.mjs", "./fixtures/multiplayer-terminal-deadline.json"];
const hashes = async () => Object.fromEntries(await Promise.all(sources.map(async name => [name,
  createHash("sha256").update(await readFile(new URL(name, import.meta.url))).digest("hex")])));
const sourceHashes = await hashes();
const fixture = JSON.parse(await readFile(fixtureUrl, "utf8"));
assert.equal(fixture.settings.playerCount, 4);
assert.equal(fixture.settings.gridSize, 15);
assert.equal(fixture.actions.length, 128);

function copyEngine(source) {
  const copy = new GameEngine({gridSize: source.gridSize, playerCount: source.playerCount,
    boardShape: source.boardShape, initialPositions: source.initialPositions,
    startPlayer: source.startPlayer, rulesVersion: source.rulesVersion, deferTerritoryUpdates: true});
  restoreState(copy, saveState(source));
  copy._isReplayingBatch = true;
  return copy;
}
function terminalThreat(engine) {
  assert.equal(engine.gameOver, false);
  assert.equal(engine.consecutiveSkips, 0);
  for (let i = 1; i < engine.playerCount; i++) {
    assert.equal(engine.skipTurn().success, true);
    assert.equal(engine.gameOver, false, "The preceding genuine PASS must not already end the game");
    assert.equal(engine.consecutiveSkips, i);
  }
  const terminal = copyEngine(engine);
  assert.equal(terminal.skipTurn().success, true);
  assert.equal(terminal.gameOver, true);
  return terminal;
}

const engine = new GameEngine({...fixture.settings, deferTerritoryUpdates: true});
engine._isReplayingBatch = true;
for (const [index, point] of fixture.actions.entries()) {
  const result = point === null ? engine.skipTurn() : engine.playMove(point);
  assert.equal(result.success, true, `Fixture action ${index} must replay through canonical rules`);
}
terminalThreat(engine);
const stateBefore = serializeEngineState(engine), cacheBefore = saveState(engine), sourceLookup = engine._keyToIdx.get;
const {ai} = await loadMultiplayerRuntime("multiplayer-hard-v1", engine);
const scoring = {calls: 0, deadlineInterruptions: 0};
const nativeUpdate = GameEngine.prototype._updateTerritories;
GameEngine.prototype._updateTerritories = function (...args) {
  scoring.calls++;
  try { return nativeUpdate.apply(this, args); }
  catch (error) { scoring.deadlineInterruptions++; throw error; }
};
let moves, elapsedMs;
try {
  const start = performance.now();
  moves = ai.getTopMoves(engine, engine.currentPlayer, 5);
  elapsedMs = performance.now() - start;
} finally {
  GameEngine.prototype._updateTerritories = nativeUpdate;
}
assert(elapsedMs < 1000, `Complex terminal threat exceeded one second: ${elapsedMs.toFixed(1)} ms`);
assert(moves.length > 0, "Deadline must retain a legal incumbent");
for (const move of moves) {
  const trial = copyEngine(engine);
  assert.equal((move.point === null ? trial.skipTurn() : trial.playMove(move.point)).success, true);
}
assert.deepEqual(serializeEngineState(engine), stateBefore);
assert.deepEqual(saveState(engine), cacheBefore);
assert.equal(engine._keyToIdx.get, sourceLookup);
assert.equal(Object.hasOwn(engine, "_territoryComputationCheckpoint"), false);
assert(scoring.calls > 0);
assert(scoring.deadlineInterruptions > 0, "Regression must interrupt inside exact territory scoring");
assert.equal(ai.lastSearch.timedOut, true);
assert.equal(ai.lastSearch.terminalScoringInterrupted, true);
assert.equal(ai.lastSearch.completedDepth, 0, "Incomplete first exact iteration must remain uncompleted");
assert(moves.every(move => move.scoreBound === "heuristic"), "Interrupted terminal scores must not be labelled exact");

// An ample budget must retain the canonical terminal areas and exact utility.
const small = new GameEngine({gridSize: 5, playerCount: 4, rulesVersion: "territory-v2", deferTerritoryUpdates: true});
small._isReplayingBatch = true;
for (let step = 0; step < 10; step++) {
  const legal = small.getLegalMoves();
  assert(legal.length > 0 && !small.gameOver);
  assert.equal(small.playMove(legal[(step * 7 + 3) % legal.length].point).success, true);
}
const terminal = terminalThreat(small);
nativeUpdate.call(terminal);
const smallBefore = saveState(small), exactAI = new MultiplayerMinimaxAI({depth: 1, timeMs: 10000, exactScores: true});
let exactMoves, exactScoringCalls = 0, boundedAreas;
const expectedGrid = JSON.stringify([...small.grid]);
GameEngine.prototype._updateTerritories = function (...args) {
  const result = nativeUpdate.apply(this, args);
  exactScoringCalls++;
  if (this.gameOver && JSON.stringify([...this.grid]) === expectedGrid) {
    boundedAreas = Object.fromEntries(this.activePlayers.map(player => [player, this.cachedTerritories[player].area]));
  }
  return result;
};
try { exactMoves = exactAI.getTopMoves(small, small.currentPlayer, 1000); }
finally { GameEngine.prototype._updateTerritories = nativeUpdate; }
assert.equal(exactAI.lastSearch.timedOut, false);
assert.equal(exactAI.lastSearch.terminalScoringInterrupted, false);
assert.equal(exactAI.lastSearch.completedDepth, 1);
assert.deepEqual(saveState(small), smallBefore);
const pass = exactMoves.find(move => move.point === null);
assert(pass && pass.scoreBound === "exact");
const areas = Object.fromEntries(terminal.activePlayers.map(player => [player, terminal.cachedTerritories[player].area]));
assert.deepEqual(boundedAreas, areas, "Time-budgeted exact scoring must preserve all canonical areas");
assert(exactScoringCalls > 0);
const maxArea = Math.max(...Object.values(areas));
const winners = terminal.activePlayers.filter(player => areas[player] === maxArea);
assert.equal(pass.score, winners.includes(small.currentPlayer) ? 100000 / winners.length : -100000);
assert.deepEqual(await hashes(), sourceHashes, "Source changed during regression");
const report = {status: "PASS-COMPLEX-TERMINAL-DEADLINE-AND-EXACT-SCORING", command: "node web/web前端/tests/verify-multiplayer-terminal-deadline.mjs",
  node: process.version, sourceHashes, complex: {playerCount: 4, gridSize: 15, replayedActions: 128, genuinePasses: 3,
    elapsedMs, scoring, search: ai.lastSearch, candidateCount: moves.length, scoreBounds: [...new Set(moves.map(move => move.scoreBound))]},
  small: {playerCount: 4, gridSize: 5, exactScoringCalls, areas, passUtility: pass.score, search: exactAI.lastSearch},
  boundaries: "One canonical complex regression fixture and one small terminal parity case in Node; not an every-position or every-device one-second guarantee."};
const reportUrl = new URL("../../../docs/verification/multiplayer-20261022/terminal-deadline.json", import.meta.url);
await mkdir(new URL(".", reportUrl), {recursive: true});
await writeFile(reportUrl, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
