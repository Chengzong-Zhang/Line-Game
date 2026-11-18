// Isolated experimental host. No product AI profiles or product storage keys.
import { LAB_CONFIG } from './config.mjs';
import { GameEngine } from '../../web前端/GameEngine.js';
import { GameController } from '../../web前端/GameController.js';
import { serializeEngineState, captureWorkerRequest, isWorkerResultForRequest } from '../../web前端/AIStateProtocol.js';
import { applyTimedLabAction } from './transaction.mjs';

const $ = id => document.getElementById(id);
const now = () => performance.now();
const digest = async value => [...new Uint8Array(await crypto.subtle.digest('SHA-256',
  new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value))))]
  .map(x => x.toString(16).padStart(2, '0')).join('');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const equivalent = (a, b) => same(canonical(a), canonical(b));
const check = (ok, message) => { if (!ok) throw new Error(message); };
const SETTINGS = LAB_CONFIG.settings;
const STORAGE = `${LAB_CONFIG.storagePrefix ?? 'lifeline-relation-play-lab-v1'}:${LAB_CONFIG.candidateSha256}`;
const FORMAT = LAB_CONFIG.sessionFormat ?? 'lifeline-relation-play-session-v1';
const MAX_ACTIONS = 2000;
let controller = null, actions = [], human = 'BLACK', gameId = null;
let paused = true, ready = false, offlineError = false, operating = false, restoring = false, settling = false;
let generation = 0, sequence = 0, current = null, queued = false, pendingTrigger = null;
let turnBudget = null, saveFailed = false, closing = false, hardFault = false;

const message = text => { $('message').textContent = text; };
const isHumanTurn = () => Boolean(gameId && controller && !controller.engine.gameOver
  && controller.engine.currentPlayer === human);
const canHumanAct = () => ready && !hardFault && !paused && !operating && !current && !settling && isHumanTurn();

function render() {
  if (!controller) return;
  const engine = controller.engine, state = controller.getGameState();
  $('score').textContent = `${state.scores.BLACK ?? 0} : ${state.scores.WHITE ?? 0}`;
  $('seat-label').textContent = gameId ? (human === 'BLACK' ? '你执先手 · 左侧比分是你' : '你执后手 · 右侧比分是你') : '请选择先后手，开始一局。';
  $('save-status').textContent = !gameId ? '' : saveFailed ? '当前棋局未保存，请导出备份。' : '棋局已保存在本机';
  let status = hardFault ? '棋局恢复失败，已锁定。请重新加载；原有存档未更改。'
    : !ready ? offlineError ? '离线资源尚未就绪' : '正在核对离线资源…' : !gameId ? '选择先后手，开始一局。'
    : operating ? '正在核对棋局…' : engine.gameOver
      ? engine.getWinner() === 'DRAW' ? '对局结束 · 平局' : engine.getWinner() === human ? '对局结束 · 你赢了' : '对局结束 · 实验AI获胜'
      : paused ? '对局已暂停' : current || settling ? '实验AI正在思考…' : isHumanTurn() ? '轮到你落子' : '准备实验AI的回合…';
  $('status').textContent = status;
  const locked = !canHumanAct();
  if (controller.readOnlyMode !== locked) controller.setReadOnlyMode(locked);
  $('new-game').disabled = !ready || operating || hardFault;
  $('seat').disabled = !ready || operating || hardFault;
  $('pass').disabled = !canHumanAct();
  $('undo').disabled = !ready || operating || hardFault || !actions.some(a => a.actor === human);
  $('pause').disabled = !gameId || paused || operating || hardFault || engine.gameOver;
  $('resume').disabled = !ready || !gameId || !paused || operating || hardFault || engine.gameOver;
  $('export').disabled = !gameId || operating || hardFault;
  $('import').disabled = !ready || operating || hardFault;
}

function cancel() {
  generation++;
  clearBudget();
  if (current) { clearTimeout(current.timer); current.worker?.terminate(); current = null; }
  settling = false;
}
function stop(text) { cancel(); paused = true; pendingTrigger = null; message(text); render(); }

function bodyFor(records = actions, id = gameId, finalState = serializeEngineState(controller.engine)) {
  return { format: FORMAT, candidateSha256: LAB_CONFIG.candidateSha256,
    candidateIdentity: LAB_CONFIG.candidateIdentity, settings: SETTINGS,
    gameId: id, humanSeat: human, finalState, actions: records.map(a => ({ ...a, point: a.point ? [...a.point] : null,
      ...(a.ai ? { ai: { ...a.ai } } : {}) })) };
}
function persist() {
  if (!gameId || closing || hardFault) return false;
  // One synchronous replacement: no async hash tail or second recovery key.
  // Loading verifies every native action and the complete final rule state.
  try { localStorage.setItem(STORAGE, JSON.stringify({ body: bodyFor() })); saveFailed = false; return true; }
  catch { saveFailed = true; message('自动保存失败，请用“导出棋局”保存后再离开。'); return false; }
}

function onFeedback(feedback) {
  if (restoring || !gameId) return;
  if (!feedback.success) {
    if (feedback.reason !== 'MISS' && feedback.reason !== 'READ_ONLY') message('这里暂时不能落子，请选择其他位置。');
    return;
  }
  if (!['move', 'skip'].includes(feedback.type)) { stop('收到不支持的动作，已暂停。'); return; }
  const row = { actor: feedback.player, type: feedback.type, point: feedback.type === 'move' ? [...feedback.point] : null };
  actions.push(row);
  persist();
  schedule();
}

function clearBudget() {
  if (turnBudget) clearTimeout(turnBudget.timer);
  turnBudget = null;
}
function armBudget() {
  if (!controller || !ready || !gameId || paused || operating || restoring || settling || current
    || controller.engine.gameOver || isHumanTurn()) return turnBudget;
  const engine = controller.engine;
  if (turnBudget?.generation === generation && turnBudget.engine === engine
    && turnBudget.revision === engine.positionRevision && turnBudget.actor === engine.currentPlayer) return turnBudget;
  clearBudget();
  const started = pendingTrigger ?? now(); pendingTrigger = null;
  const budget = { generation, engine, revision: engine.positionRevision, actor: engine.currentPlayer,
    started, deadline: started + 10000, timer: null };
  turnBudget = budget;
  budget.timer = setTimeout(() => { if (turnBudget === budget) stop('本步等待超过10秒，已暂停。可点击“继续对局”重新尝试。'); }, Math.max(0, budget.deadline - now()));
  return budget;
}
function schedule() {
  armBudget(); // Cover the queued host work before a Worker exists.
  if (queued || closing) return;
  queued = true;
  queueMicrotask(async () => {
    queued = false;
    render();
    if (!ready || !gameId || paused || operating || restoring || settling || current
      || controller.engine.gameOver || isHumanTurn()) return;
    await startDecision();
  });
}

async function paintBefore(deadline) {
  return new Promise(resolve => {
    let finished = false;
    const done = value => { if (!finished) { finished = true; clearTimeout(timer); resolve(value); } };
    const timer = setTimeout(() => done(false), Math.max(0, deadline - now()));
    requestAnimationFrame(() => requestAnimationFrame(() => done(now() <= deadline)));
  });
}

async function startDecision() {
  const budget = armBudget();
  if (!budget) return;
  const started = budget.started;
  const token = generation, requestId = `lab:${generation}:${++sequence}`;
  const request = captureWorkerRequest(controller.engine, requestId), state = serializeEngineState(controller.engine);
  const item = { token, request, started, deadline: budget.deadline, worker: null, timer: budget.timer, stateSha256: null };
  current = item;
  render();
  try {
    check(now() < item.deadline, 'Turn deadline reached');
    item.stateSha256 = await digest(state);
    if (current !== item || token !== generation) return;
    check(now() < item.deadline, 'Turn deadline reached');
    const worker = item.worker = new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' });
    worker.onerror = () => { if (current === item) stop('实验AI暂时无法计算，棋局已保留。'); };
    worker.onmessage = async ({ data }) => {
      if (current !== item || token !== generation) return;
      const returned = now() - started;
      try {
        check(data?.type === 'RESULT' && data.candidateSha256 === LAB_CONFIG.candidateSha256
          && data.stateSha256 === item.stateSha256 && isWorkerResultForRequest(controller.engine, request, data), 'Stale or failed result');
        if (LAB_CONFIG.kind === 'native-policy-value-search') check(data.searchStats?.schema === 'lifeline-native-policy-value-search-v1'
          && data.searchStats.root_state_sha256 === item.stateSha256 && data.searchStats.root_player === request.currentPlayer
          && data.searchStats.selected_index === data.selectedIndex && same(data.searchStats.selected_action?.point, data.point)
          && data.searchStats.decision_source === data.decisionSource && data.searchStats.runtime_admitted === false,
        'Native search evidence mismatch');
        check(await digest(serializeEngineState(controller.engine)) === item.stateSha256, 'Complete live state changed');
        if (current !== item || token !== generation) return;
        check(now() < item.deadline && !paused && !controller.engine.gameOver, 'Late result');
        const legal = controller.engine.getLegalMoves();
        if (data.point !== null) check(Array.isArray(data.point) && data.point.length === 2
          && legal.some(move => same(move.point, data.point)), 'Illegal result');
        check(Number.isInteger(data.selectedIndex) && (data.point === null
          ? data.selectedIndex === controller.engine.validPositions.length
          : data.selectedIndex === controller.engine._keyToIdx.get(data.point.join(','))), 'Action mapping mismatch');
        check(current === item && token === generation && !paused && now() < item.deadline
          && isWorkerResultForRequest(controller.engine, request, data), 'Expired action before commit');
        clearBudget(); worker.terminate();
        settling = true;
        let row;
        applyTimedLabAction({ controller, actions, settings:SETTINGS, point:data.point, deadline:item.deadline, now,
          isCurrent:() => current === item && token === generation && !paused,
          setRestoring:value => { restoring = value; },
          commit:({actor}) => {
            row = { actor, type:data.point === null ? 'skip' : 'move', point:data.point === null ? null : [...data.point],
              ai:{ requestId, candidateSha256:LAB_CONFIG.candidateSha256, returnedMs:returned,
                acceptedMs:now() - started, paintOpportunityMs:null,
                ...(LAB_CONFIG.kind === 'native-policy-value-search'
                  ? { source:data.decisionSource, decisionSource:data.decisionSource, searchStats:data.searchStats } : {}) } };
            actions.push(row);
          } });
        pendingTrigger = now(); // The next actual actor can be this same AI.
        persist();
        current = null;
        const visible = await paintBefore(item.deadline);
        if (token !== generation) return;
        settling = false;
        row.ai.paintOpportunityMs = now() - started;
        $('timing').textContent = `AI回应 ${(row.ai.paintOpportunityMs / 1000).toFixed(2)} 秒`;
        persist();
        if (token !== generation) return;
        if (!visible) { stop('本步显示超过10秒，已暂停。棋局已保留。'); return; }
        render(); schedule();
      } catch (error) {
        if (error?.code === 'LAB_ROLLBACK_FAILED') {
          hardFault = true;
          stop('棋局恢复失败，已锁定。请重新加载；原有存档未更改。');
        } else if (token === generation) stop('本步结果未通过校验，已暂停并保留棋局。');
      }
    };
    worker.postMessage({ type: 'COMPUTE', requestId, serializedState: state,
      stateSha256: item.stateSha256, candidateSha256: LAB_CONFIG.candidateSha256,
      deadlineEpochMs: performance.timeOrigin + item.deadline });
  } catch { if (current === item) stop('本步未能完成，已暂停并保留棋局。'); }
}

async function inspectEnvelope(envelope) {
  check(envelope?.body, 'Missing session body');
  if (Object.hasOwn(envelope, 'integrity')) check(envelope.integrity === await digest(envelope.body), 'Session integrity mismatch');
  const body = envelope.body;
  check(body.format === FORMAT && body.candidateSha256 === LAB_CONFIG.candidateSha256
    && body.candidateIdentity === LAB_CONFIG.candidateIdentity && equivalent(body.settings, SETTINGS)
    && ['BLACK', 'WHITE'].includes(body.humanSeat) && typeof body.gameId === 'string' && body.gameId.length <= 100
    && Array.isArray(body.actions) && body.actions.length <= MAX_ACTIONS, 'Session identity mismatch');
  const engine = new GameEngine(SETTINGS);
  for (const row of body.actions) {
    check(!engine.gameOver && row.actor === engine.currentPlayer && ['move', 'skip'].includes(row.type), 'Session actor mismatch');
    const result = row.type === 'skip' ? (check(row.point === null, 'Invalid PASS'), engine.skipTurn()) : engine.playMove(row.point);
    check(result.success, 'Session replay mismatch');
  }
  const finalState = serializeEngineState(engine);
  check(equivalent(finalState, body.finalState), 'Complete final state mismatch');
  return { body, finalStateSha256: await digest(finalState) };
}

async function install(envelope) {
  const validated = await inspectEnvelope(envelope);
  const convert = records => records.map(a => a.type === 'skip'
    ? { type: 'player_skip' } : { type: 'player_move', point: [...a.point] });
  const converted = convert(validated.body.actions);
  const previousActions = convert(actions), previousHash = await digest(serializeEngineState(controller.engine));
  restoring = true;
  try {
    const result = controller.restoreMatchState({ settings: SETTINGS, actions: converted });
    check(result.success, 'Controller restore rejected');
    if (await digest(serializeEngineState(controller.engine)) !== validated.finalStateSha256) {
      const rollback = controller.restoreMatchState({ settings: SETTINGS, actions: previousActions });
      check(rollback.success && await digest(serializeEngineState(controller.engine)) === previousHash, 'Controller rollback failed');
      throw new Error('Controller restore mismatch');
    }
    human = validated.body.humanSeat; gameId = validated.body.gameId;
    actions = validated.body.actions.map(a => ({ ...a, point: a.point ? [...a.point] : null }));
    $('seat').value = human;
    $('timing').textContent = '';
  } finally { restoring = false; }
}

async function operation(fn) {
  if (!ready || operating || hardFault) return;
  cancel(); paused = true; operating = true; render();
  try { await fn(); }
  catch { message('棋局未通过校验，原存档已保留。请检查文件，或明确开始新局。'); }
  finally { operating = false; render(); schedule(); }
}

$('new-game').onclick = () => operation(async () => {
  gameId = crypto.randomUUID(); human = $('seat').value; actions = [];
  pendingTrigger = now(); restoring = true;
  try { controller.setGameConfig(SETTINGS, true); } finally { restoring = false; }
  paused = false; $('timing').textContent = ''; message('');
  persist(); schedule();
});
$('pass').onclick = () => { if (canHumanAct()) { pendingTrigger = now(); controller.skipTurn(); } };
$('pause').onclick = () => stop('已暂停，当前棋局保存在本机。');
$('resume').onclick = () => { if (ready && gameId && paused && !operating && !hardFault && !controller.engine.gameOver) {
  pendingTrigger = now(); paused = false; message(''); render(); schedule();
} };
$('undo').onclick = () => operation(async () => {
  const index = actions.findLastIndex(a => a.actor === human);
  check(index >= 0, 'No human action to undo');
  const prefix = actions.slice(0, index), engine = new GameEngine(SETTINGS);
  for (const action of prefix) {
    check(action.actor === engine.currentPlayer && !engine.gameOver, 'Undo prefix actor mismatch');
    const result = action.type === 'skip' ? engine.skipTurn() : engine.playMove(action.point);
    check(result.success, 'Undo prefix rejected');
  }
  const body = bodyFor(prefix, gameId, serializeEngineState(engine));
  await install({ body, integrity: await digest(body) });
  persist(); message('已撤回你上一次行动及其后的AI行动。点击“继续对局”再落子。');
});
$('export').onclick = () => {
  if (!gameId || operating) return;
  operation(async () => {
  const body = bodyFor();
  await inspectEnvelope({ body });
  const envelope = { body, integrity: await digest(body) };
  const blob = new Blob([JSON.stringify(envelope, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob), anchor = document.createElement('a');
  anchor.href = url; anchor.download = '生命线-实验对局.json'; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  message(controller.engine.gameOver ? '棋局已导出。' : '棋局已导出。点击“继续对局”再继续。');
  });
};
$('import').onclick = () => { if (ready && !operating) $('session-file').click(); };
$('session-file').onchange = () => {
  const file = $('session-file').files[0]; $('session-file').value = '';
  if (!file) return;
  operation(async () => { check(file.size <= 2 * 1024 * 1024, 'Session file too large');
    await install(JSON.parse(await file.text())); persist(); message(controller.engine.gameOver ? '终局棋谱已核对并恢复。' : '棋局已核对并恢复。点击“继续对局”继续。'); });
};

const trigger = () => { if (canHumanAct()) pendingTrigger = now(); };
$('board').addEventListener('click', trigger, { capture: true });
$('board').addEventListener('touchend', trigger, { capture: true });
controller = new GameController($('board'), { engine: SETTINGS,
  onStateChange: () => { render(); if (!restoring) schedule(); }, onActionFeedback: onFeedback,
  onNetworkError: () => stop('棋盘显示或动作处理遇到异常，已暂停。') });
controller.setReadOnlyMode(true); controller.init(); render();
if (LAB_CONFIG.kind === 'native-policy-value-search') {
  // Inspection only: never expose the controller or an action entry point.
  Object.defineProperty(globalThis, '__NATIVE_PV_LAB_DEBUG__', { value: Object.freeze({
    snapshot: () => structuredClone({ gameId, human, paused, ready, operating,
      thinking: Boolean(current), state: serializeEngineState(controller.engine), actions }),
  }) });
}

async function cacheReady() {
  if (ready || !globalThis.__RELATION_LAB_OFFLINE_READY__) return;
  ready = true; offlineError = false; operating = true;
  try {
    const saved = localStorage.getItem(STORAGE);
    if (saved) { await install(JSON.parse(saved)); message(controller.engine.gameOver ? '已恢复本机终局棋谱。' : '已恢复本机棋局。点击“继续对局”继续。'); }
  } catch { message('本机棋局未通过校验，已保留原存档。可以导入备份或开始新局。'); }
  finally { operating = false; paused = true; render(); }
}
addEventListener('relation-lab-offline-ready', cacheReady);
const offlineFailed = () => { ready = false; offlineError = true; stop('离线资源未就绪，请重新加载并检查可用存储。'); };
addEventListener('relation-lab-offline-failed', offlineFailed);
if (globalThis.__RELATION_LAB_OFFLINE_READY__) cacheReady();
else if (globalThis.__RELATION_LAB_OFFLINE_READY__ === false) offlineFailed();
document.addEventListener('visibilitychange', () => { if (document.hidden && gameId) stop('页面进入后台，棋局已暂停。返回后可继续。'); });
addEventListener('pagehide', () => { closing = true; cancel(); });
addEventListener('pageshow', () => { if (closing) { closing = false; paused = true; persist(); render(); } });
