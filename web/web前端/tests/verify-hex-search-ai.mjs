import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { GameEngine } from "../GameEngine.js";
import { saveState, restoreState } from "../AIEngine.js";
import { HexPlayerAI, createHexPlayerModel } from "../HexPlayerAI.js";
import { HexSearchAI, chooseHexSearchLeafV4 } from "../HexSearchAI.js";

const payload=JSON.parse(await readFile(new URL("../../tools/configs/hex-search-v4-candidate.json",import.meta.url),"utf8"));
const parent=JSON.parse(await readFile(new URL("../assets/research-ai/hex-player-policy-v1.json",import.meta.url),"utf8"));
const base=new HexPlayerAI(await createHexPlayerModel(parent));
assert.deepEqual(payload.weights,parent.weights); assert.deepEqual(payload.features,parent.features); assert.equal(payload.temperature,parent.temperature);
const ai=new HexSearchAI(payload), records=[], started=performance.now(), deadline=started+28000;
function position(size,count,plies=24){
  const e=new GameEngine({gridSize:size,playerCount:count,rulesVersion:"territory-v2"}); e._isReplayingBatch=true;
  let seed=20261021+size*100+count;
  for(let p=0;p<plies&&!e.gameOver;p++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const legal=e.getLegalMoves();
    assert.ok((legal.length?e.playMove(legal[seed%legal.length].point):e.skipTurn()).success);
  }
  e._isReplayingBatch=false; return e;
}
function probe(e,candidate,label){
  assert.ok(performance.now()<deadline,"30 second short-check budget reached");
  const before=structuredClone(saveState(e)), originalCache=e.cachedTerritories, oldCache=structuredClone(originalCache), keys=Object.keys(e), flag=e._isReplayingBatch;
  const t=performance.now(), moves=candidate.getTopMoves(e,e.currentPlayer,Infinity), ms=performance.now()-t;
  assert.deepEqual(saveState(e),before,"Search altered source state"); assert.deepEqual(originalCache,oldCache,"Search mutated original cache object");
  assert.deepEqual(Object.keys(e),keys); assert.equal(e._isReplayingBatch,flag);
  const legal=new Set(e.getLegalMoves().map(m=>m.point.toString()));
  assert.ok(moves.every(m=>legal.has(m.point.toString()))); assert.ok(moves.every(m=>Number.isFinite(m.score)&&Number.isFinite(m.prior)));
  assert.ok(!moves.length||Math.abs(moves.reduce((s,m)=>s+m.prior,0)-1)<1e-12);
  assert.ok(candidate.lastSearch.simulatedActions<=payload.search.rootWidth*(1+payload.search.maxResponsePlies));
  records.push({label,size:e.gridSize,count:e.playerCount,turns:e.turnCount,legal:moves.length,ms:Number(ms.toFixed(3)),...candidate.lastSearch,evaluated:undefined});
  return moves;
}
for(const size of [5,7])for(const count of [4,5,6]){
  const e=position(size,count), before=saveState(e), t=performance.now(), expected=base.getTopMoves(e,e.currentPlayer,1), baseMs=performance.now()-t;
  assert.deepEqual(saveState(e),before);
  const moves=probe(e,ai,"calibration"); records.at(-1).baseMs=Number(baseMs.toFixed(3));
  if(ai.lastSearch.simulations===0) assert.deepEqual(moves[0]?.point,expected[0]?.point);
}

// Force a small real search for cache/exception and deterministic action checks.
const forced=structuredClone(payload); forced.search.priorWindow=100; forced.search.lowLegalThreshold=631;
const forcedAI=new HexSearchAI(forced), e=position(5,4,16);
e._updateTerritories=()=>{}; // Match the worker's suppressed display update.
const first=probe(e,forcedAI,"forced-search-worker-cache"), firstStats=structuredClone(forcedAI.lastSearch);
const second=probe(e,forcedAI,"deterministic-repeat"); assert.deepEqual(first,second);
assert.ok(firstStats.simulations===2&&firstStats.simulatedActions>2);
const before=structuredClone(saveState(e)), cache=e.cachedTerritories, cacheBefore=structuredClone(cache), rank=forcedAI.rank;
let calls=0; forcedAI.rank=function(...args){if(++calls===5)throw new Error("injected after first leaf");return rank.apply(this,args);};
assert.throws(()=>forcedAI.getTopMoves(e,e.currentPlayer,1),/injected/); forcedAI.rank=rank;
assert.deepEqual(saveState(e),before); assert.deepEqual(cache,cacheBefore);

// Resigned seats and actual auto-skip ordering must remain legal and unmodified.
const resigned=position(5,6,12); assert.ok(resigned.resignPlayer(resigned.activePlayers[2]).success);
probe(resigned,forcedAI,"resigned-seat");
const terminal=position(5,4,0);
for(const player of terminal.activePlayers.slice(0,-1)) assert.ok(terminal.resignPlayer(player).success);
assert.equal(terminal.gameOver,true); assert.deepEqual(forcedAI.getTopMoves(terminal,terminal.currentPlayer,5),[]);
assert.equal(forcedAI.lastSearch.simulatedActions,0);
for(const size of [6,9]){
  const larger=position(size,4,4), expected=base.getTopMoves(larger,larger.currentPlayer,1);
  assert.deepEqual(probe(larger,ai,"explicit-unlisted-size-v1")[0].point,expected[0].point);
  assert.equal(ai.lastSearch.reason,"unsupported-search-size-v1"); assert.equal(ai.lastSearch.simulatedActions,0);
}
const optimistic={point:[0,0],baseScore:2,value:0.99,terminal:false};
const sharedWin={point:[1,0],baseScore:1,value:0.25,terminal:true};
assert.equal(chooseHexSearchLeafV4([optimistic,sharedWin],0.03),sharedWin,"A positional preference must not overrule a real shared win");
assert.equal(chooseHexSearchLeafV4([sharedWin,optimistic],0.03),sharedWin);
const loss={...sharedWin,value:0}; assert.equal(chooseHexSearchLeafV4([loss,optimistic],0.03),optimistic);
const tiny={...optimistic,point:[2,0],value:0.999}; assert.equal(chooseHexSearchLeafV4([optimistic,tiny],0.03),optimistic,"Small heuristic differences keep v1");

// Synthetic history fixture: identical board, different Superko legal mask.
// This is a rule-state contract test, not a naturally sampled game.
const blocked=position(5,4,0), blockedSnapshot=saveState(blocked), prohibited=[];
blocked._isReplayingBatch=true;
for(const move of blocked.getLegalMoves()){
  restoreState(blocked,blockedSnapshot); blocked.cachedTerritories=structuredClone(blockedSnapshot.cachedTerritories);
  assert.ok(blocked.playMove(move.point).success);
  prohibited.push(...[...blocked.historyHashes].filter(h=>!blockedSnapshot.historyHashes.has(h)));
}
restoreState(blocked,blockedSnapshot); blocked.cachedTerritories=structuredClone(blockedSnapshot.cachedTerritories); blocked._isReplayingBatch=false;
for(const hash of prohibited) blocked.historyHashes.add(hash);
assert.equal(blocked.gameOver,false); assert.equal(blocked.getLegalMoves().length,0);
const blockedBefore=structuredClone(saveState(blocked));
assert.deepEqual(ai.getTopMoves(blocked,blocked.currentPlayer,5),[]); assert.equal(ai.lastSearch.simulatedActions,0);
assert.deepEqual(saveState(blocked),blockedBefore);
assert.throws(()=>new HexSearchAI({...payload,weights:[NaN]}),/Invalid/);
assert.throws(()=>ai.getTopMoves(new GameEngine({playerCount:3,rulesVersion:"territory-v2"}),"BLACK",1),/4–6/);
assert.throws(()=>ai.getTopMoves(e,e.activePlayers.find(p=>p!==e.currentPlayer),1),/current actor/);
assert.ok(performance.now()<deadline,"Short check exceeded 28 second budget");
console.log(JSON.stringify({status:"PASS_SHORT_CHECK_ONLY",elapsedMs:Math.round(performance.now()-started),records,
  scope:"Actual 5/7 x 4/5/6 positions, legal moves, full state/cache preservation, exception recovery, resigned seats, terminal reset, deterministic repeat, unlisted sizes6/9 explicit v1, synthetic Superko no-move contract; no strength evaluation"},null,2));
