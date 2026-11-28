// Real Node Workers / actual model files. This is correctness, not latency or strength evidence.
import assert from "node:assert/strict";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const web = new URL("../../web前端/", import.meta.url);
const entries = { oracle: new URL("./AIWorkerWarmupOracle.generated.mjs", import.meta.url),
  candidate: new URL("./AIWorkerWarmup.generated.mjs", import.meta.url) };

if (!isMainThread) {
  const context = new AsyncLocalStorage(), fetches = {}, production = [];
  let held = workerData.holdManifest, fail = workerData.failManifest, release;
  const gate = new Promise(resolve => { release = resolve; });
  globalThis.fetch = async input => {
    const url = new URL(input); url.search = "";
    assert.equal(url.protocol, "file:");
    assert.ok(Object.hasOwn(workerData.assetHashes, url.href), `Unpinned asset: ${url.href}`);
    const current = fetches[url.href] ??= { attempts: 0, successes: 0, failures: 0, hash: null };
    current.attempts++;
    if (url.pathname.endsWith("/multiplayer-v1/manifest.json") && held) {
      held = false; parentPort.postMessage({ kind: "HELD" }); await gate;
    }
    if (url.pathname.endsWith("/multiplayer-v1/manifest.json") && fail) {
      fail = false; current.failures++; throw new Error("Injected first asset fetch failure");
    }
    const raw = await readFile(url), hash = sha(raw);
    assert.equal(hash, workerData.assetHashes[url.href]);
    current.successes++; current.hash = hash;
    return new Response(raw, { status: 200 });
  };
  globalThis.self = { postMessage(message) {
    production.push(structuredClone(message));
    parentPort.postMessage({ kind: "PRODUCTION", id: context.getStore(), message });
  } };
  await import(entries[workerData.variant].href);
  parentPort.on("message", command => context.run(command.id, async () => {
    try {
      parentPort.postMessage({ kind: "STARTED", id: command.id });
      let result = null;
      if (command.kind === "RELEASE") release();
      else if (command.kind === "STATS") result = { fetches, production };
      else await self.onmessage({ data: command.request });
      parentPort.postMessage({ kind: "DONE", id: command.id, result });
    } catch (error) { parentPort.postMessage({ kind: "FAILURE", id: command.id, message: error.message, stack: error.stack }); }
  }));
  parentPort.postMessage({ kind: "BOOT" });
} else {
  assert.ok(process.argv[2], "Choose a fresh receipt path");
  const manifestUrl = new URL("./multiplayer-warmup-v1.manifest.json", import.meta.url);
  const manifestBytes = await readFile(manifestUrl);
  assert.equal(sha(manifestBytes), "61910ff398b3213e75c6f8e9c51313841a699a047f63f181074c23995c25c4b6");
  const manifest = JSON.parse(manifestBytes);
  for (const [name, hash] of Object.entries(manifest.sourceHashes)) assert.equal(sha(await readFile(new URL(name, import.meta.url))), hash, name);
  const sources = ["AIWorker.js", "OnlineApp.js", "GameEngine.js", "AIEngine.js", "AIStateProtocol.js", "LocalAIModes.js",
    "ResearchAI.js", "MultiplayerRuntime.js", "MultiplayerRollout.js", "MultiplayerSearch.js", "MultiplayerModel.js",
    "ThreePlayerRuntime.js", "ThreePlayerModels.js", "ThreePlayerAI.js", "ThreePlayerSearchAI.js", "ThreePlayerSearchOptions.js", "HexPlayerAI.js"];
  const assets = ["assets/research-ai/multiplayer-v1/manifest.json", "assets/research-ai/multiplayer-v1/multiplayer-ultimate-v1.f32",
    "assets/research-ai/three-player-policy-v1.json", "assets/research-ai/three-player-search-v4-round12.json", "assets/research-ai/hex-player-policy-v1.json"];
  const urls = [...sources, ...assets].map(name => new URL(name, web));
  urls.push(...Object.keys(manifest.sourceHashes).map(name => new URL(name, import.meta.url)), manifestUrl, new URL(import.meta.url));
  const hashes = async () => Object.fromEntries(await Promise.all(urls.map(async url => [url.href, sha(await readFile(url))])));
  const sourceHashes = await hashes();
  const assetHashes = Object.fromEntries(assets.map(name => { const url = new URL(name, web).href; return [url, sourceHashes[url]]; }));
  const clients = [], cases = [], report = { status: "RUNNING_RESOURCE_ONLY_WARMUP_NATIVE_WORKER", sourceHashes,
    command: [process.execPath, ...process.argv.slice(1)], cases, startedAt: new Date().toISOString() };
  let serial = 0;
  const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { resolve, reject, promise }; };
  const spawn = async (variant, options = {}) => {
    const boot = deferred(), held = deferred(), worker = new Worker(new URL(import.meta.url), { workerData: { variant, assetHashes, ...options } });
    const client = { worker, pending: new Map(), held, history: [], terminated: false }; clients.push(client);
    const bootTimer = setTimeout(() => boot.reject(new Error("Worker bootstrap exceeded 8 seconds")), 8000);
    worker.on("error", error => { boot.reject(error); for (const pending of client.pending.values()) pending.reject(error); });
    worker.on("exit", code => { if (!client.terminated) { const error = new Error(`Unexpected Worker exit ${code}`); boot.reject(error); for (const p of client.pending.values()) p.reject(error); } });
    worker.on("message", envelope => {
      client.history.push(envelope);
      if (envelope.kind === "BOOT") boot.resolve();
      else if (envelope.kind === "HELD") held.resolve();
      else {
        const p = client.pending.get(envelope.id); if (!p) return;
        if (envelope.kind === "STARTED") p.started.resolve();
        else if (envelope.kind === "PRODUCTION") p.messages.push(envelope.message);
        else if (["DONE", "FAILURE"].includes(envelope.kind)) {
          clearTimeout(p.timer); client.pending.delete(envelope.id);
          if (envelope.kind === "FAILURE") p.reject(new Error(envelope.message));
          else p.resolve({ messages: p.messages, result: envelope.result });
        }
      }
    });
    try { await boot.promise; return client; } finally { clearTimeout(bootTimer); }
  };
  const begin = (client, command) => {
    const id = ++serial, done = deferred(), started = deferred(), messages = [];
    const timer = setTimeout(() => done.reject(new Error(`Native case ${id} exceeded 10 seconds`)), 10000);
    client.pending.set(id, { ...done, started, messages, timer });
    client.worker.postMessage({ ...command, id });
    return { done: done.promise, started: started.promise, messages };
  };
  const send = (client, request) => begin(client, { kind: "REQUEST", request }).done;
  const stats = async client => (await begin(client, { kind: "STATS" }).done).result;
  const warm = (players, tier, gridSize = 5) => ({ type: "WARMUP", strategy: "multiplayer", modelId: `multiplayer-${tier}-v1`,
    context: { playerCount: players, gridSize, boardShape: players === 3 ? "triangle" : "hexagon", rulesVersion: "territory-v2" } });
  const semantic = messages => messages.map(({ searchStats, ...message }) => searchStats ? { ...message,
    searchStats: Object.fromEntries(Object.entries(searchStats).filter(([name]) => !["elapsedMs", "fallbackMs", "rootPreparationMs", "inferenceMs"].includes(name))) } : message);
  let timer;
  try {
    await Promise.race([(async () => {
      const [{ GameEngine }, { serializeEngineState }] = await Promise.all([import(new URL("GameEngine.js", web)), import(new URL("AIStateProtocol.js", web))]);
      const fixture = (players, terminal = false) => {
        const engine = new GameEngine({ playerCount: players, gridSize: 5, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
        engine._isReplayingBatch = true;
        assert.ok(engine.playMove(engine.getLegalMoves()[0].point).success);
        if (terminal) for (let i = 0; i < players; i++) assert.ok(engine.skipTurn().success);
        assert.equal(engine.gameOver, terminal);
        return { engine, state: serializeEngineState(engine) };
      };
      const request = (state, tier = "easy") => ({ type: "COMPUTE", requestId: ++serial, serializedState: state,
        aiPlayer: state.currentPlayer, strategy: "multiplayer", modelId: `multiplayer-${tier}-v1`, topN: 5 });
      const validate = (messages, query, engine) => {
        assert.deepEqual(messages.map(m => m.type), ["READY", "RESULT"]);
        for (const m of messages) {
          assert.equal(m.requestId, query.requestId); assert.equal(m.strategy, query.strategy);
          assert.equal(m.positionRevision, query.serializedState.positionRevision);
          assert.equal(m.rulesVersion, query.serializedState.rulesVersion); assert.equal(m.currentPlayer, query.serializedState.currentPlayer);
          assert.equal(m.modelInfo.id, query.modelId);
        }
        const moves = messages.at(-1).moves;
        if (engine.gameOver) assert.deepEqual(moves, []);
        else {
          assert.ok(moves.length > 0 && moves.length <= 5);
          assert.equal(new Set(moves.map(m => JSON.stringify(m.point))).size, moves.length);
          for (const move of moves) assert.ok(move.point === null ? engine.getLegalMoves().length === 0 : engine._evaluateMove(move.point).legal);
        }
      };
      const oracle = await spawn("oracle"), candidate = await spawn("candidate", { holdManifest: true });
      for (const players of [3, 4, 5, 6]) {
        const { engine, state } = fixture(players), before = JSON.stringify(state), query = request(state);
        let actual;
        if (players === 3) {
          const one = begin(candidate, { kind: "REQUEST", request: warm(players, "easy") });
          await candidate.held.promise;
          const duplicate = begin(candidate, { kind: "REQUEST", request: warm(players, "easy") });
          const compute = begin(candidate, { kind: "REQUEST", request: query });
          await Promise.all([duplicate.started, compute.started]);
          assert.deepEqual(one.messages, []); assert.deepEqual(duplicate.messages, []); assert.deepEqual(compute.messages, []);
          await begin(candidate, { kind: "RELEASE" }).done;
          const replies = await Promise.all([one.done, duplicate.done, compute.done]);
          assert.deepEqual(replies[0].messages, []); assert.deepEqual(replies[1].messages, []); actual = replies[2].messages;
          cases.push({ name: "duplicate-warmup-and-fresh-compute-concurrent-during-held-asset-fetch", pass: true });
        } else {
          assert.deepEqual((await send(candidate, warm(players, "easy"))).messages, []);
          actual = (await send(candidate, query)).messages;
        }
        for (const tier of ["easy", "medium", "hard"]) {
          assert.deepEqual((await send(candidate, warm(players, tier))).messages, []);
          assert.deepEqual((await send(candidate, warm(players, tier))).messages, []);
        }
        const expected = (await send(oracle, query)).messages;
        validate(actual, query, engine); validate(expected, query, engine);
        assert.deepEqual(semantic(actual), semantic(expected)); assert.equal(JSON.stringify(state), before);
        cases.push({ name: `same-worker-${players}-players-fresh-nonterminal-easy-top5`, pass: true, returnedCount: actual.at(-1).moves.length,
          positionRevision: state.positionRevision, currentPlayer: state.currentPlayer, exactRepliesExceptTiming: true, everyMoveNativeLegal: true, sourceUnchanged: true });
      }
      // Exercise the separate three-player policy asset without a costly v4 search.
      assert.deepEqual((await send(candidate, warm(3, "medium", 6))).messages, []);
      assert.deepEqual((await send(candidate, warm(3, "hard", 6))).messages, []);
      for (let i = 0; i < 2; i++) assert.deepEqual((await send(candidate, warm(4, "ultimate"))).messages, []);
      const terminal = fixture(4, true), terminalQuery = request(terminal.state, "ultimate"), terminalBefore = JSON.stringify(terminal.state);
      const actualTerminal = (await send(candidate, terminalQuery)).messages, expectedTerminal = (await send(oracle, terminalQuery)).messages;
      validate(actualTerminal, terminalQuery, terminal.engine); assert.deepEqual(actualTerminal, expectedTerminal);
      assert.equal(JSON.stringify(terminal.state), terminalBefore);
      cases.push({ name: "ultimate-binary-warmup-and-terminal-formal-routing", pass: true, inferenceOrSearchExercised: false });
      const loaded = await stats(candidate);
      for (const name of assets) {
        const entry = loaded.fetches[new URL(name, web).href]; assert.ok(entry, name);
        const expected = name.endsWith("/multiplayer-v1/manifest.json") ? 2 : 1;
        assert.equal(entry.attempts, expected, name); assert.equal(entry.successes, expected, name); assert.equal(entry.failures, 0);
      }
      assert.equal(Object.keys(loaded.fetches).length, assets.length);
      report.residentFetches = loaded.fetches;
      cases.push({ name: "actual-assets-shared-between-warmups-and-compute-across-3-to-6-players", pass: true,
        multiplayerManifestFetches: 2, reason: "One cached manifest load for Easy and one for Ultimate; underlying policy and binary assets each loaded once" });
      const failing = await spawn("candidate", { failManifest: true });
      assert.deepEqual((await send(failing, warm(3, "easy"))).messages, [{ type: "WARMUP_FAILED" }]);
      const fresh = fixture(3), freshQuery = request(fresh.state), freshBefore = JSON.stringify(fresh.state);
      const retry = (await send(failing, freshQuery)).messages, retryOracle = (await send(oracle, freshQuery)).messages;
      validate(retry, freshQuery, fresh.engine); assert.deepEqual(semantic(retry), semantic(retryOracle));
      assert.equal(JSON.stringify(fresh.state), freshBefore);
      const retryStats = await stats(failing), retried = retryStats.fetches[new URL(assets[0], web).href];
      assert.equal(retried.attempts, 2); assert.equal(retried.failures, 1); assert.equal(retried.successes, 1);
      report.failureRetryFetches = retryStats.fetches;
      cases.push({ name: "real-asset-fetch-failure-only-warmup-failure-then-fresh-compute-retry", pass: true });
      assert.deepEqual(await hashes(), sourceHashes);
    })(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Native warmup suite exceeded 45 seconds")), 45000); })]);
    report.status = "PASS_RESOURCE_ONLY_WARMUP_NATIVE_WORKER";
    report.limits = ["Real Node Workers and actual hash-pinned assets; not browser/network timing acceptance or AI strength evidence",
      "Nonterminal computations use Easy; Medium/Hard resource-only loading and Ultimate terminal routing do not validate their nonterminal search",
      "Warmup does not create engine or search per separate VM contract; native test observes production messages, asset fetches and formal legal replies"];
  } catch (error) {
    report.status = "FAIL_RESOURCE_ONLY_WARMUP_NATIVE_WORKER"; report.failure = { name: error.name, message: error.message, stack: error.stack }; process.exitCode = 1;
  } finally {
    clearTimeout(timer);
    for (const client of clients) { client.terminated = true; for (const p of client.pending.values()) clearTimeout(p.timer); await client.worker.terminate(); }
    report.workersTerminated = true; report.finishedAt = new Date().toISOString();
    await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    console.log(JSON.stringify({ status: report.status, cases: cases.length, workersTerminated: true, failure: report.failure?.message }));
  }
}
