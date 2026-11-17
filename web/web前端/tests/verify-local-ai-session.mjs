import assert from "node:assert/strict";
import GameController from "../GameController.js";
import GameEngine from "../GameEngine.js";
import { serializeRuleState } from "../ReplayCodec.js";
import { validateContribution } from "../../tools/validate_contribution.mjs";

// Exercise app orchestration with the real controller/rules. Browser verification
// separately covers Vue scheduling, actual Workers, Canvas and responsive layout.
const values = new Map();
const timers = new Map();
const watchers = [];
const unmounts = [];
const workers = [];
const uploads = [];
const timingLogs = [];
const originalConsoleInfo = console.info;
console.info = (message, details) => {
  if (message === "[local-ai-timing]") timingLogs.push(details);
  else originalConsoleInfo(message, details);
};
const noop = () => {};
let timerSequence = 0;
let allowReplayYield = false;
globalThis.setTimeout = (callback, delay) => {
  const id = ++timerSequence;
  timers.set(id, { callback, delay });
  if (delay === 0 && allowReplayYield) queueMicrotask(() => {
    const timer = timers.get(id);
    if (timer) { timers.delete(id); timer.callback(); }
  });
  return id;
};
globalThis.clearTimeout = (id) => timers.delete(id);
globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: (key) => values.delete(key) };
globalThis.location = new URL("http://localhost:8876/?aiTiming=1");
globalThis.document = { body: { classList: { toggle: noop, remove: noop } } };
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.fetch = async (_url, options) => {
  const payload = JSON.parse(options.body);
  const verified = await validateContribution(payload);
  uploads.push(payload);
  return { ok: true, json: async () => ({ status: "awaiting_review", game_id: verified.game_id }) };
};
globalThis.Vue = {
  ref: (value) => ({ value }), shallowRef: (value) => ({ value }),
  computed: (read) => ({ get value() { return read(); } }),
  watch: (source, callback) => watchers.push({ source, callback }),
  nextTick: async () => {}, onMounted: noop,
  onBeforeUnmount: (callback) => unmounts.push(callback),
};
globalThis.Worker = class {
  constructor() { workers.push(this); this.messages = []; }
  postMessage(message) { this.messages.push(message); }
  terminate() { this.terminated = true; }
};
const { default: App } = await import("../OnlineApp.js");
const app = App.setup();
async function startReplay() {
  allowReplayYield = true;
  try { return await app.handleStartReplay(); }
  finally { allowReplayYield = false; }
}
const settings = { playerCount: 2, gridSize: 5, startPlayer: "BLACK", rulesVersion: "territory-v2", hintEnabled: false };
const controller = Object.assign(Object.create(GameController.prototype), {
  canvas: { style: {}, setAttribute: noop }, options: { engine: settings }, engine: new GameEngine(settings),
  renderer: { invalidate: noop, render: noop, clearHintPoint: noop }, _engineEpoch: 0,
  _cancelTerritoryRefresh: noop, _scheduleTerritoryRefresh: noop, multiplayerEnabled: false,
  localPlayer: null, roomReady: false, opponentConnected: false, networkManager: null,
  lastAction: null, _networkUnsubscribers: [], _authoritativeSnapshotValid: true,
  stateChangeListener: app.handleStateChange,
});
const ruleState = () => JSON.stringify(serializeRuleState(controller.engine));
async function configure(blue, red, startPlayer = "BLACK") {
  app.selectedPlayerCount.value = 2;
  const isLab = choice => ["padded-cnn", "grid-gnn", "topology-gnn", "dqn", "ppo", "sac", "gail", "gan"].includes(choice?.choice);
  app.updateLocalPlayer({ color: "BLACK", patch: blue, fromLab: isLab(blue) });
  app.updateLocalPlayer({ color: "WHITE", patch: red, fromLab: isLab(red) });
  app.selectedGridSize.value = 5;
  app.selectedPlayerCount.value = 2;
  app.selectedStartPlayer.value = startPlayer;
  assert.equal(await app.startLocalMatch(), true);
}
function nextRequest() {
  const scheduled = [...timers].find(([, timer]) => timer.delay <= 400);
  assert.ok(scheduled, "a controlled AI turn must be scheduled");
  timers.delete(scheduled[0]); scheduled[1].callback();
  const worker = workers.at(-1);
  return { worker, message: worker.messages.at(-1) };
}
function reply({ worker, message }, point = controller.engine.getLegalMoves(message.aiPlayer)[0]?.point, modelId = message.modelId) {
  if (message.strategy === "multiplayer") worker.onmessage({ data: {
    type: "READY", requestId: message.requestId, strategy: message.strategy,
    positionRevision: message.serializedState.positionRevision, rulesVersion: message.serializedState.rulesVersion,
    protectionRule: message.serializedState.protectionRule, currentPlayer: message.serializedState.currentPlayer,
    modelInfo: { id: message.modelId },
  } });
  worker.onmessage({ data: {
    type: "RESULT", requestId: message.requestId, strategy: message.strategy,
    positionRevision: message.serializedState.positionRevision,
    rulesVersion: message.serializedState.rulesVersion,
    protectionRule: message.serializedState.protectionRule,
    currentPlayer: message.serializedState.currentPlayer,
    modelInfo: modelId ? { id: modelId } : null,
    moves: point ? [{ point }] : [{ type: "pass", point: null }],
  } });
}
try {
  app.handleControllerReady(controller);
  assert.equal(await app.skipTutorial(), true);
  app.selectedHintEnabled.value = false;
  assert.equal(app.localMatchStarted.value, false);
  assert.equal(app.skipDisabled.value, true, "new games wait for Start");
  const initial = ruleState();
  app.updateLocalPlayer({ color: "BLACK", patch: { choice: "minimax", depth: 2 } });
  app.updateLocalPlayer({ color: "WHITE", patch: { choice: "topology-gnn", version: "2026092203" } });
  assert.equal(ruleState(), initial, "choosing players must preserve the board");
  assert.equal([...timers.values()].some((timer) => timer.delay <= 400), false, "choosing AI must not start it");
  await configure({ choice: "minimax", depth: 2 }, { choice: "topology-gnn", version: "2026092203" }, "WHITE");
  assert.equal(app.isLocalAiTurn(), true);
  assert.equal(app.skipDisabled.value, true);

  const openingWhite = nextRequest();
  assert.equal(openingWhite.message.aiPlayer, "WHITE");
  assert.equal(openingWhite.message.modelId, "topology-gnn-transfer-v1-seed2026092203");
  assert.equal(openingWhite.message.seed, 2026092203);
  reply(openingWhite);

  // A real Minimax RESULT with a deliberate PASS must reach GameController's
  // canonical skip path even though legal placements remain.
  const minimaxPass = nextRequest();
  assert.equal(minimaxPass.message.aiPlayer, "BLACK");
  assert.equal(minimaxPass.message.strategy, "minimax");
  assert.ok([...timers.values()].some((timer) => timer.delay <= 10000 && timer.delay > 9000),
    "two-player Worker requests must have a total timeout");
  assert.ok(controller.engine.getLegalMoves("BLACK").length > 0,
    "the local-session PASS witness must retain legal placements");
  const passGridBefore = [...controller.engine.grid];
  const passHistoryBefore = new Set(controller.engine.historyHashes);
  const passTurnCountBefore = controller.engine.turnCount;
  const passRevisionBefore = controller.engine.positionRevision;
  reply(minimaxPass, null);
  assert.deepEqual([...controller.engine.grid], passGridBefore,
    "AI PASS must not place or remove a board point");
  assert.deepEqual(controller.engine.historyHashes, passHistoryBefore,
    "AI PASS must not fabricate a Superko placement hash");
  assert.equal(controller.engine.turnCount, passTurnCountBefore,
    "AI PASS must not increment placement turnCount");
  assert.equal(controller.engine.positionRevision, passRevisionBefore + 1);
  assert.equal(controller.engine.consecutiveSkips, 1);
  assert.equal(controller.engine.currentPlayer, "WHITE");
  assert.deepEqual(controller.lastAction, { type: "skip", player: "BLACK", point: null });
  assert.deepEqual(app.localGameActions.value.at(-1), { type: "player_skip" },
    "OnlineApp must persist the AI PASS as a real skip action");

  const players = new Set();
  for (let turn = 0; turn < 3; turn++) {
    const request = nextRequest(); players.add(request.message.aiPlayer);
    if (request.message.aiPlayer === "WHITE") {
      assert.equal(request.message.modelId, "topology-gnn-transfer-v1-seed2026092203");
      assert.equal(request.message.seed, 2026092203);
    } else {
      assert.equal(request.message.strategy, "minimax");
      assert.equal(request.message.depth, 2);
    }
    reply(request);
  }
  assert.equal(players.size, 2, "both sides must receive AI requests");

  const beforePause = ruleState();
  const pending = nextRequest();
  app.toggleAiDuel();
  const restoredApp = App.setup();
  assert.equal(restoredApp.aiDuelPaused.value, true, "refresh preserves pause");
  assert.equal(restoredApp.localMatchStarted.value, true);
  assert.equal(restoredApp.activeLocalPlayers.value.BLACK.depth, 2);
  assert.equal(restoredApp.activeLocalPlayers.value.WHITE.version, "2026092203");
  reply(pending, [1, 0]);
  assert.equal(ruleState(), beforePause, "late results after pause must be rejected");
  assert.equal(app.skipDisabled.value, true, "paused AI matches do not accept human skip actions");
  assert.equal([...timers.values()].some((timer) => timer.delay <= 400), false);
  app.toggleAiDuel();
  const resumed = nextRequest();
  assert.notEqual(resumed.message.requestId, pending.message.requestId);
  reply(resumed);

  app.toggleAiDuel();
  const liveState = ruleState();
  const liveActions = JSON.stringify(app.localGameActions.value);
  await startReplay();
  assert.equal(app.replayMode.value, true);
  app.handleSeekReplay(0);
  assert.notEqual(ruleState(), liveState);
  app.handleExitReplay();
  assert.equal(app.replayMode.value, false);
  assert.equal(ruleState(), liveState, "exit review must restore the live match and Superko history");
  assert.equal(JSON.stringify(app.localGameActions.value), liveActions);
  assert.equal(app.aiDuelPaused.value, true, "review must preserve a paused AI match");

  app.toggleAiDuel();
  const beforeReset = nextRequest();
  await app.handleReset();
  const resetState = ruleState();
  reply(beforeReset, [1, 0]);
  beforeReset.worker.onerror({ message: "late error from replaced worker" });
  assert.equal(ruleState(), resetState, "reset must reject results from the old engine");
  const beforeSwitch = nextRequest();
  app.updateLocalPlayer({ color: "BLACK", patch: { choice: "human" } });
  app.updateLocalPlayer({ color: "WHITE", patch: { choice: "human" } });
  reply(beforeSwitch, [1, 0]);
  assert.equal(ruleState(), resetState, "switching to humans cancels outstanding AI results");
  assert.equal(app.localSetupPending.value, false, "the active match remains playable while editing the next match");
  assert.equal(app.localSettingsChanged.value, true, "the next-match draft remains visibly pending");
  assert.equal(app.isLocalAiTurn(), true, "the current match keeps its active AI players until Start");
  await app.startLocalMatch();
  assert.equal(app.isLocalAiTurn(), false);
  assert.equal(app.skipDisabled.value, false);

  await configure({ choice: "minimax", depth: 2 }, { choice: "minimax", depth: 4 });
  let sameModelRequest = nextRequest();
  assert.equal(sameModelRequest.message.depth, 2);
  reply(sameModelRequest);
  sameModelRequest = nextRequest();
  assert.equal(sameModelRequest.message.depth, 4, "the same AI can have different difficulties");
  const beforeSwap = ruleState();
  app.swapLocalPlayers();
  reply(sameModelRequest);
  assert.equal(ruleState(), beforeSwap, "swap cancels pending results and preserves board");
  assert.equal(app.selectedLocalPlayers.value.BLACK.depth, 4);
  assert.equal(app.selectedLocalPlayers.value.WHITE.depth, 2);
  assert.equal(app.selectedStartPlayer.value, "BLACK", "swap keeps the selected starting color");

  await configure({ choice: "human" }, { choice: "minimax", depth: 2 }, "WHITE");
  let singleAI = nextRequest();
  assert.equal(singleAI.message.aiPlayer, "WHITE", "AI can move first as red");
  reply(singleAI);
  assert.equal(app.isLocalAiTurn(), false);
  assert.equal(app.skipDisabled.value, false);
  await configure({ choice: "minimax", depth: 2 }, { choice: "human" });
  singleAI = nextRequest();
  assert.equal(singleAI.message.aiPlayer, "BLACK", "AI can move first as blue");
  reply(singleAI);
  assert.equal(app.isLocalAiTurn(), false);
  await configure({ choice: "human" }, { choice: "minimax", depth: 2 });
  assert.equal([...timers.values()].some((timer) => timer.delay <= 400), false, "human first must wait for human input");
  await app.handleSkip();
  singleAI = nextRequest();
  assert.equal(singleAI.message.aiPlayer, "WHITE", "human action schedules the AI opponent");

  await configure({ choice: "dqn" }, { choice: "ppo" }, "WHITE");
  const failed = nextRequest();
  const beforeFailure = ruleState();
  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    failed.worker.onmessage({ data: { type: "ERROR", requestId: failed.message.requestId,
      positionRevision: failed.message.serializedState.positionRevision, rulesVersion: failed.message.serializedState.rulesVersion,
      protectionRule: failed.message.serializedState.protectionRule,
      currentPlayer: failed.message.aiPlayer, message: "synthetic unavailable model" } });
  } finally { console.error = originalConsoleError; }
  assert.equal(ruleState(), beforeFailure, "model loading failure preserves the position");
  assert.equal(app.activeLocalPlayers.value.BLACK.choice, "dqn", "fallback must affect only the failed side");
  assert.equal(app.activeLocalPlayers.value.WHITE.choice, "minimax");
  assert.equal(nextRequest().message.strategy, "minimax");

  await configure({ choice: "minimax", depth: 2 }, { choice: "human" });
  const illegal = nextRequest();
  const beforeIllegal = ruleState();
  console.error = () => {};
  try { reply(illegal, [99, 99]); } finally { console.error = originalConsoleError; }
  assert.equal(ruleState(), beforeIllegal, "illegal AI results must not change the board");
  assert.equal(app.aiDuelPaused.value, true, "invalid results stop automatic retries");
  assert.equal([...timers.values()].some((timer) => timer.delay <= 400), false);

  await configure({ choice: "minimax", depth: 2 }, { choice: "human" });
  const rejectedPass = nextRequest();
  const beforeRejectedPass = ruleState();
  const originalSkipTurn = controller.skipTurn;
  controller.skipTurn = () => ({ success: false, reason: "INJECTED_PASS_REJECTION",
    state: controller.getGameState() });
  console.error = () => {};
  try { reply(rejectedPass, null); }
  finally {
    console.error = originalConsoleError;
    controller.skipTurn = originalSkipTurn;
  }
  assert.equal(ruleState(), beforeRejectedPass, "a rejected AI PASS must preserve the position");
  assert.equal(app.aiDuelPaused.value, true, "a rejected AI PASS must stop automatic retries");
  assert.equal([...timers.values()].some((timer) => timer.delay <= 400), false);

  app.selectedPlayerCount.value = 3;
  app.updateLocalPlayer({ color: "BLACK", patch: { choice: "human" } });
  app.updateLocalPlayer({ color: "WHITE", patch: { choice: "ai-medium" } });
  app.updateLocalPlayer({ color: "PURPLE", patch: { choice: "ai-medium" } });
  app.selectedStartPlayer.value = "WHITE";
  await app.startLocalMatch();
  assert.equal(app.selectedAiMode.value, "mixed");
  const firstThree = nextRequest();
  assert.equal(firstThree.message.strategy, "multiplayer");
  assert.equal(firstThree.message.modelId, "multiplayer-medium-v1");
  assert.equal(firstThree.message.aiPlayer, "WHITE");
  reply(firstThree);
  const secondThree = nextRequest();
  assert.equal(secondThree.message.aiPlayer, "PURPLE", "a second AI must act without human intervention");
  reply(secondThree);
  assert.equal(controller.engine.currentPlayer, "BLACK");
  assert.equal(app.isLocalAiTurn(), false);
  assert.equal(app.skipDisabled.value, false);
  app.toggleAiDuel();
  const restoredThree = App.setup();
  assert.equal(restoredThree.activeLocalPlayers.value.PURPLE.choice, "ai-medium");
  assert.equal(restoredThree.aiDuelPaused.value, true);
  app.toggleAiDuel();
  await app.handleSkip();
  const wrongThree = nextRequest();
  const beforeWrongModel = ruleState();
  console.error = () => {};
  try { reply(wrongThree, undefined, "unexpected-three-player-model"); }
  finally { console.error = originalConsoleError; }
  assert.equal(ruleState(), beforeWrongModel, "a different three-player model cannot silently supply a move");
  assert.equal(app.aiDuelPaused.value, true, "model identity mismatch pauses the match");
  assert.equal(app.activeLocalPlayers.value.WHITE.choice, "ai-medium", "identity failure preserves the selected strategy");
  app.toggleAiDuel();
  const timedOut = nextRequest();
  const deadline = [...timers].find(([, timer]) => timer.delay <= 10000 && timer.delay > 9000);
  assert.ok(deadline, "three-player inference must have a bounded timeout");
  timers.delete(deadline[0]); deadline[1].callback();
  const beforeTimeoutReply = ruleState();
  reply(timedOut);
  assert.equal(ruleState(), beforeTimeoutReply, "late result after timeout is ignored");
  assert.equal(app.aiDuelPaused.value, true);
  app.toggleAiDuel();
  assert.equal(nextRequest().message.strategy, "multiplayer", "retry preserves the selected medium tier");
  for (const color of ["BLACK", "WHITE", "PURPLE"]) app.updateLocalPlayer({ color, patch: { choice: "human" } });
  await app.startLocalMatch();
  assert.equal(app.selectedAiMode.value, "none");
  assert.equal(app.skipDisabled.value, false, "three-player human matches remain playable");

  await configure({ choice: "dqn" }, { choice: "ppo" }, "WHITE");
  for (let turn = 0; turn < 200 && !controller.engine.gameOver; turn++) {
    const request = nextRequest();
    assert.equal(request.message.modelId, request.message.aiPlayer === "BLACK" ? "dqn-all-sizes-e2000" : "ppo-all-sizes-e2000");
    reply(request);
  }
  assert.equal(controller.engine.gameOver, true);
  assert.equal(controller.engine.protectionRule, "duel-first-unprotected-v1");
  await new Promise((done) => setImmediate(done));
  assert.equal(uploads.length, 0, "new-rule games are excluded from the legacy training inbox");
  // Live budget protocol: READY arms the decision clock and a placement is
  // reusable only while the exact request, engine, history and actor remain.
  const progressMessage = ({ message }, type, point) => ({ type, requestId: message.requestId,
    strategy: message.strategy, positionRevision: message.serializedState.positionRevision,
    rulesVersion: message.serializedState.rulesVersion, protectionRule: message.serializedState.protectionRule,
    currentPlayer: message.aiPlayer, modelInfo: message.modelId ? { id: message.modelId } : null,
    ...(type === "PROGRESS" ? { moves: [{ type: "move", point }],
      searchInfo: { fallbackReason: "first-legal-action-not-policy", complete: false } } : {}) });
  const beginProgress = (request) => {
    assert.equal(request.message.enableProgress, true);
    request.worker.onmessage({ data: progressMessage(request, "READY") });
    const point = controller.engine.getLegalMoves(request.message.aiPlayer)[0].point;
    request.worker.onmessage({ data: progressMessage(request, "PROGRESS", point) });
    const timeout = [...timers].find(([, timer]) => timer.delay === 3300);
    assert.ok(timeout, "READY starts the bounded decision clock");
    return { point, timeout };
  };
  await configure({ choice: "minimax", depth: 4 }, { choice: "human" });
  let budgetRequest = nextRequest();
  let progress = beginProgress(budgetRequest), beforeBudgetRevision = controller.engine.positionRevision;
  timers.delete(progress.timeout[0]); progress.timeout[1].callback();
  assert.equal(controller.engine.positionRevision, beforeBudgetRevision + 1, "timeout applies a verified legal fallback");
  assert.deepEqual(controller.lastAction.point, progress.point);
  assert.match(app.localGameResumeNotice.value, /预算|budget/i, "fallback is disclosed as incomplete");
  assert.equal(budgetRequest.worker.terminated, true);
  const afterBudget = ruleState(); reply(budgetRequest, progress.point);
  assert.equal(ruleState(), afterBudget, "a late result cannot apply after fallback");

  await configure({ choice: "minimax", depth: 4 }, { choice: "human" });
  budgetRequest = nextRequest(); progress = beginProgress(budgetRequest);
  controller.engine.historyHashes.add("injected-different-history");
  const changedHistory = ruleState();
  timers.delete(progress.timeout[0]); progress.timeout[1].callback();
  assert.equal(ruleState(), changedHistory, "history mismatch rejects an otherwise current progress result");
  assert.equal(app.aiDuelPaused.value, true);

  await configure({ choice: "minimax", depth: 4 }, { choice: "human" });
  budgetRequest = nextRequest(); progress = beginProgress(budgetRequest);
  await app.handleReset();
  const resetAfterProgress = ruleState();
  budgetRequest.worker.onmessage({ data: progressMessage(budgetRequest, "PROGRESS", progress.point) });
  progress.timeout[1].callback();
  assert.equal(ruleState(), resetAfterProgress, "reset cancels the old progress and deadline");
  app.selectedUndoEnabled.value = true;
  await configure({ choice: "human" }, { choice: "minimax", depth: 4 });
  assert.equal(controller._applyMove(controller.engine.getLegalMoves()[0].point).success, true);
  budgetRequest = nextRequest(); progress = beginProgress(budgetRequest);
  assert.equal(app.requestUndo(), true, "a human move may be undone while AI thinks");
  const undoneAfterProgress = ruleState();
  budgetRequest.worker.onmessage({ data: progressMessage(budgetRequest, "PROGRESS", progress.point) });
  progress.timeout[1].callback();
  assert.equal(ruleState(), undoneAfterProgress, "undo cancels old progress and deadline");
  await configure({ choice: "minimax", depth: 4 }, { choice: "minimax", depth: 2 });
  const beforeReplayMove = nextRequest(); reply(beforeReplayMove);
  budgetRequest = nextRequest(); progress = beginProgress(budgetRequest);
  await startReplay();
  assert.equal(app.replayMode.value, true);
  const replayAfterProgress = ruleState();
  budgetRequest.worker.onmessage({ data: progressMessage(budgetRequest, "PROGRESS", progress.point) });
  progress.timeout[1].callback();
  assert.equal(ruleState(), replayAfterProgress, "entering replay cancels old progress");
  app.handleExitReplay();
  await configure({ choice: "minimax", depth: 4 }, { choice: "human" });
  budgetRequest = nextRequest(); progress = beginProgress(budgetRequest);
  app.roomStatus.value = "waiting";
  const joinedAfterProgress = ruleState();
  budgetRequest.worker.onmessage({ data: progressMessage(budgetRequest, "PROGRESS", progress.point) });
  progress.timeout[1].callback();
  assert.equal(ruleState(), joinedAfterProgress, "leaving solo play rejects old progress");
  app.roomStatus.value = "solo";
  // Use the actual publisher for root-v2. A dropped final RESULT models a
  // Worker that stalls after its first rule-checked candidate was sent.
  app.selectedStartingPoints.value = { rootMode: "add" };
  await configure({ choice: "minimax", depth: 4 }, { choice: "human" });
  budgetRequest = nextRequest();
  assert.equal(budgetRequest.message.serializedState.rootRulesVersion, "root-v2");
  const rootRevision = controller.engine.positionRevision;
  const previousSelf = globalThis.self;
  const publishedProgress = [];
  globalThis.self = { postMessage: message => {
    if (message.type === "PROGRESS") publishedProgress.push(message);
    if (["READY", "PROGRESS"].includes(message.type)) budgetRequest.worker.onmessage({ data: message });
  } };
  try {
    await import("../AIWorker.js?verify-root-progress-20261112");
    await globalThis.self.onmessage({ data: { ...budgetRequest.message, depth: 1, timeLimitMs: 100 } });
  } finally { globalThis.self = previousSelf; }
  assert.ok(publishedProgress.length > 0, "the real root-v2 Worker must publish a legal placement");
  const rootTimeout = [...timers].find(([, timer]) => timer.delay === 3300);
  assert.ok(rootTimeout, "the real READY message must arm the decision watchdog");
  timers.delete(rootTimeout[0]); rootTimeout[1].callback();
  assert.equal(controller.engine.positionRevision, rootRevision + 1,
    "root-v2 must retain the actual Worker's legal progress candidate at the deadline");
  assert.equal(app.aiDuelPaused.value, false, "a verified root-v2 fallback keeps the match playable");
  assert.equal(budgetRequest.worker.terminated, true);
  app.selectedStartingPoints.value = {};
  // Fake monotonic time exercises deadline decisions even if timer callbacks are delayed.
  const realPerformance = globalThis.performance;
  let fakeNow = 1000;
  Object.defineProperty(globalThis, "performance", { configurable: true, value: { now: () => fakeNow } });
  try {
    await configure({ choice: "minimax", depth: 2 }, { choice: "human" });
    const queued = [...timers].find(([, timer]) => timer.delay <= 400);
    assert.ok(queued);
    const queueRevision = controller.engine.positionRevision;
    fakeNow += 10000;
    timers.delete(queued[0]); queued[1].callback();
    assert.equal(controller.engine.positionRevision, queueRevision, "expired queue cannot execute an action");
    assert.equal(app.aiDuelPaused.value, true);
    app.toggleAiDuel();
    const capped = nextRequest();
    fakeNow += 9900;
    capped.worker.onmessage({ data: progressMessage(capped, "READY") });
    const point = controller.engine.getLegalMoves(capped.message.aiPlayer)[0].point;
    capped.worker.onmessage({ data: progressMessage(capped, "PROGRESS", point) });
    const totalTimer = [...timers].find(([, timer]) => timer.delay === 100);
    assert.ok(totalTimer, "late READY cannot extend the absolute deadline");
    const beforeCapped = controller.engine.positionRevision;
    fakeNow += 100;
    timers.delete(totalTimer[0]); totalTimer[1].callback();
    assert.equal(controller.engine.positionRevision, beforeCapped, "expired progress is not played");
    assert.equal(app.aiDuelPaused.value, true);
    app.toggleAiDuel();
    const late = nextRequest();
    const beforeLate = controller.engine.positionRevision;
    fakeNow += 10000;
    reply(late);
    assert.equal(controller.engine.positionRevision, beforeLate, "a result delivered after deadline is rejected even before its timer runs");
    assert.equal(app.aiDuelPaused.value, true);
    await configure({ choice: "gail" }, { choice: "human" });
    const failedLate = nextRequest();
    fakeNow += 9000;
    console.error = () => {};
    try {
      failedLate.worker.onmessage({ data: { ...progressMessage(failedLate, "ERROR"), message: "synthetic load failure" } });
    } finally { console.error = originalConsoleError; }
    const fallback = nextRequest();
    assert.equal(fallback.message.strategy, "minimax");
    assert.ok([...timers.values()].some((timer) => timer.delay === 1000), "automatic model fallback retains the original turn deadline");
    const beforeFallback = controller.engine.positionRevision;
    fakeNow += 1000;
    reply(fallback);
    assert.equal(controller.engine.positionRevision, beforeFallback, "automatic fallback cannot apply after the original deadline");
    assert.equal(app.aiDuelPaused.value, true);
  } finally { Object.defineProperty(globalThis, "performance", { configurable: true, value: realPerformance }); }
  assert.ok(timingLogs.length > 0, "the opt-in diagnostic must produce readable entries");
  for (const entry of timingLogs) {
    assert.equal(typeof entry, "string", "browser console readers need serialized diagnostics");
    const event = JSON.parse(entry);
    assert.equal(typeof event.stage, "string");
    assert.ok(Number.isFinite(event.elapsedMs) && event.elapsedMs >= 0);
    assert.ok(Object.keys(event).every((key) => ["stage", "elapsedMs", "fallback"].includes(key)));
  }
  console.log("PASS live AI budget fallback, history mismatch, reset, undo, replay, room transition and late result");
  console.log("verify-local-ai-session: PASS (explicit start, AI PASS application, red first, independent models/depths/seeds, saved roles/pause, swap cancellation, replay restoration, reset, new-rule contribution exclusion)");
} finally {
  console.info = originalConsoleInfo;
  for (const unmount of unmounts) unmount();
}
