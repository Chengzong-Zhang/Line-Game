// Exercises the actual emitted application bundle and external app runtime.
// File-backed resources and controlled Worker surface; no strength/latency claim.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
const [buildName,outName]=process.argv.slice(2);assert(buildName&&outName);
const buildPath=resolve(buildName,'build-receipt.json'),receipt=JSON.parse(await readFile(buildPath));
const sha=value=>createHash('sha256').update(value).digest('hex'),{integrity,...body}=receipt;
assert.equal(integrity,sha(JSON.stringify(body)));assert.equal(receipt.status,'BUILT_NOT_VERIFIED');
for(const row of[receipt.output,receipt.manifestFile,receipt.config,receipt.builder,...receipt.inputs,...receipt.evidence])assert.equal(sha(await readFile(row.path)),row.sha256);
const map=JSON.parse(await readFile(resolve(buildName,'MultiplayerHardAIWorker.bundle.mjs.map')));
assert.deepEqual(map.sourcesContent.map(sha).sort(),receipt.inputs.map(row=>row.transformedSha256).sort());
assert(receipt.resolutions.some(row=>row.importer==='MultiplayerHardWorkerRuntime.js'&&row.resolved==='MultiplayerRuntime.js'&&row.external));
for(const name of['AIWorker.js','MultiplayerAIWarmup.js'])assert(receipt.resolutions.some(row=>row.importer===name&&row.resolved==='MultiplayerHardWorkerRuntime.js'&&!row.external));
const originalFetch=globalThis.fetch,originalSelf=globalThis.self,messages=[],listeners=[],fetches=[],checks=[],contexts=[];
let failAsset=null,firstResolve;
const firstResult=new Promise(done=>firstResolve=done);
globalThis.fetch=async input=>{const url=new URL(input);assert.equal(url.protocol,'file:');fetches.push(url.href);
  if(failAsset&&decodeURIComponent(url.pathname).endsWith(failAsset)){failAsset=null;throw new Error('Injected first asset failure');}
  return new Response(await readFile(fileURLToPath(url)),{status:200});};
const initial=serializeEngineState(new GameEngine({playerCount:4,gridSize:5,rulesVersion:'territory-v2',deferTerritoryUpdates:true}));
const event=data=>({data,stopImmediatePropagation(){}}),modelId='multiplayer-hard-v1';
globalThis.self={location:{href:pathToFileURL(receipt.output.path).href},onmessage:null,
  postMessage(message){messages.push(message);if(message.requestId===1&&['RESULT','ERROR'].includes(message.type))firstResolve(message);},
  addEventListener(type,listener){assert.equal(type,'message');listeners.push(listener);assert.equal(globalThis.self.onmessage,null);
    listener(event({type:'WARMUP',strategy:'multiplayer',modelId,context:initial}));
    listener(event({type:'COMPUTE',strategy:'multiplayer',modelId,requestId:1,serializedState:initial,aiPlayer:initial.currentPlayer,topN:0}));}};
try{
  const bundle=await import(pathToFileURL(receipt.output.path));
  let timeout;const first=await Promise.race([firstResult,new Promise((_,reject)=>timeout=setTimeout(()=>reject(new Error('Early message timeout')),5000))]);clearTimeout(timeout);
  assert.equal(first.type,'RESULT');assert.deepEqual(first.moves,[]);assert.equal(first.modelInfo.id,modelId);
  assert.equal(first.modelInfo.implementationId,'multiplayer-hard-cut-resilience-v1');
  assert.equal(first.startupStats.formalDispatchCount,1);assert.equal(first.startupStats.queuedBeforeHandler,true);
  assert.deepEqual(messages.filter(row=>row.requestId===1).map(row=>row.type),['READY','RESULT']);
  assert.equal(globalThis.self.onmessage,null);assert(!messages.some(row=>row.type==='WARMUP_FAILED'));
  checks.push('actual-bundle-early-public-id-ready-result-once','current-worker-handler-captured-without-double-dispatch');
  const context3={playerCount:3,gridSize:5,boardShape:'triangle',rulesVersion:'territory-v2'};
  failAsset='/assets/research-ai/three-player-search-v4-round12.json';
  await assert.rejects(bundle.prepareHardResources(context3),/Injected/);await bundle.prepareHardResources(context3);assert.equal(failAsset,null);
  checks.push('rejected-resource-promise-is-retryable');
  const general=await import('../MultiplayerRuntime.js');
  for(const playerCount of[3,4,5,6])for(const gridSize of[5,7,9,11,15]){
    const context={playerCount,gridSize,boardShape:playerCount===3?'triangle':'hexagon',rulesVersion:'territory-v2'};
    const[a,b]=await Promise.all([bundle.prepareHardResources(context),bundle.prepareHardResources(context)]);
    const medium=await general.createMediumRuntime(context);
    assert.deepEqual(a.medium.policySpec,medium.policySpec);assert.equal(a.medium.modelInfo.id,medium.modelInfo.id);
    assert.equal(b.resourcePromiseReused,true);assert.notEqual(a.medium.policySpec,b.medium.policySpec);
    const one=await bundle.loadMultiplayerRuntime(modelId,context),two=await bundle.loadNativeHardRuntime(context),direct=await general.loadMultiplayerRuntime(modelId,context);
    assert.notEqual(one.ai,two.ai);assert.notEqual(one.ai.fallbackPolicy,two.ai.fallbackPolicy);
    for(const runtime of[one,two,direct]){
      assert.equal(runtime.modelInfo.id,modelId);assert.equal(runtime.modelInfo.implementationId,'multiplayer-hard-cut-resilience-v1');
      assert.equal(runtime.modelInfo.strengthPreservationClaim,false);assert.equal(runtime.ai.timeMs,650);assert.deepEqual(runtime.ai.rolloutPlies,[12,24]);
      assert.deepEqual(runtime.ai.getTopMoves({...context,gameOver:true},'BLACK',5),[]);
    }
    contexts.push({...context,mediumPolicyId:medium.modelInfo.id,policySha256:sha(JSON.stringify(a.medium.policySpec))});
  }
  checks.push('20-medium-policy-specs-identical','direct-runtime-and-bundle-use-same-hard-implementation','fresh-ai-fixed-budget-terminal-behavior');
  for(const modelId of['multiplayer-easy-v1','multiplayer-medium-v1']){
    const runtime=await bundle.loadMultiplayerRuntime(modelId,context3);assert.equal(runtime.modelInfo.id,modelId);
  }
  await assert.rejects(bundle.loadMultiplayerRuntime('multiplayer-ultimate-v1',context3),error=>error.code==='ULTIMATE_NOT_QUALIFIED');
  await assert.rejects(bundle.loadMultiplayerRuntime('multiplayer-not-a-model',context3),/Unsupported/);
  const generic=await bundle.loadMultiplayerRuntime(modelId,{...context3,boardShape:'hexagon'});assert.equal(generic.modelInfo.id,modelId);
  checks.push('external-general-runtime-easy-medium-and-generic-hard','ultimate-admission-and-unknown-id-refusal-retained');
  for(const row of[receipt.output,receipt.manifestFile,receipt.config,receipt.builder,...receipt.inputs,...receipt.evidence])assert.equal(sha(await readFile(row.path)),row.sha256);
  const report={schema:'lifeline-hard-application-bundle-verification-v1',status:'PASS_APPLICATION_BUNDLE_CONTRACT',buildReceipt:{path:buildPath,sha256:sha(await readFile(buildPath)),integrity},
    bundleSha256:receipt.output.sha256,checks,contexts,fetches,earlyMessages:messages,command:process.argv,verifierSha256:sha(await readFile(fileURLToPath(import.meta.url))),
    limits:['Controlled Worker surface and file-backed assets, only topN-zero/terminal Hard decisions; no nontrivial search, browser scheduling, playing strength or latency claim.']};
  await writeFile(resolve(outName),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,checks:checks.length,contexts:contexts.length}));
}finally{globalThis.fetch=originalFetch;if(originalSelf===undefined)delete globalThis.self;else globalThis.self=originalSelf;}
