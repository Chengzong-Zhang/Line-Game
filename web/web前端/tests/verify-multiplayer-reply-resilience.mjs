// Bounded unit/tactical checks, not a strength or latency benchmark. These are
// new controlled physical boards; natural-play reachability is not claimed.
import assert from 'node:assert/strict';
import { GameEngine } from '../GameEngine.js';
import { saveState, restoreState } from '../AIEngine.js';
import { evaluateNonterminalTeacher, evaluateReplyResilience } from '../MultiplayerHardValue.js';
import { multiplayerMetrics, fastPolicyCandidates, probeMultiplayerReplyResilience } from '../MultiplayerSearch.js';

const started = performance.now();
const key = point => point.join(',');
const board = (followupSupport = false) => {
  const engine = new GameEngine({ gridSize: 9, playerCount: 3, rulesVersion: 'territory-v3', deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  for (const p of engine.validPositions) engine.grid.set(key(p), 0);
  for (const player of engine.activePlayers) engine.edges[player] = new Set();
  const nodes = { BLACK: [[0,0],[0,2],...(followupSupport ? [[0,4],[0,6],[3,0]] : []),[4,0]],
    WHITE: [[0,8],[1,7],[1,5],[2,6],[2,1],[4,4]], PURPLE: [[8,0]] };
  for (const [player, points] of Object.entries(nodes)) for (const point of points)
    engine.grid.set(key(point), engine._getPlayerStates(player).node);
  // WHITE's existing vertical line blocks BLACK's diagonal before either
  // candidate attack; this explicit physical ordering is part of the fixture.
  for (const player of ['WHITE', 'BLACK', 'PURPLE']) engine._connectAllCrawl(player);
  engine.currentPlayer = 'BLACK'; engine.historyHashes = new Set([engine._computeStateHash('BLACK')]);
  return engine;
};
const clone = source => {
  const engine = new GameEngine({ gridSize: source.gridSize, playerCount: source.playerCount,
    boardShape: source.boardShape, initialPositions: source.initialPositions,
    rulesVersion: source.rulesVersion, deferTerritoryUpdates: true });
  restoreState(engine, saveState(source)); engine._isReplayingBatch = true; return engine;
};
const options = { timeMs: 5000, maxReplies: 128, maxProbes: 4096 };
const source = board(), before = saveState(source);
const refs = { grid: source.grid, edges: source.edges, history: source.historyHashes };
const candidates = fastPolicyCandidates(source);
assert(candidates.every(candidate => candidate.features.length === 16));
const metrics = multiplayerMetrics(source);
const oldValue = evaluateNonterminalTeacher(metrics, 'BLACK', source.activePlayers, source.validPositions.length);

const probe = (point, input = source) => {
  const inputBefore = saveState(input), inputGrid = input.grid, inputEdges = input.edges, inputHistory = input.historyHashes;
  const result = probeMultiplayerReplyResilience(input, point, options);
  assert.equal(result.complete, true, JSON.stringify(result));
  assert.equal(result.replyPlayer, 'WHITE');
  const native = clone(input);
  assert(native.playMove(point).success);
  assert.equal(result.repliesCompleted, native.getLegalMoves().length + 1, 'all native MOVE replies and PASS checked');
  assert.deepEqual(saveState(input), inputBefore);
  assert.equal(input.grid, inputGrid); assert.equal(input.edges, inputEdges); assert.equal(input.historyHashes, inputHistory);
  assert.deepEqual(saveState(source), before);
  assert.equal(source.grid, refs.grid); assert.equal(source.edges, refs.edges); assert.equal(source.historyHashes, refs.history);
  return result;
};

const expansion = probe([6,0]), reinforced = probe([2,0]);
assert(expansion.signal.cutRisk > reinforced.signal.cutRisk, JSON.stringify({ expansion, reinforced }));
assert(expansion.signal.score < reinforced.signal.score, 'reinforcement beats vulnerable expansion after worst reply');

const attackSource = board(true);
const attackBefore = saveState(attackSource), attackEvaluateDescriptor = Object.getOwnPropertyDescriptor(attackSource, '_evaluateMove');
const sustained = probe([2,2], attackSource), oneOff = probe([2,4], attackSource);
assert.equal(sustained.signal.attackNodeSurvives, true);
assert.equal(sustained.signal.sustainedCutNodes, 1);
assert(sustained.signal.followupCutNodes >= 1, 'a new capturing cut survives the worst scored reply');
// This deliberately preserves a negative result found while tightening the
// check: its worst composite-score reply retains a second cut, but a different
// legal reply removes all second cuts. Do not call it an unavoidable chain.
assert.equal(sustained.minimumFollowupCutNodes, 0);
assert.equal(sustained.allRepliesRetainFollowupCut, false);
assert(sustained.signal.followupCutPoint !== null);
assert.equal(oneOff.signal.attackNodeSurvives, false);
assert.equal(oneOff.signal.sustainedCutNodes, 0);
assert(sustained.signal.score > oneOff.signal.score, 'surviving cut beats a cut whose support is severed');
const witness = clone(attackSource);
assert(witness.playMove([2,4]).success);
assert(witness.playMove([1,4]).success);
assert.notEqual(witness.grid.get('2,4'), witness._getPlayerStates('BLACK').node, 'native countercut removes attacking node');
const continuation = clone(attackSource);
assert(continuation.playMove([2,2]).success);
assert((sustained.worstReply === null ? continuation.skipTurn() : continuation.playMove(sustained.worstReply)).success);
// Conditional own turn only: no claim that omitted intervening seats cooperate.
continuation.currentPlayer = 'BLACK';
assert(continuation._evaluateMove(sustained.signal.followupCutPoint, 'BLACK').legal);
const enemyBefore = continuation.validPositions.filter(p => continuation._getOpponents('BLACK')
  .some(player => continuation._getState(p) === continuation._getPlayerStates(player).node)).length;
assert(continuation.playMove(sustained.signal.followupCutPoint).success);
const enemyAfter = continuation.validPositions.filter(p => continuation._getOpponents('BLACK')
  .some(player => continuation._getState(p) === continuation._getPlayerStates(player).node)).length;
assert.equal(enemyBefore - enemyAfter, sustained.signal.followupCutNodes);

// Incomplete scans never expose the optimistic minimum of a reply prefix.
for (const partial of [
  probeMultiplayerReplyResilience(attackSource, [2,4], { ...options, maxReplies: 1 }),
  probeMultiplayerReplyResilience(attackSource, [2,4], { ...options, maxProbes: 1 }),
  probeMultiplayerReplyResilience(attackSource, [2,4], { ...options, timeMs: 0 }),
]) {
  assert.equal(partial.complete, false); assert.equal(partial.signal, null); assert.equal(partial.worstReply, null);
  assert.equal(partial.minimumFollowupCutNodes, null);
  assert.equal(partial.allRepliesRetainFollowupCut, null);
}
let ticks = 0;
assert.throws(() => probeMultiplayerReplyResilience(attackSource, [2,4], {
  ...options, now: () => { if (++ticks === 8) throw new Error('clock-test'); return 0; },
}), /clock-test/);
assert.deepEqual(saveState(source), before);
assert.deepEqual(saveState(attackSource), attackBefore);
assert.deepEqual(Object.getOwnPropertyDescriptor(attackSource, '_evaluateMove'), attackEvaluateDescriptor);

// A history-only change must reject the otherwise legal countercut. Build the
// exact native post-reply hash, including the real next seat, without mocks.
const historySource = clone(attackSource), afterCut = clone(attackSource);
assert(afterCut.playMove([2,4]).success);
const cutReply = clone(afterCut);
assert(cutReply.playMove([1,4]).success);
const forbidden = [...cutReply.historyHashes].at(-1);
historySource.historyHashes.add(forbidden);
const restricted = probeMultiplayerReplyResilience(historySource, [2,4], options);
const restrictedNative = clone(historySource);
assert(restrictedNative.playMove([2,4]).success);
assert(!restrictedNative.getLegalMoves().some(move => key(move.point) === '1,4'));
assert.equal(restricted.complete, true);
assert.equal(restricted.repliesCompleted, restrictedNative.getLegalMoves().length + 1);
assert.deepEqual(saveState(source), before);

// Native 4–6 player seats and both rules remain supported. These opening cases
// verify coverage/isolation only and are not tactical strength claims.
for (const playerCount of [4,5,6]) for (const rulesVersion of ['territory-v2','territory-v3']) {
  const engine = new GameEngine({ gridSize: 5, playerCount, rulesVersion, deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  const snapshot = saveState(engine), point = engine.getLegalMoves()[0].point;
  const result = probeMultiplayerReplyResilience(engine, point, options);
  assert.equal(result.complete, true, JSON.stringify(result));
  const native = clone(engine); assert(native.playMove(point).success);
  assert.equal(result.replyPlayer, native.currentPlayer);
  assert.equal(result.repliesCompleted, native.getLegalMoves().length + 1);
  assert.deepEqual(saveState(engine), snapshot);
}
assert.deepEqual(fastPolicyCandidates(source), candidates, 'existing 16-feature policy results unchanged');
assert.deepEqual(evaluateNonterminalTeacher(multiplayerMetrics(source), 'BLACK', source.activePlayers,
  source.validPositions.length), oldValue, 'default leaf values unchanged');
assert.throws(() => evaluateReplyResilience({ boardPointCount: 45, ownNodesAfterRoot: 2,
  retainedOwnNodes: 3, capturedNodesAfterRoot: 0, retainedCapturedNodes: 0, attackNodeSurvives: true }), /Invalid/);
for (const result of [expansion, reinforced, sustained, oneOff]) {
  assert(result.signal.score >= -1 && result.signal.score <= 1);
  assert(result.probes <= options.maxProbes && result.actions <= options.maxReplies + options.maxProbes + 1);
}
console.log(JSON.stringify({ status: 'PASS', scope: 'bounded single-reply helper; not integrated into Hard',
  elapsedMs: performance.now() - started,
  tactical: Object.fromEntries(Object.entries({ expansion, reinforced, sustained, oneOff }).map(([name, row]) =>
    [name, { worstReply: row.worstReply, signal: row.signal, replies: row.repliesCompleted,
      minimumFollowupCutNodes: row.minimumFollowupCutNodes,
      allRepliesRetainFollowupCut: row.allRepliesRetainFollowupCut }])) }, null, 2));
