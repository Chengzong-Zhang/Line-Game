// Short deterministic fixtures; no model, teacher, training, or long search.
import assert from 'node:assert/strict';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { searchNativeTerminalPolicy } from '../../tools/native-terminal-search-policy-v1.mjs';

const settings = size => ({ gridSize: size, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', rootRulesVersion: 'root-v1', protectionRule: 'duel-first-unprotected-v1',
  startPlayer: 'BLACK', deferTerritoryUpdates: true });
const config = overrides => ({ seed: 123, maxAttempts: 1, maxRolloutSteps: 1, timeMs: 60000,
  exploration: Math.SQRT2, clock: () => 0, ...overrides });
const capture = e => ({ state: serializeEngineState(e), replay: e._captureReplayState(), batch: e._isReplayingBatch,
  arrays: ['_bfsQueue', '_bfsWall', '_bfsWater', '_bfsRequired'].map(k => Array.from(e[k])), epoch: e._bfsEpoch,
  cacheOwn: Object.hasOwn(e, '_snapshotLegalCache'), cache: structuredClone(e._snapshotLegalCache),
  undoOwn: Object.hasOwn(e, '_moveProbeUndo'), undo: e._moveProbeUndo });
const assertRestored = (e, prior) => assert.deepStrictEqual(capture(e), prior, 'Search must restore state and cache');
const passEdge = result => result.roots.find(row => row.action.type === 'pass');

// A probe Map can be mutated in place by _setState; reject before any search
// work even when the Map is empty, and compare its detached contents.
for (const entries of [[], [['1,0', 7], ['2,1', 3]]]) {
  const busy = new GameEngine(settings(5));
  busy._moveProbeUndo = new Map(entries);
  const beforeBusy = capture(busy), probeReference = busy._moveProbeUndo;
  const probeContents = structuredClone(busy._moveProbeUndo);
  assert.throws(() => searchNativeTerminalPolicy(busy, config({})), /idle engine.*active move probe/);
  assert.strictEqual(busy._moveProbeUndo, probeReference);
  assert.deepStrictEqual(busy._moveProbeUndo, probeContents);
  assertRestored(busy, beforeBusy);
}

// Independent move and PASS roots and a completely unknown bounded search.
const fresh = new GameEngine(settings(5)), before = capture(fresh);
const unknown = searchNativeTerminalPolicy(fresh, config({ maxAttempts: 1 }));
assert.equal(unknown.status, 'NO_POLICY_UNKNOWN'); assert.equal(unknown.policy_mask, false);
assert.equal(unknown.policy_target, null); assert.equal(unknown.selected_action, null);
assert.equal(unknown.stats.attempts, 1); assert.equal(unknown.stats.completed, 0);
assert.equal(unknown.stats.unknown.rollout_cap, 1);
assert.ok(unknown.roots.some(row => row.action.type === 'move' && Array.isArray(row.action.point)));
assert.deepEqual(passEdge(unknown).action, { type: 'pass', point: null });
assert.equal(unknown.legal_mask.at(-1), true); assertRestored(fresh, before);

// One explicit previous PASS makes root PASS a real terminal, not a fallback.
const afterPass = new GameEngine(settings(5)); assert.equal(afterPass.skipTurn().success, true);
assert.equal(afterPass.consecutiveSkips, 1); assert.equal(afterPass.currentPlayer, 'WHITE');
const roots = afterPass.getLegalMoves().length + 1, passBefore = capture(afterPass);
const terminal = searchNativeTerminalPolicy(afterPass, config({ maxAttempts: roots }));
const edge = passEdge(terminal);
assert.equal(edge.attempts, 1); assert.equal(edge.completed, 1); assert.equal(edge.wdl.draw, 1);
assert.equal(edge.valueSum, 0); assert.equal(terminal.policy_mask, true);
assert.equal(terminal.policy_target[terminal.legal_mask.length - 1], edge.completed / terminal.stats.completed);
assert.equal(terminal.roots.reduce((n, row) => n + row.attempts, 0), terminal.stats.attempts);
assert.equal(terminal.roots.reduce((n, row) => n + row.completed, 0), terminal.stats.completed);
assertRestored(afterPass, passBefore);

// Recorded g11 sequence: BLACK is automatically skipped after WHITE [0,1].
const sequence = [['BLACK',[1,0]], ['WHITE',[9,0]], ['BLACK',[0,9]], ['WHITE',[2,8]],
  ['BLACK',[3,6]], ['WHITE',[2,7]], ['BLACK',[1,8]], ['WHITE',[2,0]], ['BLACK',[0,5]],
  ['WHITE',[1,1]], ['BLACK',[2,5]], ['WHITE',[0,1]]];
const g11 = new GameEngine(settings(11));
for (const [actor, point] of sequence.slice(0, -1)) {
  assert.equal(g11.currentPlayer, actor); assert.equal(g11.playMove(point).success, true);
}
assert.equal(g11.currentPlayer, 'WHITE');
const targetIndex = g11._keyToIdx.get('0,1');
const ordered = g11.getLegalMoves().map(m => g11._keyToIdx.get(m.point.join(','))).sort((a, b) => a - b);
const attemptsToTarget = ordered.indexOf(targetIndex) + 1; assert.ok(attemptsToTarget > 0);
const g11Before = capture(g11);
const g11Search = searchNativeTerminalPolicy(g11, config({ maxAttempts: attemptsToTarget }));
const nextId = g11Search.nodes[0].edges.find(e => e.index === targetIndex).child_id;
const nextNode = g11Search.nodes.find(n => n.id === nextId);
assert.equal(nextNode.player_to_act, 'WHITE', 'Automatic skip must preserve actual actor, not flip by ply');
assertRestored(g11, g11Before);
assert.equal(g11.playMove([0,1]).success, true); assert.equal(g11.currentPlayer, 'WHITE');
assert.equal(g11.consecutiveSkips, 1);
const rootActor = g11.currentPlayer, g11RootCount = g11.getLegalMoves().length + 1, g11PassBefore = capture(g11);
const ref = new GameEngine(settings(11));
for (const [actor, point] of sequence) { assert.equal(ref.currentPlayer, actor); assert.equal(ref.playMove(point).success, true); }
assert.equal(ref.skipTurn().success, true); assert.equal(ref.gameOver, true);
const winner = ref.getWinner(), value = winner === 'DRAW' ? 0 : winner === rootActor ? 1 : -1;
const g11Result = searchNativeTerminalPolicy(g11, config({ maxAttempts: g11RootCount }));
assert.equal(passEdge(g11Result).completed, 1); assert.equal(passEdge(g11Result).valueSum, value);
assertRestored(g11, g11PassBefore);

// Full history is part of node identity, even with an otherwise identical board.
const historyA = new GameEngine(settings(5)), historyB = new GameEngine(settings(5));
historyB.historyHashes.add('fixture-history-distinct');
const originalB = capture(historyB), rootA = searchNativeTerminalPolicy(historyA, config({ maxAttempts: 0 }));
const rootB = searchNativeTerminalPolicy(historyB, config({ maxAttempts: 0 }));
assert.notEqual(rootA.root_state_sha256, rootB.root_state_sha256);
assert.equal(rootB.nodes[0].state_sha256, rootB.root_state_sha256); assertRestored(historyB, originalB);

// Force an exception only after native terminal scoring has refreshed a stale
// territory cache. The captured cache and all scratch buffers must survive.
const throwGame = new GameEngine(settings(5)); assert.equal(throwGame.skipTurn().success, true);
throwGame._territoryCacheRevision = -1;
const throwRoots = throwGame.getLegalMoves().length + 1;
const beforeThrow = capture(throwGame), realWinner = throwGame.getWinner;
throwGame.getWinner = function () { realWinner.call(this); throw new Error('fixture after terminal cache refresh'); };
assert.throws(() => searchNativeTerminalPolicy(throwGame, config({ maxAttempts: throwRoots })),
  /fixture after terminal cache refresh/);
delete throwGame.getWinner; assertRestored(throwGame, beforeThrow);

// A terminal result arriving after the deadline must be UNKNOWN, even though
// native scoring itself succeeded. The fake clock becomes late inside it.
const lateGame = new GameEngine(settings(5)); assert.equal(lateGame.skipTurn().success, true);
const lateRoots = lateGame.getLegalMoves().length + 1;
const beforeLate = capture(lateGame), nativeWinner = lateGame.getWinner; let late = false;
lateGame.getWinner = function () { const result = nativeWinner.call(this); late = true; return result; };
const lateResult = searchNativeTerminalPolicy(lateGame, config({ maxAttempts: lateRoots,
  timeMs: 10, clock: () => late ? 10 : 0 }));
delete lateGame.getWinner;
assert.equal(lateResult.budget.timedOut, true); assert.equal(lateResult.stats.unknown.deadline, 1);
assert.equal(passEdge(lateResult).completed, 0); assert.equal(passEdge(lateResult).unknown.deadline, 1);
assertRestored(lateGame, beforeLate);
console.log(JSON.stringify({ status: 'PASS_NATIVE_TERMINAL_SEARCH_POLICY_FIXTURES',
  scope: 'bounded g5/g11 native same-engine fixtures; not model strength, policy admission or independent rules' }));
