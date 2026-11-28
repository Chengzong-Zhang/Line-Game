// Instrument a private candidate enumeration to separate native transition,
// original full hash, metrics and probe overhead. Profiling is diagnostic and
// instrumented times must not be used as optimized/unoptimized speed claims.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { GameEngine } from "../../web前端/GameEngine.js";
import { saveState, restoreState } from "../../web前端/AIEngine.js";
import { deserializeEngineEdges } from "../../web前端/AIStateProtocol.js";
import { isolatedSearchEngine, visitPolicyCandidates, multiplayerMetrics, multiplayerMoveFeatures } from "../../web前端/MultiplayerSearch.js";
const [fixtureFile,outputFile]=process.argv.slice(2);assert.ok(fixtureFile&&outputFile);
const sha=value=>createHash("sha256").update(value).digest("hex");
const files=["GameEngine.js","AIEngine.js","MultiplayerSearch.js","MultiplayerRollout.js","MultiplayerRuntime.js"].map(file=>resolve("web/web前端",file));
const hashes=async()=>Object.fromEntries(await Promise.all(files.map(async file=>[file,sha(await readFile(file))])));
const sourceHashes=await hashes(),fixtureBytes=await readFile(fixtureFile);
const fixtures=JSON.parse(fixtureBytes).filter(f=>f.state.turnCount===(f.state.playerCount<=4?128:96)),rows=[];
assert.deepEqual(fixtures.map(f=>f.state.playerCount),[3,4,5,6]);
for(const {state}of fixtures){
  const source=new GameEngine({...state,deferTerritoryUpdates:true});
  restoreState(source,{...state,grid:new Map(state.gridEntries),edges:deserializeEngineEdges(state,source.activePlayers),
    historyHashes:new Set(state.historyHashes),resignedPlayers:new Set(state.resignedPlayers),cachedTerritories:source.cachedTerritories});
  const original=saveState(source),engine=isolatedSearchEngine(source),methods=["_evaluateMove","_addNode","_computeStateHash","_getPlayerNodes","_getStateHashOrder"];
  const descriptors=new Map(),measurements={},counts={},diagnostics={};
  for(const name of methods){
    descriptors.set(name,Object.getOwnPropertyDescriptor(engine,name));
    const method=engine[name];measurements[name]=0;counts[name]=0;
    engine[name]=function(...args){const started=performance.now();counts[name]++;try{return method.apply(this,args);}finally{measurements[name]+=performance.now()-started;}};
  }
  let metricsMs=0,featureMs=0,candidates=0,features=0;
  const metric=()=>{const started=performance.now();try{return multiplayerMetrics(engine);}finally{metricsMs+=performance.now()-started;}};
  const start=performance.now();
  try{
    visitPolicyCandidates(engine,engine.currentPlayer,candidate=>{candidates++;features+=candidate.features.length;},{before:metric(),diagnostics,
      featureReader(owned,player,point,before,previous){
        assert.equal(owned,engine);const after=metric(),started=performance.now();
        try{return multiplayerMoveFeatures(engine,player,point,before,after,previous);}finally{featureMs+=performance.now()-started;}
      }});
  }finally{
    for(const name of methods){const descriptor=descriptors.get(name);if(descriptor)Object.defineProperty(engine,name,descriptor);else delete engine[name];}
  }
  const totalMs=performance.now()-start;
  assert.deepEqual(saveState(source),original);assert.deepEqual(saveState(engine),original);
  const row={players:state.playerCount,size:state.gridSize,turn:state.turnCount,candidates,features,totalMs,measurements,counts,metricsMs,featureMs,diagnostics,
    approximateProbeRemainderMs:measurements._evaluateMove-measurements._addNode-measurements._computeStateHash-metricsMs-featureMs};
  rows.push(row);console.log(JSON.stringify(row));
}
assert.deepEqual(await hashes(),sourceHashes);
const report={status:"COMPLETE_INSTRUMENTED_V5_CANDIDATE_PROFILE",sourceHashes,fixtureSha256:sha(fixtureBytes),rows,
  command:[process.execPath,...process.argv.slice(1)],boundaries:["Nested inclusive timing; _addNode includes attack/crawl, _computeStateHash excludes feature sampling.",
    "Probe remainder is approximate because the single pre-move metric also appears in metricsMs.","Instrumentation changes timing. Use only to select the next controlled experiment, not to claim speedup."]};
await writeFile(outputFile,JSON.stringify(report,null,2)+"\n",{flag:"wx"});
