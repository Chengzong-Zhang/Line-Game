// Resource and explicit message-queue checks. No nontrivial search or timing claim.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const [rootName,outName]=process.argv.slice(2);assert(rootName&&outName);const root=resolve(rootName),out=resolve(outName);
const sha=x=>createHash('sha256').update(x).digest('hex'), prep=JSON.parse(await readFile(resolve(root,'preparation.json')));
const{integrity,...body}=prep;assert.equal(integrity,sha(JSON.stringify(body)));
for(const row of prep.sources)assert.equal(sha(await readFile(row.path)),row.sha256);
const source=name=>prep.sources.find(x=>x.name===name).path;
const checks=[],contexts=[];const originalFetch=globalThis.fetch;
globalThis.fetch=async input=>{const url=new URL(input);assert.equal(url.protocol,'file:');const bytes=await readFile(fileURLToPath(url));return new Response(bytes,{status:200});};
try{
  const candidate=await import(pathToFileURL(source('runtime-shim')));
  const oracle=await import(pathToFileURL(source('frozen/web/web前端/MultiplayerRuntime.js')));
  for(const playerCount of[3,4,5,6])for(const gridSize of[5,7,9,11,15]){
    const context={playerCount,gridSize,boardShape:playerCount===3?'triangle':'hexagon',rulesVersion:'territory-v2'};
    const expected=await oracle.createMediumRuntime(context),loaded=await candidate.prepareHardResources(context);
    assert.deepEqual(loaded.medium.policySpec,expected.policySpec);assert.equal(loaded.medium.modelInfo.id,expected.modelInfo.id);
    const first=await candidate.loadMultiplayerRuntime(candidate.EXPERIMENT_MODEL_ID,context),second=await candidate.loadMultiplayerRuntime(candidate.EXPERIMENT_MODEL_ID,context);
    assert.notEqual(first.ai,second.ai);assert.notEqual(first.ai.fallbackPolicy,second.ai.fallbackPolicy);
    assert.equal(first.ai.timeMs,650);assert.deepEqual(first.ai.rolloutPlies,[12,24]);
    assert.deepEqual(first.ai.getTopMoves({...context,gameOver:true},'red',5),[]);
    assert.deepEqual(second.ai.getTopMoves({...context,gameOver:false},'red',0),[]);
    contexts.push({...context,policyId:loaded.medium.modelInfo.id,policySha256:sha(JSON.stringify(loaded.medium.policySpec))});
  }
  checks.push('20-native-context-policy-specs-equal','fresh-ai-and-fallback-per-compute','650ms-12-24-options-unchanged','terminal-and-topN0-short-circuit');
}finally{globalThis.fetch=originalFetch;}
const runtimeText=await readFile(source('runtime-shim'),'utf8');
let text=runtimeText.replace(/^import .*;\r?\n/gm,'').replace(/export /g,'')
 .replace("await import('./ThreePlayerRuntime.js')",'await harness.importThree()')
 .replace("await import('./HexPlayerAI.js')",'await harness.importHex()');
const state={three:0,hex:0,factories:0,failNext:false};
const harness={importThree:async()=>({loadThreePlayerRuntime:async id=>{state.three++;return {ai:{base:true,spec:{id,nested:{v:1}}},modelInfo:{id}};}}),
 importHex:async()=>({loadHexPlayerModel:async()=>{state.hex++;if(state.failNext){state.failNext=false;throw new Error('Injected resource failure');}return {spec:{id:'hex-player-policy-v1',nested:{v:1}}};}}),
 factory:(engine,medium)=>{state.factories++;return{ai:{engine,medium},modelInfo:{}};}};
const factory=new Function('harness',`const createHardRuntimeV2=harness.factory;const threePlayerModelIdForBoard=size=>[5,7,9].includes(size)?'three-player-search-v4-round12':'three-player-policy-v1';${text};return {prepareHardResources,loadMultiplayerRuntime,EXPERIMENT_MODEL_ID};`);
const fake=factory(harness),context={playerCount:4,gridSize:5,boardShape:'hexagon',rulesVersion:'territory-v2'};
const[a,b]=await Promise.all([fake.prepareHardResources(context),fake.prepareHardResources(context)]);
assert.equal(state.hex,1);assert.equal(state.factories,0);assert.equal(a.resourcePromiseReused,false);assert.equal(b.resourcePromiseReused,true);
a.medium.policySpec.nested.v=99;assert.equal(b.medium.policySpec.nested.v,1);
await fake.prepareHardResources({...context,playerCount:5});assert.equal(state.hex,2);
state.failNext=true;await assert.rejects(fake.prepareHardResources({...context,playerCount:6}),/Injected/);
await fake.prepareHardResources({...context,playerCount:6});assert.equal(state.hex,4);
await assert.rejects(fake.prepareHardResources({...context,boardShape:'triangle'}));
await assert.rejects(fake.loadMultiplayerRuntime('wrong-id',context));
checks.push('same-context-resource-deduplication','distinct-context-cache-key','cloned-policy-data','resource-failure-retry','preparation-does-not-create-ai-or-search','invalid-context-and-model-rejected');
// Execute the bootstrap body with controllable imports to force early delivery.
const originalWorker=await readFile(source('startup-worker'),'utf8'),messages=[],listeners=[],dispatches=[];
const self={onmessage:null,postMessage:message=>messages.push(message),addEventListener:(type,fn)=>{assert.equal(type,'message');listeners.push(fn);}};
let allowWorker,allowRuntime;
const runtimePromise=new Promise(done=>allowRuntime=done),workerPromise=new Promise(done=>allowWorker=done).then(()=>{self.onmessage=event=>{dispatches.push(event.data.type);
 if(event.data.type==='COMPUTE'){self.postMessage({type:'READY',requestId:event.data.requestId,modelInfo:{startup:{loaderEnteredMs:performance.now()}}});self.postMessage({type:'RESULT',requestId:event.data.requestId});}};});
const workerText=originalWorker.replace("import('../../web前端/MultiplayerRuntime.js?v=20261022-multiplayer1')",'harness.runtimePromise')
 .replace("await import('../../web前端/AIWorker.js?v=hard-v2-frozen')",'await harness.workerPromise');
const run=new Function('self','performance','harness',`return (async()=>{${workerText}})()`)(self,performance,{runtimePromise,workerPromise});
const send=data=>{let stopped=0;for(const fn of listeners)fn({data,stopImmediatePropagation(){stopped++;}});assert.equal(stopped,1);};
send({type:'COMPUTE',strategy:'multiplayer',requestId:1,serializedState:context});send({type:'WARMUP'});
assert.equal(dispatches.length,0);allowRuntime(fake);allowWorker();await run;await new Promise(done=>setImmediate(done));
send({type:'COMPUTE',strategy:'multiplayer',requestId:2,serializedState:context});
send({type:'GET_HARD_STARTUP_DIAGNOSTICS',diagnosticRequestId:3});
assert.deepEqual(dispatches,['COMPUTE','WARMUP','COMPUTE']);assert.equal(self.onmessage,null);
const diagnostic=messages.at(-1);assert.equal(diagnostic.pendingCount,0);assert(diagnostic.forwarded.every(row=>row.dispatchCount===1));
assert.deepEqual(diagnostic.forwarded.map(row=>row.queuedBeforeHandler),[true,true,false]);
for(const id of[1,2]){const rows=messages.filter(row=>row.requestId===id);assert.deepEqual(rows.map(row=>row.type),['READY','RESULT']);assert(rows.every(row=>row.startupStats.formalDispatchCount===1));}
checks.push('forced-early-compute-and-warmup-queued-once','later-compute-dispatched-once','no-native-double-handler','request-metadata-and-ready-result-once');
const report={schema:'lifeline-hard-v2-startup-resource-lifecycle-v1',status:'PASS_RESOURCE_SPECS_AND_CONTROLLED_MESSAGE_LIFECYCLE',preparationIdentity:integrity,
 sourceHashes:Object.fromEntries(prep.sources.map(x=>[x.name,x.sha256])),contexts,checks,command:process.argv,
 verifierSha256:sha(await readFile(fileURLToPath(import.meta.url))),
 limits:['Actual frozen loader/spec equality and constructor identity checked; no nontrivial search, rollout, strength or latency measurement.',
 'Queue proof uses controlled fake import completion and original bootstrap body; real browser delivery is a separate required check.']};
await writeFile(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,contexts:contexts.length,checks:checks.length}));
