// Correctness before timing. Expected metrics/candidates/schedules use the
// hash-guarded, unchanged v5 application, never the generated dense function.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { GameEngine } from "../../web前端/GameEngine.js";
import { saveState, restoreState } from "../../web前端/AIEngine.js";
import { deserializeEngineEdges } from "../../web前端/AIStateProtocol.js";
import { multiplayerMetrics, multiplayerMoveFeatures, visitPolicyCandidates, isolatedSearchEngine } from "../../web前端/MultiplayerSearch.js";
import { FastMultiplayerPolicy } from "../../web前端/MultiplayerRuntime.js";
import { MultiplayerRolloutAI } from "../../web前端/MultiplayerRollout.js";
import { multiplayerMetrics as denseMetrics } from "./MultiplayerDenseSearch.generated.mjs";
import { FastMultiplayerPolicy as DenseFast } from "./MultiplayerDenseRuntime.generated.mjs";
import { MultiplayerRolloutAI as DenseRollout } from "./MultiplayerDenseRollout.generated.mjs";
import { MultiplayerRolloutAI as RootContextRollout } from "./MultiplayerRootContextRollout.generated.mjs";
import { MultiplayerRolloutAI as CombinedRollout } from "./MultiplayerCombinedRollout.generated.mjs";
const [fixtureFile,outputFile,onlyVariant]=process.argv.slice(2);assert.ok(fixtureFile&&outputFile);
assert.ok(!onlyVariant||["dense","root-context","combined"].includes(onlyVariant));
const rootOnly=onlyVariant==="root-context";
const sha=value=>createHash("sha256").update(value).digest("hex");
const production={"GameEngine.js":"469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238",
  "MultiplayerSearch.js":"90f10d80fac4a8210d063eeecd0b48335bd9e80cf29df5f0c8ce1e91717195c5",
  "MultiplayerRollout.js":"7803eb76e9cb7ed35468af2ba0d9f18859ab07582091902045e5476a5372abbd",
  "MultiplayerRuntime.js":"f75b52b07bfded228413de9ff8f02259e6c0b393f7b29ee9f58f9cb9478c1914"};
const files=[...Object.keys(production).map(file=>`../../web前端/${file}`),"./MultiplayerDenseMetrics.mjs","./MultiplayerDenseSearch.generated.mjs",
  "./MultiplayerDenseRollout.generated.mjs","./MultiplayerRootContextRollout.generated.mjs","./MultiplayerCombinedRollout.generated.mjs",
  "./MultiplayerDenseRuntime.generated.mjs","./prepare-next-speed-experiments.mjs","./verify-next-speed-experiments.mjs"];
const hashes=async()=>Object.fromEntries(await Promise.all(files.map(async file=>[file,sha(await readFile(new URL(file,import.meta.url)))])));
const sourceHashes=await hashes();
for(const [file,expected]of Object.entries(production))assert.equal(sourceHashes[`../../web前端/${file}`],expected);
const base={weights:[1,4,.1,0,1,0,3,2,1,3,5,-1,1,.3,.2,0],temperature:1},zero={weights:Array(16).fill(0),temperature:1};
const capture=e=>({entries:Object.entries(e),values:Object.fromEntries(Object.entries(e).filter(([,v])=>typeof v!=="function").map(([k,v])=>[k,structuredClone(v)]))});
const unchanged=(e,old)=>{assert.deepEqual(Object.keys(e),old.entries.map(([k])=>k));for(const [k,v]of old.entries)assert.equal(e[k],v,k);assert.deepEqual(capture(e).values,old.values);};
const metricRows=[],rolloutRows=[],rejections=[],faults=[];
let features=0,attacks=0;
const checkMetrics=(source,label)=>{
  if(rootOnly)return;
  const prior=capture(source),before=multiplayerMetrics(source);
  assert.deepEqual(denseMetrics(source),before);
  const engine=isolatedSearchEngine(source),nativeLegal=engine.getLegalMoves();
  const diagnostics={};let observed=0;
  visitPolicyCandidates(engine,engine.currentPlayer,()=>observed++,{before,diagnostics,featureReader(owned,player,point,pre,previous){
    const expected=multiplayerMetrics(owned),actual=denseMetrics(owned);assert.deepEqual(actual,expected);
    assert.deepEqual(multiplayerMoveFeatures(owned,player,point,pre,actual,previous),multiplayerMoveFeatures(owned,player,point,pre,expected,previous));
    features+=16;return multiplayerMoveFeatures(owned,player,point,pre,actual,previous);
  }});
  assert.equal(observed,nativeLegal.length);
  for(const spec of [base,zero])assert.deepEqual(new DenseFast(spec).getFullRanking(source),new FastMultiplayerPolicy(spec).getFullRanking(source));
  unchanged(source,prior);attacks+=nativeLegal.filter(m=>m.isAttack).length;
  metricRows.push({label,players:source.playerCount,size:source.gridSize,shape:source.boardShape,legal:observed,attacks:nativeLegal.filter(m=>m.isAttack).length});
};
const small=[];
for(const playerCount of [3,4,5,6]){
  const engine=new GameEngine({playerCount,gridSize:5,rulesVersion:"territory-v2",deferTerritoryUpdates:true});engine._isReplayingBatch=true;
  for(let turn=0;turn<=20&&!engine.gameOver;turn++){
    if([0,8,20].includes(turn)){
      checkMetrics(engine,`actual-${playerCount}-${turn}`);
      if(turn<=8)small.push(isolatedSearchEngine(engine));
    }
    if(turn===20)break;
    const legal=engine.getLegalMoves(),options=legal.filter(m=>m.isAttack),pool=options.length?options:legal;
    const selected=pool[(turn*7+playerCount)%Math.max(1,pool.length)]?.point??null;
    assert.ok((selected===null?engine.skipTurn():engine.playMove(selected)).success);
  }
  const custom=new GameEngine({playerCount,gridSize:5,boardShape:playerCount===3?"hexagon":"triangle",rulesVersion:"territory-v2",deferTerritoryUpdates:true});
  checkMetrics(custom,`custom-${playerCount}`);
  custom.resignedPlayers.add(custom.activePlayers.at(-1));checkMetrics(custom,`resigned-${playerCount}`);
  custom.gameOver=true;checkMetrics(custom,`terminal-${playerCount}`);
}
const fixtureBytes=await readFile(fixtureFile);
for(const {state}of JSON.parse(fixtureBytes).filter(f=>f.state.turnCount===(f.state.playerCount<=4?128:96))){
  const engine=new GameEngine({...state,deferTerritoryUpdates:true});restoreState(engine,{...state,grid:new Map(state.gridEntries),
    edges:deserializeEngineEdges(state,engine.activePlayers),historyHashes:new Set(state.historyHashes),resignedPlayers:new Set(state.resignedPlayers),cachedTerritories:engine.cachedTerritories});
  checkMetrics(engine,`large-${state.playerCount}-${state.turnCount}`);
}
const fields=["policyCandidates","simulatedActions","evaluatedLeaves","terminalLeaves","canonicalScoreCalls","canonicalCacheHits","completedPhases",
  "anytimePhases","completedRootComparisons","partialPhasePublished","partialRootDiscarded","usedFallback","timedOut","legalRoots","selectedEvaluation"];
for(const engine of small)for(const anytime of [false,true])for(const nodeBudget of [1,30,Infinity]){
  const prior=capture(engine),opts={basePolicy:base,responsePolicies:[base,zero],rolloutPlies:[0,2],timeMs:Infinity,nodeBudget,
    publishCompletedComparisons:anytime,traceComparisons:true};
  const baseline=new MultiplayerRolloutAI({...opts,fallbackPolicy:new FastMultiplayerPolicy(base)}),expected=baseline.getTopMoves(engine,engine.currentPlayer,1000);
  for(const [name,AI,Fast]of [["dense",DenseRollout,DenseFast],["root-context",RootContextRollout,FastMultiplayerPolicy],["combined",CombinedRollout,DenseFast]].filter(([name])=>!onlyVariant||name===onlyVariant)){
    const candidate=new AI({...opts,fallbackPolicy:new Fast(base)});assert.deepEqual(candidate.getTopMoves(engine,engine.currentPlayer,1000),expected);
    for(const field of fields)assert.deepEqual(candidate.lastSearch[field],baseline.lastSearch[field],`${name}/${field}`);
    unchanged(engine,prior);rolloutRows.push({players:engine.playerCount,turn:engine.turnCount,anytime,nodeBudget:Number.isFinite(nodeBudget)?nodeBudget:"unlimited",variant:name});
  }
}
for(const engine of small.filter(e=>e.turnCount===0)){
  const source=isolatedSearchEngine(engine),legal=source.getLegalMoves(),prior=capture(source);
  assert.ok(legal.length);
  const next=isolatedSearchEngine(source);next._checkAndAutoSkip=()=>{};assert.ok(next.playMove(legal[0].point).success);
  const blocked=isolatedSearchEngine(source);blocked.historyHashes.add(next._computeStateHash(next.currentPlayer));
  assert.ok(!new DenseFast(base).getFullRanking(blocked).some(m=>m.point.join(",")===legal[0].point.join(",")));
  assert.deepEqual(new DenseFast(base).getFullRanking(blocked),new FastMultiplayerPolicy(base).getFullRanking(blocked));
  const blockedFallback={fullRankingContract:{kind:"multiplayer-linear-full-ranking",version:1,spec:base},getFullRanking:()=>[{point:legal[0].point,score:0}]};
  for(const AI of [MultiplayerRolloutAI,RootContextRollout,CombinedRollout])assert.throws(()=>new AI({basePolicy:base,fallbackPolicy:blockedFallback,timeMs:Infinity,rolloutPlies:0}).getTopMoves(blocked));
  rejections.push({players:source.playerCount,mode:"same-board-superko-fallback"});
  for(const [mode,moves]of [["illegal",[{point:[-1,-1],score:0}]], ["duplicate",[{point:legal[0].point,score:0},{point:legal[0].point,score:0}]],
    ["nonfinite",[{point:legal[0].point,score:NaN}]]]){
    const fallback={fullRankingContract:{kind:"multiplayer-linear-full-ranking",version:1,spec:base},getFullRanking:()=>moves};
    for(const AI of [MultiplayerRolloutAI,RootContextRollout,CombinedRollout])assert.throws(()=>new AI({basePolicy:base,fallbackPolicy:fallback,timeMs:Infinity,rolloutPlies:0}).getTopMoves(source));
    rejections.push({players:source.playerCount,mode});
  }
  const marker=new Error("candidate visitor exception"),owned=isolatedSearchEngine(source),saved=saveState(owned),descriptor=Object.getOwnPropertyDescriptor(owned,"_computeStateHash");
  assert.throws(()=>visitPolicyCandidates(owned,owned.currentPlayer,()=>{throw marker;},{featureReader(e,p,point,before,previous){
    return multiplayerMoveFeatures(e,p,point,before,denseMetrics(e),previous);
  }}),e=>e===marker);
  assert.deepEqual(Object.getOwnPropertyDescriptor(owned,"_computeStateHash"),descriptor);assert.deepEqual(saveState(owned),saved);unchanged(source,prior);
  faults.push({players:source.playerCount,visitorExceptionRestored:true,superkoHistoryRespected:true});
}
if(!rootOnly)assert.ok(attacks>0);assert.deepEqual(await hashes(),sourceHashes);
const report={status:"PASS_ISOLATED_NEXT_SPEED_EQUIVALENCE",onlyVariant:onlyVariant??"all",sourceHashes,fixtureSha256:sha(fixtureBytes),metricRows,rolloutRows,rejections,faults,
  totals:{metricPositions:metricRows.length,featureScalars:features,attacks,rolloutComparisons:rolloutRows.length},command:[process.execPath,...process.argv.slice(1)],
  limits:["Exact correctness only; no latency or strength claim.","Original Engine uses fixed geometry for each private engine lifetime.","All expected values are computed by hash-guarded v5, never by generated dense metrics."]};
await writeFile(outputFile,JSON.stringify(report,null,2)+"\n",{flag:"wx"});console.log(JSON.stringify({status:report.status,totals:report.totals}));
