import test from 'node:test';
import assert from 'node:assert/strict';
import { sut } from './helpers.mjs';
import { restoreGame, applyAction, ruleView } from '../src/state.js';
import { topologyLatestMoves } from '../src/topology-latest-moves.js';
import { buildTopologyTerritoryDisplay } from '../src/topology/TerritoryDisplay.js';

const settings = sut.topologySettingsFor(sut.createCylinderBoardDefinition({ width: 4, height: 4 }));
const actions = ['cv:1', 'cv:2', 'cv:4', 'cv:8'].map(vertexId => ({ type: 'move', vertexId }));
const expected = [{}, { BLACK: 'cv:1' }, { BLACK: 'cv:1', WHITE: 'cv:2' },
  { BLACK: 'cv:4', WHITE: 'cv:2' }, { WHITE: 'cv:8' }];

for (const checkpointBudgetBytes of [0, 128, 6 * 1024 * 1024]) {
  test(`Worker markers survive cuts, checkpoint rewinds and uncached restoration with budget ${checkpointBudgetBytes}`, async () => {
    const run = sut.createTaskRuntime({ checkpointBudgetBytes });
    for (const cursor of [4, 2, 4, 1, 0, 3, 4]) {
      const view = await run({ kind: 'STATE', payload: { settings, actions: actions.slice(0, cursor) }, context: {} });
      assert.deepEqual(view.snapshot.latestMoves, expected[cursor]);
      assert.equal(view.stateHash, sut.checksum(view.topologyState));
      assert.equal('latestMoves' in view.topologyState, false);
      assert.equal('latestMoves' in view.topologyState.ruleState, false);
      assert.deepEqual(view.snapshot.displayPolygons, buildTopologyTerritoryDisplay(view.snapshot));
      assert.equal('displayPolygons' in view.topologyState, false);
      view.snapshot.latestMoves.BLACK = 'changed';
    }
  });
}

test('strict native import, validated save and a rejected action preserve exact Worker markers', async () => {
  const document = sut.createTopologyReplayDocument(settings, actions), before = JSON.stringify(document);
  const run = sut.createTaskRuntime();
  const imported = await run({ kind: 'IMPORT_REPLAY', payload: { text: before }, context: {} });
  assert.deepEqual(imported.snapshot.latestMoves, expected[4]);
  assert.equal(imported.stateHash, document.finalState.stateHash);
  const initial = await run({ kind: 'STATE', payload: { settings, actions: [] }, context: {} });
  assert.deepEqual(initial.snapshot.latestMoves, {});
  const validated = await run({ kind: 'VALIDATE_SAVE', payload: { payload: {
    session: imported.session, mode: 'human', difficulty: 'normal',
  } }, context: {} });
  assert.deepEqual(validated.snapshot.latestMoves, expected[4]);
  const current = await run({ kind: 'STATE', payload: { settings, actions: actions.slice(0, 2) }, context: {} });
  await assert.rejects(async () => run({ kind: 'APPLY', payload: { settings, actions: actions.slice(0, 2),
    action: { type: 'move', vertexId: 'invalid' } }, context: { boardHash: current.boardHash,
    topologyProtocolVersion: current.topologyProtocolVersion, revision: current.snapshot.positionRevision } }));
  const recovered = await run({ kind: 'STATE', payload: { settings, actions: actions.slice(0, 2) }, context: {} });
  assert.deepEqual(recovered.snapshot.latestMoves, expected[2]);
  assert.equal(recovered.stateHash, current.stateHash);
  assert.equal(JSON.stringify(document), before);
});

test('Worker metadata clears explicit and implicit PASS markers and out-of-turn resignation', () => {
  const passed = restoreGame(settings, actions.slice(0, 2));
  assert.deepEqual(topologyLatestMoves(passed), expected[2]);
  assert.equal(applyAction(passed, { type: 'skip' }).success, true);
  assert.deepEqual(ruleView(passed).snapshot.latestMoves, { WHITE: 'cv:2' });
  const resigned = restoreGame(settings, actions.slice(0, 2));
  assert.equal(applyAction(resigned, { type: 'resign', player: 'WHITE' }).success, true);
  assert.deepEqual(ruleView(resigned).snapshot.latestMoves, { BLACK: 'cv:1' });
  const automatic = restoreGame(settings, actions.slice(0, 2));
  automatic._evaluateMove = () => ({ legal: false });
  assert.equal(applyAction(automatic, { type: 'skip' }).success, true);
  assert.equal(automatic.gameOver, true);
  assert.deepEqual(ruleView(automatic).snapshot.latestMoves, {});
  assert.equal(automatic.getStateAt('cv:2'), 3, 'automatic PASS clears a surviving node marker');
});

test('speculative search and failed replay transactions preserve both markers and complete rule state', async () => {
  const engine = restoreGame(settings, actions.slice(0, 2));
  const before = ruleView(engine);
  assert.equal(engine.replayBatch(transaction => {
    assert.equal(applyAction(transaction, actions[2]).success, true);
    return { success: false, reason: 'TEST_ROLLBACK' };
  }).success, false);
  assert.throws(() => engine.replayBatch(transaction => {
    applyAction(transaction, actions[2]); throw new Error('TEST_INTERRUPTED');
  }), /TEST_INTERRUPTED/);
  assert.equal(ruleView(engine).stateHash, before.stateHash);
  assert.deepEqual(topologyLatestMoves(engine), before.snapshot.latestMoves);
  const run = sut.createTaskRuntime();
  const initial = await run({ kind: 'STATE', payload: { settings, actions: actions.slice(0, 2) }, context: {} });
  for (const kind of ['AI', 'HINT', 'ANALYZE']) {
    await run({ kind, payload: { settings, actions: actions.slice(0, 2), profile: 'topology-generic', timeLimitMs: 25, depth: 1 },
      context: { boardHash: initial.boardHash, topologyProtocolVersion: initial.topologyProtocolVersion,
        revision: initial.snapshot.positionRevision, player: initial.snapshot.currentPlayer } });
    const after = await run({ kind: 'STATE', payload: { settings, actions: actions.slice(0, 2) }, context: {} });
    assert.equal(after.stateHash, initial.stateHash);
    assert.deepEqual(after.snapshot.latestMoves, initial.snapshot.latestMoves);
  }
});
