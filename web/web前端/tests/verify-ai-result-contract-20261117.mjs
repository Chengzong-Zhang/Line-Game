import assert from "node:assert/strict";
import GameController from "../GameController.js";
import GameEngine from "../GameEngine.js";
import { captureWorkerRequest, serializeEngineState } from "../AIStateProtocol.js";

const noop = () => {}, timers = new Map(), unmounts = [], workers = [];
let timerId = 0;
globalThis.setTimeout = (callback, delay = 0) => { const id = ++timerId; timers.set(id, { callback, delay }); return id; };
globalThis.clearTimeout = id => timers.delete(id);
function runTimers(delay = 0) {
  for (const [id, timer] of [...timers]) if (timer.delay === delay) { timers.delete(id); timer.callback(); }
}
globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
globalThis.location = new URL("http://localhost:8876/");
globalThis.document = { body: { classList: { add: noop, remove: noop, toggle: noop } }, documentElement: { dataset: {} } };
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.Vue = { ref: value => ({ value }), shallowRef: value => ({ value }),
  computed: read => ({ get value() { return read(); } }), watch: noop, nextTick: async () => {},
  onMounted: noop, onBeforeUnmount: callback => unmounts.push(callback) };
globalThis.Worker = class {
  constructor() { this.messages = []; workers.push(this); }
  postMessage(message) { this.messages.push(message); }
  terminate() { this.terminated = true; }
};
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
async function makeAiTurn() {
  timers.clear(); workers.length = 0;
  const app = App.setup(), controller = makeController(app);
  await app.handleControllerReady(controller);
  await app.skipTutorial();
  app.updateLocalPlayer({ color: "BLACK", patch: { choice: "human" } });
  app.updateLocalPlayer({ color: "WHITE", patch: { choice: "minimax" } });
  assert.equal(await app.startLocalMatch(), true);
  const before = serializeEngineState(controller.engine);
  const move = controller.engine.getLegalMoves()[0];
  assert.ok(move);
  assert.equal(controller._applyMove(move.vertexId ?? move.point).success, true);
  runTimers(0);
  const worker = workers.at(-1);
  assert.ok(worker, "actual OnlineApp scheduling must create a Worker");
  const request = worker.messages.find(message => message.type === "COMPUTE");
  assert.ok(request, "actual Worker callback must receive COMPUTE");
  assert.ok(controller.engine.getLegalMoves().length > 0, "the injected empty result is tested in a position with legal non-PASS actions");
  return { app, controller, worker, request, before: serializeEngineState(controller.engine), prior: before };
}

try {
  for (const [label, payload] of [
    ["missing moves", {}], ["empty moves", { moves: [] }], ["null moves", { moves: null }],
    ["illegal action", { moves: [{ type: "move", point: [-1, -1] }] }],
  ]) {
    const { app, controller, worker, request, before } = await makeAiTurn();
    worker.onmessage({ data: { ...captureWorkerRequest(controller.engine, request.requestId), type: "RESULT", ...payload } });
    assert.deepEqual(serializeEngineState(controller.engine), before, `${label} must not change rules, history, or actor`);
    assert.equal(app.aiDuelPaused.value, true, `${label} must pause the AI match`);
    assert.match(app.boardHint.value, /AI|人工智能|失败|failure/i, `${label} must display failure feedback`);
  }

  {
    const { controller, worker, request, before } = await makeAiTurn();
    worker.onmessage({ data: { ...captureWorkerRequest(controller.engine, request.requestId), type: "RESULT", moves: [{ type: "pass", point: null }] } });
    assert.notDeepEqual(serializeEngineState(controller.engine), before, "explicit PASS remains an engine action");
    assert.equal(controller.engine.currentPlayer, "BLACK");
  }
  console.log("PASS OnlineApp RESULT contract: missing/empty/null/illegal results stop without a turn; explicit PASS executes (real setup, Worker callback, and controller path).");
} finally { for (const unmount of unmounts) unmount(); }
