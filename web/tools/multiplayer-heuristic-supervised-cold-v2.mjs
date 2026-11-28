// One real cold 300-second worker segment, including the frozen supervisor's
// worker-host startup and repeated full-input hashes. Never fit or resume it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { openSync, closeSync } from 'node:fs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReader, sha, writeNew } from './multiplayer-conditional-io-v2.mjs';
import { atomic, seal, unseal, json, lease } from './multiplayer-data-lib.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),SELF=fileURLToPath(import.meta.url);
const FLAGS={teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true};
const COST_CHECKS=['startupAndReserveFit','freshProcessPreValidationAndReserveFit',
  'completeValidationFitsReserve','freshProcessThroughCompleteValidationFit'];
const option=name=>{const at=process.argv.indexOf(name);assert(at>=0&&process.argv[at+1],`Expected ${name}`);return process.argv[at+1];};
const mode=option('--mode'),run=resolve(option('--run-root')),reader=createReader();
const supervisor=resolve(ROOT,'web/tools/supervise-three-player-job.mjs');
const worker=resolve(ROOT,'web/tools/multiplayer-heuristic-cold-worker-v2.py');
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
const checkFlags=value=>{for(const[k,v]of Object.entries(FLAGS))assert.equal(value[k],v,`Candidate-only flag ${k}`);};
const maybe=async path=>{const value=await json(path,true);return value?unseal(value):null;};
const marker=async name=>{try{await readFile(resolve(run,name));return true;}catch(error){if(error.code==='ENOENT')return false;throw error;}};
async function inputs(protocol){for(const[path,hash]of Object.entries(protocol.files))assert.equal(sha(await readFile(path)),hash,`Frozen cold input drift: ${path}`);}
async function protocolAndJob(){
  const protocol=await reader.readPath(resolve(run,'protocol.json')),job=await json(resolve(run,'supervised-job.json'));
  assert.equal(protocol.schema,'lifeline-heuristic-supervised-cold-protocol-v2');checkFlags(protocol);
  assert.equal(protocol.runRoot,run);assert.equal(protocol.formalUpdates,0);assert.equal(protocol.workerWallSeconds,300);
  assert.equal(protocol.outerWallSeconds,360);assert.equal(protocol.resumePermitted,false);
  assert.equal(job.schema,'lifeline-supervised-job-v1');assert.equal(job.run_root,run);assert.equal(job.cwd,ROOT);
  assert.equal(job.worker_wall_seconds,300);assert.equal(job.max_wall_seconds,330);assert.equal(job.poll_ms,100);
  assert.equal(job.max_restarts,0);assert.equal(job.max_no_progress_exits,1);assert.equal(job.stop_grace_seconds,2);
  assert.deepEqual(job.command,protocol.command);assert.equal(job.command.length,5);assert.equal(job.command[1],'-B');
  assert.equal(job.command[2],worker);assert.equal(job.command[3],'--run-root');assert.equal(job.command[4],run);
  assert.deepEqual(job.identity_files,[resolve(run,'protocol.json'),...Object.keys(protocol.files)].sort());
  await inputs(protocol);return {protocol,job};
}
function spawnLogged(script,args,name,detached=false){
  const stdout=openSync(resolve(run,`${name}.stdout.log`),'a'),stderr=openSync(resolve(run,`${name}.stderr.log`),'a');
  try{const child=spawn(process.execPath,[script,...args],{cwd:ROOT,windowsHide:true,detached,stdio:['ignore',stdout,stderr]});if(detached)child.unref();return child;}
  finally{closeSync(stdout);closeSync(stderr);}
}
async function verifySegment(protocol,exit){
  assert.equal(exit.code,0);assert.equal(exit.signal,null);
  const state=await maybe(resolve(run,'supervisor-state.json')),progress=await reader.readPath(resolve(run,'progress.json'));
  assert.equal(state.status,'COMPLETE');assert.equal(state.attempts,1);assert.equal(state.abnormal_exits,0);
  assert.equal(state.no_progress_exits,0);assert.equal(state.worker_pid,null);assert.equal(state.progress_units,1);
  assert.equal(progress.status,'COMPLETE');assert.equal(progress.formalUpdates,0);checkFlags(progress);
  assert.equal(progress.identity,sha(await readFile(resolve(run,'protocol.json'))));assert.equal(state.worker_identity,progress.identity);
  const events=(await readFile(resolve(run,'supervisor-events.jsonl'),'utf8')).trim().split(/\r?\n/).map(JSON.parse);
  const starts=events.filter(row=>row.type==='WORKER_START'),ends=events.filter(row=>row.type==='WORKER_EXIT');
  assert.equal(starts.length,1);assert.equal(ends.length,1);assert.equal(starts[0].attempt,1);assert.equal(ends[0].attempt,1);
  assert.equal(ends[0].cancellation,null);assert.equal(ends[0].code,0);
  const launch=await json(resolve(run,'worker-1.launch.json')),receipt=await json(resolve(run,'worker-1.exit.json'));
  assert.equal(receipt.exit_code,0);assert.equal(receipt.cancelled,null);assert.equal(receipt.signal,null);
  assert.equal(launch.identity,state.identity);assert.equal(receipt.identity,state.identity);
  assert(starts[0].time_epoch_ms<=launch.started_epoch_ms&&launch.started_epoch_ms<=receipt.finished_epoch_ms);
  assert(receipt.finished_epoch_ms<=ends[0].time_epoch_ms);
  const elapsed=ends[0].time_epoch_ms-starts[0].time_epoch_ms;assert(elapsed>0&&elapsed<300000,'Whole cold worker segment did not fit 300 seconds');
  const cost=await reader.readPath(resolve(run,'cost.json'));checkFlags(cost);
  assert.equal(cost.status,'PASS_REAL_LOADER_AND_VALIDATION_COST_V2');assert.equal(cost.phase,'cold-baseline');
  assert.equal(cost.updatesMeasured,0);assert.equal(cost.modelExported,false);assert.equal(cost.checkpointWritten,false);
  assert.equal(cost.validationCompleted,true);assert.equal(cost.completedValidationBatches,cost.expectedValidationBatches);
  assert.equal(cost.datasetIdentity,protocol.datasetIdentity);assert.equal(progress.costSha256,sha(await readFile(resolve(run,'cost.json'))));
  await inputs(protocol);
  return {wholeWorkerSegmentMs:elapsed,hostPreparationMs:launch.started_epoch_ms-starts[0].time_epoch_ms,
    pythonProcessMs:receipt.finished_epoch_ms-launch.started_epoch_ms,supervisorFinalizationMs:ends[0].time_epoch_ms-receipt.finished_epoch_ms,
    validationSamples:cost.validationSamples,validationBatches:cost.completedValidationBatches,
    fullRealValidationSeconds:cost.fullRealValidationSeconds,supervisorIdentity:state.identity,sourceHashesUnchanged:true,
    evidenceHashes:Object.fromEntries(await Promise.all(['protocol.json','supervised-job.json','supervisor-state.json','supervisor-events.jsonl',
      'worker-1.launch.json','worker-1.exit.json','progress.json','cost.json'].map(async name=>[name,sha(await readFile(resolve(run,name)))])))};
}

if(mode==='prepare'){
  const coldPath=resolve(option('--cold-cost')),candidatePath=resolve(option('--candidate-cost'));
  const cold=await reader.readPath(coldPath),candidate=await reader.readPath(candidatePath);
  for(const[report,phase]of[[cold,'cold-baseline'],[candidate,'candidate-validation']]){
    assert.equal(report.schema,'lifeline-unqualified-heuristic-real-cost-v2');checkFlags(report);
    assert.equal(report.status,'PASS_REAL_LOADER_AND_VALIDATION_COST_V2');assert.equal(report.phase,phase);
    assert.equal(report.validationCompleted,true);assert.equal(report.modelExported,false);
    assert.equal(report.checkpointWritten,phase==='candidate-validation');assert.equal(report.calibrationOnly,true);
    assert.equal(report.calibrationCheckpointsUnpromotable,true);
    assert.equal(report.updatesMeasured,phase==='cold-baseline'?0:25);assert.equal(report.heldoutBodiesRead,0);
    assert.equal(report.entryProofBundle.verified,true);
    assert.equal(report.entryProofBundle.scopeSchema,'lifeline-unqualified-heuristic-scope-recovery-v2');
    assert.deepEqual(report.entryProofBundle.actualScope,{device:'cuda',threads:1,batchSize:2,validationBatchSize:4,candidateInterval:25,workerWallSeconds:300});
    if(phase==='candidate-validation'){
      assert.equal(report.totalStepSeconds.length,25);assert.equal(report.perUpdateControlSeconds.length,25);
      assert.equal(report.perUpdateCheckpointSeconds.length,25);assert(report.totalInputControlSeconds>0&&report.totalCheckpointSeconds>0);
      assert(report.medianTotalStepSeconds>0&&report.maxTotalStepSeconds>=report.medianTotalStepSeconds);
      assert.equal(report.parentBaselineValidationCompleted,true);
    }
    assert.equal(report.timingScope,'fresh-Python-process-through-full-validation');assert.equal(report.inputAndSourceHashesUnchanged,true);
    assert.deepEqual(Object.keys(report.segmentCostChecks).sort(),[...COST_CHECKS].sort());
    assert(COST_CHECKS.every(key=>report.segmentCostChecks[key]===true));
    assert(Number.isInteger(report.validationSamples)&&report.validationSamples>0);
    assert(Number.isInteger(report.expectedValidationBatches)&&report.expectedValidationBatches>0);
    assert.equal(report.completedValidationBatches,report.expectedValidationBatches);
    assert.equal(report.expectedValidationBatches,Math.ceil(report.validationSamples/report.measuredConfig.validationBatchSize));
  }
  assert.deepEqual(cold.measuredConfig,candidate.measuredConfig);assert.deepEqual(cold.inputHashes,candidate.inputHashes);
  assert.deepEqual(cold.entryProofBundle,candidate.entryProofBundle);
  assert.deepEqual(cold.sourceHashes,candidate.sourceHashes);assert.equal(cold.datasetIdentity,candidate.datasetIdentity);
  assert.equal(cold.measuredConfig.device,'cuda');assert.equal(cold.measuredConfig.threads,1);
  assert.equal(cold.measuredConfig.workerWallSeconds,300);assert.equal(cold.measuredConfig.candidateInterval,25);
  assert.equal(cold.measuredConfig.validationReserveSeconds,40);
  const command=cold.verificationCommand;assert.equal(resolve(command[1]),resolve(ROOT,'web/tools/measure-multiplayer-heuristic-real-cost-v2.py'));
  const costArguments=command.slice(2),arg=name=>{const at=costArguments.indexOf(name);assert(at>=0);return at+1;};
  assert.equal(costArguments[arg('--phase')],'cold-baseline');costArguments[arg('--output')]=resolve(run,'cost.json');
  const files={...cold.inputHashes,...cold.sourceHashes,[coldPath]:sha(await readFile(coldPath)),[candidatePath]:sha(await readFile(candidatePath))};
  const addFrozen=async path=>{const hash=sha(await readFile(path));assert(!Object.hasOwn(files,path)||files[path]===hash,'Cost-frozen source drift');files[path]=hash;};
  // Retain all regular training infrastructure as hashed inputs, so the cold
  // supervisor does at least that work even though its worker does no updates.
  for(const source of ['web/tools/prepare-multiplayer-heuristic-v2.py','web/tools/multiplayer-heuristic-training-launch-v2.mjs',
    'web/tools/multiplayer-heuristic-dispatch-v2.mjs','web/tools/multiplayer-conditional-io-v2.mjs',
    'web/tools/multiplayer-data-deadline-guard.mjs','web/tools/multiplayer-data-lib.mjs',
    'web/tools/verify-multiplayer-conditional-v2.py','web/tools/verify-multiplayer-heuristic-entry-v2.py',
    'web/tools/verify-multiplayer-heuristic-scope-v2.py']){
    const path=resolve(ROOT,source);await addFrozen(path);}
  for(const path of [SELF,supervisor,worker])await addFrozen(path);
  const protocol={schema:'lifeline-heuristic-supervised-cold-protocol-v2',...FLAGS,runRoot:run,formalUpdates:0,
    datasetIdentity:cold.datasetIdentity,measuredConfig:cold.measuredConfig,entryProofBundle:cold.entryProofBundle,workerWallSeconds:300,outerWallSeconds:360,
    resumePermitted:false,files,command:[command[0],'-B',worker,'--run-root',run],costArguments,
    innerCostClockScope:'Cost-module load after wrapper protocol validation and stdlib loader import; whole host segment is authoritative.',
    limits:['One cold validation segment only; a restart or interrupted partial cannot pass.',
      'No fitting, trained candidate, export, strength verification or promotion.',
      'Includes current supervisor input rehashing and worker-host startup; device contention remains environment specific.']};
  await inputs(protocol);await mkdir(run,{recursive:false});
  await writeNew(resolve(run,'protocol.json'),protocol);
  await writeFile(resolve(run,'supervised-job.json'),JSON.stringify({schema:'lifeline-supervised-job-v1',run_root:run,cwd:ROOT,
    command:protocol.command,identity_files:[resolve(run,'protocol.json'),...Object.keys(files)].sort(),
    max_wall_seconds:330,worker_wall_seconds:300,max_restarts:0,max_no_progress_exits:1,stop_grace_seconds:2,poll_ms:100})+'\n',{flag:'wx'});
  console.log(JSON.stringify({status:'PREPARED_ZERO_UPDATE_COLD_V2_NOT_LAUNCHED',run}));
}else if(mode==='launch'){
  const release=await lease(resolve(run,'supervised-cold-launch-v2'));
  let ownsBudget=false;
  try{
    await protocolAndJob();assert(!await marker('STOP')&&!await marker('PAUSE'),'Respect existing markers');
    assert(!await json(resolve(run,'cold-absolute-budget.json'),true),'Cold probe cannot be relaunched or resumed');
    const started=Date.now();await writeNew(resolve(run,'cold-absolute-budget.json'),{schema:'lifeline-cold-absolute-budget-v2',
      createdEpochMs:started,originalDeadlineEpochMs:started+360000,protocolSha256:sha(await readFile(resolve(run,'protocol.json'))),
      jobSha256:sha(await readFile(resolve(run,'supervised-job.json'))),monitorSha256:sha(await readFile(SELF))});
    ownsBudget=true;
    const child=spawnLogged(SELF,['--mode','monitor','--run-root',run],'cold-monitor',true);
    const readyBy=Math.min(started+15000,started+360000);let receipt;
    while(Date.now()<readyBy){receipt=await maybe(resolve(run,'cold-monitor-state.json'));if(receipt?.pid===child.pid)break;await sleep(50);}
    assert.equal(receipt?.pid,child.pid,'Detached cold monitor did not acknowledge readiness');
    assert(['RUNNING','PASS_SUPERVISED_ZERO_UPDATE_COLD_V2'].includes(receipt.status),`Cold monitor ${receipt.status}`);
    console.log(JSON.stringify({status:'ZERO_UPDATE_COLD_V2_MONITOR_ACKNOWLEDGED',run,monitorPid:child.pid,
      originalDeadlineEpochMs:started+360000,pause:resolve(run,'PAUSE'),stop:resolve(run,'STOP')}));
  }catch(error){if(ownsBudget)await writeFile(resolve(run,'STOP'),`Cold launch failed: ${error.message}\n`,{flag:'a'});throw error;}
  finally{await release();}
}else if(mode==='monitor'){
  const release=await lease(resolve(run,'supervised-cold-monitor-v2'));
  const budget=await reader.readPath(resolve(run,'cold-absolute-budget.json'));let child=null,exit=null,hardTimedOut=false,stopSent=false;
  const report={schema:'lifeline-heuristic-supervised-cold-verification-v2',...FLAGS,status:'RUNNING',run,pid:process.pid,
    formalUpdates:0,modelExported:false,checkpointWritten:false,heldoutBodiesRead:0,startedEpochMs:Date.now(),
    timingScope:'Complete shared-supervisor WORKER_START through WORKER_EXIT, including host startup and wrapper imports.',
    innerCostClockScope:'Cost-module load after wrapper protocol validation and stdlib loader import; not a fresh-process-start clock.',
    originalDeadlineEpochMs:budget.originalDeadlineEpochMs,verificationCommand:process.argv};
  // Timer is installed before potentially expensive frozen-input validation.
  const hardTimer=setTimeout(()=>{hardTimedOut=true;if(child&&exit===null)child.kill('SIGKILL');},Math.max(1,budget.originalDeadlineEpochMs-Date.now()));
  try{
    await atomic(resolve(run,'cold-monitor-state.json'),seal(report));
    assert.equal(budget.monitorSha256,sha(await readFile(SELF)));
    assert.equal(budget.protocolSha256,sha(await readFile(resolve(run,'protocol.json'))));
    assert.equal(budget.jobSha256,sha(await readFile(resolve(run,'supervised-job.json'))));
    const {protocol}=await protocolAndJob();assert(!hardTimedOut&&Date.now()<budget.originalDeadlineEpochMs);
    child=spawnLogged(supervisor,['--job',resolve(run,'supervised-job.json')],'supervisor');
    child.once('error',error=>{exit={code:null,signal:null,error:error.message};});child.once('close',(code,signal)=>{exit={code,signal};});
    report.supervisorPid=child.pid;await atomic(resolve(run,'cold-monitor-state.json'),seal(report));
    while(exit===null){
      if(Date.now()>=budget.originalDeadlineEpochMs-5000&&!stopSent){stopSent=true;await writeFile(resolve(run,'STOP'),'Cold outer absolute deadline reached.\n',{flag:'a'});}
      await sleep(100);
    }
    assert(!hardTimedOut&&!stopSent&&Date.now()<budget.originalDeadlineEpochMs,'Cold outer deadline exhausted');
    Object.assign(report,await verifySegment(protocol,exit));
    assert(Date.now()<budget.originalDeadlineEpochMs,'Post-run cold verification exceeded outer budget');
    report.status='PASS_SUPERVISED_ZERO_UPDATE_COLD_V2';report.supervisedWorkerSegmentVerified=true;
  }catch(error){
    report.status=hardTimedOut?'TIMEOUT_SUPERVISED_ZERO_UPDATE_COLD_V2':'FAIL_SUPERVISED_ZERO_UPDATE_COLD_V2';report.error=error.message;
    report.supervisedWorkerSegmentVerified=false;await writeFile(resolve(run,'STOP'),`Cold monitor failed: ${error.message}\n`,{flag:'a'});
    if(child&&exit===null){child.kill('SIGKILL');const deadline=Date.now()+3000;while(exit===null&&Date.now()<deadline)await sleep(50);}
    process.exitCode=1;
  }finally{
    clearTimeout(hardTimer);report.finishedEpochMs=Date.now();report.elapsedSeconds=(report.finishedEpochMs-report.startedEpochMs)/1000;
    report.supervisorExit=exit;await atomic(resolve(run,'cold-monitor-state.json'),seal(report));
    await writeNew(resolve(run,'cold-verification.json'),report);await release();
  }
  console.log(JSON.stringify(report));
}else throw new Error('Expected --mode prepare|launch|monitor');
