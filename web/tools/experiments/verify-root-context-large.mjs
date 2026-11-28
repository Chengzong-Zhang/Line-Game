// Large-board complete root validation with fixed work budget. No wall-clock
// assertion or performance claim; may run beside independent data generation.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { GameEngine } from "../../web前端/GameEngine.js";
import { saveState, restoreState } from "../../web前端/AIEngine.js";
import { deserializeEngineEdges } from "../../web前端/AIStateProtocol.js";
import { FastMultiplayerPolicy } from "../../web前端/MultiplayerRuntime.js";
import { MultiplayerRolloutAI } from "../../web前端/MultiplayerRollout.js";
import { MultiplayerRolloutAI as RootContextRollout } from "./MultiplayerRootContextRollout.generated.mjs";
const [fixtureFile,outputFile]=process.argv.slice(2);assert.ok(fixtureFile&&outputFile);
const sha=value=>createHash("sha256").update(value).digest("hex");
const files=["../../web前端/GameEngine.js","../../web前端/AIEngine.js","../../web前端/MultiplayerSearch.js",
  "../../web前端/MultiplayerRollout.js","../../web前端/MultiplayerRuntime.js","./MultiplayerRootContextRollout.generated.mjs","./verify-root-context-large.mjs"];
const hashes=async()=>Object.fromEntries(await Promise.all(files.map(async file=>[file,sha(await readFile(new URL(file,import.meta.url)))])));
const sourceHashes=await hashes();
assert.equal(sourceHashes[files[0]],"469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238");
assert.equal(sourceHashes[files[2]],"90f10d80fac4a8210d063eeecd0b48335bd9e80cf29df5f0c8ce1e91717195c5");
assert.equal(sourceHashes[files[3]],"7803eb76e9cb7ed35468af2ba0d9f18859ab07582091902045e5476a5372abbd");
assert.equal(sourceHashes[files[5]],"cf103b30628d15022b7189be8c25e00b7005ddfaa78f75521835f1d683856cc4");
const fixtureBytes=await readFile(fixtureFile),rows=[],faults=[];
const base={weights:[1,4,.1,0,1,0,3,2,1,3,5,-1,1,.3,.2,0],temperature:1};
const fields=["policyCandidates","simulatedActions","evaluatedLeaves","terminalLeaves","completedPhases","anytimePhases",
  "completedRootComparisons","partialPhasePublished","usedFallback","timedOut","legalRoots","selectedEvaluation","reusedLinearRootRanking"];
for(const {state}of JSON.parse(fixtureBytes).filter(f=>f.state.turnCount===(f.state.playerCount<=4?128:96))){
  const engine=new GameEngine({...state,deferTerritoryUpdates:true});restoreState(engine,{...state,grid:new Map(state.gridEntries),
    edges:deserializeEngineEdges(state,engine.activePlayers),historyHashes:new Set(state.historyHashes),resignedPlayers:new Set(state.resignedPlayers),cachedTerritories:engine.cachedTerritories});
  const before=saveState(engine),references=Object.entries(engine),ranking=new FastMultiplayerPolicy(base).getFullRanking(engine);
  const fallback={fullRankingContract:{kind:"multiplayer-linear-full-ranking",version:1,spec:base},getFullRanking:()=>ranking};
  for(const anytime of [false,true]){
    const opts={basePolicy:base,fallbackPolicy:fallback,timeMs:Infinity,nodeBudget:1,rolloutPlies:[12,24],publishCompletedComparisons:anytime};
    const original=new MultiplayerRolloutAI(opts),candidate=new RootContextRollout(opts);
    const expected=original.getTopMoves(engine,engine.currentPlayer,5),actual=candidate.getTopMoves(engine,engine.currentPlayer,5);
    assert.deepEqual(actual,expected);assert.equal(candidate.lastSearch.legalRoots,ranking.length+1);
    for(const field of fields)assert.deepEqual(candidate.lastSearch[field],original.lastSearch[field],field);
    assert.ok(candidate.lastSearch.timedOut);assert.equal(candidate.lastSearch.simulatedActions,1);
    assert.deepEqual(saveState(engine),before);for(const [key,value]of references)assert.equal(engine[key],value,key);
    rows.push({players:engine.playerCount,size:engine.gridSize,turn:engine.turnCount,anytime,completePlacementRanking:ranking.length,
      legalRoots:candidate.lastSearch.legalRoots,returnedTopN:actual.length,rootPreparationComplete:true,fixedNodeBudget:1});
  }
  const native=GameEngine.prototype._evaluateMove,marker=new Error("failure during full-root native validation");
  let injected=0;
  GameEngine.prototype._evaluateMove=function(...args){
    const result=native.apply(this,args);
    if(++injected===2)throw marker;
    return result;
  };
  try{
    for(const AI of [MultiplayerRolloutAI,RootContextRollout]){
      injected=0;
      assert.throws(()=>new AI({basePolicy:base,fallbackPolicy:fallback,timeMs:Infinity,nodeBudget:1,rolloutPlies:[12,24]})
        .getTopMoves(engine,engine.currentPlayer,5),error=>error===marker);
      assert.equal(injected,2);assert.deepEqual(saveState(engine),before);for(const [key,value]of references)assert.equal(engine[key],value,key);
    }
  }finally{GameEngine.prototype._evaluateMove=native;}
  faults.push({players:engine.playerCount,throwsDuringSecondRootValidation:true,callerReferencesAndStateUnchanged:true});
}
assert.equal(rows.length,8);assert.deepEqual(await hashes(),sourceHashes);
const report={status:"PASS_ROOT_CONTEXT_LARGE_COMPLETE_VALIDATION_AND_FAULTS",sourceHashes,fixtureSha256:sha(fixtureBytes),rows,faults,
  command:[process.execPath,...process.argv.slice(1)],limits:["Fixed node budget correctness; no wall-clock measurement or strength claim.",
    "All root placements are natively validated before the deliberately interrupted first rollout action."]};
await writeFile(outputFile,JSON.stringify(report,null,2)+"\n",{flag:"wx"});console.log(JSON.stringify({status:report.status,configurations:rows.length,faults:faults.length}));
