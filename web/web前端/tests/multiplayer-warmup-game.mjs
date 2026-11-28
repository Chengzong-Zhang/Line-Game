// Instrument the unchanged application entry. No synthetic COMPUTE or WARMUP,
// no altered game choices, worker messages, deadlines or search budgets.
const check = (value, message) => { if (!value) throw new Error(message); };
const count = document.querySelector('#warmup-count'), output = document.querySelector('#warmup-report');
const saveButton = document.querySelector('#warmup-save');
const nativeWorker = globalThis.Worker, workers = [], rows = [], errors = [];
const sourceNames = ['main.js', 'OnlineApp.js', 'LocalAIModes.js', 'LocalPlayerSetup.js', 'LocalGameSession.js',
  'AIWorker.js', 'MultiplayerAIWarmup.js', 'GameEngine.js', 'AIEngine.js', 'AIStateProtocol.js',
  'MultiplayerRuntime.js', 'MultiplayerModel.js', 'MultiplayerSearch.js', 'MultiplayerRollout.js',
  'ThreePlayerRuntime.js', 'ThreePlayerModels.js', 'ThreePlayerSearchOptions.js', 'ThreePlayerSearchAI.js',
  'ThreePlayerAI.js', 'HexPlayerAI.js', 'ResearchAI.js', 'assets/research-ai/three-player-policy-v1.json',
  'assets/research-ai/three-player-search-v4-round12.json', 'assets/research-ai/hex-player-policy-v1.json',
  'assets/research-ai/multiplayer-v1/manifest.json', 'assets/research-ai/multiplayer-v1/multiplayer-ultimate-v1.f32',
  'tests/multiplayer-warmup-game.html', 'tests/multiplayer-warmup-game.mjs'];
const digest = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
  .map(byte => byte.toString(16).padStart(2, '0')).join('');
async function snapshot() {
  const signal = AbortSignal.timeout(8000);
  return Object.fromEntries(await Promise.all(sourceNames.map(async name => {
    const response = await fetch(new URL('../' + name, import.meta.url), { cache: 'no-store', signal });
    check(response.ok, 'Missing source ' + name);
    return [name, await digest(await response.arrayBuffer())];
  })));
}
const sourceHashes = await snapshot();
const update = () => {
  count.textContent = `${workers.length} Worker / ${workers.reduce((n, worker) => n + worker.warmups.length, 0)} 预热 / ${rows.filter(row => row.result).length} 结果`;
  saveButton.disabled = !rows.length || rows.some(row => !row.result && !row.error);
};
globalThis.Worker = class ObservedWorker extends nativeWorker {
  constructor(url, options) {
    super(url, options);
    if (new URL(url, location.href).pathname.split('/').at(-1) !== 'AIWorker.js') return;
    const record = { id: workers.length + 1, createdMs: performance.now(), url: String(url), warmups: [],
      messages: [], terminatedMs: null };
    this.diagnosticRecord = record; workers.push(record);
    this.addEventListener('message', event => {
      const now = performance.now(), data = event.data;
      record.messages.push({ type: data.type, requestId: data.requestId ?? null, atMs: now });
      if (data.type === 'WARMUP_FAILED') errors.push({ workerId: record.id, type: 'WARMUP_FAILED', atMs: now });
      const row = rows.findLast(item => item.workerId === record.id && item.request.requestId === data.requestId);
      if (row && data.type === 'READY') { row.readyMs = now - row.sentMs; row.ready = structuredClone(data); }
      if (row && data.type === 'RESULT') { row.elapsedMs = now - row.sentMs; row.result = structuredClone(data); }
      if (row && data.type === 'ERROR') { row.elapsedMs = now - row.sentMs; row.error = structuredClone(data); }
      update();
    });
    this.addEventListener('error', event => { errors.push({ workerId: record.id, type: 'WORKER_ERROR', message: event.message }); update(); });
    update();
  }
  postMessage(message, ...transfer) {
    const record = this.diagnosticRecord;
    if (record && message.type === 'WARMUP') record.warmups.push({ atMs: performance.now(), message: structuredClone(message) });
    if (record && message.type === 'COMPUTE') rows.push({ workerId: record.id, request: structuredClone(message), sentMs: performance.now() });
    const result = super.postMessage(message, ...transfer); if (record) update(); return result;
  }
  terminate() {
    if (this.diagnosticRecord) this.diagnosticRecord.terminatedMs = performance.now();
    return super.terminate();
  }
};
await import('../main.js?v=20261022-multiplayer1');

saveButton.addEventListener('click', async () => {
  saveButton.disabled = true;
  try {
    check(rows.length > 0 && rows.every(row => row.result && !row.error), 'Missing or failed formal result');
    check(errors.length === 0, 'Worker failure recorded');
    // Native validation runs only after gameplay timing is over.
    const [{ GameEngine }, { restoreState }, { deserializeEngineEdges, serializeEngineState }] = await Promise.all([
      import('../GameEngine.js'), import('../AIEngine.js'), import('../AIStateProtocol.js')]);
    const validated = [];
    for (const row of rows) {
      const request = row.request, state = request.serializedState, result = row.result;
      check(request.strategy === 'multiplayer' && request.topN === 5, 'Expected actual multiplayer topN5 request');
      check(row.ready && row.readyMs <= row.elapsedMs, 'Missing READY handshake');
      for (const response of [row.ready, result]) {
        for (const key of ['requestId', 'strategy', 'modelId']) {
          const actual = key === 'modelId' ? response.modelInfo?.id : response[key];
          check(actual === request[key], 'Response identity ' + key);
        }
        for (const key of ['currentPlayer', 'positionRevision', 'rulesVersion']) check(response[key] === state[key], 'State identity ' + key);
      }
      const worker = workers.find(item => item.id === row.workerId);
      const warm = worker.warmups.find(item => item.atMs < row.sentMs && item.message.modelId === request.modelId
        && ['playerCount', 'gridSize', 'boardShape', 'rulesVersion'].every(key => item.message.context[key] === state[key]));
      check(warm, 'No matching earlier WARMUP on the same Worker');
      check(Object.keys(warm.message.context).sort().join(',') === 'boardShape,gridSize,playerCount,rulesVersion', 'Warmup sent game state');
      const restore = () => {
        const engine = new GameEngine({ ...state, deferTerritoryUpdates: true });
        restoreState(engine, { ...state, grid: new Map(state.gridEntries), edges: deserializeEngineEdges(state, engine.activePlayers),
          historyHashes: new Set(state.historyHashes), resignedPlayers: new Set(state.resignedPlayers), cachedTerritories: engine.cachedTerritories });
        engine._isReplayingBatch = true;
        check(JSON.stringify(serializeEngineState(engine)) === JSON.stringify(state), 'Restored state mismatch'); return engine;
      };
      check(Array.isArray(result.moves) && result.moves.length > 0 && result.moves.length <= 5, 'Candidate count');
      const seen = new Set();
      for (const move of result.moves) {
        const key = JSON.stringify(move.point); check(!seen.has(key), 'Duplicate candidate'); seen.add(key);
        const engine = restore();
        if (move.point === null) check(move.type === 'pass' && engine.skipTurn().success, 'Invalid PASS');
        else check(Array.isArray(move.point) && move.point.length === 2 && move.point.every(Number.isInteger)
          && engine.playMove(move.point).success, 'Illegal candidate');
      }
      validated.push({ workerId: worker.id, requestId: request.requestId, modelId: request.modelId, players: state.playerCount,
        gridSize: state.gridSize, turnCount: state.turnCount, warmupLeadMs: row.sentMs - warm.atMs,
        readyMs: row.readyMs, elapsedMs: row.elapsedMs, candidates: result.moves.length, samePrewarmedWorker: true, nativeLegal: true });
    }
    const endSourceHashes = await snapshot();
    check(JSON.stringify(sourceHashes) === JSON.stringify(endSourceHashes), 'Source changed during interactive test');
    const report = { schema: 'lifeline-multiplayer-browser-v1', harness: 'multiplayer-warmup-game-v1',
      status: 'PASS_INTERACTIVE_PREWARMED_WORKER_IDENTITY_AND_NATIVE_CANDIDATES', timestamp: new Date().toISOString(),
      sourceHashes, endSourceHashes, userAgent: navigator.userAgent, workers, rows, validated, errors,
      limits: ['Actual UI-generated messages; no synthetic search requests. Does not prove every returned move was applied by the UI.',
        'Timing ends when the Worker result is received, before the app applies it. Instrumentation adds overhead.',
        'Same Worker prewarm is verified; resource completion before COMPUTE is not acknowledged by this protocol.',
        'Source hashing populates HTTP cache. This is not a fresh-network-cache test or a universal one-second guarantee.'] };
    const response = await fetch('/__multiplayer/report', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report), signal: AbortSignal.timeout(5000) });
    check(response.ok && (await response.json()).saved, 'Report save failed');
    output.textContent = JSON.stringify({ status: report.status, requests: validated.length, validated, saved: true }, null, 2);
  } catch (error) { output.textContent = '核验失败：' + error.message; }
  finally { update(); }
});
