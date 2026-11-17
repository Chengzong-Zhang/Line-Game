import assert from 'node:assert/strict';
import { GameEngine } from '../GameEngine.js?v=20261029-unified-r1';
import { nativeV3Areas } from '../NativeV3Score.js';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { engineFromTrainingState } from '../../tools/defensive-training-data-v1.mjs';

const options = { gridSize: 5, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3' };
const game = new GameEngine(options);
game._isReplayingBatch = true;
const scratch = e => ({ epoch: e._bfsEpoch, wall: [...e._bfsWall], water: [...e._bfsWater],
  required: [...e._bfsRequired], queue: [...e._bfsQueue], replay: e._captureReplayState() });
function compare(e) {
  const before = scratch(e);
  const direct = nativeV3Areas(e);
  assert.deepEqual(scratch(e), before);
  e._updateTerritories();
  for (const p of e.activePlayers) assert.equal(direct[p], e.cachedTerritories[p].area);
  return direct;
}
compare(game);
for (const [actor, point] of [
  ['BLACK', [0, 3]], ['WHITE', [0, 4]], ['BLACK', [0, 2]], ['WHITE', [3, 0]],
  ['BLACK', [2, 2]], ['WHITE', [1, 2]], ['BLACK', [2, 0]], ['WHITE', [1, 1]],
]) {
  assert.equal(game.currentPlayer, actor);
  assert.equal(game.playMove(point).success, true);
  compare(game);
}
const initial = game._captureReplayState();
const actions = [...game.getLegalMoves().map(m => m.point), null];
assert.ok(actions.some(p => p === null) && actions.some(p => p !== null));
for (const point of actions) {
  try {
    assert.equal((point === null ? game.skipTurn() : game.playMove(point)).success, true);
    compare(game);
    for (let i = 0; !game.gameOver && i < 3; i++) assert.equal(game.skipTurn().success, true);
    assert.equal(game.gameOver, true);
    const areas = compare(game);
    const diff = Math.sign(areas.BLACK - areas.WHITE);
    assert.equal(game.getWinner(), diff === 0 ? 'DRAW' : diff > 0 ? 'BLACK' : 'WHITE');
  } finally { game._restoreReplayState(initial); }
}
for (const options2 of [
  { playerCount: 3 }, { boardShape: 'diamond' }, { rulesVersion: 'territory-v1' },
  { rootMode: 'relocate' }, { gridSize: 12 },
]) assert.throws(() => nativeV3Areas(new GameEngine({ ...options, ...options2 })), /Unsupported/);
const resigned = new GameEngine(options); resigned.resignedPlayers.add('BLACK');
assert.throws(() => nativeV3Areas(resigned), /Unsupported/);
// The training loader imports GameEngine without the query string and thus
// produces a different constructor identity from the solver's native clone.
const selectedBytes = await readFile('working/tmp/high-level-ai-20261117/endgame-g11/eligibility-U4pmlv/selected-states.json');
assert.equal(createHash('sha256').update(selectedBytes).digest('hex'),
  'b9b3c7f678060d949db7b6c6409e88e843815bcbaf635210286bb4f1089f79af');
for (const item of JSON.parse(selectedBytes)) {
  const recovered = engineFromTrainingState(item.state);
  assert.equal(recovered instanceof GameEngine, false);
  assert.equal(recovered.gridSize, 11);
  compare(recovered);
}
console.log('native v3 score regression passed');
