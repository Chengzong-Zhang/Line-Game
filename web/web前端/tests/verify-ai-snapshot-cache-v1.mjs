// Regression for reused AI search snapshots: restoring must not alias the
// saved territory cache, even across branches, exceptions, and repeated use.
import assert from 'node:assert/strict';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { MCTSAI, MinimaxAI, saveState, restoreState } from '../AIEngine.js';

function position() {
  const game = new GameEngine({ gridSize: 5, playerCount: 2, boardShape: 'triangle',
    rulesVersion: 'territory-v3', rootMode: 'classic', protectionRule: 'duel-first-unprotected-v1',
    deferTerritoryUpdates: true });
  game._updateTerritories();
  return game;
}

function assertRestored(game, ruleState, serialized, label) {
  assert.deepEqual(serializeEngineState(game), serialized, `${label}: serialized state/history changed`);
  assert.deepEqual(saveState(game), ruleState, `${label}: maps, sets, revisions or territory cache changed`);
  assert.equal(game.hasPendingTerritoryUpdate(), false, `${label}: cache validity changed`);
}

// The direct g5 reproduction: the first restored branch refreshes territory,
// then the same root snapshot must still be reusable without cache poisoning.
const game = position(), snapshot = saveState(game), expected = structuredClone(snapshot);
const serialized = serializeEngineState(game), previousReplay = game._isReplayingBatch;
assert.equal(game.hasPendingTerritoryUpdate(), false);
for (let i = 0; i < 3; i++) {
  restoreState(game, snapshot);
  assert.notStrictEqual(game.cachedTerritories, snapshot.cachedTerritories, 'restored cache aliases saved cache');
  assert.notStrictEqual(game.cachedTerritories.BLACK, snapshot.cachedTerritories.BLACK, 'restored territory aliases saved territory');
  game._isReplayingBatch = true;
  assert.equal(game.playMove([1, 0]).success, true);
  game._updateTerritories();
  assert.notDeepEqual(game.cachedTerritories, expected.cachedTerritories, 'fixture did not change the branch territory');
  restoreState(game, snapshot);
  assert.deepEqual(snapshot, expected, 'branch mutated the reusable snapshot');
  assertRestored(game, expected, serialized, `branch ${i}`);
}
game._isReplayingBatch = previousReplay;

// Both nested UI geometry fields must be copied in both directions as well.
const visual = saveState(game);
visual.cachedTerritories.BLACK.polygon = [[1, 2], [3, 4]];
visual.cachedTerritories.BLACK.renderPoints = [[2, 1], [1, 1]];
const visualExpected = structuredClone(visual.cachedTerritories.BLACK);
restoreState(game, visual);
assert.notStrictEqual(game.cachedTerritories.BLACK.polygon, visual.cachedTerritories.BLACK.polygon);
assert.notStrictEqual(game.cachedTerritories.BLACK.polygon[0], visual.cachedTerritories.BLACK.polygon[0]);
assert.notStrictEqual(game.cachedTerritories.BLACK.renderPoints, visual.cachedTerritories.BLACK.renderPoints);
assert.notStrictEqual(game.cachedTerritories.BLACK.renderPoints[0], visual.cachedTerritories.BLACK.renderPoints[0]);
game.cachedTerritories.BLACK.polygon[0][0] = 99;
game.cachedTerritories.BLACK.renderPoints[0][0] = 98;
assert.deepEqual(visual.cachedTerritories.BLACK, visualExpected, 'nested changes modified the saved cache');
restoreState(game, visual);
assert.deepEqual(game.cachedTerritories.BLACK, visualExpected, 'repeat restore lost saved geometry');

// Real bounded entry points must preserve root rules and cache after both an
// ordinary search and an exception raised while publishing a search result.
for (const [name, makeAI] of [
  ['minimax', () => new MinimaxAI(1)],
  ['mcts', () => new MCTSAI({ simulations: 2, rolloutDepth: 3, seed: 20261118 })],
]) {
  for (const interrupted of [false, true]) {
    const engine = position(), before = structuredClone(saveState(engine));
    const original = serializeEngineState(engine), oldFlag = engine._isReplayingBatch;
    const ai = makeAI(), call = () => ai.getTopMoves(engine, engine.currentPlayer, 2,
      interrupted ? { onProgress: () => { throw new Error('fixture-progress-stop'); } } : {});
    if (interrupted) assert.throws(call, /fixture-progress-stop/, `${name}: exception path was not exercised`);
    else assert.ok(Array.isArray(call()), `${name}: expected search result`);
    assert.equal(engine._isReplayingBatch, oldFlag, `${name}: replay flag changed`);
    assertRestored(engine, before, original, `${name}/${interrupted ? 'exception' : 'normal'}`);
  }
}

console.log(JSON.stringify({ status: 'PASS_AI_SNAPSHOT_CACHE_REGRESSION',
  cases: ['reused_root_snapshot', 'real_branch_territory_refresh', 'nested_geometry_isolation',
    'minimax_and_mcts_normal_and_exception'], scope: 'g5 bounded regression; not a strength test' }));
