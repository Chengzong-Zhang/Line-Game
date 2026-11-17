import assert from 'node:assert/strict';
import {localAIWorkerRoute,createLocalAIWorker} from '../LocalAIWorkerFactory.js';
const hard={strategy:'multiplayer',modelId:'multiplayer-hard-v1'}, medium={strategy:'multiplayer',modelId:'multiplayer-medium-v1'}, greedy={strategy:'greedy'};
const cases=[];
for(const playerCount of [3,4,5,6]) for(const rulesVersion of ['territory-v2','territory-v3']) for(const explicitTurnOrder of [false,true]) {
 const context={playerCount,rulesVersion,gridSize:5,boardShape:playerCount===3?'triangle':'hexagon',explicitTurnOrder,turnOrder:['PURPLE','BLACK','WHITE','GREEN','BLUE','YELLOW'].slice(0,playerCount)};
 const profiles=Array(playerCount).fill(greedy);profiles[playerCount-1]=hard;
 const route=localAIWorkerRoute(context,profiles);
 assert.equal(route.kind,explicitTurnOrder?'native-hard-source-turn-order':'native-hard-source');
 assert.match(route.url.pathname,/\/MultiplayerHardWorkerEntry\.js$/);
 assert.equal(route.url.searchParams.get('v'),explicitTurnOrder?'20261030-turn-order-r1':'20261117-native-ai-r1');
 class WorkerMock {constructor(url,options){this.url=url;this.options=options;}}
 const worker=createLocalAIWorker(context,profiles,WorkerMock);assert.equal(worker.url.href,route.url.href);assert.deepEqual(worker.options,{type:'module'});
 assert.equal(localAIWorkerRoute(context,Array(playerCount).fill(medium)).kind,'ordinary');
 assert.equal(localAIWorkerRoute(context,[...Array(playerCount).fill(greedy),hard]).kind,'ordinary','inactive seat does not select Hard');
 cases.push({playerCount,rulesVersion,explicitTurnOrder,kind:route.kind});
}
for(const context of [
 {playerCount:3,rulesVersion:'territory-v3',gridSize:5,boardShape:'diamond'},
 {playerCount:4,rulesVersion:'territory-v3',gridSize:5,boardShape:'triangle'},
 {playerCount:7,rulesVersion:'territory-v3',gridSize:5,boardShape:'hexagon'},
 {playerCount:3,rulesVersion:'territory-v3',gridSize:4,boardShape:'triangle'},
 {playerCount:3,rulesVersion:'territory-v3',gridSize:16,boardShape:'triangle'},
 {playerCount:3,rulesVersion:'territory-v1',gridSize:5,boardShape:'triangle'}]) {
 const r=localAIWorkerRoute(context,[hard]);assert.equal(r.kind,'ordinary');assert.match(r.url.pathname,/\/AIWorker\.js$/);
}
console.log(JSON.stringify({status:'PASS',nativeCases:cases.length,unsupportedCases:6,scope:'route selection and captured Worker only'}));
