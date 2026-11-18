import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { proveNativeTerminalRoots } from '../../tools/native-terminal-root-proof-v1.mjs';

const settings = size => ({ gridSize: size, playerCount: 2, boardShape: 'triangle',
  rulesVersion: 'territory-v3', rootMode: 'classic', rootRulesVersion: 'root-v1',
  protectionRule: 'duel-first-unprotected-v1', startPlayer: 'BLACK', deferTerritoryUpdates: true });
const config = overrides => ({ timeMs: 60000, clock: () => 0, ...overrides });
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const capture = engine => ({ state: serializeEngineState(engine), replay: engine._captureReplayState(),
  batch: engine._isReplayingBatch, scratch: ['_bfsQueue', '_bfsWall', '_bfsWater', '_bfsRequired']
    .map(k => Array.from(engine[k])), epoch: engine._bfsEpoch,
  cacheOwn: Object.hasOwn(engine, '_snapshotLegalCache'), cache: structuredClone(engine._snapshotLegalCache),
  undoOwn: Object.hasOwn(engine, '_moveProbeUndo'), undo: structuredClone(engine._moveProbeUndo) });
const pass = result => result.roots.find(row => row.action.type === 'pass');
const play = (game, sequence) => {
  for (const [actor, point] of sequence) {
    assert.equal(game.currentPlayer, actor);
    assert.equal(game.playMove(point).success, true);
  }
};
const prefix = [['BLACK',[0,1]], ['WHITE',[9,1]], ['BLACK',[8,0]], ['WHITE',[2,8]],
  ['BLACK',[8,1]], ['WHITE',[7,3]], ['BLACK',[8,2]]];
const game = new GameEngine(settings(11)); play(game, prefix);
assert.equal(hash(serializeEngineState(game)), 'db979df25a05bd3fd343fcbebf1af84542fc562b111fae7bd2aa8b7076b71821');
assert.equal(game.currentPlayer, 'BLACK'); assert.equal(game.consecutiveSkips, 1);
const before = capture(game), result = proveNativeTerminalRoots(game, config());
assert.deepEqual(capture(game), before);
assert.equal(result.roots.length, 42); assert.equal(result.legal_mask.filter(Boolean).length, 42);
assert.equal(pass(result).status, 'TERMINAL'); assert.deepEqual(pass(result).area, { BLACK: 19, WHITE: 2 });
assert.deepEqual(pass(result).leaders, ['BLACK']); assert.equal(pass(result).wdl, 'win');
assert.equal(result.proof_kind, 'IMMEDIATE_NATURAL_WIN');
assert.equal(result.roots.find(row => row.index === result.proven_winning_index).value, 1);
assert.ok(result.roots.some(row => row.status === 'UNKNOWN' && row.reason === 'nonterminal'));
assert.ok(result.roots.every((row, i, rows) => row.before_sha256 === result.root_state_sha256
  && (i === 0 || rows[i - 1].index < row.index)));
assert.ok(result.roots.every(row => row.status === 'TERMINAL' || !('value' in row)));

// Two consecutive explicit passes in a fresh symmetric game give a real draw.
const drawGame = new GameEngine(settings(5)); assert.equal(drawGame.skipTurn().success, true);
const drawBefore = capture(drawGame), draw = proveNativeTerminalRoots(drawGame, config());
assert.equal(pass(draw).status, 'TERMINAL'); assert.equal(pass(draw).wdl, 'draw');
assert.equal(pass(draw).value, 0); assert.deepEqual(capture(drawGame), drawBefore);

// Find a small valid two-move position where the second player loses on PASS
// after the first player's PASS. This uses only native fresh-genesis transitions.
function losingPassFixture() {
  const initial = new GameEngine(settings(5));
  for (const first of initial.getLegalMoves()) {
    const afterFirst = new GameEngine(settings(5));
    if (!afterFirst.playMove(first.point).success || afterFirst.currentPlayer !== 'WHITE') continue;
    for (const second of afterFirst.getLegalMoves()) {
      const candidate = new GameEngine(settings(5));
      if (!candidate.playMove(first.point).success || !candidate.playMove(second.point).success
        || candidate.gameOver || candidate.currentPlayer !== 'BLACK' || !candidate.skipTurn().success
        || candidate.gameOver || candidate.currentPlayer !== 'WHITE') continue;
      const reference = new GameEngine(settings(5));
      assert.equal(reference.playMove(first.point).success, true);
      assert.equal(reference.playMove(second.point).success, true);
      assert.equal(reference.skipTurn().success, true);
      assert.equal(reference.skipTurn().success, true);
      if (reference.gameOver && reference.getWinner() === 'BLACK') return candidate;
    }
  }
  throw new Error('No losing PASS fixture found');
}
const lossGame = losingPassFixture(), lossBefore = capture(lossGame), loss = proveNativeTerminalRoots(lossGame, config());
assert.equal(pass(loss).status, 'TERMINAL'); assert.equal(pass(loss).wdl, 'loss');
assert.equal(pass(loss).value, -1); assert.deepEqual(capture(lossGame), lossBefore);

// A g11 native move automatically skips BLACK, so WHITE acts twice.
const sequence = [['BLACK',[1,0]], ['WHITE',[9,0]], ['BLACK',[0,9]], ['WHITE',[2,8]],
  ['BLACK',[3,6]], ['WHITE',[2,7]], ['BLACK',[1,8]], ['WHITE',[2,0]], ['BLACK',[0,5]],
  ['WHITE',[1,1]], ['BLACK',[2,5]]];
const auto = new GameEngine(settings(11)); play(auto, sequence);
const autoBefore = capture(auto), autoResult = proveNativeTerminalRoots(auto, config());
const autoRow = autoResult.roots.find(row => row.action.type === 'move' && row.action.point.join(',') === '0,1');
assert.ok(autoRow); assert.equal(autoRow.status, 'UNKNOWN'); assert.equal(autoRow.reason, 'nonterminal');
assert.deepEqual(capture(auto), autoBefore);
const reference = new GameEngine(settings(11)); play(reference, sequence);
assert.equal(reference.playMove([0,1]).success, true); assert.equal(reference.currentPlayer, 'WHITE');
assert.equal(reference.consecutiveSkips, 1); assert.equal(autoRow.after_sha256, hash(serializeEngineState(reference)));

// A scorer that arrives at the deadline cannot yield proof.
const lateGame = new GameEngine(settings(11)); play(lateGame, prefix);
const lateBefore = capture(lateGame), nativeWinner = lateGame.getWinner; let late = false;
lateGame.getWinner = function () { const winner = nativeWinner.call(this); late = true; return winner; };
const lateResult = proveNativeTerminalRoots(lateGame, config({ timeMs: 10, clock: () => late ? 10 : 0 }));
delete lateGame.getWinner;
assert.equal(lateResult.budget.timedOut, true); assert.equal(pass(lateResult).status, 'UNKNOWN');
assert.equal(pass(lateResult).reason, 'deadline'); assert.equal(lateResult.proven_winning_action, null);
assert.ok(lateResult.roots.filter(row => row.action.type === 'move').every(row => row.reason === 'not_checked'));
assert.deepEqual(capture(lateGame), lateBefore);

// Exception after terminal scoring refreshes a stale cache; every mutable
// snapshot component and ephemeral property must still match the original.
const throwing = new GameEngine(settings(11)); play(throwing, prefix);
throwing._territoryCacheRevision = -1;
const throwBefore = capture(throwing), realWinner = throwing.getWinner;
throwing.getWinner = function () { realWinner.call(this); throw new Error('fixture-cache-stop'); };
assert.throws(() => proveNativeTerminalRoots(throwing, config()), /fixture-cache-stop/);
delete throwing.getWinner; assert.deepEqual(capture(throwing), throwBefore);

// Any active probe, including an empty Map, is rejected before mutation.
const probe = new GameEngine(settings(5)); probe._moveProbeUndo = new Map();
const probeBefore = capture(probe);
assert.throws(() => proveNativeTerminalRoots(probe, config()), /active move probe/);
assert.deepEqual(capture(probe), probeBefore);
const zero = new GameEngine(settings(5)), zeroBefore = capture(zero);
const timedOut = proveNativeTerminalRoots(zero, config({ timeMs: 0 }));
assert.equal(timedOut.proven_winning_action, null);
assert.ok(timedOut.roots.every(row => row.reason === 'not_checked' && row.after_sha256 === null));
assert.deepEqual(capture(zero), zeroBefore);
console.log(JSON.stringify({ status: 'PASS_NATIVE_TERMINAL_ROOT_PROOF_FIXTURES',
  scope: 'bounded same-engine fixtures; not independent rule proof or strength evaluation' }));
