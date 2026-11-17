import assert from 'node:assert/strict';
import { GameEngine } from '../GameEngine.js';
import { GreedyAI, evaluate, saveState, restoreState } from '../AIEngine.js?v=20261029-unified-r1';

const prefix = [['BLACK',[1,0]],['WHITE',[0,4]],['BLACK',[1,2]],['WHITE',[3,0]],['BLACK',[2,2]]];
function make(count, rulesVersion = 'territory-v3') {
  const e = new GameEngine({gridSize:5, playerCount:2, boardShape:'triangle', rulesVersion, deferTerritoryUpdates:true});
  e._isReplayingBatch = true;
  for (const [actor, point] of prefix.slice(0,count)) { assert.equal(e.currentPlayer,actor); assert.equal(e.playMove(point).success,true); }
  e._isReplayingBatch = false;
  return e;
}
function snapshot(e) { return e._captureReplayState(); }
function check(e, label) {
  const ai = new GreedyAI(), actor = e.currentPlayer, prior = snapshot(e), flag = e._isReplayingBatch, original = e._checkAndAutoSkip;
  const moves = ai.orderMoves(e, ai.getLegalMoves(e,actor),actor), expected = [], differences = [];
  e._isReplayingBatch = true;
  for (const point of moves) {
    const saved = saveState(e);
    assert.equal(e.playMove(point).success,true);
    const native = {score:evaluate(e,actor), actor:e.currentPlayer, skips:e.consecutiveSkips, over:e.gameOver};
    restoreState(e,saved);
    e._checkAndAutoSkip = () => {};
    try { assert.equal(e.playMove(point).success,true); } finally { e._checkAndAutoSkip = original; }
    const shortcut = {score:evaluate(e,actor), actor:e.currentPlayer, skips:e.consecutiveSkips, over:e.gameOver};
    assert.equal(shortcut.score,native.score, `${label} ${point}: evaluator`);
    if (JSON.stringify(native)!==JSON.stringify(shortcut)) differences.push({point,native,shortcut});
    expected.push({point,score:native.score});
    restoreState(e,saved);
  }
  e._isReplayingBatch = flag;
  expected.sort((a,b)=>b.score-a.score);
  assert.deepEqual(ai.getTopMoves(e,actor,50),expected,`${label}: complete ordered scores`);
  assert.deepEqual(snapshot(e),prior,`${label}: full state and cache restored`);
  assert.equal(e._isReplayingBatch,flag); assert.equal(e._checkAndAutoSkip,original);
  return {label, count:moves.length, differences};
}
const output = [check(make(0),'opening'),check(make(4),'forced skip'),check(make(5),'terminal'),check(make(0,'territory-v1'),'v1 opening'),check(make(0,'territory-v2'),'v2 opening')];
const pass=make(0); assert.equal(pass.skipTurn().success,true); output.push(check(pass,'after voluntary PASS'));
assert.ok(output.find(x=>x.label==='forced skip').differences.some(x=>x.native.actor=== 'BLACK' && x.native.skips===1));
assert.ok(output.find(x=>x.label==='terminal').differences.some(x=>x.native.over));
for (const fail of ['evaluation','progress']) {
  const e=make(5), before=snapshot(e), flag=e._isReplayingBatch, original=e._checkAndAutoSkip, ai=new GreedyAI();
  if (fail==='evaluation') { const orig=e._getPlayerNodes; const turn=e.turnCount; e._getPlayerNodes=function(...args) { if (this.turnCount>turn) throw new Error('injected evaluation'); return orig.apply(this,args); }; }
  assert.throws(()=>ai.getTopMoves(e,e.currentPlayer,5,fail==='progress'?{onProgress(){throw new Error('injected progress');}}:{}),/injected/);
  assert.deepEqual(snapshot(e),before,`${fail}: state restored`); assert.equal(e._isReplayingBatch,flag); assert.equal(e._checkAndAutoSkip,original);
}
console.log(JSON.stringify({cases:output, exceptions:['evaluation','progress']},null,2));
