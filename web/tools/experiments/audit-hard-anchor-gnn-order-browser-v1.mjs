// Independent saved-evidence replay. Imports no policy, shim or browser harness.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createReader, sha, writeNew } from '../multiplayer-conditional-io-v2.mjs';

const [rootName,outputName]=process.argv.slice(2);assert(rootName&&outputName,'Explicit run root and fresh audit path required');
const root=resolve(rootName),output=resolve(outputName),reader=createReader(),read=path=>reader.readPath(path),hash=async path=>sha(await readFile(path));
const digest=value=>sha(JSON.stringify(value)),flags={teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true};
const prep=await read(resolve(root,'preparation.json')),identity=digest(prep);
assert.equal(prep.schema,'lifeline-hard-anchor-gnn-order-browser-preparation-v1');assert.equal(prep.modelId,'multiplayer-ultimate-hard-anchor-gnn-order-v1-experiment');
assert.equal(prep.algorithmVersion,'hard-anchor-gnn-order-v1');for(const[name,value]of Object.entries(flags))assert.equal(prep[name],value);
assert.equal(await hash(fileURLToPath(import.meta.url)),prep.auditorTool.sha256);
for(const ref of[...prep.sources,prep.tooling,prep.readerTool,prep.candidateReaderTool,prep.nativeReplayPackageRef,prep.arenaProtocolRef,prep.nativeAuditRef,prep.runtimeProofRef])
  assert.equal(await hash(ref.path),ref.sha256,`Frozen input changed ${ref.path}`);
const source=name=>{const row=prep.sources.find(row=>row.name===name);assert(row,`Missing source ${name}`);return row.path;};
const sourceHashes=Object.fromEntries(prep.sources.map(row=>[row.name,row.sha256]));
assert.equal(sourceHashes['worker-original-bytes'],prep.originalWorkerRef.sha256);
assert.equal(sourceHashes.fixtures,'9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e');
assert.equal(prep.originalFixturesRef.sha256,sourceHashes.fixtures);
const audit=await read(prep.nativeAuditRef.path),runtime=await read(prep.runtimeProofRef.path);
assert.equal(audit.developmentGate.status,'PASS-DEVELOPMENT-SCREEN');assert.equal(audit.identity,prep.experimentIdentity);
assert.deepEqual(audit.candidateIdentity,prep.candidateIdentity);assert.equal(runtime.status,'PASS_HARD_ANCHOR_GNN_ORDER_RUNTIME_V1');assert.equal(runtime.fixture,false);
assert.deepEqual(runtime.candidateIdentity,prep.candidateIdentity);
assert.equal(runtime.algorithmVersion,prep.algorithmVersion);assert.equal(runtime.checks,127);
assert.deepEqual(prep.contract.rolloutPlies,[12,24]);assert.equal(prep.contract.algorithmTimeMs,650);
const budget=await read(resolve(root,'absolute-budget.json')),run=await read(resolve(root,'browser-run.json'));
assert.equal(budget.preparationIdentity,identity);assert.equal(budget.noResumeBudgetExtension,true);
assert(budget.originalDeadlineEpochMs-budget.startedEpochMs<=300000);
assert.equal(run.schema,'lifeline-hard-anchor-gnn-order-browser-run-v1');assert.equal(run.preparationIdentity,identity);
assert.deepEqual(run.candidateIdentity,prep.candidateIdentity);assert.equal(run.allWorkersTerminated,true);
assert(run.serverFinishedEpochMs<=budget.originalDeadlineEpochMs,'Browser measurement exceeded original deadline');
const ready=await read(resolve(root,'ready.json')),hostExit=await read(resolve(root,'host-exit.json')),guardExit=await read(resolve(root,'guard-exit.json'));
assert.equal(ready.preparationIdentity,identity);assert.equal(hostExit.preparationIdentity,identity);
assert.equal(hostExit.pid,ready.pid);assert.equal(guardExit.pid,ready.guardPid);assert.equal(guardExit.hostPid,ready.pid);
assert.equal(guardExit.hostStillAlive,false);assert.equal(hostExit.exitCode,0);assert(hostExit.finishedEpochMs<=budget.originalDeadlineEpochMs);
assert.equal(hostExit.originalDeadlineEpochMs,budget.originalDeadlineEpochMs);assert.equal(guardExit.originalDeadlineEpochMs,budget.originalDeadlineEpochMs);
const {GameEngine}=await import(pathToFileURL(source('frozen/web/web前端/GameEngine.js')));
const {restoreState}=await import(pathToFileURL(source('frozen/web/web前端/AIEngine.js')));
const {serializeEngineState,deserializeEngineEdges}=await import(pathToFileURL(source('frozen/web/web前端/AIStateProtocol.js')));
const restore=state=>{const e=new GameEngine({...state,deferTerritoryUpdates:true});restoreState(e,{...state,grid:new Map(state.gridEntries),
  edges:deserializeEngineEdges(state,e.activePlayers),historyHashes:new Set(state.historyHashes),resignedPlayers:new Set(state.resignedPlayers??[]),cachedTerritories:e.cachedTerritories});e._isReplayingBatch=true;return e;};
const fixtures=JSON.parse(await readFile(source('fixtures')));
const pool=cold=>{
  const cases=[];for(const p of[3,4,5,6])for(const size of[5,9,15]){
    if(cold&&size!==15)continue;cases.push({name:`initial-${p}-${size}`,state:serializeEngineState(new GameEngine({gridSize:size,playerCount:p,rulesVersion:'territory-v2',deferTerritoryUpdates:true}))});}
  for(const row of fixtures.filter(row=>!cold||row.state.turnCount===128))cases.push({name:`complex-${row.state.playerCount}-${row.state.turnCount}`,state:row.state});
  for(const row of fixtures.filter(row=>row.state.turnCount===128)){const e=restore(row.state);for(let i=0;i<e.playerCount-1&&!e.gameOver;i++)assert(e.skipTurn().success);
    if(!e.gameOver)cases.push({name:`terminal-threat-${e.playerCount}-15`,state:serializeEngineState(e)});}
  assert.equal(cases.length,cold?12:28);assert.equal(new Set(cases.map(r=>r.name)).size,cases.length);return cases;
};
const resident=pool(false),cold=pool(true),schedule=[['resident-0','resident',0,resident.slice(0,24)],['resident-1','resident',1,resident.slice(24)],['cold-0','cold',0,cold]];
const rows=[],batchRefs=[];let candidates=0;
const rawDirectories=(await readdir(resolve(root,'reports'),{withFileTypes:true})).filter(row=>row.isDirectory()).map(row=>row.name);
assert(rawDirectories.every(name=>schedule.some(row=>row[0]===name)),'Unexpected repeated or extra batch');
assert.equal(new Set(run.batches.map(row=>row.batchId)).size,run.batches.length,'Repeated batch reference');
assert.deepEqual([...rawDirectories].sort(),run.batches.map(row=>row.batchId).sort(),'Unreferenced attempted batch');
for(const[batchId,mode,batchIndex,expected]of schedule){
  const entry=run.batches.find(row=>row.batchId===batchId);if(!entry)continue;
  assert.equal(await hash(entry.beginRef.path),entry.beginRef.sha256);const begin=await read(entry.beginRef.path);
  assert.equal(begin.preparationIdentity,identity);assert.equal(begin.batchId,batchId);assert.equal(begin.mode,mode);assert.equal(begin.batchIndex,batchIndex);
  assert.deepEqual(begin.plannedCases,expected.map(row=>row.name));assert.deepEqual(begin.sourceHashes,sourceHashes);
  assert(begin.startedEpochMs>=budget.startedEpochMs&&begin.startedEpochMs<budget.originalDeadlineEpochMs);
  assert(entry.stepRefs.length<=expected.length);const ids=new Set();
  const onDisk=(await readdir(dirname(entry.beginRef.path))).filter(name=>/^step-\d{2}\.json$/.test(name));assert.equal(onDisk.length,entry.stepRefs.length,'Unreferenced durable step');
  for(const[index,ref]of entry.stepRefs.entries()){
    assert.equal(await hash(ref.path),ref.sha256);const step=await read(ref.path),row=step.row,state=expected[index].state;
    assert.equal(step.preparationIdentity,identity);assert.equal(step.batchId,batchId);assert.equal(step.index,index);assert.equal(row.case,expected[index].name);
    assert.equal(row.stateIdentity,digest(state));assert.equal(row.playerCount,state.playerCount);assert.equal(row.gridSize,state.gridSize);assert.equal(row.turn,state.turnCount);
    assert.equal(row.requestedTopN,5);assert.equal(row.modelId,prep.modelId);assert(!ids.has(row.requestId));ids.add(row.requestId);
    assert(Number.isFinite(row.elapsedMs)&&row.elapsedMs>=0);assert(row.finishedEpochMs<=budget.originalDeadlineEpochMs);
    assert(row.diagnostic.startedEpochMs>=begin.startedEpochMs);assert.equal(row.diagnostic.requestId,row.requestId);
    assert.equal(typeof row.error==='object'||row.error===null,true);
    const messages=row.diagnostic.messages;
    assert(messages.every((message,i)=>Number.isFinite(message.elapsedMs)&&message.elapsedMs>=0
      &&message.elapsedMs<=row.elapsedMs&&(i===0||message.elapsedMs>=messages[i-1].elapsedMs)),'Invalid message timing arithmetic');
    if(mode==='cold'||index===0)assert.equal(row.diagnostic.workerCreated,true);else assert.equal(row.diagnostic.workerCreated,false);
    if(!row.error){
      assert.equal(row.diagnostic.visibilityStart,'visible');assert.equal(row.diagnostic.visibilityEnd,'visible');
      assert(Array.isArray(row.diagnostic.visibilityChanges));assert(row.diagnostic.visibilityChanges.every(event=>event.state==='visible'
        &&Number.isFinite(event.elapsedMs)&&event.elapsedMs>=0&&event.elapsedMs<=row.elapsedMs),'Request visibility changed');
      assert.deepEqual(row.diagnostic.messages.map(m=>m.type),['READY','RESULT']);assert.equal(row.allCandidatesNativeLegal,true);
      assert(Number.isFinite(row.readyElapsedMs)&&row.readyElapsedMs>=0&&row.readyElapsedMs<=row.elapsedMs);
      assert.equal(row.readyElapsedMs,messages[0].elapsedMs);assert(row.elapsedMs<3000,'Result escaped request timeout');
      assert(Number.isFinite(row.diagnostic.computeSentElapsedMs)&&row.diagnostic.computeSentElapsedMs>=0
        &&row.diagnostic.computeSentElapsedMs<=row.readyElapsedMs,'Missing caller dispatch time');
      assert.equal(row.diagnostic.resultReceivedElapsedMs,messages[1].elapsedMs);
      const result=row.result;assert.equal(result.requestId,row.requestId);assert.equal(result.strategy,'multiplayer');assert.equal(result.modelInfo.id,prep.modelId);
      assert.equal(result.modelInfo.algorithmVersion,prep.algorithmVersion);assert.equal(result.modelInfo.experimentIdentity,prep.experimentIdentity);
      assert.deepEqual(result.modelInfo.candidateIdentity,prep.candidateIdentity);assert.equal(result.modelInfo.admission.persistAsProductChoice,false);
      for(const name of['currentPlayer','positionRevision','rulesVersion'])assert.equal(result[name],state[name]);
      assert.equal(result.searchStats.algorithm,prep.algorithmVersion);assert.equal(result.searchStats.commonBudgetMs,650);
      assert.equal(result.searchStats.learnedFallback,false);assert.equal(result.searchStats.learnedFinalTie,false);
      assert(result.moves.length>0&&result.moves.length<=5);const seen=new Set();
      for(const move of result.moves){const e=restore(state),key=JSON.stringify(move.point);assert(!seen.has(key));seen.add(key);
        assert(move.point===null?move.type==='pass'&&e.skipTurn().success:Array.isArray(move.point)&&move.point.length===2
          &&move.point.every(Number.isInteger)&&e.playMove(move.point).success,'Native candidate replay rejected');candidates++;}
    }else assert.equal(typeof row.error.message,'string');
    rows.push({...row,mode,batchIndex});
  }
  if(entry.finalRef){assert.equal(await hash(entry.finalRef.path),entry.finalRef.sha256);const batch=await read(entry.finalRef.path);
    assert.equal(batch.batchId,batchId);assert.equal(batch.rows,entry.stepRefs.length);assert.equal(batch.expected,expected.length);assert.equal(batch.allWorkersTerminated,true);
    assert.deepEqual(batch.stepRefs,entry.stepRefs);assert.deepEqual(batch.sourceHashes,sourceHashes);assert.deepEqual(batch.endSourceHashes,sourceHashes);
    assert.equal(batch.sourceHashesUnchanged,true);assert(batch.finishedEpochMs<=budget.originalDeadlineEpochMs);assert(batch.elapsedMs<=45000);
    assert.equal(batch.mode,mode);assert.equal(batch.batchIndex,batchIndex);assert.equal(batch.startedEpochMs,begin.startedEpochMs);
    assert.equal(batch.modelId,prep.modelId);assert.deepEqual(batch.candidateIdentity,prep.candidateIdentity);assert.equal(batch.experimentIdentity,prep.experimentIdentity);
    if(batch.complete){assert.equal(batch.rows,expected.length);assert.equal(batch.errors.length,0);}
    batchRefs.push({batchId,...entry.finalRef,complete:batch.complete});
  }
}
const complete=run.complete&&rows.length===40&&rows.every(row=>!row.error)&&batchRefs.length===3&&batchRefs.every(row=>row.complete);
const summarize=group=>{const successes=group.filter(row=>!row.error),times=successes.map(row=>row.elapsedMs).sort((a,b)=>a-b);return{
  attempts:group.length,results:successes.length,errors:group.length-successes.length,p50Ms:times.length?times[Math.floor((times.length-1)*.5)]:null,
  p95Ms:times.length?times[Math.floor((times.length-1)*.95)]:null,maxMs:times.at(-1)??null,atOrAbove1000ms:times.filter(t=>t>=1000).length,
  fallbackOnly:successes.filter(row=>row.result.searchStats.selectedEvaluation==='fallback-only').length,
  zeroCompletedComparisons:successes.filter(row=>!(row.result.searchStats.completedRootComparisons>0)).length,
  completedComparisons:successes.reduce((n,row)=>n+(row.result.searchStats.completedRootComparisons??0),0)};};
const progress=group=>group.map(row=>({case:row.case,mode:row.mode,players:row.playerCount,size:row.gridSize,turn:row.turn,
  requestElapsedMs:row.elapsedMs,readyElapsedMs:row.readyElapsedMs,resultReceivedElapsedMs:row.diagnostic.resultReceivedElapsedMs,
  computeSentElapsedMs:row.diagnostic.computeSentElapsedMs,error:row.error,
  searchElapsedMs:row.result?.searchStats?.elapsedMs??null,fallbackMs:row.result?.searchStats?.fallbackMs??null,
  fallbackComplete:row.result?.searchStats?.fallbackSearch?.completed??null,
  baselineComplete:row.result?.searchStats?.fallbackSearch?.baselineComplete??null,
  selectedEvaluation:row.result?.searchStats?.selectedEvaluation??null,ordering:row.result?.searchStats?.ordering??null,
  rootPreparationMs:row.result?.searchStats?.rootPreparationMs??null,legalRoots:row.result?.searchStats?.legalRoots??null,
  completedPhases:row.result?.searchStats?.completedPhases??[],completedRootComparisons:row.result?.searchStats?.completedRootComparisons??0}));
const large=rows.filter(row=>row.gridSize===15&&row.playerCount>=4),all=summarize(rows),report={schema:'lifeline-hard-anchor-gnn-order-browser-audit-v1',...flags,
  status:!complete?'INCOMPLETE_OR_FAILED_HARD_ANCHOR_ORDER_BROWSER_FIRST_ATTEMPT':all.atOrAbove1000ms?'PASS_HARD_ANCHOR_ORDER_BROWSER_LEGALITY_LATENCY_GATE_FAILED':'PASS_HARD_ANCHOR_ORDER_BROWSER_LEGALITY_MEASURED_UNDER_1000MS',
  preparationIdentity:identity,candidateIdentity:prep.candidateIdentity,algorithmVersion:prep.algorithmVersion,experimentIdentity:prep.experimentIdentity,
  fixedPoolComplete:complete,all,candidatesNativeValidated:candidates,byMode:{resident:summarize(rows.filter(r=>r.mode==='resident')),newWorker:summarize(rows.filter(r=>r.mode==='cold'))},
  largeMultiplayer:summarize(large),largeMultiplayerProgress:progress(large),searchProgress:progress(rows),
  largeBoardSearchStatus:!large.length?'NOT_MEASURED':large.some(row=>row.error)?'INCOMPLETE_OR_FAILED':large.every(row=>!(row.result.searchStats.completedRootComparisons>0))
    ?'NO_COMPLETED_ROOT_COMPARISONS':'LIMITED_TO_RECORDED_COMPARISONS',
  largeBoardStrengthStatus:'NOT_ESTABLISHED_BY_LATENCY_MEASUREMENT',batchRefs,sourceHashes,verificationInputHashes:reader.files,
  command:process.argv,originalDeadlineEpochMs:budget.originalDeadlineEpochMs,hostExit,guardExit,
  limits:['Isolated runtime shim and unchanged AIWorker bytes; not an application or product-admission result.',
    'New Worker does not mean a flushed browser/network cache. Source hashing precedes timing.',
    'All first attempts are retained; no repeat selection. Errors cannot be treated as PASS or successful moves.',
    'Measured timing and this fixed pool do not establish universal one-second latency or playing strength.',
    'Zero completed comparisons and fallback-only calls provide no evidence that large-board search strength is maintained.',
    'Caller latency starts before Worker creation/COMPUTE and ends after complete RESULT reception/identity validation; native replay and drawing are excluded.']};
await writeNew(output,report);console.log(JSON.stringify({status:report.status,attempts:all.attempts,results:all.results,maxMs:all.maxMs,candidates}));
if(!complete)process.exitCode=1;
