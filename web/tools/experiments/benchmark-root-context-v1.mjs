// Fixed-work RootContext timing. The parent process terminates the isolated
// measuring worker after 44 seconds, preserving partial evidence within the
// requested 45-second window. Never run while another experiment is active.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { GameEngine } from "../../web前端/GameEngine.js";
import { saveState, restoreState } from "../../web前端/AIEngine.js";
import { deserializeEngineEdges } from "../../web前端/AIStateProtocol.js";
import { FastMultiplayerPolicy, createMediumRuntime } from "../../web前端/MultiplayerRuntime.js";
import { MultiplayerRolloutAI } from "../../web前端/MultiplayerRollout.js";
import { MultiplayerRolloutAI as RootContextRollout } from "./MultiplayerRootContextRollout.generated.mjs";
const sha=value=>createHash("sha256").update(value).digest("hex");
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];

if(isMainThread){
  const [fixtureFile,outputFile]=process.argv.slice(2);assert.ok(fixtureFile&&outputFile);
  const started=performance.now(),progress=[];
  let complete=null,failure=null,expired=false;
  const worker=new Worker(new URL(import.meta.url),{workerData:{fixtureFile,outputFile,command:[process.execPath,...process.argv.slice(1)]}});
  const timer=setTimeout(()=>{expired=true;void worker.terminate();},44000);
  worker.on("message",message=>{
    if(message.type==="complete")complete=message.report;
    else{
      progress.push(message);
      if(message.type==="case")console.log(JSON.stringify(message));
    }
  });
  worker.on("error",error=>{failure={name:error.name,message:error.message,stack:error.stack};});
  worker.on("exit",async exitCode=>{
    clearTimeout(timer);
    const report=complete??{status:expired?"FAIL_ROOT_CONTEXT_44_SECOND_BUDGET":"FAIL_ROOT_CONTEXT_MEASUREMENT",progress,failure};
    report.windowElapsedMs=performance.now()-started;report.measurementWorkerExitCode=exitCode;report.expired=expired;
    await writeFile(outputFile,JSON.stringify(report,null,2)+"\n",{flag:"wx"});
    console.log(JSON.stringify({status:report.status,windowElapsedMs:report.windowElapsedMs,summary:report.summary,outputFile}));
    if(!complete||expired||exitCode!==0)process.exitCode=1;
  });
}else{
  const {fixtureFile,command}=workerData;
  const names=["GameEngine.js","AIEngine.js","AIStateProtocol.js","MultiplayerSearch.js","MultiplayerRollout.js","MultiplayerRuntime.js",
    "ThreePlayerRuntime.js","ThreePlayerAI.js","HexPlayerAI.js","assets/research-ai/three-player-policy-v1.json","assets/research-ai/hex-player-policy-v1.json"]
    .map(file=>`../../web前端/${file}`).concat(["./MultiplayerRootContextRollout.generated.mjs","./benchmark-root-context-v1.mjs"]);
  const hashes=async()=>Object.fromEntries(await Promise.all(names.map(async file=>[file,sha(await readFile(new URL(file,import.meta.url)))])));
  const sourceHashes=await hashes();
  assert.equal(sourceHashes["../../web前端/GameEngine.js"],"469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238");
  assert.equal(sourceHashes["../../web前端/MultiplayerSearch.js"],"90f10d80fac4a8210d063eeecd0b48335bd9e80cf29df5f0c8ce1e91717195c5");
  assert.equal(sourceHashes["../../web前端/MultiplayerRollout.js"],"7803eb76e9cb7ed35468af2ba0d9f18859ab07582091902045e5476a5372abbd");
  assert.equal(sourceHashes["./MultiplayerRootContextRollout.generated.mjs"],"cf103b30628d15022b7189be8c25e00b7005ddfaa78f75521835f1d683856cc4");
  const fixtureBytes=await readFile(fixtureFile),fixtures=JSON.parse(fixtureBytes),cases=[];
  globalThis.fetch=async input=>new Response(await readFile(fileURLToPath(input instanceof URL?input:new URL(input))));
  const restore=state=>{
    const engine=new GameEngine({...state,deferTerritoryUpdates:true});
    restoreState(engine,{...state,grid:new Map(state.gridEntries),edges:deserializeEngineEdges(state,engine.activePlayers),
      historyHashes:new Set(state.historyHashes),resignedPlayers:new Set(state.resignedPlayers),cachedTerritories:engine.cachedTerritories});
    engine._isReplayingBatch=true;return engine;
  };
  const fields=["policyCandidates","simulatedActions","evaluatedLeaves","terminalLeaves","canonicalScoreCalls","canonicalCacheHits",
    "completedPhases","anytimePhases","completedRootComparisons","partialPhasePublished","usedFallback","timedOut","legalRoots","selectedEvaluation","reusedLinearRootRanking"];
  const stats=search=>Object.fromEntries(fields.map(field=>[field,search[field]]));
  async function measure(engine,name,group,repeats){
    const medium=await createMediumRuntime(engine),before=saveState(engine),observations=[],outputs={},work={};
    const options={basePolicy:medium.policySpec,responsePolicies:[medium.policySpec],timeMs:Infinity,rolloutPlies:[12,24],
      nodeBudget:group==="root-preparation"?1:Infinity};
    const run=(variant,repeat)=>{
      const AI=variant==="original"?MultiplayerRolloutAI:RootContextRollout;
      const ai=new AI({...options,fallbackPolicy:new FastMultiplayerPolicy(medium.policySpec)});
      const started=performance.now(),moves=ai.getTopMoves(engine,engine.currentPlayer,group==="root-preparation"?1:Infinity),elapsedMs=performance.now()-started;
      outputs[variant]=moves;work[variant]=stats(ai.lastSearch);assert.deepEqual(saveState(engine),before);
      assert.ok(Number.isFinite(ai.lastSearch.rootPreparationMs));
      if(group==="root-preparation")assert.equal(ai.lastSearch.simulatedActions,1);
      else{assert.equal(ai.lastSearch.timedOut,false);assert.equal(ai.lastSearch.completedPhases.length,2);}
      if(repeat>=0){
        const observation={variant,repeat,elapsedMs,rootPreparationMs:ai.lastSearch.rootPreparationMs,fallbackMs:ai.lastSearch.fallbackMs,
          move:moves[0]?.point,...stats(ai.lastSearch)};
        observations.push(observation);parentPort.postMessage({type:"sample",case:name,group,...observation});
      }
    };
    run("original",-1);run("context",-1);assert.deepEqual(outputs.context,outputs.original);assert.deepEqual(work.context,work.original);
    for(let repeat=0;repeat<repeats;repeat++){
      for(const variant of repeat%2?["context","original"]:["original","context"])run(variant,repeat);
      assert.deepEqual(outputs.context,outputs.original);assert.deepEqual(work.context,work.original);
    }
    const field=group==="root-preparation"?"rootPreparationMs":"elapsedMs";
    const summarize=variant=>{const rows=observations.filter(row=>row.variant===variant);return{
      medianMs:median(rows.map(row=>row[field])),maxMs:Math.max(...rows.map(row=>row[field])),
      totalDecisionMedianMs:median(rows.map(row=>row.elapsedMs)),fallbackMedianMs:median(rows.map(row=>row.fallbackMs))};};
    const row={name,group,players:engine.playerCount,size:engine.gridSize,turn:engine.turnCount,consecutiveSkips:engine.consecutiveSkips,
      placementCandidates:work.original.legalRoots-1,repeats,metric:field,original:summarize("original"),context:summarize("context"),observations,
      exactOutputAndWork:true};
    row.speedup=row.original.medianMs/row.context.medianMs;cases.push(row);
    parentPort.postMessage({type:"case",name,group,originalMs:row.original.medianMs,contextMs:row.context.medianMs,speedup:row.speedup});
  }
  for(const players of [3,4,5,6]){
    const turn=players===6?96:128,fixture=fixtures.find(f=>f.state.playerCount===players&&f.state.turnCount===turn);assert.ok(fixture);
    const engine=restore(fixture.state);
    if(players===5){
      for(let skip=1;skip<players;skip++){assert.ok(engine.skipTurn().success);assert.equal(engine.gameOver,false);}
      assert.equal(engine.consecutiveSkips,4);
    }
    await measure(engine,players===5?"terminal-threat-5-15":`complex-${players}-${turn}`,"root-preparation",5);
  }
  for(const players of [3,4,5,6]){
    const engine=new GameEngine({playerCount:players,gridSize:players===3?6:5,rulesVersion:"territory-v2",deferTerritoryUpdates:true});
    await measure(engine,`complete-hard-${players}-${engine.gridSize}`,"complete-hard",3);
  }
  assert.deepEqual(await hashes(),sourceHashes,"Sources/assets changed during controlled timing");
  const report={status:"PASS_ROOT_CONTEXT_FIXED_WORK_PERFORMANCE",sourceHashes,fixtureSha256:sha(fixtureBytes),command,node:process.version,platform:process.platform,cases,
    summary:cases.map(row=>({name:row.name,metric:row.metric,originalMedianMs:row.original.medianMs,contextMedianMs:row.context.medianMs,speedup:row.speedup})),
    methodology:"4 fixed size15 states including terminal-threat-5-15; one warm pair then 5 alternating pairs, complete root preparation at fixed nodeBudget=1. Four native small-board complete [12,24] Hard cases; one warm pair then 3 alternating pairs. All outputs/work exact. Parent enforces 44-second worker stop.",
    limits:["Run only in the explicitly confirmed data PAUSE window; data deadline is not extended.","No cold-worker, browser deadline or playing-strength claim.",
      "Root preparation includes complete fallback ranking and every native root validation; total decision duration is recorded separately.","No candidate/depth/budget/scoring changes. Original and context warm each case before measurements."]};
  parentPort.postMessage({type:"complete",report});
}
