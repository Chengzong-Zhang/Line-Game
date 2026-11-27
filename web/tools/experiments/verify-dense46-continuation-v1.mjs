// One fixed-work, size15 trace comparison per invocation; not a speed result.
// Use a new output name after a stopped attempt; never overwrite prior evidence.
import assert from "node:assert/strict";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export const sha = bytes => createHash("sha256").update(bytes).digest("hex");
export const repo = new URL("../../../", import.meta.url);
export const manifestURL = new URL("./dense46-continuation-v2.manifest.json", import.meta.url);
export const readManifest = () => JSON.parse(readFileSync(manifestURL, "utf8"));
export const hashes = manifest => Object.fromEntries(Object.keys(manifest.sourceHashes).map(name =>
  [name, sha(readFileSync(new URL(name, repo)))]));
// Preserve nonfinite sentinels such as PASS baseScore=-Infinity across the
// compact JSON proof boundary. Compare actual raw moves/traces in memory too.
export const persistentValue = value => JSON.parse(JSON.stringify(value, (_, entry) =>
  typeof entry === "number" && !Number.isFinite(entry) ? { numberSentinel: String(entry) } : entry));
export const workStats = stats => persistentValue(Object.fromEntries(Object.entries(stats).filter(([key]) =>
  !["elapsedMs", "fallbackMs", "rootPreparationMs"].includes(key))));
export const compact = observation => ({ moves: persistentValue(observation.moves), work: observation.work,
  traceHash: sha(JSON.stringify(observation.trace)), traceEvents: observation.trace.length,
  completedResponses: observation.trace.filter(row => row.kind === "response-complete").length,
  actions: observation.trace.filter(row => row.kind === "action").length,
  areas: observation.trace.filter(row => row.kind === "areas").length });

export async function setupCase(manifest, caseId) {
  const row = manifest.cases.find(item => item.id === caseId); assert.ok(row, "Unknown fixed case");
  const [{ GameEngine }, { saveState, restoreState }, { deserializeEngineEdges }, originalRuntime, candidateRuntime] = await Promise.all([
    import("../../web前端/GameEngine.js"), import("../../web前端/AIEngine.js"), import("../../web前端/AIStateProtocol.js"),
    import("../../web前端/MultiplayerRuntime.js"), import("./MultiplayerDense46Runtime.generated.mjs"),
  ]);
  globalThis.fetch = async input => {
    const url = input instanceof URL ? input : new URL(input); assert.equal(url.protocol, "file:");
    const key = fileURLToPath(url).replaceAll("\\", "/");
    const known = Object.keys(manifest.sourceHashes).find(name => fileURLToPath(new URL(name, repo)).replaceAll("\\", "/") === key);
    assert.ok(known && known.includes("/assets/"), `Unpinned asset ${key}`);
    const bytes = readFileSync(url); assert.equal(sha(bytes), manifest.sourceHashes[known]);
    return new Response(bytes);
  };
  const fixtures = JSON.parse(readFileSync(new URL(manifest.fixture, repo), "utf8"));
  const fixture = fixtures.find(item => item.state.playerCount === row.players && item.state.turnCount === row.turn);
  assert.ok(fixture, "Pinned fixture missing");
  const state = fixture.state, engine = new GameEngine({ ...state, deferTerritoryUpdates: true });
  restoreState(engine, { ...state, grid: new Map(state.gridEntries), edges: deserializeEngineEdges(state, engine.activePlayers),
    historyHashes: new Set(state.historyHashes), resignedPlayers: new Set(state.resignedPlayers), cachedTerritories: engine.cachedTerritories });
  engine._isReplayingBatch = true;
  assert.equal(engine.gridSize, 15); assert.equal(engine.gameOver, false);
  const medium = await originalRuntime.createMediumRuntime(engine);
  const before = saveState(engine);
  return { engine, medium, before, saveState, originalRuntime, candidateRuntime, row };
}

export async function boundedRun({ report, output, workerURL, data, stopMs, successStatus, expectedUnits }) {
  const partial = `${output}.partial.json`;
  assert.ok(!existsSync(output) && !existsSync(partial), "Choose a fresh receipt path; preserve prior evidence");
  let serial = 0;
  const save = path => {
    const temporary = `${path}.${process.pid}.${serial++}.tmp`;
    writeFileSync(temporary, JSON.stringify(report, null, 2) + "\n", { flag: "wx" }); renameSync(temporary, path);
  };
  const started = performance.now(); report.startedAt = new Date().toISOString();
  report.progress = []; save(partial);
  const worker = new Worker(workerURL, { workerData: data });
  let expired = false, timer;
  try {
    const result = await new Promise(resolveExit => {
      timer = setTimeout(() => { expired = true; void worker.terminate(); }, stopMs);
      worker.on("message", message => {
        report.progress.push(message); report.checkpointElapsedMs = performance.now() - started;
        save(partial); console.log(JSON.stringify({ type: message.type, caseId: report.caseId, variant: message.variant, repeat: message.repeat }));
      });
      worker.on("error", error => { report.failure = { name: error.name, message: error.message, stack: error.stack }; });
      worker.on("exit", code => resolveExit(code));
    });
    report.workerExitCode = result;
  } finally {
    clearTimeout(timer); await worker.terminate(); report.workerTerminated = true;
  }
  report.expired = expired; report.finishedAt = new Date().toISOString(); report.elapsedMs = performance.now() - started;
  let unchanged = false;
  try {
    report.endSourceHashes = hashes(data.manifest);
    unchanged = JSON.stringify(report.endSourceHashes) === JSON.stringify(report.sourceHashes);
  } catch (error) { report.sourceHashFailure = { name: error.name, message: error.message }; }
  report.sourceHashesUnchanged = unchanged;
  report.status = !unchanged ? "FAIL_DENSE46_SOURCE_CHANGED" : expired ? "INCOMPLETE_DENSE46_OUTER_STOP"
    : report.failure || report.workerExitCode !== 0 ? "FAIL_DENSE46_COMPARISON"
    : report.progress.filter(item => item.type === "complete").length !== expectedUnits ? "INCOMPLETE_DENSE46_UNITS"
    : successStatus;
  save(partial); save(output);
  console.log(JSON.stringify({ status: report.status, elapsedMs: report.elapsedMs, output }));
  if (report.status !== successStatus) process.exitCode = 1;
}

async function runCorrectness() {
  const { manifest, caseId, mode } = workerData;
  const context = await setupCase(manifest, caseId), { engine, medium, before, saveState, originalRuntime, candidateRuntime } = context;
  const original = await import("./MultiplayerDense46OracleTrace.generated.mjs");
  const candidate = await import("./MultiplayerDense46CandidateTrace.generated.mjs");
  const rankedOriginal = new originalRuntime.FastMultiplayerPolicy(medium.policySpec).getFullRanking(engine);
  const rankedCandidate = new candidateRuntime.FastMultiplayerPolicy(medium.policySpec).getFullRanking(engine);
  assert.deepEqual(rankedCandidate, rankedOriginal, "Full root rank/score/prior changed");
  assert.ok(rankedOriginal.length >= 5, "Expected an actual topN5 position");
  assert.deepEqual(saveState(engine), before);
  parentPort.postMessage({ type: "roots", count: rankedOriginal.length, rankingHash: sha(JSON.stringify(rankedOriginal)), exact: true });
  const observations = {};
  for (const variant of ["original", "candidate"]) {
    const module = variant === "original" ? original : candidate;
    const Fast = variant === "original" ? originalRuntime.FastMultiplayerPolicy : candidateRuntime.FastMultiplayerPolicy;
    const trace = []; module.observeDenseComparison(event => trace.push(structuredClone(event)));
    const ai = new module.MultiplayerRolloutAI({ basePolicy: medium.policySpec, responsePolicies: [medium.policySpec],
      fallbackPolicy: new Fast(medium.policySpec), timeMs: Infinity, rolloutPlies: manifest.settings.rolloutPlies,
      nodeBudget: manifest.settings.nodeBudget, publishCompletedComparisons: mode === "anytime", traceComparisons: true });
    let moves;
    try { moves = ai.getTopMoves(engine, engine.currentPlayer, manifest.settings.topN); }
    finally { module.observeDenseComparison(null); }
    assert.deepEqual(saveState(engine), before, "Search mutated source");
    for (const move of moves) if (move.point !== null)
      assert.ok(engine._evaluateMove(move.point, engine.currentPlayer).legal, "Published move not natively legal");
    assert.deepEqual(saveState(engine), before, "Native result validation mutated source");
    const complete = trace.filter(row => row.kind === "response-complete");
    assert.ok(complete.length > 0, "No complete continuation and canonical score: do not claim full continuation equivalence");
    let response = null, responseActions = 0;
    for (const event of trace) {
      if (event.kind === "response-start") { response = event; responseActions = 0; }
      if (event.kind === "action") { assert.equal(event.success, true); responseActions++; }
      if (event.kind === "response-complete") {
        assert.ok(response); assert.ok(event.result.terminal || responseActions === response.plies + 1);
        assert.ok(Number.isFinite(event.result.value) && Number.isFinite(event.result.margin));
      }
    }
    observations[variant] = { moves, trace, work: workStats(ai.lastSearch) };
    parentPort.postMessage({ type: "variant", variant, ...compact(observations[variant]), timingScope: "Trace correctness only; no speed claim" });
  }
  assert.deepEqual(observations.candidate, observations.original, "Exact action/hash/area/value/work/topN5 mismatch");
  parentPort.postMessage({ type: "complete", caseId, mode, ...compact(observations.original), exact: true,
    contract: { fullRootRanking: true, continuationActionsAndState: true, canonicalAreasAndScores: true,
      nonTimingWorkStats: true, topN5: true, sourceUnchanged: true } });
}

const invokedDirectly = isMainThread && process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const [caseId, mode, output] = process.argv.slice(2);
  assert.ok(caseId && ["hard", "anytime"].includes(mode) && output,
    "Usage: node verify-dense46-continuation-v1.mjs <p3|p4|p5|p6> <hard|anytime> <new-output.json>");
  const manifest = readManifest(), sourceHashes = hashes(manifest);
  assert.deepEqual(sourceHashes, manifest.sourceHashes, "Prepared sources changed");
  const report = { schema: "lifeline-dense46-continuation-correctness-v1", status: "RUNNING", caseId, mode,
    command: [process.execPath, ...process.argv.slice(1)], node: process.version, sourceHashes,
    manifestSha256: sha(readFileSync(manifestURL)), settings: manifest.settings,
    scope: "Fixed-work trace correctness at size15. No latency/browser/strength claim. Completed leaves required." };
  await boundedRun({ report, output, workerURL: new URL(import.meta.url), data: { manifest, caseId, mode, job: "correctness" },
    stopMs: manifest.settings.correctnessWorkerStopMs, expectedUnits: 1, successStatus: "PASS_DENSE46_COMPLETE_CONTINUATION_EXACT" });
} else if (!isMainThread && workerData?.job === "correctness") await runCorrectness();
