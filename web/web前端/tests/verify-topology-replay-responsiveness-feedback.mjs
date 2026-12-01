import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { TopologyGameEngine } from '../TopologyGameEngine.js?v=20261029-unified-r1';
import GameEngine from '../GameEngine.js?v=20261029-unified-r1';
import { createSurfacePreset } from '../BoardPresets.js';
import { createTopologyReplayDocument, validateTopologyReplayDocument } from '../ReplayCodec.js';

test('topology automatic PASS stops at the first legal move and preserves complete state', () => {
  const engine = new GameEngine({ boardDefinition: createSurfacePreset('torus', { gridSize: 7 }), playerCount: 2 });
  const before = engine._captureTopologyState();
  const expectedIndex = engine.validPositions.findIndex(point => engine._evaluateMove(point, engine.currentPlayer).legal);
  assert.ok(expectedIndex >= 0 && expectedIndex < engine.validPositions.length - 1);
  let probes = 0;
  const evaluate = engine._evaluateMove;
  engine._evaluateMove = function (...args) { probes++; return evaluate.apply(this, args); };
  assert.equal(engine._hasValidMoves(engine.currentPlayer), true);
  assert.equal(probes, expectedIndex + 1, 'the boolean query must avoid evaluating later legal roots');
  assert.deepEqual(engine._captureTopologyState(), before);

  // The complete no-move branch must still evaluate every candidate.
  engine._evaluateMove = () => { probes++; return { legal: false }; };
  probes = 0;
  assert.equal(engine._hasValidMoves(engine.currentPlayer), false);
  assert.equal(probes, engine.validPositions.length);
  assert.deepEqual(engine._captureTopologyState(), before);
});

test('snapshot legal moves are detached and follow full Superko history on restored branches', () => {
  const engine = new GameEngine({ boardDefinition: createSurfacePreset('torus', { gridSize: 7 }) });
  const base = engine._captureTopologyState();
  const originalHash = [...engine.historyHashes][0];
  const moves = engine.getLegalMoves();
  const [{ vertexId }] = moves;
  let enumerations = 0;
  const enumerate = engine.getLegalMoves;
  engine.getLegalMoves = function (...args) { enumerations++; return enumerate.apply(this, args); };
  engine.getSnapshot().legalMoves[0].vertexId = 'changed-by-view';
  assert.deepEqual(engine.getSnapshot().legalMoves, moves);
  assert.equal(enumerations, 1, 'a repeated snapshot must not enumerate again');

  assert.ok(engine._addNode(vertexId));
  const forbidden = engine._computeStateHash(engine._getNextPlayer(engine.currentPlayer));
  engine._restoreTopologyState(base);
  engine.historyHashes.delete(originalHash);
  engine.historyHashes.add(forbidden);
  assert.ok(!engine.getSnapshot().legalMoves.some(move => move.vertexId === vertexId));
  assert.equal(enumerations, 2, 'changing a history member at the same size/revision invalidates the cache');
  engine._restoreTopologyState(base);
  assert.deepEqual(engine.getSnapshot().legalMoves, moves);
  assert.equal(enumerations, 3);
});

test('interrupted legal cut probes leave the live position intact', () => {
  const engine = new GameEngine({ boardDefinition: createSurfacePreset('cylinder', { gridSize: 5 }) });
  assert.ok(engine.playMove('cv:4').success);
  const before = engine._captureTopologyState();
  const crawl = engine._crawlTopology;
  engine._crawlTopology = function (...args) {
    crawl.apply(this, args);
    throw new Error('interrupted cut probe');
  };
  assert.throws(() => engine._evaluateMove('cv:3'), /interrupted cut probe/);
  engine._crawlTopology = crawl;
  assert.deepEqual(engine._captureTopologyState(), before);
  assert.ok(engine._evaluateMove('cv:3').isAttack);
});

test('topology replay build and strict validation avoid UI snapshots and yield between actions', async () => {
  const fixture = JSON.parse(await readFile(new URL(
    '../../../working/docs/verification/player-feedback-20261112/fixtures/F06-torus-territory-61-v4.json', import.meta.url), 'utf8'));
  const initial = fixture.initialState.topologyState;
  const prototype = TopologyGameEngine.prototype;
  const snapshot = prototype.getSnapshot;
  let snapshots = 0, actionProgress = 0, heartbeatAtProgress = 0;
  let heartbeat = 0;
  const timer = setInterval(() => { heartbeat++; }, 0);
  prototype.getSnapshot = function (...args) { snapshots++; return snapshot.apply(this, args); };
  const options = { onProgress({ completed }) {
    if (completed > actionProgress) {
      assert.ok(heartbeat > heartbeatAtProgress, 'each completed action yields before the next action');
      actionProgress = completed;
      heartbeatAtProgress = heartbeat;
    }
  } };
  try {
    const result = await validateTopologyReplayDocument(fixture, options);
    assert.equal(result.success, true, result.reason);
    assert.equal(snapshots, 0, 'strict event/state/final/document checks do not need legal-move UI snapshots');
    actionProgress = 0;
    heartbeatAtProgress = heartbeat;
    const rebuilt = await createTopologyReplayDocument({ boardDefinition: initial.boardDefinition,
      playerCount: Object.keys(initial.ruleState.startingVertices).length,
      startPlayer: initial.ruleState.currentPlayer, rulesVersion: 'surface-v1', ...options,
    }, fixture.actions);
    assert.deepEqual(rebuilt.integrity, fixture.integrity, 'all original commitments remain exact');
    assert.deepEqual(rebuilt.terminal, fixture.terminal);
    assert.equal(snapshots, 0, 'export builds no intermediate or terminal UI snapshots');
    const finished = await createTopologyReplayDocument({ boardDefinition: initial.boardDefinition,
      playerCount: 2, startPlayer: 'BLACK', rulesVersion: 'surface-v1',
    }, [{ type: 'skip' }, { type: 'skip' }]);
    assert.equal(finished.terminal.status, 'completed');
    assert.equal(finished.terminal.reason, 'all_remaining_players_skipped');
    assert.equal((await validateTopologyReplayDocument(finished)).success, true);
    assert.equal(snapshots, 0, 'completed terminal summaries also avoid legal-move UI scans');
  } finally {
    clearInterval(timer);
    prototype.getSnapshot = snapshot;
  }
});
