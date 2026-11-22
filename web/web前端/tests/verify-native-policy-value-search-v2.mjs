import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { searchNativePolicyValue as searchV1 } from '../../tools/native-policy-value-search-v1.mjs';
import { searchNativePolicyValueV2 as searchV2 } from '../../tools/native-policy-value-search-v2.mjs';

const hash = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const settings = (size = 5, startPlayer = 'BLACK') => ({ gridSize: size, playerCount: 2, boardShape: 'triangle',
  rulesVersion: 'territory-v3', rootMode: 'classic', rootRulesVersion: 'root-v1',
  protectionRule: 'duel-first-unprotected-v1', startPlayer, deferTerritoryUpdates: true });
const config = more => ({ testOnly: true, maxSimulations: 3, maxNodes: 100, maxDepth: 8,
  timeMs: 60000, proofTimeMs: 0, cPuct: 1, priorMix: 0, clock: () => 0, ...more });
const capture = e => ({ state: serializeEngineState(e), replay: e._captureReplayState(), batch: e._isReplayingBatch,
  scratch: ['_bfsQueue','_bfsWall','_bfsWater','_bfsRequired'].map(k => Array.from(e[k])), epoch: e._bfsEpoch,
  cacheOwn: Object.hasOwn(e,'_snapshotLegalCache'), cache: structuredClone(e._snapshotLegalCache),
  undoOwn: Object.hasOwn(e,'_moveProbeUndo'), undo: structuredClone(e._moveProbeUndo) });
const clone = e => { const x = new GameEngine(settings(e.gridSize, e.startPlayer));
  x._restoreReplayState(e._captureReplayState()); x._isReplayingBatch = true; return x; };
function evaluatorFor(root, rootIndex, dangerousHash = null) {
  const rootHash = hash(serializeEngineState(root)), rootActor = root.currentPlayer;
  return e => {
    const state = serializeEngineState(e), stateHash = hash(state), n = e.validPositions.length;
    const legal = Array(n + 1).fill(false);
    for (const move of e.getLegalMoves()) legal[e._keyToIdx.get(move.point.join(','))] = true;
    legal[n] = true;
    const probabilities = Array(n + 1).fill(0);
    // At the root choose the same first action; in the reply state the highest
    // prior is its first legal move, while all other replies have zero prior.
    const first = legal.findIndex(Boolean), preferred = stateHash === rootHash ? rootIndex : first;
    probabilities[preferred] = 1;
    const rootValue = stateHash === dangerousHash ? -1 : 0;
    return { actor: e.currentPlayer, state_sha256: stateHash, source: 'NETWORK_PREDICTION', legal_mask: legal,
      probabilities, value: e.currentPlayer === rootActor ? rootValue : -rootValue };
  };
}
function fixture(actor) {
  const e = new GameEngine(settings(5, actor));
  assert.equal(e.currentPlayer, actor);
  const rootMove = e.getLegalMoves()[0], rootIndex = e._keyToIdx.get(rootMove.point.join(','));
  const child = clone(e); assert.equal(child.playMove(rootMove.point).success, true);
  assert.equal(child.gameOver, false); assert.notEqual(child.currentPlayer, actor);
  const replyMoves = child.getLegalMoves(); assert.ok(replyMoves.length >= 2);
  const preferred = child._keyToIdx.get(replyMoves[0].point.join(','));
  const dangerMove = replyMoves[1], dangerIndex = child._keyToIdx.get(dangerMove.point.join(','));
  const grandchild = clone(child); assert.equal(grandchild.playMove(dangerMove.point).success, true);
  assert.equal(grandchild.gameOver, false);
  return { e, rootIndex, preferred, dangerIndex, dangerHash: hash(serializeEngineState(grandchild)), child };
}
function withoutExtension(result) {
  const copy = structuredClone(result); delete copy.schema; delete copy.opponent_replies;
  delete copy.budget.forceOpponentReplyCoverage; return copy;
}
for (const actor of ['BLACK', 'WHITE']) {
  const { e, rootIndex, preferred, dangerIndex, dangerHash, child } = fixture(actor), before = capture(e);
  const evalFn = evaluatorFor(e, rootIndex, dangerHash);
  const old = searchV1(e, evalFn, config({}));
  const disabled = searchV2(e, evalFn, config({ forceOpponentReplyCoverage: false }));
  const enabled = searchV2(e, evalFn, config({ forceOpponentReplyCoverage: true }));
  assert.deepEqual(withoutExtension(disabled), withoutExtension(old));
  assert.deepEqual(withoutExtension(searchV2(e, evalFn, config({}))), withoutExtension(old));
  for (const overrides of [{ forceRootCoverage: true, maxSimulations: 20 },
    { maxSimulations: 0 }, { maxDepth: 1 }, { maxNodes: 1 }, { timeMs: 0 }]) {
    assert.deepEqual(withoutExtension(searchV2(e, evalFn, config(overrides))),
      withoutExtension(searchV1(e, evalFn, config(overrides))));
  }
  const offReplies = disabled.opponent_replies.find(r => r.root_index === rootIndex);
  const onReplies = enabled.opponent_replies.find(r => r.root_index === rootIndex);
  assert.equal(offReplies.child_actor, child.currentPlayer); assert.equal(onReplies.child_actor, child.currentPlayer);
  assert.equal(offReplies.replies.find(r => r.index === preferred).visits, 2);
  assert.equal(offReplies.replies.find(r => r.index === dangerIndex).visits, 0);
  assert.equal(onReplies.replies.find(r => r.index === preferred).visits, 1);
  const danger = onReplies.replies.find(r => r.index === dangerIndex);
  assert.equal(danger.visits, 1); assert.equal(danger.network_leaves, 1); assert.equal(danger.valueSum, -1);
  assert.equal(onReplies.status, 'PARTIAL'); assert.equal(onReplies.visited_replies, 2);
  assert.equal(onReplies.replies.find(r => r.action.type === 'pass').visits, 0);
  assert.deepEqual(capture(e), before);

  // With neutral values, one root remains selected; enough simulations visit
  // each reply once, explicitly including native PASS.
  const count = child.getLegalMoves().length + 1;
  const full = searchV2(e, evaluatorFor(e, rootIndex), config({ maxSimulations: count + 1,
    forceOpponentReplyCoverage: true }));
  const fullRow = full.opponent_replies.find(r => r.root_index === rootIndex);
  assert.equal(fullRow.status, 'COMPLETE'); assert.equal(fullRow.visited_replies, count);
  assert.equal(fullRow.legal_replies, count);
  assert.equal(fullRow.replies.find(r => r.action.type === 'pass').visits, 1);
  assert.ok(fullRow.replies.every(r => r.visits === 1));
  assert.ok(fullRow.replies.every(r => r.visits === r.network_leaves + r.terminal_leaves + r.proven_leaves));
  assert.deepEqual(capture(e), before);

  // A reply evaluation which crosses the deadline cannot create a visit.
  let calls = 0, expired = false;
  const late = searchV2(e, x => { calls++; const result = evaluatorFor(e, rootIndex)(x);
    if (calls === 3) expired = true; return result; },
  config({ timeMs: 10, clock: () => expired ? 10 : 0, forceOpponentReplyCoverage: true }));
  assert.equal(late.budget.timedOut, true); assert.equal(late.budget.simulations, 1);
  const lateRow = late.opponent_replies.find(r => r.root_index === rootIndex);
  assert.equal(lateRow.status, 'PARTIAL'); assert.equal(lateRow.visited_replies, 0);
  assert.ok(lateRow.replies.every(r => r.visits === 0 && r.valueSum === 0 && r.network_leaves === 0));
  assert.deepEqual(capture(e), before);
  let failures = 0;
  assert.throws(() => searchV2(e, x => { if (++failures === 3) throw Error('reply failure');
    return evaluatorFor(e, rootIndex)(x); }, config({ forceOpponentReplyCoverage: true })), /reply failure/);
  assert.deepEqual(capture(e), before);
  assert.throws(() => searchV2(e, x => { x.historyHashes.add('mutated'); return evaluatorFor(e, rootIndex)(x); },
    config({ forceOpponentReplyCoverage: true })), /mutated/);
  assert.deepEqual(capture(e), before);
}
// Explicit PASS root is handled correctly after one preceding pass; the reply
// that completes the game never appears as an invented child/visit.
const passed = new GameEngine(settings()); assert.equal(passed.skipTurn().success, true);
const passBefore = capture(passed), passIndex = passed.validPositions.length;
const terminal = searchV2(passed, evaluatorFor(passed, passIndex), config({ maxSimulations: 1,
  forceOpponentReplyCoverage: true }));
assert.equal(terminal.roots.find(r => r.index === passIndex).terminal_leaves, 1);
assert.equal(terminal.opponent_replies.find(r => r.root_index === passIndex).status, 'NOT_EXPANDED');
assert.deepEqual(capture(passed), passBefore);

// Existing recorded native auto-skip fixture: the child remains WHITE, so it
// must not be labeled or forced as an opponent reply node.
const same = new GameEngine(settings(11));
for (const [actor, point] of [['BLACK',[1,0]],['WHITE',[9,0]],['BLACK',[0,9]],['WHITE',[2,8]],
  ['BLACK',[3,6]],['WHITE',[2,7]],['BLACK',[1,8]],['WHITE',[2,0]],['BLACK',[0,5]],
  ['WHITE',[1,1]],['BLACK',[2,5]]]) {
  assert.equal(same.currentPlayer, actor); assert.equal(same.playMove(point).success, true);
}
const sameBefore = capture(same), sameIndex = same._keyToIdx.get('0,1');
const sameResult = searchV2(same, evaluatorFor(same, sameIndex), config({ testOnly: false, maxSimulations: 1,
  forceOpponentReplyCoverage: true }));
const sameRow = sameResult.opponent_replies.find(r => r.root_index === sameIndex);
assert.equal(sameRow.status, 'SAME_ACTOR'); assert.equal(sameRow.child_actor, 'WHITE');
assert.equal(sameRow.legal_replies, null); assert.deepEqual(sameRow.replies, []);
assert.deepEqual(capture(same), sameBefore);
const sameOptions = config({ testOnly: false, maxSimulations: 3 });
assert.deepEqual(withoutExtension(searchV2(same, evaluatorFor(same, sameIndex),
  { ...sameOptions, forceOpponentReplyCoverage: true })),
  withoutExtension(searchV1(same, evaluatorFor(same, sameIndex), sameOptions)));
assert.deepEqual(capture(same), sameBefore);
assert.throws(() => searchV2(new GameEngine(settings()), () => {}, config({ forceOpponentReplyCoverage: 'true' })), /Invalid bounded search configuration/);
console.log(JSON.stringify({ status: 'PASS_NATIVE_POLICY_VALUE_SEARCH_V2_FIXTURES',
  scope: 'synthetic evaluator and native engine fixtures, no model, training or strength claim' }));
