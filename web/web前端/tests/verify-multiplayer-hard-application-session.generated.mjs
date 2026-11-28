// Derived from web/web前端/tests/verify-multiplayer-ui-session.mjs; source SHA256 fbfc75832464cca81f45622657a1f1b000325116dc5e54a0525e57509d369abc.
import assert from "node:assert/strict";
import { localAIWorkerRoute } from "../LocalAIWorkerFactory.js";
import GameController from "../GameController.js";
import GameEngine from "../GameEngine.js";
import { createReplayDocument, validateReplayDocument, serializeRuleState } from "../ReplayCodec.js";
import { LOCAL_PLAYER_COLORS, MULTIPLAYER_AI_CHOICES, MULTIPLAYER_ULTIMATE_AVAILABLE, localMatchActors, localPlayerChoices, localPlayerProfile, normalizeLocalPlayers } from "../LocalAIModes.js";
import { createLocalGameSession, persistLocalGameSession, loadLocalGameSession } from "../LocalGameSession.js";
import { TrainingContribution } from "../TrainingContribution.js";
import LocalPlayerSetup from "../LocalPlayerSetup.js";
import { getTexts } from "../OnlineAppI18n.js";

// Real controller/rules, controlled browser timers and Worker replies. This is
// an orchestration regression; native browser/Worker latency is a separate gate.
const values = new Map(), timers = new Map(), workers = [], unmounts = [];
const noop = () => {};
let timerSequence = 0, uploads = 0;
globalThis.setTimeout = (callback, delay) => { const id = ++timerSequence; timers.set(id, { callback, delay }); return id; };
globalThis.clearTimeout = (id) => timers.delete(id);
globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: (key) => values.delete(key) };
globalThis.location = new URL("http://localhost:8876/");
globalThis.document = { body: { classList: { toggle: noop, remove: noop } } };
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.fetch = async () => { uploads++; throw new Error("New multiplayer games must remain outside the reviewed training inbox"); };
globalThis.Vue = {
  ref: (value) => ({ value }), shallowRef: (value) => ({ value }),
  computed: (read) => ({ get value() { return read(); } }), watch: noop,
  nextTick: async () => {}, onMounted: noop, onBeforeUnmount: (callback) => unmounts.push(callback),
};
globalThis.Worker = class {
  constructor(url) { workers.push(this); this.url = String(url); this.messages = []; }
  postMessage(message) { this.messages.push(message); }
  terminate() { this.terminated = true; }
};
const { default: App } = await import("../OnlineApp.js");
const app = App.setup();
const settings = { playerCount: 3, gridSize: 5, startPlayer: "BLACK", rulesVersion: "territory-v2", hintEnabled: false };
const controller = Object.assign(Object.create(GameController.prototype), {
  canvas: { style: {}, setAttribute: noop }, options: { engine: settings }, engine: new GameEngine(settings),
  renderer: { invalidate: noop, render: noop, clearHintPoint: noop }, _engineEpoch: 0,
  _cancelTerritoryRefresh: noop, _scheduleTerritoryRefresh: noop, multiplayerEnabled: false,
  localPlayer: null, roomReady: false, opponentConnected: false, networkManager: null,
  lastAction: null, _networkUnsubscribers: [], _authoritativeSnapshotValid: true, stateChangeListener: app.handleStateChange,
});
const state = () => JSON.stringify(serializeRuleState(controller.engine));
async function configure(count, boardShape = count === 3 ? "triangle" : "hexagon", onlyChoice) {
  app.selectedPlayerCount.value = count;
  app.selectedBoardShape.value = boardShape;
  app.selectedGridSize.value = 5;
  app.selectedStartPlayer.value = "BLACK";
  for (const [index, color] of LOCAL_PLAYER_COLORS.slice(0, count).entries()) {
    app.updateLocalPlayer({ color, patch: { choice: onlyChoice ?? MULTIPLAYER_AI_CHOICES[index % 3] } });
  }
  assert.equal(await app.startLocalMatch(), true);
}
function nextRequest() {
  const scheduled = [...timers].find(([, timer]) => timer.delay === 0);
  assert.ok(scheduled, "multiplayer AI should start without an artificial thinking delay");
  timers.delete(scheduled[0]); scheduled[1].callback();
  const worker = workers.at(-1), message = worker.messages.at(-1);
  assert.equal(message.strategy, "multiplayer");
  const profiles = LOCAL_PLAYER_COLORS.slice(0, controller.engine.playerCount).map(player => localPlayerProfile(app.activeLocalPlayers.value[player], controller.engine.playerCount, controller.engine.gridSize, controller.engine.boardShape));
  assert.equal(worker.url, localAIWorkerRoute(controller.engine, profiles).url.href);
  return { worker, message };
}
function ready({ worker, message }, overrides = {}) {
  worker.onmessage({ data: {
    type: "READY", requestId: message.requestId, strategy: message.strategy,
    positionRevision: message.serializedState.positionRevision, rulesVersion: message.serializedState.rulesVersion,
    currentPlayer: message.aiPlayer, modelInfo: { id: message.modelId }, ...overrides,
  } });
}
function reply({ worker, message }, overrides = {}, withReady = true) {
  if (withReady) ready({ worker, message });
  worker.onmessage({ data: {
    type: "RESULT", requestId: message.requestId, strategy: message.strategy,
    positionRevision: message.serializedState.positionRevision, rulesVersion: message.serializedState.rulesVersion,
    currentPlayer: message.aiPlayer, modelInfo: { id: message.modelId },
    moves: [{ point: controller.engine.getLegalMoves()[0]?.point }], ...overrides,
  } });
}
function quietError(run) {
  const original = console.error; console.error = noop;
  try { run(); } finally { console.error = original; }
}
function refuseUltimate(request) {
  quietError(() => reply(request, { type: "ERROR", code: "ULTIMATE_NOT_QUALIFIED", message: "Ultimate is not qualified" }, false));
}
let sessions = 0, replays = 0;
try {
  app.handleControllerReady(controller); await app.skipTutorial(); app.selectedHintEnabled.value = false;
  for (const count of [3, 4, 5, 6]) {
    const active = LOCAL_PLAYER_COLORS.slice(0, count), boardShape = count === 3 ? "triangle" : "hexagon";
    for (const choice of MULTIPLAYER_AI_CHOICES) {
      const expectedId = `multiplayer-${choice.slice(3)}-v1`;
      await configure(count, boardShape, choice);
      const request = nextRequest();
      assert.equal(request.message.modelId, expectedId);
      if (choice === "ai-ultimate") {
        const before = state();
        refuseUltimate(request);
        assert.equal(state(), before);
        assert.equal(app.localGameActions.value.length, 0);
        assert.equal(app.aiDuelPaused.value, true);
        assert.equal(request.worker.terminated, true);
        assert.equal(app.localGameResumeNotice.value, getTexts(app.language.value).localUltimateUnavailable);
      } else {
        reply(request);
        assert.equal(app.localGameActions.value.length, 1);
        app.toggleAiDuel();
      }
      const restored = App.setup();
      assert.equal(restored.aiDuelPaused.value, true);
      for (const color of active) assert.equal(restored.activeLocalPlayers.value[color].choice, choice, "refresh must not collapse a difficulty into a legacy profile");
      if (choice === "ai-ultimate") {
        app.toggleAiDuel();
        const retry = nextRequest();
        assert.equal(retry.message.modelId, expectedId);
        refuseUltimate(retry);
        assert.equal(app.aiDuelPaused.value, true);
        assert.equal(loadLocalGameSession().match.players.BLACK.choice, choice);
      }
      sessions++;
    }
    await configure(count);
    const visited = new Set(), createdBefore = workers.length;
    for (let turn = 0; turn < count; turn++) {
      const request = nextRequest(); visited.add(request.message.aiPlayer);
      const profile = localPlayerProfile(app.activeLocalPlayers.value[request.message.aiPlayer], count, 5, boardShape);
      assert.equal(request.message.modelId, profile.modelId); reply(request);
    }
    assert.equal(visited.size, count, "available mixed difficulty seats must advance independently");
    assert.equal(workers.length-createdBefore,1,"mixed seats must retain one Hard-capable Worker");
    const liveState = state(), liveActions = JSON.stringify(app.localGameActions.value);
    const actors = localMatchActors(app.activeLocalPlayers.value, count, 5, boardShape);
    const replay = await createReplayDocument({ ...settings, playerCount: count, boardShape }, app.localGameActions.value, { actors });
    assert.deepEqual(replay.extensions.actors, actors);
    assert.equal((await validateReplayDocument(replay)).success, true);
    const corrupted = structuredClone(replay); corrupted.extensions.actors.BLACK.modelId = "multiplayer-fake-v1";
    assert.equal((await validateReplayDocument(corrupted)).success, false, "unknown model identities cannot enter replay metadata");
    const altered = structuredClone(replay); altered.extensions.actors.BLACK.modelId = "multiplayer-medium-v1";
    assert.equal((await validateReplayDocument(altered)).success, false, "valid actor changes must still invalidate the document hash");
    await assert.rejects(createReplayDocument({ ...settings, playerCount: count, boardShape }, [], { actors: { BLACK: actors.BLACK } }), /棋手/);
    app.toggleAiDuel(); await app.handleStartReplay();
    assert.equal(app.replayMode.value, true); app.handleSeekReplay(0); app.handleExitReplay();
    assert.equal(state(), liveState); assert.equal(JSON.stringify(app.localGameActions.value), liveActions);
    assert.equal(app.aiDuelPaused.value, true); replays++;

    const otherShape = boardShape === "hexagon" ? "triangle" : "hexagon";
    assert.deepEqual(localPlayerChoices(count, otherShape), ["human", "ai-easy", "ai-hard"]);
    for (const choice of ["ai-easy", "ai-hard"]) {
      const players = normalizeLocalPlayers({ BLACK: { choice } }, count, otherShape);
      const session = createLocalGameSession({ ...settings, playerCount: count, boardShape: otherShape }, [], { players, started: true, paused: true });
      assert.equal(persistLocalGameSession(session, globalThis.localStorage), true);
      assert.equal(loadLocalGameSession().match.players.BLACK.choice, choice);
      assert.equal(localPlayerProfile(players.BLACK, count, 5, otherShape).modelId, `multiplayer-${choice.slice(3)}-v1`);
    }
    for (const language of ["zh", "en"]) {
      const component = LocalPlayerSetup.setup({ texts: getTexts(language), playerCount: count, boardShape, players: app.activeLocalPlayers.value });
      assert.deepEqual(component.choices.value, ["human", ...MULTIPLAYER_AI_CHOICES]);
      assert.equal(component.choiceAvailable("ai-ultimate"), MULTIPLAYER_ULTIMATE_AVAILABLE);
      assert.deepEqual(MULTIPLAYER_AI_CHOICES.map(component.choiceLabel), language === "zh" ? ["简单AI", "中等AI", "困难AI", "终极AI"] : ["Easy", "Medium", "Hard", "Ultimate"]);
    }
  }
  for (const overrides of [{ modelInfo: { id: "multiplayer-medium-v1" } }, { strategy: "hex-player" }, { moves: [] }]) {
    await configure(6, "hexagon", "ai-hard");
    const request = nextRequest(), before = state(); quietError(() => reply(request, overrides));
    assert.equal(state(), before); assert.equal(app.aiDuelPaused.value, true);
    assert.equal(request.worker.terminated, true);
  }
  await configure(6, "hexagon", "ai-hard");
  const pending = nextRequest(), beforeTimeout = state();
  assert.equal(app.aiLoading.value, true);
  assert.equal([...timers.values()].some(timer => timer.delay === 2000), false, "thinking watchdog must not include model loading");
  const loading = [...timers].find(([, timer]) => timer.delay === 15000);
  assert.ok(loading, "model loading must have its own bounded watchdog");
  for (const overrides of [{requestId:pending.message.requestId-1}, {positionRevision:pending.message.serializedState.positionRevision+1},
    {currentPlayer:"WHITE"}, {rulesVersion:"wrong"}, {strategy:"hex-player"}, {modelInfo:{id:"multiplayer-medium-v1"}}]) {
    ready(pending, overrides);
    assert.equal(timers.has(loading[0]), true, "foreign READY must retain the original loading deadline");
    assert.equal(app.aiLoading.value, true);
    assert.equal(state(), beforeTimeout);
  }
  reply(pending, {}, false);
  assert.equal(state(), beforeTimeout, "RESULT before READY cannot bypass the handshake");
  assert.equal(timers.has(loading[0]), true);
  ready(pending);
  assert.equal(app.aiLoading.value, false);
  assert.equal(app.aiThinking.value, true);
  assert.equal(timers.has(loading[0]), false);
  const timeout = [...timers].find(([, timer]) => timer.delay === 2000);
  assert.ok(timeout, "the multiplayer watchdog must bound a stuck Worker");
  ready(pending);
  assert.equal(timers.has(timeout[0]), true, "duplicate READY must not extend thinking time");
  timers.delete(timeout[0]); timeout[1].callback(); reply(pending);
  assert.equal(state(), beforeTimeout); assert.equal(app.aiDuelPaused.value, true);
  assert.equal(app.activeLocalPlayers.value.BLACK.choice, "ai-hard");
  app.toggleAiDuel(); const afterRetry = nextRequest();
  assert.notEqual(afterRetry.message.requestId, pending.message.requestId);
  const retryLoading = [...timers].find(([, timer]) => timer.delay === 15000);
  const beforeForeignWorker = state();
  const foreignWorkerWithCurrentId = { worker: pending.worker, message: afterRetry.message };
  ready(foreignWorkerWithCurrentId); reply(foreignWorkerWithCurrentId, {}, false);
  assert.equal(state(),beforeForeignWorker,"terminated Worker cannot use a current request identity");
  assert.equal(timers.has(retryLoading[0]),true); assert.equal(app.aiLoading.value,true);
  ready(pending);
  assert.equal(timers.has(retryLoading[0]), true, "late READY from a terminated Worker cannot unlock a new request");
  assert.equal(app.aiLoading.value, true);
  reply(afterRetry);
  assert.notEqual(state(), beforeTimeout);

  await configure(4, "hexagon", "ai-ultimate");
  const loadingRequest = nextRequest(), beforeLoadingTimeout = state();
  const loadingTimeout = [...timers].find(([, timer]) => timer.delay === 15000);
  timers.delete(loadingTimeout[0]); loadingTimeout[1].callback();
  assert.equal(app.aiDuelPaused.value, true);
  assert.equal(app.aiLoading.value, false);
  assert.equal(app.aiThinking.value, false);
  assert.equal(loadingRequest.worker.terminated, true);
  assert.equal(state(), beforeLoadingTimeout);
  assert.equal(loadLocalGameSession().match.players.BLACK.choice, "ai-ultimate");
  app.toggleAiDuel(); const loadingRetry = nextRequest();
  assert.notEqual(loadingRetry.message.requestId, loadingRequest.message.requestId);
  ready(loadingRequest); assert.equal(app.aiLoading.value, true);
  app.toggleAiDuel();
  assert.equal(loadingRetry.worker.terminated, true);
  assert.equal(app.aiLoading.value, false);
  ready(loadingRetry); assert.equal(app.aiThinking.value, false);
  assert.equal([...timers.values()].some(timer => [2000,15000].includes(timer.delay)), false, "cancel clears both phases' watchdogs");

  await configure(4,"triangle","ai-hard");
  const genericRequest=nextRequest(); assert.match(genericRequest.worker.url,/\/AIWorker\.js\?/); reply(genericRequest); app.toggleAiDuel();
  await configure(6,"hexagon","ai-hard");
  const oldMatchRequest=nextRequest();
  await configure(3,"triangle","ai-hard");
  assert.equal(oldMatchRequest.worker.terminated,true);
  const newMatchRequest=nextRequest(),beforeRestartReply=state();
  reply({worker:oldMatchRequest.worker,message:newMatchRequest.message});
  assert.equal(state(),beforeRestartReply,"restart/player-count change must reject old Worker replies");
  reply(newMatchRequest);app.toggleAiDuel();
  const contribution = new TrainingContribution({ storage: { getItem: () => null, setItem: noop } });
  const actors = localMatchActors({ BLACK: { choice: "ai-hard" } }, 3, 5, "triangle");
  assert.equal(await contribution.enqueue(settings, [{ type: "skip" }, { type: "skip" }, { type: "skip" }], { actors }), false);
  assert.equal(contribution.queue.length, 0); await contribution.flush(); assert.equal(uploads, 0);
  console.log(JSON.stringify({ status: "PASS_MULTIPLAYER_HARD_APPLICATION_SESSION", sessions, replays, scope: "controlled Worker orchestration; real rule engine; no browser performance claim", checks: ["actual app factory routes native Hard and mixed seats to one bundle", "generic Hard stays on ordinary worker", "old worker cannot forge new request identity after retry or restart", "four distinct profiles across 3–6 seats", "mixed difficulties", "zero artificial delay", "save/restore", "optional hash-bound replay actors", "foreign/empty replies fail closed", "15-second loading and READY-triggered 2-second thinking watchdog", "stale/wrong/duplicate READY never extends deadlines", "RESULT before READY ignored", "loading timeout/cancel/save/retry", "generic board easy/hard", "bilingual options and ultimate release gate", "new actor contribution isolation"] }));
} finally { unmounts.forEach((dispose) => dispose()); }
