const round = value => Math.round(value * 100) / 100;
const measure = callback => {
  const started = performance.now();
  const value = callback();
  return { value, ms: round(performance.now() - started) };
};

async function createMeasuredWorker() {
  const url = new URL("./player-feedback-startup-worker-20261112.mjs", import.meta.url);
  if (typeof globalThis.Worker === "function") return new Worker(url, { type: "module" });
  const { Worker: NodeWorker } = await import("node:worker_threads");
  const adapter = `const { parentPort, workerData } = require("node:worker_threads");
    globalThis.self = { postMessage: data => parentPort.postMessage(data) };
    parentPort.on("message", data => self.onmessage({ data }));
    import(workerData).catch(error => { throw error; });`;
  const native = new NodeWorker(adapter, { eval: true, workerData: url.href });
  const worker = { postMessage: message => native.postMessage(message), terminate: () => native.terminate() };
  native.on("message", data => worker.onmessage?.({ data }));
  native.on("error", error => worker.onerror?.(error));
  return worker;
}

export async function measurePlayerFeedbackStartup({ budgetMs = 3000, onProgress = () => {} } = {}) {
  const loadStarted = performance.now();
  const [engineModule, , compiler, presets, protocol, codec, search, controllerModule] = await Promise.all([
    import("../GameEngine.js"), import("../TopologyGameEngine.js"), import("../BoardCompiler.js"),
    import("../BoardPresets.js"), import("../AIStateProtocol.js"), import("../TopologyStateCodec.js"),
    import("../TopologySearchAI.js"), import("../GameController.js"),
  ]);
  const hostModuleLoadMs = round(performance.now() - loadStarted);
  const { GameEngine } = engineModule;
  const rows = [];
  let sequence = 0;
  for (const gridSize of [5, 15]) {
    const workerStarted = performance.now();
    const worker = await createMeasuredWorker();
    let watchdog;
    try {
      const loaded = await new Promise((resolve, reject) => {
        watchdog = setTimeout(() => reject(new Error("Benchmark Worker module load timed out.")), 15000);
        worker.onerror = reject;
        worker.onmessage = event => { if (event.data.type === "BENCHMARK_LOADED") resolve(event.data); };
      });
      clearTimeout(watchdog);
      const workerStartupMs = round(performance.now() - workerStarted);
      for (const pass of ["first-worker-request", "warm-worker-request"]) {
        const label = `torus-${gridSize}-${pass}`;
        onProgress(label);
        const definition = measure(() => presets.createTorusBoardDefinition({ gridSize }));
        const compiled = measure(() => compiler.compileBoard(definition.value));
        if (!compiled.value.ok) throw new Error(JSON.stringify(compiled.value.errors));
        const initialized = measure(() => new GameEngine({ compiledBoard: compiled.value.value,
          playerCount: 2, rulesVersion: "surface-v1", deferTerritoryUpdates: false }));
        const engine = initialized.value;
        const serialized = measure(() => protocol.serializeEngineState(engine));
        const decoded = measure(() => codec.decodeTopologyState(serialized.value.topologyState));
        const restored = measure(() => engine.restoreTopologyState(serialized.value.topologyState));
        const searched = measure(() => search.searchTopologyMoves(engine, {
          aiPlayer: engine.currentPlayer, maxDepth: 3, topN: 1, timeLimitMs: budgetMs,
        }));
        const requestId = ++sequence;
        const request = protocol.captureWorkerRequest(engine, requestId);
        const sentAt = performance.now();
        let firstReadyMs = null, firstProgressMs = null, postMessageMs;
        const result = await new Promise((resolve, reject) => {
          watchdog = setTimeout(() => reject(new Error(`${label}: actual Worker result timed out.`)), 15000);
          worker.onerror = reject;
          worker.onmessage = event => {
            const message = event.data;
            if (message.requestId !== requestId) return;
            if (message.type === "READY") firstReadyMs ??= round(performance.now() - sentAt);
            if (message.type === "PROGRESS") firstProgressMs ??= round(performance.now() - sentAt);
            if (message.type === "ERROR") reject(new Error(message.message));
            if (message.type === "RESULT") resolve(message);
          };
          const posted = measure(() => worker.postMessage({ type: "COMPUTE", requestId,
            serializedState: serialized.value, aiPlayer: engine.currentPlayer,
            strategy: "topology-generic", depth: 3, topN: 1, timeLimitMs: budgetMs }));
          postMessageMs = posted.ms;
        });
        const roundTripMs = round(performance.now() - sentAt);
        clearTimeout(watchdog);
        if (!protocol.isWorkerResultForRequest(engine, request, result)) throw new Error(`${label}: stale Worker result`);
        const move = result.moves?.[0];
        if (!move) throw new Error(`${label}: no verified action within budget`);
        const controller = Object.assign(Object.create(controllerModule.GameController.prototype), {
          engine, renderer: { render() {} }, _engineEpoch: 0,
          _syncCanvasInteractivity() {}, _emitStateChange() {}, _scheduleTerritoryRefresh() {}, _emitActionFeedback() {},
        });
        const submitted = measure(() => move.type === "pass" ? engine.skipTurn() : controller._applyMove(move.vertexId ?? move.point));
        if (!submitted.value.success) throw new Error(`${label}: result submission failed`);
        rows.push({ label, gridSize, samples: engine.validPositions.length, budgetMs, requestedDepth: 3,
          definitionMs: definition.ms, compileMs: compiled.ms, engineInitializeMs: initialized.ms,
          modelInitializeMs: 0, modelRoute: "topology-generic-untrained",
          serializeMs: serialized.ms, serializedBytes: new TextEncoder().encode(JSON.stringify(serialized.value)).length,
          decodeValidateMs: decoded.ms, restoreValidateMs: restored.ms,
          isolatedSearchMs: searched.ms, workerStartupMs: pass === "first-worker-request" ? workerStartupMs : 0,
          workerModuleLoadMs: pass === "first-worker-request" ? round(loaded.moduleLoadMs) : 0,
          postMessageMs, firstReadyMs, firstProgressMs, workerRoundTripMs: roundTripMs,
          workerComputeMs: round(result.benchmarkComputeElapsedMs), resultSubmitMs: submitted.ms,
          completedDepth: result.searchInfo?.completedDepth, fallbackReason: result.searchInfo?.fallbackReason,
          workerReportedSearchMs: result.searchInfo?.elapsedMs });
      }
    } finally { clearTimeout(watchdog); await worker.terminate(); }
  }
  return { status: "PASS", runtime: typeof process === "object" && process.versions?.node
    ? `Node ${process.version} ${process.platform}` : navigator.userAgent,
    hostModuleLoadMs, rows,
    scope: "Two-player torus openings. Isolated stage probes and actual module Worker round trips. First/warm Worker reuse is measured separately. Browser HTTP cache, Canvas paint, neural model loading, player failures and universal latency require separate acceptance." };
}

if (typeof process === "object" && process.versions?.node) {
  const budget = process.argv.find(value => value.startsWith("--budget-ms="));
  console.log(JSON.stringify(await measurePlayerFeedbackStartup({ budgetMs: budget ? Number(budget.split("=")[1]) : 3000 }), null, 2));
}
