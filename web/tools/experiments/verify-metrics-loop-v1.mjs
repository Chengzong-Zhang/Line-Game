import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isMainThread, parentPort } from 'node:worker_threads';
import { ROOT,FIXTURE,FIXTURE_SHA,GATE,sha,stable,bounded,verifyManifest } from './metrics-loop-v1-verification-common.mjs';

async function verify(){
  const [{GameEngine},{saveState,restoreState},protocol,original,candidate,helper,
    {MultiplayerRolloutAI:OriginalHard},{MultiplayerRolloutAI:CandidateHard},
    {HardDeadlineFallbackV2:OriginalFallback},{HardDeadlineFallbackV2:CandidateFallback}]=await Promise.all([
    import('../../web前端/GameEngine.js'),import('../../web前端/AIEngine.js'),import('../../web前端/AIStateProtocol.js'),
    import('../../web前端/MultiplayerSearch.js'),import('./MultiplayerMetricsLoopSearchV1.generated.mjs'),
    import('./MultiplayerMetricsLoopV1.mjs'),import('../../web前端/MultiplayerHardRollout.js'),
    import('./MultiplayerMetricsLoopHardRolloutV1.generated.mjs'),import('../../web前端/MultiplayerHardFallback.js'),
    import('./MultiplayerMetricsLoopHardFallbackV1.generated.mjs')]);
  let checks=0,candidateVectors=0,hardComparisons=0;
  const record=(name,details={})=>{checks++;parentPort.postMessage({kind:'CASE',row:{name,pass:true,...details}});};
  await verifyManifest();record('exact-generated-source-and-unchanged-feature-formula');
  const snapshot=e=>stable({rule:protocol.serializeEngineState(e),saved:saveState(e)});
  const restore=state=>{const e=new GameEngine({...state,deferTerritoryUpdates:true});restoreState(e,{...state,grid:new Map(state.gridEntries),
    edges:protocol.deserializeEngineEdges(state,e.activePlayers),historyHashes:new Set(state.historyHashes),
    resignedPlayers:new Set(state.resignedPlayers??[]),cachedTerritories:e.cachedTerritories});e._isReplayingBatch=true;return e;};
  const create=players=>{const e=new GameEngine({playerCount:players,gridSize:5,rulesVersion:'territory-v2',deferTerritoryUpdates:true});e._isReplayingBatch=true;return e;};
  const compareMetrics=(engine,label)=>{const before=snapshot(engine),expected=original.multiplayerMetrics(engine);
    assert.deepEqual(helper.multiplayerMetricsLoopV1(engine),expected,label);assert.deepEqual(candidate.multiplayerMetrics(engine),expected,label);
    assert.equal(snapshot(engine),before);return expected;};
  const compareEnumeration=(source,label)=>{
    const beforeSource=snapshot(source),engines=[original.isolatedSearchEngine(source),candidate.isolatedSearchEngine(source)],modules=[original,candidate];
    const values=[],diagnostics=[];
    for(let i=0;i<2;i++){const e=engines[i],before=snapshot(e),hash=e._computeStateHash,items=[],stats={};
      modules[i].visitPolicyCandidates(e,e.currentPlayer,item=>items.push(item),{diagnostics:stats});
      assert.equal(snapshot(e),before,label);assert.equal(e._computeStateHash,hash);values.push(items);diagnostics.push(stats);}
    assert.deepEqual(values[1],values[0],label);assert.deepEqual(diagnostics[1],diagnostics[0],label);
    assert(values[0].every(v=>v.features.length===16&&v.features.every(Number.isFinite)));assert.equal(snapshot(source),beforeSource);
    candidateVectors+=values[0].length;return {count:values[0].length,diagnostics:diagnostics[0],items:values[0]};
  };
  // Hand-computable graph catches duplicate frontier touches and unknown cells.
  const graph=(unknown,{isolated=false,occupied=false,resigned=false}={})=>{
    const states=occupied?[1,2,1,3,3,4]:[1,2,unknown,0,3,4],adj=[[2],[2],[0,1,3],[2,4,5],[3],[3]];
    if(isolated){states.push(unknown);adj.push([]);}const reads=[];
    return {validPositions:states.map((_,i)=>[i,0]),_adjIdxList:adj,activePlayers:['A','B'],resignedPlayers:new Set(resigned?['B']:[]),
      gridSize:7,boardShape:'triangle',initialPositions:{A:[0,0],B:[5,0]},reads,
      _getState(p){reads.push([...p]);return states[p[0]];},_getPlayerStates(p){return p==='A'?{node:1,line:2}:{node:3,line:4};}};
  };
  for(const [name,unknown]of[['number',99],['undefined',undefined],['inactive-player',5],['null',null],['string','1']]){
    const e=graph(unknown),expected=original.multiplayerMetrics(e);e.reads.length=0;
    assert.deepEqual(expected,{A:{nodes:1,coverage:2,reach:4,frontier:1},B:{nodes:1,coverage:2,reach:4,frontier:1}});
    assert.deepEqual(helper.multiplayerMetricsLoopV1(e),expected);assert.deepEqual(e.reads,e.validPositions);
    record('unknown-'+name+'-component-frontier-and-native-read-order');
  }
  for(const [name,options]of[['isolated',{isolated:true}],['occupied',{occupied:true}],['resigned',{resigned:true}]]){
    const e=graph(99,options),expected=original.multiplayerMetrics(e);e.reads.length=0;
    assert.deepEqual(helper.multiplayerMetricsLoopV1(e),expected);assert.deepEqual(e.reads,e.validPositions);
    if(options.isolated||options.resigned)assert.deepEqual(expected,{A:{nodes:1,coverage:2,reach:4,frontier:1},B:{nodes:1,coverage:2,reach:4,frontier:1}});
    if(options.occupied)for(const m of Object.values(expected)){assert.equal(m.reach,m.coverage);assert.equal(m.frontier,0);}
    if(options.resigned){const f=original.multiplayerMoveFeatures(e,'A',[2,0],expected,expected,4);
      assert.equal(f[3],expected.A.nodes/e.validPositions.length);assert.equal(f[6],0);assert.equal(f[10],0);
      assert.deepEqual(candidate.multiplayerMoveFeatures(e,'A',[2,0],expected,helper.multiplayerMetricsLoopV1(e),4),f);}
    record('metric-'+name+'-semantics');
  }
  const fixtureBytes=await readFile(resolve(ROOT,FIXTURE));assert.equal(sha(fixtureBytes),FIXTURE_SHA);
  const fixtures=JSON.parse(fixtureBytes);assert.equal(fixtures.length,12);
  assert.deepEqual([...new Set(fixtures.map(row=>row.state.playerCount))].sort(),[3,4,5,6]);
  for(const row of fixtures){const e=restore(row.state);compareMetrics(e,'real fixture metrics');const compared=compareEnumeration(e,'real fixture enumeration');
    record(`p${e.playerCount}-t${e.turnCount}-complete-enumeration`,{candidates:compared.count,diagnostics:compared.diagnostics});}
  for(const row of fixtures.filter(row=>row.state.turnCount===128)){
    const source=restore(row.state),players=source.playerCount,legal=original.fastPolicyCandidates(source);assert(legal.length);
    const superko=restore(row.state),capture=original.isolatedSearchEngine(superko),hashOriginal=capture._computeStateHash;
    const descriptor=Object.getOwnPropertyDescriptor(capture,'_computeStateHash');let forbidden;
    capture._computeStateHash=function(...args){const value=hashOriginal.apply(this,args);assert.equal(forbidden,undefined);forbidden=value;return value;};
    try{assert(capture._evaluateMove(legal[0].point,capture.currentPlayer).legal);}finally{if(descriptor)Object.defineProperty(capture,'_computeStateHash',descriptor);else delete capture._computeStateHash;}
    assert.equal(typeof forbidden,'string');superko.historyHashes.add(forbidden);
    assert.equal(candidate.isolatedSearchEngine(superko)._evaluateMove(legal[0].point).reason,'SUPERKO_VIOLATION');
    const ko=compareEnumeration(superko,'complete full-history rejection');assert.equal(ko.count,legal.length-1);
    record(`p${players}-full-history-superko`,{candidates:ko.count});
    const resigned=restore(row.state),other=resigned.activePlayers.find(p=>p!==resigned.currentPlayer);
    assert(resigned.resignPlayer(other).success);assert(resigned.resignedPlayers.has(other));assert(!resigned.gameOver);
    compareMetrics(resigned,'physical resigned metrics');const resignedValues=compareEnumeration(resigned,'native resigned position');
    record(`p${players}-native-resignation-physical-and-feature-semantics`,{candidates:resignedValues.count});
    for(const [index,module]of[original,candidate].entries())for(const where of['features','before','visit']){
      const e=module.isolatedSearchEngine(source),before=snapshot(e),hash=e._computeStateHash,marker=new Error('injected-'+where);let visits=0;
      const options=where==='features'?{featureReader(){throw marker;}}:where==='before'?{beforeCandidate(){if(++visits===2)throw marker;}}:{};
      assert.throws(()=>module.visitPolicyCandidates(e,e.currentPlayer,()=>{if(where==='visit')throw marker;},options),error=>error===marker);
      assert.equal(snapshot(e),before);assert.equal(e._computeStateHash,hash);
    }
    record(`p${players}-all-exception-paths-restore-native-state-and-hash-method`);
  }
  const scrub=value=>Array.isArray(value)?value.map(scrub):value&&typeof value==='object'
    ?Object.fromEntries(Object.entries(value).filter(([name])=>!['elapsedMs','fallbackMs','rootPreparationMs'].includes(name)).map(([name,item])=>[name,scrub(item)])):value;
  for(const players of[3,4,5,6]){
    const source=create(players);for(let i=0;i<2;i++)assert(source.playMove(source.getLegalMoves()[0].point).success);
    const policy=JSON.parse(await readFile(resolve(ROOT,`web/web前端/assets/research-ai/${players===3?'three':'hex'}-player-policy-v1.json`)));
    const before=snapshot(source),options={basePolicy:policy,responsePolicies:[policy],timeMs:Infinity,nodeBudget:2000,
      rolloutPlies:[12,24],publishCompletedComparisons:true,traceComparisons:true};
    const a=new OriginalHard(options),b=new CandidateHard(options),first=a.getTopMoves(source,source.currentPlayer,1000),second=b.getTopMoves(source,source.currentPlayer,1000);
    assert.deepEqual(second,first);assert.deepEqual(scrub(b.lastSearch),scrub(a.lastSearch));assert.equal(snapshot(source),before);
    assert(a.lastSearch.completedRootComparisons>0);hardComparisons+=a.lastSearch.completedRootComparisons;
    assert.equal(a.lastSearch.anytimePhases.reduce((sum,phase)=>sum+phase.comparisons.length,0),a.lastSearch.completedRootComparisons);
    const af=new OriginalFallback(policy),bf=new CandidateFallback(policy);
    assert.deepEqual(bf.getTopMoves(source,source.currentPlayer,1000),af.getTopMoves(source,source.currentPlayer,1000));
    assert.deepEqual(bf.fullRanking,af.fullRanking);assert.deepEqual(scrub(bf.lastSearch),scrub(af.lastSearch));assert.equal(snapshot(source),before);
    record(`p${players}-hard-fixed-work-all-root-comparisons-and-final-ranking`,{
      comparisons:a.lastSearch.completedRootComparisons,completedPhases:a.lastSearch.completedPhases,
      raw:{baselineMoves:first,candidateMoves:second,baselineSearch:a.lastSearch,candidateSearch:b.lastSearch,
        baselineFallback:af.fullRanking,candidateFallback:bf.fullRanking}});
  }
  parentPort.postMessage({kind:'DONE',summary:{checks,candidateVectors,hardComparisons}});
}
if(!isMainThread){try{await verify();}catch(error){parentPort.postMessage({kind:'FAIL',error:{message:error.message,stack:error.stack}});}}
else{
  assert(process.argv[2]&&process.argv[3],'Fresh correctness receipt and raw directory required');
  await bounded(import.meta.url,{output:resolve(process.argv[2]),rawDir:resolve(process.argv[3]),
    schema:'lifeline-metrics-loop-correctness-v1',successStatus:'PASS_METRICS_LOOP_CORRECTNESS',timeoutMs:110000,
    extra:{predeclaredPerformanceGate:GATE,limits:['Exact current metrics/search/fixed-work equivalence only; no latency or strength result.',
      'No prior dense-metrics suite, training numerics or arena is rerun.']},
    evaluate:report=>report.workerSummary?.checks===report.rows.length&&report.workerSummary.hardComparisons>0});
}
