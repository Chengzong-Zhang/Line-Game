import assert from "node:assert/strict";
import { OneShotHintWorker } from "../HintWorkerSession.js";
import { OneShotTerritoryWorker } from "../TerritoryWorkerSession.js";
import { TerritoryWorkerPool } from "../TerritoryWorkerPool.js";

const originalSetTimeout = globalThis.setTimeout;
const originalClearTimeout = globalThis.clearTimeout;
const timers = new Map();
let timerSequence = 0;
globalThis.setTimeout = (callback, delay) => {
  const id = ++timerSequence;
  timers.set(id, { callback, delay });
  return id;
};
globalThis.clearTimeout = id => timers.delete(id);

class ControlledWorker {
  constructor() { this.messages = []; this.terminateCount = 0; }
  postMessage(message) { this.messages.push(message); }
  terminate() { this.terminateCount += 1; }
}

function createEngine() {
  return {
    positionRevision: 7,
    rulesVersion: "territory-v2",
    currentPlayer: "WHITE",
    gameOver: false,
    historyHashes: new Set(["h:position"]),
    activePlayers: ["BLACK", "WHITE"],
    validPositions: [[0, 0]],
    isValidPosition: () => true,
    getTerritoryStateRevision: () => 3,
  };
}

function responseFor(worker, engine) {
  return {
    type: "RESULT",
    requestId: worker.messages.at(-1).requestId,
    positionRevision: engine.positionRevision,
    rulesVersion: engine.rulesVersion,
    currentPlayer: engine.currentPlayer,
    territoryStateRevision: engine.getTerritoryStateRevision(),
    gameOver: engine.gameOver,
    territories: { BLACK: { area: 0, displayArea: 0, polygon: null } },
    moves: [{ point: [0, 0] }],
  };
}

try {
  for (const Session of [OneShotHintWorker, OneShotTerritoryWorker]) {
    for (const failure of ["silent", "messageerror"]) {
      const workers = [], errors = [], finishes = [], results = [];
      const session = new Session(() => {
        const worker = new ControlledWorker();
        workers.push(worker);
        return worker;
      }, { timeoutMs: 25 });
      const engine = createEngine();
      const start = () => session.start({ engine, message: { serializedState: {} },
        onError: error => errors.push(error.message),
        onFinish: result => finishes.push(result),
        onResult: result => results.push(result) });
      const requestId = start();
      const worker = workers[0], lateHandler = worker.onmessage;
      const timer = [...timers.entries()].find(([, value]) => value.delay === 25);
      assert.ok(timer, `${Session.name}: a silent worker must have a finite watchdog`);
      if (failure === "silent") {
        timers.delete(timer[0]);
        timer[1].callback();
      } else {
        assert.equal(typeof worker.onmessageerror, "function",
          `${Session.name}: message decode errors need a terminal path`);
        worker.onmessageerror({});
      }
      assert.equal(session.activeRequestId, null, `${Session.name}: failure must release the request`);
      assert.equal(worker.terminateCount, 1);
      assert.equal(errors.length, 1);
      assert.deepEqual(finishes, [{ status: "error", requestId }]);
      assert.equal(timers.size, 0, "failed requests leave no watchdog behind");
      lateHandler({ data: responseFor(worker, engine) });
      timer[1].callback();
      assert.equal(results.length, 0, "a late response must not apply after failure");
      assert.equal(errors.length, 1, "failure callbacks settle only once");

      const nextId = start(), nextWorker = workers[1];
      nextWorker.onmessage({ data: responseFor(nextWorker, engine) });
      assert.equal(results.length, 1, "a subsequent request can complete normally");
      assert.deepEqual(finishes.at(-1), { status: "result", requestId: nextId });
      assert.equal(timers.size, 0);
      assert.equal(nextWorker.onmessageerror, null);

      start();
      const cancelledTimer = [...timers.values()][0];
      assert.equal(session.cancel(), true);
      cancelledTimer.callback();
      assert.equal(errors.length, 1, "cancelled watchdogs cannot report a newer error");
      assert.equal(timers.size, 0);
    }
  }

  const workers = [], errors = [], finishes = [];
  const pool = new TerritoryWorkerPool(() => {
    const worker = new ControlledWorker(); workers.push(worker); return worker;
  }, { size: 1, timeoutMs: 25 });
  pool.start({ engine: createEngine(), message: { serializedState: {} },
    onError: error => errors.push(error.message), onFinish: result => finishes.push(result) });
  assert.equal(typeof workers[0].onmessageerror, "function", "the live territory pool must handle decode failure");
  workers[0].onmessageerror({});
  assert.equal(pool.activeRequestId, null);
  assert.equal(workers[0].terminateCount, 1);
  assert.equal(workers[0].onmessageerror, null);
  assert.equal(errors.length, 1);
  assert.equal(finishes[0].status, "error");
  assert.equal(timers.size, 0);
  for (const replaceDuringProgress of [false, true]) {
    const progressWorkers = [], progressFinishes = [];
    const source = createEngine();
    const progressPool = new TerritoryWorkerPool(() => {
      const worker = new ControlledWorker(); progressWorkers.push(worker); return worker;
    }, { size: 1, timeoutMs: 25 });
    let replacementId = null;
    progressPool.start({ engine: source, message: { serializedState: {} },
      onProgress: () => {
        if (replaceDuringProgress) replacementId = progressPool.start({ engine: createEngine(),
          message: { serializedState: {} }, onFinish: result => progressFinishes.push(result) });
        throw new Error("CONTROLLED_PROGRESS_FAILURE");
      }, onFinish: result => progressFinishes.push(result) });
    const oldWorker = progressWorkers[0];
    assert.throws(() => oldWorker.onmessage({ data: responseFor(oldWorker, source) }), /CONTROLLED_PROGRESS_FAILURE/);
    const currentWorker = progressWorkers.at(-1);
    if (replaceDuringProgress) {
      assert.equal(progressPool.activeRequestId, replacementId);
      assert.equal(oldWorker.terminateCount, 1);
      assert.equal(currentWorker.messages.length, 1, "the old epoch cannot pump additional replacement jobs");
      currentWorker.onmessage({ data: responseFor(currentWorker, source) });
    }
    assert.equal(currentWorker.messages.length, 2,
      "a failed progress callback must leave the next seat dispatched on a size-one pool");
    const lastResponse = responseFor(currentWorker, source);
    lastResponse.territories = { WHITE: { area: 0, displayArea: 0, polygon: null } };
    currentWorker.onmessage({ data: lastResponse });
    assert.equal(progressPool.activeRequestId, null);
    assert.equal(progressFinishes.at(-1).status, "result");
    assert.equal(timers.size, 0);
    progressPool.cancel();
  }
  console.log(JSON.stringify({ status: "PASS", scope: "controlled Worker boundaries on production sessions",
    cases: ["silent watchdog", "message decode failure", "late result isolation", "single settlement", "fresh request", "cancel cleanup", "live territory pool decode failure", "progress callback failure", "replacement epoch isolation"] }));
} finally {
  globalThis.setTimeout = originalSetTimeout;
  globalThis.clearTimeout = originalClearTimeout;
}
