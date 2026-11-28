// Exercise pre-import queueing and subsequent requests in the diagnostic wrapper.
import assert from 'node:assert/strict';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
if (!isMainThread) {
  const listeners = [], queue = [];
  let dispatch;
  parentPort.on('message', data => dispatch && listeners.length ? dispatch(data) : queue.push(data));
  globalThis.fetch = async input => new Response(await readFile(new URL(input)),{status:200});
  globalThis.self = { postMessage:data=>parentPort.postMessage(data),
    addEventListener(type, listener) { assert.equal(type,'message'); listeners.push(listener); } };
  dispatch = data => {
    let stopped=false;
    const event={data,stopImmediatePropagation(){stopped=true;}};
    for(const listener of listeners) { listener(event); if(stopped)return; }
    self.onmessage?.(event);
  };
  const loading=import('./multiplayer-timed-worker.mjs');
  // Let the wrapper install its listener, then let queued COMPUTE reach it while
  // its real production import is still pending. A later warm request is separate.
  while(!listeners.length)await new Promise(done=>setImmediate(done));
  for(const data of queue.splice(0))dispatch(data);
  await loading;
} else {
  const engine=new GameEngine({gridSize:5,playerCount:3,rulesVersion:'territory-v2'});
  const state=serializeEngineState(engine), original=JSON.stringify(state), messages=[];
  const request=id=>({type:'COMPUTE',requestId:id,strategy:'multiplayer',modelId:'multiplayer-easy-v1',
    serializedState:state,aiPlayer:state.currentPlayer,topN:1});
  const worker=new Worker(new URL(import.meta.url));
  try {
    await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(new Error('Timed Worker fixture exceeded 10 seconds')),10000);
      worker.on('error',error=>{clearTimeout(timeout);reject(error);});
      worker.on('message',data=>{
        try {
          assert(['READY','RESULT'].includes(data.type),data.message);
          assert([8101,8102].includes(data.requestId)); messages.push(data);
          const t=data.workerTiming;
          for(const key of ['bootEpochMs','loadedEpochMs','receivedEpochMs','dispatchedEpochMs','readySentEpochMs','sentEpochMs'])
            assert(Number.isFinite(t[key]),key);
          assert(t.bootEpochMs<=t.loadedEpochMs && t.loadedEpochMs<=t.dispatchedEpochMs);
          assert(t.receivedEpochMs<=t.dispatchedEpochMs && t.dispatchedEpochMs<=t.readySentEpochMs && t.readySentEpochMs<=t.sentEpochMs);
          if(data.type==='RESULT'){
            assert(engine._evaluateMove(data.moves[0].point).legal);
            if(data.requestId===8101)worker.postMessage(request(8102));
            else {clearTimeout(timeout);resolve();}
          }
        }catch(error){clearTimeout(timeout);reject(error);}
      });
      worker.postMessage(request(8101));
    });
    assert.deepEqual(messages.map(m=>[m.requestId,m.type]),[[8101,'READY'],[8101,'RESULT'],[8102,'READY'],[8102,'RESULT']]);
    assert.deepEqual(messages[1].moves,messages[3].moves);
    assert.equal(JSON.stringify(state),original);
    const hashes={};
    for(const name of ['tests/multiplayer-timed-worker.mjs','AIWorker.js','MultiplayerSearch.js','MultiplayerRuntime.js'])
      hashes[name]=createHash('sha256').update(await readFile(new URL('../'+name,import.meta.url))).digest('hex');
    const receipt={status:'PASS_DIAGNOSTIC_WORKER_QUEUE_AND_TIMESTAMPS',hashes,
      checks:['request posted before import is delivered once','warm request delivered once','identity-bound READY before RESULT',
        'ordered finite timestamps','same deterministic real moves','caller state unchanged'],
      timing:messages.map(m=>({requestId:m.requestId,type:m.type,workerTiming:m.workerTiming})),
      limit:'Instrumentation correctness in native Node Workers; not browser latency acceptance.'};
    if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
    console.log(JSON.stringify({status:receipt.status,requests:2}));
  }finally{await worker.terminate();}
}
