// Verify the current source route with a real territory-v3 Hard request.
// An archived/emitted bundle is a separate build artifact, not this route.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState,captureWorkerRequest,isWorkerResultForRequest } from '../AIStateProtocol.js';
import { createLocalAIWorker,localAIWorkerRoute } from '../LocalAIWorkerFactory.js';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const context={rulesVersion:'territory-v3',playerCount:4,gridSize:5,boardShape:'hexagon'};
const profile={strategy:'multiplayer',modelId:'multiplayer-hard-v1'};
const route=localAIWorkerRoute(context,[profile]);
assert.equal(route.kind,'native-hard-source');assert.match(route.url.pathname,/\/MultiplayerHardWorkerEntry\.js$/);
class CapturedWorker {constructor(url,options){this.url=new URL(url);this.options=options;}}
const captured=createLocalAIWorker(context,[profile],CapturedWorker);assert.equal(captured.url.href,route.url.href);assert.deepEqual(captured.options,{type:'module'});
const originalFetch=globalThis.fetch,originalSelf=globalThis.self,listeners=[],messages=[];
let settle;const final=new Promise(resolve=>{settle=resolve;});
globalThis.fetch=async input=>{const url=new URL(input);assert.equal(url.protocol,'file:');return new Response(await readFile(fileURLToPath(url)),{status:200});};
globalThis.self={location:{href:route.url.href},onmessage:null,addEventListener(type,listener){assert.equal(type,'message');listeners.push(listener);},postMessage(message){messages.push(message);if(['RESULT','ERROR'].includes(message.type)&&message.requestId==='territory-v3-hard-worker')settle(message);}};
try {
 await import(route.url.href);assert.equal(listeners.length,1);
 const engine=new GameEngine(context),before=engine._captureReplayState(),state=serializeEngineState(engine);
 const requestId='territory-v3-hard-worker',request=captureWorkerRequest(engine,requestId);
 listeners[0]({data:{type:'COMPUTE',requestId,...profile,serializedState:state,aiPlayer:state.currentPlayer,topN:1,timeLimitMs:3000},stopImmediatePropagation(){}});
 let timer;const reply=await Promise.race([final,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('V3 Hard Worker timed out')),10000);})]);clearTimeout(timer);
 assert.equal(reply.type,'RESULT',reply.message);assert.equal(reply.rulesVersion,'territory-v3');
 assert.equal(reply.currentPlayer,state.currentPlayer);assert.equal(reply.positionRevision,state.positionRevision);
 assert.equal(reply.modelInfo.id,profile.modelId);assert.equal(reply.modelInfo.terminalEvaluation,'native-territory-v3');
 assert.equal(reply.moves.length,1);assert.ok(isWorkerResultForRequest(engine,request,reply));
 assert.ok(reply.moves[0].type==='pass'||engine._evaluateMove(reply.moves[0].point).legal);
 assert.deepEqual(engine._captureReplayState(),before);
 const receipt={schema:'lifeline-territory-v3-hard-source-worker-verification-v1',status:'PASS_V3_HARD_WORKER_SOURCE_AND_ROUTE',
  sourceHashes:Object.fromEntries(await Promise.all(['GameEngine.js','AIWorker.js','MultiplayerHardWorkerEntry.js','LocalAIWorkerFactory.js'].map(async f=>[f,sha(await readFile(new URL('../'+f,import.meta.url)))]))),
  route:{kind:route.kind,url:route.url.href},request:{rulesVersion:state.rulesVersion,playerCount:context.playerCount,gridSize:context.gridSize,
  replyType:reply.type,returnedMoves:reply.moves.length,terminalEvaluation:reply.modelInfo.terminalEvaluation},
  limits:['Controlled Node Worker shim with file-backed assets; no browser timing or playing-strength claim.','Current-score parity is established separately; this verifies current source route and V3 request.']};
 const receiptName=process.argv[3]??process.argv[2];if(receiptName)await writeFile(receiptName,JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({status:receipt.status,route:route.kind,sourceHashes:receipt.sourceHashes}));
}finally{globalThis.fetch=originalFetch;if(originalSelf===undefined)delete globalThis.self;else globalThis.self=originalSelf;}
