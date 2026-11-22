// Native G5 configuration and synthetic launch-gate tests only. No real model/search.
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,readFile,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { makeBatchConfigs, put } from './prepare-FINAL-TRANSFER-v1-20261122-r4.mjs';
import { validatePrepared } from './run-FINAL-TRANSFER-v3-20261122-checked.mjs';
import { main as v8Main } from '../../web/tools/run-native-pv-arena-v8.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex'),digest=x=>sha(JSON.stringify(x));
const dir=await mkdtemp(resolve('working/tmp/final-transfer-v3-test-'));
// Crash-before-publish leaves an orphan temp; retries still publish one exact file.
const atomicPath=resolve(dir,'atomic.json'),atomicValue={fixture:true,count:32};
await writeFile(atomicPath+'.interrupted.tmp','incomplete trailing write');
const concurrentHashes=await Promise.all([put(atomicPath,atomicValue),put(atomicPath,atomicValue)]);
assert.equal(concurrentHashes[0],concurrentHashes[1]);
const atomicBytes=await readFile(atomicPath);
assert.equal(await put(atomicPath,atomicValue),sha(atomicBytes));
await assert.rejects(put(atomicPath,{fixture:true,count:16}),/Existing frozen file differs/);
assert.deepEqual(await readFile(atomicPath),atomicBytes);
const fixtureProfile={strategy:'native-pv-puct-v1',candidatePath:resolve(dir,'fake.json'),candidateSha256:'a'.repeat(64),
 testOnly:true,timeLimitMs:10000,searchTimeMs:7500,maxSimulations:64,maxNodes:128,maxDepth:4,cPuct:1,priorMix:0,proofTimeMs:0};
const openings=[[1,0],[2,0],[0,1],[0,2]].map((point,i)=>({id:`fixture-${i+1}`,
 actions:[{type:'move',actor:'BLACK',point}]}));
const cfgs=makeBatchConfigs(openings,Array.from({length:5},()=>fixtureProfile));
assert.deepEqual(cfgs.map(x=>[x.openings.length,x.schedule.length]),[[2,16],[2,16]]);
assert.equal(new Set(cfgs.flatMap(x=>x.schedule.map(g=>g.id))).size,32);
const perOpponent=Array(5).fill(0);
for(const c of cfgs)for(const g of c.schedule){assert([g.blackProfileIndex,g.whiteProfileIndex].includes(0));
 perOpponent[g.blackProfileIndex===0?g.whiteProfileIndex:g.blackProfileIndex]++;}
assert.deepEqual(perOpponent.slice(1),[8,8,8,8]);
let actualWorkers=0;
const selected={candidatePath:fixtureProfile.candidatePath,candidateSha256:fixtureProfile.candidateSha256,
 identity:'b'.repeat(64),embeddedBodySha256:'c'.repeat(64),size:5,testOnly:true,step:1,mode:'joint'};
const hooks={assets:{byProfile:Object.fromEntries([0,1,2,3,4].map(i=>[i,selected])),sourceHashes:{}},
 sessionFactory:()=>{actualWorkers++;throw Error('No worker should start in configuration test');}};
const g5={gridSize:5,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',rootMode:'classic',
 deferTerritoryUpdates:true,protectionRule:'duel-first-unprotected-v1'};
for(let i=0;i<2;i++){
 const config={...cfgs[i],settings:g5,fixture:true},file=resolve(dir,`cfg-${i}.json`),run=resolve(dir,`run-${i}`);
 await writeFile(file,JSON.stringify(config));
 assert.equal(await v8Main(['--config',file,'--run-root',run,'--fixture','--max-new-units','0'],hooks),75);
 const progress=JSON.parse(await readFile(resolve(run,'progress.json'),'utf8'));assert.equal(progress.planned_games,16);
}
const bad={...cfgs[0],settings:g5,fixture:true,openings,schedule:cfgs.flatMap(c=>c.schedule)},badPath=resolve(dir,'bad.json');
await writeFile(badPath,JSON.stringify(bad));
await assert.rejects(v8Main(['--config',badPath,'--run-root',resolve(dir,'bad-run'),'--fixture','--max-new-units','0'],hooks),/Invalid arena configuration/);
assert.equal(actualWorkers,0);

// Fixture files and candidate are synthetic: exercise source/cycle/plan pins,
// deadline gates, final-attempt evidence and serial order without importing V8 via checked runner.
const target=resolve(dir,'gate');await mkdir(target);
const write=async(name,value)=>{const p=resolve(target,name),raw=Buffer.from(JSON.stringify(value));await writeFile(p,raw);return {path:p,sha:sha(raw)};};
const seal=x=>({...x,integrity:digest(x)});
const window=await write('window.json',{schema:'lifeline-authorized-compute-window-v1',start_epoch_ms:1795329000000,
 deadline_epoch_ms:1795365000000,max_wall_ms:36000000});
const auth=await write('auth.json',{schema:'lifeline-owner-training-direction-v1',parent_window_sha256:window.sha,
 master_start_epoch_ms:1795329000000,absolute_deadline_epoch_ms:1795365000000,training_allowed:true,publication_allowed:false,paid_compute_allowed:false});
let cycle=await write('cycle.json',seal({schema:'lifeline-native-selfplay-cycle-state-v4',completed_generations:1,status:'COMPLETE',active_job:null}));
const candidatePath=resolve(target,'candidate.json');await writeFile(candidatePath,'synthetic candidate bytes');const candidateSha=sha(await readFile(candidatePath));
const receipt=await write('receipt.json',{status:'FIT_COMPLETE_NOT_ADMITTED',candidate_sha256:candidateSha});
const frozen=await write('frozen.json',{fixture:true});
const wrapper=resolve('working/tools/run-FINAL-TRANSFER-v3-20261122-checked.mjs'),v8=resolve('web/tools/run-native-pv-arena-v8.mjs');
const native=(p,h)=>({strategy:'native-pv-puct-v1',candidatePath:p,candidateSha256:h,testOnly:false,timeLimitMs:10000,searchTimeMs:7500,
 maxSimulations:1024,maxNodes:2048,maxDepth:16,cPuct:1.4,priorMix:0.05,proofTimeMs:75});
const profiles=[native(candidatePath,candidateSha),native(resolve(target,'historical.json'),'44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9'),
 {strategy:'minimax',depth:3,timeLimitMs:7500},{strategy:'minimax',depth:4,timeLimitMs:7500},
 {strategy:'model-free',modelId:'gail-all-sizes',timeLimitMs:2500}];
const batches=makeBatchConfigs(openings,profiles),batchRows=[];
for(let i=0;i<2;i++){
 const run=resolve(target,`batch-${i?'b':'a'}`);await mkdir(run);
 const configPath=resolve(run,'config.json'),raw=Buffer.from(JSON.stringify(batches[i]));await writeFile(configPath,raw);
 batchRows.push({id:i?'b':'a',run_root:run,config_path:configPath,config_sha256:sha(raw),
  opening_ids:batches[i].openings.map(x=>x.id),planned_games:16});
}
const sourcePins={};for(const p of [wrapper,v8,window.path,auth.path,cycle.path,candidatePath,receipt.path,frozen.path])sourcePins[p]=sha(await readFile(p));
const plan={schema:'lifeline-final-transfer-plan-v3',status:'PREPARED_NOT_STARTED',deadline_epoch_ms:1795365000000,planned_games:32,
 batches:batchRows,source_hashes:sourcePins,checked_runner_path:wrapper,v8_runner_path:v8,
 openings_path:frozen.path,openings_sha256:frozen.sha,cycle_path:cycle.path,cycle_sha256:cycle.sha,
 candidate:{path:candidatePath,sha256:candidateSha,receipt_path:receipt.path},window_path:window.path,window_sha256:window.sha,
 authorization_path:auth.path,authorization_sha256:auth.sha};
const planFile=resolve(target,'plan.json');async function savePlan(){const raw=Buffer.from(JSON.stringify(plan));await writeFile(planFile,raw);return sha(raw)}
let planSha=await savePlan();
await validatePrepared(planFile,planSha,'a',1795329001000);
await assert.rejects(validatePrepared(planFile,planSha,'b',1795329001000),/ENOENT/);
await assert.rejects(validatePrepared(planFile,planSha,'a',1795365000000),/expired/);
await assert.rejects(validatePrepared(planFile,'f'.repeat(64),'a',1795329001000),/Plan bytes changed/);
const runA=batchRows[0].run_root,workerIdentity='d'.repeat(64),superIdentity='e'.repeat(64);
const games=batches[0].schedule.map(x=>({id:x.id,result:{status:'terminal'}}));
const sup=seal({schema:'lifeline-supervisor-state-v1',identity:superIdentity,status:'COMPLETE',worker_pid:null,
 active_attempt:null,attempts:2,worker_identity:workerIdentity});
await writeFile(resolve(runA,'supervisor-state.json'),JSON.stringify(sup));
await writeFile(resolve(runA,'progress.json'),JSON.stringify({status:'COMPLETE',identity:workerIdentity,completed_games:16,planned_games:16}));
await writeFile(resolve(runA,'checkpoint.json'),JSON.stringify(seal({identity:workerIdentity,games})));
await writeFile(resolve(runA,'summary.json'),JSON.stringify({identity:workerIdentity,configHash:batchRows[0].config_sha256,games}));
await writeFile(resolve(runA,'worker-2.exit.json'),JSON.stringify({attempt:2,identity:superIdentity,exit_code:0,signal:null,cancelled:null}));
await validatePrepared(planFile,planSha,'b',1795329001000);
await writeFile(resolve(runA,'worker-2.exit.json'),JSON.stringify({attempt:2,identity:superIdentity,exit_code:1,signal:null,cancelled:null}));
await assert.rejects(validatePrepared(planFile,planSha,'b',1795329001000),/exit not clean/);
await writeFile(candidatePath,'tampered');await assert.rejects(validatePrepared(planFile,planSha,'a',1795329001000),/source drift/);
await writeFile(candidatePath,'synthetic candidate bytes');
cycle=await write('cycle.json',seal({schema:'lifeline-native-selfplay-cycle-state-v4',completed_generations:1,status:'RUNNING',active_job:null}));
plan.cycle_sha256=cycle.sha;plan.source_hashes[cycle.path]=cycle.sha;planSha=await savePlan();
await assert.rejects(validatePrepared(planFile,planSha,'a',1795329001000),/not quiescent/);
console.log(JSON.stringify({status:'PASS_FINAL_TRANSFER_V3_G5_AND_GATE',batches:2,games_per_batch:16,total:32,
 rejected_4_openings:true,model_scores:0,actual_workers:actualWorkers,scope:'native G5 configuration and synthetic preflight evidence only'}));
