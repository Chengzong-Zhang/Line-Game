import assert from 'node:assert/strict';
import test from 'node:test';
import '../src/topology/TopologyGameEngine.js';
import GameEngine from '../src/topology/GameEngine.js';
import { createTorusBoardDefinition } from '../src/topology/BoardPresets.js';
import { searchTopologyMoves } from '../src/topology/TopologySearchAI.js';

test('native topology shallow choice uses completed cut replies and restores the full state', () => {
  const engine = new GameEngine({ boardDefinition: createTorusBoardDefinition({ width: 6, height: 6 }),
    playerCount: 2, deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  for (const point of ['cv:16', 'cv:29', 'cv:15', 'cv:33', 'cv:13', 'cv:19', 'cv:7', 'cv:25',
    'cv:28', 'cv:22', 'cv:3', 'cv:17', 'cv:26', 'cv:2', 'cv:27', 'cv:21', 'cv:23', 'cv:8', 'cv:20', 'cv:14']) {
    assert.equal(engine.playMove(point).success, true);
  }
  engine._isReplayingBatch = false;
  const original = engine.encodeTopologyState();
  const choice = searchTopologyMoves(engine, { maxDepth: 3, maxNodes: 21, timeLimitMs: 5000 });
  assert.equal(choice.moves[0].vertexId, 'cv:1');
  assert.equal(choice.searchInfo.completedDepth, 1);
  assert.equal(choice.searchInfo.cutSafety.applied, true);
  assert.equal(choice.searchInfo.cutSafety.selected.coverage, 16);
  assert.equal(choice.searchInfo.cutSafety.baseline.coverage, 14);
  assert.deepEqual(engine.encodeTopologyState(), original);
  assert.equal(Object.prototype.hasOwnProperty.call(engine, '_hasValidMoves'), false);
});
