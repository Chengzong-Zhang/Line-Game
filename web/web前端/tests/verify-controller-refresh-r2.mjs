import assert from "node:assert/strict";
import GameEngine from "../GameEngine.js";
import GameController from "../GameController.js";
import TerritoryWorkerPool from "../TerritoryWorkerPool.js";
import BaselineController from "../../../local_artifacts/parallel-performance-20261022-r2/baseline/web/GameController.js";

class WorkerProbe {
  messages = [];
  postMessage(message) { this.messages.push(message); }
  terminate() { this.terminated = true; }
  reply() {
    const request = this.messages.at(-1), state = request.serializedState;
    this.onmessage?.({ data: { type: "RESULT", requestId: request.requestId,
      positionRevision: state.positionRevision, rulesVersion: state.rulesVersion,
      currentPlayer: state.currentPlayer, territoryStateRevision: request.territoryStateRevision,
      gameOver: request.gameOver,
      territories: Object.fromEntries(request.players.map(player => [player, { polygon: null, area: 0, displayArea: 0 }])) } });
  }
}
function setup() {
  const engine = new GameEngine({ gridSize: 5, playerCount: 6, boardShape: "hexagon", rulesVersion: "territory-v2", deferTerritoryUpdates: true });
  assert.equal(engine.playMove(engine.getLegalMoves()[0].point).success, true);
  const workers = [], previews = [], settled = [];
  const session = new TerritoryWorkerPool(() => { const worker = new WorkerProbe(); workers.push(worker); return worker; }, { size: 1, timeoutMs: 0 });
  let serializations = 0, fallbacks = 0;
  const entries = engine.grid.entries.bind(engine.grid);
  engine.grid.entries = () => { serializations++; return entries(); };
  const controller = {
    engine, _territoryWorkerSession: session, _territoryFallbackToken: 0,
    renderer: { lastSnapshot: engine.getSnapshot(), render: (snapshot, options) => previews.push({ snapshot, options }) },
    _syncSnapshot: (snapshot, options) => settled.push({ snapshot, options }),
    _scheduleTerritoryFallback: () => fallbacks++,
  };
  serializations = 0;
  return { engine, controller, session, workers, previews, settled,
    refresh: () => GameController.prototype._scheduleTerritoryRefresh.call(controller),
    counts: () => ({ serializations, fallbacks }) };
}

const baselineProbe = setup();
try {
  assert.notEqual(GameController, BaselineController);
  for (let i = 0; i < 101; i++) BaselineController.prototype._scheduleTerritoryRefresh.call(baselineProbe.controller);
  assert.equal(baselineProbe.counts().serializations, 101);
} finally { baselineProbe.session.cancel(); }
const probe = setup();
try {
  probe.refresh();
  assert.equal(probe.counts().serializations, 1);
  for (let i = 0; i < 100; i++) probe.refresh();
  assert.equal(probe.counts().serializations, 1, "duplicate UI syncs must not re-serialize Superko history");
  assert.equal(probe.workers[0].messages.length, 1);
  for (let i = 0; i < 6; i++) probe.workers[0].reply();
  assert.equal(probe.previews.length, 5);
  assert.equal(probe.settled.length, 1);
  assert.ok(probe.previews.every(item => !item.options?.force), "preview changes use the renderer's complete display fingerprint");
  assert.equal(probe.settled[0].options.forceRender, undefined);
  assert.equal(probe.settled[0].options.scheduleTerritory, false);
  assert.equal(probe.engine.hasPendingTerritoryUpdate(), false);
  assert.equal(probe.counts().fallbacks, 0);
  probe.refresh();
  assert.equal(probe.session.activeRequestId, null);
} finally { probe.session.cancel(); }

let identityChanges = 0;
for (const change of [
  p => { p.engine.positionRevision++; },
  p => { p.engine._territoryStateRevision++; },
  p => { p.engine.currentPlayer = p.engine.activePlayers.find(player => player !== p.engine.currentPlayer); },
  p => { p.session.active.request.rulesVersion = "territory-v1"; },
  p => { p.engine.gameOver = true; },
]) {
  const p = setup();
  try {
    p.refresh(); const oldRequest = p.session.activeRequestId;
    change(p); assert.equal(p.session.hasCurrentRequest(p.engine), false);
    p.refresh(); assert.notEqual(p.session.activeRequestId, oldRequest);
    assert.equal(p.counts().serializations, 2);
    p.workers[0].reply();
    assert.equal(p.previews.length, 0, "stale work must not paint during request replacement");
    identityChanges++;
  } finally { p.session.cancel(); }
}
const reset = setup();
try {
  reset.refresh();
  assert.equal(reset.session.hasCurrentRequest(new GameEngine()), false, "engine identity matters");
  reset.session.cancel();
  assert.equal(reset.session.hasCurrentRequest(reset.engine), false);
  reset.refresh();
  assert.equal(reset.counts().serializations, 2);
  assert.equal(reset.workers.length, 2);
} finally { reset.session.cancel(); }
console.log(JSON.stringify({ status: "PASS", duplicateSyncs: 100, serializationBefore: baselineProbe.counts().serializations,
  serializationAfter: 1, previews: 5, settled: 1, identityChanges, reset: true, stalePaints: 0 }));
