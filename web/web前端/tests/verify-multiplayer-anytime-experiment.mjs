import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { GameEngine } from "../GameEngine.js";
import { saveState } from "../AIEngine.js";
import { MultiplayerRolloutAI } from "../MultiplayerRollout.js";
import { MultiplayerAnytimeRolloutAI } from "../../tools/experiments/MultiplayerAnytimeRollout.mjs";

const sha = b => createHash("sha256").update(b).digest("hex");
const names = ["../GameEngine.js", "../AIEngine.js", "../MultiplayerSearch.js", "../MultiplayerRollout.js",
  "../../tools/experiments/MultiplayerAnytimeRollout.mjs", "./verify-multiplayer-anytime-experiment.mjs"];
const hashes = Object.fromEntries(await Promise.all(names.map(async p => [p, sha(await readFile(new URL(p, import.meta.url)))])));
const base = { weights: [1,4,.1,0,1,0,3,2,1,3,5,-1,1,.3,.2,0], temperature: 1 };
const responses = [base, { weights: [3,1,.2,1,0,0,8,4,1,1,2,0,.4,1,0,0], temperature: 1 }];
const key = point => point === null ? "PASS" : point.join(",");
function fresh(players, prefix = 0) {
  const engine = new GameEngine({ playerCount: players, gridSize: 5, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  for (let i = 0; i < prefix && !engine.gameOver; i++) {
    const moves = engine.getLegalMoves(), point = moves[(i * 7 + players) % Math.max(1, moves.length)]?.point ?? null;
    assert.ok((point === null ? engine.skipTurn() : engine.playMove(point)).success);
  }
  return engine;
}
const parity = [];
for (const players of [3,4,5,6]) for (const prefix of [0,4,8]) {
  const engine = fresh(players, prefix); if (engine.gameOver) continue;
  const before = saveState(engine);
  for (const threshold of [0, .02, .08844073751207743]) {
    const roots = engine.getLegalMoves();
    const options = { basePolicy: base, responsePolicies: responses, timeMs: Infinity, rolloutPlies: [0,2],
      fallbackMove: { type: "pass", point: null, score: 321 }, minimumImprovement: threshold,
      rootPriors: new Map(roots.map((m,i) => [key(m.point), i / roots.length])), traceComparisons: true };
    const original = new MultiplayerRolloutAI(options), candidate = new MultiplayerAnytimeRolloutAI(options);
    const expected = original.getTopMoves(engine, engine.currentPlayer, 1000), actual = candidate.getTopMoves(engine, engine.currentPlayer, 1000);
    assert.deepEqual(actual, expected, "Complete root scores, ranks and selected action must match");
    assert.deepEqual(candidate.lastSearch.completedPhases, original.lastSearch.completedPhases, "Phase anchors must match");
    assert.equal(candidate.lastSearch.anytimePhases.length, 4);
    for (const phase of candidate.lastSearch.anytimePhases) {
      assert.equal(phase.evaluatedRoots, phase.roots);
      assert.equal(phase.completed, true);
      let score = phase.entryIncumbentScore;
      for (const comparison of phase.comparisons) {
        assert.equal(comparison.entryScore, phase.entryIncumbentScore);
        assert.ok(comparison.selectedScore >= score, "Published score must be monotone inside a phase");
        if (key(comparison.selectedPoint) !== key(phase.entryIncumbentPoint))
          assert.ok(comparison.selectedScore - phase.entryIncumbentScore >= threshold);
        score = comparison.selectedScore;
      }
    }
    assert.deepEqual(saveState(engine), before);
    parity.push({ players, prefix, threshold, roots: actual.length, phases: candidate.lastSearch.completedPhases.length });
  }
}

// Expire during actual canonical scoring: a complete improved candidate remains
// eligible, but a leaf that starts before expiry and ends after it is discarded.
const engine = fresh(3), before = saveState(engine), fallback = { type: "pass", point: null, score: 123 };
const options = { basePolicy: base, rolloutPlies: 0, timeMs: Infinity, minimumImprovement: .02,
  fallbackMove: fallback, rootPriors: new Map([["2,0", 100]]), traceComparisons: true };
const full = new MultiplayerAnytimeRolloutAI(options), fullRows = full.getTopMoves(engine, engine.currentPlayer, 100);
assert.deepEqual(fullRows[0].point, [2,0]);
const fullPhase = full.lastSearch.anytimePhases[0];
assert.deepEqual(fullPhase.comparisons[0].point, [2,0]);
assert.ok(fullPhase.comparisons[0].score - fullPhase.entryIncumbentScore > .02);
const descriptor = Object.getOwnPropertyDescriptor(performance, "now"), native = GameEngine.prototype._updateTerritories;
const deadlines = [];
for (const expireAt of [1,3]) {
  let expired = false, calls = 0, privateIndex;
  Object.defineProperty(performance, "now", { configurable: true, value: () => expired ? 10000 : 0 });
  GameEngine.prototype._updateTerritories = function () {
    const tracked = Object.hasOwn(this._keyToIdx, "get");
    if (tracked) { calls++; privateIndex = this._keyToIdx; }
    const result = native.call(this);
    if (tracked && calls === expireAt) expired = true;
    return result;
  };
  let ai, rows;
  try { ai = new MultiplayerAnytimeRolloutAI({ ...options, timeMs: 1000 }); rows = ai.getTopMoves(engine, engine.currentPlayer, 100); }
  finally {
    GameEngine.prototype._updateTerritories = native;
    if (descriptor) Object.defineProperty(performance, "now", descriptor); else delete performance.now;
  }
  assert.ok(ai.lastSearch.timedOut);
  assert.equal(ai.lastSearch.completedPhases.length, 0);
  assert.ok(ai.lastSearch.canonicalScoringInterrupted);
  assert.equal(Object.hasOwn(privateIndex, "get"), false);
  assert.equal(privateIndex.get, Map.prototype.get);
  assert.deepEqual(saveState(engine), before);
  if (expireAt === 1) {
    assert.deepEqual(rows, [fallback]); assert.equal(ai.lastSearch.completedRootComparisons, 0);
  } else {
    assert.deepEqual(rows[0].point, [2,0]); assert.equal(ai.lastSearch.completedRootComparisons, 1);
    assert.equal(rows.length, 2); assert.equal(ai.lastSearch.partialPhasePublished, true);
    assert.deepEqual(rows.find(r => r.point !== null), fullRows.find(r => key(r.point) === "2,0"));
  }
  deadlines.push({ expireAt, completedComparisons: ai.lastSearch.completedRootComparisons,
    partialImprovementPreserved: ai.lastSearch.partialPhasePublished, selected: rows[0].point,
    interruptedLeafDiscarded: true, privateIndexRestored: true });
}

// Exceptions still propagate and leave caller/index intact, including after an
// earlier candidate was published. No exception is silently reclassified timeout.
let privateIndex, scored = 0;
const marker = new Error("Anytime test injected scorer exception");
GameEngine.prototype._updateTerritories = function () {
  if (Object.hasOwn(this._keyToIdx, "get") && ++scored === 3) { privateIndex = this._keyToIdx; throw marker; }
  return native.call(this);
};
try { assert.throws(() => new MultiplayerAnytimeRolloutAI(options).getTopMoves(engine), e => e === marker); }
finally { GameEngine.prototype._updateTerritories = native; }
assert.equal(Object.hasOwn(privateIndex, "get"), false);
assert.deepEqual(saveState(engine), before);
assert.deepEqual(new MultiplayerAnytimeRolloutAI(options).getTopMoves(engine, engine.currentPlayer, 100), fullRows);
const transitions = [];
for (const target of [
  { name: "response-entry", horizon: 2, responses: 2, evaluated: 0 },
  { name: "response-first-candidate", horizon: 2, responses: 2, evaluated: 1 },
  { name: "horizon-entry", horizon: 3, responses: 1, evaluated: 0 },
  { name: "horizon-first-candidate", horizon: 3, responses: 1, evaluated: 1 }
]) {
  const common = { ...options, responsePolicies: responses, rolloutPlies: [2,3] };
  const priorOptions = target.horizon === 2
    ? { ...common, rolloutPlies: [2], responsePolicies: responses.slice(0,1) }
    : { ...common, rolloutPlies: [2] };
  const prior = new MultiplayerRolloutAI(priorOptions).getTopMoves(engine, engine.currentPlayer, 100);
  let expired = false, interrupted = false;
  const ai = new MultiplayerAnytimeRolloutAI({ ...common, timeMs: 1000 });
  // Leaf caching can avoid native scoring entirely in later response prefixes.
  // Target the first deadline check at this phase boundary instead; the native
  // incomplete-leaf test above separately verifies atomic canonical scoring.
  Object.defineProperty(performance, "now", { configurable: true, value: () => {
    const phase = ai.lastSearch?.anytimePhases.at(-1);
    const match = phase?.rolloutPlies === target.horizon && phase.responsePolicies === target.responses
      && phase.evaluatedRoots === target.evaluated;
    if (match) { expired = true; interrupted = true; }
    return expired ? 10000 : 0;
  } });
  let actual;
  try { actual = ai.getTopMoves(engine, engine.currentPlayer, 100); }
  finally {
    GameEngine.prototype._updateTerritories = native;
    if (descriptor) Object.defineProperty(performance, "now", descriptor); else delete performance.now;
  }
  assert.ok(interrupted, `${target.name}: targeted phase boundary was reached`);
  assert.ok(ai.lastSearch.timedOut);
  assert.deepEqual(saveState(engine), before);
  const phase = ai.lastSearch.anytimePhases.at(-1);
  assert.equal(phase.evaluatedRoots, target.evaluated);
  if (target.evaluated === 0) assert.deepEqual(actual, prior, "Incomplete new phase entry keeps previous whole publication");
  else {
    assert.equal(actual.length, 1);
    assert.deepEqual(actual[0].point, prior[0].point);
    assert.equal(actual[0].visits, target.responses);
    assert.equal(actual[0].score, phase.entryIncumbentScore);
    const reference = new MultiplayerRolloutAI({ ...common, rolloutPlies: target.horizon,
      responsePolicies: responses.slice(0,target.responses) }).getTopMoves(engine, engine.currentPlayer, 100);
    const expected = reference.find(row => key(row.point) === key(actual[0].point));
    assert.deepEqual(actual[0], expected, "New publication contains only complete current-phase scores");
  }
  transitions.push({ ...target, returnedRoots: actual.length, oldPublicationPreserved: target.evaluated === 0,
    interruption: "first deadline check at phase/evaluated-root boundary",
    currentObjectiveOnly: true, callerRestored: true });
}
for (const [p, digest] of Object.entries(hashes)) assert.equal(sha(await readFile(new URL(p, import.meta.url))), digest);
const result = { status: "PASS_EXPERIMENTAL_ANYTIME_FULL_SWEEP_AND_ATOMIC_ROOTS", sourceHashes: hashes,
  parity, deadlines, transitions, exceptionsPropagateAndCleanup: true, callerUnchanged: true,
  command: [process.execPath, ...process.argv.slice(1)],
  boundaries: ["Experiment only; live Runtime/Rollout unchanged.", "Fixed proxy objective improves, not a guarantee of real playing strength.",
    "Interrupted comparisons test atomic publication; no universal wall-clock bound."] };
if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ status: result.status, parityCases: parity.length, phases: parity.reduce((n,p) => n+p.phases,0), deadlines, transitions }));
