// PREPARED ONLY: run in an explicitly coordinated CPU window. Four root-only
// cases; 14-second Worker stop leaves approximately one second for final hashes.
import assert from "node:assert/strict";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const sha = value => createHash("sha256").update(value).digest("hex");
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const moduleFiles = ["GameEngine.js", "AIEngine.js", "AIStateProtocol.js", "MultiplayerSearch.js",
  "MultiplayerRollout.js", "MultiplayerRuntime.js", "MultiplayerModel.js", "ResearchAI.js",
  "ThreePlayerRuntime.js", "ThreePlayerModels.js", "ThreePlayerAI.js", "ThreePlayerSearchAI.js",
  "ThreePlayerSearchOptions.js", "HexPlayerAI.js", "assets/research-ai/three-player-policy-v1.json",
  "assets/research-ai/hex-player-policy-v1.json"].map(name => `../../web前端/${name}`)
  .concat(["./MultiplayerRootContextRollout.generated.mjs", "./benchmark-root-context-v2.mjs"]);
const hashes = fixtureFile => Object.fromEntries([
  ...moduleFiles.map(name => [name, sha(readFileSync(new URL(name, import.meta.url)))]),
  ["fixture", sha(readFileSync(fixtureFile))],
]);
const expected = {
  "../../web前端/GameEngine.js": "469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238",
  "../../web前端/AIEngine.js": "6738fe3a98a616dfd6c060636f5d2684fd49ebc561c95a96247db28c7170ccc3",
  "../../web前端/MultiplayerSearch.js": "90f10d80fac4a8210d063eeecd0b48335bd9e80cf29df5f0c8ce1e91717195c5",
  "../../web前端/MultiplayerRollout.js": "7803eb76e9cb7ed35468af2ba0d9f18859ab07582091902045e5476a5372abbd",
  "../../web前端/MultiplayerRuntime.js": "f75b52b07bfded228413de9ff8f02259e6c0b393f7b29ee9f58f9cb9478c1914",
  "./MultiplayerRootContextRollout.generated.mjs": "cf103b30628d15022b7189be8c25e00b7005ddfaa78f75521835f1d683856cc4",
};

if (isMainThread) {
  const started = performance.now();
  const [fixtureFile, outputFile] = process.argv.slice(2);
  assert.ok(fixtureFile && outputFile, "Usage: node benchmark-root-context-v2.mjs <fixtures> <new-output.json>");
  const partialFile = `${outputFile}.partial.json`;
  assert.ok(!existsSync(outputFile) && !existsSync(partialFile), "Preserve existing receipts; choose a new output path");
  const sourceHashes = hashes(fixtureFile);
  for (const [name, hash] of Object.entries(expected)) assert.equal(sourceHashes[name], hash, `Unexpected source: ${name}`);
  const report = {
    schema: { name: "lifeline-root-context-root-only-benchmark", version: 2 },
    status: "RUNNING_ROOT_CONTEXT_ROOT_ONLY", startedAt: new Date().toISOString(),
    command: [process.execPath, ...process.argv.slice(1)], node: process.version, platform: process.platform,
    sourceHashes, workerStopAtMs: 14000, requestedWindowMs: 15000,
    scope: "Four size15 root preparations at fixed nodeBudget=1; actual Medium linear policies; warm pair and three alternating measured pairs each",
    concurrency: "Must be run in a coordinator-confirmed exclusive window; this script cannot independently establish exclusivity",
    progress: [], complete: null, failure: null,
  };
  let saveSerial = 0;
  const atomicSave = (path, value) => {
    const temporary = `${path}.${process.pid}.${saveSerial++}.tmp`;
    writeFileSync(temporary, JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
    renameSync(temporary, path);
  };
  atomicSave(partialFile, report);
  let expired = false;
  const worker = new Worker(new URL(import.meta.url), { workerData: { fixtureFile } });
  const timer = setTimeout(() => { expired = true; void worker.terminate(); }, Math.max(0, 14000 - (performance.now() - started)));
  worker.on("message", message => {
    if (message.type === "complete") report.complete = message;
    else report.progress.push(message);
    report.checkpointElapsedMs = performance.now() - started;
    atomicSave(partialFile, report);
    if (message.type === "case") console.log(JSON.stringify(message));
  });
  worker.on("error", error => { report.failure = { name: error.name, message: error.message, stack: error.stack }; });
  worker.on("exit", code => {
    clearTimeout(timer);
    report.measurementWorkerExitCode = code;
    report.expired = expired;
    // The parent performs end hashes even if the measuring Worker was stopped.
    try {
      report.endSourceHashes = hashes(fixtureFile);
      assert.deepEqual(report.endSourceHashes, sourceHashes, "Source, policy or fixture changed during timing");
      report.sourceHashesUnchanged = true;
    } catch (error) {
      report.sourceHashesUnchanged = false;
      report.hashFailure = { name: error.name, message: error.message };
    }
    report.finishedAt = new Date().toISOString();
    report.windowElapsedMs = performance.now() - started;
    report.status = !report.sourceHashesUnchanged ? "FAIL_ROOT_CONTEXT_SOURCE_CHANGED"
      : expired ? "INCOMPLETE_ROOT_CONTEXT_14_SECOND_STOP"
      : report.failure || code !== 0 ? "FAIL_ROOT_CONTEXT_MEASUREMENT"
      : !report.complete || report.complete.cases !== 4 ? "INCOMPLETE_ROOT_CONTEXT_CASES"
      : report.windowElapsedMs > 15000 ? "FAIL_ROOT_CONTEXT_15_SECOND_WINDOW"
      : "PASS_ROOT_CONTEXT_ROOT_ONLY_FIXED_WORK";
    atomicSave(partialFile, report);
    atomicSave(outputFile, report);
    console.log(JSON.stringify({ status: report.status, windowElapsedMs: report.windowElapsedMs,
      completedCases: report.progress.filter(row => row.type === "case").length, outputFile, partialFile }));
    if (report.status !== "PASS_ROOT_CONTEXT_ROOT_ONLY_FIXED_WORK") process.exitCode = 1;
  });
} else {
  const [{ GameEngine }, { saveState, restoreState }, { deserializeEngineEdges },
    { FastMultiplayerPolicy, createMediumRuntime }, { MultiplayerRolloutAI }, { MultiplayerRolloutAI: RootContextRollout }] = await Promise.all([
    import("../../web前端/GameEngine.js"), import("../../web前端/AIEngine.js"), import("../../web前端/AIStateProtocol.js"),
    import("../../web前端/MultiplayerRuntime.js"), import("../../web前端/MultiplayerRollout.js"),
    import("./MultiplayerRootContextRollout.generated.mjs"),
  ]);
  const assetNames = new Set(moduleFiles.filter(name => name.includes("/assets/")).map(name => fileURLToPath(new URL(name, import.meta.url))));
  globalThis.fetch = async input => {
    const url = input instanceof URL ? input : new URL(input);
    assert.equal(url.protocol, "file:");
    const path = fileURLToPath(url);
    assert.ok(assetNames.has(path), `Unhashed asset requested: ${path}`);
    return new Response(readFileSync(path));
  };
  const fixtures = JSON.parse(readFileSync(workerData.fixtureFile, "utf8"));
  const restore = state => {
    const engine = new GameEngine({ ...state, deferTerritoryUpdates: true });
    restoreState(engine, { ...state, grid: new Map(state.gridEntries), edges: deserializeEngineEdges(state, engine.activePlayers),
      historyHashes: new Set(state.historyHashes), resignedPlayers: new Set(state.resignedPlayers), cachedTerritories: engine.cachedTerritories });
    engine._isReplayingBatch = true;
    return engine;
  };
  const fields = ["policyCandidates", "simulatedActions", "evaluatedLeaves", "terminalLeaves", "canonicalScoreCalls", "canonicalCacheHits",
    "completedPhases", "anytimePhases", "completedRootComparisons", "partialPhasePublished", "usedFallback", "timedOut",
    "legalRoots", "selectedEvaluation", "reusedLinearRootRanking"];
  for (const players of [3, 4, 5, 6]) {
    const turn = players === 6 ? 96 : 128;
    const fixture = fixtures.find(row => row.state.playerCount === players && row.state.turnCount === turn);
    assert.ok(fixture);
    const engine = restore(fixture.state);
    assert.equal(engine.gridSize, 15);
    if (players === 5) for (let skip = 1; skip < players; skip++) {
      assert.ok(engine.skipTurn().success); assert.equal(engine.gameOver, false);
    }
    if (players === 5) assert.equal(engine.consecutiveSkips, 4);
    const name = players === 5 ? "terminal-threat-5-15" : `complex-${players}-${turn}`;
    const medium = await createMediumRuntime(engine), before = saveState(engine), observations = [];
    const options = { basePolicy: medium.policySpec, responsePolicies: [medium.policySpec], timeMs: Infinity,
      rolloutPlies: [12, 24], nodeBudget: 1 };
    const run = variant => {
      const AI = variant === "original" ? MultiplayerRolloutAI : RootContextRollout;
      const ai = new AI({ ...options, fallbackPolicy: new FastMultiplayerPolicy(medium.policySpec) });
      const start = performance.now(), moves = ai.getTopMoves(engine, engine.currentPlayer, 1), elapsedMs = performance.now() - start;
      assert.deepEqual(saveState(engine), before);
      assert.ok(Number.isFinite(ai.lastSearch.rootPreparationMs));
      assert.equal(ai.lastSearch.simulatedActions, 1);
      return { moves, work: Object.fromEntries(fields.map(field => [field, ai.lastSearch[field]])),
        observation: { variant, elapsedMs, rootPreparationMs: ai.lastSearch.rootPreparationMs,
          fallbackMs: ai.lastSearch.fallbackMs, move: moves[0]?.point } };
    };
    for (let repeat = -1; repeat < 3; repeat++) {
      const pair = {};
      for (const variant of repeat >= 0 && repeat % 2 ? ["context", "original"] : ["original", "context"]) pair[variant] = run(variant);
      assert.deepEqual(pair.context.moves, pair.original.moves);
      assert.deepEqual(pair.context.work, pair.original.work);
      const samples = [pair.original.observation, pair.context.observation];
      parentPort.postMessage({ type: "pair", name, repeat, warmup: repeat < 0,
        exactOutputAndWork: true, samples, work: pair.original.work });
      if (repeat >= 0) observations.push(...samples);
    }
    const summarize = variant => {
      const rows = observations.filter(row => row.variant === variant);
      return { rootPreparationMedianMs: median(rows.map(row => row.rootPreparationMs)),
        totalDecisionMedianMs: median(rows.map(row => row.elapsedMs)), fallbackMedianMs: median(rows.map(row => row.fallbackMs)),
        rootPreparationMaxMs: Math.max(...rows.map(row => row.rootPreparationMs)) };
    };
    const original = summarize("original"), context = summarize("context");
    parentPort.postMessage({ type: "case", name, players, size: engine.gridSize, turn: engine.turnCount,
      consecutiveSkips: engine.consecutiveSkips, measuredPairs: 3, original, context,
      speedup: original.rootPreparationMedianMs / context.rootPreparationMedianMs, exactOutputAndWork: true });
  }
  parentPort.postMessage({ type: "complete", cases: 4,
    limits: ["No complete-Hard, browser, cold-worker, strength or universal one-second claim",
      "No candidate/depth/budget/scoring changes", "Atomic checkpoints contain completed, exact-validated pairs only"] });
}
