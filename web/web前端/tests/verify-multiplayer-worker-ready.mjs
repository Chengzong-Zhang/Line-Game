// Runs the actual AIWorker module in a native Node Worker, with file-backed
// asset loading and an intentional network-like delay. Browser timing remains
// a separate check; these real timers verify READY comes after verified loading.
import assert from 'node:assert/strict';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const files = ['AIWorker.js','OnlineApp.js','OnlineAppI18n.js','GameEngine.js','AIEngine.js','AIStateProtocol.js',
  'MultiplayerRuntime.js','MultiplayerUltimateAdmission.js','MultiplayerModel.js','MultiplayerRollout.js','MultiplayerSearch.js',
  'assets/research-ai/multiplayer-v1/manifest.json','assets/research-ai/multiplayer-v1/multiplayer-ultimate-v1.f32',
  'tests/verify-multiplayer-worker-ready.mjs','tests/verify-multiplayer-ui-session.mjs','tests/multiplayer-browser.mjs'];
const hashes = async () => Object.fromEntries(await Promise.all(files.map(async name => [name,sha(await readFile(new URL('../'+name,import.meta.url)))])));

if (!isMainThread) {
  let delayed = false;
  globalThis.fetch = async input => {
    const url = new URL(input);
    assert.equal(url.protocol,'file:');
    const path = fileURLToPath(url);
    parentPort.postMessage({type:'TEST_FETCH_START',path});
    if (!delayed && workerData.delayAsset && path.replaceAll('\\','/').endsWith(workerData.delayAsset)) {
      delayed = true; await new Promise(done=>setTimeout(done,workerData.delayMs));
    }
    const raw = await readFile(url);
    parentPort.postMessage({type:'TEST_FETCH_END',path});
    if (workerData.corrupt && path.endsWith('manifest.json')) return new Response('{"schema":{"name":"invalid","version":1}}',{status:200});
    return new Response(raw,{status:200});
  };
  globalThis.self = {postMessage:message=>parentPort.postMessage(message)};
  await import('../AIWorker.js');
  parentPort.on('message',message=>globalThis.self.onmessage({data:message}));
  parentPort.postMessage({type:'TEST_BOOTED'});
} else {
  const sourceHashes = await hashes(), rows = [];
  const admissionOnly = process.argv.includes('--admission-only');
  const cases = [
    {name:'easy-delayed-manifest',players:3,model:'easy',delayAsset:'/multiplayer-v1/manifest.json',delayMs:2300},
    ...[3,4,5,6].map(players=>({name:`ultimate-unqualified-p${players}`,players,model:'ultimate',denyUltimate:true})),
    {name:'medium-ready',players:3,model:'medium'},
    {name:'hard-ready',players:6,model:'hard'},
    {name:'load-error-no-ready',players:3,model:'easy',corrupt:true},
    {name:'legacy-minimax-no-ready',players:2,strategy:'minimax'},
  ].filter(fixture=>!admissionOnly||fixture.denyUltimate);
  for (let index=0;index<cases.length;index++) {
    const fixture=cases[index],engine=new GameEngine({gridSize:5,playerCount:fixture.players,rulesVersion:'territory-v2'});
    const state=serializeEngineState(engine),before=JSON.stringify(state);
    const request={type:'COMPUTE',requestId:5100+index,serializedState:state,aiPlayer:engine.currentPlayer,topN:1,
      strategy:fixture.strategy??'multiplayer',...(fixture.model?{modelId:`multiplayer-${fixture.model}-v1`}:{}),depth:1};
    const row=await new Promise((resolve,reject)=>{
      const worker=new Worker(new URL(import.meta.url),{workerData:fixture});
      let started,readyAt=null,completed=false,timer,loads=0,pending=0,readyCount=0;
      const finish=async(error,result)=>{
        if(completed)return;completed=true;clearTimeout(timer);await worker.terminate();
        if(error)reject(error);else resolve(result);
      };
      timer=setTimeout(()=>finish(new Error('Worker initialization exceeded 10 seconds')),10000);
      worker.on('message',message=>{
        try {
          if(message.type==='TEST_BOOTED'){
            started=performance.now();clearTimeout(timer);timer=setTimeout(()=>finish(new Error('Loading exceeded 15 seconds')),15000);
            worker.postMessage(request);return;
          }
          if(message.type==='TEST_FETCH_START'){loads++;pending++;return;}
          if(message.type==='TEST_FETCH_END'){pending--;return;}
          assert.equal(message.requestId,request.requestId);
          assert.equal(message.positionRevision,state.positionRevision);
          assert.equal(message.currentPlayer,state.currentPlayer);
          assert.equal(message.rulesVersion,state.rulesVersion);
          if(message.type==='READY'){
            assert.equal(fixture.strategy,undefined,'Legacy strategies must keep their original protocol');
            assert.equal(fixture.corrupt,undefined,'Invalid asset cannot announce readiness');
            assert.equal(fixture.denyUltimate,undefined,'Unqualified Ultimate cannot announce readiness');
            assert.equal(readyCount++,0,'One READY per request');assert.equal(pending,0,'No pending asset load at READY');
            assert.equal(message.strategy,request.strategy);assert.equal(message.modelInfo.id,request.modelId);
            readyAt=performance.now();if(fixture.delayMs)assert(readyAt-started>=fixture.delayMs);
            clearTimeout(timer);timer=setTimeout(()=>finish(new Error('Thinking exceeded 2 seconds after READY')),2000);return;
          }
          const finished=performance.now();
          if(fixture.corrupt||fixture.denyUltimate){
            assert.equal(message.type,'ERROR');assert.equal(readyCount,0);
            if(fixture.denyUltimate){assert.equal(message.code,'ULTIMATE_NOT_QUALIFIED');assert.match(message.message,/尚未通过棋力与发布验收/);}
          }
          else {
            assert.equal(message.type,'RESULT',message.message);
            assert.equal(readyCount,fixture.strategy?0:1);
            const move=message.moves[0];assert(move);
            assert(move.type==='pass'&&move.point===null||engine._evaluateMove(move.point).legal);
            if(!fixture.strategy)assert.equal(message.modelInfo.id,request.modelId);
          }
          assert.equal(JSON.stringify(state),before);
          finish(null,{name:fixture.name,players:fixture.players,loads,readyCount,replyType:message.type,
            readyElapsedMs:readyAt===null?null:readyAt-started,decisionElapsedMs:readyAt===null?null:finished-readyAt,
            totalElapsedMs:finished-started,deliberateLoadDelayMs:fixture.delayMs??0,inputUnchanged:true});
        } catch(error){finish(error);}
      });
      worker.on('error',error=>finish(error));
      worker.on('exit',code=>{if(!completed)finish(new Error(`Unexpected Worker exit ${code}`));});
    });
    rows.push(row);console.log(JSON.stringify(row));
  }
  assert.deepEqual(await hashes(),sourceHashes,'Source changed during READY verification');
  const report={status:admissionOnly?'PASS_MULTIPLAYER_WORKER_ULTIMATE_ADMISSION':'PASS_MULTIPLAYER_WORKER_LOADING_READY',sourceHashes,rows,
    command:'node web/web前端/tests/verify-multiplayer-worker-ready.mjs <new-report-path> [--admission-only]',
    scope:'Actual AIWorker module and native Node Workers; file-backed model assets with intentional load delays; no browser/network speed claim',
    checks:admissionOnly?['unqualified Ultimate refused for 3-6 players','no READY or RESULT for refused models','typed reason and unchanged caller snapshot']:
      ['available multiplayer model identities send READY before RESULT','unqualified Ultimate sends ERROR without READY','2300 ms loading succeeds before the separate 2-second decision deadline',
      'no READY for failed assets','legacy minimax keeps RESULT-only protocol','real legal moves and caller state preserved']};
  if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({status:report.status,cases:rows.length}));
}
