// Derived from startup-browser-v1: same independent native legality, lifecycle, complete 40-case coverage and latency arithmetic, plus single-file bundle provenance.
// Does not import the browser harness, runtime shim, AIWorker, or any AI policy.
import assert from 'node:assert/strict';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const SELF=fileURLToPath(import.meta.url),[rootName,outputName,nodeReportName]=process.argv.slice(2);assert(rootName&&outputName&&nodeReportName);
const root=resolve(rootName),output=resolve(outputName),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const hash=async path=>sha(await readFile(path)),plain=async path=>JSON.parse(await readFile(path,'utf8'));
const unseal=raw=>{const{integrity,...body}=raw;assert.equal(integrity,sha(JSON.stringify(body)));return body;};
const prep=unseal(await plain(resolve(root,'preparation.json'))),identity=sha(JSON.stringify(prep));
assert.equal(prep.schema,'lifeline-hard-v2-browser-preparation-v1');
assert.equal(prep.modelId,'multiplayer-hard-heuristic-deadline-v2-experiment');
assert.equal(prep.hardManifestSha256,'8d89b9074be7a79b706a345eedfeda2d174337061e9424ebe8ff526ba41668bc');
for(const row of prep.sources)assert.equal(await hash(row.path),row.sha256,`Changed browser source ${row.name}`);
const sources=Object.fromEntries(prep.sources.map(row=>[row.name,row.sha256])),source=name=>prep.sources.find(row=>row.name===name).path;
assert.equal(sources['worker-original-bytes'],prep.originalWorkerRef.sha256);
assert.equal(prep.bundle.parentIdentity,'69dfc6663a62cef96411c77cf2d4ec08c6d1e8499944795c930d2fb786da088f');
assert.equal(prep.bundle.algorithmAndBudgetChanged,false);assert.equal(prep.bundle.tool.version,'0.25.12');
assert.equal(prep.bundle.inputSources.length,19);
for(const row of prep.bundle.inputSources)assert.equal(await hash(row.path),row.sha256);
for(const row of[prep.bundle.tool.package,prep.bundle.tool.lock,prep.bundle.tool.binary,prep.bundle.metadataRef])assert.equal(await hash(row.path),row.sha256);
const nodeReportPath=resolve(nodeReportName),nodeReport=await plain(nodeReportPath);
assert.equal(nodeReport.schema,'lifeline-hard-v2-startup-bundle-node-v1');
assert.equal(nodeReport.status,'PASS_BUNDLE_SOURCE_MAP_RESOURCE_SPECS_AND_EARLY_MESSAGES');
assert.equal(nodeReport.preparationIdentity,identity);assert.equal(nodeReport.bundleSha256,sources['startup-bundle']);
assert.equal(nodeReport.sourceMapSha256,sources['startup-bundle-map']);assert.equal(nodeReport.contexts.length,20);
assert.equal(await hash(nodeReport.command[1]),nodeReport.verifierSha256);
const nodeVerification={path:nodeReportPath,sha256:await hash(nodeReportPath),status:nodeReport.status,checks:nodeReport.checks};
const{GameEngine}=await import(pathToFileURL(source('frozen/web/web前端/GameEngine.js')));
const{restoreState}=await import(pathToFileURL(source('frozen/web/web前端/AIEngine.js')));
const{serializeEngineState,deserializeEngineEdges}=await import(pathToFileURL(source('frozen/web/web前端/AIStateProtocol.js')));
const restore=state=>{const engine=new GameEngine({...state,deferTerritoryUpdates:true});restoreState(engine,{...state,
  grid:new Map(state.gridEntries),edges:deserializeEngineEdges(state,engine.activePlayers),historyHashes:new Set(state.historyHashes),resignedPlayers:new Set(state.resignedPlayers),cachedTerritories:engine.cachedTerritories});engine._isReplayingBatch=true;return engine;};
const fixtures=await plain(source('fixtures'));
const pool=cold=>{const cases=[];
  for(const count of[3,4,5,6])for(const size of[5,9,15]){if(cold&&size!==15)continue;cases.push({name:`initial-${count}-${size}`,state:serializeEngineState(new GameEngine({gridSize:size,playerCount:count,rulesVersion:'territory-v2',deferTerritoryUpdates:true}))});}
  for(const fixture of fixtures.filter(row=>!cold||row.state.turnCount===128))cases.push({name:`complex-${fixture.state.playerCount}-${fixture.state.turnCount}`,state:fixture.state});
  for(const fixture of fixtures.filter(row=>row.state.turnCount===128)){const engine=restore(fixture.state);for(let i=0;i<engine.playerCount-1&&!engine.gameOver;i++)assert(engine.skipTurn().success);
    if(!engine.gameOver)cases.push({name:`terminal-threat-${engine.playerCount}-15`,state:serializeEngineState(engine)});}
  assert.equal(cases.length,cold?12:28);assert.equal(new Set(cases.map(row=>row.name)).size,cases.length);return cases;};
const resident=pool(false),cold=pool(true),files=(await readdir(resolve(root,'reports'))).filter(name=>name.endsWith('.json')).sort();
assert.equal(files.length,3,'All three original batch attempts must be present; do not select best repeats');
const raw=[];for(const name of files){const path=resolve(root,'reports',name);raw.push({path,sha256:await hash(path),receipt:await plain(path)});}
assert.deepEqual(raw.map(row=>`${row.receipt.mode}:${row.receipt.batchIndex}`).sort(),['cold:0','resident:0','resident:1']);
const lifecycleFiles=(await readdir(resolve(root,'lifecycle-reports'))).filter(name=>name.endsWith('.json'));assert.equal(lifecycleFiles.length,1);
const lifecyclePath=resolve(root,'lifecycle-reports',lifecycleFiles[0]),lifecycle=await plain(lifecyclePath);
assert.equal(lifecycle.schema,'lifeline-hard-v2-startup-native-lifecycle-v1');assert.equal(lifecycle.preparationIdentity,identity);
assert.equal(lifecycle.status,'PASS_NATIVE_WORKER_STARTUP_LIFECYCLE');assert.equal(lifecycle.allWorkersTerminated,true);assert(!lifecycle.saveError);
assert.equal(lifecycle.diagnostic.pendingCount,0);assert.equal(lifecycle.diagnostic.forwarded.length,3);
assert(lifecycle.diagnostic.forwarded.every(row=>row.dispatchCount===1));
assert.deepEqual(lifecycle.diagnostic.forwarded.map(row=>row.type),['WARMUP','COMPUTE','COMPUTE']);
assert.deepEqual(lifecycle.messages.filter(row=>row.requestId===9001).map(row=>row.type),['READY','RESULT']);
assert.deepEqual(lifecycle.messages.filter(row=>row.requestId===9002).map(row=>row.type),['ERROR']);
const lifecycleState=fixtures.find(row=>row.state.playerCount===4&&row.state.turnCount===128).state;
assert.equal(lifecycle.historyHashes,lifecycleState.historyHashes.length);
const lifecycleResult=lifecycle.messages.find(row=>row.requestId===9001&&row.type==='RESULT');assert.equal(lifecycleResult.moves.length,1);
const lifecycleEngine=restore(lifecycleState),lifecycleMove=lifecycleResult.moves[0];
assert(lifecycleMove.point===null?lifecycleEngine.skipTurn().success:lifecycleEngine.playMove(lifecycleMove.point).success);
const rows=[],batches=[];let candidates=0;
for(const{path,sha256,receipt:r}of raw){
  assert.equal(r.schema,'lifeline-hard-v2-browser-v1');assert.equal(r.startupImplementation,'single-file-canonical-module-graph-v1');assert.equal(r.preparationIdentity,identity);assert.equal(r.modelId,prep.modelId);
  assert.equal(r.requestedTopN,5);assert.deepEqual(r.tiers,['hard']);assert.equal(r.coldWorkers,r.mode==='cold');
  assert.equal(r.sourceHashesUnchanged,true);assert.deepEqual(r.sourceHashes,sources);assert.deepEqual(r.endSourceHashes,sources);
  assert.equal(r.errors.length,0);assert.equal(r.legalityStatus,'PASS_COMPLETE');assert.equal(r.allWorkersTerminated,true);assert.equal(r.budgetStopped,false);
  assert.equal(r.diagnostic.failedRequest,null);assert.equal(r.diagnostic.candidateValidationFailure,null);
  const cases=(r.mode==='cold'?cold:resident),expected=cases.slice(r.batchIndex*24,(r.batchIndex+1)*24);
  assert.equal(r.casePoolCount,cases.length);assert.equal(r.poolRequests,cases.length);assert.equal(r.expectedRequests,expected.length);assert.equal(r.completedRequests,expected.length);assert.equal(r.rows.length,expected.length);
  assert.deepEqual(r.plannedRequests,expected.map(row=>({case:row.name,tier:'hard'})));assert.equal(new Set(r.rows.map(row=>row.requestId)).size,expected.length);
  for(const[rowIndex,row]of r.rows.entries()){
    const entry=expected[rowIndex],state=entry.state;assert.equal(row.case,entry.name);assert.equal(row.modelId,prep.modelId);assert.equal(row.tier,'hard');
    assert.equal(row.playerCount,state.playerCount);assert.equal(row.gridSize,state.gridSize);assert.equal(row.currentPlayer,state.currentPlayer);
    assert.equal(row.positionRevision,state.positionRevision);assert.equal(row.rulesVersion,state.rulesVersion);
    assert.equal(row.startupStats.formalDispatchCount,1);assert.equal(row.requestedTopN,5);assert.equal(row.returnedCount,row.moves.length);assert(row.moves.length>0&&row.moves.length<=5);
    assert.equal(row.allCandidatesLegal,true);assert.equal(row.allCandidatesUnique,true);const seen=new Set();
    for(const move of row.moves){const engine=restore(state),before=JSON.stringify(serializeEngineState(engine));
      if(move.point===null){assert.equal(move.type,'pass');assert(engine.skipTurn().success);}else{assert(Array.isArray(move.point)&&move.point.length===2&&move.point.every(Number.isInteger));assert(!move.type||move.type==='move');assert(engine.playMove(move.point).success);}
      const key=JSON.stringify(move.point);assert(!seen.has(key));seen.add(key);candidates++;
      assert.equal(JSON.stringify(serializeEngineState(restore(state))),before,'Independent reconstruction changed the input');
    }
    assert.deepEqual(row.move,row.moves[0].point);assert(Number.isFinite(row.elapsedMs)&&row.elapsedMs>=0&&row.elapsedMs<3000);
    assert(Number.isFinite(row.readyElapsedMs)&&row.readyElapsedMs>=0&&row.readyElapsedMs<=row.elapsedMs);
    assert.deepEqual(row.diagnostic.messages.map(message=>message.type),['READY','RESULT']);assert.equal(row.diagnostic.requestId,row.requestId);
    if(r.mode==='cold'||rowIndex===0)assert.equal(row.diagnostic.workerCreated,true);
    else assert.equal(row.diagnostic.workerCreated,false);
    rows.push({...row,mode:r.mode,batchIndex:r.batchIndex});
  }
  const over=r.rows.filter(row=>row.elapsedMs>=1000).length;assert.equal(r.overOneSecondCount,over);assert.equal(r.underOneSecond,over===0);
  assert.equal(r.maximumMs,Math.max(...r.rows.map(row=>row.elapsedMs)));assert.equal(r.latencyStatus,over?'FAIL_SOME_AT_OR_OVER_1000MS':'PASS_ALL_UNDER_1000MS');
  batches.push({path,sha256,mode:r.mode,batchIndex:r.batchIndex,requests:r.rows.length,maximumMs:r.maximumMs,overOneSecondCount:over,userAgent:r.userAgent});
}
assert.equal(rows.length,40);
const summary=group=>{const times=group.map(row=>row.elapsedMs).sort((a,b)=>a-b);return{requests:group.length,p50Ms:times[Math.floor((times.length-1)*.5)],p95Ms:times[Math.floor((times.length-1)*.95)],maxMs:times.at(-1),overOneSecond:times.filter(ms=>ms>=1000).length,
  zeroCompletedComparisons:group.filter(row=>!(row.stats?.completedRootComparisons>0)).length,completedRootComparisons:group.reduce((sum,row)=>sum+(row.stats?.completedRootComparisons??0),0)};};
const all=summary(rows),report={schema:'lifeline-hard-v2-startup-bundle-browser-independent-audit-v1',status:all.overOneSecond?'PASS_HARD_V2_BROWSER_LEGALITY_LATENCY_GATE_FAILED':'PASS_HARD_V2_BROWSER_LEGALITY_AND_MEASURED_UNDER_1000MS',
  preparationIdentity:identity,preparationSha256:await hash(resolve(root,'preparation.json')),modelId:prep.modelId,hardManifestSha256:prep.hardManifestSha256,
  originalWorkerSha256:prep.originalWorkerRef.sha256,startupBootstrapSha256:sources['startup-worker'],bundleSha256:sources['startup-bundle'],sourceMapSha256:sources['startup-bundle-map'],entrySha256:sources['startup-bundle-entry'],bundleTool:prep.bundle.tool,nodeVerification,newWorkerEntry:true,lifecycle:{path:lifecyclePath,sha256:await hash(lifecyclePath),status:lifecycle.status,checks:lifecycle.checks},fullFixedPoolComplete:true,all40RequestsNativeLegal:true,candidatesNativeValidated:candidates,all,byMode:{resident:summary(rows.filter(row=>row.mode==='resident')),cold:summary(rows.filter(row=>row.mode==='cold'))},
  largeMultiplayer:summary(rows.filter(row=>row.gridSize===15&&row.playerCount>=4)),sourceHashes:sources,rawBatches:batches,
  measuredLatencyGate:all.overOneSecond?'FAIL':'PASS',productionRouteChanged:false,teacherRuntimeChanged:false,
  auditorSha256:await hash(SELF),command:process.argv,
  limits:['Real desktop browser running one emitted static bundle from pinned original AIWorker input, minimal resource loader and reverse-derived Hard factory; not a production difficulty integration or full interactive game.',
    'Cold means a newly created Worker; network/browser caches were not flushed. Initial resident request includes worker creation.',
    'Complete-result timing is reported by the browser; this audit independently verifies provenance, coverage, arithmetic and native legality.',
    'A measured one-second pass does not establish a universal hardware/state bound, stronger decisions or unchanged playing strength on large boards.']};
await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,requests:40,candidates,maxMs:all.maxMs,overOneSecond:all.overOneSecond}));
