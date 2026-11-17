import assert from 'node:assert/strict';
import { GameEngine } from '../GameEngine.js?v=20261029-unified-r1';
import { solveExactEndgame } from '../ExactEndgame.js';

const options = { gridSize: 5, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3' };
const prefix = [
  ['BLACK', [0, 3]], ['WHITE', [0, 4]], ['BLACK', [0, 2]], ['WHITE', [3, 0]],
  ['BLACK', [2, 2]], ['WHITE', [1, 2]], ['BLACK', [2, 0]], ['WHITE', [1, 1]],
];
function position(extra = {}) {
  const game = new GameEngine({ ...options, ...extra });
  game._isReplayingBatch = true;
  for (const [actor, point] of prefix) {
    assert.equal(game.currentPlayer, actor);
    assert.equal(game.playMove(point).success, true);
  }
  return game;
}
const unlimitedClock = { now: () => 0, timeMs: 100, maxNodes: 100000 };
const game = position();
const before = game._captureReplayState();
const answer = solveExactEndgame(game, unlimitedClock);
assert.equal(answer.status, 'complete');
assert.deepEqual(answer.roots, [
  { type: 'move', point: [2, 1], value: 0 }, { type: 'pass', point: null, value: 1 },
]);
assert.equal(answer.bestValue, 1);
assert.deepEqual(game._captureReplayState(), before);

// The native auto-skip makes WHITE act twice; the values below are from the
// independent, unpruned full tree of this exact legal prefix.
assert.equal(game.playMove([2, 1]).success, true);
assert.equal(game.currentPlayer, 'WHITE');
const sameActor = game._captureReplayState();
assert.equal(game.playMove([2, 2]).success, true);
assert.equal(game.currentPlayer, 'WHITE');
game._restoreReplayState(sameActor);
const continued = solveExactEndgame(game, unlimitedClock);
assert.equal(continued.status, 'complete');
assert.deepEqual(continued.roots.map(root => root.value), [0, -1, -1, -1]);
assert.deepEqual(game._captureReplayState(), sameActor);

const original = position();
for (const test of [
  { deadline: 0 }, { maxNodes: 0 }, { maxNodes: 1 },
  { now: (() => { let tick = 0; return () => tick++; })(), timeMs: 2 },
]) {
  const limited = solveExactEndgame(original, { ...unlimitedClock, ...test });
  assert.equal(limited.status, 'incomplete');
  assert.deepEqual(limited.roots, []);
  assert.equal(limited.bestValue, null);
}
assert.equal(solveExactEndgame(original, { ...unlimitedClock, maxRootActions: 1 }).status, 'not-applicable');
for (const unsupported of [
  new GameEngine({ ...options, playerCount: 3 }),
  new GameEngine({ ...options, rootMode: 'relocate' }),
  new GameEngine({ ...options, boardShape: 'diamond' }),
  new GameEngine({ ...options, rulesVersion: 'territory-v1' }),
  new GameEngine({ ...options, gridSize: 10 }),
]) assert.equal(solveExactEndgame(unsupported, unlimitedClock).status, 'not-applicable');
assert.equal(solveExactEndgame(original, { ...unlimitedClock, player: 'WHITE' }).status, 'not-applicable');

// Inspect the isolated engine at its first legal-action query: both explicit
// identity flags must survive even when their coordinates equal the defaults.
const defaults = new GameEngine(options);
const getLegalMoves = GameEngine.prototype.getLegalMoves;
for (const extra of [
  { initialPositions: defaults.initialPositions }, { initialRoots: defaults.initialRoots },
  { initialPositions: defaults.initialPositions, initialRoots: defaults.initialRoots },
]) {
  const custom = position(extra), saved = custom._captureReplayState();
  let observed = false;
  GameEngine.prototype.getLegalMoves = function (...args) {
    if (this !== custom && !observed) {
      observed = true;
      assert.equal(this.hasCustomInitialPositions, custom.hasCustomInitialPositions);
      assert.equal(this.hasCustomInitialRoots, custom.hasCustomInitialRoots);
      assert.deepEqual(this.initialPositions, custom.initialPositions);
      assert.deepEqual(this.initialRoots, custom.initialRoots);
      assert.deepEqual(this._captureReplayState(), saved);
    }
    return getLegalMoves.apply(this, args);
  };
  try { assert.equal(solveExactEndgame(custom, unlimitedClock).status, 'complete'); }
  finally { GameEngine.prototype.getLegalMoves = getLegalMoves; }
  assert.equal(observed, true);
  assert.deepEqual(custom._captureReplayState(), saved);
}
console.log('exact endgame regression passed');
