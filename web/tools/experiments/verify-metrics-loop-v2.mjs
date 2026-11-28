import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { ROOT,FIXTURE,FIXTURE_SHA,GATE,sha,stable,bounded,verifyManifest,restoreSerialized,readPreparedFixtures } from './metrics-loop-v2-verification-common.mjs';

async function verify(){
  const [{GameEngine},{saveState,restoreState},protocol,original,candidate,helper,
    {MultiplayerRolloutAI:OriginalHard},{MultiplayerRolloutAI:CandidateHard},
    {HardDeadlineFallbackV2:OriginalFallback},{HardDeadlineFallbackV2:CandidateFallback}]=await Promise.all([
    import('../../web前端/GameEngine.js'),import('../../web前端/AIEngine.js'),import('../../web前端/AIStateProtocol.js'),
    import('../../web前端/MultiplayerSearch.js'),import('./MultiplayerMetricsLoopSearchV2.generated.mjs'),
    import('./MultiplayerMetricsLoopV2.mjs'),import('../../web前端/MultiplayerHardRollout.js'),
    import('./MultiplayerMetricsLoopHardRolloutV2.generated.mjs'),import('../../web前端/MultiplayerHardFallback.js'),
    import('./MultiplayerMetricsLoopHardFallbackV2.generated.mjs')]);
  let checks=0,candidateVectors=0,hardComparisons=0,terminalComparisons=0;
  const record=(name,details={})=>{checks++;parentPort.postMessage({kind:'CASE',row:{name,pass:true,...details}});};
  await verifyManifest();record('exact-generated-source-and-unchanged-feature-formula');
  const snapshot=e=>stable({rule:protocol.serializeEngineState(e),saved:saveState(e)});
  const restore=state=>restoreSerialized(GameEngine,restoreState,protocol,state);
  const create=(players,rulesVersion)=>{const e=new GameEngine({playerCount:players,gridSize:5,rulesVersion,deferTerritoryUpdates:true});e._isReplayingBatch=true;return e;};
  const compareMetrics=(engine,label)=>{const before=snapshot(engine),expected=original.multiplayerMetrics(engine);
    assert.deepEqual(helper.multiplayerMetricsLoopV2(engine),expected,label);assert.deepEqual(candidate.multiplayerMetrics(engine),expected,label);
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
    assert.deepEqual(helper.multiplayerMetricsLoopV2(e),expected);assert.deepEqual(e.reads,e.validPositions);
    record('unknown-'+name+'-component-frontier-and-native-read-order');
  }
  for(const [name,options]of[['isolated',{isolated:true}],['occupied',{occupied:true}],['resigned',{resigned:true}]]){
    const e=graph(99,options),expected=original.multiplayerMetrics(e);e.reads.length=0;
    assert.deepEqual(helper.multiplayerMetricsLoopV2(e),expected);assert.deepEqual(e.reads,e.validPositions);
    if(options.isolated||options.resigned)assert.deepEqual(expected,{A:{nodes:1,coverage:2,reach:4,frontier:1},B:{nodes:1,coverage:2,reach:4,frontier:1}});
    if(options.occupied)for(const m of Object.values(expected)){assert.equal(m.reach,m.coverage);assert.equal(m.frontier,0);}
    if(options.resigned){const f=original.multiplayerMoveFeatures(e,'A',[2,0],expected,expected,4);
      assert.equal(f[3],expected.A.nodes/e.validPositions.length);assert.equal(f[6],0);assert.equal(f[10],0);
      assert.deepEqual(candidate.multiplayerMoveFeatures(e,'A',[2,0],expected,helper.multiplayerMetricsLoopV2(e),4),f);}
    record('metric-'+name+'-semantics');
  }
  const fixtureBytes=await readFile(resolve(ROOT,FIXTURE));assert.equal(sha(fixtureBytes),FIXTURE_SHA);
  const oldFixtures=JSON.parse(fixtureBytes);assert.equal(oldFixtures.length,12);
  assert(oldFixtures.every(row=>row.state.rulesVersion==='territory-v2'));
  const prepared=await readPreparedFixtures(workerData.fixtureReceipt);
  const fixtures=[...oldFixtures,...prepared.fixtures];assert.equal(fixtures.length,24);
  assert.deepEqual([...new Set(fixtures.map(row=>row.state.playerCount))].sort(),[3,4,5,6]);
  for(const row of fixtures){const e=restore(row.state);compareMetrics(e,'real fixture metrics');const compared=compareEnumeration(e,'real fixture enumeration');
    record(`${e.rulesVersion}-p${e.playerCount}-t${e.turnCount}-complete-enumeration`,{candidates:compared.count,diagnostics:compared.diagnostics});}
  for(const row of fixtures.filter(row=>row.state.turnCount===128)){
    const source=restore(row.state),players=source.playerCount,legal=original.fastPolicyCandidates(source);assert(legal.length);
    const superko=restore(row.state),capture=original.isolatedSearchEngine(superko),hashOriginal=capture._computeStateHash;
    const descriptor=Object.getOwnPropertyDescriptor(capture,'_computeStateHash');let forbidden;
    capture._computeStateHash=function(...args){const value=hashOriginal.apply(this,args);assert.equal(forbidden,undefined);forbidden=value;return value;};
    try{assert(capture._evaluateMove(legal[0].point,capture.currentPlayer).legal);}finally{if(descriptor)Object.defineProperty(capture,'_computeStateHash',descriptor);else delete capture._computeStateHash;}
    assert.equal(typeof forbidden,'string');superko.historyHashes.add(forbidden);
    assert.equal(candidate.isolatedSearchEngine(superko)._evaluateMove(legal[0].point).reason,'SUPERKO_VIOLATION');
    const ko=compareEnumeration(superko,'complete full-history rejection');assert.equal(ko.count,legal.length-1);
    record(`${source.rulesVersion}-p${players}-full-history-superko`,{candidates:ko.count});
    const resigned=restore(row.state),other=resigned.activePlayers.find(p=>p!==resigned.currentPlayer);
    assert(resigned.resignPlayer(other).success);assert(resigned.resignedPlayers.has(other));assert(!resigned.gameOver);
    compareMetrics(resigned,'physical resigned metrics');const resignedValues=compareEnumeration(resigned,'native resigned position');
    record(`${source.rulesVersion}-p${players}-native-resignation-physical-and-feature-semantics`,{candidates:resignedValues.count});
    for(const [index,module]of[original,candidate].entries())for(const where of['features','before','visit']){
      const e=module.isolatedSearchEngine(source),before=snapshot(e),hash=e._computeStateHash,marker=new Error('injected-'+where);let visits=0;
      const options=where==='features'?{featureReader(){throw marker;}}:where==='before'?{beforeCandidate(){if(++visits===2)throw marker;}}:{};
      assert.throws(()=>module.visitPolicyCandidates(e,e.currentPlayer,()=>{if(where==='visit')throw marker;},options),error=>error===marker);
      assert.equal(snapshot(e),before);assert.equal(e._computeStateHash,hash);
    }
    record(`${source.rulesVersion}-p${players}-all-exception-paths-restore-native-state-and-hash-method`);
  }
  const scrub=value=>Array.isArray(value)?value.map(scrub):value&&typeof value==='object'
    ?Object.fromEntries(Object.entries(value).filter(([name])=>!['elapsedMs','fallbackMs','rootPreparationMs'].includes(name)).map(([name,item])=>[name,scrub(item)])):value;
  for(const rulesVersion of['territory-v2','territory-v3'])for(const players of[3,4,5,6])for(const lineage of(players===3?['linear','v4']:['linear'])){
    const source=create(players,rulesVersion);for(let i=0;i<2;i++)assert(source.playMove(source.getLegalMoves()[0].point).success);
    const policyName=lineage==='v4'?'three-player-search-v4-round12':`${players===3?'three':'hex'}-player-policy-v1`;
    const policy=JSON.parse(await readFile(resolve(ROOT,`web/web前端/assets/research-ai/${policyName}.json`)));
    const before=snapshot(source),af=new OriginalFallback(policy,{searchV4:lineage==='v4'}),bf=new CandidateFallback(policy,{searchV4:lineage==='v4'});
    const baselineFallback=af.getTopMoves(source,source.currentPlayer,1000),candidateFallback=bf.getTopMoves(source,source.currentPlayer,1000);
    assert(baselineFallback.length>0);assert.deepEqual(candidateFallback,baselineFallback);
    assert.deepEqual(bf.fullRanking,af.fullRanking);assert.deepEqual(scrub(bf.lastSearch),scrub(af.lastSearch));assert.equal(snapshot(source),before);
    const options={basePolicy:policy,responsePolicies:[policy],timeMs:Infinity,nodeBudget:2000,
      rolloutPlies:[12,24],publishCompletedComparisons:true,traceComparisons:true};
    const a=new OriginalHard({...options,...(lineage==='v4'?{fallbackPolicy:{getTopMoves:()=>structuredClone(baselineFallback)}}:{})});
    const b=new CandidateHard({...options,...(lineage==='v4'?{fallbackPolicy:{getTopMoves:()=>structuredClone(candidateFallback)}}:{})});
    const first=a.getTopMoves(source,source.currentPlayer,1000),second=b.getTopMoves(source,source.currentPlayer,1000);
    assert(first.length>0);
    assert.deepEqual(second,first);assert.deepEqual(scrub(b.lastSearch),scrub(a.lastSearch));assert.equal(snapshot(source),before);
    assert(a.lastSearch.completedRootComparisons>0);hardComparisons+=a.lastSearch.completedRootComparisons;
    assert.equal(a.lastSearch.anytimePhases.reduce((sum,phase)=>sum+phase.comparisons.length,0),a.lastSearch.completedRootComparisons);
    record(`${rulesVersion}-p${players}-${lineage}-hard-fixed-work-all-root-comparisons-and-final-ranking`,{
      comparisons:a.lastSearch.completedRootComparisons,completedPhases:a.lastSearch.completedPhases,
      raw:{baselineMoves:first,candidateMoves:second,baselineSearch:a.lastSearch,candidateSearch:b.lastSearch,
        baselineFallback,candidateFallback}});
  }
  // A real PASS root reaches a native terminal during search. Starting from an
  // open move makes V3 areas differ from V2; terminal-entry [] guards are not
  // accepted as scoring coverage. All setup actions use the native engine.
  for(const rulesVersion of['territory-v2','territory-v3'])for(const players of[3,4,5,6]){
    const source=create(players,rulesVersion),mover=source.currentPlayer;
    assert(source.playMove(source.getLegalMoves()[0].point).success);
    for(let index=0;index<players-1;index++)assert(source.skipTurn().success);
    assert(!source.gameOver);assert.equal(source.currentPlayer,mover);
    const before=snapshot(source),terminal=original.isolatedSearchEngine(source);
    assert(terminal.skipTurn().success);assert(terminal.gameOver);terminal._updateTerritories();
    const areas=Object.fromEntries(terminal.activePlayers.map(p=>[p,terminal.getScoreboard()[p].area]));
    const maximum=Math.max(...Object.values(areas)),winners=terminal.activePlayers.filter(p=>areas[p]===maximum);
    const expected={score:winners.includes(mover)?1/winners.length:0,
      margin:(areas[mover]-Math.max(...terminal.activePlayers.filter(p=>p!==mover).map(p=>areas[p])))/terminal.validPositions.length};
    if(rulesVersion==='territory-v3'){assert(areas[mover]>1);assert.equal(terminal.getWinner(),mover);}
    else{assert(Object.values(areas).every(area=>area===0));assert.equal(terminal.getWinner(),'DRAW');}
    const policy=JSON.parse(await readFile(resolve(ROOT,`web/web前端/assets/research-ai/${players===3?'three':'hex'}-player-policy-v1.json`)));
    const options={basePolicy:policy,responsePolicies:[policy],timeMs:Infinity,nodeBudget:2000,rolloutPlies:[0],
      publishCompletedComparisons:true,traceComparisons:true};
    const a=new OriginalHard(options),b=new CandidateHard(options);
    const first=a.getTopMoves(source,mover,1000),second=b.getTopMoves(source,mover,1000);
    assert.deepEqual(second,first);assert.deepEqual(scrub(b.lastSearch),scrub(a.lastSearch));assert.equal(snapshot(source),before);
    const pass=first.find(move=>move.point===null);assert(pass,'PASS terminal root was not evaluated');
    assert.equal(pass.score,expected.score);assert.equal(pass.margin,expected.margin);assert(a.lastSearch.terminalLeaves>0);
    terminalComparisons+=a.lastSearch.terminalLeaves;
    // Serialized late/terminal states must carry an invalidated cache until
    // native scoring, then agree on areas/winner. Resignation excludes the
    // resigned players from winner selection without deleting physical cells.
    const restored=restore(protocol.serializeEngineState(terminal));assert.equal(restored.getWinner(),terminal.getWinner());
    assert.deepEqual(restored.getScoreboard(),terminal.getScoreboard());
    const resigned=create(players,rulesVersion);assert(resigned.playMove(resigned.getLegalMoves()[0].point).success);
    for(const player of resigned.activePlayers.filter(p=>p!==mover))assert(resigned.resignPlayer(player).success);
    assert(resigned.gameOver);assert.equal(resigned.getWinner(),mover);
    const resumed=restore(protocol.serializeEngineState(resigned));assert.equal(resumed.getWinner(),mover);
    assert.deepEqual(resumed.getScoreboard(),resigned.getScoreboard());
    record(`${rulesVersion}-p${players}-native-pass-terminal-area-winner-resignation-and-restore`,{
      areas,winner:terminal.getWinner(),expected,terminalLeaves:a.lastSearch.terminalLeaves,
      raw:{baselineMoves:first,candidateMoves:second,baselineSearch:a.lastSearch,candidateSearch:b.lastSearch}});
  }
  parentPort.postMessage({kind:'DONE',summary:{checks,candidateVectors,hardComparisons,terminalComparisons,
    nativeV3FixtureRef:prepared.ref,lateFixturesPerRule:12,hardCases:10,terminalCases:8}});
}
if(!isMainThread){try{await verify();}catch(error){parentPort.postMessage({kind:'FAIL',error:{message:error.message,stack:error.stack}});}}
else{
  assert(process.argv[2]&&process.argv[3]&&process.argv[4],'Prepared V3 fixture receipt, fresh correctness receipt and raw directory required');
  const fixtureReceipt=resolve(process.argv[2]);
  await bounded(import.meta.url,{output:resolve(process.argv[3]),rawDir:resolve(process.argv[4]),workerData:{fixtureReceipt},
    schema:'lifeline-metrics-loop-correctness-v2',successStatus:'PASS_METRICS_LOOP_CORRECTNESS',timeoutMs:110000,
    extra:{predeclaredPerformanceGate:GATE,limits:['Exact current metrics/search/fixed-work equivalence only; no latency or strength result.',
      'No prior dense-metrics suite, training numerics or arena is rerun.']},
    evaluate:report=>report.workerSummary?.checks===report.rows.length&&report.workerSummary.hardComparisons>0
      &&report.workerSummary.terminalComparisons>0&&report.workerSummary.hardCases===10&&report.workerSummary.terminalCases===8});
}
