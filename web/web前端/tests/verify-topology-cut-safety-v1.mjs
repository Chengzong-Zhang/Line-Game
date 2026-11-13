import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import '../TopologyGameEngine.js';
import GameEngine from '../GameEngine.js';
import { createTorusBoardDefinition } from '../BoardPresets.js';
import { makeTriangularPatchDefinition } from './fixtures/board-topology-v1-fixtures.mjs';

const searchUrl = process.argv[2] ? pathToFileURL(resolve(process.argv[2])) : new URL('../TopologySearchAI.js', import.meta.url);
const { searchTopologyMoves } = await import(searchUrl);

// A deterministic, synthetic seed-3 torus opening. It contains no player
// replay data and retains the complete accepted-action/Superko history.
const opening = ['cv:16', 'cv:29', 'cv:15', 'cv:33', 'cv:13', 'cv:19', 'cv:7', 'cv:25',
  'cv:28', 'cv:22', 'cv:3', 'cv:17', 'cv:26', 'cv:2', 'cv:27', 'cv:21', 'cv:23', 'cv:8', 'cv:20', 'cv:14'];
const historicalDefinition = createTorusBoardDefinition({ width: 6, height: 6 });
historicalDefinition.topology.movementStrategy = 'simple-rays-v5';
const engine = new GameEngine({ boardDefinition: historicalDefinition,
  playerCount: 2, deferTerritoryUpdates: true });
engine._isReplayingBatch = true;
for (const point of opening) assert.equal(engine.playMove(point).success, true);
engine._isReplayingBatch = false;
const original = engine.encodeTopologyState();
const shallow = searchTopologyMoves(engine, { maxDepth: 1, timeLimitMs: 5000 });
assert.equal(shallow.moves[0].vertexId, 'cv:12');
assert.deepEqual(engine.encodeTopologyState(), original);

const guarded = searchTopologyMoves(engine, { maxDepth: 3, maxNodes: 21, timeLimitMs: 5000 });
assert.equal(guarded.searchInfo.completedDepth, 1);
assert.equal(guarded.searchInfo.cutSafety.applied, true);
assert.equal(guarded.searchInfo.cutSafety.complete, true);
assert.equal(guarded.moves[0].vertexId, 'cv:1');
assert.equal(guarded.searchInfo.cutSafety.baseline.nodes, 8);
assert.equal(guarded.searchInfo.cutSafety.baseline.coverage, 14);
assert.equal(guarded.searchInfo.cutSafety.selected.nodes, 8);
assert.equal(guarded.searchInfo.cutSafety.selected.coverage, 16);
assert.equal(guarded.searchInfo.maxOpponentRoundsOnVisitedPath, 1);
assert.deepEqual(engine.encodeTopologyState(), original, 'bounded cut probes restore all rules/history/cache state');

// Compare the reduced cut frontier with every legal move and PASS. Empty
// placements and opponent own-line insertions preserve defender material.
const minima = (game, action) => {
  const player = game.currentPlayer;
  const originalBatch = game._isReplayingBatch;
  game._isReplayingBatch = true;
  const source = game._captureTopologyState();
  try {
    assert.equal(game.playMove(action).success, true);
    const post = game._captureTopologyState();
    const replies = [...game.getLegalMoves().map(move => move.vertexId), 'PASS'];
    let nodes = game._getPlayerNodes(player).length;
    let coverage = game._coverageByPlayer()[player].length;
    for (const reply of replies) {
      game._restoreTopologyState(post);
      assert.equal((reply === 'PASS' ? game.skipTurn() : game.playMove(reply)).success, true);
      nodes = Math.min(nodes, game._getPlayerNodes(player).length);
      coverage = Math.min(coverage, game._coverageByPlayer()[player].length);
    }
    return { nodes, coverage, replies: replies.length };
  } finally { game._restoreTopologyState(source); game._isReplayingBatch = originalBatch; }
};
const baseline = minima(engine, 'cv:12'), selected = minima(engine, 'cv:1');
assert.deepEqual({ nodes: baseline.nodes, coverage: baseline.coverage }, { nodes: 8, coverage: 14 });
assert.deepEqual({ nodes: selected.nodes, coverage: selected.coverage }, { nodes: 8, coverage: 16 });
assert.deepEqual(engine.encodeTopologyState(), original);

const deeper = searchTopologyMoves(engine, { maxDepth: 2, maxNodes: 1000, timeLimitMs: 5000 });
assert.equal(deeper.searchInfo.completedDepth, 2);
assert.equal(deeper.searchInfo.cutSafety.applied, false, 'a completed deeper Max-n iteration owns the result');
assert.deepEqual(engine.encodeTopologyState(), original);
const limited = searchTopologyMoves(engine, { maxDepth: 3, maxNodes: 1, timeLimitMs: 5000 });
assert.equal(limited.searchInfo.completedDepth, 0);
assert.equal(limited.searchInfo.cutSafety.applied, false);
assert.equal(engine._evaluateMove(limited.moves[0].vertexId).legal, true);
assert.deepEqual(engine.encodeTopologyState(), original);
assert.equal(Object.hasOwn(engine, '_hasValidMoves'), false);

// A separately generated seed-5 opening uses the new crossing semantics.
// Its node-bounded guard finishes before a partial second search iteration.
const v6Definition = createTorusBoardDefinition({ width: 6, height: 6 });
v6Definition.topology.movementStrategy = 'simple-rays-v6';
const v6 = new GameEngine({ boardDefinition: v6Definition, playerCount: 2, deferTerritoryUpdates: true });
v6._isReplayingBatch = true;
for (const point of ['cv:12', 'cv:9', 'cv:33', 'cv:7', 'cv:21', 'cv:13', 'cv:3', 'cv:16',
  'cv:1', 'cv:34', 'cv:19', 'cv:2', 'cv:22', 'cv:28', 'cv:15', 'cv:23', 'cv:25', 'cv:24', 'cv:10', 'cv:20']) {
  assert.equal(v6.playMove(point).success, true);
}
v6._isReplayingBatch = false;
const v6Original = v6.encodeTopologyState();
const v6Shallow = searchTopologyMoves(v6, { maxDepth: 1, timeLimitMs: 5000, deadline: performance.now() + 60000 });
assert.equal(v6Shallow.moves[0].vertexId, 'cv:8');
const v6Guarded = searchTopologyMoves(v6, { maxDepth: 3, maxNodes: 19,
  timeLimitMs: 5000, deadline: performance.now() + 60000 });
assert.equal(v6Guarded.searchInfo.completedDepth, 1);
assert.equal(v6Guarded.searchInfo.cutSafety.applied, true);
assert.equal(v6Guarded.searchInfo.cutSafety.complete, true);
assert.equal(v6Guarded.moves[0].vertexId, 'cv:14');
const v6Baseline = minima(v6, 'cv:8'), v6Selected = minima(v6, 'cv:14');
assert.deepEqual(v6Baseline, { nodes: 9, coverage: 18, replies: 4 });
assert.deepEqual(v6Selected, { nodes: 10, coverage: 19, replies: 4 });
assert.equal(v6Guarded.searchInfo.cutSafety.baseline.nodes, v6Baseline.nodes);
assert.equal(v6Guarded.searchInfo.cutSafety.baseline.coverage, v6Baseline.coverage);
assert.equal(v6Guarded.searchInfo.cutSafety.selected.nodes, v6Selected.nodes);
assert.equal(v6Guarded.searchInfo.cutSafety.selected.coverage, v6Selected.coverage);
assert.deepEqual(v6.encodeTopologyState(), v6Original);
assert.equal(Object.hasOwn(v6, '_hasValidMoves'), false);

// A legal non-cut placement can itself trigger automatic-skip termination.
// The tactical receipt explicitly limits terminal checks to cuts and PASS.
const terminalDefinition = makeTriangularPatchDefinition({ width: 2, height: 2,
  startingVertices: { BLACK: ['v:1,0'], WHITE: ['v:0,2', 'v:1,1', 'v:2,0', 'v:2,1', 'v:1,2', 'v:2,2'] } });
terminalDefinition.topology.movementStrategy = 'simple-rays-v5';
const terminal = new GameEngine({ boardDefinition: terminalDefinition, playerCount: 2, startPlayer: 'WHITE' });
const scoped = searchTopologyMoves(terminal, { maxDepth: 2, maxNodes: 2, timeLimitMs: 5000 });
assert.equal(scoped.searchInfo.cutSafety.terminalReplyCoverage, 'cuts-and-pass-only');
terminal._isReplayingBatch = true;
assert.equal(terminal.skipTurn().success, true);
const nonCut = terminal.getLegalMoves().find(move => !move.isAttack);
assert.ok(nonCut);
assert.equal(terminal._getPlayerLines('WHITE').includes(nonCut.vertexId), false);
assert.equal(terminal.playMove(nonCut.vertexId).success, true);
assert.equal(terminal.gameOver, true);
assert.equal(terminal.consecutiveSkips, 2);

console.log(JSON.stringify({ status: 'PASS_TOPOLOGY_CUT_SAFETY_V1', baseline, selected,
  guarded: guarded.searchInfo, deeperCompletedDepth: deeper.searchInfo.completedDepth,
  v6: { baseline: v6Baseline, selected: v6Selected, guarded: v6Guarded.searchInfo },
  nonCutTerminalOutsideFrontier: true, sourcePreserved: true }));
