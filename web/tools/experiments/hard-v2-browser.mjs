// Isolated frozen Hard V2 browser harness, derived from the existing topN5 harness.
// The actual AIWorker bytes are unchanged; only a loopback runtime route is adapted.
const statusElement = document.querySelector("#status"), reportElement = document.querySelector("#report");
const check = (condition, message) => { if (!condition) throw new Error(message); };
const TIERS = ["hard"], MODEL_ID = "multiplayer-hard-heuristic-deadline-v2-experiment", TOP_N = 5, BATCH_SIZE = 24;
const REQUEST_TIMEOUT_MS = 3000, REQUEST_BATCH_MS = 45000, HASH_TIMEOUT_MS = 6000, SAVE_TIMEOUT_MS = 4000;
const params = new URLSearchParams(location.search);
const initialBatch = name => {
  const value = params.get(`${name}Batch`); if (value === null) return 0;
  const parsed = Number(value); check(Number.isInteger(parsed) && parsed >= 0, `Invalid ${name}Batch`); return parsed;
};
const nextBatch = { resident: initialBatch("resident"), cold: initialBatch("cold") };
let active = false, requestSerial = 0, sessionSourceHashes = null, preparationIdentity = null;
let GameEngine, restoreState, serializeEngineState, deserializeEngineEdges;

const json = value => JSON.stringify(value, (_, entry) =>
  typeof entry === "number" && !Number.isFinite(entry) ? { numberSentinel: String(entry) } : entry);
const digest = async bytes => [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
  .map(value => value.toString(16).padStart(2, "0")).join("");
async function sourceSnapshot() {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), HASH_TIMEOUT_MS);
  try {
    const response = await fetch('/__hard_v2/sources', { cache: 'no-store', signal: controller.signal });
    check(response.ok, 'Missing isolated source catalogue');
    const descriptor = await response.json();
    check(descriptor.schema === 'lifeline-hard-v2-browser-source-catalogue-v1' && descriptor.modelId === MODEL_ID, 'Unexpected experiment source catalogue');
    check(typeof descriptor.identity === 'string' && descriptor.sources.length >= 30, 'Incomplete isolated source catalogue');
    if (preparationIdentity) check(preparationIdentity === descriptor.identity, 'Experiment identity changed');
    else preparationIdentity = descriptor.identity;
    const values = await Promise.all(descriptor.sources.map(async row => {
      const response = await fetch(row.url, { cache: 'no-store', signal: controller.signal });
      check(response.ok, `Missing isolated source: ${row.name}`);
      const bytes = await response.arrayBuffer(), hash = await digest(bytes);
      check(hash === row.sha256, `Frozen source mismatch: ${row.name}`);
      return { name: row.name, bytes, hash };
    }));
    return { hashes: Object.fromEntries(values.map(row => [row.name, row.hash])),
      fixtures: JSON.parse(new TextDecoder().decode(values.find(row => row.name === 'fixtures').bytes)) };
  } finally { clearTimeout(timer); controller.abort(); }
}
async function loadNativeEngine() {
  let timer;
  try {
    const [game, ai, protocol] = await Promise.race([
      Promise.all([import("/isolated/web/web前端/GameEngine.js"), import("/isolated/web/web前端/AIEngine.js"), import("/isolated/web/web前端/AIStateProtocol.js")]),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Native module loading exceeded 6000ms")), HASH_TIMEOUT_MS); }),
    ]);
    ({ GameEngine } = game); ({ restoreState } = ai); ({ serializeEngineState, deserializeEngineEdges } = protocol);
  } finally { clearTimeout(timer); }
}
function restore(state) {
  const engine = new GameEngine({ ...state, deferTerritoryUpdates: true });
  restoreState(engine, { ...state, grid: new Map(state.gridEntries), edges: deserializeEngineEdges(state, engine.activePlayers),
    historyHashes: new Set(state.historyHashes), resignedPlayers: new Set(state.resignedPlayers), cachedTerritories: engine.cachedTerritories });
  engine._isReplayingBatch = true;
  return engine;
}
function casesFor(fixtures, cold) {
  const cases = [];
  for (const count of [3, 4, 5, 6]) for (const size of [5, 9, 15]) {
    if (cold && size !== 15) continue;
    cases.push({ name: `initial-${count}-${size}`, state: serializeEngineState(new GameEngine({
      gridSize: size, playerCount: count, rulesVersion: "territory-v2", deferTerritoryUpdates: true })) });
  }
  for (const fixture of fixtures.filter(row => !cold || row.state.turnCount === 128))
    cases.push({ name: `complex-${fixture.state.playerCount}-${fixture.state.turnCount}`, state: fixture.state });
  for (const fixture of fixtures.filter(row => row.state.turnCount === 128)) {
    const engine = restore(fixture.state);
    for (let i = 0; i < engine.playerCount - 1 && !engine.gameOver; i++)
      check(engine.skipTurn().success, "Invalid terminal-threat fixture");
    if (!engine.gameOver) cases.push({ name: `terminal-threat-${engine.playerCount}-15`, state: serializeEngineState(engine) });
  }
  check(cases.length === (cold ? 12 : 28), "Original case pool changed; review the fixture protocol before continuing");
  check(new Set(cases.map(row => row.name)).size === cases.length, "Duplicate fixture name");
  return cases;
}
function updateButtons() {
  for (const [mode, batches] of [["resident", 2], ["cold", 1]]) {
    const button = document.querySelector(`#${mode}`), done = nextBatch[mode] >= batches;
    button.disabled = active || done;
    button.textContent = `${mode === "cold" ? "冷启动" : "常驻"} Worker：${done ? "所有批次已完成" : `运行第 ${nextBatch[mode] + 1}/${batches} 批（最多 24 请求）`}`;
  }
}
function validateIdentity(data, state, requestId, tier) {
  check(data.requestId === requestId, "Request identity mismatch");
  check(data.strategy === "multiplayer" && data.modelInfo?.id === MODEL_ID, "Model identity mismatch");
  check(data.currentPlayer === state.currentPlayer && data.positionRevision === state.positionRevision
    && data.rulesVersion === state.rulesVersion, "Stale position or rule identity");
}
function validateCandidates(state, moves) {
  check(Array.isArray(moves) && moves.length > 0 && moves.length <= TOP_N, "Invalid returned candidate count");
  const engine = restore(state), original = json(serializeEngineState(engine)), seen = new Set();
  for (const [index, move] of moves.entries()) {
    check(move && typeof move === "object", `Invalid candidate ${index}`);
    if (move.point === null) {
      check(move.type === "pass", `Malformed PASS at ${index}`);
      const passEngine = restore(state); check(passEngine.skipTurn().success, `Illegal PASS at ${index}`);
    } else {
      check(Array.isArray(move.point) && move.point.length === 2 && move.point.every(Number.isInteger), `Malformed point at ${index}`);
      check(move.type === undefined || move.type === "move", `Malformed placement type at ${index}`);
      check(engine._evaluateMove(move.point, state.currentPlayer).legal, `Illegal candidate ${index}`);
    }
    const identity = move.point === null ? "PASS" : move.point.join(",");
    check(!seen.has(identity), `Duplicate candidate ${index}: ${identity}`); seen.add(identity);
    check(json(serializeEngineState(engine)) === original, "Native candidate validation mutated source state");
  }
  return engine;
}

async function run(mode) {
  check(!active, "Another batch is running"); active = true; updateButtons();
  const started = performance.now(), deadline = started + REQUEST_BATCH_MS, coldWorkers = mode === "cold";
  const batchIndex = nextBatch[mode], rows = [], errors = [], longTasks = [], visibilityChanges = [];
  let worker = null, workerCreations = 0, sourceHashes = {}, endSourceHashes = {}, selected = [], poolRequests = 0;
  let failedRequest = null, pendingCandidateResult = null, budgetStopped = false, observer = null, complete = false, saved = false;
  const visibility = () => visibilityChanges.push({ atMs: performance.now() - started, state: document.visibilityState });
  document.addEventListener("visibilitychange", visibility); visibility();
  if (typeof PerformanceObserver === "function" && PerformanceObserver.supportedEntryTypes?.includes("longtask")) {
    observer = new PerformanceObserver(list => { for (const entry of list.getEntries()) longTasks.push({
      startMs: entry.startTime - started, durationMs: entry.duration }); });
    observer.observe({ entryTypes: ["longtask"] });
  }
  const terminate = () => { worker?.terminate(); worker = null; };
  const compute = (state, tier) => new Promise((resolve, reject) => {
    const requestId = ++requestSerial, requestStarted = performance.now(), modelId = MODEL_ID;
    let readyElapsedMs = null, settled = false, timer;
    const detail = { requestId, modelId, requestedTopN: TOP_N, startMs: requestStarted - started,
      visibilityStart: document.visibilityState, workerCreated: false, messages: [] };
    const finish = (error, value) => {
      if (settled) return; settled = true; clearTimeout(timer);
      if (worker) { worker.onmessage = null; worker.onerror = null; worker.onmessageerror = null; }
      if (error || coldWorkers) terminate();
      if (error) { failedRequest = { ...detail, elapsedMs: performance.now() - requestStarted, readyElapsedMs, error: error.message }; reject(error); }
      else resolve(value);
    };
    try {
      if (coldWorkers) terminate();
      if (!worker) {
        worker = new Worker(new URL("/isolated/web/web前端/AIWorker.js?v=hard-v2-frozen", location.href), { type: "module" });
        detail.workerCreated = true; detail.workerOrdinal = ++workerCreations;
      } else detail.workerOrdinal = workerCreations;
      timer = setTimeout(() => finish(new Error("Worker exceeded 3000ms request limit")), REQUEST_TIMEOUT_MS);
      worker.onmessage = ({ data }) => {
        const elapsedMs = performance.now() - requestStarted;
        try {
          check(data?.requestId === requestId, "Unexpected Worker request identity");
          detail.messages.push({ type: data.type, elapsedMs });
          if (data.type === "ERROR") throw new Error(data.message ?? "Worker returned ERROR");
          check(data.type === "READY" || data.type === "RESULT", "Unexpected Worker message");
          validateIdentity(data, state, requestId, tier);
          if (data.type === "READY") { check(readyElapsedMs === null, "Duplicate READY"); readyElapsedMs = elapsedMs; return; }
          check(readyElapsedMs !== null, "RESULT arrived without validated READY");
          finish(null, { data, elapsedMs, readyElapsedMs, diagnostic: { ...detail, visibilityEnd: document.visibilityState } });
        } catch (error) { finish(error); }
      };
      worker.onerror = event => finish(new Error(event.message || "Worker failed"));
      worker.onmessageerror = () => finish(new Error("Worker result could not be deserialized"));
      worker.postMessage({ type: "COMPUTE", requestId, serializedState: state, aiPlayer: state.currentPlayer,
        topN: TOP_N, strategy: "multiplayer", modelId });
    } catch (error) { finish(error); }
  });
  reportElement.textContent = "准备本批次与来源校验。";
  try {
    const snapshot = await sourceSnapshot(); sourceHashes = snapshot.hashes;
    if (sessionSourceHashes) check(json(sourceHashes) === json(sessionSourceHashes), "Sources changed since this page loaded a prior batch; reload the page");
    else sessionSourceHashes = sourceHashes;
    // Load engine classes only after the first source snapshot; future batches
    // reject source changes rather than silently reusing older module instances.
    await loadNativeEngine();
    const cases = casesFor(snapshot.fixtures, coldWorkers);
    const requests = cases.flatMap(entry => TIERS.map(tier => ({ ...entry, tier })));
    poolRequests = requests.length; selected = requests.slice(batchIndex * BATCH_SIZE, (batchIndex + 1) * BATCH_SIZE);
    check(selected.length > 0, "No requests in this batch");
    for (const entry of selected) {
      if (performance.now() + REQUEST_TIMEOUT_MS > deadline) { budgetStopped = true; break; }
      statusElement.textContent = `${coldWorkers ? "冷启动" : "常驻"}第 ${batchIndex + 1} 批：${rows.length + 1}/${selected.length}，${entry.name} / ${entry.tier}`;
      const input = json(entry.state), result = await compute(entry.state, entry.tier);
      pendingCandidateResult = { case: entry.name, tier: entry.tier, result: structuredClone(result.data),
        elapsedMs: result.elapsedMs, readyElapsedMs: result.readyElapsedMs };
      const validationStarted = performance.now(), engine = validateCandidates(entry.state, result.data.moves);
      check(json(entry.state) === input, "Request input mutated");
      rows.push({ case: entry.name, tier: entry.tier, playerCount: engine.playerCount, gridSize: engine.gridSize, turn: engine.turnCount,
        requestId: result.data.requestId, modelId: result.data.modelInfo.id, rulesVersion: result.data.rulesVersion,
        positionRevision: result.data.positionRevision, currentPlayer: result.data.currentPlayer,
        requestedTopN: TOP_N, returnedCount: result.data.moves.length, moves: structuredClone(result.data.moves),
        move: result.data.moves[0].point, allCandidatesLegal: true, allCandidatesUnique: true,
        elapsedMs: result.elapsedMs, readyElapsedMs: result.readyElapsedMs, validationMs: performance.now() - validationStarted,
        stats: result.data.searchStats ?? null, diagnostic: result.diagnostic });
      pendingCandidateResult = null;
      reportElement.textContent = json({ completed: rows.length, expected: selected.length, case: entry.name, tier: entry.tier,
        elapsedMs: result.elapsedMs, returnedCount: result.data.moves.length });
    }
    complete = rows.length === selected.length;
  } catch (error) { errors.push(error.message); }
  finally {
    terminate(); observer?.disconnect(); document.removeEventListener("visibilitychange", visibility);
    try { endSourceHashes = (await sourceSnapshot()).hashes; }
    catch (error) { errors.push(`End source check failed: ${error.message}`); }
    const sourceHashesUnchanged = Object.keys(sourceHashes).length > 0 && json(sourceHashes) === json(endSourceHashes);
    if (!sourceHashesUnchanged) errors.push("Source or fixture changed during the batch");
    const correctnessComplete = complete && errors.length === 0 && sourceHashesUnchanged;
    const underOneSecond = correctnessComplete && rows.length > 0 && rows.every(row => row.elapsedMs < 1000);
    const receipt = { schema: "lifeline-hard-v2-browser-v1", harnessVersion: 1, preparationIdentity, modelId: MODEL_ID, requestedTopN: TOP_N,
      status: !sourceHashesUnchanged ? "FAIL_SOURCE_CHANGED_OR_UNVERIFIED"
        : !correctnessComplete ? (errors.length ? "FAIL_LEGALITY_OR_IDENTITY" : "INCOMPLETE_BATCH")
        : underOneSecond ? "PASS_LEGALITY_AND_UNDER_1000MS" : "PASS_LEGALITY_LATENCY_OVER_1000MS",
      legalityStatus: !sourceHashesUnchanged ? "NOT_ACCEPTED_SOURCE_MISMATCH" : correctnessComplete ? "PASS_COMPLETE" : errors.length ? "FAIL" : "INCOMPLETE",
      latencyStatus: !correctnessComplete ? "NOT_EVALUATED_INCOMPLETE" : underOneSecond ? "PASS_ALL_UNDER_1000MS" : "FAIL_SOME_AT_OR_OVER_1000MS",
      timestamp: new Date().toISOString(), userAgent: navigator.userAgent, tiers: TIERS, coldWorkers, mode, batchIndex,
      casePoolCount: coldWorkers ? 12 : 28, poolRequests, batchSize: BATCH_SIZE, expectedRequests: selected.length,
      plannedRequests: selected.map(entry => ({ case: entry.name, tier: entry.tier })), completedRequests: rows.length,
      fullPoolComplete: false, scope: "This receipt covers only the named batch; combine every batch before claiming full-pool coverage.",
      sourceHashes, endSourceHashes, sourceHashesUnchanged, rows, errors, underOneSecond,
      maximumMs: Math.max(0, ...rows.map(row => row.elapsedMs)), overOneSecondCount: rows.filter(row => row.elapsedMs >= 1000).length,
      workerCreations, allWorkersTerminated: worker === null, budgetStopped, elapsedBeforeSaveMs: performance.now() - started,
      limits: { requestTimeoutMs: REQUEST_TIMEOUT_MS, requestBatchMs: REQUEST_BATCH_MS, hashTimeoutMs: HASH_TIMEOUT_MS, saveTimeoutMs: SAVE_TIMEOUT_MS },
      diagnostic: { failedRequest, candidateValidationFailure: pendingCandidateResult, longTasks, visibilityChanges,
        firstResidentRequestIncludesWorkerCreation: true },
      limitation: "Unchanged real AIWorker bytes with the isolated frozen Hard V2 runtime shim and requested topN5; not a production route or full interactive game. Result timing ends on receipt of the entire array; native validation is measured separately. Cold means a new Worker, not a flushed browser/network cache. Fewer than five candidates is recorded faithfully. No universal hardware/state or playing-strength claim." };
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), SAVE_TIMEOUT_MS);
    try {
      const response = await fetch("/__hard_v2/report", { method: "POST", body: json(receipt), signal: controller.signal });
      check(response.ok && (await response.json()).saved === true, "Local receipt was not accepted"); saved = true;
    } catch (error) { statusElement.textContent = `本地报告保存失败：${error.message}`; }
    finally { clearTimeout(timer); controller.abort(); }
    // Failed/incomplete batches keep their position so the user can retry;
    // every click generates a distinct receipt, preserving earlier evidence.
    if (correctnessComplete && saved) nextBatch[mode]++;
    if (saved) statusElement.textContent = correctnessComplete
      ? `合法性与身份验证完成；${underOneSecond ? "全部请求小于 1 秒" : `${receipt.overOneSecondCount} 个请求达到或超过 1 秒`}。报告已保存。`
      : `${budgetStopped ? "本批达到时间预算，尚未完成" : "验证未通过"}。已保留 ${rows.length} 条结果及失败信息。`;
    reportElement.textContent = saved ? JSON.stringify({ ...receipt, sourceHashes: "完整起止哈希已随报告保存", endSourceHashes: "完整起止哈希已随报告保存",
      rows: `${rows.length} 条完整候选结果`, savedLocally: true }, null, 2) : JSON.stringify(receipt, null, 2);
    // Preserve the full in-page result if the local saving endpoint fails.
    window.hardV2BrowserLastReceipt = receipt;
    active = false; updateButtons();
  }
}
document.querySelector("#resident").onclick = () => run("resident");
document.querySelector("#cold").onclick = () => run("cold");
updateButtons();
