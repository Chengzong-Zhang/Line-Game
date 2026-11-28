// Fixed-input complete-work and 650ms throughput measurements, never a strength gate.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GameEngine } from "../../web前端/GameEngine.js";
import { saveState, restoreState } from "../../web前端/AIEngine.js";
import { deserializeEngineEdges } from "../../web前端/AIStateProtocol.js";
import { FastMultiplayerPolicy, createMediumRuntime, loadMultiplayerRuntime } from "../../web前端/MultiplayerRuntime.js";
import { MultiplayerRolloutAI } from "../../web前端/MultiplayerRollout.js";
import { ProbeFastMultiplayerPolicy } from "./MultiplayerProbeCandidates.mjs";
import { MultiplayerProbeRolloutAI } from "./MultiplayerProbeRollout.generated.mjs";
import { loadMultiplayerRuntime as loadProbeRuntime } from "./MultiplayerProbeRuntime.generated.mjs";

const [fixturePath, outputPath] = process.argv.slice(2);
assert.ok(fixturePath && outputPath);
const sha = value => createHash("sha256").update(value).digest("hex");
const sources = ["GameEngine.js","AIEngine.js","AIStateProtocol.js","MultiplayerSearch.js","MultiplayerRuntime.js",
  "MultiplayerRollout.js","MultiplayerModel.js","ThreePlayerRuntime.js","HexPlayerAI.js",
  "assets/research-ai/multiplayer-v1/manifest.json","assets/research-ai/multiplayer-v1/multiplayer-ultimate-v1.f32",
  "assets/research-ai/three-player-policy-v1.json","assets/research-ai/hex-player-policy-v1.json"].map(p=>resolve("web/web前端",p));
for(const file of ["MultiplayerProbeCandidates.mjs","MultiplayerProbeRollout.generated.mjs","MultiplayerProbeRuntime.generated.mjs",
  "generate-probe-rollout.mjs","generate-probe-runtime.mjs","benchmark-probe-multiplayer.mjs"])
  sources.push(fileURLToPath(new URL(file,import.meta.url)));
const hashes = async()=>Object.fromEntries(await Promise.all(sources.map(async path=>[path,sha(await readFile(path))])));
const sourceHashes = await hashes(), fixtureBytes = await readFile(fixturePath);
const fixtures = JSON.parse(fixtureBytes).filter(f=>f.state.turnCount===(f.state.playerCount<=4?128:96));
assert.deepEqual(fixtures.map(f=>f.state.playerCount),[3,4,5,6]);
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
const groups={fast:[],completeHard:[],budgeted:[]}, started=performance.now();
const guard=()=>assert.ok(performance.now()-started<170000,"Three-minute measurement budget reached");
const originalFetch=globalThis.fetch;
globalThis.fetch=async input=>new Response(await readFile(fileURLToPath(input instanceof URL?input:new URL(input))));
const makeEngine=state=>{
  const engine=new GameEngine({...state,deferTerritoryUpdates:true});
  restoreState(engine,{...state,grid:new Map(state.gridEntries),edges:deserializeEngineEdges(state,engine.activePlayers),
    historyHashes:new Set(state.historyHashes),resignedPlayers:new Set(state.resignedPlayers),cachedTerritories:engine.cachedTerritories});
  return engine;
};
const workFields=["policyCandidates","simulatedActions","terminalLeaves","evaluatedLeaves","canonicalScoreCalls",
  "canonicalCacheHits","completedPhases","legalRoots","completedRootComparisons","anytimePhases","acceptedPartialImprovements",
  "publicationMode","fallbackKind","decisionSource","selectedEvaluation","partialPhasePublished","usedFallback","timedOut"];
const captureStats=stats=>Object.fromEntries(workFields.map(key=>[key,stats[key]]));
async function measureComplete(engine, factories, repeats, group) {
  const before=saveState(engine), outputs={}, rows=[], work={};
  const run=(variant,repeat)=>{
    guard();const ai=factories[variant](), tick=performance.now(), output=ai.getTopMoves(engine,engine.currentPlayer,Infinity);
    const elapsedMs=performance.now()-tick;
    assert.deepEqual(saveState(engine),before);outputs[variant]=output;work[variant]=captureStats(ai.lastSearch);
    if(repeat>=0)rows.push({variant,repeat,elapsedMs,move:output[0]?.point,legalRoots:ai.lastSearch.legalRoots??output.length,
      ...captureStats(ai.lastSearch)});
  };
  run("original",-1);run("probe",-1);assert.deepEqual(outputs.probe,outputs.original);
  if(group==="completeHard")assert.deepEqual(work.probe,work.original);
  for(let repeat=0;repeat<repeats;repeat++){
    for(const variant of repeat%2?["probe","original"]:["original","probe"])run(variant,repeat);
    assert.deepEqual(outputs.probe,outputs.original,"Complete outputs must be exact");
    if(group==="completeHard")assert.deepEqual(work.probe,work.original,"Complete same-depth work must be exact");
  }
  const result={players:engine.playerCount,size:engine.gridSize,turn:engine.turnCount,nodes:engine.validPositions.length,rows,
    exactOutput:true,originalMedianMs:median(rows.filter(r=>r.variant==="original").map(r=>r.elapsedMs)),
    probeMedianMs:median(rows.filter(r=>r.variant==="probe").map(r=>r.elapsedMs))};
  result.speedup=result.originalMedianMs/result.probeMedianMs;groups[group].push(result);
  console.log(JSON.stringify({group,players:result.players,originalMedianMs:result.originalMedianMs,probeMedianMs:result.probeMedianMs,speedup:result.speedup}));
}
try {
  for(const {state}of fixtures){
    const engine=makeEngine(state), medium=await createMediumRuntime(engine);
    await measureComplete(engine,{original:()=>new FastMultiplayerPolicy(medium.policySpec),probe:()=>new ProbeFastMultiplayerPolicy(medium.policySpec)},5,"fast");
  }
  for(const players of [3,4,5,6]){
    const engine=new GameEngine({playerCount:players,gridSize:players===3?6:5,rulesVersion:"territory-v2",deferTerritoryUpdates:true});
    const medium=await createMediumRuntime(engine), options={basePolicy:medium.policySpec,responsePolicies:[medium.policySpec],timeMs:Infinity,rolloutPlies:[12,24]};
    await measureComplete(engine,{original:()=>new MultiplayerRolloutAI({...options,fallbackPolicy:new FastMultiplayerPolicy(medium.policySpec)}),
      probe:()=>new MultiplayerProbeRolloutAI({...options,fallbackPolicy:new ProbeFastMultiplayerPolicy(medium.policySpec)})},3,"completeHard");
  }
  for(const {state}of fixtures)for(const tier of ["hard","ultimate"]){
    const engine=makeEngine(state), before=saveState(engine), modelId=`multiplayer-${tier}-v1`;
    const runtime={original:await loadMultiplayerRuntime(modelId,engine),probe:await loadProbeRuntime(modelId,engine)},rows=[];
    const run=(variant,repeat)=>{
      guard();const tick=performance.now(), ai=runtime[variant].ai, moves=ai.getTopMoves(engine,engine.currentPlayer,1),elapsedMs=performance.now()-tick;
      assert.ok(moves.length);assert.ok(moves[0].point===null||engine._evaluateMove(moves[0].point).legal);assert.deepEqual(saveState(engine),before);
      if(repeat>=0)rows.push({variant,repeat,elapsedMs,move:moves[0].point,...captureStats(ai.lastSearch),
        inferenceMs:ai.lastSearch.inferenceMs??null,rootPreparationMs:ai.lastSearch.rootPreparationMs,fallbackMs:ai.lastSearch.fallbackMs,
        gnnFallbackPoint:ai.lastSearch.gnnFallbackPoint??null});
    };
    run("original",-1);run("probe",-1);
    for(let repeat=0;repeat<3;repeat++)for(const variant of repeat%2?["probe","original"]:["original","probe"])run(variant,repeat);
    const result={players:engine.playerCount,size:engine.gridSize,turn:engine.turnCount,tier,rows};groups.budgeted.push(result);
    console.log(JSON.stringify({group:"budgeted",players:result.players,tier,originalLeaves:rows.filter(r=>r.variant==="original").map(r=>r.evaluatedLeaves),
      probeLeaves:rows.filter(r=>r.variant==="probe").map(r=>r.evaluatedLeaves)}));
  }
} finally {globalThis.fetch=originalFetch;}
assert.deepEqual(await hashes(),sourceHashes,"Frozen sources/assets changed during timing");
const elapsedMs=performance.now()-started;
const summary=Object.fromEntries(["original","probe"].map(variant=>{
  const rows=groups.budgeted.flatMap(c=>c.rows).filter(r=>r.variant===variant);
  return [variant,{requests:rows.length,medianMs:median(rows.map(r=>r.elapsedMs)),maxMs:Math.max(...rows.map(r=>r.elapsedMs)),
    completedPhases:rows.reduce((sum,r)=>sum+r.completedPhases.length,0),completedRootComparisons:rows.reduce((sum,r)=>sum+r.completedRootComparisons,0),
    evaluatedLeaves:rows.reduce((sum,r)=>sum+r.evaluatedLeaves,0),simulatedActions:rows.reduce((sum,r)=>sum+r.simulatedActions,0),
    overOneSecond:rows.filter(r=>r.elapsedMs>=1000).length}];
}));
const report={status:"PASS_ISOLATED_NATIVE_PROBE_BOUNDED_PERFORMANCE",elapsedMs,command:[process.execPath,...process.argv.slice(1)],
  sourceHashes,fixtureSha256:sha(fixtureBytes),node:process.version,platform:process.platform,groups,summary,
  method:"Four fixed large states: complete Fast 5 alternating pairs; native small boards complete Hard [12,24] unlimited 3 alternating pairs; actual loaded Hard/Ultimate 650ms 3 alternating pairs. Each case preceded by one warm pair.",
  limitations:["Node timing only; not browser Worker latency or playing-strength evidence.","Saturated 650ms calls measure completed work; their action changes do not establish strength.",
    "Exact full-output and work equality are checked only for complete-work cases, including every legal root and scores.","One machine and finite fixtures cannot establish a universal one-second bound."]};
await writeFile(outputPath,JSON.stringify(report,null,2)+"\n",{flag:"wx"});
console.log(JSON.stringify({status:report.status,elapsedMs,summary}));
