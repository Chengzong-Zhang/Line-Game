import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { searchNativePolicyValue } from '../../tools/native-policy-value-search-v1.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const settings = size => ({ gridSize: size, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', rootRulesVersion: 'root-v1', protectionRule: 'duel-first-unprotected-v1',
  startPlayer: 'BLACK', deferTerritoryUpdates: true });
const config = overrides => ({ testOnly: true, maxSimulations: 1, maxNodes: 8, maxDepth: 1,
  timeMs: 60000, proofTimeMs: 0, cPuct: 1, priorMix: 0, clock: () => 0, ...overrides });
const capture = e => ({ state: serializeEngineState(e), replay: e._captureReplayState(), batch: e._isReplayingBatch,
  scratch: ['_bfsQueue','_bfsWall','_bfsWater','_bfsRequired'].map(k => Array.from(e[k])), epoch: e._bfsEpoch,
  cacheOwn: Object.hasOwn(e,'_snapshotLegalCache'), cache: structuredClone(e._snapshotLegalCache),
  undoOwn: Object.hasOwn(e,'_moveProbeUndo'), undo: structuredClone(e._moveProbeUndo) });
function evalPolicy(engine, { value = 0, preferred = null } = {}) {
  const before = serializeEngineState(engine), n = engine.validPositions.length, mask = Array(n + 1).fill(false);
  for (const move of engine.getLegalMoves()) mask[engine._keyToIdx.get(move.point.join(','))] = true;
  mask[n] = true;
  const policy = Array(n + 1).fill(0);
  if (preferred !== null && mask[preferred]) policy[preferred] = 1;
  else for (let i = 0; i <= n; i++) if (mask[i]) policy[i] = 1 / mask.filter(Boolean).length;
  return { actor: engine.currentPlayer, state_sha256: digest(before), source: 'NETWORK_PREDICTION',
    legal_mask: mask, probabilities: policy, value };
}
function play(engine, sequence) {
  for (const [actor, point] of sequence) { assert.equal(engine.currentPlayer, actor); assert.equal(engine.playMove(point).success, true); }
}
const game = new GameEngine(settings(5));
const firstLegal = game._keyToIdx.get(game.getLegalMoves()[0].point.join(',')), before = capture(game);
const zero = searchNativePolicyValue(game, () => { throw Error('must not evaluate'); }, config({ maxSimulations: 0, timeMs: 0 }));
assert.equal(zero.decision_source, 'LEGAL_FALLBACK'); assert.equal(zero.budget.simulations, 0);
assert.ok(zero.roots.every(row => row.visits === 0 && row.prior === null));
assert.equal(zero.policy_mask, false); assert.equal(zero.policy_target, null); assert.equal(zero.runtime_admitted, false);
assert.equal(zero.test_only, true);
assert.equal(zero.legal_mask.at(-1), true); assert.deepEqual(capture(game), before);

// A positive budget and zero simulations is the inherited policy baseline:
// run the network once, choose its prior, and never count a value backup.
let priorCalls = 0;
const priorOnly = searchNativePolicyValue(game, e => {
  priorCalls++; return evalPolicy(e, { preferred: e.validPositions.length, value: .9 });
}, config({ maxSimulations: 0 }));
assert.equal(priorCalls, 1); assert.equal(priorOnly.decision_source, 'PRIORS_FALLBACK');
assert.equal(priorOnly.selected_index, game.validPositions.length);
assert.equal(priorOnly.budget.simulations, 0);
assert.ok(priorOnly.roots.every(row => row.visits === 0 && row.valueSum === 0));
assert.deepEqual(capture(game), before);

// BLACK's first move passes control to WHITE; WHITE's +0.5 prediction backs up
// as -0.5 from the BLACK root, never as a terminal outcome.
const normal = searchNativePolicyValue(game, e => evalPolicy(e, { value: 0.5, preferred: firstLegal }), config());
const edge = normal.roots.find(row => row.index === firstLegal);
assert.equal(normal.decision_source, 'PUCT_APPROX_VISITS'); assert.equal(edge.visits, 1);
assert.equal(edge.valueSum, -0.5); assert.equal(edge.network_leaves, 1); assert.equal(edge.terminal_leaves, 0);
assert.equal(normal.budget.simulations, 1); assert.deepEqual(capture(game), before);

// Coverage is independent of prior mass: even a one-hot PASS prior cannot
// prevent a committed visit to each legal native root.
const legalRootCount = game.getLegalMoves().length + 1;
const covered = searchNativePolicyValue(game, e => evalPolicy(e, { preferred: e.validPositions.length }),
  config({ maxSimulations: legalRootCount, forceRootCoverage: true }));
assert.equal(covered.budget.rootLegalActions, legalRootCount);
assert.equal(covered.budget.rootVisitedActions, legalRootCount);
assert.equal(covered.budget.rootCoverageComplete, true);
assert.ok(covered.roots.every(row => row.visits === 1));
assert.ok(covered.roots.every(row => row.network_leaves + row.terminal_leaves + row.proven_leaves === row.visits));
const partialCoverage = searchNativePolicyValue(game, e => evalPolicy(e, { preferred: e.validPositions.length }),
  config({ maxSimulations: 1, forceRootCoverage: true }));
assert.equal(partialCoverage.budget.rootVisitedActions, 1);
assert.equal(partialCoverage.budget.rootCoverageComplete, legalRootCount === 1);
assert.equal(partialCoverage.roots.find(row => row.index === game.validPositions.length).visits, 1);
assert.deepEqual(capture(game), before);

// Second PASS is genuine draw; count a terminal backup, not a prediction.
const passed = new GameEngine(settings(5)); assert.equal(passed.skipTurn().success, true);
const passBefore = capture(passed), passIndex = passed.validPositions.length; let callbacks = 0;
const terminal = searchNativePolicyValue(passed, e => { callbacks++; return evalPolicy(e, { preferred: passIndex }); }, config());
const terminalPass = terminal.roots.find(row => row.index === passIndex);
assert.equal(callbacks, 1); assert.equal(terminalPass.visits, 1); assert.equal(terminalPass.terminal_leaves, 1);
assert.equal(terminalPass.network_leaves, 0); assert.equal(terminalPass.valueSum, 0);
assert.deepEqual(capture(passed), passBefore);

// Recorded native auto-skip: after WHITE [0,1], WHITE acts again, so its
// leaf +0.75 remains +0.75 in WHITE root perspective.
const sequence = [['BLACK',[1,0]],['WHITE',[9,0]],['BLACK',[0,9]],['WHITE',[2,8]],
  ['BLACK',[3,6]],['WHITE',[2,7]],['BLACK',[1,8]],['WHITE',[2,0]],['BLACK',[0,5]],
  ['WHITE',[1,1]],['BLACK',[2,5]]];
const sameActor = new GameEngine(settings(11)); play(sameActor, sequence);
const sameBefore = capture(sameActor), targetIndex = sameActor._keyToIdx.get('0,1'), actors = [];
const sameResult = searchNativePolicyValue(sameActor, e => { actors.push(e.currentPlayer);
  return evalPolicy(e, { value: 0.75, preferred: targetIndex }); }, config({ testOnly: false }));
assert.deepEqual(actors, ['WHITE','WHITE']);
assert.equal(sameResult.roots.find(row => row.index === targetIndex).valueSum, 0.75);
assert.deepEqual(capture(sameActor), sameBefore);

// The proof probe must keep the actual post-auto-skip actor, even when that
// actor is also the root actor. Compute the expected native PASS result on a clone.
const manual = new GameEngine(settings(11)); manual._restoreReplayState(sameActor._captureReplayState());
manual._isReplayingBatch = true;
assert.equal(manual.playMove([0,1]).success, true); assert.equal(manual.currentPlayer, 'WHITE');
assert.equal(manual.skipTurn().success, true);
const autoPassWin = manual.gameOver && manual.getWinner() === 'WHITE';
const sameProbed = searchNativePolicyValue(sameActor, e => evalPolicy(e, { value: 0.75, preferred: targetIndex }),
  config({ testOnly: false, proveLeafPassWins: true }));
const sameEdge = sameProbed.roots.find(row => row.index === targetIndex);
assert.equal(sameEdge.proven_leaves, autoPassWin ? 1 : 0);
assert.equal(sameEdge.valueSum, autoPassWin ? 1 : 0.75);
assert.deepEqual(capture(sameActor), sameBefore);

// Recorded pilot state: WHITE's PASS allows BLACK to win by PASS. This is a
// proven opponent leaf, not a simulated terminal transition or network leaf.
const danger = new GameEngine(settings(11));
play(danger, [['BLACK',[4,0]],['WHITE',[5,0]],['BLACK',[0,2]],['WHITE',[4,1]],
  ['BLACK',[2,2]],['WHITE',[3,1]],['BLACK',[2,0]],['WHITE',[3,0]],['BLACK',[0,3]],
  ['WHITE',[2,1]],['BLACK',[5,2]],['WHITE',[1,1]],['BLACK',[7,0]],['WHITE',[2,8]],['BLACK',[8,2]]]);
const dangerBefore = capture(danger), dangerPass = danger.validPositions.length; let dangerCalls = 0;
const defended = searchNativePolicyValue(danger, e => { dangerCalls++; return evalPolicy(e, { preferred: dangerPass }); },
  config({ testOnly: false, proveLeafPassWins: true }));
const dangerEdge = defended.roots.find(row => row.index === dangerPass);
assert.equal(dangerCalls, 1); assert.equal(dangerEdge.visits, 1);
assert.equal(dangerEdge.valueSum, -1); assert.equal(dangerEdge.proven_leaves, 1);
assert.equal(dangerEdge.network_leaves, 0); assert.equal(dangerEdge.terminal_leaves, 0);
assert.deepEqual(capture(danger), dangerBefore);

// A proof completing after the cooperative deadline cannot commit a backup.
const originalSkip = GameEngine.prototype.skipTurn; let proofLate = false;
try {
  GameEngine.prototype.skipTurn = function (...args) {
    const secondPass = this.consecutiveSkips === 1, result = originalSkip.apply(this, args);
    if (secondPass) proofLate = true;
    return result;
  };
  const expiredProof = searchNativePolicyValue(danger, e => evalPolicy(e, { preferred: dangerPass }),
    config({ testOnly: false, proveLeafPassWins: true, timeMs: 10, clock: () => proofLate ? 10 : 0 }));
  assert.equal(expiredProof.budget.timedOut, true); assert.equal(expiredProof.budget.simulations, 0);
  assert.ok(expiredProof.roots.every(row => row.visits === 0 && row.proven_leaves === 0));
} finally { GameEngine.prototype.skipTurn = originalSkip; }
assert.deepEqual(capture(danger), dangerBefore);

// Real 7-step source-derived fixture has immediate PASS win; no evaluator
// invocation or synthetic visit is required.
const proofGame = new GameEngine(settings(11));
play(proofGame, [['BLACK',[0,1]],['WHITE',[9,1]],['BLACK',[8,0]],['WHITE',[2,8]],
  ['BLACK',[8,1]],['WHITE',[7,3]],['BLACK',[8,2]]]);
assert.equal(digest(serializeEngineState(proofGame)), 'db979df25a05bd3fd343fcbebf1af84542fc562b111fae7bd2aa8b7076b71821');
const proofBefore = capture(proofGame);
const proved = searchNativePolicyValue(proofGame, () => { throw Error('proof must preempt evaluation'); },
  config({ testOnly: false, proofTimeMs: 100 }));
assert.equal(proved.decision_source, 'IMMEDIATE_NATURAL_WIN'); assert.equal(proved.selected_index, 66);
assert.equal(proved.budget.simulations, 0); assert.ok(proved.roots.every(row => row.visits === 0));
assert.deepEqual(capture(proofGame), proofBefore);

// A leaf returned after the deadline is discarded; initialized priors may
// provide fallback, but no visit/value is fabricated.
let calls = 0, late = false;
const lateResult = searchNativePolicyValue(game, e => { calls++; const r = evalPolicy(e);
  if (calls === 2) late = true; return r; },
config({ timeMs: 10, proofTimeMs: 0, clock: () => late ? 10 : 0 }));
assert.equal(lateResult.decision_source, 'PRIORS_FALLBACK');
assert.equal(lateResult.budget.timedOut, true); assert.equal(lateResult.budget.simulations, 0);
assert.ok(lateResult.roots.every(row => row.visits === 0 && row.valueSum === 0));
assert.deepEqual(capture(game), before);

for (const bad of [
  e => ({ ...evalPolicy(e), actor: 'not-the-actor' }),
  e => ({ ...evalPolicy(e), state_sha256: 'f'.repeat(64) }),
  e => ({ ...evalPolicy(e), source: 'TERMINAL' }),
  e => ({ ...evalPolicy(e), value: 2 }),
  e => ({ ...evalPolicy(e), probabilities: Array(e.validPositions.length + 1).fill(0) }),
  e => ({ ...evalPolicy(e), legal_mask: Array(e.validPositions.length + 1).fill(true) }),
  e => { e.historyHashes.add('mutated'); return evalPolicy(e); },
  e => { e._territoryCacheRevision++; return evalPolicy(e); },
  e => { e._snapshotLegalCache = { key: 'mutated', moves: [] }; return evalPolicy(e); },
  e => { e._territoryCacheRevision = -1; throw new Error('fixture evaluator failure'); },
  async e => evalPolicy(e),
]) {
  assert.throws(() => searchNativePolicyValue(game, bad, config()));
  assert.deepEqual(capture(game), before);
}
const probing = new GameEngine(settings(5)); probing._moveProbeUndo = new Map();
const probingBefore = capture(probing);
assert.throws(() => searchNativePolicyValue(probing, e => evalPolicy(e), config()), /active move probe/);
assert.deepEqual(capture(probing), probingBefore);
console.log(JSON.stringify({ status: 'PASS_NATIVE_POLICY_VALUE_SEARCH_FIXTURES',
  scope: 'bounded pure mock evaluator; same-native-engine rules; not model strength or product admission' }));
