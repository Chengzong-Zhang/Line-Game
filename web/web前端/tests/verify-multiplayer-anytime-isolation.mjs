// Independent exception/deadline audit of the isolated anytime experiment.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { GameEngine } from "../GameEngine.js";
import { MultiplayerRolloutAI } from "../MultiplayerRollout.js";
import { MultiplayerAnytimeRolloutAI } from "../../tools/experiments/MultiplayerAnytimeRollout.mjs";

const live = process.argv.includes("--live");
const reportFile = process.argv.slice(2).find(value => value !== "--live");
const createAI = options => live
  ? new MultiplayerRolloutAI({ ...options, publishCompletedComparisons: true })
  : new MultiplayerAnytimeRolloutAI(options);
const files = ["../GameEngine.js", "../AIEngine.js", "../MultiplayerSearch.js",
  "../../tools/experiments/MultiplayerAnytimeRollout.mjs", "./verify-multiplayer-anytime-isolation.mjs",
  ...(live ? ["../MultiplayerRollout.js"] : [])];
const hash = b => createHash("sha256").update(b).digest("hex");
const sourceHashes = Object.fromEntries(await Promise.all(files.map(async file => [file, hash(await readFile(new URL(file, import.meta.url)))])));
const base = { weights: [1,4,.1,0,1,0,3,2,1,3,5,-1,1,.3,.2,0], temperature: 1 };
const nativeUpdate = GameEngine.prototype._updateTerritories;
const nativeClock = Object.getOwnPropertyDescriptor(performance, "now");
const nativeTraversalNames = ["_bfsFromSource", "_reconstructPaths", "_iterateReconstructedPaths",
  "_iterateTerritoryPaths", "_iterateCoveredTerritoryPaths", "_getCoveredPoints"];
const nativeTraversal = Object.fromEntries(nativeTraversalNames.map(name => [name, GameEngine.prototype[name]]));
const capture = engine => ({ references: Object.entries(engine),
  values: Object.fromEntries(Object.entries(engine).filter(([, value]) => typeof value !== "function").map(([name, value]) => [name, structuredClone(value)])) });
const unchanged = (engine, before) => {
  assert.deepEqual(Object.keys(engine), before.references.map(([name]) => name));
  for (const [name, value] of before.references) assert.equal(engine[name], value, `Caller property reference changed: ${name}`);
  assert.deepEqual(capture(engine).values, before.values, "Caller nested state/geometry/cache values changed");
  assert.equal(Object.hasOwn(engine._keyToIdx, "get"), false);
};
const rows = [];
for (const players of [3,4,5,6]) {
  const engine = new GameEngine({ playerCount: players, gridSize: 5, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  for (let i = 0; i < 6 && !engine.gameOver; i++) {
    const legal = engine.getLegalMoves();
    const point = legal[(players + 3 * i) % Math.max(1, legal.length)]?.point ?? null;
    assert.ok((point === null ? engine.skipTurn() : engine.playMove(point)).success);
  }
  assert.equal(engine.gameOver, false);
  engine._updateTerritories();
  engine.getSnapshot();
  const before = capture(engine), options = { basePolicy: base, timeMs: Infinity, rolloutPlies: 0,
    fallbackMove: { type: "pass", point: null, score: 123 }, traceComparisons: true };
  const expected = createAI(options).getTopMoves(engine, engine.currentPlayer, 1000);
  unchanged(engine, before);
  for (const mode of ["native-poll-timeout", "canonical-exception", "policy-exception"]) {
    let privateIndex, privateEngine, nativeIdentityPreserved = false, expired = false, policyCalls = 0;
    const marker = new Error(`Independent anytime audit: ${mode}`);
    const ai = createAI({ ...options, timeMs: 1000,
      ...(mode === "policy-exception" ? { basePolicy: { score: values => {
        if (++policyCalls === 1) throw marker;
        return values.reduce((sum, value, i) => sum + value * base.weights[i], 0);
      } } } : {}) });
    Object.defineProperty(performance, "now", { configurable: true, value: () => expired ? 10000 : 0 });
    GameEngine.prototype._updateTerritories = function () {
      if (Object.hasOwn(this._keyToIdx, "get")) {
        privateIndex = this._keyToIdx; privateEngine = this;
        assert.notEqual(this, engine); assert.notEqual(privateIndex, engine._keyToIdx);
        nativeIdentityPreserved = nativeTraversalNames.every(name => this[name] === nativeTraversal[name]);
        assert.ok(nativeIdentityPreserved);
        if (mode === "canonical-exception") throw marker;
        if (mode === "native-poll-timeout") {
          expired = true;
          for (let i = 0; i < 64; i++) privateIndex.get("0,0");
          assert.fail("The canonical index poll did not interrupt within 64 lookups");
        }
      }
      return nativeUpdate.call(this);
    };
    let actual;
    try {
      if (mode === "native-poll-timeout") actual = ai.getTopMoves(engine, engine.currentPlayer, 1000);
      else assert.throws(() => ai.getTopMoves(engine, engine.currentPlayer, 1000), error => error === marker, `${players} players: ${mode}`);
    } finally {
      GameEngine.prototype._updateTerritories = nativeUpdate;
      if (nativeClock) Object.defineProperty(performance, "now", nativeClock); else delete performance.now;
    }
    if (mode !== "policy-exception") {
      assert.ok(privateEngine);
      assert.equal(Object.hasOwn(privateIndex, "get"), false);
      assert.equal(privateIndex.get, Map.prototype.get);
    } else assert.equal(policyCalls, 1);
    if (mode === "native-poll-timeout") {
      assert.equal(ai.lastSearch.timedOut, true);
      assert.equal(ai.lastSearch.canonicalScoringInterrupted, true);
      assert.equal(ai.lastSearch.completedRootComparisons, 0);
      assert.deepEqual(actual, [options.fallbackMove]);
    } else assert.equal(ai.lastSearch.timedOut, false, "Real exception must not be converted to deadline fallback");
    unchanged(engine, before);
    assert.deepEqual(createAI(options).getTopMoves(engine, engine.currentPlayer, 1000), expected);
    unchanged(engine, before);
    rows.push({ players, mode, allCallerReferencesAndNestedValuesPreserved: true,
      cleanFollowingEvaluationMatches: true, privateIndexRestored: mode !== "policy-exception",
      nativeTraversalMethodsUnchanged: mode !== "policy-exception" ? nativeIdentityPreserved : null });
  }
}
for (const [file, digest] of Object.entries(sourceHashes)) assert.equal(hash(await readFile(new URL(file, import.meta.url))), digest);
const report = { status: "PASS_INDEPENDENT_ANYTIME_CALLER_CACHE_AND_EXCEPTION_ISOLATION", mode: live ? "live-opt-in" : "isolated-experiment", sourceHashes, rows,
  command: [process.execPath, ...process.argv.slice(1)],
  boundaries: ["Deterministic fault injection, not a wall-clock or strength benchmark.",
    live ? "Audits the opt-in live rollout mode; performs no runtime edit." : "Experiment module only; performs no runtime edit."] };
assert.ok(reportFile, "Pass a new report path");
await writeFile(reportFile, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ status: report.status, mode: report.mode, cases: rows.length }));
