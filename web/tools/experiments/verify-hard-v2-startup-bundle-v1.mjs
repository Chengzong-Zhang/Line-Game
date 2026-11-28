// Verify emitted bundle provenance and actual bundled resource/Worker behavior.
// Searches are deliberately topN=0 or terminal; browser latency remains separate.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const [rootName,outName]=process.argv.slice(2);assert(rootName&&outName);const root=resolve(rootName),out=resolve(outName);
const sha=x=>createHash('sha256').update(x).digest('hex'),prep=JSON.parse(await readFile(resolve(root,'preparation.json')));
const{integrity,...body}=prep;assert.equal(integrity,sha(JSON.stringify(body)));assert(prep.bundle);
for(const row of prep.sources)assert.equal(sha(await readFile(row.path)),row.sha256);
const source=name=>prep.sources.find(x=>x.name===name),checks=[],contexts=[],calls=[];
const sourceMap=JSON.parse(await readFile(source('startup-bundle-map').path));
assert.equal(sourceMap.sources.length,19);assert.equal(sourceMap.sourcesContent.length,19);
assert.deepEqual(sourceMap.sourcesContent.map(sha).sort(),prep.bundle.inputSources.map(row=>row.transformedSha256).sort());
for(const row of prep.bundle.inputSources){
 const original=await readFile(row.path,'utf8');assert.equal(sha(original),row.sha256);
 assert.equal(sha(original.replaceAll('import.meta.url',`new URL(${JSON.stringify(row.url)}, self.location.href).href`)),row.transformedSha256);
}
for(const value of[prep.bundle.tool.package,prep.bundle.tool.lock,prep.bundle.tool.binary])assert.equal(sha(await readFile(value.path)),value.sha256);
const metadataBytes=await readFile(prep.bundle.metadataRef.path);assert.equal(sha(metadataBytes),prep.bundle.metadataRef.sha256);
const metadata=JSON.parse(metadataBytes);assert.equal(Object.keys(metadata.inputs).length,19);
const external=Object.values(metadata.outputs).flatMap(row=>row.imports).filter(row=>row.external);
assert.deepEqual(external.map(row=>row.path.split('?')[0]).sort(),['HexPlayerRuntime','ModelFreeAI','ResearchAI'].map(name=>`/isolated/web/web前端/${name}.js`).sort());
checks.push('19-sourcemap-inputs-match-exact-declared-transform','tool-lock-and-binary-hashes','no-internal-module-network-imports');
const routes=new Map(prep.sources.map(row=>[row.url,row]));let failRoute=null;
const oldFetch=globalThis.fetch,oldSelf=globalThis.self;
globalThis.fetch=async input=>{
 const url=new URL(input),route=decodeURIComponent(url.pathname);calls.push(url.href);
 if(failRoute===route){failRoute=null;throw new Error('Injected first asset fetch failure');}
 const bytes=url.protocol==='file:'?await readFile(fileURLToPath(url)):(assert.equal(url.origin,'https://isolated.invalid'),await readFile(routes.get(route)?.path));
 return new Response(bytes,{status:200});
};
const {GameEngine}=await import(pathToFileURL(source('frozen/web/web前端/GameEngine.js').path));
const {serializeEngineState}=await import(pathToFileURL(source('frozen/web/web前端/AIStateProtocol.js').path));
const state=serializeEngineState(new GameEngine({playerCount:4,gridSize:5,rulesVersion:'territory-v2',deferTerritoryUpdates:true}));
const messages=[],listeners=[];let originalHandlerObservedAtEarly=null,resolveFirst;
const firstResult=new Promise(done=>resolveFirst=done);
const event=data=>({data,stopImmediatePropagation(){}});
const modelId='multiplayer-hard-heuristic-deadline-v2-experiment';
globalThis.self={location:{href:'https://isolated.invalid'+prep.bundle.entryUrl},onmessage:null,
 postMessage(message){messages.push(message);if(message.requestId===1&&['RESULT','ERROR'].includes(message.type))resolveFirst(message);},
 addEventListener(type,fn){assert.equal(type,'message');listeners.push(fn);originalHandlerObservedAtEarly=globalThis.self.onmessage;
  fn(event({type:'WARMUP',strategy:'multiplayer',modelId,context:state}));
  fn(event({type:'COMPUTE',strategy:'multiplayer',modelId,requestId:1,serializedState:state,aiPlayer:state.currentPlayer,topN:0}));}};
try{
 const bundle=await import(pathToFileURL(source('startup-bundle').path));
 let timer;const result=await Promise.race([firstResult,new Promise((_,reject)=>timer=setTimeout(()=>reject(new Error('Bundled early delivery timeout')),5000))]);clearTimeout(timer);
 assert.equal(result.type,'RESULT');assert.deepEqual(result.moves,[]);assert.equal(originalHandlerObservedAtEarly,null);
 assert.equal(result.startupStats.queuedBeforeHandler,true);assert.equal(result.startupStats.formalDispatchCount,1);
 assert.deepEqual(messages.filter(row=>row.requestId===1).map(row=>row.type),['READY','RESULT']);
 checks.push('actual-bundle-early-compute-and-warmup-queue','actual-bundle-formal-identity-ready-result-once');
 const context3={playerCount:3,gridSize:5,boardShape:'triangle',rulesVersion:'territory-v2'};
 failRoute='/isolated/web/web前端/assets/research-ai/three-player-search-v4-round12.json';
 await assert.rejects(bundle.prepareHardResources(context3),/Injected/);await bundle.prepareHardResources(context3);assert.equal(failRoute,null);
 checks.push('actual-bundle-first-asset-failure-retry');
 const oracle=await import(pathToFileURL(source('frozen/web/web前端/MultiplayerRuntime.js').path));
 for(const playerCount of[3,4,5,6])for(const gridSize of[5,7,9,11,15]){
  const context={playerCount,gridSize,boardShape:playerCount===3?'triangle':'hexagon',rulesVersion:'territory-v2'};
  const[a,b]=await Promise.all([bundle.prepareHardResources(context),bundle.prepareHardResources(context)]),expected=await oracle.createMediumRuntime(context);
  assert.deepEqual(a.medium.policySpec,expected.policySpec);assert.equal(a.medium.modelInfo.id,expected.modelInfo.id);
  assert.equal(b.resourcePromiseReused,true);assert.notEqual(a.medium.policySpec,b.medium.policySpec);
  const one=await bundle.loadMultiplayerRuntime(modelId,context),two=await bundle.loadMultiplayerRuntime(modelId,context);
  assert.notEqual(one.ai,two.ai);assert.notEqual(one.ai.fallbackPolicy,two.ai.fallbackPolicy);assert.equal(one.ai.timeMs,650);assert.deepEqual(one.ai.rolloutPlies,[12,24]);
  assert.deepEqual(one.ai.getTopMoves({...context,gameOver:true},'BLACK',5),[]);
  contexts.push({...context,policyId:a.medium.modelInfo.id,policySha256:sha(JSON.stringify(a.medium.policySpec))});
 }
 checks.push('20-bundled-policy-specs-and-ids-equal-frozen-medium','bundled-clones-new-ai-budget-and-terminal-short-circuit');
 for(const fn of listeners)fn(event({type:'GET_HARD_STARTUP_DIAGNOSTICS',diagnosticRequestId:2}));
 const diagnostic=messages.find(row=>row.diagnosticRequestId===2);assert.equal(diagnostic.pendingCount,0);assert.deepEqual(diagnostic.forwarded.map(row=>row.type),['WARMUP','COMPUTE']);
 assert(diagnostic.forwarded.every(row=>row.dispatchCount===1));assert.equal(globalThis.self.onmessage,null);
 const output={schema:'lifeline-hard-v2-startup-bundle-node-v1',status:'PASS_BUNDLE_SOURCE_MAP_RESOURCE_SPECS_AND_EARLY_MESSAGES',preparationIdentity:integrity,
  bundleSha256:source('startup-bundle').sha256,sourceMapSha256:source('startup-bundle-map').sha256,tool:prep.bundle.tool,
  checks,contexts,fetchCalls:calls,earlyMessages:messages,command:process.argv,verifierSha256:sha(await readFile(fileURLToPath(import.meta.url))),
  limits:['Actual emitted bundle was imported and exercised with file-backed asset responses and a controlled Worker surface.',
   'Only topN=0/terminal paths execute; no nontrivial search, rollout strength, native browser scheduling or latency claim.']};
 await writeFile(out,JSON.stringify(output,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:output.status,checks:checks.length,contexts:contexts.length}));
}finally{globalThis.fetch=oldFetch;if(oldSelf===undefined)delete globalThis.self;else globalThis.self=oldSelf;}
