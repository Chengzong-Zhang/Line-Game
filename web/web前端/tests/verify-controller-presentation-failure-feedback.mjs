import assert from 'node:assert/strict';
import '../TopologyGameEngine.js';
import { GameEngine } from '../GameEngine.js';
import GameController from '../GameController.js';
import { createSurfacePreset } from '../BoardPresets.js';

for (const topology of [false, true]) {
  const engine = new GameEngine(topology
    ? { boardDefinition: createSurfacePreset('sphere', { gridSize: 7 }) }
    : { gridSize: 7, rulesVersion: 'territory-v3' });
  const published = [], errors = [], rendered = [];
  let renderFails = true, invalidated = 0, territoryScheduled = 0;
  const controller = Object.assign(Object.create(GameController.prototype), {
    engine, lastAction: null, lastMoves: {}, _engineEpoch: 1,
    renderer: { render(snapshot) {
      if (renderFails) throw new Error('CONTROLLED_RENDER_FAILURE');
      rendered.push(snapshot);
    }, invalidate() { invalidated++; } },
    _buildGameState: snapshot => snapshot,
    _syncCanvasInteractivity() {}, _scheduleTerritoryRefresh() { territoryScheduled++; }, _emitActionFeedback() {},
    networkErrorListener: error => errors.push(error),
    stateChangeListener: snapshot => published.push(snapshot),
  });
  const move = engine.getLegalMoves()[0];
  const before = engine.positionRevision;
  const result = controller._applyMove(move.vertexId ?? move.point);
  assert.equal(result.success, true, 'the caller receives the committed result');
  assert.equal(engine.positionRevision, before + 1);
  assert.equal(published.length, 1, 'the committed checkpoint is published exactly once');
  assert.equal(published[0].positionRevision, engine.positionRevision);
  assert.equal(territoryScheduled, 1, 'territory scheduling survives drawing failure');
  assert.equal(invalidated, 1, 'a partial drawing fingerprint is invalidated');
  assert.equal(errors.length, 1, 'the error reaches the existing visible/diagnostic error listener');
  assert.equal(errors[0].code, 'BOARD_RENDER_FAILED');
  assert.equal(errors[0].message, 'BOARD_RENDER_FAILED');
  assert.equal(errors[0].cause, controller._presentationFailure.error);
  assert.equal(controller._presentationFailure.engine, engine);
  assert.equal(controller._presentationFailure.positionRevision, engine.positionRevision);
  controller._syncSnapshot(engine.getSnapshot());
  assert.equal(errors.length, 1, 'duplicate refreshes report the same failed position once');
  renderFails = false;
  controller._syncSnapshot(engine.getSnapshot());
  assert.equal(rendered.length, 1, 'the next normal redraw recovers without replaying the action');
  assert.equal(rendered[0].positionRevision, engine.positionRevision);
  assert.equal(controller._presentationFailure, null);
  assert.equal(engine.positionRevision, before + 1, 'a redraw never repeats the committed move');
}
console.log('PASS committed controller placements retain their state publication after a rendering failure');
