import assert from "node:assert/strict";
import GameController from "../GameController.js";
import GameEngine from "../GameEngine.js";
import { captureWorkerRequest, serializeEngineState } from "../AIStateProtocol.js";
import { createSurfacePreset } from "../BoardPresets.js";
import { TOPOLOGY_AI_ROUTE } from "../TopologyAIAdapter.js";
import { applyRootTacticalOverlay } from "../RootTacticalOverlay.js";
import "../TopologyGameEngine.js";

// Controlled interface harness: Vue, DOM, timers, and Worker are stubbed;
// OnlineApp.setup, request capture, RESULT callback, controller actions, and
// native GameEngine transitions and root-action enumeration are real. Forced
// no-move and root-only states use narrow predicate stubs, explicitly marked
// below, because naturally constructing these exact interface fixtures is
// not part of this contract.
const noop = () => {}, timers = new Map(), unmounts = [], workers = [];
let timerId = 0;
globalThis.setTimeout = (callback, delay = 0) => { const id = ++timerId; timers.set(id, { callback, delay }); return id; };
globalThis.clearTimeout = id => timers.delete(id);
function runTimers(delay = 0) { for (const [id, timer] of [...timers]) if (timer.delay === delay) { timers.delete(id); timer.callback(); } }
globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
globalThis.location = new URL("http://localhost:8876/");
globalThis.document = { body: { classList: { add: noop, remove: noop, toggle: noop } }, documentElement: { dataset: {} } };
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.Vue = { ref: value => ({ value }), shallowRef: value => ({ value }),
  computed: read => ({ get value() { return read(); } }), watch: noop, nextTick: async () => {},
  onMounted: noop, onBeforeUnmount: callback => unmounts.push(callback) };
globalThis.Worker = class { constructor() { this.messages = []; workers.push(this); } postMessage(message) { this.messages.push(message); } terminate() {} };
const { default: App } = await import("../OnlineApp.js");

function makeController(app, settings) {
  return Object.assign(Object.create(GameController.prototype), {
    options: { engine: settings }, engine: new GameEngine(settings),
    canvas: { style: {}, setAttribute: noop }, renderer: { invalidate: noop, render: noop, clearHintPoint: noop },
    _engineEpoch: 1, lastAction: null, lastMoves: {}, _networkUnsubscribers: [],
    multiplayerEnabled: false, localPlayer: null, roomReady: false, opponentConnected: false,
    _authoritativeSnapshotValid: true, _cancelTerritoryRefresh: noop, _scheduleTerritoryRefresh: noop,
    stateChangeListener: app.handleStateChange,
  });
}
async function fixture({ playerCount = 2, rootMode, topology = false, whiteChoice = "minimax" } = {}) {
  timers.clear(); workers.length = 0;
  const app = App.setup(), settings = { gridSize: 7, playerCount, rulesVersion: "territory-v3", ...(rootMode ? { rootMode } : {}) };
  const controller = makeController(app, settings);
  await app.handleControllerReady(controller);
  await app.skipTutorial();
  if (playerCount !== 2) app.selectedPlayerCount.value = playerCount;
  if (topology) assert.ok(app.selectTopologyPreset("cylinder"));
  if (rootMode) app.updateStartingPoints({ rootMode, startingPointMode: "default" });
  app.updateLocalPlayer({ color: "BLACK", patch: { choice: "human" } });
  app.updateLocalPlayer({ color: "WHITE", patch: { choice: whiteChoice } });
  if (playerCount > 2) app.updateLocalPlayer({ color: "PURPLE", patch: { choice: "human" } });
  assert.equal(await app.startLocalMatch(), true);
  const move = controller.engine.getLegalMoves()[0];
  assert.ok(move);
  assert.equal(controller._applyMove(move.vertexId ?? move.point).success, true);
  runTimers(0);
  const worker = workers.at(-1), request = worker?.messages.find(message => message.type === "COMPUTE");
  assert.ok(worker && request, "the actual app schedule must issue a Worker request");
  return { app, controller, worker, request };
}
function result(controller, request, extra = {}) {
  const identity = captureWorkerRequest(controller.engine, request.requestId);
  return { ...identity, type: "RESULT", ...extra };
}

try {
  {
    const { app, controller, worker, request } = await fixture();
    // Controlled interface fixture: suppress legal placements and report the
    // native no-nonpass predicate false; game remains live and skipTurn itself
    // remains the real native transition. This isolates legacy [] semantics.
    controller.engine._hasValidMoves = () => false;
    controller.engine._hasAnyNonPassAction = () => false;
    assert.equal(controller.engine.gameOver, false);
    assert.equal(controller.engine._hasAnyNonPassAction("WHITE"), false);
    worker.onmessage({ data: result(controller, request, { moves: [] }) });
    assert.equal(controller.engine.currentPlayer, "BLACK", "legacy generic [] remains forced PASS only with confirmed no-action result");
    assert.equal(app.aiDuelPaused.value, false);
  }

  {
    const { app, controller, worker, request } = await fixture({ rootMode: "relocate" });
    // First let WHITE add a native connected node via a legal placement, then
    // give BLACK a turn so WHITE's root relocation is now a legal non-pass.
    const enemyStates = new Set(Object.values(controller.engine._getPlayerStates("BLACK")));
    const whiteMove = controller.engine.getLegalMoves().find(move =>
      !controller.engine._isInProtectionZone(move.point, "WHITE")
      && !controller.engine.getAdjacentPositions(move.point).some(point => enemyStates.has(controller.engine.getStateAt(point))));
    assert.ok(whiteMove, "fixture needs a safe WHITE node to support root relocation");
    worker.onmessage({ data: result(controller, request, { moves: [{ type: "move", point: whiteMove.point }] }) });
    const whitePointKeys = new Set(controller.engine._getPlayerNodes("WHITE").map(point => point.join(",")));
    const blackMove = controller.engine.getLegalMoves().find(move =>
      !whitePointKeys.has(move.point.join(","))
      && !controller.engine.getAdjacentPositions(move.point).some(point => whitePointKeys.has(point.join(","))));
    assert.ok(blackMove, "fixture needs a BLACK reply away from the WHITE root path");
    assert.equal(controller._applyMove(blackMove.point).success, true);
    runTimers(0);
    const nextWorker = workers.at(-1), nextRequest = nextWorker.messages.filter(message => message.type === "COMPUTE").at(-1);
    assert.ok(controller.engine.getLegalRootActions("WHITE").length > 0,
      `fixture must retain a native legal root action (mode=${controller.engine.rootMode}, roots=${JSON.stringify(controller.engine.getRoots("WHITE"))}, nodes=${JSON.stringify(controller.engine._getPlayerNodes("WHITE"))}, edges=${JSON.stringify([...controller.engine.edges.WHITE])})`);
    const before = serializeEngineState(controller.engine);
    // Controlled fixture: suppress ordinary placements only. Native
    // getLegalRootActions and _hasAnyNonPassAction remain intact, proving the
    // root action itself prevents legacy empty-list PASS compatibility.
    controller.engine._hasValidMoves = () => false;
    assert.equal(controller.engine._hasAnyNonPassAction("WHITE"), true, "root actions count as legal non-PASS actions");
    nextWorker.onmessage({ data: result(controller, nextRequest, { moves: [] }) });
    assert.deepEqual(serializeEngineState(controller.engine), before, "empty [] cannot hide an available root action or advance to PASS");
    assert.equal(app.aiDuelPaused.value, true);
  }

  {
    const { app, controller, worker, request } = await fixture({ playerCount: 3 });
    assert.equal(request.strategy, "multiplayer", "three-seat empty-list check must enter the existing multiplayer guard");
    const before = serializeEngineState(controller.engine);
    const modelInfo = { id: request.modelId };
    worker.onmessage({ data: result(controller, request, { type: "READY", strategy: request.strategy, modelInfo }) });
    worker.onmessage({ data: result(controller, request, { strategy: request.strategy, modelInfo, moves: [] }) });
    assert.deepEqual(serializeEngineState(controller.engine), before, "multi-seat empty results retain their existing error path");
    assert.equal(app.aiDuelPaused.value, true);
  }

  {
    const { app, controller, worker, request } = await fixture({ topology: true });
    assert.equal(request.strategy, "topology-generic", "topology empty-list check must enter the topology-specific guard");
    const modelInfo = { route: TOPOLOGY_AI_ROUTE };
    assert.equal(modelInfo.route, "topology-generic-search-v1", "topology result route is explicitly bound to the selected adapter");
    const before = serializeEngineState(controller.engine);
    worker.onmessage({ data: result(controller, request, {
      strategy: "topology-generic", boardHash: controller.engine.boardHash,
      modelInfo, moves: [],
    }) });
    assert.deepEqual(serializeEngineState(controller.engine), before, "topology empty results retain their existing error path");
    assert.equal(app.aiDuelPaused.value, true);
  }

  {
    const { controller, worker, request } = await fixture();
    const before = serializeEngineState(controller.engine);
    const stale = result(controller, { requestId: request.requestId + 99 }, { moves: [{ type: "pass", point: null }] });
    worker.onmessage({ data: stale });
    assert.deepEqual(serializeEngineState(controller.engine), before, "a result from an older request is ignored");
  }

  {
    const engine = new GameEngine({ gridSize: 5, playerCount: 2, rulesVersion: "territory-v3", rootMode: "relocate" });
    const before = engine._captureReplayState();
    const ranked = [{ point: [1, 0], score: 2 }, { point: [0, 1], score: 1 }];
    const overlay = applyRootTacticalOverlay(engine, "BLACK", ranked);
    assert.equal(overlay.receipt.status, "not-applicable");
    assert.equal(overlay.receipt.complete, false);
    assert.deepEqual(overlay.moves, ranked);
    assert.deepEqual(engine._captureReplayState(), before, "relocate direct overlay is not applicable and does not mutate state");
  }

  console.log("PASS compatibility: controlled generic forced-pass interface, root-only no-pass guard, multi/topology errors, stale request, and relocate tactical overlay.");
} finally { for (const unmount of unmounts) unmount(); }
