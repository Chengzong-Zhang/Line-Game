// PREPARED correctness suite. Running this file performs bounded searches.
// Do not run until the parent grants the CPU window and prerequisite review.
import assert from "node:assert/strict";
import { Worker, isMainThread, parentPort } from "node:worker_threads";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const web = new URL("../../web前端/", import.meta.url);
const key = point => point === null ? "PASS" : point.join(",");

async function correctness() {
  const [{ GameEngine }, { saveState }, { serializeEngineState }, search, { MultiplayerRolloutAI: Candidate },
    { MultiplayerRolloutAI: Oracle }, { evaluateNonterminalTeacher }, adapter] = await Promise.all([
    import(new URL("GameEngine.js", web)), import(new URL("AIEngine.js", web)), import(new URL("AIStateProtocol.js", web)),
    import(new URL("MultiplayerSearch.js", web)), import("./MultiplayerHardHeuristicRollout.generated.mjs"),
    import("./MultiplayerHardHeuristicOracle.generated.mjs"), import("./MultiplayerHardHeuristicValue.generated.mjs"),
    import("./MultiplayerHardHeuristicRuntime.generated.mjs"),
  ]);
  const base = { weights: [1,4,.1,0,1,0,3,2,1,3,5,-1,1,.3,.2,0], temperature: 1 };
  const options = { basePolicy: base, responsePolicies: [base], timeMs: Infinity,
    rolloutPlies: [0], minimumImprovement: 0, publishCompletedComparisons: true, traceComparisons: true };
  const fixture = players => {
    const engine = new GameEngine({ playerCount: players, gridSize: 5, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
    engine._isReplayingBatch = true; return engine;
  };
  const capture = engine => ({ entries: Object.entries(engine), values: Object.fromEntries(Object.entries(engine)
    .filter(([, value]) => typeof value !== "function").map(([name, value]) => [name, structuredClone(value)])),
    state: structuredClone(serializeEngineState(engine)), saved: saveState(engine) });
  const unchanged = (engine, before) => {
    assert.deepEqual(Object.keys(engine), before.entries.map(([name]) => name));
    for (const [name, value] of before.entries) assert.equal(engine[name], value, `Caller reference changed: ${name}`);
    assert.deepEqual(capture(engine).values, before.values); assert.deepEqual(serializeEngineState(engine), before.state);
    assert.deepEqual(saveState(engine), before.saved);
  };
  const record = (name, details = {}) => parentPort.postMessage({ kind: "CASE", row: { name, pass: true, ...details } });
  const update = GameEngine.prototype._updateTerritories;
  for (const players of [3,4,5,6]) {
    const engine = fixture(players), actor = engine.currentPlayer;
    const expectedRoots = [...engine.getLegalMoves().map(move => key(move.point)), "PASS"].sort();
    const before = capture(engine);
    let canonicalCalls = 0;
    GameEngine.prototype._updateTerritories = function() { canonicalCalls++; throw new Error("Nonterminal-only fixture invoked canonical territory"); };
    let ai, actual;
    try { ai = new Candidate(options); actual = ai.getTopMoves(engine, actor, 10000); }
    finally { GameEngine.prototype._updateTerritories = update; }
    assert.equal(canonicalCalls, 0); assert.equal(ai.lastSearch.canonicalScoreCalls, 0); assert.equal(ai.lastSearch.terminalLeaves, 0);
    assert.equal(ai.lastSearch.heuristicLeaves, expectedRoots.length);
    assert.deepEqual(actual.map(move => key(move.point)).sort(), expectedRoots);
    for (const move of actual) {
      const branch = search.isolatedSearchEngine(engine);
      assert((move.point === null ? branch.skipTurn() : branch.playMove(move.point)).success); assert.equal(branch.gameOver, false);
      const expected = evaluateNonterminalTeacher(search.multiplayerMetrics(branch), actor,
        branch.activePlayers.filter(p => !branch.resignedPlayers.has(p)), branch.validPositions.length);
      assert.equal(move.score, expected.heuristicValue); assert.equal(move.margin, expected.heuristicMargin);
    }
    const fullPhase = new Candidate({ ...options, publishCompletedComparisons: false });
    const phaseMoves = fullPhase.getTopMoves(engine, actor, 10000);
    assert.deepEqual(actual, phaseMoves, "Complete same-evaluator anytime and full-sweep results differ");
    const prefix = new Candidate({ ...options, nodeBudget: ai.lastSearch.policyCandidates + 3 });
    const partial = prefix.getTopMoves(engine, actor, 5);
    assert.equal(prefix.lastSearch.timedOut, true); assert.equal(prefix.lastSearch.heuristicLeaves, 2);
    assert.equal(prefix.lastSearch.completedRootComparisons, 1); assert.equal(prefix.lastSearch.partialRootDiscarded, true);
    assert.equal(prefix.lastSearch.selectedEvaluation, "complete-response-prefix");
    assert(partial.length > 0 && partial.length <= 5);
    for (const move of partial) {
      const complete = actual.find(row => key(row.point) === key(move.point)); assert(complete);
      assert.equal(move.score, complete.score); assert.equal(move.margin, complete.margin);
      assert(move.point === null || engine._evaluateMove(move.point).legal);
    }
    unchanged(engine, before);
    record(`p${players}-heuristic-leaf-full-legal-roots-and-complete-prefix-only`, { legalRoots: expectedRoots.length,
      canonicalCalls, completedComparisonsBeforeInterruption: 1, nativeCandidateValidation: true });
  }
  for (const players of [3,4,5,6]) {
    const engine = fixture(players);
    if (players === 4) assert(engine.resignPlayer(engine.activePlayers.at(-1)).success);
    const survivors = engine.activePlayers.filter(p => !engine.resignedPlayers.has(p));
    for (let i = 0; i < survivors.length - 1; i++) assert(engine.skipTurn().success);
    assert.equal(engine.gameOver, false);
    const actor = engine.currentPlayer, before = capture(engine);
    const shared = { ...options, fallbackMove: { type: "pass", point: null, score: 0 }, rolloutPlies: [0] };
    const candidate = new Candidate(shared), oracle = new Oracle(shared);
    const actual = candidate.getTopMoves(engine, actor, 10000), expected = oracle.getTopMoves(engine, actor, 10000);
    const pass = actual.find(row => row.point === null), oldPass = expected.find(row => row.point === null);
    assert(pass && oldPass); assert.equal(pass.score, oldPass.score); assert.equal(pass.margin, oldPass.margin);
    const terminal = search.isolatedSearchEngine(engine); assert(terminal.skipTurn().success); assert(terminal.gameOver);
    update.call(terminal); const areas = Object.fromEntries(terminal.activePlayers.map(p => [p, terminal.cachedTerritories[p].area]));
    const alive = terminal.activePlayers.filter(p => !terminal.resignedPlayers.has(p));
    const maximum = Math.max(...alive.map(p => areas[p])), winners = alive.filter(p => areas[p] === maximum);
    assert.equal(pass.score, winners.includes(actor) ? 1 / winners.length : 0);
    assert.equal(pass.margin, (areas[actor] - Math.max(0, ...alive.filter(p => p !== actor).map(p => areas[p]))) / terminal.validPositions.length);
    assert.equal(candidate.lastSearch.terminalLeaves, 1); assert.equal(candidate.lastSearch.canonicalScoreCalls, 1);
    assert.equal(candidate.lastSearch.heuristicLeaves + candidate.lastSearch.terminalLeaves, candidate.lastSearch.evaluatedLeaves);
    unchanged(engine, before);
    record(`p${players}-natural-terminal-native-area-and-oracle-parity`, { resigned: players === 4, winners, exactShare: pass.score });
  }
  {
    const engine = fixture(3); assert(engine.skipTurn().success); assert(engine.skipTurn().success);
    const before = capture(engine), descriptor = Object.getOwnPropertyDescriptor(performance, "now");
    let clock = 0, privateIndex, originalOwnGet;
    Object.defineProperty(performance, "now", { configurable: true, value: () => clock });
    GameEngine.prototype._updateTerritories = function() {
      privateIndex = this._keyToIdx; originalOwnGet = Object.getOwnPropertyDescriptor(privateIndex, "get"); clock = 2;
    };
    try {
      const ai = new Candidate({ ...options, timeMs: 1, fallbackMove: { type: "pass", point: null, score: 0 } });
      const result = ai.getTopMoves(engine, engine.currentPlayer, 5);
      assert.equal(ai.lastSearch.timedOut, true); assert.equal(ai.lastSearch.terminalScoringInterrupted, true);
      assert.equal(ai.lastSearch.canonicalScoringInterrupted, true); assert.equal(ai.lastSearch.evaluatedLeaves, 0);
      assert.equal(ai.lastSearch.selectedEvaluation, "fallback-only"); assert.equal(result[0].point, null);
      assert(originalOwnGet, "Canonical deadline probe was not installed");
      assert.equal(Object.hasOwn(privateIndex, "get"), false);
    } finally {
      GameEngine.prototype._updateTerritories = update;
      if (descriptor) Object.defineProperty(performance, "now", descriptor); else delete performance.now;
    }
    unchanged(engine, before); record("terminal-deadline-discards-leaf-restores-probe-and-preserves-caller");
    const marker = new Error("Prepared terminal exception fixture"); let capturedIndex;
    GameEngine.prototype._updateTerritories = function() { capturedIndex = this._keyToIdx; throw marker; };
    try { assert.throws(() => new Candidate({ ...options, fallbackMove: { type: "pass", point: null, score: 0 } })
      .getTopMoves(engine, engine.currentPlayer, 5), error => error === marker); }
    finally { GameEngine.prototype._updateTerritories = update; }
    assert.equal(Object.hasOwn(capturedIndex, "get"), false); unchanged(engine, before);
    record("terminal-exception-propagates-without-probe-or-source-leak");
  }
  // Resource loading and option inspection only; no 650 ms arena or strength run.
  const assetNames = ["assets/research-ai/three-player-search-v4-round12.json", "assets/research-ai/three-player-policy-v1.json", "assets/research-ai/hex-player-policy-v1.json"];
  const assetHashes = Object.fromEntries(await Promise.all(assetNames.map(async name => [new URL(name, web).href, sha(await readFile(new URL(name, web)))])));
  globalThis.fetch = async input => {
    const url = new URL(input); url.search = ""; assert(Object.hasOwn(assetHashes, url.href));
    const bytes = await readFile(url); assert.equal(sha(bytes), assetHashes[url.href]); return new Response(bytes, { status: 200 });
  };
  for (const players of [3,4,5,6]) {
    const engine = fixture(players), before = capture(engine);
    const oracle = await adapter.loadHardExperimentRuntime("baseline-hard", engine), candidate = await adapter.loadHardExperimentRuntime("candidate-hard", engine);
    for (const runtime of [oracle, candidate]) {
      assert.equal(runtime.ai.timeMs, 650); assert.deepEqual(runtime.ai.horizons, [12,24]); assert.equal(runtime.ai.minimumImprovement, .02);
      assert.equal(runtime.ai.responses.length, 1); assert.equal(runtime.ai.allowPass, true); assert.equal(runtime.ai.nodeBudget, Infinity);
      assert.equal(runtime.ai.reuseRootRanking, true); assert.equal(runtime.ai.rootPriors, null); assert(runtime.ai.fallbackPolicy);
    }
    assert.equal(oracle.ai.publishCompletedComparisons, false); assert.equal(candidate.ai.publishCompletedComparisons, true);
    assert.deepEqual(oracle.ai.basePolicy, candidate.ai.basePolicy); assert.notEqual(oracle.modelInfo.id, candidate.modelInfo.id);
    unchanged(engine, before); record(`p${players}-isolated-runtime-original-hard-options-and-explicit-new-identity`);
  }
  for (const bad of [{ ...fixture(3), playerCount: 2 }, { ...fixture(3), rulesVersion: "territory-v1" }, { ...fixture(4), boardShape: "triangle" }])
    await assert.rejects(adapter.loadHardExperimentRuntime("candidate-hard", bad), /Unsupported/);
  record("factory-rejects-two-player-other-rules-and-nonnative-shape");
  return { assetHashes };
}

if (!isMainThread) {
  try { parentPort.postMessage({ kind: "COMPLETE", details: await correctness() }); }
  catch (error) { parentPort.postMessage({ kind: "FAILURE", error: { name: error.name, message: error.message, stack: error.stack } }); }
} else {
  assert(process.argv[2], "Choose a fresh receipt path");
  const manifestUrl = new URL("./hard-heuristic-anytime-v1.manifest.json", import.meta.url), manifestBytes = await readFile(manifestUrl), manifest = JSON.parse(manifestBytes);
  const hashes = async () => Object.fromEntries(await Promise.all(Object.keys(manifest.sourceHashes).map(async name => [name, sha(await readFile(new URL(name, import.meta.url)))])));
  const sourceHashes = await hashes(); assert.deepEqual(sourceHashes, manifest.sourceHashes);
  const rows = [], report = { status: "RUNNING_ISOLATED_HARD_HEURISTIC_CORRECTNESS", command: [process.execPath, ...process.argv.slice(1)],
    manifestSha256: sha(manifestBytes), sourceHashes, rows, startedAt: new Date().toISOString() };
  const worker = new Worker(new URL(import.meta.url)); let timer;
  try {
    const details = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("Correctness fixture exceeded 45 seconds")), 45000);
      worker.on("error", reject); worker.on("exit", code => reject(new Error(`Worker exited before completion: ${code}`)));
      worker.on("message", message => {
        if (message.kind === "CASE") rows.push(message.row);
        else if (message.kind === "COMPLETE") resolve(message.details);
        else if (message.kind === "FAILURE") reject(Object.assign(new Error(message.error.message), message.error));
      });
    });
    assert.deepEqual(await hashes(), sourceHashes); Object.assign(report, details);
    report.status = "PASS_ISOLATED_HARD_HEURISTIC_CORRECTNESS";
  } catch (error) {
    report.status = "FAIL_ISOLATED_HARD_HEURISTIC_CORRECTNESS"; report.failure = { name: error.name, message: error.message, stack: error.stack }; process.exitCode = 1;
  } finally {
    clearTimeout(timer); await worker.terminate(); report.workerTerminated = true; report.finishedAt = new Date().toISOString();
    report.limits = ["NEW algorithm. No old/new nonterminal action-equivalence claim", "Bounded small fixtures and option inspection; no 650 ms timing, teacher qualification, arena, strength or browser acceptance",
      "Production untouched; existing anytime anchor-first execution order disclosed in the manifest"];
    await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    console.log(JSON.stringify({ status: report.status, cases: rows.length, workerTerminated: true, failure: report.failure?.message }));
  }
}
