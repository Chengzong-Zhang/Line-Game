// Pure, short engineering fixture: actual v2 worker body, stubbed model/search,
// synthetic clock and state. No browser, model forward, training or server.
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { PLAY_SEARCH, requireLabConfig, requireLabRequest, requireCandidateMetadata,
  searchTimeBeforeDeadline } from './native-pv-play-lab-v2/budget.mjs';
import { applyTimedLabAction } from './native-pv-play-lab-v2/transaction.mjs';
import { verifyNativePvPlaySessionV2 } from './verify-native-pv-play-session-v2.mjs';
import { GameEngine } from '../web前端/GameEngine.js';
import { GameController } from '../web前端/GameController.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const workerPath = resolve(repo, 'web/tools/native-pv-play-lab-v2/worker.mjs');
const appPath = resolve(repo, 'web/tools/native-pv-play-lab-v2/app.mjs');
const builderPath = resolve(repo, 'web/tools/build-native-pv-play-lab-v2.mjs');
const expected = { timeMs:7500, maxSimulations:1024, maxNodes:2048, maxDepth:16,
  proofTimeMs:75, cPuct:1.4, priorMix:0.05 };
assert.deepEqual(PLAY_SEARCH, expected);
const candidate = 'a'.repeat(64), identity = 'b'.repeat(64);
const config = { kind:'native-policy-value-search', candidateSha256:candidate, candidateIdentity:identity,
  candidateURL:'../../assets/candidate.json', search:PLAY_SEARCH };
const state = { currentPlayer:'BLACK', positionRevision:1 };
const stateSha256 = createHash('sha256').update(JSON.stringify(state)).digest('hex');
const request = { type:'COMPUTE', requestId:'fixture', candidateSha256:candidate,
  stateSha256, serializedState:state, deadlineEpochMs:110000 };
requireLabConfig(config); requireLabRequest(config, request);
requireCandidateMetadata(config, { identity, size:11, test_only:false, runtime_admitted:false });
assert.equal(searchTimeBeforeDeadline(110000, 100000), 7500);
assert.equal(searchTimeBeforeDeadline(110000, 102000), 7250);
assert.throws(() => searchTimeBeforeDeadline(110000, 109250), /Insufficient/);
assert.throws(() => requireLabConfig({ ...config, search:{ ...expected, maxSimulations:64 } }), /search configuration/);
assert.throws(() => requireLabRequest(config, { ...request, candidateSha256:'c'.repeat(64) }), /compute request/);
assert.throws(() => requireCandidateMetadata(config, { identity:'c'.repeat(64), size:11, test_only:false, runtime_admitted:false }), /identity/);
assert.throws(() => requireCandidateMetadata(config, { identity, size:11, test_only:false, runtime_admitted:true }), /identity/);

let workerSource = await readFile(workerPath, 'utf8');
const imports = [
  "import { LAB_CONFIG } from './config.mjs';",
  "import { nativePvPlayDecision } from './decision.mjs';",
  "import { createPinnedTrainedNativePolicyValueReference } from '../native-policy-value-trained-inference-v1.mjs';",
  "import { requireLabConfig, requireLabRequest, requireCandidateMetadata, searchTimeBeforeDeadline } from './budget.mjs';",
];
for (const line of imports) {
  assert.equal(workerSource.split(line).length, 2, `worker import drift: ${line}`);
  workerSource = workerSource.replace(line, '');
}
assert.equal(workerSource.split('import.meta.url').length, 2, 'worker module URL seam changed');
workerSource = workerSource.replace('import.meta.url', "'https://fixture.invalid/web/tools/relation-play-lab-20261118/worker.mjs'");
const prefix = 'const {LAB_CONFIG,nativePvPlayDecision,createPinnedTrainedNativePolicyValueReference,requireLabConfig,requireLabRequest,requireCandidateMetadata,searchTimeBeforeDeadline}=globalThis.fixture;\n';
const fixtureScript = new vm.Script(prefix + workerSource, { filename:workerPath });
async function simulated({ input=request, settings=config, metadata={identity,size:11,test_only:false,runtime_admitted:false},
  now=100000, expireDuringSearch=false, expireDuringFinalDigest=false }={}) {
  const messages=[], calls=[]; let current=now, digests=0;
  const reference = { metadata };
  const fixture = { LAB_CONFIG:settings, requireLabConfig, requireLabRequest, requireCandidateMetadata, searchTimeBeforeDeadline,
    createPinnedTrainedNativePolicyValueReference:async () => reference,
    nativePvPlayDecision:(ref, observed, search, time) => {
      calls.push({ ref, observed, search, time }); if (expireDuringSearch) current=input.deadlineEpochMs;
      return { point:[0,1], selectedIndex:1, positionRevision:1, rulesVersion:'territory-v3',
        protectionRule:'duel-first-unprotected-v1', currentPlayer:state.currentPlayer, rootStateIdentity:'fixture',
        legal:[true,true], decisionSource:'FIXTURE', searchStats:{root_state_sha256:stateSha256} };
    } };
  const crypto = { subtle:{ digest:async (...args) => {
    digests++; if (expireDuringFinalDigest && digests === 2) current=input.deadlineEpochMs;
    return webcrypto.subtle.digest(...args);
  } } };
  const self = { postMessage:message => messages.push(message) };
  const context = vm.createContext({ fixture, crypto, self, TextEncoder, Uint8Array, URL,
    performance:{ timeOrigin:0, now:() => current },
    fetch:async () => ({ok:true,arrayBuffer:async () => new Uint8Array([1]).buffer}) });
  // The import URL is only used to form a fetch URL; no real request is made.
  fixtureScript.runInContext(context);
  await self.onmessage({data:input});
  return { messages, calls };
}

let simulatedRun = await simulated();
assert.equal(simulatedRun.messages[0].type, 'RESULT'); assert.equal(simulatedRun.calls.length, 1);
assert.equal(simulatedRun.calls[0].time, 7500); assert.deepEqual(simulatedRun.calls[0].search, expected);
simulatedRun = await simulated({ now:102000 });
assert.equal(simulatedRun.messages[0].type, 'RESULT'); assert.equal(simulatedRun.calls[0].time, 7250);
for (const options of [
  { now:109250 },
  { input:{...request,candidateSha256:'c'.repeat(64)} },
  { input:{...request,stateSha256:'c'.repeat(64)} },
  { settings:{...config,search:{...expected,maxNodes:64}} },
  { metadata:{identity:'c'.repeat(64),size:11,test_only:false,runtime_admitted:false} },
  { metadata:{identity,size:11,test_only:false,runtime_admitted:true} },
  { expireDuringSearch:true },
  { expireDuringFinalDigest:true },
]) {
  simulatedRun = await simulated(options);
  assert.equal(simulatedRun.messages.length, 1); assert.equal(simulatedRun.messages[0].type, 'ERROR');
}
const app = await readFile(appPath, 'utf8'), builder = await readFile(builderPath, 'utf8');
assert.ok(app.includes('deadline: started + 10000'), 'Shared host must retain its 10 second turn deadline');
assert.ok(builder.includes('search:PLAY_SEARCH') && builder.includes("native-pv-play-lab-v2/budget.mjs"),
  'Builder must bind the same budget validated by the worker');
assert.ok(builder.includes("storagePrefix:'lifeline-native-pv-play-lab-v2'")
  && builder.includes("native-pv-play-lab-v2');await mkdir(base"), 'V2 storage and output isolation required');
assert.ok(app.includes('applyTimedLabAction({ controller, actions') && app.includes('if (restoring || !gameId) return;'),
  'V2 host must route AI actions through the transaction and suppress tentative feedback');
assert.ok(app.includes('if (!gameId || closing || hardFault) return false;')
  && app.includes("error?.code === 'LAB_ROLLBACK_FAILED'") && app.includes('hardFault = true;')
  && app.includes('if (!ready || operating || hardFault) return;'),
  'Unrecoverable rollback must lock persistence and game operations');

const settings={gridSize:11,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',rootMode:'classic',
  rootRulesVersion:'root-v1',protectionRule:'duel-first-unprotected-v1',startPlayer:'BLACK'};
function controllerFixture(seedPass=false) {
  let clock=100, restoring=false, storage='unchanged';
  const actions=[];
  const controller={engine:new GameEngine({...settings,deferTerritoryUpdates:true})};
  if(seedPass){assert.equal(controller.engine.skipTurn().success,true);actions.push({actor:'BLACK',type:'skip',point:null});}
  function feedback(){if(!restoring){actions.push({unexpected:true});storage='tentative persisted';}}
  controller.applyRemoteMove=point=>{const result=controller.engine.playMove(point);clock=10100;feedback();return result;};
  controller.skipTurn=()=>{const result=controller.engine.skipTurn();clock=10100;feedback();return result;};
  controller.restoreMatchState=({actions:rows})=>{controller.engine=new GameEngine({...settings,deferTerritoryUpdates:true});
    for(const row of rows){const r=row.type==='player_skip'?controller.engine.skipTurn():controller.engine.playMove(row.point);assert.equal(r.success,true);}
    return {success:true};};
  return {controller,actions,now:()=>clock,setClock:v=>{clock=v;},setRestoring:v=>{restoring=v;},storage:()=>storage};
}
for(const isPass of [false,true]) {
  const fixture=controllerFixture(isPass), before=JSON.stringify(serializeEngineState(fixture.controller.engine));
  const oldActions=structuredClone(fixture.actions), oldStorage=fixture.storage();
  assert.throws(()=>applyTimedLabAction({...fixture, settings, point:isPass?null:[1,0], deadline:10000,
    isCurrent:()=>true, commit:()=>{throw Error('late action must never reach commit');}}), /deadline expired/);
  assert.equal(JSON.stringify(serializeEngineState(fixture.controller.engine)),before);
  assert.deepEqual(fixture.actions,oldActions); assert.equal(fixture.storage(),oldStorage);
  assert.equal(fixture.controller.engine.gameOver,false, 'late terminal PASS must be rolled back');
}
{
  const fixture=controllerFixture(),before=JSON.stringify(serializeEngineState(fixture.controller.engine));
  fixture.controller.applyRemoteMove=point=>fixture.controller.engine.playMove(point);
  assert.throws(()=>applyTimedLabAction({...fixture,settings,point:[1,0],deadline:10000,isCurrent:()=>true,
    commit:({actor})=>{fixture.actions.push({actor,type:'move',point:[1,0]});fixture.setClock(10000);}}), /deadline expired/);
  assert.equal(JSON.stringify(serializeEngineState(fixture.controller.engine)),before);
  assert.deepEqual(fixture.actions,[]); assert.equal(fixture.storage(),'unchanged');
}
{
  const fixture=controllerFixture();fixture.controller.restoreMatchState=()=>({success:false});
  assert.throws(()=>applyTimedLabAction({...fixture,settings,point:[1,0],deadline:10000,isCurrent:()=>true,
    commit:()=>{throw Error('late action must not reach commit');}}), e=>e.code==='LAB_ROLLBACK_FAILED');
  assert.deepEqual(fixture.actions,[]);assert.equal(fixture.storage(),'unchanged');
}
// Real controller + native engine, with a minimal canvas/renderer substitute;
// no browser or actual drawing is involved. Rendering failure is injected at
// the real controller's _syncSnapshot boundary.
{
  class Canvas { constructor(){this.style={};this.parentElement=null;this.classList={add(){},remove(){},toggle(){}};}
    getContext(){return {setTransform(){}};} getBoundingClientRect(){return {width:500,height:500};}
    setAttribute(){} removeAttribute(){} }
  const savedGlobals={canvas:globalThis.HTMLCanvasElement,document:globalThis.document,window:globalThis.window};
  globalThis.HTMLCanvasElement=Canvas;
  globalThis.document={createElement:()=>new Canvas(),body:{classList:{add(){},remove(){}}},visibilityState:'visible'};
  globalThis.window={innerWidth:1024,devicePixelRatio:1};
  try {
    for (const mode of ['move','terminal-pass','render-error']) {
      let restoring=false,clock=100,active=true,storage='original',drawFail=mode==='render-error'; const actions=[];
      const c=new GameController(new Canvas(),{engine:settings,
        onActionFeedback:()=>{if(!restoring)storage='unexpected write';},onNetworkError:()=>{active=false;}});
      c.renderer={invalidate(){},render(){if(drawFail){drawFail=false;throw Error('fixture render failure');}}};
      c._syncCanvasInteractivity=()=>{}; c._scheduleTerritoryRefresh=()=>{};
      if(mode==='terminal-pass'){assert.equal(c.engine.skipTurn().success,true);actions.push({actor:'BLACK',type:'skip',point:null});}
      const before=JSON.stringify(serializeEngineState(c.engine)), oldActions=structuredClone(actions);
      if(mode!=='render-error') {
        const method=mode==='terminal-pass'?'skipTurn':'playMove', original=c.engine[method].bind(c.engine);
        c.engine[method]=(...args)=>{const result=original(...args);clock=10001;return result;};
      }
      assert.throws(()=>applyTimedLabAction({controller:c,actions,settings,point:mode==='terminal-pass'?null:[1,0],
        deadline:10000,now:()=>clock,isCurrent:()=>active,setRestoring:value=>{restoring=value;},
        commit:()=>{throw Error('must not commit');}}),/deadline expired/);
      assert.equal(JSON.stringify(serializeEngineState(c.engine)),before, `${mode} full state`);
      assert.deepEqual(actions,oldActions);assert.equal(storage,'original');assert.equal(c.engine.gameOver,false);
    }
  } finally {
    for(const [key,value] of Object.entries({HTMLCanvasElement:savedGlobals.canvas,document:savedGlobals.document,window:savedGlobals.window})) {
      if(value===undefined)delete globalThis[key];else globalThis[key]=value;
    }
  }
}
{
  const engine=new GameEngine({...settings,deferTerritoryUpdates:true});
  const body={format:'lifeline-native-pv-play-session-v2',candidateSha256:candidate,candidateIdentity:identity,
    settings,humanSeat:'BLACK',gameId:'fixture',actions:[],finalState:serializeEngineState(engine)};
  const seal=b=>({body:b,integrity:createHash('sha256').update(JSON.stringify(b)).digest('hex')});
  assert.equal(verifyNativePvPlaySessionV2(seal(body),candidate).actions,0);
  assert.throws(()=>verifyNativePvPlaySessionV2(seal({...body,format:'lifeline-native-pv-play-session-v1'}),candidate),/scope/);
  assert.throws(()=>verifyNativePvPlaySessionV2(seal(body),'c'.repeat(64)),/scope/);
  const initial=serializeEngineState(engine),stateHash=createHash('sha256').update(JSON.stringify(initial)).digest('hex');
  const mask=Array(engine.validPositions.length+1).fill(false);
  for(const move of engine.getLegalMoves())mask[engine._keyToIdx.get(move.point.join(','))]=true;
  mask[engine.validPositions.length]=true;
  const indices=mask.flatMap((valid,index)=>valid?[index]:[]), selected=indices[0],point=engine.validPositions[selected];
  const roots=indices.map(index=>({index,action:index===engine.validPositions.length?{type:'pass',point:null}
    :{type:'move',point:engine.validPositions[index]},visits:0,network_leaves:0,terminal_leaves:0,proven_leaves:0,valueSum:0,prior:null}));
  const stats={schema:'lifeline-native-policy-value-search-v1',root_state_sha256:stateHash,root_player:'BLACK',
    runtime_admitted:false,test_only:false,policy_mask:false,policy_target:null,legal_mask:mask,selected_index:selected,
    selected_action:{type:'move',point},roots,decision_source:'LEGAL_FALLBACK',budget:{...expected,simulations:0,elapsedMs:2,
      forceRootCoverage:true,proveLeafPassWins:true}};
  assert.equal(engine.playMove(point).success,true);
  const aiBody={...body,humanSeat:'WHITE',finalState:serializeEngineState(engine),actions:[{actor:'BLACK',type:'move',point,
    ai:{candidateSha256:candidate,requestId:'fixture',source:'LEGAL_FALLBACK',decisionSource:'LEGAL_FALLBACK',
      returnedMs:5,acceptedMs:6,searchStats:stats}}]};
  assert.equal(verifyNativePvPlaySessionV2(seal(aiBody),candidate).ai,1);
  const wrongBudget=structuredClone(aiBody);wrongBudget.actions[0].ai.searchStats.budget.maxNodes=64;
  assert.throws(()=>verifyNativePvPlaySessionV2(seal(wrongBudget),candidate),/v2 budget/);
  const late=structuredClone(aiBody);late.actions[0].ai.acceptedMs=10000;
  assert.throws(()=>verifyNativePvPlaySessionV2(seal(late),candidate),/late action/);
}
console.log(JSON.stringify({status:'PASS_PURE_WORKER_FIXTURE', search:PLAY_SEARCH, outer_deadline_ms:10000,
  return_reserve_ms:750, cases:['full-budget','reduced-time-by-deadline','expired-before-search','wrong-candidate',
    'wrong-state-digest','wrong-budget','wrong-identity','runtime-admitted','expired-during-search','expired-before-post',
    'late-move-rollback','late-terminal-pass-rollback','late-record-rollback','rollback-failure-hard-lock-contract','real-controller-rollback',
    'controller-render-error-reentry','v2-session-replay'],
  scope:'Synthetic clock/model/search; real controller and engine with stubbed canvas/rendering; no browser, real inference or build.'}));
