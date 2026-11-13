import assert from 'node:assert/strict';
import test from 'node:test';
import { GameEngine, createSurfacePreset, compileBoardOrThrow } from '../src/core.js';
import { enumerateConnections, physicalPathKey } from '../src/topology/BoardPaths.js';

test('native v4/v5 retain both cylinder routes and v3 state semantics', () => {
  for (const strategy of ['simple-rays-v3', 'simple-rays-v4', 'simple-rays-v5']) {
    const definition = createSurfacePreset('cylinder', { gridSize: 5 });
    assert.equal(definition.topology.movementStrategy, 'simple-rays-v5');
    definition.topology.movementStrategy = strategy;
    definition.startingVertices = { BLACK: 'v:2,0', WHITE: 'v:2,4' };
    const game = new GameEngine({ boardDefinition: definition });
    const rejected = game.playMove('v:2,0');
    assert.equal(rejected.reason, 'INVALID_MOVE');
    assert.equal(rejected.detailReason, 'OCCUPIED');
    assert.equal(game.playMove('v:3,0').success, true);
    assert.equal(game.topologyPaths.BLACK.size, strategy === 'simple-rays-v3' ? 1 : 2);
    const saved = game.encodeTopologyState();
    const restored = new GameEngine({ boardDefinition: definition });
    assert.equal(restored.restoreTopologyState(saved), true);
    assert.deepEqual(restored.getTopologyRuleState(), game.getTopologyRuleState());
  }
});

test('native nonorientable seam corners have symmetric physical routes', () => {
  for (const [preset, a, b] of [['mobius', 'cv:0', 'cv:8'], ['klein-bottle', 'cv:1', 'cv:2']]) {
    const board = compileBoardOrThrow(createSurfacePreset(preset, { gridSize: 5 }));
    const keys = (from, to) => new Set(enumerateConnections(board,
      { coverageByPlayer: { BLACK: [to] } }, from, 'BLACK', { geometryOnly: true })
      .map(path => physicalPathKey(board, path)));
    assert.ok(keys(a, b).size > 0);
    assert.deepEqual(keys(a, b), keys(b, a));
  }
});

test('native placements roll back failures after rule mutation, scoring and snapshot publication', () => {
  for (const stage of ['_addNode', '_updateTerritories', 'getSnapshot']) {
    const game = new GameEngine({ boardDefinition: createSurfacePreset('sphere', { gridSize: 7 }) });
    const move = game.getLegalMoves()[0].vertexId;
    const before = game._captureTopologyState();
    const original = game[stage];
    game[stage] = function (...args) {
      original.apply(this, args);
      throw new Error('CONTROLLED_NATIVE_MOVE_FAILURE');
    };
    try { assert.throws(() => game.playMove(move), /CONTROLLED_NATIVE_MOVE_FAILURE/); }
    finally { game[stage] = original; }
    assert.deepEqual(game._captureTopologyState(), before);
    assert.equal(game.playMove(move).success, true);
  }
});
