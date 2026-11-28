// Real Node Worker protocol/rule comparison, deliberately not a timing test.
// Hard/Ultimate only use native terminal states here, so no timed search matrix.
import assert from "node:assert/strict";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const web = new URL("../../web前端/", import.meta.url);
const entries = { original: new URL("./AIWorkerV6Oracle.generated.mjs", import.meta.url),
  candidate: new URL("./AIWorkerCoreIdentity.generated.mjs", import.meta.url) };

if (!isMainThread) {
  const assetHashes = {};
  globalThis.fetch = async input => {
    const url = input instanceof URL ? input : new URL(input);
    assert.equal(url.protocol, "file:");
    const path = fileURLToPath(url), raw = await readFile(path);
    assetHashes[path] = sha(raw);
    return new Response(raw, { status: 200 });
  };
  globalThis.self = { postMessage: message => parentPort.postMessage({ type: "PRODUCTION", message }) };
  await import(entries[workerData.variant].href);
  const coreGame = new URL(workerData.variant === "original" ? "GameEngine.js?v=20261021-boardshapes1" : "GameEngine.js", web);
  const coreAI = new URL(workerData.variant === "original" ? "AIEngine.js?v=20261020-three1" : "AIEngine.js", web);
  const [{ GameEngine }, { restoreState }, { deserializeEngineEdges }, canonicalGame, canonicalAI] = await Promise.all([
    import(coreGame.href), import(coreAI.href), import(new URL("AIStateProtocol.js", web).href),
    import(new URL("GameEngine.js", web).href), import(new URL("AIEngine.js", web).href),
  ]);
  parentPort.on("message", async request => {
    try {
      if (request.type === "PROBE") {
        const state = request.state;
        const engine = new GameEngine({ ...state, deferTerritoryUpdates: true });
        restoreState(engine, { ...state, grid: new Map(state.gridEntries),
          edges: deserializeEngineEdges(state, engine.activePlayers), historyHashes: new Set(state.historyHashes),
          resignedPlayers: new Set(state.resignedPlayers), cachedTerritories: engine.cachedTerritories });
        const actions = [];
        for (let index = 0; index < 4 && !engine.gameOver; index++) {
          const legal = engine.getLegalMoves();
          const point = legal[index % legal.length]?.point ?? null;
          const result = point === null ? engine.skipTurn() : engine.playMove(point);
          assert.ok(result.success); actions.push(point);
        }
        engine._updateTerritories();
        const saved = engine._captureReplayState(), witness = engine.getLegalMoves()[0]?.point;
        assert.ok(witness, "Native probe needs one placement for a Superko witness");
        assert.ok(engine.playMove(witness).success);
        const forbidden = [...engine.historyHashes].find(hash => !saved.historyHashes.has(hash));
        assert.ok(forbidden);
        engine._restoreReplayState(saved);
        engine.historyHashes.add(forbidden);
        assert.equal(engine._evaluateMove(witness).legal, false);
        engine._restoreReplayState(saved);
        parentPort.postMessage({ type: "PROBE", id: request.id, data: { actions,
          hash: engine._computeStateHash(), currentPlayer: engine.currentPlayer, gameOver: engine.gameOver,
          history: [...engine.historyHashes], skips: engine.consecutiveSkips,
          legal: engine.getLegalMoves().map(move => move.point),
          superkoRejected: true,
          areas: Object.fromEntries(engine.activePlayers.map(player => [player, engine.cachedTerritories[player].area])) } });
      } else if (request.type === "ASSETS") parentPort.postMessage({ type: "ASSETS", id: request.id, data: assetHashes });
      else await self.onmessage({ data: request });
    } catch (error) { parentPort.postMessage({ type: "TEST_FAILURE", message: String(error), stack: error.stack }); }
  });
  parentPort.postMessage({ type: "BOOT", canonicalGameEngine: GameEngine === canonicalGame.GameEngine,
    canonicalRestore: restoreState === canonicalAI.restoreState });
} else {
  assert.ok(process.argv[2], "Choose a fresh receipt path");
  const sourceNames = ["AIWorker.js", "GameEngine.js", "AIEngine.js", "AIStateProtocol.js", "ResearchAI.js", "ModelFreeAI.js",
    "MultiplayerRuntime.js", "MultiplayerRollout.js", "MultiplayerSearch.js", "MultiplayerModel.js", "ThreePlayerRuntime.js",
    "ThreePlayerModels.js", "ThreePlayerAI.js", "ThreePlayerSearchAI.js", "ThreePlayerSearchOptions.js", "HexPlayerRuntime.js",
    "HexPlayerAI.js", "HexFastSearchAI.js", "HexSearchOptions.js"].map(name => new URL(name, web));
  const sourceUrls = [...sourceNames, ...Object.values(entries), new URL(import.meta.url)];
  const hashes = async () => Object.fromEntries(await Promise.all(sourceUrls.map(async url => [url.href, sha(await readFile(url))])));
  const sourceHashes = await hashes();
  assert.equal(sourceHashes[entries.original.href], "eadbbe0d5d2ed4d69385218b5253bf591ef028e200c82987c4270706ee50b57d");
  assert.equal(sourceHashes[entries.candidate.href], "c87a88edffa5ae457f141f1f9d21300b050e2ff6f6dfbf42b826c6d9c6be2c60");
  assert.equal(sourceHashes[new URL("AIWorker.js", web).href], "bb1aec87a82e025f2c23a5ca8f5708fc76337972788ec3868fca0a42cee9ab29");
  const [{ GameEngine }, { serializeEngineState }] = await Promise.all([
    import(new URL("GameEngine.js", web).href), import(new URL("AIStateProtocol.js", web).href),
  ]);
  const research = JSON.parse(await readFile(new URL("assets/research-ai/manifest.json", web), "utf8"));
  const modelFree = JSON.parse(await readFile(new URL("assets/research-ai/model-free-manifest.json", web), "utf8"));
  const neuralId = research.models.find(model => model.model_kind === "topology_gnn").id;
  const freeId = modelFree.models.find(model => model.model_family === "dqn").id;
  const rows = [], probes = [], clients = {};
  const report = { status: "RUNNING_TWO_CORE_IMPORT_NATIVE_WORKER", sourceHashes,
    command: [process.execPath, ...process.argv.slice(1)], rows, probes };
  const spawn = variant => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { variant } });
    const client = { worker, pending: null, boot: null };
    clients[variant] = client;
    const timer = setTimeout(() => reject(new Error(`${variant} bootstrap timeout`)), 10000);
    worker.on("error", error => { clearTimeout(timer); client.pending?.reject(error); reject(error); });
    worker.on("message", envelope => {
      if (envelope.type === "BOOT") { clearTimeout(timer); client.boot = envelope; resolve(client); }
      else if (envelope.type === "TEST_FAILURE") client.pending?.reject(new Error(envelope.message));
      else if (client.pending) {
        const message = envelope.type === "PRODUCTION" ? envelope.message : envelope;
        client.pending.messages.push(message);
        if (["RESULT", "ERROR", "PROBE", "ASSETS"].includes(message.type)) {
          const current = client.pending; client.pending = null; clearTimeout(current.timer); current.resolve(current.messages);
        }
      }
    });
  });
  const send = (client, request) => new Promise((resolve, reject) => {
    assert.equal(client.pending, null);
    const timer = setTimeout(() => reject(new Error("Fixed protocol case exceeded 10 seconds")), 10000);
    client.pending = { resolve, reject, timer, messages: [] }; client.worker.postMessage(request);
  });
  const fixture = (players, size = 5, terminal = false) => {
    const engine = new GameEngine({ playerCount: players, gridSize: size, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
    if (terminal) for (let index = 0; index < players; index++) assert.ok(engine.skipTurn().success);
    if (terminal) assert.equal(engine.gameOver, true);
    return { engine, state: serializeEngineState(engine) };
  };
  const scenarios = [
    { name: "greedy-2", players: 2, strategy: "greedy" },
    { name: "minimax-depth1-2", players: 2, strategy: "minimax" },
    { name: "mcts-fixed2-2", players: 2, strategy: "mcts" },
    { name: "neural-fixed1-2", players: 2, strategy: "neural-puct", modelId: neuralId },
    { name: "model-free-dqn-2", players: 2, strategy: "model-free", modelId: freeId },
    { name: "three-policy-v1", players: 3, size: 6, strategy: "three-player", modelId: "three-player-policy-v1" },
    { name: "hex-policy-v1", players: 4, strategy: "hex-player", modelId: "hex-player-policy-v1" },
    ...[3, 4, 5, 6].map(players => ({ name: `easy-${players}`, players, strategy: "multiplayer", modelId: "multiplayer-easy-v1" })),
    { name: "medium-3", players: 3, size: 6, strategy: "multiplayer", modelId: "multiplayer-medium-v1" },
    { name: "medium-6", players: 6, strategy: "multiplayer", modelId: "multiplayer-medium-v1" },
    { name: "hard-terminal-3", players: 3, terminal: true, strategy: "multiplayer", modelId: "multiplayer-hard-v1" },
    { name: "ultimate-terminal-4", players: 4, terminal: true, strategy: "multiplayer", modelId: "multiplayer-ultimate-v1" },
    { name: "unknown-model", players: 3, strategy: "multiplayer", modelId: "missing-model", error: true },
    { name: "unknown-strategy", players: 2, strategy: "missing-strategy", error: true },
  ];
  try {
    const original = await spawn("original"), candidate = await spawn("candidate");
    assert.equal(original.boot.canonicalGameEngine, false); assert.equal(original.boot.canonicalRestore, false);
    assert.equal(candidate.boot.canonicalGameEngine, true); assert.equal(candidate.boot.canonicalRestore, true);
    report.identities = { original: original.boot, candidate: candidate.boot };
    for (const players of [3, 4, 5, 6]) {
      const { state } = fixture(players), request = { type: "PROBE", id: players, state };
      const before = JSON.stringify(state), expected = await send(original, request), actual = await send(candidate, request);
      assert.deepEqual(actual, expected); assert.equal(JSON.stringify(state), before);
      probes.push({ players, nativeFourActionReplayAndCanonicalAreaExact: true, nativeSuperkoRejectionExact: true });
    }
    for (let index = 0; index < scenarios.length; index++) {
      const scenario = scenarios[index], { state, engine } = fixture(scenario.players, scenario.size ?? 5, scenario.terminal);
      const before = JSON.stringify(state), request = { type: "COMPUTE", requestId: 6100 + index, serializedState: state,
        aiPlayer: engine.currentPlayer, strategy: scenario.strategy, modelId: scenario.modelId, topN: 3, depth: 1,
        simulations: scenario.strategy === "neural-puct" ? 1 : 2, rolloutDepth: 2, seed: 17 };
      const expected = await send(original, request), actual = await send(candidate, request);
      // Search timing is intentionally excluded; fixed-budget moves and all
      // production protocol/model identity fields are compared exactly.
      const semantic = messages => messages.map(({ searchStats, ...message }) => searchStats ? { ...message,
        searchStats: Object.fromEntries(Object.entries(searchStats).filter(([name]) =>
          !["elapsedMs", "fallbackMs", "rootPreparationMs", "inferenceMs"].includes(name))) } : message);
      assert.deepEqual(semantic(actual), semantic(expected), scenario.name);
      for (const message of actual) {
        assert.equal(message.requestId, request.requestId); assert.equal(message.positionRevision, state.positionRevision);
        assert.equal(message.rulesVersion, state.rulesVersion); assert.equal(message.currentPlayer, state.currentPlayer);
      }
      const result = actual.at(-1);
      assert.equal(result.type, scenario.error ? "ERROR" : "RESULT");
      if (!scenario.error) {
        assert.equal(actual.filter(row => row.type === "READY").length, scenario.strategy === "multiplayer" ? 1 : 0);
        if (scenario.terminal) assert.deepEqual(result.moves, []);
        else { assert.ok(result.moves.length > 0); for (const move of result.moves) assert.ok(move.point === null || engine._evaluateMove(move.point).legal); }
      }
      assert.equal(JSON.stringify(state), before);
      rows.push({ name: scenario.name, exactSemanticReplies: true, replies: actual.map(row => row.type), inputUnchanged: true });
    }
    const oldAssets = (await send(original, { type: "ASSETS", id: 1 }))[0].data;
    const newAssets = (await send(candidate, { type: "ASSETS", id: 1 }))[0].data;
    assert.deepEqual(newAssets, oldAssets);
    for (const [path, hash] of Object.entries(newAssets)) assert.equal(sha(await readFile(path)), hash);
    assert.deepEqual(await hashes(), sourceHashes);
    report.assetHashes = newAssets;
    report.status = "PASS_TWO_CORE_IMPORT_NATIVE_WORKER_PROTOCOL";
    report.limits = ["Actual Node Workers and actual assets, not a browser/network/cache compatibility or latency result",
      "Hard/Ultimate exercise terminal routing/loading only; no timed nonterminal strength comparison",
      "No shared import normalization; multiplayer still has two GameEngine and two AIEngine URL identities"];
  } catch (error) {
    report.status = "FAIL_TWO_CORE_IMPORT_NATIVE_WORKER_PROTOCOL";
    report.failure = { name: error.name, message: error.message, stack: error.stack }; process.exitCode = 1;
  } finally {
    for (const client of Object.values(clients)) { if (client.pending) clearTimeout(client.pending.timer); await client.worker.terminate(); }
    report.finishedAt = new Date().toISOString(); report.workersTerminated = true;
    await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    console.log(JSON.stringify({ status: report.status, rows: rows.length, probes: probes.length, finishedAt: report.finishedAt, workersTerminated: true }));
  }
}
