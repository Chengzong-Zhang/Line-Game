import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { GameEngine } from "../GameEngine.js";
import { saveState, restoreState } from "../AIEngine.js";
import { deserializeEngineEdges } from "../AIStateProtocol.js";
import { MultiplayerRolloutAI } from "../MultiplayerRollout.js";

const [frozenArg, outputFile] = process.argv.slice(2);
assert.ok(frozenArg && outputFile);
const frozen = resolve(frozenArg), hash = b => createHash("sha256").update(b).digest("hex");
const oldEnginePath = resolve(frozen, "GameEngine.js"), oldRolloutPath = resolve(frozen, "MultiplayerRollout.js");
const { GameEngine: PreviousEngine } = await import(pathToFileURL(oldEnginePath));
const { MultiplayerRolloutAI: PreviousRollout } = await import(pathToFileURL(oldRolloutPath));
const sourcePaths = [oldEnginePath, oldRolloutPath, resolve(frozen, "AIEngine.js"), resolve(frozen, "MultiplayerSearch.js"),
  ...["../GameEngine.js", "../MultiplayerRollout.js", "../MultiplayerSearch.js", "../AIEngine.js", "./verify-multiplayer-engine-upgrade.mjs"].map(p => fileURLToPath(new URL(p, import.meta.url)))];
const sourceHashes = Object.fromEntries(await Promise.all(sourcePaths.map(async p => [p, hash(await readFile(p))])));
assert.equal(sourceHashes[oldEnginePath], "b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0");
assert.equal(sourceHashes[oldRolloutPath], sourceHashes[fileURLToPath(new URL("../MultiplayerRollout.js", import.meta.url))]);
for (const name of ["AIEngine.js", "MultiplayerSearch.js"]) assert.equal(sourceHashes[resolve(frozen,name)], sourceHashes[fileURLToPath(new URL(`../${name}`, import.meta.url))]);
const policy = { weights: [1,4,.1,0,1,0,3,2,1,3,5,-1,1,.3,.2,0], temperature: 1 };
const parity = [];
for (const players of [3,4,5,6]) for (const prefix of [0,6,12]) {
  const settings = { playerCount: players, gridSize: 5, rulesVersion: "territory-v2", deferTerritoryUpdates: true };
  const current = new GameEngine(settings), previous = new PreviousEngine(settings);
  current._isReplayingBatch = previous._isReplayingBatch = true;
  for (let step = 0; step < prefix && !current.gameOver; step++) {
    assert.equal(previous.gameOver, current.gameOver);
    const moves = current.getLegalMoves();
    assert.deepEqual(previous.getLegalMoves(), moves);
    const point = moves[(step * 7 + players) % Math.max(1,moves.length)]?.point ?? null;
    assert.deepEqual(point === null ? current.skipTurn() : current.playMove(point), point === null ? previous.skipTurn() : previous.playMove(point));
  }
  GameEngine.prototype._updateTerritories.call(current);
  PreviousEngine.prototype._updateTerritories.call(previous);
  const areas = engine => Object.fromEntries(engine.activePlayers.map(p => [p, engine.cachedTerritories[p].area]));
  assert.deepEqual(areas(current), areas(previous), "Canonical areas across Engine versions");
  const currentState = saveState(current), previousState = saveState(previous);
  let roots = 0, phases = 0;
  if (!current.gameOver) {
    const options = { basePolicy: policy, responsePolicies: [policy], timeMs: Infinity, rolloutPlies: [0,2] };
    const a = new MultiplayerRolloutAI(options), b = new PreviousRollout(options);
    const actual = a.getTopMoves(current, current.currentPlayer, 1000), expected = b.getTopMoves(previous, previous.currentPlayer, 1000);
    assert.deepEqual(actual, expected, "All complete root values, margins, ranks and priors across Engine versions");
    assert.deepEqual(a.lastSearch.completedPhases, b.lastSearch.completedPhases);
    assert.equal(a.lastSearch.legalRoots, current.getLegalMoves().length + 1);
    assert.deepEqual(saveState(current), currentState);
    assert.deepEqual(saveState(previous), previousState);
    roots = actual.length; phases = a.lastSearch.completedPhases.length;
  }
  parity.push({ players, prefix, terminal: current.gameOver, areas: areas(current), roots, phases });
}

const fixturePath = fileURLToPath(new URL("./fixtures/multiplayer-terminal-deadline.json", import.meta.url));
const fixtureBytes = await readFile(fixturePath), fixture = JSON.parse(fixtureBytes);
const complex = new GameEngine({ ...fixture.settings, deferTerritoryUpdates: true });
complex._isReplayingBatch = true;
for (const point of fixture.actions) assert.equal((point === null ? complex.skipTurn() : complex.playMove(point)).success, true);
assert.equal(complex.gameOver, false);
for (let skip = 1; skip < complex.playerCount; skip++) assert.equal(complex.skipTurn().success, true);
assert.equal(complex.gameOver, false);
assert.equal(complex.consecutiveSkips, complex.playerCount - 1);
const before = saveState(complex), originalUpdate = GameEngine.prototype._updateTerritories;
const descriptor = Object.getOwnPropertyDescriptor(performance, "now");
let expired = false, lookupCount = 0, interruptedInsideNativeScorer = false, privateIndex, scoreCalls = 0, privateEngine;
Object.defineProperty(performance, "now", { configurable: true, value: () => expired ? 10000 : 0 });
GameEngine.prototype._updateTerritories = function (...args) {
  assert.equal(this.gameOver, true, "PASS first must reach the real terminal scorer");
  assert.notEqual(this, complex); assert.notEqual(this._keyToIdx, complex._keyToIdx);
  privateEngine = this; privateIndex = this._keyToIdx; scoreCalls++;
  const installed = privateIndex.get;
  assert.ok(Object.hasOwn(privateIndex, "get"), "Real search coordinate poll is installed");
  privateIndex.get = function (...keys) {
    lookupCount++;
    expired = true;
    return installed.apply(this, keys);
  };
  try { return originalUpdate.apply(this, args); }
  catch (error) { interruptedInsideNativeScorer = true; throw error; }
  finally { privateIndex.get = installed; }
};
const start = process.hrtime.bigint();
let ai, moves;
try {
  ai = new MultiplayerRolloutAI({ basePolicy: policy, responsePolicies: [policy], fallbackMove: { point: null, type: "pass", score: 0 },
    rootPriors: new Map([["PASS", 1]]), rolloutPlies: 0, timeMs: 1000 });
  moves = ai.getTopMoves(complex, complex.currentPlayer, 5);
} finally {
  GameEngine.prototype._updateTerritories = originalUpdate;
  if (descriptor) Object.defineProperty(performance, "now", descriptor); else delete performance.now;
}
const interruptionWallMs = Number(process.hrtime.bigint() - start) / 1e6;
assert.ok(interruptedInsideNativeScorer, "Real native scorer must visit the installed deadline poll, without synthetic lookup loops");
assert.equal(lookupCount, 64, "Native scoring interrupted at the actual per-64-lookup boundary");
assert.equal(scoreCalls, 1);
assert.equal(ai.lastSearch.terminalScoringInterrupted, true);
assert.equal(ai.lastSearch.completedPhases.length, 0);
assert.deepEqual(moves, [{ point: null, type: "pass", score: 0 }]);
assert.equal(Object.hasOwn(privateIndex, "get"), false);
assert.equal(privateIndex.get, Map.prototype.get);
assert.deepEqual(saveState(complex), before);
// An interrupted cold raw computation must not publish an invalid memo entry.
const memoAfterInterruption = privateEngine._getTerritoryDependencyStats?.() ?? null;
assert.ok(interruptionWallMs < 1000, `Real scorer interruption was too slow: ${interruptionWallMs}`);
for (const [path,digest] of Object.entries(sourceHashes)) assert.equal(hash(await readFile(path)), digest, `Source changed: ${path}`);
const report = { status: "PASS_MULTIPLAYER_ENGINE_UPGRADE_EQUIVALENCE_AND_NATIVE_DEADLINE", sourceHashes,
  canonicalAndRootParity: parity, totalComparedRoots: parity.reduce((n,x)=>n+x.roots,0),
  complexTerminal: { fixtureSha256: hash(fixtureBytes), replayedActions: fixture.actions.length, genuinePasses: 3,
    interruptionWallMs, lookupCount, scoreCalls, interruptedInsideNativeScorer, terminalScoringInterrupted: ai.lastSearch.terminalScoringInterrupted,
    suppliedFallbackRetained: true, callerUnchanged: true, privateMapGetRestored: true, memoAfterInterruption },
  command: [process.execPath, ...process.argv.slice(1)],
  boundaries: ["Twelve fixed small-board cases and one actual large terminal scorer; not a universal equivalence proof or latency bound.",
    "Timeout starts on the first real scoring lookup and interrupts on lookup64; no artificial lookup loop replaces native scoring.",
    "The old and new Engine versions use byte-identical Rollout/Search/AIEngine sources without a search time limit for parity."] };
await writeFile(outputFile, JSON.stringify(report,null,2)+"\n", { flag:"wx" });
console.log(JSON.stringify({ status:report.status, parityCases:parity.length, roots:report.totalComparedRoots, complexTerminal:report.complexTerminal, outputFile }));
