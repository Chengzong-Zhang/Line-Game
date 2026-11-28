// One bounded real-package composition check. Timing rows are diagnostic only.
import assert from 'node:assert/strict';
import { readFile,writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker,isMainThread,parentPort,workerData } from 'node:worker_threads';
import { sha,createReader,writeNew } from '../multiplayer-conditional-io-v2.mjs';
import { runtimeFiles,loadCandidatePackage,ALGORITHM,FLAGS } from './heuristic-strength-v3.mjs';
import { deriveHardAnchorOrder } from './generate-hard-anchor-gnn-order-v1.mjs';
const option=(name,fallback)=>process.argv.includes(name)?process.argv[process.argv.indexOf(name)+1]:fallback;
const key=point=>point===null?'PASS':point.join(',');
const EXTRAS=['./verify-hard-anchor-gnn-order-runtime-v1.mjs','./generate-hard-anchor-gnn-order-v1.mjs',
  './hard-anchor-gnn-order-v1.manifest.json','./heuristic-strength-v3.mjs','../multiplayer-conditional-io-v2.mjs'];
async function sources(){const runtimeSourceHashes=await runtimeFiles(),sourceHashes={...runtimeSourceHashes};
  for(const name of EXTRAS){const path=fileURLToPath(new URL(name,import.meta.url));sourceHashes[path]=sha(await readFile(path));}
  return{runtimeSourceHashes,sourceHashes};}
async function verify(){
  const[{GameEngine},{restoreState},{serializeEngineState,deserializeEngineEdges},{createMultiplayerModel},
    {isolatedSearchEngine},{createMediumRuntime},{HardDeadlineFallbackV2},{createHardRuntimeV2},
    {createHardAnchorOrderSearchV1},{MultiplayerRolloutAI:Hard},{MultiplayerRolloutAI:Ordered},
    {inferMultiplayerLogitsWithoutLegalMask},{loadHardAnchorGnnOrderRuntime}]=await Promise.all([
    import('../../web前端/GameEngine.js'),import('../../web前端/AIEngine.js'),import('../../web前端/AIStateProtocol.js'),
    import('../../web前端/MultiplayerModel.js'),import('../../web前端/MultiplayerSearch.js'),import('../../web前端/MultiplayerRuntime.js'),
    import('../../web前端/MultiplayerHardFallback.js'),import('../../web前端/MultiplayerHardRuntime.js'),
    import('./MultiplayerHardAnchorOrderSearchV1.generated.mjs'),import('../../web前端/MultiplayerHardRollout.js'),
    import('./MultiplayerHardAnchorOrderRolloutV1.mjs'),import('./MultiplayerLazyGnnArgmaxV1.mjs'),import('./MultiplayerHardAnchorGnnOrderRuntimeV1.mjs')]);
  const record=(name,details={})=>parentPort.postMessage({kind:'CASE',row:{name,pass:true,...details}});
  assert.deepEqual(await sources(),workerData.sources);const pkg=await loadCandidatePackage(workerData.candidateDirectory);
  assert.deepEqual(pkg,workerData.candidate);
  const manifest=await createReader().readPath(pkg.packageFiles['candidate/manifest.json']),spec=manifest.models[0];
  const bytes=await readFile(pkg.packageFiles[`candidate/${spec.asset}`]);
  const model=createMultiplayerModel(spec,bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  const mapping=JSON.parse(await readFile(new URL('./hard-anchor-gnn-order-v1.manifest.json',import.meta.url)));
  for(const row of mapping.files){const original=await readFile(new URL(row.original.path,import.meta.url));
    const actual=await readFile(new URL(row.generated.path,import.meta.url));assert.equal(sha(original),row.original.sha256);
    assert.equal(deriveHardAnchorOrder(row.kind,original),actual.toString());assert.equal(sha(actual),row.generated.sha256);
    record(`exact-minimal-${row.kind}-derivation`);}
  globalThis.fetch=async input=>{const url=new URL(input);url.search='';assert.equal(url.protocol,'file:');const path=fileURLToPath(url);
    assert(path.replaceAll('\\','/').includes('/assets/research-ai/')&&workerData.sources.runtimeSourceHashes[path]);
    const data=await readFile(path);assert.equal(sha(data),workerData.sources.runtimeSourceHashes[path]);return new Response(data,{status:200});};
  const fresh=p=>{const e=new GameEngine({gridSize:5,playerCount:p,rulesVersion:'territory-v2',deferTerritoryUpdates:true});e._isReplayingBatch=true;return e;};
  const state=e=>JSON.stringify(serializeEngineState(e));
  const snapshot=e=>({state:state(e),refs:Object.entries(e)});
  const unchanged=(e,before)=>{assert.equal(state(e),before.state);assert.deepEqual(Object.keys(e),before.refs.map(([name])=>name));for(const[name,value]of before.refs)assert.equal(e[name],value);};
  const fromState=s=>{const e=new GameEngine({...s,deferTerritoryUpdates:true});restoreState(e,{...s,grid:new Map(s.gridEntries),
    edges:deserializeEngineEdges(s,e.activePlayers),historyHashes:new Set(s.historyHashes),resignedPlayers:new Set(s.resignedPlayers??[]),cachedTerritories:e.cachedTerritories});e._isReplayingBatch=true;return e;};
  const withClock=(now,fn)=>{const descriptor=Object.getOwnPropertyDescriptor(performance,'now');Object.defineProperty(performance,'now',{configurable:true,value:now});
    try{return fn();}finally{if(descriptor)Object.defineProperty(performance,'now',descriptor);else delete performance.now;}};
  const ready=(source,medium)=>{const fallback=new HardDeadlineFallbackV2(medium.policySpec,{searchV4:medium.modelInfo.id==='three-player-search-v4-round12'});
    const moves=fallback.getTopMoves(source,source.currentPlayer,5,{deadline:Infinity}),policy={getTopMoves:()=>moves};
    assert(fallback.lastSearch.completed&&fallback.lastSearch.baselineComplete);
    if(!fallback.searchV4){policy.fullRankingContract={kind:'multiplayer-linear-full-ranking',version:1,spec:medium.policySpec};policy.getFullRanking=()=>fallback.fullRanking;}
    return{moves,policy,fallback};};
  const orderResolver=(selectedModel,capture={})=>({engine,roots,fallback,check})=>{
    capture.calls=(capture.calls??0)+1;capture.roots=roots;capture.fallback=structuredClone(fallback);check();
    const inferred=inferMultiplayerLogitsWithoutLegalMask(selectedModel,engine),scores=new Map();
    for(const root of roots)if(root.point!==null)scores.set(key(root.point),inferred.pointScores[engine._keyToIdx.get(key(root.point))]);
    capture.expected=[...roots].sort((a,b)=>a.point===null?(b.point===null?0:1):b.point===null?-1:
      scores.get(key(b.point))-scores.get(key(a.point))||b.baseScore-a.baseScore||a.point[1]-b.point[1]||a.point[0]-b.point[0]).map(r=>key(r.point));
    check();return scores;
  };
  const comparable=stats=>Object.fromEntries(Object.entries(stats).filter(([name])=>!['elapsedMs','fallbackMs','rootPreparationMs'].includes(name)));
  const phaseValues=stats=>stats.anytimePhases.map(phase=>({rolloutPlies:phase.rolloutPlies,responsePolicies:phase.responsePolicies,
    entryIncumbentPoint:phase.entryIncumbentPoint,entryIncumbentScore:phase.entryIncumbentScore,completed:phase.completed,
    values:phase.comparisons.map(({point,score,margin,prior,baseScore,entryScore})=>({point,score,margin,prior,baseScore,entryScore}))
      .sort((a,b)=>key(a.point).localeCompare(key(b.point)))}));
  const options={model,candidateIdentity:pkg.candidateIdentity,experimentIdentity:workerData.experimentIdentity};
  for(const p of[3,4,5,6]){
    const source=fresh(p),before=snapshot(source),medium=await createMediumRuntime(source),baseline=ready(source,medium);
    const original=createHardRuntimeV2(source,medium),disabled=createHardAnchorOrderSearchV1(source,medium);
    const [oldMoves,newMoves]=withClock(()=>0,()=>[original.ai.getTopMoves(source,source.currentPlayer,5),disabled.ai.getTopMoves(source,source.currentPlayer,5)]);
    assert.deepEqual(newMoves,oldMoves);assert.deepEqual(comparable(disabled.ai.lastSearch),comparable(original.ai.lastSearch));unchanged(source,before);
    record(`p${p}-disabled-hook-exact-original-hard-runtime-12-24`,{baseline:baseline.fallback.lastSearch.algorithm,reusedRanking:disabled.ai.lastSearch.reusedLinearRootRanking});
    const common={basePolicy:medium.policySpec,responsePolicies:[medium.policySpec],fallbackPolicy:baseline.policy,timeMs:Infinity,
      rolloutPlies:[12,24],publishCompletedComparisons:true,traceComparisons:true},capture={};
    const hard=new Hard(common),ordered=new Ordered({...common,rootOrderResolver:orderResolver(model,capture)});
    const actual=ordered.getTopMoves(source,source.currentPlayer,10000),expected=hard.getTopMoves(source,source.currentPlayer,10000);
    assert.deepEqual(actual,expected,'Complete work must preserve final Hard ranking');assert.deepEqual(phaseValues(ordered.lastSearch),phaseValues(hard.lastSearch));
    assert.equal(capture.calls,1);assert.deepEqual(capture.roots.map(r=>key(r.point)),capture.expected);assert.equal(capture.roots.at(-1).point,null);
    assert.deepEqual(capture.fallback.slice(0,5),baseline.moves);assert(actual.every(move=>move.prior===0));assert.equal(ordered.lastSearch.completedPhases.length,2);
    for(const name of['policyCandidates','simulatedActions','evaluatedLeaves','terminalLeaves','heuristicLeaves','completedRootComparisons','reusedLinearRootRanking'])
      assert.equal(ordered.lastSearch[name],hard.lastSearch[name],name);
    unchanged(source,before);record(`p${p}-full-12-24-real-logits-change-order-only`,{comparisons:ordered.lastSearch.completedRootComparisons,
      roots:ordered.lastSearch.legalRoots,finalRankingExact:true,perRootValuesExact:true});
    const partial=new Ordered({...common,nodeBudget:1500,rootOrderResolver:orderResolver(model)});
    const moves=partial.getTopMoves(source,source.currentPlayer,5);
    for(const phase of partial.lastSearch.anytimePhases)for(const row of phase.comparisons){
      assert(Number.isFinite(row.score)&&Number.isFinite(row.entryScore));assert.equal(row.prior,0);
      if(key(row.selectedPoint)!==key(phase.entryIncumbentPoint))assert(row.selectedScore-phase.entryIncumbentScore>=.02);
    }
    assert(moves.length>0);for(const move of moves)assert(move.point===null||isolatedSearchEngine(source)._evaluateMove(move.point).legal);
    unchanged(source,before);record(`p${p}-bounded-prefix-publishes-only-complete-response-comparisons`,{
      comparisons:partial.lastSearch.completedRootComparisons,selectedEvaluation:partial.lastSearch.selectedEvaluation,timedOut:partial.lastSearch.timedOut});
    const runtime=await loadHardAnchorGnnOrderRuntime(source,options),selected=runtime.ai.getTopMoves(source,source.currentPlayer,5);
    assert.deepEqual(runtime.modelInfo.candidateIdentity,pkg.candidateIdentity);assert.equal(runtime.modelInfo.admission.persistAsProductChoice,false);
    assert(selected.length>0);for(const move of selected)assert(move.point===null||isolatedSearchEngine(source)._evaluateMove(move.point).legal);
    assert.equal(runtime.ai.lastSearch.algorithm,ALGORITHM);assert.equal(runtime.ai.lastSearch.commonBudgetMs,650);
    assert.equal(runtime.ai.lastSearch.learnedFallback,false);assert.equal(runtime.ai.lastSearch.learnedFinalTie,false);unchanged(source,before);
    record(`real-runtime-p${p}-hard-anchor-shared-650-budget`,{elapsedMs:runtime.ai.lastSearch.elapsedMs,
      ordering:runtime.ai.lastSearch.ordering,baseline:runtime.ai.lastSearch.fallbackSearch.algorithm,comparisons:runtime.ai.lastSearch.completedRootComparisons});
    let clock=0;const expiryModel={...model,evaluate(engine){const result=model.evaluate(engine);clock=651;return result;}};
    const expiry=await loadHardAnchorGnnOrderRuntime(source,{...options,model:expiryModel});
    const expiredMoves=withClock(()=>clock,()=>expiry.ai.getTopMoves(source,source.currentPlayer,5));
    assert.deepEqual(expiredMoves,baseline.moves);assert.equal(expiry.ai.lastSearch.selectedEvaluation,'fallback-only');
    assert.equal(expiry.ai.lastSearch.ordering.attempted,true);assert.equal(expiry.ai.lastSearch.ordering.completed,false);
    assert.equal(expiry.ai.lastSearch.ordering.timedOut,true);assert.equal(expiry.ai.lastSearch.completedRootComparisons,0);unchanged(source,before);
    record(`p${p}-gnn-expiry-retains-identical-native-hard-fallback-without-extra-budget`);
  }
  const probeBytes=await readFile(workerData.probesPath);assert.equal(sha(probeBytes),workerData.probesSha256);
  const probes=JSON.parse(probeBytes);assert.equal(probes.spec.asset_sha256,pkg.candidateIdentity.assetSha256);
  for(const row of probes.probes){const source=fromState(row.state),before=snapshot(source),owned=isolatedSearchEngine(source),original=model.evaluate(isolatedSearchEngine(source));
    const actual=inferMultiplayerLogitsWithoutLegalMask(model,owned);assert.deepEqual(actual.pointScores,original.pointScores);
    assert.equal(actual.value,original.value);assert.equal(actual.passScore,original.passScore);assert.equal(actual.distribution,'not-returned');
    const points=original.priors.map(move=>move.point),scores=points.map(point=>actual.pointScores[owned._keyToIdx.get(key(point))]);assert(scores.every(Number.isFinite));
    unchanged(source,before);record(`probe-${row.id}-unmasked-real-logits-native-root-order-input`,{players:source.playerCount,size:source.gridSize,turn:source.turnCount,legalRoots:points.length});}
  {
    const source=fresh(4),medium=await createMediumRuntime(source),baseline=ready(source,medium),before=snapshot(source);let called=0;
    const search=new Ordered({basePolicy:medium.policySpec,fallbackMove:baseline.moves[0],timeMs:Infinity,nodeBudget:1,
      rolloutPlies:[12,24],publishCompletedComparisons:true,rootOrderResolver(){called++;throw new Error('Partial roots must not request GNN ordering');}});
    assert.deepEqual(search.getTopMoves(source,source.currentPlayer,5),[baseline.moves[0]]);assert.equal(called,0);unchanged(source,before);
    record('partial-root-collection-never-invokes-gnn-and-keeps-native-fallback');
  }
  {
    const source=fresh(3);for(let i=0;i<2;i++)assert(source.skipTurn().success);
    const medium=await createMediumRuntime(source),baseline=ready(source,medium),common={basePolicy:medium.policySpec,fallbackPolicy:baseline.policy,
      timeMs:Infinity,rolloutPlies:[0],publishCompletedComparisons:true,traceComparisons:true};
    const hard=new Hard(common),ordered=new Ordered({...common,rootOrderResolver:orderResolver(model)});
    assert.deepEqual(ordered.getTopMoves(source,source.currentPlayer,10000),hard.getTopMoves(source,source.currentPlayer,10000));
    assert(ordered.lastSearch.terminalLeaves>0&&ordered.lastSearch.heuristicLeaves>0);record('native-terminal-pass-and-heuristic-leaves-stay-hard');
  }
  {
    const source=fresh(4),medium=await createMediumRuntime(source),baseline=ready(source,medium);
    const invalid=new Ordered({basePolicy:medium.policySpec,fallbackPolicy:baseline.policy,timeMs:Infinity,rolloutPlies:[0],rootOrderResolver:()=>new Map()});
    assert.throws(()=>invalid.getTopMoves(source),/Invalid complete root-order map/);record('incomplete-order-map-fails-closed-without-root-pruning');
    const tied={spec:{synthetic:true},evaluate(engine){engine.getLegalMoves();return{pointScores:new Float32Array(engine.validPositions.length),priors:[],value:0,passScore:0};}};
    const common={basePolicy:medium.policySpec,fallbackPolicy:baseline.policy,timeMs:Infinity,rolloutPlies:[0],publishCompletedComparisons:true,traceComparisons:true};
    const hard=new Hard(common),ordered=new Ordered({...common,rootOrderResolver:orderResolver(tied)});
    assert.deepEqual(ordered.getTopMoves(source,source.currentPlayer,10000),hard.getTopMoves(source,source.currentPlayer,10000));
    assert.deepEqual(comparable(ordered.lastSearch),comparable(hard.lastSearch));record('equal-logits-retain-original-root-order-and-final-tie');
  }
  for(const name of Object.keys(FLAGS)){
    await assert.rejects(loadHardAnchorGnnOrderRuntime(fresh(3),{...options,candidateIdentity:{...pkg.candidateIdentity,[name]:!FLAGS[name]}}),/candidate flag/);
    record(`identity-rejects-changed-${name}`);
  }
  {
    const source=fresh(3),m={...model,spec:structuredClone(model.spec)},runtime=await loadHardAnchorGnnOrderRuntime(source,{...options,model:m});
    m.spec.training.updates++;assert.throws(()=>runtime.ai.getTopMoves(source),/model identity changed/);m.spec.training.updates--;
    m.evaluate=m.evaluate.bind(m);assert.throws(()=>runtime.ai.getTopMoves(source),/model identity changed/);
    assert.throws(()=>runtime.ai.getTopMoves(fresh(4)),/board or actor changed/);record('runtime-rejects-model-and-board-context-drift');
  }
  parentPort.postMessage({kind:'DONE'});
}
if(!isMainThread){try{await verify();}catch(error){parentPort.postMessage({kind:'FAIL',error:{message:error.message,stack:error.stack}});}}
else{
  const started=performance.now(),candidateDirectory=resolve(option('--candidate-output','')),output=resolve(option('--output','')),maxMs=Number(option('--max-ms','110000'));
  assert(process.argv.includes('--candidate-output')&&process.argv.includes('--output'));assert(!existsSync(output)&&!existsSync(output+'.partial.json'),'Fresh report required');
  assert(Number.isInteger(maxMs)&&maxMs>=1000&&maxMs<=110000);
  const candidate=await loadCandidatePackage(candidateDirectory),pinned=await sources(),probesPath=resolve(candidateDirectory,'parity-probes.json'),probesSha256=sha(await readFile(probesPath));
  const experimentIdentity=sha(JSON.stringify({sourceHashes:pinned.sourceHashes,candidateIdentity:candidate.candidateIdentity,probesSha256}));
  const base={schema:'lifeline-hard-anchor-gnn-order-runtime-verification-v1',fixture:false,...FLAGS,candidateIdentity:candidate.candidateIdentity,
    algorithmVersion:ALGORITHM,runtimeSourceHashes:pinned.runtimeSourceHashes,sourceHashes:pinned.sourceHashes,candidateFiles:candidate.files,
    probesPath,probesSha256,experimentIdentity,nodeVersion:process.version,command:process.argv,maximumWallMs:maxMs,
    limits:['New learned-visitation algorithm relative to Hard; not a single-factor causal explanation of failed heuristic candidate v2.',
      'Complete fixed-work outputs retain Hard; bounded prefixes and inference cost can differ. No equal-strength guarantee under 650 ms.',
      'Real package and synthetic boundaries only; no numerical retraining, playing-strength, browser, universal latency or production claim.']};
  const rows=[];let writing=Promise.resolve(),completed;
  const worker=new Worker(new URL(import.meta.url),{workerData:{candidateDirectory,candidate,sources:pinned,probesPath,probesSha256,experimentIdentity}});
  await new Promise(done=>{let settled=false;
    const finish=async result=>{if(settled)return;settled=true;clearTimeout(timer);completed=result;await worker.terminate();done();};
    const timer=setTimeout(()=>finish({status:'TIMEOUT_HARD_ANCHOR_GNN_ORDER_RUNTIME_V1'}),Math.max(1,maxMs-(performance.now()-started)));
    worker.on('message',message=>{if(message.kind==='CASE'){rows.push(message.row);const text=JSON.stringify({...base,status:'RUNNING',rows:[...rows]},null,2)+'\n';
      writing=writing.then(()=>writeFile(output+'.partial.json',text));}else if(message.kind==='DONE')finish({status:'PASS_HARD_ANCHOR_GNN_ORDER_RUNTIME_V1'});
      else if(message.kind==='FAIL')finish({status:'FAIL_HARD_ANCHOR_GNN_ORDER_RUNTIME_V1',error:message.error});});
    worker.on('error',error=>finish({status:'FAIL_HARD_ANCHOR_GNN_ORDER_RUNTIME_V1',error:{message:error.message,stack:error.stack}}));
    worker.on('exit',code=>{if(!settled)finish({status:'FAIL_HARD_ANCHOR_GNN_ORDER_RUNTIME_V1',error:{message:`Unexpected Worker exit ${code}`}});});
  });await writing;
  const sourceHashesUnchanged=JSON.stringify(await sources())===JSON.stringify(pinned),inputHashesUnchanged=sha(await readFile(probesPath))===probesSha256
    &&(await Promise.all(Object.entries(candidate.files).map(async([path,hash])=>sha(await readFile(path))===hash))).every(Boolean);
  if(!sourceHashesUnchanged||!inputHashesUnchanged)completed={status:'FAIL_HARD_ANCHOR_GNN_ORDER_RUNTIME_V1',error:{message:'Source or input drift'}};
  const elapsedMs=performance.now()-started;if(elapsedMs>maxMs&&completed.status==='PASS_HARD_ANCHOR_GNN_ORDER_RUNTIME_V1')completed={status:'TIMEOUT_HARD_ANCHOR_GNN_ORDER_RUNTIME_V1'};
  const report={...base,...completed,sourceHashesUnchanged,inputHashesUnchanged,rows,checks:rows.length,elapsedMs};await writeNew(output,report);
  console.log(JSON.stringify({status:report.status,checks:report.checks,elapsedMs}));if(report.status!=='PASS_HARD_ANCHOR_GNN_ORDER_RUNTIME_V1')process.exitCode=1;
}
