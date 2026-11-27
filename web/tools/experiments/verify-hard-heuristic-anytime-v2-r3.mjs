// R3 fixes branch-targeting and native setup isolation only. The frozen V2 algorithm and its
// original verifier/failed receipt remain byte-identical.
import assert from "node:assert/strict";
import { Worker, isMainThread, parentPort } from "node:worker_threads";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const web = new URL("../../web前端/", import.meta.url);
const manifestUrl = new URL("./hard-heuristic-anytime-v2.manifest.json", import.meta.url);
const pointKey = point => point === null ? "PASS" : point.join(",");

async function verify() {
  const [{ GameEngine }, { saveState }, { serializeEngineState }, { isolatedSearchEngine },
    { createMediumRuntime, FastMultiplayerPolicy }, { HardDeadlineFallbackV2 }, adapter, { MultiplayerRolloutAI: Candidate }] = await Promise.all([
    import(new URL("GameEngine.js", web)), import(new URL("AIEngine.js", web)), import(new URL("AIStateProtocol.js", web)),
    import(new URL("MultiplayerSearch.js", web)), import(new URL("MultiplayerRuntime.js", web)),
    import("./HardDeadlineFallbackV2.mjs"), import("./MultiplayerHardHeuristicRuntimeV2.generated.mjs"),
    import("./MultiplayerHardHeuristicRolloutV2.generated.mjs"),
  ]);
  const manifest = JSON.parse(await readFile(manifestUrl));
  const nativeUpdate = GameEngine.prototype._updateTerritories, nativeEvaluate = GameEngine.prototype._evaluateMove;
  const nativeHash = GameEngine.prototype._computeStateHash;
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(input); url.search = "";
    const relative = "../../web前端/" + url.href.slice(web.href.length);
    assert(url.href.startsWith(web.href) && Object.hasOwn(manifest.sourceHashes, relative), "Unpinned asset request");
    const bytes = await readFile(url); assert.equal(sha(bytes), manifest.sourceHashes[relative]);
    return new Response(bytes, { status: 200 });
  };
  const fixture = (players = 3, moves = 0, size = 5) => {
    const engine = new GameEngine({ playerCount: players, gridSize: size, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
    engine._isReplayingBatch = true;
    for (let i = 0; i < moves && !engine.gameOver; i++) {
      const legal = engine.getLegalMoves();
      const point = legal[(players + 3 * i) % Math.max(1, legal.length)]?.point ?? null;
      assert((point === null ? engine.skipTurn() : engine.playMove(point)).success);
    }
    assert.equal(engine.gameOver, false); return engine;
  };
  // Six moves on this small board leave one legal action. Find a reachable
  // nonempty state whose native legal set and policy set both reach 3 roots.
  let multiRootSource;
  for (const moves of [1,2,3,4,5]) {
    const source = fixture(3, moves), medium = await createMediumRuntime(source);
    const nativeLegal = source.getLegalMoves();
    const ranked = new FastMultiplayerPolicy(medium.policySpec).getTopMoves(source, source.currentPlayer, Infinity);
    if (nativeLegal.length >= 3 && ranked.length >= 3) { multiRootSource = source; break; }
  }
  assert(multiRootSource, "A bounded reachable nonempty three-root fixture is required");
  const multiRootFixture = () => isolatedSearchEngine(multiRootSource);
  const capture = source => ({ references: Object.entries(source),
    values: Object.fromEntries(Object.entries(source).filter(([, value]) => typeof value !== "function")
      .map(([name, value]) => [name, structuredClone(value)])),
    wire: structuredClone(serializeEngineState(source)), saved: saveState(source) });
  const unchanged = (source, before) => {
    assert.deepEqual(Object.keys(source), before.references.map(([name]) => name));
    for (const [name, value] of before.references) assert.equal(source[name], value, `Source reference changed: ${name}`);
    assert.deepEqual(capture(source).values, before.values); assert.deepEqual(serializeEngineState(source), before.wire);
    assert.deepEqual(saveState(source), before.saved);
  };
  const legal = (source, moves) => {
    assert(moves.length >= 1 && moves.length <= 5);
    const seen = new Set();
    for (const move of moves) {
      assert(!seen.has(pointKey(move.point))); seen.add(pointKey(move.point));
      const copy = isolatedSearchEngine(source);
      assert((move.point === null ? copy.skipTurn() : copy.playMove(move.point)).success);
      assert(Number.isFinite(move.score));
    }
  };
  const record = (name, details = {}) => parentPort.postMessage({ kind: "CASE", row: { name, pass: true, ...details } });
  const withClock = async (now, action) => {
    const descriptor = Object.getOwnPropertyDescriptor(performance, "now");
    Object.defineProperty(performance, "now", { configurable: true, value: now });
    try { return await action(); }
    finally { if (descriptor) Object.defineProperty(performance, "now", descriptor); else delete performance.now; }
  };
  try {
    // Real unchanged v4 uses 3 roots, both original opponents and 12 plies.
    // No altered miniature spec is substituted for this equivalence check.
    for (const nonempty of [false,true]) {
      const source = nonempty ? multiRootFixture() : fixture(3), medium = await createMediumRuntime(source);
      assert(isolatedSearchEngine(source).getLegalMoves().length >= 3);
      const before = capture(source);
      assert.equal(medium.modelInfo.id, "three-player-search-v4-round12");
      const expected = medium.ai.getTopMoves(source, source.currentPlayer, 5);
      const fallback = new HardDeadlineFallbackV2(medium.policySpec, { searchV4: true });
      const actual = fallback.getTopMoves(source, source.currentPlayer, 5, { deadline: Infinity });
      assert.equal(actual.length, 3); assert.equal(fallback.lastSearch.simulations, 6);
      assert.deepEqual(actual, expected, "Complete v4 point/score/margin/leaf/prior/order differs");
      assert(fallback.lastSearch.baselineComplete && fallback.lastSearch.completed && !fallback.lastSearch.fallbackChanged);
      legal(source, actual); unchanged(source, before);
      record(`real-v4-full-parity-${nonempty ? "nonempty-state" : "opening"}`, { actualRoots: actual.length,
        simulations: fallback.lastSearch.simulations, exactAllReturnedFields: true });
    }
    for (const players of [3,4,5,6]) {
      const source = fixture(players), medium = await createMediumRuntime(source), before = capture(source);
      const full = new FastMultiplayerPolicy(medium.policySpec).getTopMoves(source, source.currentPlayer, Infinity);
      const linear = new HardDeadlineFallbackV2(medium.policySpec);
      assert.deepEqual(linear.getTopMoves(source, source.currentPlayer, 5), full.slice(0,5));
      assert(linear.lastSearch.baselineComplete && linear.lastSearch.completed);
      unchanged(source, before); record(`p${players}-complete-linear-ranking-parity`);
    }
    {
      const source = multiRootFixture(), medium = await createMediumRuntime(source);
      const full = new FastMultiplayerPolicy(medium.policySpec).getTopMoves(source, source.currentPlayer, Infinity);
      assert(full.length >= 3 && isolatedSearchEngine(source).getLegalMoves().length >= 3);
      const before = capture(source);
      const fallback = new HardDeadlineFallbackV2(medium.policySpec, { searchV4: true });
      const actual = fallback.getTopMoves(source, source.currentPlayer, 5, { deadline: 0, now: () => 0 });
      assert.equal(actual[0].point, null); assert.equal(fallback.lastSearch.decisionSource, "deadline-pass");
      assert(!fallback.lastSearch.baselineComplete && fallback.lastSearch.fallbackChanged && fallback.lastSearch.partial);
      legal(source, actual); unchanged(source, before); record("expired-before-first-candidate-native-legal-deadline-pass");
      let firstLegalReturned = false, checksAfterNative = 0, nativeProbes = 0, validationProbes = 0, firstPoint, cutoffReached = false, partial;
      GameEngine.prototype._evaluateMove = function(point, ...args) {
        if (cutoffReached) { validationProbes++; return nativeEvaluate.call(this, point, ...args); }
        assert.equal(firstLegalReturned, false, "A second native candidate started before the cutoff");
        nativeProbes++; const result = nativeEvaluate.call(this, point, ...args);
        if (result.legal) { firstLegalReturned = true; firstPoint = [...point]; }
        return result;
      };
      try {
        partial = fallback.getTopMoves(source, source.currentPlayer, 5, { deadline: 650, now: () => {
          // First: wrapped native return check. Second: complete feature score
          // check, then publication. Third: beforeCandidate of the next point.
          if (firstLegalReturned && ++checksAfterNative >= 3) { cutoffReached = true; return 650; }
          return 0;
        }});
      } finally { GameEngine.prototype._evaluateMove = nativeEvaluate; }
      assert(cutoffReached && nativeProbes > 0);
      assert.equal(validationProbes, 1, "The published candidate must receive final native legality validation");
      assert.equal(fallback.lastSearch.decisionSource, "partial-linear");
      assert.equal(fallback.lastSearch.baselineCandidatesCompleted, 1);
      assert.deepEqual(partial.map(row => row.point), [firstPoint]);
      assert.equal(fallback.lastSearch.baselineComplete, false);
      for (const move of partial) assert.equal(move.score, full.find(other => pointKey(other.point) === pointKey(move.point)).score);
      legal(source, partial); unchanged(source, before);
      record("partial-linear-publishes-only-complete-legal-feature-evaluations", { completed: fallback.lastSearch.baselineCandidatesCompleted,
        nativeProbes, validationProbes, beforeSecondNativeCandidate: true });
    }
    for (const completedRoots of [0,1,2]) {
      const source = fixture(3), medium = await createMediumRuntime(source), before = capture(source);
      const fallback = new HardDeadlineFallbackV2(medium.policySpec, { searchV4: true });
      const original = medium.ai.getTopMoves(source, source.currentPlayer, 5);
      const baseline = new FastMultiplayerPolicy(medium.policySpec).getTopMoves(source, source.currentPlayer, medium.policySpec.search.rootWidth);
      assert.equal(baseline.length, 3, "Partial-v4 fixture must exercise all three original roots");
      let clock = 0, calls = 0, privateIndex, privateEngine;
      GameEngine.prototype._updateTerritories = function() {
        calls++;
        if (calls === completedRoots * medium.policySpec.search.opponents.length + 1) {
          privateIndex = this._keyToIdx; privateEngine = this;
          assert(Object.hasOwn(privateIndex, "get")); clock = 650;
          for (let i = 0; i < 64; i++) privateIndex.get("0,0");
          assert.fail("Canonical deadline probe did not interrupt");
        }
        return nativeUpdate.call(this);
      };
      let actual;
      try { actual = fallback.getTopMoves(source, source.currentPlayer, 5, { deadline: 650, now: () => clock }); }
      finally { GameEngine.prototype._updateTerritories = nativeUpdate; }
      assert(privateEngine && privateEngine !== source); assert.equal(Object.hasOwn(privateIndex, "get"), false);
      assert.equal(Object.hasOwn(privateEngine, "_evaluateMove"), false);
      assert(fallback.lastSearch.canonicalScoringInterrupted && fallback.lastSearch.partialRootDiscarded);
      assert.equal(fallback.lastSearch.evaluated.length, completedRoots);
      if (!completedRoots) assert.deepEqual(actual, baseline);
      else {
        assert.equal(actual.length, completedRoots);
        for (const move of actual) {
          const expected = original.find(row => pointKey(row.point) === pointKey(move.point));
          for (const field of ["score", "margin", "baseScore", "visits", "leaves"]) assert.deepEqual(move[field], expected[field]);
          assert.equal(move.visits, medium.policySpec.search.opponents.length);
        }
        const base = actual.find(move => pointKey(move.point) === pointKey(baseline[0].point)); assert(base);
        assert(pointKey(actual[0].point) === pointKey(base.point) || actual[0].score - base.score >= medium.policySpec.search.minimumImprovement);
      }
      legal(source, actual); unchanged(source, before);
      record(`canonical-interruption-after-${completedRoots}-complete-v4-roots`, { probeRemoved: true, comparedAllOriginalResponses: true });
    }
    for (const mode of ["canonical-error", "native-candidate-error", "native-candidate-timeout"]) {
      const source = multiRootFixture(), before = capture(source), medium = await createMediumRuntime(source);
      const runtime = await adapter.loadHardExperimentRuntime("candidate-hard", source);
      const marker = new Error(`Hard v2 fixture: ${mode}`); let privateEngine, privateIndex, clock = 0, branchMutationSeen = false;
      if (mode === "canonical-error") GameEngine.prototype._updateTerritories = function() {
        privateEngine = this; privateIndex = this._keyToIdx; assert(Object.hasOwn(privateIndex, "get")); throw marker;
      };
      else GameEngine.prototype._computeStateHash = function(...args) {
        if (this._moveProbeUndo instanceof Map && this._moveProbeUndo.size > 0 && !privateEngine) {
          privateEngine = this;
          branchMutationSeen = [...this.grid].some(([key, value]) => value !== source.grid.get(key));
          assert(branchMutationSeen, "Native candidate fault was injected before a board mutation");
          if (mode === "native-candidate-timeout") clock = 650;
          else throw marker;
        }
        return nativeHash.apply(this, args);
      };
      try {
        await withClock(() => clock, () => {
          if (mode === "native-candidate-timeout") {
            const actual = runtime.ai.getTopMoves(source, source.currentPlayer, 5);
            assert.equal(actual[0].point, null); assert.equal(runtime.ai.lastSearch.decisionSource, "deadline-pass");
          } else assert.throws(() => runtime.ai.getTopMoves(source, source.currentPlayer, 5), error => error === marker);
        });
      } finally {
        GameEngine.prototype._updateTerritories = nativeUpdate; GameEngine.prototype._evaluateMove = nativeEvaluate;
        GameEngine.prototype._computeStateHash = nativeHash;
      }
      assert(privateEngine && privateEngine !== source); assert.equal(Object.hasOwn(privateEngine, "_evaluateMove"), false);
      if (privateIndex) assert.equal(Object.hasOwn(privateIndex, "get"), false);
      assert.equal(Object.hasOwn(privateEngine, "_computeStateHash"), false);
      assert.deepEqual(saveState(privateEngine), before.saved, "Interrupted private branch was not restored to the source snapshot");
      if (mode !== "canonical-error") assert(branchMutationSeen);
      assert.equal(runtime.ai.lastSearch.timedOut, mode === "native-candidate-timeout"); unchanged(source, before);
      record(`real-adapter-${mode}-restores-mutated-private-state-and-probes`, { branchMutationSeen });
    }
    {
      const source = multiRootFixture(), before = capture(source), runtime = await adapter.loadHardExperimentRuntime("candidate-hard", source);
      let clock = 0, privateIndex;
      GameEngine.prototype._updateTerritories = function() {
        privateIndex = this._keyToIdx; clock = 650;
        for (let i = 0; i < 64; i++) privateIndex.get("0,0");
        assert.fail("Real adapter canonical work escaped the shared deadline");
      };
      let actual;
      try { actual = await withClock(() => clock, () => runtime.ai.getTopMoves(source, source.currentPlayer, 5)); }
      finally { GameEngine.prototype._updateTerritories = nativeUpdate; }
      assert.equal(runtime.ai.lastSearch.absoluteDeadline, 650);
      assert.equal(runtime.ai.lastSearch.fallbackSearch.absoluteDeadline, 650);
      assert.equal(runtime.ai.lastSearch.completedRootComparisons, 0);
      assert(runtime.ai.lastSearch.fallbackChanged && runtime.ai.lastSearch.partial && runtime.ai.lastSearch.timedOut);
      assert.equal(Object.hasOwn(privateIndex, "get"), false); legal(source, actual); unchanged(source, before);
      record("real-adapter-v4-canonical-deadline-shared-with-rollout-no-refund");
    }
    for (const players of [3,4,5,6]) {
      const source = fixture(players,6), before = capture(source), runtime = await adapter.loadHardExperimentRuntime("candidate-hard", source);
      let ticks = 0;
      const actual = await withClock(() => Math.min(++ticks, 651), () => runtime.ai.getTopMoves(source, source.currentPlayer, 5));
      legal(source, actual); unchanged(source, before);
      assert.equal(runtime.ai.lastSearch.absoluteDeadline, 651);
      assert.equal(runtime.ai.lastSearch.fallbackSearch.absoluteDeadline, 651);
      record(`real-adapter-p${players}-six-move-state-bounded-top5-and-source-isolation`, { decisionSource: runtime.ai.lastSearch.decisionSource });
    }
    {
      const source = fixture(3); assert(source.skipTurn().success); assert(source.skipTurn().success);
      const before = capture(source), runtime = await adapter.loadHardExperimentRuntime("candidate-hard", source);
      let calls = 0;
      const actual = await withClock(() => ++calls === 1 ? 0 : 650, () => runtime.ai.getTopMoves(source, source.currentPlayer, 5));
      assert.equal(actual[0].point, null); assert.equal(runtime.ai.lastSearch.decisionSource, "deadline-pass");
      const terminal = isolatedSearchEngine(source); assert(terminal.skipTurn().success); assert(terminal.gameOver);
      nativeUpdate.call(terminal); assert(terminal.activePlayers.every(p => Number.isFinite(terminal.cachedTerritories[p].area)));
      legal(source, actual); unchanged(source, before);
      record("real-adapter-natural-terminal-threat-deadline-pass-is-native-legal");
      const medium = await createMediumRuntime(source);
      const direct = new Candidate({ basePolicy: medium.policySpec, responsePolicies: [medium.policySpec],
        fallbackMove: { type: "pass", point: null, score: 0 }, timeMs: Infinity, rolloutPlies: [0], publishCompletedComparisons: true });
      const all = direct.getTopMoves(source, source.currentPlayer, Infinity), pass = all.find(move => move.point === null);
      const areas = terminal.activePlayers.map(p => terminal.cachedTerritories[p].area);
      const winners = terminal.activePlayers.filter((p,i) => areas[i] === Math.max(...areas));
      assert.equal(pass.score, winners.includes(source.currentPlayer) ? 1 / winners.length : 0);
      unchanged(source, before); record("v2-generated-rollout-preserves-native-terminal-winner-share");
    }
    for (const bad of [{ ...fixture(3), playerCount: 2 }, { ...fixture(3), boardShape: "hexagon" }, { ...fixture(3), rulesVersion: "territory-v1" }])
      await assert.rejects(adapter.loadHardExperimentRuntime("candidate-hard", bad), /Unsupported/);
    record("adapter-invalid-native-state-contract-rejected");
  } finally {
    globalThis.fetch = oldFetch; GameEngine.prototype._updateTerritories = nativeUpdate; GameEngine.prototype._evaluateMove = nativeEvaluate;
    GameEngine.prototype._computeStateHash = nativeHash;
  }
}

if (!isMainThread) {
  try { await verify(); parentPort.postMessage({ kind: "COMPLETE" }); }
  catch (error) { parentPort.postMessage({ kind: "FAILURE", error: { name: error.name, message: error.message, stack: error.stack } }); }
} else {
  assert(process.argv[2], "Choose a fresh receipt path");
  const manifestBytes = await readFile(manifestUrl), manifest = JSON.parse(manifestBytes);
  const verifierSha256 = sha(await readFile(new URL(import.meta.url)));
  const hashes = async () => Object.fromEntries(await Promise.all(Object.keys(manifest.sourceHashes)
    .map(async name => [name, sha(await readFile(new URL(name, import.meta.url)))])));
  const sourceHashes = await hashes(); assert.deepEqual(sourceHashes, manifest.sourceHashes);
  const report = { status: "RUNNING_ISOLATED_HARD_V2_CORRECTNESS", command: [process.execPath, ...process.argv.slice(1)],
    startedAt: new Date().toISOString(), sourceHashes, manifestSha256: sha(manifestBytes), verifierSha256, verifierRevision: "r3-fixtures-only", rows: [] };
  await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  const worker = new Worker(new URL(import.meta.url)); let timer;
  try {
    await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("Hard v2 correctness exceeded the 45 second outer bound")), 45000);
      worker.on("error", reject); worker.on("exit", code => reject(new Error(`Worker exited before completion: ${code}`)));
      worker.on("message", message => {
        if (message.kind === "CASE") report.rows.push(message.row);
        else if (message.kind === "COMPLETE") resolve();
        else if (message.kind === "FAILURE") reject(Object.assign(new Error(message.error.message), message.error));
      });
    });
    assert.deepEqual(await hashes(), sourceHashes);
    assert.equal(sha(await readFile(new URL(import.meta.url))), verifierSha256, "R3 verifier source changed during execution");
    report.verifierSourceUnchanged = true; report.status = "PASS_ISOLATED_HARD_V2_CORRECTNESS";
  } catch (error) {
    report.status = "FAIL_ISOLATED_HARD_V2_CORRECTNESS";
    report.failure = { name: error.name, message: error.message, stack: error.stack }; process.exitCode = 1;
  } finally {
    clearTimeout(timer); await worker.terminate(); report.workerTerminated = true;
    report.verifierSourceUnchanged = sha(await readFile(new URL(import.meta.url))) === verifierSha256;
    if (!report.verifierSourceUnchanged) { report.status = "FAIL_ISOLATED_HARD_V2_CORRECTNESS"; process.exitCode = 1; }
    report.finishedAt = new Date().toISOString();
    report.limits = ["Small bounded correctness fixtures, including full unchanged v4 and real adapter",
      "No worst-case latency, browser, teacher qualification, arena or strength PASS", "Explicit new timeout fallback behavior; production unchanged"];
    await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n");
    console.log(JSON.stringify({ status: report.status, cases: report.rows.length, failure: report.failure?.message }));
  }
}
