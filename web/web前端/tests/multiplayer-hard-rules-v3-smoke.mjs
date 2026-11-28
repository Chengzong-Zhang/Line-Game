import { GameEngine } from '../GameEngine.js';
import { saveState, restoreState } from '../AIEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { createLocalAIWorker, localAIWorkerRoute } from '../LocalAIWorkerFactory.js';

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const profile = { strategy: 'multiplayer', modelId: 'multiplayer-hard-v1' };
const cases = [3, 4, 5, 6].map(playerCount => ({ playerCount, gridSize: 5,
  boardShape: playerCount === 3 ? 'triangle' : 'hexagon', rulesVersion: 'territory-v3' }));
cases.push({ ...cases[3], rulesVersion: 'territory-v2' });
const output = document.querySelector('#result'), status = document.querySelector('#status');
const button = document.querySelector('#run');
const visibility = [{ state: document.visibilityState, at: performance.now() }];
document.addEventListener('visibilitychange', () => visibility.push({ state: document.visibilityState, at: performance.now() }));
let activeWorker = null, started = false;
window.addEventListener('pagehide', () => activeWorker?.terminate());
const digest = async value => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))]
  .map(byte => byte.toString(16).padStart(2, '0')).join('');
function display(report) {
  window.__hardDualRulesSmoke = report;
  output.textContent = JSON.stringify(report, null, 2);
}
async function compute(ctx, requestId) {
  const engine = new GameEngine({ ...ctx, deferTerritoryUpdates: true });
  const state = serializeEngineState(engine), stateText = JSON.stringify(state);
  const route = localAIWorkerRoute(ctx, [profile]);
  assert(route.kind === 'native-hard-bundle', 'Application factory did not select the actual Hard bundle');
  const began = performance.now(), messageTypes = [];
  const worker = activeWorker = createLocalAIWorker(ctx, [profile]);
  let timer;
  try {
    const reply = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(`Worker request ${requestId} exceeded the 5-second failure timeout`)), 5000);
      worker.onerror = event => reject(new Error(event.message || 'Worker load failed'));
      worker.onmessage = ({ data }) => {
        if (data.requestId !== requestId) return;
        messageTypes.push(data.type);
        if (data.type === 'ERROR') reject(new Error(data.message || 'Worker returned ERROR'));
        else if (data.type === 'RESULT') resolve(data);
      };
      worker.postMessage({ type: 'COMPUTE', ...profile, requestId, serializedState: state,
        aiPlayer: state.currentPlayer, topN: 1 });
    });
    const observedMs = performance.now() - began;
    assert(JSON.stringify(messageTypes) === JSON.stringify(['READY', 'RESULT']), 'Expected exactly one READY and RESULT');
    assert(reply.rulesVersion === ctx.rulesVersion, 'Worker changed the requested territory rules');
    assert(reply.currentPlayer === state.currentPlayer && reply.positionRevision === state.positionRevision, 'Worker state identity mismatch');
    assert(reply.strategy === profile.strategy && reply.modelInfo?.id === profile.modelId, 'Worker AI identity mismatch');
    assert(reply.modelInfo.implementationId === 'multiplayer-hard-cut-resilience-v1', 'Unexpected Hard implementation');
    assert(reply.modelInfo.terminalEvaluation === `native-${ctx.rulesVersion}`, 'Terminal metadata does not match actual rules');
    assert(reply.modelInfo.compatibility.includes(ctx.rulesVersion), 'Compatibility metadata does not match actual rules');
    assert(reply.modelInfo.strengthPreservationClaim === false, 'Unproven strength claim changed');
    assert(reply.startupStats?.formalDispatchCount === 1, 'Duplicate formal Worker dispatch');
    assert(Array.isArray(reply.moves) && reply.moves.length === 1, 'Expected one nonempty requested move');
    for (const move of reply.moves) {
      const trial = new GameEngine({ ...ctx, deferTerritoryUpdates: true });
      restoreState(trial, saveState(engine)); trial._isReplayingBatch = true;
      const applied = move.point === null ? trial.skipTurn() : trial.playMove(move.point);
      assert(applied.success, 'Returned move failed independent native legality validation');
    }
    assert(JSON.stringify(serializeEngineState(engine)) === stateText, 'Validation changed source position');
    return { requestId, ...ctx, route: route.kind, workerUrl: route.url.href, workerIdentity: route.identity,
      stateSha256: await digest(stateText), messageTypes, nativeLegal: true, observedMs,
      moves: reply.moves, modelInfo: reply.modelInfo, searchStats: reply.searchStats, startupStats: reply.startupStats };
  } finally {
    clearTimeout(timer); worker.terminate(); if (activeWorker === worker) activeWorker = null;
  }
}
button.addEventListener('click', async () => {
  if (started) return; started = true; button.disabled = true;
  let catalogue;
  const report = { schema: 'lifeline-hard-rules-browser-v1', status: 'RUNNING',
    preparationIdentity: null, bundleSha256: null, rows: [], visibility,
    userAgent: navigator.userAgent, timeOrigin: performance.timeOrigin, timingClaim: false,
    limits: ['Five opening positions in one browser: actual application loading, rule echo and native move legality only.',
      'No large-board, playing-strength, all-device or universal subsecond claim; observed times are diagnostics.'] };
  try {
    const response = await fetch('/__hard_rules/catalogue', { cache: 'no-store' });
    assert(response.ok, 'Frozen source catalogue unavailable'); catalogue = await response.json();
    assert(typeof catalogue.identity === 'string' && /^[a-f0-9]{64}$/.test(catalogue.bundleSha256), 'Invalid frozen source identity');
    report.preparationIdentity = catalogue.identity; report.bundleSha256 = catalogue.bundleSha256;
    for (const [index, ctx] of cases.entries()) {
      status.textContent = `正在检查 ${index + 1} / ${cases.length}：${ctx.playerCount} 人，${ctx.rulesVersion}`;
      report.rows.push(await compute(ctx, index + 1)); display(report);
    }
    assert(report.rows[3].workerIdentity !== report.rows[4].workerIdentity, 'V3 to V2 switch did not change worker identity');
    const final = await fetch('/__hard_rules/catalogue', { cache: 'no-store' });
    assert(final.ok, 'Final source catalogue unavailable');
    const after = await final.json();
    assert(after.identity === catalogue.identity && after.bundleSha256 === catalogue.bundleSha256, 'Frozen source identity changed during requests');
    report.status = 'PASS_HARD_DUAL_RULES_BROWSER_SMOKE';
  } catch (error) {
    report.status = 'FAIL_HARD_DUAL_RULES_BROWSER_SMOKE';
    report.error = { name: error.name, message: error.message };
  }
  display(report);
  try {
    const saved = await fetch('/__hard_rules/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(report) });
    assert(saved.ok, `Report persistence failed: ${saved.status}`);
    status.textContent = `${report.status}；已保存回执。`;
  } catch (error) {
    status.textContent = `${report.status}；回执保存失败：${error.message}`;
    output.textContent += `\n\nReport persistence error: ${error.message}`;
  }
});
