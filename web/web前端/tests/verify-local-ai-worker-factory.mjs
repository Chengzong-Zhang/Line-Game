import assert from 'node:assert/strict';
import { localAIWorkerRoute, createLocalAIWorker } from '../LocalAIWorkerFactory.js';
const hard={strategy:'multiplayer',modelId:'multiplayer-hard-v1'},medium={...hard,modelId:'multiplayer-medium-v1'};
const context={playerCount:4,gridSize:15,boardShape:'hexagon',rulesVersion:'territory-v2'};
const route=localAIWorkerRoute(context,[null,medium,hard,null]);
assert.equal(route.kind,'native-hard-bundle');assert.match(route.url.pathname,/MultiplayerHardAIWorker\.bundle\.mjs$/);
assert.equal(route.url.searchParams.get('v'),'20261029-topology-round5');
assert(!route.url.pathname.includes('/isolated/'));
const ordinaryRoute=localAIWorkerRoute(context,[medium]);
assert.equal(ordinaryRoute.kind,'ordinary');assert.equal(ordinaryRoute.url.searchParams.get('v'),'20261029-topology-round5');
for(const playerCount of[3,4,5,6])for(const gridSize of[5,7,9,11,15]){
  const native={...context,playerCount,gridSize,boardShape:playerCount===3?'triangle':'hexagon'};
  assert.equal(localAIWorkerRoute(native,[medium,hard]).kind,'native-hard-bundle');
  assert.equal(localAIWorkerRoute(native,[medium,medium]).kind,'ordinary');
  assert.equal(localAIWorkerRoute({...native,boardShape:native.boardShape==='triangle'?'hexagon':'triangle'},[hard]).kind,'ordinary');
}
for(const invalid of[null,{...context,playerCount:2},{...context,gridSize:16},{...context,gridSize:5.5},{...context,rulesVersion:'territory-v1'}])
  assert.equal(localAIWorkerRoute(invalid,[hard]).kind,'ordinary');
assert.equal(localAIWorkerRoute({...context,playerCount:3,boardShape:'triangle'},[null,null,null,hard]).kind,'ordinary');
for(const changed of[{...context,gridSize:9},{...context,playerCount:5},{...context,rulesVersion:'territory-v1'}])
  assert.notEqual(route.identity,localAIWorkerRoute(changed,[null,medium,hard,null]).identity);
assert.notEqual(route.identity,localAIWorkerRoute(context,[null,hard,medium,null]).identity);
class FakeWorker{constructor(url,options){this.url=url;this.options=options;}}
const worker=createLocalAIWorker(context,[null,medium,hard,null],FakeWorker);
assert.equal(worker.url.href,route.url.href);assert.deepEqual(worker.options,{type:'module'});
assert.throws(()=>createLocalAIWorker(context,[hard],null),/unavailable/);
console.log(JSON.stringify({status:'PASS_LOCAL_AI_WORKER_FACTORY',nativeContexts:20,scope:'Pure active-match routing; no browser, model, search or latency measurement'}));
