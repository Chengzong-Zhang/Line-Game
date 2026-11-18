import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir,mkdtemp,readFile,writeFile } from 'node:fs/promises';
import { dirname,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { nativeTargetSourceHashes } from '../../tools/prepare-native-policy-value-data-v1.mjs';
import { runNativePolicyValueFit,nativePolicyValueFitSourceHashes } from '../../tools/train-native-policy-value-v1.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const digest=o=>sha(JSON.stringify(o)),json=o=>Buffer.from(JSON.stringify(o)+'\n');
const ordered=o=>Array.isArray(o)?o.map(ordered):o&&typeof o==='object'
  ?Object.fromEntries(Object.keys(o).sort().map(k=>[k,ordered(o[k])])):o;
const sealed=o=>{const b=JSON.stringify(ordered(o));return Buffer.from(`{"body":${b},"sha256":"${sha(b)}"}`);};
const progressBytes=o=>json({...o,integrity:sha(JSON.stringify(ordered(o)))});
const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const work=await mkdtemp(resolve(repo,'working/tmp/native-pv-controller-fixture-'));
const data=resolve(work,'dataset');await mkdir(data);
const domain={gridSize:5,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',
  rootMode:'classic',rootRulesVersion:'root-v1',protectionRule:'duel-first-unprotected-v1'};
function episode(firstMove) {
  const settings={...domain,startPlayer:'BLACK'},e=new GameEngine({...settings,deferTerritoryUpdates:true});
  e._isReplayingBatch=true;
  const initial=serializeEngineState(e),actions=[],states=[];
  const sequence=firstMove?[{actor:'BLACK',point:[1,0]},{actor:'WHITE',point:null},{actor:'BLACK',point:null}]
    :[{actor:'BLACK',point:null},{actor:'WHITE',point:null}];
  for(const a of sequence) {
    assert.equal(e.currentPlayer,a.actor);const before=serializeEngineState(e);
    states.push({decision_index:actions.length,source_state_sha256:digest(before),actor:a.actor});
    const result=a.point===null?e.skipTurn():e.playMove(a.point);assert.equal(result.success,true);
    actions.push({actor:a.actor,type:a.point===null?'pass':'move',point:a.point,
      before_sha256:digest(before),after_sha256:digest(serializeEngineState(e))});
  }
  assert.equal(e.gameOver,true);e._updateTerritories();
  const area=Object.fromEntries(e.activePlayers.map(p=>[p,e.cachedTerritories[p].area]));
  const max=Math.max(...Object.values(area));
  return {states,raw:json({schema:'lifeline-native-terminal-trajectory-v1',run_id:'fixture',game_id:'fixture',
    source:{generator:'fixture',config_sha256:'a'.repeat(64),generator_source_sha256:'b'.repeat(64)},settings,
    initial_state:initial,initial_state_sha256:digest(initial),actions,
    result:{kind:'natural_terminal',final_state_sha256:digest(serializeEngineState(e)),area,
      leaders:e.activePlayers.filter(p=>area[p]===max)}}),initial:digest(initial)};
}
const a=episode(false),b=episode(true);await writeFile(resolve(data,'a.json'),a.raw);await writeFile(resolve(data,'b.json'),b.raw);
const row=(id,split,ep)=>({id,split,game_group:id+'_game',opening_group:id+'_opening',kind:'native_terminal_value',
  trajectory:{path:id+'.json',sha256:sha(ep.raw)},states:ep.states});
const manifest={schema:'lifeline-native-policy-value-dataset-v1',status:'FROZEN_DATA_NOT_TRAINED',test_only:true,domain,
  source_hashes:await nativeTargetSourceHashes(),shared_initial_states:[a.initial],records:[row('a','train',a),row('b','validation',b)]};
const manifestPath=resolve(data,'manifest.json'),manifestRaw=json(manifest);await writeFile(manifestPath,manifestRaw);
const zeros=(r,c)=>c===undefined?Array(r).fill(0):Array.from({length:r},()=>Array(c).fill(0));
const weights={'input.weight':zeros(64,13),'input.bias':zeros(64),'point1.weight':zeros(64,145),'point1.bias':zeros(64),
  'point2.weight':zeros(1,64),'point2.bias':zeros(1),'pass1.weight':zeros(64,81),'pass1.bias':zeros(64),
  'pass2.weight':zeros(1,64),'pass2.bias':zeros(1),'value1.weight':zeros(64,64),'value1.bias':zeros(64),
  'value2.weight':zeros(1,64),'value2.bias':zeros(1)};
for(let l=0;l<2;l++){weights[`selfs.${l}.weight`]=zeros(64,64);weights[`selfs.${l}.bias`]=zeros(64);
  for(let r=0;r<3;r++)weights[`relations.${l}.${r}.weight`]=zeros(64,64);}
const parent={schema:'lifeline-native-relation-policy-value-v1',size:5,status:'UNTRAINED_VALUE_HEAD',
  value_head_trained:false,runtime_admitted:false,weights};
const parentRaw=sealed(parent),parentPath=resolve(work,'parent.json');await writeFile(parentPath,parentRaw);
const config={schema:'lifeline-native-policy-value-fit-config-v1',datasetRoot:data,manifestPath,
  manifestSha256:sha(manifestRaw),runRoot:resolve(work,'fit'),parentCandidatePath:parentPath,parentCandidateSha256:sha(parentRaw),
  // Deliberately Node: a prepare-only or read-only path must never launch it as Python.
  pythonExecutable:process.execPath,fit:{testOnly:true,size:5,mode:'head_only',device:'cpu',seed:3,batchSize:2,
    learningRate:.001,policyWeight:1,valueWeight:1,totalUpdates:2,absoluteDeadlineEpochMs:Date.now()+120000}};
const configPath=resolve(work,'config.json'),configRaw=json(config);await writeFile(configPath,configRaw);
const options={configPath,expectedConfigSha256:sha(configRaw),resume:false,prepareOnly:true,
  maxNewPrepareRecords:1,maxNewUpdates:0,maxSeconds:60};
const first=await runNativePolicyValueFit(options);assert.equal(first.exitCode,75);assert.equal(first.completedRecords,1);
const priorAttempt=process.env.LIFELINE_SUPERVISOR_ATTEMPT;
let second;
try {
  process.env.LIFELINE_SUPERVISOR_ATTEMPT='2';
  second=await runNativePolicyValueFit(options); // supervisor repeats the same CLI
} finally {
  if(priorAttempt===undefined)delete process.env.LIFELINE_SUPERVISOR_ATTEMPT;
  else process.env.LIFELINE_SUPERVISOR_ATTEMPT=priorAttempt;
}
assert.equal(second.completedRecords,2);assert.equal(second.exitCode,75);
const run=config.runRoot,indexRaw=await readFile(resolve(run,'prepared-index.json')),index=JSON.parse(indexRaw);
const preparedProgress=JSON.parse(await readFile(resolve(run,'progress.json')));
assert.equal(preparedProgress.stage,'prepare');assert.equal(preparedProgress.progress_units,2);
assert.equal(preparedProgress.completed_updates,0);

// Synthetic completed artifacts test only the controller's immutable-byte
// validation path; this is not a torch checkpoint or a fitted model.
const identity='e'.repeat(64),candidate={...parent,schema:'lifeline-native-relation-policy-value-trained-v1',
  status:'FIT_PENDING_STRENGTH_VERIFICATION',value_head_trained:true,identity,step:2,config:config.fit,
  parent_candidate_sha256:config.parentCandidateSha256,dataset_manifest_sha256:config.manifestSha256,
  prepared_index_sha256:sha(indexRaw),validation:{synthetic:true},primary_validation:'excluding_shared_genesis'};
const candidateRaw=sealed(candidate),payload=Buffer.from('synthetic non-torch checkpoint bytes');
const checkpointRaw=sealed({schema:'lifeline-native-policy-value-checkpoint-v1',identity,step:2,
  payload_sha256:sha(payload),payload:payload.toString('base64')});
const finalProgress={schema:'lifeline-native-policy-value-progress-v1',identity:index.identity,stage:'train',status:'COMPLETE',
  progress_units:4,completed_samples:2,total_samples:2,completed_updates:2,total_updates:2,training_identity:identity,
  training_rows:5,train_rows:2,validation_rows:3};
const receipt={schema:'lifeline-native-policy-value-fit-receipt-v1',status:'FIT_COMPLETE_NOT_ADMITTED',
  config_sha256:sha(configRaw),manifest_sha256:config.manifestSha256,parent_candidate_sha256:config.parentCandidateSha256,
  prepared_index_sha256:sha(indexRaw),candidate_sha256:sha(candidateRaw),checkpoint_sha256:sha(checkpointRaw),
  identity,completed_updates:2,source_hashes:await nativePolicyValueFitSourceHashes(config.pythonExecutable),
  validation:candidate.validation,runtime_admitted:false,strength_verified:false};
const artifacts={'candidate.json':candidateRaw,'native-pv-checkpoint.json':checkpointRaw,
  'progress.json':progressBytes(finalProgress),'fit-receipt.json':json(receipt)};
for(const [name,raw] of Object.entries(artifacts))await writeFile(resolve(run,name),raw);
const realNow=Date.now;
try {
  Date.now=()=>config.fit.absoluteDeadlineEpochMs+1;
  const done=await runNativePolicyValueFit({...options,resume:true,prepareOnly:false});
  assert.equal(done.exitCode,0);assert.ok(done.verification.startsWith('Read-only'));
} finally {Date.now=realNow;}
for(const [name,raw] of Object.entries(artifacts))assert.deepEqual(await readFile(resolve(run,name)),raw);
await writeFile(resolve(run,'candidate.json'),Buffer.from('corrupt'));
await assert.rejects(runNativePolicyValueFit({...options,resume:true}),/hash/);
await writeFile(resolve(run,'candidate.json'),candidateRaw);
await assert.rejects(runNativePolicyValueFit({...options,resume:true,expectedConfigSha256:'f'.repeat(64)}),/config byte hash/);
console.log(JSON.stringify({status:'PASS_NATIVE_PV_CONTROLLER_PREPARE_AND_READONLY',fixture_root:work,
  scope:'g5 engineering preparation and synthetic immutable-byte acceptance only; no Python, torch, optimizer, real checkpoint or strength'}));
