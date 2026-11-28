import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { GameEngine } from "../GameEngine.js";
import { saveState, restoreState } from "../AIEngine.js";
import { deserializeEngineEdges } from "../AIStateProtocol.js";
import { FastMultiplayerPolicy, createMediumRuntime } from "../MultiplayerRuntime.js";
import { MultiplayerRolloutAI } from "../MultiplayerRollout.js";

const [fixturesFile, outputFile] = process.argv.slice(2);
assert.ok(fixturesFile && outputFile);
const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const hash = b => createHash("sha256").update(b).digest("hex");
const sources = {};
for (const name of ["MultiplayerRuntime.js", "MultiplayerRollout.js", "MultiplayerModel.js", "MultiplayerSearch.js", "GameEngine.js", "AIEngine.js"])
  sources[name] = hash(await readFile(resolve(web, name)));
const assets = {};
for (const name of ["three-player-policy-v1.json", "hex-player-policy-v1.json"])
  assets[name] = JSON.parse(await readFile(resolve(web, "assets/research-ai", name)));
const specFor = engine => assets[engine.playerCount === 3 ? "three-player-policy-v1.json" : "hex-player-policy-v1.json"];
function run(engine, reuse, options = {}) {
  const spec = specFor(engine), fallback = new FastMultiplayerPolicy(spec);
  const ai = new MultiplayerRolloutAI({ basePolicy: spec, responsePolicies: [spec], fallbackPolicy: fallback,
    reuseRootRanking: reuse, rolloutPlies: [0, 2], timeMs: Infinity, ...options });
  const moves = ai.getTopMoves(engine, engine.currentPlayer, options.topN ?? 1000);
  return { moves, stats: ai.lastSearch };
}
const parity = [];
for (const players of [3,4,5,6]) for (const prefix of [0,4,8]) {
  const engine = new GameEngine({ playerCount: players, gridSize: players === 3 ? 6 : 5,
    rulesVersion: "territory-v2", deferTerritoryUpdates: true });
  const policy = new FastMultiplayerPolicy(specFor(engine));
  for (let ply = 0; ply < prefix && !engine.gameOver; ply++) {
    const point = policy.getTopMoves(engine, engine.currentPlayer, 1)[0]?.point;
    assert.ok((point ? engine.playMove(point) : engine.skipTurn()).success);
  }
  if (engine.gameOver) continue;
  const before = saveState(engine), baseline = run(engine, false), optimized = run(engine, true);
  assert.deepEqual(optimized.moves, baseline.moves, "Every complete phase score/rank is bit-identical");
  assert.deepEqual(optimized.stats.completedPhases, baseline.stats.completedPhases);
  assert.equal(optimized.stats.reusedLinearRootRanking, true);
  assert.equal(baseline.stats.reusedLinearRootRanking, false);
  assert.equal(optimized.stats.legalRoots, engine.getLegalMoves().length + 1);
  assert.equal(optimized.moves.length, optimized.stats.legalRoots);
  assert.deepEqual(saveState(engine), before);
  parity.push({ players, prefix, roots: optimized.stats.legalRoots, phases: optimized.stats.completedPhases.length,
    omittedPolicyCandidates: baseline.stats.policyCandidates - optimized.stats.policyCandidates });
  for (const topN of [1,5]) {
    const oldTimeout = run(engine, false, { timeMs: Number.MIN_VALUE, topN });
    const newTimeout = run(engine, true, { timeMs: Number.MIN_VALUE, topN });
    assert.deepEqual(newTimeout.moves, oldTimeout.moves, "Timeout fallback keeps topN and priors");
    assert.ok(newTimeout.moves.length <= topN);
  }
}

const fetchOriginal = globalThis.fetch;
globalThis.fetch = async input => new Response(await readFile(fileURLToPath(input instanceof URL ? input : new URL(input))));
const v4 = [];
try {
  for (const gridSize of [5,7,9]) {
    const engine = new GameEngine({ playerCount: 3, gridSize, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
    const medium = await createMediumRuntime(engine);
    const old = new MultiplayerRolloutAI({ basePolicy: medium.policySpec, responsePolicies: [medium.policySpec],
      fallbackPolicy: medium.ai, reuseRootRanking: false, timeMs: Infinity, rolloutPlies: 0 });
    const next = new MultiplayerRolloutAI({ basePolicy: medium.policySpec, responsePolicies: [medium.policySpec],
      fallbackPolicy: medium.ai, timeMs: Infinity, rolloutPlies: 0 });
    assert.deepEqual(next.getTopMoves(engine, engine.currentPlayer, 1000), old.getTopMoves(engine, engine.currentPlayer, 1000));
    assert.equal(next.lastSearch.reusedLinearRootRanking, false);
    assert.equal(next.lastSearch.legalRoots, engine.getLegalMoves().length + 1);
    v4.push({ gridSize, model: medium.modelInfo.id, roots: next.lastSearch.legalRoots, reused: false });
  }
} finally { globalThis.fetch = fetchOriginal; }
const mismatch = new GameEngine({ playerCount: 4, gridSize: 5, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
const spec = specFor(mismatch), fallback = new FastMultiplayerPolicy(spec);
const mismatched = new MultiplayerRolloutAI({ basePolicy: structuredClone(spec), fallbackPolicy: fallback, timeMs: Infinity, rolloutPlies: 0 });
mismatched.getTopMoves(mismatch, mismatch.currentPlayer, 1);
assert.equal(mismatched.lastSearch.reusedLinearRootRanking, false);
console.log(JSON.stringify({ phase: "correctness", bitIdenticalPositions: parity.length, v4ShortlistsNotReused: v4.length }));

const fixtureBytes = await readFile(fixturesFile), fixtures = JSON.parse(fixtureBytes);
const cases = [];
for (const { state: s } of fixtures.filter(({state:s}) => s.turnCount === 32 || (s.playerCount > 3 && s.turnCount === 96))) {
  const engine = new GameEngine({ ...s, deferTerritoryUpdates: true });
  restoreState(engine, { grid: new Map(s.gridEntries), edges: deserializeEngineEdges(s, engine.activePlayers),
    historyHashes: new Set(s.historyHashes), resignedPlayers: new Set(s.resignedPlayers), currentPlayer: s.currentPlayer,
    gameOver: s.gameOver, turnCount: s.turnCount, consecutiveSkips: s.consecutiveSkips, positionRevision: s.positionRevision,
    cachedTerritories: engine.cachedTerritories });
  const candidateKeys = new FastMultiplayerPolicy(specFor(engine)).getFullRanking(engine).map(m => m.point.join(",")).sort();
  assert.deepEqual(candidateKeys, engine.getLegalMoves().map(m => m.point.join(",")).sort(), "Large complete ranking covers every legal placement");
  const before = [], after = [], beforeTotal = [], afterTotal = [];
  const timed = (reuse, preparation, total) => {
    const result = run(engine, reuse, { rolloutPlies: 0, timeMs: 1000, topN: 5 });
    assert.ok(result.stats.rootPreparationMs !== null, "Root preparation must complete to measure it");
    preparation.push(result.stats.rootPreparationMs); total.push(result.stats.elapsedMs);
  };
  // One pair warms both paths; measured pairs alternate order.
  timed(false, [], []); timed(true, [], []);
  for (let repeat = 0; repeat < 5; repeat++) {
    if (repeat % 2) { timed(true, after, afterTotal); timed(false, before, beforeTotal); }
    else { timed(false, before, beforeTotal); timed(true, after, afterTotal); }
  }
  const median = xs => [...xs].sort((a,b) => a-b)[Math.floor(xs.length/2)];
  cases.push({ players: s.playerCount, size: s.gridSize, turn: s.turnCount, legalPlacements: candidateKeys.length,
    beforePreparationMs: before, afterPreparationMs: after, beforeTotalMs: beforeTotal, afterTotalMs: afterTotal,
    beforeMedianMs: median(before), afterMedianMs: median(after), speedup: median(before)/median(after) });
}
for (const [name, digest] of Object.entries(sources)) assert.equal(hash(await readFile(resolve(web,name))), digest);
const beforeSum = cases.reduce((n,c) => n+c.beforeMedianMs, 0), afterSum = cases.reduce((n,c) => n+c.afterMedianMs, 0);
const report = { status: "PASS_MULTIPLAYER_COMPLETE_ROOT_RANKING_REUSE", createdAt: new Date().toISOString(),
  sourceHashes: sources, fixtureSha256: hash(fixtureBytes), bitIdenticalPhaseScoresRanksAndIncumbents: true,
  parity, v4ShortlistsNotReused: v4, mismatchedSpecNotReused: true, timedFallbackTopNUnchanged: true,
  callerStatePreserved: true, allLargeLegalPlacementsPresent: true,
  timing: { repeats: 5, metric: "rootPreparationMs including fallback, validation, root enumeration and ordering; excludes rollout phases",
    order: "same input, both paths warm, alternating pairs", beforeSumOfCaseMediansMs: beforeSum,
    afterSumOfCaseMediansMs: afterSum, improvementPercent: 100*(1-afterSum/beforeSum), cases },
  verifierSha256: hash(await readFile(fileURLToPath(import.meta.url))), command: [process.execPath, ...process.argv.slice(1)],
  limitations: ["Complete phases are equivalent without a time limit; a time budget may now complete more work.",
    "This measures reused root work, not playing strength or a universal response deadline.",
    "Frozen teacher and evaluation runtimes are unchanged."] };
await writeFile(outputFile, JSON.stringify(report, null, 2)+"\n", { flag: "wx" });
console.log(JSON.stringify({ status: report.status, parityPositions: parity.length, beforeSum, afterSum,
  improvementPercent: report.timing.improvementPercent, minCaseSpeedup: Math.min(...cases.map(c=>c.speedup)), outputFile }));
