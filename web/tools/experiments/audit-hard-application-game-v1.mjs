// Independent replay of the actual controller's before/after states. This
// auditor never imports the UI observer, any Worker or an AI policy.
import assert from 'node:assert/strict';
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const[rootName,outName]=process.argv.slice(2);assert(rootName&&outName);const root=resolve(rootName);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),hash=async path=>sha(await readFile(path));
const plain=async path=>JSON.parse(await readFile(path)),{integrity,...prep}=await plain(resolve(root,'preparation.json'));
assert.equal(integrity,sha(JSON.stringify(prep)));assert.equal(prep.schema,'lifeline-hard-application-browser-preparation-v1');
for(const row of prep.sources)assert.equal(await hash(row.path),row.sha256);
const sources=Object.fromEntries(prep.sources.map(row=>[row.name,row.sha256]));
const source=name=>prep.sources.find(row=>row.name===`frozen/web/web前端/${name}`).path;
const[{GameEngine},{restoreState},{serializeEngineState,deserializeEngineEdges}]=await Promise.all([
  import(pathToFileURL(source('GameEngine.js'))),import(pathToFileURL(source('AIEngine.js'))),import(pathToFileURL(source('AIStateProtocol.js')))]);
const restore=state=>{const engine=new GameEngine({...state,deferTerritoryUpdates:true});restoreState(engine,{...state,grid:new Map(state.gridEntries),
  edges:deserializeEngineEdges(state,engine.activePlayers),historyHashes:new Set(state.historyHashes),resignedPlayers:new Set(state.resignedPlayers),cachedTerritories:engine.cachedTerritories});
  engine._isReplayingBatch=true;assert.deepEqual(serializeEngineState(engine),state);return engine;};
const reports=[],units=new Map(),workerProfiles=new Map();let duplicateRows=0;
for(const name of(await readdir(resolve(root,'game-reports'))).filter(name=>name.endsWith('.json')).sort()){
  const path=resolve(root,'game-reports',name),report=await plain(path);
  assert.equal(report.schema,'lifeline-hard-application-game-v1');assert.equal(report.preparationIdentity,integrity);
  assert.equal(report.status,'PASS_ACTUAL_APPLICATION_REQUESTS_CANCELLATION_AND_REPLAYED_MOVES');assert.equal(report.errors.length,0);
  assert.deepEqual(report.sourceHashes,sources);assert.deepEqual(report.endSourceHashes,sources);
  assert(report.workers.every(worker=>Number.isFinite(worker.terminatedMs)&&worker.terminatedMs>=worker.createdMs));
  reports.push({path,sha256:await hash(path),scenario:report.scenario,rows:report.rows.length,userAgent:report.userAgent});
  for(const row of report.rows){
    const key=JSON.stringify([report.startedAt,row.workerId,row.request.requestId]);
    if(units.has(key)){assert.deepEqual(units.get(key).row,row,'Repeated saved row changed');duplicateRows++;continue;}
    const worker=report.workers.find(worker=>worker.id===row.workerId);assert(worker);
    units.set(key,{row,worker,page:report.startedAt});
  }
}
assert(reports.length>0);let applied=0,candidates=0,cancelled=0,ultimateRefusals=0;
const nativeHardCounts=new Set();let genericHard=false,ordinaryTwo=false;
for(const{row,worker,page}of units.values()){
  const request=row.request,state=request.serializedState;
  const native=state.boardShape===(state.playerCount===3?'triangle':'hexagon');
  const hard=request.strategy==='multiplayer'&&request.modelId==='multiplayer-hard-v1'&&state.playerCount>=3&&native;
  const workerKey=JSON.stringify([page,worker.id]),profiles=workerProfiles.get(workerKey)??new Set();profiles.add(request.modelId??request.strategy??'minimax');workerProfiles.set(workerKey,profiles);
  if(row.cancelled){cancelled++;assert(!row.result&&!row.error&&!row.application);continue;}
  assert(Number.isFinite(row.receivedMs)&&row.receivedMs>=row.sentMs);
  assert.equal(row.computeToResultMs,row.receivedMs-row.sentMs);assert.equal(row.creationToResultMs,row.receivedMs-worker.createdMs);
  assert.equal(row.elapsedMs,row.receivedMs-(row.firstUnwarmedRequest?worker.createdMs:row.sentMs));
  if(row.error){assert.equal(request.modelId,'multiplayer-ultimate-v1');assert.equal(row.error.code,'ULTIMATE_NOT_QUALIFIED');assert(!row.ready&&!row.application);ultimateRefusals++;continue;}
  const result=row.result;assert(result);assert.equal(result.requestId,request.requestId);
  assert.equal(result.strategy,request.strategy??'minimax');
  for(const key of['currentPlayer','positionRevision','rulesVersion'])assert.equal(result[key],state[key]);
  if(request.strategy==='multiplayer'){
    assert(row.ready&&row.readyMs>=0&&row.readyMs<=row.computeToResultMs);assert.equal(result.modelInfo.id,request.modelId);
    for(const key of['requestId','strategy','currentPlayer','positionRevision','rulesVersion'])assert.equal(row.ready[key],result[key]);
    assert.equal(row.ready.modelInfo.id,request.modelId);
  }
  if(hard){
    assert(new URL(worker.url).pathname.endsWith('/MultiplayerHardAIWorker.bundle.mjs'));
    assert.equal(result.modelInfo.implementationId,'multiplayer-hard-heuristic-deadline-v2');assert.equal(result.modelInfo.sourceManifestSha256,prep.hardManifestSha256);
    assert.equal(result.modelInfo.absoluteDeadlineMs,650);assert.equal(result.startupStats.formalDispatchCount,1);
  }
  assert(result.moves.length>0&&result.moves.length<=request.topN);const seen=new Set();
  for(const move of result.moves){const engine=restore(state),key=JSON.stringify(move.point);assert(!seen.has(key));seen.add(key);
    if(move.point===null){assert.equal(move.type,'pass');assert(engine.skipTurn().success);}
    else{assert(Array.isArray(move.point)&&move.point.length===2&&move.point.every(Number.isInteger));assert(engine.playMove(move.point).success);}candidates++;}
  if(row.application){
    assert.deepEqual(row.application.before,state);const expected=restore(state),move=result.moves[0];
    if(move.point===null){assert.equal(row.application.method,'skipTurn');assert(expected.skipTurn().success);}
    else{assert.equal(row.application.method,'_applyMove');assert.deepEqual(row.application.args[0],move.point);assert(expected.playMove(move.point).success);}
    assert.deepEqual(row.application.after,serializeEngineState(expected));assert(row.application.atMs>=row.receivedMs);applied++;
    if(hard)nativeHardCounts.add(state.playerCount);
    if(request.modelId==='multiplayer-hard-v1'&&!native)genericHard=true;
    if(state.playerCount===2)ordinaryTwo=true;
  }
}
const mixedHardWorker=[...workerProfiles.values()].some(profiles=>profiles.has('multiplayer-hard-v1')&&profiles.size>=2);
const coverage={nativeHardPlayerCounts:[...nativeHardCounts].sort(),mixedHardWorker,genericHardApplied:genericHard,ordinaryTwoApplied:ordinaryTwo,cancelledRequests:cancelled};
const complete=coverage.nativeHardPlayerCounts.join(',')==='3,4,5,6'&&mixedHardWorker&&genericHard&&ordinaryTwo&&cancelled>0;
const report={schema:'lifeline-hard-application-game-independent-v1',status:complete?'PASS_APPLICATION_GAME_REPLAY_AND_REQUIRED_COVERAGE':'PASS_RECORDED_APPLICATION_REPLAY_COVERAGE_INCOMPLETE',
  preparationIdentity:integrity,bundleSha256:prep.bundleSha256,coverage,uniqueRequests:units.size,duplicateCumulativeRows:duplicateRows,
  appliedMoves:applied,nativeLegalCandidates:candidates,ultimateRefusals,rawReports:reports,sourceHashes:sources,
  auditorSha256:await hash(fileURLToPath(import.meta.url)),command:process.argv,
  limits:['Only recorded actual UI requests and controller applications are verified; named operator scenarios are not independent proof of specific controls.',
    'Cancellation prevents recorded application; adversarial old Worker/request-ID behavior is verified separately in the controlled application suite.',
    'Universal latency, playing strength and deployment are not established by this replay audit.']};
await writeFile(resolve(outName),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,...coverage,appliedMoves:applied}));
