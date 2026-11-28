import { GameEngine } from "../GameEngine.js?v=20261021-boardshapes1";
import { captureWorkerRequest, isWorkerResultForRequest, serializeEngineState } from "../AIStateProtocol.js?v=20261021-boardshapes1";
import { localPlayerProfile } from "../LocalAIModes.js";
import { HEX_SEARCH_MODEL_ID, HEX_SEARCH_MODEL_SHA256 } from "../HexSearchOptions.js";

const EXPECTED_ID = "hex-player-search-v5";
const EXPECTED_SHA = "e19d45b26e5fb7e2783e392993622bede692838043a9cb4d5af91d170f8448b5";
const COLORS = ["BLACK", "WHITE", "PURPLE", "GREEN", "ORANGE", "CYAN"];
const NAMES = { BLACK: "黑", WHITE: "白", PURPLE: "紫", GREEN: "绿", ORANGE: "橙", CYAN: "青" };
const TIMEOUT_MS = 15000;
const RUN_LIMIT_MS = 180000;
const statusNames = { READY: "等待开始", PENDING: "等待", RUNNING: "运行中", PASS: "通过", FAIL: "失败", CANCELLED: "已取消" };
const ui = Object.fromEntries(["run", "restart", "status", "passed-count", "max-latency", "detail", "case-table-body", "report-json"]
  .map(id => [id, document.getElementById(id)]));
let currentRun = null, sequence = 0, runSequence = 0;

function check(value, message) { if (!value) throw new Error(message); }
function cancelled() { return new DOMException("验收已取消", "AbortError"); }
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function fingerprint(engine) {
  return JSON.stringify({ state: serializeEngineState(engine), cache: engine.cachedTerritories,
    replaying: engine._isReplayingBatch, initialPositions: engine.initialPositions }, (_, value) =>
    value instanceof Map ? [...value] : value instanceof Set ? [...value] : value);
}
function makeEngine(size, count, startPlayer) {
  return new GameEngine({ gridSize: size, playerCount: count, startPlayer, rulesVersion: "territory-v2" });
}
function newRows() {
  const rows = [];
  for (const gridSize of [5, 7]) for (const playerCount of [4, 5, 6]) for (const aiCount of [1, 2]) {
    const first = (gridSize + playerCount) % playerCount;
    const aiSeats = Array.from({ length: aiCount }, (_, index) => COLORS[(first + index) % playerCount]);
    rows.push({ id: `n${gridSize}-c${playerCount}-ai${aiCount}`, label: `${gridSize} 阶 · ${playerCount} 人 · ${aiCount} AI`,
      gridSize, playerCount, aiSeats, status: "PENDING", aiDecisions: 0, humanActions: 0, maxResponseMs: 0, actions: [] });
  }
  rows.push({ id: "cancel-reopen", label: "取消重开 / 旧响应拒绝", gridSize: 7, playerCount: 6,
    aiSeats: ["BLACK"], status: "PENDING", aiDecisions: 0, humanActions: 0, maxResponseMs: 0, actions: [] });
  return rows;
}
function ensureActive(run) {
  if (run.controller.signal.aborted || currentRun !== run) throw cancelled();
}
function render(run, detail) {
  if (currentRun !== run) return;
  const report = run.report;
  report.elapsedMs = Math.round(performance.now() - run.started);
  report.passedCases = report.cases.filter(row => row.status === "PASS").length;
  report.maxResponseMs = Math.max(0, ...report.cases.map(row => row.maxResponseMs));
  ui.status.textContent = statusNames[report.status];
  ui.status.dataset.status = report.status;
  ui["passed-count"].textContent = `${report.passedCases} / ${report.plannedCases}`;
  ui["max-latency"].textContent = report.maxResponseMs ? `${report.maxResponseMs.toFixed(1)} ms` : "—";
  if (detail) ui.detail.textContent = detail;
  ui["case-table-body"].replaceChildren(...report.cases.map(row => {
    const tr = document.createElement("tr");
    tr.dataset.caseId = row.id;
    for (const text of [row.label, row.aiSeats.map(color => NAMES[color]).join("、"), statusNames[row.status],
      `${row.aiDecisions} / ${row.humanActions}`, row.maxResponseMs ? `${row.maxResponseMs.toFixed(1)} ms` : "—"]) {
      const td = document.createElement("td"); td.textContent = text; tr.append(td);
    }
    tr.children[2].dataset.status = row.status;
    return tr;
  }));
  ui["report-json"].textContent = JSON.stringify(report, null, 2);
  ui["report-json"].dataset.status = report.status;
  window.hexV5BrowserReport = structuredClone(report);
}

class RealWorker {
  constructor(run) {
    this.run = run;
    this.pending = new Map();
    this.closed = false;
    this.worker = new Worker(new URL("../AIWorker.js", import.meta.url), { type: "module" });
    run.workers.add(this);
    this.abort = () => this.close(cancelled());
    run.controller.signal.addEventListener("abort", this.abort, { once: true });
    this.worker.onmessage = ({ data }) => {
      const pending = this.pending.get(data?.requestId);
      if (!pending) return;
      this.pending.delete(data.requestId); clearTimeout(pending.timer);
      if (data.type === "ERROR") pending.reject(new Error(data.message || "Worker 返回错误"));
      else if (data.type !== "RESULT") pending.reject(new Error("Worker 返回了未知消息类型"));
      else pending.resolve({ message: data, request: pending.request, before: pending.before,
        responseMs: performance.now() - pending.started });
    };
    this.worker.onerror = event => this.close(new Error(event.message || "模块 Worker 加载失败"));
    this.worker.onmessageerror = () => this.close(new Error("Worker 消息无法反序列化"));
  }
  request(engine) {
    ensureActive(this.run);
    check(!this.closed, "Worker 已关闭");
    const requestId = ++sequence, request = captureWorkerRequest(engine, requestId);
    const serializedState = serializeEngineState(engine), before = fingerprint(engine), started = performance.now();
    const promise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.close(new Error(`Worker 超过 ${TIMEOUT_MS / 1000} 秒响应期限`)), TIMEOUT_MS);
      this.pending.set(requestId, { request, before, started, timer, resolve, reject });
      try {
        this.worker.postMessage({ type: "COMPUTE", strategy: "hex-player", modelId: EXPECTED_ID,
          requestId, serializedState, aiPlayer: engine.currentPlayer, topN: 5 });
      } catch (error) { this.close(error); }
    });
    return { request, promise };
  }
  close(error = cancelled()) {
    if (this.closed) return;
    this.closed = true;
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(error); }
    this.pending.clear(); this.worker.terminate();
    this.run.controller.signal.removeEventListener("abort", this.abort);
    this.run.workers.delete(this);
  }
}

function verifyResponse(engine, envelope, row) {
  const { message, request, before, responseMs } = envelope;
  check(fingerprint(engine) === before, "Worker 计算期间修改了源棋局状态或缓存");
  check(isWorkerResultForRequest(engine, request, message), "响应请求身份、棋局实例或修订号不匹配");
  check(message.strategy === "hex-player", "响应策略不匹配");
  const model = message.modelInfo;
  check(model?.id === EXPECTED_ID && model.candidateSha256 === EXPECTED_SHA, "模型身份或候选字节哈希不匹配");
  check(model.evidenceTier === "unpromoted-search-candidate" && model.inheritedModelId === "hex-player-policy-v1"
    && model.newGradientUpdates === 0, "候选来源或未推广状态不匹配");
  check(same(model.runtimeBoardSizes, [5, 7]) && same(model.playerCounts, [4, 5, 6]), "模型尺寸/人数范围不匹配");
  check(model.search?.rootWidth === 2 && model.search?.maxResponsePlies === 5, "搜索规格不匹配");
  check(Array.isArray(message.moves), "Worker 没有返回走法数组");
  const legal = engine.getLegalMoves(), legalKeys = new Set(legal.map(move => move.point.join(",")));
  const seen = new Set();
  for (const move of message.moves) {
    check(Array.isArray(move.point) && move.point.length === 2 && move.point.every(Number.isInteger), "候选坐标格式错误");
    const key = move.point.join(",");
    check(legalKeys.has(key) && !seen.has(key), "候选包含非法或重复落点"); seen.add(key);
  }
  check(message.moves.length > 0 || legal.length === 0, "尚有合法落点时返回了空走法");
  row.maxResponseMs = Math.max(row.maxResponseMs, responseMs);
  row.lastModelInfo = model;
  return message.moves[0]?.point ?? null;
}
function apply(engine, point) {
  if (point === null) check(engine.getLegalMoves().length === 0, "有合法落点时不能强制跳过");
  const result = point === null ? engine.skipTurn() : engine.playMove(point);
  check(result.success, `规则引擎拒绝动作：${result.reason ?? "未知原因"}`);
}
async function runShortCase(run, row) {
  const engine = makeEngine(row.gridSize, row.playerCount, row.aiSeats[0]);
  const client = new RealWorker(run), visits = Object.fromEntries(row.aiSeats.map(player => [player, 0]));
  const humanSeats = engine.activePlayers.filter(player => !row.aiSeats.includes(player));
  const humanVisits = Object.fromEntries(humanSeats.map(player => [player, 0]));
  try {
    for (let step = 0; step < row.playerCount * 5; step++) {
      ensureActive(run);
      if (Object.values(visits).every(n => n >= 3) && Object.values(humanVisits).every(n => n >= 1)) break;
      check(!engine.gameOver, "短局在完成所有席位的多回合检查前结束");
      const actor = engine.currentPlayer, isAI = row.aiSeats.includes(actor);
      let point;
      if (isAI) {
        const response = await client.request(engine).promise;
        ensureActive(run);
        point = verifyResponse(engine, response, row);
        visits[actor]++; row.aiDecisions++;
      } else {
        const legal = engine.getLegalMoves();
        point = legal.length ? legal[(step * 7 + row.gridSize + row.playerCount) % legal.length].point : null;
        humanVisits[actor]++; row.humanActions++;
      }
      apply(engine, point);
      row.actions.push({ actor, source: isAI ? "candidate-worker" : "simulated-human", point: point ? [...point] : null,
        positionRevision: engine.positionRevision });
      render(run, `正在验证 ${row.label}，已完成 ${row.actions.length} 个合法动作。`);
    }
    check(Object.values(visits).every(n => n >= 3), "未覆盖每名 AI 至少三次真实 Worker 决策");
    check(Object.values(humanVisits).every(n => n >= 1), "未覆盖每个人工席位");
    row.aiVisits = visits; row.humanVisits = humanVisits;
    row.checks = ["real-module-worker", "production-state-serialization", "request-and-model-identity", "all-returned-moves-legal",
      "source-state-and-cache-preserved", "each-ai-at-least-three-decisions", "each-human-seat-acted"];
    row.finalState = { turnCount: engine.turnCount, currentPlayer: engine.currentPlayer, gameOver: engine.gameOver,
      positionRevision: engine.positionRevision, historyHashes: engine.historyHashes.size };
  } finally { client.close(); }
}
async function runCancellationCase(run, row) {
  const oldEngine = makeEngine(7, 6, "BLACK"), reopened = makeEngine(7, 6, "BLACK");
  const oldWorker = new RealWorker(run), newWorker = new RealWorker(run);
  try {
    check(oldEngine !== reopened && same(serializeEngineState(oldEngine), serializeEngineState(reopened)),
      "重开案例必须使用状态相同但实例不同的新棋局");
    const old = oldWorker.request(oldEngine);
    // Cancel the old request's authority and immediately open a new match. Keep
    // its worker alive only to observe a genuinely late response; production's
    // request guard must reject it even if worker termination races the reply.
    const replacement = newWorker.request(reopened), reopenedBefore = fingerprint(reopened);
    const [late, fresh] = await Promise.all([old.promise, replacement.promise]);
    ensureActive(run);
    verifyResponse(oldEngine, late, row);
    check(!isWorkerResultForRequest(reopened, old.request, late.message), "旧棋局实例的响应被新棋局接受");
    check(!isWorkerResultForRequest(reopened, replacement.request, late.message), "旧 requestId 的响应被当前请求接受");
    check(fingerprint(reopened) === reopenedBefore, "旧响应污染了重开的棋局");
    const point = verifyResponse(reopened, fresh, row);
    apply(reopened, point); row.aiDecisions = 1;
    row.actions.push({ actor: "BLACK", source: "reopened-candidate-worker", point: point ? [...point] : null,
      positionRevision: reopened.positionRevision });
    check(!isWorkerResultForRequest(reopened, replacement.request, fresh.message), "已应用的重复响应未被修订号拒绝");
    check(fingerprint(oldEngine) === late.before, "取消的旧棋局发生了落子");
    row.rejectedLateResponses = 1; row.rejectedDuplicateResponses = 1;
    row.checks = ["two-real-workers", "identical-position-new-engine-instance", "old-engine-response-rejected",
      "old-request-id-rejected", "new-match-preserved", "fresh-response-applied", "duplicate-response-rejected"];
  } finally { oldWorker.close(); newWorker.close(); }
}

async function preflight(run) {
  check(location.protocol === "http:" || location.protocol === "https:", "请通过本地 HTTP 服务打开此页");
  check(HEX_SEARCH_MODEL_ID === EXPECTED_ID && HEX_SEARCH_MODEL_SHA256 === EXPECTED_SHA, "显式候选配置不是冻结的 v5");
  for (const size of [5, 7]) for (const count of [4, 5, 6]) {
    check(same(localPlayerProfile({ choice: "hex-player" }, count, size),
      { strategy: "hex-player", modelId: "hex-player-policy-v1" }), "正常游戏默认模型被候选替换");
  }
  run.report.defaultModelPreserved = true;
  const bytes = await fetch(new URL(`../assets/research-ai/${EXPECTED_ID}.json`, import.meta.url),
    { cache: "no-store", signal: run.controller.signal }).then(response => {
    check(response.ok, `候选资产 HTTP ${response.status}`); return response.arrayBuffer();
  });
  check(globalThis.crypto?.subtle, "浏览器没有可用的 SHA-256 校验接口");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const actual = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
  check(actual === EXPECTED_SHA, "浏览器下载的候选资产字节哈希不匹配");
  run.report.assetSha256 = actual;
}
async function start() {
  const previous = currentRun;
  previous?.controller.abort();
  const run = { controller: new AbortController(), workers: new Set(), started: performance.now(),
    report: { schema: "lifeline-hex-v5-browser-functional", version: 1, runId: ++runSequence, status: "RUNNING",
      startedAt: new Date().toISOString(), candidateId: EXPECTED_ID, expectedCandidateSha256: EXPECTED_SHA,
      environment: { userAgent: navigator.userAgent, page: `${location.origin}${location.pathname}` },
      limits: { responseTimeoutMs: TIMEOUT_MS, runTimeoutMs: RUN_LIMIT_MS, minimumDecisionsPerAI: 3, maximumRoundsPerCase: 5 },
      plannedCases: 13, cases: newRows(), elapsedMs: 0, maxResponseMs: 0,
      scope: "Real browser module Worker functionality only; short trajectories, no strength, full-game, promotion or deployment claim." } };
  currentRun = run; ui.run.disabled = true; ui.restart.disabled = false;
  const deadline = setTimeout(() => { run.report.deadlineExceeded = true; run.controller.abort(); }, RUN_LIMIT_MS);
  render(run, "正在核对冻结候选资产与默认 v1 路由…");
  try {
    await preflight(run);
    for (const row of run.report.cases) {
      ensureActive(run); row.status = "RUNNING"; render(run, `开始 ${row.label}。`);
      try {
        if (row.id === "cancel-reopen") await runCancellationCase(run, row);
        else await runShortCase(run, row);
        row.status = "PASS";
      } catch (error) { row.status = error.name === "AbortError" ? "CANCELLED" : "FAIL"; row.error = error.message; throw error; }
      render(run, `${row.label} 已通过。`);
    }
    run.report.status = "PASS";
    run.report.finishedAt = new Date().toISOString();
    render(run, "13 项功能案例全部通过。结果仅证明本次浏览器功能与延迟检查，不代表棋力或推广通过。");
  } catch (error) {
    run.report.status = error.name === "AbortError" && !run.report.deadlineExceeded ? "CANCELLED" : "FAIL";
    run.report.error = run.report.deadlineExceeded ? "验收超过三分钟总时限" : error.message;
    run.report.finishedAt = new Date().toISOString();
    render(run, `${statusNames[run.report.status]}：${run.report.error}`);
  } finally {
    clearTimeout(deadline); for (const worker of [...run.workers]) worker.close();
    if (currentRun === run) { ui.run.disabled = false; ui.restart.disabled = true; }
  }
}
ui.run.addEventListener("click", () => { void start(); });
ui.restart.addEventListener("click", () => { void start(); });
window.addEventListener("beforeunload", () => currentRun?.controller.abort());
ui["case-table-body"].replaceChildren(...newRows().map(row => {
  const tr = document.createElement("tr");
  for (const value of [row.label, row.aiSeats.map(color => NAMES[color]).join("、"), "等待", "0 / 0", "—"]) {
    const td = document.createElement("td"); td.textContent = value; tr.append(td);
  }
  return tr;
}));
