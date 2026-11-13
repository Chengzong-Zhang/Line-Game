import assert from 'node:assert/strict';
import test from 'node:test';
import { GameEngine, createSurfacePreset } from '../src/core.js';

test('native v5 inserts into a long own line and restores its exact paths/history', () => {
  for (const strategy of ['simple-rays-v3', 'simple-rays-v4', 'simple-rays-v5']) {
    const definition = createSurfacePreset('torus', { gridSize: 9 });
    definition.topology.movementStrategy = strategy;
    definition.startingVertices = { BLACK: 'v:7,1', WHITE: 'v:6,2' };
    const game = new GameEngine({ boardDefinition: definition, playerCount: 2 });
    for (const point of [[0, 1], [0, 2], [7, 3], [1, 1], [2, 1]]) {
      assert.equal(game.playMove(point).success, true);
    }
    const before = game.encodeTopologyState();
    const vertexId = game._canonicalId([3, 2]);
    const legal = strategy === 'simple-rays-v5';
    assert.equal(game.getLegalMoves().some(move => move.vertexId === vertexId), legal);
    assert.equal(game.playMove(vertexId).success, legal);
    if (!legal) assert.deepEqual(game.encodeTopologyState(), before);
    const saved = game.encodeTopologyState();
    const restored = new GameEngine({ boardDefinition: definition, playerCount: 2 });
    assert.equal(restored.restoreTopologyState(saved), true);
    assert.deepEqual(restored.encodeTopologyState(), saved);
  }
});
