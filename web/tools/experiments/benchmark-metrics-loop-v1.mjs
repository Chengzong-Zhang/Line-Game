// One predeclared paired full-policy enumeration comparison after correctness.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isMainThread,parentPort } from 'node:worker_threads';
import { ROOT,FIXTURE,FIXTURE_SHA,GATE,sha,stable,median,hashes,bounded } from './metrics-loop-v1-verification-common.mjs';
async function compare(){
  const [{GameEngine},{saveState,restoreState},protocol,baseline,candidate]=await Promise.all([
    import('../../web前端/GameEngine.js'),import('../../web前端/AIEngine.js'),import('../../web前端/AIStateProtocol.js'),
    import('../../web前端/MultiplayerSearch.js'),import('./MultiplayerMetricsLoopSearchV1.generated.mjs')]);
  const bytes=await readFile(resolve(ROOT,FIXTURE));assert.equal(sha(bytes),FIXTURE_SHA);
  const fixtures=JSON.parse(bytes).filter(row=>row.state.turnCount===128);assert.deepEqual(fixtures.map(row=>row.state.playerCount).sort(),[3,4,5,6]);
  const rows=[];
  for(const row of fixtures){
    const state=row.state,source=new GameEngine({...state,deferTerritoryUpdates:true});restoreState(source,{...state,grid:new Map(state.gridEntries),
      edges:protocol.deserializeEngineEdges(state,source.activePlayers),historyHashes:new Set(state.historyHashes),resignedPlayers:new Set(state.resignedPlayers??[]),cachedTerritories:source.cachedTerritories});
    source._isReplayingBatch=true;assert.equal(source.gridSize,15);assert.equal(source.turnCount,128);
    const sourceBefore=stable(saveState(source)),modules={baseline,candidate},engines={baseline:baseline.isolatedSearchEngine(source),candidate:candidate.isolatedSearchEngine(source)};
    const snapshots=Object.fromEntries(Object.entries(engines).map(([name,e])=>[name,stable(saveState(e))]));let expected;
    const measure=name=>{const engine=engines[name],values=[],started=performance.now();
      modules[name].visitPolicyCandidates(engine,engine.currentPlayer,value=>values.push(value));
      const ms=performance.now()-started;assert(ms>0);if(expected)assert.deepEqual(values,expected);else expected=values;
      assert.equal(stable(saveState(engine)),snapshots[name]);assert.equal(stable(saveState(source)),sourceBefore);return ms;};
    const initialOrder=source.playerCount%2?['baseline','candidate']:['candidate','baseline'];
    const initial=Object.fromEntries(initialOrder.map(name=>[name,measure(name)])),pairs=[];
    for(let repeat=0;repeat<GATE.pairsPerPlayer;repeat++){
      const order=(repeat+source.playerCount)%2?['candidate','baseline']:['baseline','candidate'];
      const values=Object.fromEntries(order.map(name=>[name,measure(name)]));pairs.push({repeat,order,...values,baselineOverCandidate:values.baseline/values.candidate});
    }
    const ratio=median(pairs.map(pair=>pair.baselineOverCandidate));
    const result={name:`p${source.playerCount}-s15-t128-paired-full-enumeration`,players:source.playerCount,gridSize:15,turnCount:128,
      candidates:expected.length,initialOrder,initial,pairs,medianBaselineOverCandidate:ratio,
      baselineMedianMs:median(pairs.map(pair=>pair.baseline)),candidateMedianMs:median(pairs.map(pair=>pair.candidate)),
      fasterPairs:pairs.filter(pair=>pair.baselineOverCandidate>1).length,nonRegressionPass:ratio>=GATE.eachPlayerMedianBaselineOverCandidateAtLeast,
      completeCandidatesAnd16FeaturesUnchanged:true,sourceAndEngineStateUnchanged:true};rows.push(result);parentPort.postMessage({kind:'CASE',row:result});
  }
  const hexRatios=rows.filter(row=>row.players>=4).flatMap(row=>row.pairs.map(pair=>pair.baselineOverCandidate));assert.equal(hexRatios.length,21);
  const overallHexMedianBaselineOverCandidate=median(hexRatios),allPlayerCountsNonRegressing=rows.every(row=>row.nonRegressionPass);
  parentPort.postMessage({kind:'DONE',summary:{overallHexMedianBaselineOverCandidate,allPlayerCountsNonRegressing,
    overallPass:overallHexMedianBaselineOverCandidate>=GATE.overallHexMedianBaselineOverCandidateAtLeast&&allPlayerCountsNonRegressing,
    hexPairCount:hexRatios.length,totalPairCount:28}});
}
if(!isMainThread){try{await compare();}catch(error){parentPort.postMessage({kind:'FAIL',error:{message:error.message,stack:error.stack}});}}
else{
  assert(process.argv[2]&&process.argv[3]&&process.argv[4],'Correctness receipt, fresh performance receipt and raw directory required');
  const proofPath=resolve(process.argv[2]),bytes=await readFile(proofPath),proof=JSON.parse(bytes);
  assert.equal(proof.schema,'lifeline-metrics-loop-correctness-v1');assert.equal(proof.status,'PASS_METRICS_LOOP_CORRECTNESS');
  assert.equal(proof.sourcesUnchanged,true);assert.equal(proof.workerTerminated,true);assert.deepEqual(proof.predeclaredPerformanceGate,GATE);
  assert.deepEqual(await hashes(),proof.sourceHashes,'Correctness source identities changed');
  await bounded(import.meta.url,{output:resolve(process.argv[3]),rawDir:resolve(process.argv[4]),
    schema:'lifeline-metrics-loop-paired-enumeration-v1',successStatus:'PASS_METRICS_LOOP_PAIRED_GATE',timeoutMs:50000,
    extra:{correctnessRef:{path:proofPath,sha256:sha(bytes)},predeclaredPerformanceGate:GATE,
      limits:['Complete policy enumeration timing, including lazy geometry-cache work during the initial pass; engine construction is excluded equally.',
        'Each implementation runs one initial pass, followed by exactly seven alternating pairs at each fixed state.',
        'One new narrow loop experiment on the current EdgeGeometry baseline; earlier DenseMetrics/DeltaEdge/Restore gates and failures remain unchanged.',
        'No selective player-count adoption, repeated timing, full-game strength or universal-latency claim.']},
    evaluate:report=>report.rows.length===4&&report.workerSummary?.overallPass===true});
}
