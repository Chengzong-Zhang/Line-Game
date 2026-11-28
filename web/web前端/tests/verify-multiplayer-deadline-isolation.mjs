import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import GameEngine from "../GameEngine.js";
import { GameEngine as SearchGameEngine } from "../GameEngine.js?v=20261029-topology-round5";
import { saveState } from "../AIEngine.js";
import { MultiplayerMinimaxAI } from "../MultiplayerSearch.js";

const hash=b=>createHash("sha256").update(b).digest("hex"), files=["../GameEngine.js","../MultiplayerSearch.js","./verify-multiplayer-deadline-isolation.mjs"];
const sourceHashes=Object.fromEntries(await Promise.all(files.map(async f=>[f,hash(await readFile(new URL(f,import.meta.url)))])));
const methods=["_bfsFromSource","_reconstructPaths","_iterateReconstructedPaths","_iterateTerritoryPaths","_iterateCoveredTerritoryPaths","_getCoveredPoints"];
const native=Object.fromEntries(methods.map(name=>[name,SearchGameEngine.prototype[name]]));
const fixture=skips=>{
  const engine=new GameEngine({gridSize:9,playerCount:3,rulesVersion:"territory-v2",deferTerritoryUpdates:true});engine._isReplayingBatch=true;
  for(let i=0;i<skips;i++)assert.equal(engine.skipTurn().success,true);
  assert.equal(engine.gameOver,false);return engine;
};
const rows=[];
for(const skips of [2,1]){
  const engine=fixture(skips),before=saveState(engine);
  const depthOne=new MultiplayerMinimaxAI({depth:1,timeMs:Infinity}).getTopMoves(engine,engine.currentPlayer,1000);
  const descriptor=Object.getOwnPropertyDescriptor(performance,"now"),originalUpdate=SearchGameEngine.prototype._updateTerritories;
  let expired=false,terminalChecks=0,isolatedIndex=null,nativeMethodsPreserved=true;
  Object.defineProperty(performance,"now",{configurable:true,value:()=>expired?10000:0});
  SearchGameEngine.prototype._updateTerritories=function(){
    if(this.gameOver&&Object.hasOwn(this._keyToIdx,"get")){
      terminalChecks++;assert.notEqual(this,engine);assert.notEqual(this._keyToIdx,engine._keyToIdx);isolatedIndex=this._keyToIdx;
      nativeMethodsPreserved&&=methods.every(name=>this[name]===native[name]);expired=true;
      // Deterministic interruption inside the installed coordinate-index poll.
      for(let probe=0;probe<64;probe++)this._keyToIdx.get("0,0");
      assert.fail("deadline checkpoint did not interrupt within 64 lookups");
    }
    return originalUpdate.call(this);
  };
  let ai,moves;
  try{ai=new MultiplayerMinimaxAI({depth:3,timeMs:1000,pruning:false});moves=ai.getTopMoves(engine,engine.currentPlayer,1000);}
  finally{SearchGameEngine.prototype._updateTerritories=originalUpdate;if(descriptor)Object.defineProperty(performance,"now",descriptor);else delete performance.now;}
  assert.ok(terminalChecks>0,`terminal scorer not reached after ${skips} skips: ${JSON.stringify(ai.lastSearch)}`);assert.ok(nativeMethodsPreserved);assert.equal(ai.lastSearch.timedOut,true);assert.equal(ai.lastSearch.terminalScoringInterrupted,true);
  assert.equal(Object.hasOwn(isolatedIndex,"get"),false);assert.equal(isolatedIndex.get,Map.prototype.get);
  assert.equal(Object.hasOwn(engine._keyToIdx,"get"),false);assert.deepEqual(saveState(engine),before);
  if(skips===2){assert.equal(ai.lastSearch.completedDepth,0);assert.ok(moves.length>0);assert.ok(moves.every(m=>m.scoreBound==="heuristic"));}
  else{assert.equal(ai.lastSearch.completedDepth,1);assert.equal(ai.lastSearch.partialIterationDiscarded,true);assert.deepEqual(moves,depthOne);}
  for(const move of moves)assert.ok(move.point===null||engine._evaluateMove(move.point).legal);
  assert.deepEqual(new MultiplayerMinimaxAI({depth:1,timeMs:Infinity}).getTopMoves(engine,engine.currentPlayer,1000),depthOne);
  rows.push({initialSkips:skips,terminalChecks,completedDepth:ai.lastSearch.completedDepth,bounds:[...new Set(moves.map(m=>m.scoreBound))],callerUnchanged:true,indexGetRestored:true,nativeMethodsPreserved});
}
const engine=fixture(2),before=saveState(engine),originalUpdate=SearchGameEngine.prototype._updateTerritories,marker=new Error("injected non-timeout scorer failure");let failedIndex;
SearchGameEngine.prototype._updateTerritories=function(){if(this.gameOver&&Object.hasOwn(this._keyToIdx,"get")){failedIndex=this._keyToIdx;throw marker;}return originalUpdate.call(this);};
try{assert.throws(()=>new MultiplayerMinimaxAI({depth:2,timeMs:Infinity}).getTopMoves(engine),error=>error===marker);}
finally{SearchGameEngine.prototype._updateTerritories=originalUpdate;}
assert.ok(failedIndex);assert.equal(Object.hasOwn(failedIndex,"get"),false);assert.equal(failedIndex.get,Map.prototype.get);assert.deepEqual(saveState(engine),before);
for(const [f,h]of Object.entries(sourceHashes))assert.equal(hash(await readFile(new URL(f,import.meta.url))),h,"source changed during audit");
const report={status:"PASS_MULTIPLAYER_DEADLINE_INDEX_ISOLATION",sourceHashes,rows,nonTimeoutExceptionRestoresIndexAndCaller:true,
  command:"node web/web前端/tests/verify-multiplayer-deadline-isolation.mjs <new-report-path>",
  boundaries:"Deterministic injected expiry checks the real per-64-lookup poll, private index cleanup, preserved native method identities, heuristic root fallback, completed-depth rollback, clean later evaluation and arbitrary exception cleanup. Real scorer coverage and wall-clock latency are separate regression evidence."};
if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2)+"\n",{flag:"wx"});console.log(JSON.stringify(report,null,2));
