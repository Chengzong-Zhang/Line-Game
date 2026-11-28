// One bounded success-path potential screen. No search, training or product patch.
import assert from 'node:assert/strict';
import { readFile,writeFile,appendFile,mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker,isMainThread,parentPort,workerData } from 'node:worker_threads';
const ROOT=fileURLToPath(new URL('../../../',import.meta.url)), MAX_MS=20000;
const HARNESS='web/tools/experiments/diagnose-native-commit-probe-v3-v1.mjs';
const PROTOCOL='docs/verification/multiplayer-20261022/native-commit-probe-v3-v1-protocol.md';
const GATE=Object.freeze({pairs:9,repeatsPerPlayer:3,overallMedianSavedMsAtLeast:5,eachPlayerMedianSavedMsAtLeast:0});
const FIXED={
  'web/web前端/GameEngine.js':'3351258b794ec9af4c09579eeb8be127900e7a7da07ed030c15aac19e4e46627',
  'web/web前端/AIStateProtocol.js':'bd82e144304f429b354d7d7a722f1a691b7902a6e6e418f3739342191b5291a2',
  'web/web前端/GameController.js':'914a0898c7f5b590407e09d395f25b1999c36fd6a2c5edbaab879ac6742a22e5',
  'web/web前端/OnlineApp.js':'783e1c93918b607a9a489d6cf8e6b133eef0e8c17e7780f86a09b99cbd150080',
  'docs/verification/multiplayer-20261022/metrics-loop-v3-fixtures-v2-r1.json':'759cae5fd80ec0fba3224b5924aa586d77c4c44c4fc7fe98942733b7d8703d53',
  'docs/verification/multiplayer-20261022/policy-enumeration-current-v1-r1.json':'f5732173ca01e23c7696b61544ff5f285aef0dc0d87e6c1c3cc4c8ac563ed71c',
};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const stable=value=>JSON.stringify(value,(_,v)=>v instanceof Map||v instanceof Set?[...v]:v);
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
async function checkFiles(expected){for(const [name,digest]of Object.entries(expected))assert.equal(sha(await readFile(resolve(ROOT,name))),digest,`Source/input drift: ${name}`);}
async function inputs(){
  const hashes={...FIXED};await checkFiles(hashes);
  for(const name of[HARNESS,PROTOCOL])hashes[name]=sha(await readFile(resolve(ROOT,name)));
  const load=async name=>JSON.parse(await readFile(resolve(ROOT,name)));
  const proof=await load(Object.keys(FIXED)[4]),attribution=await load(Object.keys(FIXED)[5]);
  assert.equal(proof.status,'PASS_NATIVE_V3_FIXTURES');assert(proof.sourcesUnchanged&&proof.workerTerminated);
  assert.equal(attribution.status,'PASS_CURRENT_POLICY_ATTRIBUTION');const fixtures=[];
  for(const players of[4,5,6]){
    const ref=proof.rows.find(row=>row.players===players).rawRef,old=attribution.rows.find(row=>row.players===players);
    for(const entry of[ref,old.rawRef]){hashes[entry.path]=entry.sha256;await checkFiles({[entry.path]:entry.sha256});}
    const fixture=(await load(ref.path)).find(row=>row.state.turnCount===128), candidates=await load(old.rawRef.path);
    assert.equal(fixture.state.rulesVersion,'territory-v3');assert.equal(fixture.state.gridSize,15);
    assert.equal(fixture.sourceStateSha256,old.fixtureStateSha256,'Different physical/history fixture provenance');
    assert.equal(fixture.provenance,'native-v3-replay-of-frozen-v2-actions');
    const point=candidates.expected[0].point;assert.deepEqual(point,({4:[16,0],5:[25,14],6:[22,8]})[players]);
    fixtures.push({state:fixture.state,point,fixtureSha256:sha(stable(fixture.state)),actionRef:old.rawRef,fixtureRef:ref});
  }return {hashes,fixtures};
}
async function observe(){
  await checkFiles(workerData.hashes);
  const [{GameEngine},{serializeEngineState,deserializeEngineEdges}]=await Promise.all([
    import('../../web前端/GameEngine.js'),import('../../web前端/AIStateProtocol.js')]);
  const view=e=>stable({state:serializeEngineState(e),territoryStateRevision:e._territoryStateRevision,
    territoryCacheRevision:e._territoryCacheRevision,cachedTerritories:e.cachedTerritories,snapshotLegalCache:e._snapshotLegalCache??null,
    moveProbeUndo:e._moveProbeUndo??null,isReplayingBatch:e._isReplayingBatch,deferTerritoryUpdates:e.deferTerritoryUpdates});
  const create=(state,replay=null)=>{const e=new GameEngine({...state,deferTerritoryUpdates:true});
    e._restoreReplayState(replay??{...state,grid:new Map(state.gridEntries),edges:deserializeEngineEdges(state,e.activePlayers),
      historyHashes:new Set(state.historyHashes),resignedPlayers:new Set(state.resignedPlayers),
      territoryStateRevision:state.positionRevision,territoryCacheRevision:-1,cachedTerritories:e.cachedTerritories});
    assert.deepEqual(serializeEngineState(e),state);assert.equal(e._isReplayingBatch,false);
    assert.equal(e.hasPendingTerritoryUpdate(),replay===null);assert.equal(e._snapshotLegalCache,undefined);return e;};
  for(const fixture of workerData.fixtures){
    const {state,point}=fixture,rootStarted=performance.now(),preflight=create(state);
    parentPort.postMessage({kind:'PROGRESS',stage:'native-root-territory-scoring',players:state.playerCount});
    const scoreStarted=performance.now();preflight._updateTerritories();const nativeRootScoringMs=performance.now()-scoreStarted;
    assert(!preflight.hasPendingTerritoryUpdate());const before=view(preflight);
    assert(preflight._evaluateMove(point,preflight.currentPlayer).legal);assert.equal(view(preflight),before,'Probe changed complete observed state');
    const replay=preflight._captureReplayState(),rootPreparationMs=performance.now()-rootStarted;
    const rootTerritories=Object.fromEntries(Object.entries(replay.cachedTerritories).map(([p,row])=>[p,{area:row.area,polygonVertices:row.polygon?.length??0}]));
    const preparation={players:state.playerCount,nativeRootScoringMs,rootPreparationMs,rootTerritories,rootStateSha256:sha(before)};
    parentPort.postMessage({kind:'PROGRESS',stage:'paired-commit-measurement',...preparation});
    for(let repeat=0;repeat<3;repeat++){
      const engines={A:create(state,replay),B:create(state,replay)},initial=view(engines.A);assert.equal(view(engines.B),initial);
      const order=(repeat+state.playerCount)%2?['B','A']:['A','B'],values={},outcomes={},states={};
      for(const side of order){
        const e=engines[side],started=performance.now();
        const prerequisite=side==='A'?e._evaluateMove(point,e.currentPlayer):e._captureReplayState();
        const split=performance.now(),result=e.playMove(point),finished=performance.now();
        if(side==='A')assert(prerequisite.legal);else assert.equal(prerequisite.historyHashes.size,state.historyHashes.length);
        assert(result.success&&result.snapshot,'Full native successful snapshot required');
        assert.equal(e.turnCount,state.turnCount+1);assert.equal(e.historyHashes.size,state.historyHashes.length+1);
        assert.equal(e._isReplayingBatch,false);values[side]={prerequisiteMs:split-started,commitMs:finished-split,totalMs:finished-started};
        outcomes[side]=stable(result);states[side]=view(e);
      }
      assert.equal(outcomes.A,outcomes.B,'Native snapshots differ');assert.equal(states.A,states.B,'Complete state/history/cache differ');
      parentPort.postMessage({kind:'PAIR',row:{players:state.playerCount,gridSize:15,turnCount:128,point,repeat,order,
        fixtureSha256:fixture.fixtureSha256,...preparation,realRootTerritoryCache:true,
        A:values.A,B:values.B,savedMs:values.A.totalMs-values.B.totalMs,
        isolatedProbeMinusCaptureMs:values.A.prerequisiteMs-values.B.prerequisiteMs,
        probeFractionOfBaselineTotal:values.A.prerequisiteMs/values.A.totalMs,
        probeFractionOfNativeCommit:values.A.prerequisiteMs/values.A.commitMs,
        nativeResultAndRuleDisplayStateEquivalent:true,resultSha256:sha(outcomes.A),stateSha256:sha(states.A)}});
    }
  }parentPort.postMessage({kind:'DONE'});
}
if(!isMainThread){try{await observe();}catch(error){parentPort.postMessage({kind:'FAIL',error:{message:error.message,stack:error.stack}});}}
else{
  const started=performance.now(),output=resolve(process.argv[2]??''),journal=resolve(process.argv[3]??'');
  assert(process.argv[2]&&process.argv[3]&&output!==journal,'Fresh report and local journal paths required');
  assert(!existsSync(output)&&!existsSync(journal),'Existing evidence must not be overwritten');await mkdir(dirname(journal),{recursive:true});
  const report={schema:'lifeline-native-commit-probe-potential-v3-v1',status:'PREFLIGHT',maximumWallMs:MAX_MS,gate:GATE,
    command:[process.execPath,...process.argv.slice(1)],rows:[],productChanged:false,performanceAcceptance:false,strengthClaim:false,
    scope:['Node native-code proxy for the main-thread successful AI move path; not browser end-to-end timing.',
      'A=one native probe+native playMove; B=native captureReplayState+native playMove; both include auto-skip and full returned snapshot.',
      'Fresh engines per side/pair; no warmup, search geometry override, batch mode or trajectory generation.',
      'Root territory caches are computed natively inside the global bound and copied equally to both sides; capture includes actual root polygons.',
      'Rule/display state and snapshot legal cache are compared; pure derived geometry/hash/scratch caches need not be byte-identical.',
      'Only legal successful actions; failure/Superko/exception rollback, stale Worker rejection, rendering and Controller integration are untested.']};
  let bindings,writes=Promise.resolve();const writeErrors=[];
  try{
    const prepared=await inputs();bindings=prepared.hashes;report.sourceAndInputHashes=bindings;
    report.fixtures=prepared.fixtures.map(({state,...rest})=>({players:state.playerCount,...rest}));
    await writeFile(journal,'',{flag:'wx'});const worker=new Worker(new URL(import.meta.url),{workerData:prepared});
    await new Promise(done=>{let settled=false;
      const finish=async(status,error)=>{if(settled)return;settled=true;clearTimeout(timer);report.status=status;if(error)report.error=error;
        report.workerTerminationExitCode=await worker.terminate();report.workerTerminated=true;done();};
      const timer=setTimeout(()=>finish('TIMEOUT'),Math.max(1,MAX_MS-(performance.now()-started)-1500));
      worker.on('message',message=>{if(settled)return;if(message.kind==='PROGRESS'){report.latestProgress=message;
        writes=writes.then(()=>appendFile(journal,JSON.stringify(message)+'\n')).catch(error=>writeErrors.push(error.message));}
        else if(message.kind==='PAIR'){report.rows.push(message.row);
        writes=writes.then(()=>appendFile(journal,JSON.stringify(message.row)+'\n')).catch(error=>writeErrors.push(error.message));}
        else if(message.kind==='DONE')finish('OBSERVATION_COMPLETE');else if(message.kind==='FAIL')finish('FAIL_WORKER',message.error);});
      worker.on('error',error=>finish('FAIL_WORKER',{message:error.message}));worker.on('exit',code=>{if(!settled)finish('EARLY_EXIT',{code});});
    });await writes;assert.equal(writeErrors.length,0,'Incremental journal write failed');await checkFiles(bindings);report.sourcesUnchanged=true;
    if(report.status==='OBSERVATION_COMPLETE'){
      assert.equal(report.rows.length,9);const groups=[4,5,6].map(players=>{const rows=report.rows.filter(row=>row.players===players);assert.equal(rows.length,3);
        return {players,medianSavedMs:median(rows.map(row=>row.savedMs)),medianProbeMs:median(rows.map(row=>row.A.prerequisiteMs)),
          medianCaptureMs:median(rows.map(row=>row.B.prerequisiteMs)),medianBaselineTotalMs:median(rows.map(row=>row.A.totalMs)),
          medianCandidateTotalMs:median(rows.map(row=>row.B.totalMs)),medianProbeFractionOfBaseline:median(rows.map(row=>row.probeFractionOfBaselineTotal))};});
      report.summary={pairs:9,byPlayerCount:groups,overallMedianSavedMs:median(report.rows.map(row=>row.savedMs))};
      report.potentialScreenPass=report.summary.overallMedianSavedMs>=5&&groups.every(row=>row.medianSavedMs>=0);
      report.status=report.potentialScreenPass?'PASS_POTENTIAL_SCREEN_ONLY':'REJECTED_BY_PREDECLARED_POTENTIAL_GATE';
    }
  }catch(error){report.status='FAIL_SOURCE_OR_EVIDENCE';report.error={message:error.message,stack:error.stack};report.sourcesUnchanged=false;}
  report.elapsedMs=performance.now()-started;if(report.elapsedMs>=MAX_MS)report.status='FAIL_OUTER_BOUNDARY';
  if(existsSync(journal))report.journal={path:journal,sha256:sha(await readFile(journal))};
  await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,elapsedMs:report.elapsedMs,summary:report.summary,error:report.error}));
  if(report.status!=='PASS_POTENTIAL_SCREEN_ONLY')process.exitCode=1;
}
