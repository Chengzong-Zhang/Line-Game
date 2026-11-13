import assert from 'node:assert/strict';
import test from 'node:test';
import '../src/topology/TopologyGameEngine.js';
import GameEngine from '../src/topology/GameEngine.js';
import { createTorusBoardDefinition } from '../src/topology/BoardPresets.js';
import { searchTopologyMoves } from '../src/topology/TopologySearchAI.js';

test('native topology shallow choice uses completed cut replies and restores the full state', () => {
  const definition = createTorusBoardDefinition({ width: 6, height: 6 });
  definition.topology.movementStrategy = 'simple-rays-v5';
  const engine = new GameEngine({ boardDefinition: definition,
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

test('native v6 cut guard improves complete legal-reply minima and preserves full history', () => {
  const definition = createTorusBoardDefinition({ width: 6, height: 6 });
  definition.topology.movementStrategy = 'simple-rays-v6';
  const engine = new GameEngine({ boardDefinition: definition, playerCount: 2, deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  for (const point of ['cv:12', 'cv:9', 'cv:33', 'cv:7', 'cv:21', 'cv:13', 'cv:3', 'cv:16',
    'cv:1', 'cv:34', 'cv:19', 'cv:2', 'cv:22', 'cv:28', 'cv:15', 'cv:23', 'cv:25', 'cv:24', 'cv:10', 'cv:20']) {
    assert.equal(engine.playMove(point).success, true);
  }
  engine._isReplayingBatch = false;
  const original = engine.encodeTopologyState();
  const shallow = searchTopologyMoves(engine, { maxDepth: 1, timeLimitMs: 5000, deadline: performance.now() + 60000 });
  assert.equal(shallow.moves[0].vertexId, 'cv:8');
  const choice = searchTopologyMoves(engine, { maxDepth: 3, maxNodes: 19,
    timeLimitMs: 5000, deadline: performance.now() + 60000 });
  assert.equal(choice.moves[0].vertexId, 'cv:14');
  assert.equal(choice.searchInfo.completedDepth, 1);
  assert.equal(choice.searchInfo.cutSafety.applied, true);
  assert.equal(choice.searchInfo.cutSafety.complete, true);
  assert.deepEqual(engine.encodeTopologyState(), original);
  for (const [action, expected] of [['cv:8', { nodes: 9, coverage: 18 }], ['cv:14', { nodes: 10, coverage: 19 }]]) {
    const source = engine._captureTopologyState();
    engine._isReplayingBatch = true;
    try {
      assert.equal(engine.playMove(action).success, true);
      const post = engine._captureTopologyState();
      const replies = [...engine.getLegalMoves().map(move => move.vertexId), 'PASS'];
      assert.equal(replies.length, 4);
      let nodes = engine._getPlayerNodes('BLACK').length;
      let coverage = engine._coverageByPlayer().BLACK.length;
      for (const reply of replies) {
        engine._restoreTopologyState(post);
        assert.equal((reply === 'PASS' ? engine.skipTurn() : engine.playMove(reply)).success, true);
        nodes = Math.min(nodes, engine._getPlayerNodes('BLACK').length);
        coverage = Math.min(coverage, engine._coverageByPlayer().BLACK.length);
      }
      assert.deepEqual({ nodes, coverage }, expected);
      const reported = action === 'cv:8' ? choice.searchInfo.cutSafety.baseline : choice.searchInfo.cutSafety.selected;
      assert.equal(reported.nodes, nodes); assert.equal(reported.coverage, coverage);
    } finally { engine._restoreTopologyState(source); engine._isReplayingBatch = false; }
  }
  assert.deepEqual(engine.encodeTopologyState(), original);
  assert.equal(Object.prototype.hasOwnProperty.call(engine, '_hasValidMoves'), false);
});
