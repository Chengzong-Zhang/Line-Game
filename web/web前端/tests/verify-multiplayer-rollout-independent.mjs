import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { GameEngine } from '../GameEngine.js';
import { saveState, restoreState } from '../AIEngine.js';
import { MultiplayerRolloutAI } from '../MultiplayerRollout.js';
import { multiplayerMetrics, multiplayerMoveFeatures } from '../MultiplayerSearch.js';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const sourceNames=['../GameEngine.js','../AIEngine.js','../MultiplayerSearch.js','../MultiplayerRollout.js','./verify-multiplayer-rollout-independent.mjs'];
const sourceHashes=Object.fromEntries(await Promise.all(sourceNames.map(async name=>[name,hash(await readFile(new URL(name,import.meta.url)))])));
const zero={weights:Array(16).fill(0),temperature:1};
const base={weights:[1,4,.1,0,1,0,3,2,1,3,5,-1,1,.3,.2,0],temperature:1};
const responses=[{weights:[3,1,.2,1,0,0,8,4,1,1,2,0,.4,1,0,0],temperature:1},
  {weights:[1,2,.3,0,2,0,1,1,2,1,4,-1,3,.1,.5,0],temperature:1}];
const pointKey=point=>point===null?'PASS':point.join(',');
const order=(a,b)=>a.point===null?(b.point===null?0:1):b.point===null?-1:a.point[1]-b.point[1]||a.point[0]-b.point[0];
function fresh(size,players,plies=0){
  const engine=new GameEngine({gridSize:size,playerCount:players,rulesVersion:'territory-v2',deferTerritoryUpdates:true});
  engine._isReplayingBatch=true;
  for(let ply=0;ply<plies&&!engine.gameOver;ply++){
    const moves=engine.getLegalMoves();
    const point=moves[(ply*7+players)%Math.max(1,moves.length)]?.point??null;
    assert.equal((point===null?engine.skipTurn():engine.playMove(point)).success,true);
  }
  return engine;
}
function clone(source){
  const engine=new GameEngine({gridSize:source.gridSize,playerCount:source.playerCount,boardShape:source.boardShape,
    initialPositions:source.initialPositions,startPlayer:source.startPlayer,rulesVersion:source.rulesVersion,deferTerritoryUpdates:true});
  restoreState(engine,saveState(source));engine._isReplayingBatch=true;return engine;
}
function apply(engine,point){assert.equal((point===null?engine.skipTurn():engine.playMove(point)).success,true);}
function canonicalValue(engine,player,{coverageWeight=0,reachWeight=0,valueTemperature=.12}={}){
  // The independent reference uses the untouched canonical scorer on a fresh
  // engine, with no coordinate-index polling wrapper or search cache.
  GameEngine.prototype._updateTerritories.call(engine);
  const alive=engine.activePlayers.filter(p=>!engine.resignedPlayers.has(p));
  const areas=Object.fromEntries(alive.map(p=>[p,engine.cachedTerritories[p].area]));
  const best=Math.max(...Object.values(areas)),winners=alive.filter(p=>areas[p]===best);
  const margin=(areas[player]-Math.max(0,...alive.filter(p=>p!==player).map(p=>areas[p])))/engine.validPositions.length;
  if(engine.gameOver)return {score:winners.includes(player)?1/winners.length:0,margin,terminal:true,areas};
  const metrics=multiplayerMetrics(engine),strength=alive.map(p=>areas[p]+coverageWeight*metrics[p].coverage+reachWeight*metrics[p].reach);
  const max=Math.max(...strength),exps=strength.map(x=>Math.exp((x-max)/(engine.validPositions.length*valueTemperature)));
  return {score:exps[alive.indexOf(player)]/exps.reduce((a,b)=>a+b,0),margin,terminal:false,areas};
}
function policyActions(source,policy){
  const player=source.currentPlayer,before=multiplayerMetrics(source),moves=[];
  for(const move of source.getLegalMoves()){
    const engine=clone(source),previous=engine._getState(move.point);
    apply(engine,move.point);
    const features=multiplayerMoveFeatures(engine,player,move.point,before,multiplayerMetrics(engine),previous);
    moves.push({point:move.point,baseScore:features.reduce((sum,v,i)=>sum+v*policy.weights[i],0)/(policy.temperature??1)});
  }
  return moves.sort((a,b)=>b.baseScore-a.baseScore||order(a,b));
}
function compareRows(actual,expected){
  assert.deepEqual(actual.map(x=>pointKey(x.point)).sort(),expected.map(x=>pointKey(x.point)).sort());
  const byKey=new Map(expected.map(x=>[pointKey(x.point),x]));
  for(const row of actual){const ref=byKey.get(pointKey(row.point));assert.ok(Math.abs(row.score-ref.score)<1e-12,`${pointKey(row.point)} value ${row.score} != ${ref.score}`);assert.ok(Math.abs(row.margin-ref.margin)<1e-12);}
}
const exhaustive=[];
for(const players of [3,4,5,6])for(const size of [5,7])for(const plies of [0,5,10]){
  const source=fresh(size,players,plies);if(source.gameOver)continue;
  const before=saveState(source),player=source.currentPlayer;
  const expected=[...source.getLegalMoves().map(x=>x.point),null].map(point=>{const engine=clone(source);apply(engine,point);return {point,...canonicalValue(engine,player)};});
  const ai=new MultiplayerRolloutAI({basePolicy:zero,rolloutPlies:0,timeMs:Infinity,minimumImprovement:0,coverageWeight:0,reachWeight:0});
  const actual=ai.getTopMoves(source,player,10000);
  compareRows(actual,expected);assert.deepEqual(saveState(source),before);assert.equal(ai.lastSearch.completedPhases.length,1);assert.equal(ai.lastSearch.legalRoots,expected.length);
  const ranked=[...expected].sort((a,b)=>b.score-a.score||b.margin-a.margin||order(a,b));
  assert.equal(pointKey(actual[0].point),pointKey(ranked[0].point));
  exhaustive.push({players,size,prefixPlies:plies,legalRoots:expected.length,terminalLeaves:expected.filter(x=>x.terminal).length,callerUnchanged:true});
}

const selfish=[];
for(const players of [3,4,5,6]){
  const source=fresh(5,players,4),before=saveState(source),player=source.currentPlayer,rootActions=[...policyActions(source,base),{point:null,baseScore:-Infinity}];
  const expected=[],traces=[];
  for(const move of rootActions){
    const results=[];
    for(const response of responses){
      const engine=clone(source);apply(engine,move.point);const trace=[];
      for(let ply=0;ply<3&&!engine.gameOver;ply++){
        const actor=engine.currentPlayer,policy=actor===player?base:response;
        const ranked=policyActions(engine,policy),point=ranked[0]?.point??null;
        trace.push({actor,point,actorScore:ranked[0]?.baseScore??null});apply(engine,point);
      }
      results.push(canonicalValue(engine,player,{coverageWeight:.3,reachWeight:.05}));traces.push({rootPoint:move.point,response:responses.indexOf(response),trace});
    }
    expected.push({point:move.point,score:results.reduce((sum,x)=>sum+x.score,0)/responses.length,margin:results.reduce((sum,x)=>sum+x.margin,0)/responses.length});
  }
  const ai=new MultiplayerRolloutAI({basePolicy:base,responsePolicies:responses,rolloutPlies:3,timeMs:Infinity,minimumImprovement:0});
  const actual=ai.getTopMoves(source,player,10000);compareRows(actual,expected);assert.deepEqual(saveState(source),before);
  assert.equal(ai.lastSearch.completedPhases.length,responses.length);
  selfish.push({players,legalRoots:expected.length,continuationActions:traces.reduce((n,row)=>n+row.trace.length,0),actorRelativeReferenceMatched:true});
}

const source=fresh(5,3),player=source.currentPlayer,before=saveState(source),legal=source.getLegalMoves();
const fallbackMove={type:'move',point:[...legal.at(-1).point],score:123,visits:7};
const budget=new MultiplayerRolloutAI({basePolicy:zero,rolloutPlies:0,timeMs:Infinity,nodeBudget:1,fallbackMove});
assert.deepEqual(budget.getTopMoves(source,player,100),[fallbackMove]);assert.equal(budget.lastSearch.timedOut,true);assert.equal(budget.lastSearch.completedPhases.length,0);
const noSuppliedFallback=new MultiplayerRolloutAI({basePolicy:zero,rolloutPlies:0,timeMs:Infinity,nodeBudget:1});
const legalFallback=noSuppliedFallback.getTopMoves(source,player,100);assert.ok(legalFallback.length>0);assert.ok(legalFallback.every(m=>m.point===null||source._evaluateMove(m.point).legal));
assert.deepEqual(saveState(source),before);

const full=new MultiplayerRolloutAI({basePolicy:base,rolloutPlies:0,timeMs:Infinity,minimumImprovement:0,fallbackMove});
const completed=full.getTopMoves(source,player,100),rootCount=full.lastSearch.legalRoots;
const descriptor=Object.getOwnPropertyDescriptor(performance,'now'),nativeUpdate=GameEngine.prototype._updateTerritories;
const methods=['_bfsFromSource','_reconstructPaths','_iterateReconstructedPaths','_iterateTerritoryPaths','_iterateCoveredTerritoryPaths','_getCoveredPoints'];
const nativeMethods=Object.fromEntries(methods.map(name=>[name,GameEngine.prototype[name]]));
let expired=false,scored=0,interruptedIndex;
Object.defineProperty(performance,'now',{configurable:true,value:()=>expired?10000:0});
GameEngine.prototype._updateTerritories=function(){
  if(Object.hasOwn(this._keyToIdx,'get')){
    scored++;assert.notEqual(this,source);assert.notEqual(this._keyToIdx,source._keyToIdx);
    assert.ok(methods.every(name=>this[name]===nativeMethods[name]));
    if(scored>rootCount){interruptedIndex=this._keyToIdx;expired=true;for(let i=0;i<64;i++)this._keyToIdx.get('0,0');assert.fail('Deadline poll failed');}
  }
  return nativeUpdate.call(this);
};
let interrupted,result;
try{interrupted=new MultiplayerRolloutAI({basePolicy:base,rolloutPlies:[0,3],timeMs:1000,minimumImprovement:0,fallbackMove});result=interrupted.getTopMoves(source,player,100);}
finally{GameEngine.prototype._updateTerritories=nativeUpdate;if(descriptor)Object.defineProperty(performance,'now',descriptor);else delete performance.now;}
assert.ok(interruptedIndex,'Second phase did not reach a fresh score');assert.equal(Object.hasOwn(interruptedIndex,'get'),false);assert.equal(interruptedIndex.get,Map.prototype.get);
assert.equal(interrupted.lastSearch.timedOut,true);assert.equal(interrupted.lastSearch.partialPhaseDiscarded,true);assert.equal(interrupted.lastSearch.completedPhases.length,1);assert.deepEqual(result,completed);assert.deepEqual(saveState(source),before);

let failedIndex;const marker=new Error('independent injected scoring failure');
GameEngine.prototype._updateTerritories=function(){if(Object.hasOwn(this._keyToIdx,'get')){failedIndex=this._keyToIdx;throw marker;}return nativeUpdate.call(this);};
try{assert.throws(()=>new MultiplayerRolloutAI({basePolicy:base,rolloutPlies:0,timeMs:Infinity,fallbackMove}).getTopMoves(source),e=>e===marker);}
finally{GameEngine.prototype._updateTerritories=nativeUpdate;}
assert.ok(failedIndex);assert.equal(Object.hasOwn(failedIndex,'get'),false);assert.equal(failedIndex.get,Map.prototype.get);assert.deepEqual(saveState(source),before);
assert.deepEqual(new MultiplayerRolloutAI({basePolicy:base,rolloutPlies:0,timeMs:Infinity,minimumImprovement:0,fallbackMove}).getTopMoves(source,player,100),completed);
const cached=new MultiplayerRolloutAI({basePolicy:base,rolloutPlies:[0,0],timeMs:Infinity,minimumImprovement:0,fallbackMove});
assert.deepEqual(cached.getTopMoves(source,player,100),completed);assert.ok(cached.lastSearch.canonicalCacheHits>=rootCount);assert.equal(cached.lastSearch.canonicalScoreCalls,rootCount);assert.deepEqual(saveState(source),before);

const terminalShares=[];
for(const players of [3,4,5,6]){
  const engine=fresh(5,players);for(let skip=1;skip<players;skip++)apply(engine,null);
  assert.equal(engine.gameOver,false);const saved=saveState(engine),actor=engine.currentPlayer;
  const ai=new MultiplayerRolloutAI({basePolicy:zero,rolloutPlies:0,timeMs:Infinity,minimumImprovement:0,coverageWeight:0,reachWeight:0});
  const rows=ai.getTopMoves(engine,actor,10000),pass=rows.find(row=>row.point===null);
  assert.equal(pass.score,1/players);assert.ok(ai.lastSearch.terminalLeaves>=1);assert.deepEqual(saveState(engine),saved);
  terminalShares.push({players,share:pass.score,exactCanonicalTie:true});
}
const terminalSource=fresh(5,3);apply(terminalSource,null);apply(terminalSource,null);
const terminalBefore=saveState(terminalSource),terminalActor=terminalSource.currentPlayer;
const terminalFallback={type:'move',point:[...terminalSource.getLegalMoves()[0].point],score:321};
let terminalExpired=false,terminalIndex;
Object.defineProperty(performance,'now',{configurable:true,value:()=>terminalExpired?10000:0});
GameEngine.prototype._updateTerritories=function(){
  if(this.gameOver&&Object.hasOwn(this._keyToIdx,'get')){terminalIndex=this._keyToIdx;terminalExpired=true;for(let i=0;i<64;i++)this._keyToIdx.get('0,0');assert.fail('Terminal deadline poll failed');}
  return nativeUpdate.call(this);
};
let terminalInterrupted,terminalResult;
try{terminalInterrupted=new MultiplayerRolloutAI({basePolicy:zero,rolloutPlies:0,timeMs:1000,fallbackMove:terminalFallback});terminalResult=terminalInterrupted.getTopMoves(terminalSource,terminalActor,1000);}
finally{GameEngine.prototype._updateTerritories=nativeUpdate;if(descriptor)Object.defineProperty(performance,'now',descriptor);else delete performance.now;}
assert.ok(terminalIndex);assert.equal(Object.hasOwn(terminalIndex,'get'),false);assert.equal(terminalIndex.get,Map.prototype.get);
assert.equal(terminalInterrupted.lastSearch.terminalScoringInterrupted,true);assert.equal(terminalInterrupted.lastSearch.canonicalScoringInterrupted,true);assert.equal(terminalInterrupted.lastSearch.completedPhases.length,0);
assert.deepEqual(terminalResult,[terminalFallback]);assert.deepEqual(saveState(terminalSource),terminalBefore);

for(const [name,expected]of Object.entries(sourceHashes))assert.equal(hash(await readFile(new URL(name,import.meta.url))),expected,'Source changed during independent audit');
const report={status:'PASS_MULTIPLAYER_ROLLOUT_INDEPENDENT',sourceHashes,exhaustive,selfish,terminalShares,
  deadlines:{lowBudgetPreservesSuppliedFallback:true,noSuppliedFallbackStillLegal:true,partialSecondPhaseReturnsCompleteFirstPhase:true,
    canonicalIndexRestoredAfterDeadline:true,canonicalIndexRestoredAfterException:true,nativeScorerMethodsPreserved:true,sourceStateUnchanged:true,subsequentEvaluationUnchanged:true,
    terminalDeadlineRestoresIndexAndReturnsSuppliedFallback:true},
  canonicalCache:{sameStatesReuseScores:true,scoreCalls:cached.lastSearch.canonicalScoreCalls,cacheHits:cached.lastSearch.canonicalCacheHits},
  command:'node web/web前端/tests/verify-multiplayer-rollout-independent.mjs <new-report-path>',
  limitations:['Canonical zero-ply values and deterministic actor-relative rollout references, not strength evidence.','Injected deadlines verify cleanup and completed-phase fallback, not universal wall-clock bounds.','The independent reference shares the documented 16-feature definition; it enumerates canonical legal moves and fresh engines independently.']};
if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(report,null,2));
