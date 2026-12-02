import assert from "node:assert/strict";
import "../TopologyGameEngine.js";
import GameController from "../GameController.js";
import GameEngine from "../GameEngine.js";
import { serializeEngineState } from "../AIStateProtocol.js";
import { LOCAL_GAME_SESSION_STORAGE_KEY, TOPOLOGY_LOCAL_GAME_SESSION_STORAGE_KEY,
  loadLocalGameSession, loadTopologyLocalGameSession } from "../LocalGameSession.js";

const noop = () => {}, values = new Map(), timers = new Map(), unmounts = [];
let failedKey = null, failureName = "QuotaExceededError", timerId = 0;
globalThis.setTimeout = (callback, delay) => { const id = ++timerId; timers.set(id, { callback, delay }); return id; };
globalThis.clearTimeout = id => timers.delete(id);
globalThis.localStorage = {
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => {
    if (key === failedKey) { const error = new Error("CONTROLLED_STORAGE_FAILURE"); error.name = failureName; throw error; }
    values.set(key, String(value));
  },
  removeItem: key => values.delete(key),
};
globalThis.location = new URL("http://localhost:8876/");
globalThis.document = { body: { classList: { add: noop, remove: noop, toggle: noop } } };
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.Vue = { ref: value => ({ value }), shallowRef: value => ({ value }),
  computed: read => ({ get value() { return read(); } }), watch: noop, nextTick: async () => {},
  onMounted: noop, onBeforeUnmount: callback => unmounts.push(callback) };
globalThis.Worker = class { postMessage() {} terminate() {} };
const { default: App } = await import("../OnlineApp.js");

function makeController(app) {
  const settings = { gridSize: 7, playerCount: 2, rulesVersion: "territory-v3" };
  return Object.assign(Object.create(GameController.prototype), {
    options: { engine: settings }, engine: new GameEngine(settings),
    canvas: { style: {}, setAttribute: noop }, renderer: { invalidate: noop, render: noop, clearHintPoint: noop },
    _engineEpoch: 1, lastAction: null, lastMoves: {}, _networkUnsubscribers: [],
    multiplayerEnabled: false, localPlayer: null, roomReady: false, opponentConnected: false,
    _authoritativeSnapshotValid: true, _cancelTerritoryRefresh: noop, _scheduleTerritoryRefresh: noop,
    stateChangeListener: app.handleStateChange,
  });
}
function move(controller) {
  const next = controller.engine.getLegalMoves()[0];
  assert.ok(next, "fixture needs another legal move");
  assert.equal(controller._applyMove(next.vertexId ?? next.point).success, true);
}

try {
  for (const topology of [false, true]) for (const errorName of ["QuotaExceededError", "SecurityError"]) {
    values.clear(); timers.clear(); failedKey = null; failureName = errorName;
    const app = App.setup(), controller = makeController(app);
    await app.handleControllerReady(controller);
    assert.equal(await app.skipTutorial(), true);
    app.selectedHintEnabled.value = false;
    app.updateLocalPlayer({ color: "BLACK", patch: { choice: "human" } });
    app.updateLocalPlayer({ color: "WHITE", patch: { choice: "human" } });
    if (topology) assert.ok(app.selectTopologyPreset("cylinder"));
    assert.equal(await app.startLocalMatch(), true);
    move(controller);
    const key = topology ? TOPOLOGY_LOCAL_GAME_SESSION_STORAGE_KEY : LOCAL_GAME_SESSION_STORAGE_KEY;
    const lastSuccessfulSave = values.get(key);
    assert.equal(JSON.parse(lastSuccessfulSave).actions.length, 1);
    if (topology) {
      const engine = controller.engine;
      const originalEncode = engine.encodeTopologyState;
      engine.encodeTopologyState = () => { throw new Error("Simulated state encoding failure"); };
      try {
        move(controller);
        assert.equal(app.localGameSaveFailed.value, true);
        assert.equal(app.localGameActions.value.length, 2, "encoding failure must retain the committed action");
        assert.equal(values.get(key), lastSuccessfulSave);
      } finally {
        engine.encodeTopologyState = originalEncode;
      }
    }
    failedKey = key;
    if (!topology) move(controller);
    move(controller);
    const unsavedState = serializeEngineState(controller.engine);
    assert.equal(values.get(key), lastSuccessfulSave, "write failure preserves the previous successful checkpoint");
    assert.equal(app.localGameActions.value.length, 3, "the full in-memory prefix advances despite storage failure");
    assert.equal(app.localGameSaveFailed?.value, true, "failed writes need persistent visible status");
    assert.match(app.localGameSaveFailureMessage.value, /保存失败|save failed/i);
    for (const [id, timer] of [...timers]) if (timer.delay === 5000) { timers.delete(id); timer.callback(); }
    assert.equal(app.boardHint.value, app.localGameSaveFailureMessage.value,
      "the actionable failure stays visible after transient notices expire");
    app.language.value = "en";
    assert.match(app.localGameSaveFailureMessage.value, /save failed/i);
    app.replayMode.value = true;
    assert.equal(app.retryLocalSave(), false, "review mode cannot overwrite the live checkpoint");
    app.replayMode.value = false;
    app.tutorialActive.value = true;
    assert.equal(app.retryLocalSave(), false, "tutorial mode cannot overwrite the live checkpoint");
    app.tutorialActive.value = false;
    assert.equal(values.get(key), lastSuccessfulSave);
    assert.equal(app.retryLocalSave(), false, "a failed retry reports failure while storage is unavailable");
    assert.equal(values.get(key), lastSuccessfulSave);
    assert.deepEqual(serializeEngineState(controller.engine), unsavedState, "retry cannot change the active match");
    failedKey = null;
    assert.equal(app.retryLocalSave(), true, "retry saves the complete current prefix once storage recovers");
    assert.equal(app.localGameSaveFailed.value, false);
    assert.match(app.localGameResumeNotice.value, /已.*保存|saved/i);
    const restoredSave = topology ? loadTopologyLocalGameSession() : loadLocalGameSession();
    assert.equal(restoredSave.actions.length, 3);
    if (topology) assert.deepEqual(restoredSave.topologyState, controller.engine.encodeTopologyState());
    const refreshedApp = App.setup(), refreshed = makeController(refreshedApp);
    await refreshedApp.handleControllerReady(refreshed);
    assert.deepEqual(serializeEngineState(refreshed.engine), unsavedState,
      "a fresh app restores the entire successfully retried state, including history and actor");
  }
  assert.match(App.template, /localGameSaveFailed/);
  assert.match(App.template, /retryLocalSave/);
  console.log("PASS local save failure visibility, retained checkpoint, complete in-memory play, retry and fresh restore (ordinary/topology, quota/security)");
} finally { for (const unmount of unmounts) unmount(); }
