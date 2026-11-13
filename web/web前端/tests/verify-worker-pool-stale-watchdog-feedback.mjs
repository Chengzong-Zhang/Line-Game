import assert from 'node:assert/strict';
import { TerritoryWorkerPool } from '../TerritoryWorkerPool.js';

const setTimer = globalThis.setTimeout, clearTimer = globalThis.clearTimeout;
const timers = new Map();
let sequence = 0;
globalThis.setTimeout = callback => {
  const id = ++sequence;
  timers.set(id, callback);
  return id;
};
globalThis.clearTimeout = id => timers.delete(id);

try {
  const workers = [], errors = [], results = [];
  const engine = {
    positionRevision: 7, rulesVersion: 'territory-v2', currentPlayer: 'WHITE',
    gameOver: false, historyHashes: new Set(['position:7']),
    activePlayers: ['BLACK', 'WHITE'], validPositions: [[0, 0]],
    isValidPosition: () => true, getTerritoryStateRevision: () => 3,
  };
  const pool = new TerritoryWorkerPool(() => {
    const worker = { messages: [], terminate() {}, postMessage(message) { this.messages.push(message); } };
    workers.push(worker);
    return worker;
  }, { size: 1, timeoutMs: 25 });
  const requestId = pool.start({ engine, message: { serializedState: {} },
    onError: error => errors.push(error), onResult: result => results.push(result) });
  const worker = workers[0], blackWatchdog = [...timers.values()][0];
  const reply = player => worker.onmessage({ data: {
    type: 'RESULT', requestId: worker.messages.at(-1).requestId,
    positionRevision: 7, rulesVersion: 'territory-v2', currentPlayer: 'WHITE',
    territoryStateRevision: 3, gameOver: false,
    territories: { [player]: { area: 0, displayArea: 0, polygon: null } },
  } });
  reply('BLACK');
  assert.equal(worker.messages.at(-1).players[0], 'WHITE');
  // A timer callback can already be queued when a completed job releases its
  // warm slot. It must retain the completed job's identity after slot reuse.
  blackWatchdog();
  assert.equal(pool.activeRequestId, requestId, 'a completed seat watchdog cannot cancel the next seat');
  assert.equal(errors.length, 0);
  reply('WHITE');
  assert.equal(results.length, 1);
  assert.equal(pool.activeRequestId, null);
  pool.cancel();
  assert.equal(timers.size, 0);
  console.log('PASS warm territory slots reject stale watchdog callbacks after a completed seat');
} finally {
  globalThis.setTimeout = setTimer;
  globalThis.clearTimeout = clearTimer;
}
