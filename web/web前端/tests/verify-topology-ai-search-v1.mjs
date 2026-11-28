import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import "../TopologyGameEngine.js";
import { GameEngine } from "../GameEngine.js";
import { serializeEngineState, captureWorkerRequest, isWorkerResultForRequest } from "../AIStateProtocol.js";
import { searchTopologyMoves } from "../TopologySearchAI.js";
import { TOPOLOGY_AI_ROUTE } from "../TopologyAIAdapter.js";
import { makeTriangularPatchDefinition } from "./fixtures/board-topology-v1-fixtures.mjs";

// Execute the actual browser worker module in an isolated Node worker thread;
// the adapter only supplies self.postMessage and forwards browser-like events.
const workerUrl = new URL("../AIWorker.js", import.meta.url).href;
const adapter = `const { parentPort, workerData } = require('node:worker_threads');
globalThis.self = { postMessage: (value) => parentPort.postMessage(value) };
import(workerData).then(() => parentPort.on('message', (data) => self.onmessage({ data })))
  .catch((error) => { throw error; });`;
const startWorker = () => new Worker(adapter, { eval: true, workerData: workerUrl });
const invoke = (worker, data) => new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error("worker test timeout")), 15000);
  worker.once("message", (value) => { clearTimeout(timeout); resolve(value); });
  worker.once("error", (error) => { clearTimeout(timeout); reject(error); });
  worker.postMessage(data);
});

const definition = makeTriangularPatchDefinition({ width: 5, height: 3 });
const game = new GameEngine({ boardDefinition: definition });
const before = game.getTopologyRuleState();
const beforeCapture = game._captureTopologyState();
const originalBatch = game._isReplayingBatch, originalDefer = game.deferTerritoryUpdates;
const limited = searchTopologyMoves(game, { maxNodes: 1, maxDepth: 2, timeLimitMs: 5000 });
assert.equal(limited.searchInfo.budgetExceeded, true);
assert.deepEqual(game.getTopologyRuleState(), before, "budget exit restores complete state and history");
assert.deepEqual(game._captureTopologyState(), beforeCapture, "budget exit also restores caches and revisions");
assert.equal(game._isReplayingBatch, originalBatch);
assert.equal(game.deferTerritoryUpdates, originalDefer);

const originalScoreboard = game.getScoreboard;
game.getScoreboard = () => { throw new Error("injected evaluation failure"); };
assert.throws(() => searchTopologyMoves(game, { maxDepth: 1, timeLimitMs: 5000 }), /injected evaluation failure/);
game.getScoreboard = originalScoreboard;
assert.deepEqual(game.getTopologyRuleState(), before, "exception restores complete state and history");
assert.deepEqual(game._captureTopologyState(), beforeCapture, "exception also restores caches and revisions");
assert.equal(game._isReplayingBatch, originalBatch);
assert.equal(game.deferTerritoryUpdates, originalDefer);

const worker = startWorker();
try {
  const requestId = "topology-live-worker-1";
  const request = captureWorkerRequest(game, requestId);
  const payload = { type: "COMPUTE", requestId, strategy: "topology-generic",
    serializedState: serializeEngineState(game), aiPlayer: game.currentPlayer,
    depth: 1, topN: 1, timeLimitMs: 2000 };
  const result = await invoke(worker, payload);
  assert.equal(result.type, "RESULT", result.message);
  assert.equal(result.strategy, "topology-generic");
  assert.equal(result.modelInfo.route, TOPOLOGY_AI_ROUTE);
  assert.equal(isWorkerResultForRequest(game, request, result), true);
  assert.equal(result.boardHash, game.boardHash);
  assert.equal(result.moves.length, 1);
  const chosen = result.moves[0];
  assert.equal(chosen.type, "move");
  assert.ok(game.validPositions.includes(chosen.vertexId));
  assert.equal(chosen.point, chosen.vertexId);
  assert.equal(game._evaluateMove(chosen.vertexId).legal, true);
  assert.equal(isWorkerResultForRequest(game, request, { ...result, requestId: "old" }), false);
  assert.equal(isWorkerResultForRequest(game, request, { ...result, boardHash: "wrong" }), false);
  assert.deepEqual(game.getTopologyRuleState(), before, "worker does not mutate its source engine");

  const wrongRoute = await invoke(worker, { ...payload, requestId: "route-error", strategy: "minimax" });
  assert.equal(wrongRoute.type, "ERROR");
  assert.equal(wrongRoute.requestId, "route-error");
  const badHash = await invoke(worker, { ...payload, requestId: "hash-error",
    serializedState: { ...payload.serializedState, boardHash: "wrong" } });
  assert.equal(badHash.type, "ERROR");
  assert.equal(badHash.requestId, "hash-error");
  assert.deepEqual(game.getTopologyRuleState(), before);

  // Black leads after an extension; white passes, so a second pass wins.
  const blackMove = game.getLegalMoves().find((move) => game.getLinePoints(move.vertexId, game.initialPositions.BLACK).length > 2);
  assert.ok(blackMove);
  assert.equal(game.playMove(blackMove.vertexId).success, true);
  assert.equal(game.skipTurn().success, true);
  const passBefore = game.getTopologyRuleState();
  const passResult = await invoke(worker, { ...payload, requestId: "winning-pass",
    serializedState: serializeEngineState(game), aiPlayer: game.currentPlayer });
  assert.equal(passResult.type, "RESULT", passResult.message);
  assert.deepEqual(passResult.moves[0], { type: "pass", point: null, score: 1e8 });
  assert.equal(passResult.searchInfo.terminalPassWin, true);
  assert.deepEqual(game.getTopologyRuleState(), passBefore);
} finally { await worker.terminate(); }

const interrupted = startWorker();
const beforeTermination = game.getTopologyRuleState();
interrupted.postMessage({ type: "COMPUTE", requestId: "timeout-termination", strategy: "topology-generic",
  serializedState: serializeEngineState(game), aiPlayer: game.currentPlayer, depth: 2 });
await interrupted.terminate();
assert.deepEqual(game.getTopologyRuleState(), beforeTermination, "terminated worker cannot mutate source engine");

// Run the actual OnlineApp result callback with a real controller and a
// deterministic Vue/timer harness. Worker transport itself was tested above.
const timers = new Map(), workers = [], cleanups = [], values = new Map();
const originalSetTimeout = globalThis.setTimeout, originalClearTimeout = globalThis.clearTimeout;
let timerId = 0;
const noop = () => {};
globalThis.setTimeout = (callback, delay) => { const id = ++timerId; timers.set(id, { callback, delay }); return id; };
globalThis.clearTimeout = (id) => timers.delete(id);
globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: (key) => values.delete(key) };
globalThis.location = new URL("http://localhost:8876/");
globalThis.document = { body: { classList: { add: noop, toggle: noop, remove: noop } } };
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.Vue = { ref: (value) => ({ value }), shallowRef: (value) => ({ value }),
  computed: (read) => ({ get value() { return read(); } }), watch: noop,
  nextTick: async () => {}, onMounted: noop, onBeforeUnmount: (callback) => cleanups.push(callback) };
globalThis.Worker = class { constructor() { this.messages = []; workers.push(this); } postMessage(value) { this.messages.push(value); } terminate() { this.terminated = true; } };
try {
  const [{ default: App }, { default: GameController }] = await Promise.all([import("../OnlineApp.js"), import("../GameController.js")]);
  const app = App.setup();
  const controller = Object.assign(Object.create(GameController.prototype), {
    canvas: { style: {}, setAttribute: noop }, options: { engine: { gridSize: 5, playerCount: 2 } },
    engine: new GameEngine({ gridSize: 5, playerCount: 2 }), _validGridPoints: [], _engineEpoch: 1,
    _authoritativeSnapshotValid: true, multiplayerEnabled: false, localPlayer: null, roomReady: false,
    opponentConnected: false, readOnlyMode: false, lastAction: null, lastMoves: {}, inspectionOverlay: null,
    _networkUnsubscribers: [], _cancelTerritoryRefresh: noop, _scheduleTerritoryRefresh: noop,
    _updateLargeBoardClass: noop, _syncCanvasInteractivity: noop, _reportNetworkError: noop,
    renderer: { invalidate: noop, render: noop, clearHintPoint: noop }, stateChangeListener: app.handleStateChange,
  });
  app.handleControllerReady(controller);
  assert.equal(await app.skipTutorial(), true);
  assert.ok(app.selectTopologyPreset("cylinder"));
  app.updateLocalPlayer({ color: "BLACK", patch: { choice: "topology-generic" } });
  app.updateLocalPlayer({ color: "WHITE", patch: { choice: "human" } });
  assert.equal(await app.startLocalMatch(), true);
  const nextRequest = () => {
    const pending = [...timers].find(([, timer]) => timer.delay <= 400);
    assert.ok(pending, "topology AI is scheduled");
    timers.delete(pending[0]); pending[1].callback();
    const selected = workers.at(-1);
    return { worker: selected, request: selected.messages.at(-1) };
  };
  const reply = ({ worker, request }, moves) => worker.onmessage({ data: {
    type: "RESULT", requestId: request.requestId, strategy: "topology-generic",
    modelInfo: { route: TOPOLOGY_AI_ROUTE }, boardHash: request.serializedState.boardHash,
    positionRevision: request.serializedState.positionRevision, rulesVersion: request.serializedState.rulesVersion,
    currentPlayer: request.serializedState.currentPlayer, moves,
  } });
  const first = nextRequest(), vertexId = controller.engine.getLegalMoves()[0].vertexId;
  reply(first, [{ type: "move", point: vertexId, vertexId }]);
  assert.equal(controller.lastAction.point, vertexId, "OnlineApp applies canonical worker result");
  assert.equal(controller.engine.currentPlayer, "WHITE");

  assert.equal(await app.startLocalMatch(), true);
  const timed = nextRequest(), beforeTimeout = controller.engine._captureTopologyState();
  const deadline = [...timers].find(([, timer]) => timer.delay === 15000);
  assert.ok(deadline, "the topology worker receives a timeout");
  timers.delete(deadline[0]); deadline[1].callback();
  assert.equal(app.aiDuelPaused.value, true);
  reply(timed, [{ type: "pass", point: null }]);
  assert.deepEqual(controller.engine._captureTopologyState(), beforeTimeout, "late result after timeout is ignored");

  assert.equal(await app.startLocalMatch(), true);
  const empty = nextRequest(), beforeEmpty = controller.engine._captureTopologyState();
  const originalError = console.error;
  console.error = noop;
  try { reply(empty, []); } finally { console.error = originalError; }
  assert.deepEqual(controller.engine._captureTopologyState(), beforeEmpty, "empty topology response must not become PASS");
  assert.equal(app.aiDuelPaused.value, true, "empty topology response pauses automatic play");

  assert.equal(await app.startLocalMatch(), true);
  const stale = nextRequest(), beforeStale = controller.engine._captureTopologyState();
  const identity = { type: "RESULT", requestId: stale.request.requestId, strategy: "topology-generic",
    modelInfo: { route: TOPOLOGY_AI_ROUTE }, boardHash: "wrong", positionRevision: stale.request.serializedState.positionRevision,
    rulesVersion: stale.request.serializedState.rulesVersion, currentPlayer: stale.request.serializedState.currentPlayer,
    moves: [{ type: "pass", point: null }] };
  stale.worker.onmessage({ data: identity });
  assert.deepEqual(controller.engine._captureTopologyState(), beforeStale, "wrong board identity cannot apply a PASS");

  assert.equal(await app.startLocalMatch(), true);
  const explicitPass = nextRequest(), passRevision = controller.engine.positionRevision;
  reply(explicitPass, [{ type: "pass", point: null }]);
  assert.equal(controller.engine.positionRevision, passRevision + 1, "explicit PASS uses the real turn path");
  assert.equal(controller.engine.consecutiveSkips, 1);
} finally {
  for (const cleanup of cleanups) cleanup();
  globalThis.setTimeout = originalSetTimeout;
  globalThis.clearTimeout = originalClearTimeout;
}
console.log(JSON.stringify({ status: "PASS", coverage: ["actual Worker canonical route and identity", "wrong route/hash rejection", "winning PASS", "budget and injected exception restore", "worker termination isolation", "OnlineApp move, timeout and empty result handling with mock Vue"] }));
