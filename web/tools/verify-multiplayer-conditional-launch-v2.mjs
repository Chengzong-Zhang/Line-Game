// Short synthetic launcher exercise. The real worker and its recovery verifier
// are unchanged. Every child log and completed artifact remains in this root.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReader, jsHash, sha, writeNew } from './multiplayer-conditional-io-v2.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),started=Date.now(),deadline=started+180000;
const option=name=>{const at=process.argv.indexOf(name);assert(at>=0&&process.argv[at+1],`Missing ${name}`);return resolve(process.argv[at+1]);};
const root=option('--root'),reportPath=option('--output'),recoveryPath=option('--recovery-verification'),python=option('--python');
const data=option('--data-root'),auditPath=option('--assembly-audit'),cost=option('--cost-exclusions');
const reader=createReader(),read=path=>reader.readPath(path),hashFile=async path=>sha(await readFile(path));
// Poll only mutable native supervisor/guard state and the worker's primitive
// progress record. Their complete seal is checked from a single atomic read.
const maybe=async path=>{try{const{integrity,...body}=JSON.parse(await readFile(path,'utf8'));
  assert.equal(integrity,jsHash(body),'Mutable state seal mismatch');return body;
}catch(error){if(error.code==='ENOENT')return null;throw error;}};
const exists=async path=>readFile(path).then(()=>true,error=>error.code==='ENOENT'?false:Promise.reject(error));
assert(!await exists(reportPath),'Fresh receipt required');await mkdir(root,{recursive:false});
const prepare=resolve(ROOT,'web/tools/prepare-multiplayer-conditional-v2.py'),launch=resolve(ROOT,'web/tools/multiplayer-conditional-launch-v2.mjs');
const sources=['web/tools/prepare-multiplayer-conditional-v2.py','web/tools/multiplayer-conditional-launch-v2.mjs','web/tools/multiplayer-conditional-dispatch-v2.mjs',
  'web/tools/multiplayer-conditional-io-v2.mjs','web/tools/multiplayer-data-lib.mjs','web/tools/multiplayer-data-deadline-guard.mjs','web/tools/supervise-three-player-job.mjs',
  'web/tools/train-multiplayer-conditional-v2.py','web/tools/verify-multiplayer-conditional-v2.py','web/tools/verify-multiplayer-conditional-launch-v2.mjs'];
const sourceHashes=Object.fromEntries(await Promise.all(sources.map(async name=>[name,await hashFile(resolve(ROOT,name))])));
const recovery=await read(recoveryPath),audit=await read(auditPath);
assert.equal(recovery.status,'PASS_CONDITIONAL_TRAINING_V2_CPU_RECOVERY_FIXTURE');assert.equal(recovery.fixture,true);assert.equal(recovery.sourceHashesUnchanged,true);
assert.equal(audit.status,'PASS_CONDITIONAL_ASSEMBLY_FIXTURE_V2');assert.equal(audit.fixture,true);assert.equal(recovery.assemblyAuditSha256,await hashFile(auditPath));
const parent=resolve(recovery.fixtureRoot,'parent'),checks=[],children=new Set(),runs=new Set(),childRuns=[];
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
const remaining=maximum=>{assert(Date.now()<deadline,'Conditional launcher fixture 180-second wall budget exhausted');return Math.min(maximum,deadline-Date.now());};
async function execute(executable,args,label){
  const logRoot=resolve(root,'child-logs');await mkdir(logRoot,{recursive:true});
  const prefix=resolve(logRoot,`${String(childRuns.length+1).padStart(3,'0')}-${label}`),record={label,command:[executable,...args],stdout:`${prefix}.stdout.log`,stderr:`${prefix}.stderr.log`};
  childRuns.push(record);const child=spawn(executable,args,{cwd:ROOT,windowsHide:true});children.add(child);record.pid=child.pid;let stdout='',stderr='';
  child.stdout.on('data',value=>stdout+=value);child.stderr.on('data',value=>stderr+=value);
  const timer=setTimeout(()=>{record.timedOut=true;child.kill();},remaining(45000));
  const code=await new Promise((done,reject)=>{child.once('error',reject);child.once('exit',done);}).finally(()=>{clearTimeout(timer);children.delete(child);});
  await writeFile(record.stdout,stdout,{flag:'wx'});await writeFile(record.stderr,stderr,{flag:'wx'});record.exitCode=code;
  return{code,stdout,stderr};
}
async function until(test,maximum=45000){const end=Date.now()+remaining(maximum);while(!await test()){assert(Date.now()<end,'Conditional launcher fixture bounded wait exhausted');await sleep(50);}}
const config={...recovery.fixtureConfig,updates:12,testStepDelayMs:1000,maxWallSeconds:180,recoveryVerificationSha256:await hashFile(recoveryPath)};
const configPath=resolve(root,'config.json');await writeFile(configPath,`${JSON.stringify(config)}\n`,{flag:'wx'});
const prepareArgs=(run,path=configPath,proof=recoveryPath)=>['-B',prepare,'--fixture','--run-root',run,'--config',path,'--data-root',data,'--assembly-audit',auditPath,
  '--cost-exclusions',cost,'--parent-output',parent,'--parent-verification',resolve(parent,'verification.json'),'--recovery-verification',proof,'--python',python];
async function prepared(name){const run=resolve(root,name),result=await execute(python,prepareArgs(run),`prepare-${name}`);assert.equal(result.code,0,result.stderr);runs.add(run);return run;}
const start=async(run,extra=[])=>execute(process.execPath,[launch,'--root',run,...extra],`launch-${run.split(/[\\/]/).at(-1)}`);
const watchdog=setTimeout(async()=>{for(const run of runs)await writeFile(resolve(run,'STOP'),'Launcher fixture wall limit.\n').catch(()=>{});for(const child of children)child.kill();},180000);
let report;
try{
  const run=await prepared('main');
  assert(!await exists(resolve(run,'absolute-budget.json'))&&!await exists(resolve(run,'supervisor-state.json')));checks.push('prepare-is-not-launch');
  const result=await start(run);assert.equal(result.code,0,result.stderr);const dispatched=JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1));
  assert.equal(dispatched.status,'CONDITIONAL_V2_SUPERVISED_WITH_ACTUAL_PROCESS_ACKNOWLEDGEMENT');assert(Number.isInteger(dispatched.supervisorPid));
  const budgetBytes=await readFile(resolve(run,'absolute-budget.json')),budget=await read(resolve(run,'absolute-budget.json'));
  assert.equal(dispatched.originalDeadlineEpochMs,budget.originalDeadlineEpochMs);
  const duplicate=await start(run);assert.notEqual(duplicate.code,0);assert.match(duplicate.stderr,/Existing execution requires/);assert(!await exists(resolve(run,'STOP')));
  await until(async()=>{const progress=await maybe(resolve(run,'progress.json'));return progress&&progress.progress_units>=2;});
  await writeFile(resolve(run,'PAUSE'),'Launcher recovery fixture pause.\n',{flag:'wx'});
  await until(async()=>{const s=await maybe(resolve(run,'supervisor-state.json'));return s?.status==='PAUSED'&&s.worker_pid===null;});
  const pausedState=await read(resolve(run,'supervisor-state.json')),pausedCheckpoint=await read(resolve(run,'checkpoint.json'));
  assert(pausedCheckpoint.step>=2&&pausedCheckpoint.step<12);assert.equal(await hashFile(resolve(run,'absolute-budget.json')),sha(budgetBytes));
  const resumed=await start(run,['--resume']);assert.equal(resumed.code,0,resumed.stderr);
  assert.notEqual(JSON.parse(resumed.stdout.trim().split(/\r?\n/).at(-1)).supervisorPid,dispatched.supervisorPid);
  assert.equal(await hashFile(resolve(run,'absolute-budget.json')),sha(budgetBytes));
  await until(async()=>{const s=await maybe(resolve(run,'supervisor-state.json'));assert(!s||!['FATAL','RETRY_EXHAUSTED','BUDGET_EXHAUSTED'].includes(s.status),JSON.stringify(s));return s?.status==='COMPLETE'&&s.worker_pid===null;},60000);
  await until(async()=>{const g=await maybe(resolve(run,'original-deadline-guard.json'));return g?.status==='COMPLETE_BEFORE_ORIGINAL_DEADLINE';});
  const completed=await read(resolve(run,'checkpoint.json'));assert.equal(completed.status,'COMPLETE');assert.equal(completed.step,12);
  const completedFiles=Object.fromEntries(await Promise.all(['checkpoint.json','identity.json','training-receipt.json',completed.active.path,
    ...completed.candidates.flatMap(row=>[row.asset,row.manifest])].map(async name=>[name,await hashFile(resolve(run,name))])));
  const again=await start(run);assert.equal(again.code,0,again.stderr);assert.equal(JSON.parse(again.stdout.trim()).status,'ALREADY_COMPLETE_CONDITIONAL_V2_VERIFIED');
  for(const[name,hash]of Object.entries(completedFiles))assert.equal(await hashFile(resolve(run,name)),hash);
  checks.push('actual-new-supervisor-and-worker-ack','duplicate-launch-rejected-without-STOP','pause-worker-exited','resume-new-PID-and-same-original-deadline','complete-12-updates','completed-idempotence-byte-preserved');

  const asset=resolve(run,completed.candidates[0].asset),bytes=await readFile(asset);
  try{const changed=Buffer.from(bytes);changed[0]^=1;await writeFile(asset,changed);const rejected=await start(run);assert.notEqual(rejected.code,0);assert(!await exists(resolve(run,'STOP')));}
  finally{await writeFile(asset,bytes);}checks.push('completed-candidate-corruption-rejected');

  const changedRecovery={...recovery,testSha256:'0'.repeat(64)},badProof=await writeNew(resolve(root,'invalid-recovery.json'),changedRecovery);
  const badConfig=resolve(root,'invalid-recovery-config.json');await writeFile(badConfig,`${JSON.stringify({...config,recoveryVerificationSha256:badProof.sha256})}\n`,{flag:'wx'});
  const refused=await execute(python,prepareArgs(resolve(root,'invalid-preparation'),badConfig,badProof.path),'reject-stale-recovery');
  assert.notEqual(refused.code,0);assert.match(refused.stderr,/Recovery verifier source drift/);assert(!await exists(resolve(root,'invalid-preparation','protocol.json')));checks.push('preparation-rejects-resealed-stale-recovery');

  const expired=await prepared('expired');
  await writeNew(resolve(expired,'supervisor-state.json'),{...pausedState,status:'PAUSED',worker_pid:null});
  await writeNew(resolve(expired,'absolute-budget.json'),{...budget,createdEpochMs:Date.now()-200000,originalDeadlineEpochMs:Date.now()-1,
    protocolSha256:await hashFile(resolve(expired,'protocol.json')),jobSha256:await hashFile(resolve(expired,'supervised-job.json'))});
  const refusedResume=await start(expired,['--resume']);assert.notEqual(refusedResume.code,0);assert.match(refusedResume.stderr,/Original absolute budget exhausted/);
  assert(!await exists(resolve(expired,'checkpoint.json')));checks.push('expired-original-budget-cannot-resume');

  const stopped=await prepared('stopped');await writeFile(resolve(stopped,'STOP'),'Explicit fixture stop before dispatch.\n',{flag:'wx'});
  const stoppedResult=await start(stopped);assert.notEqual(stoppedResult.code,0);assert.match(stoppedResult.stderr,/Existing pause\/stop must be respected/);
  assert(!await exists(resolve(stopped,'checkpoint.json'))&&!await exists(resolve(stopped,'absolute-budget.json')));checks.push('STOP-before-dispatch-prevents-training');

  const lost=await prepared('lost-ack'),lostResult=await start(lost,['--test-drop-transport-ack']);
  assert.notEqual(lostResult.code,0);assert.match(lostResult.stderr,/Fixture lost conditional transport acknowledgement/);assert(await exists(resolve(lost,'STOP')));
  await until(async()=>{const s=await maybe(resolve(lost,'supervisor-state.json'));return s&&['STOPPED','COMPLETE'].includes(s.status)&&s.worker_pid===null;});
  await until(async()=>{const g=await maybe(resolve(lost,'original-deadline-guard.json'));return g&&['TERMINAL_SUPERVISOR','COMPLETE_BEFORE_ORIGINAL_DEADLINE'].includes(g.status);});
  checks.push('lost-transport-ack-stops-dispatched-worker');
  for(const[name,expected]of Object.entries(sourceHashes))assert.equal(await hashFile(resolve(ROOT,name)),expected,'Launcher verification source drift');
  for(const[name,expected]of Object.entries(recovery.sourceHashes))assert.equal(await hashFile(resolve(ROOT,name)),expected,'Recovered worker source drift');
  report={schema:'lifeline-conditional-launch-fixture-verification-v2',status:'PASS_CONDITIONAL_V2_LAUNCH_FIXTURE',fixture:true,checks,sourceHashes,sourceHashesUnchanged:true,
    recoveryRef:{path:recoveryPath,sha256:await hashFile(recoveryPath)},assemblyAuditRef:{path:auditPath,sha256:await hashFile(auditPath)},completedUpdates:12,
    pausedStep:pausedCheckpoint.step,originalBudgetSha256:sha(budgetBytes),originalDeadlineEpochMs:budget.originalDeadlineEpochMs,childRuns,
    elapsedMs:Date.now()-started,maximumWallMs:180000,localFixtureRoot:root,nodeVersion:process.version,verificationCommand:process.argv,
    limits:['Synthetic six-node/four-channel parent only. No real data fitting, playing strength, full-model numerical parity, browser or promotion claim.']};
  assert(report.elapsedMs<=180000);await writeNew(reportPath,report);console.log(JSON.stringify({status:report.status,checks:checks.length,elapsedMs:report.elapsedMs}));
}catch(error){
  report={schema:'lifeline-conditional-launch-fixture-verification-v2',status:'FAIL_CONDITIONAL_V2_LAUNCH_FIXTURE',fixture:true,checks,sourceHashes,childRuns,
    elapsedMs:Date.now()-started,localFixtureRoot:root,error:{message:error.message,stack:error.stack}};
  await writeNew(reportPath,report);throw error;
}finally{
  clearTimeout(watchdog);
  for(const run of runs){const state=await maybe(resolve(run,'supervisor-state.json')).catch(()=>null);
    if(state&&!['COMPLETE','STOPPED','FATAL','RETRY_EXHAUSTED','BUDGET_EXHAUSTED'].includes(state.status))await writeFile(resolve(run,'STOP'),'Launcher fixture finalizer.\n').catch(()=>{});}
  for(const child of children)child.kill();
  const cleanupEnd=Date.now()+8000;
  while(Date.now()<cleanupEnd){const active=await Promise.all([...runs].map(async run=>{const state=await maybe(resolve(run,'supervisor-state.json')).catch(()=>null);return state?.worker_pid;}));
    if(active.every(pid=>!pid))break;await sleep(100);}
  // A paused supervisor has exited, so its independent deadline guard cannot
  // observe a new STOPPED state. Reap only the guard created for this fixture,
  // after matching its exact recorded command, run and supervisor identities.
  for(const run of runs){const state=await maybe(resolve(run,'supervisor-state.json')).catch(()=>null),guard=await maybe(resolve(run,'original-deadline-guard.json')).catch(()=>null);
    if(state&&guard&&!state.worker_pid&&['PAUSED','INTERRUPTED'].includes(state.status)&&['RUNNING','STOP_SENT'].includes(guard.status)){
      assert.equal(guard.run,run);assert.equal(guard.supervisorIdentity,state.identity);assert.equal(guard.workerIdentity,state.worker_identity);
      assert.equal(resolve(guard.command[1]),resolve(ROOT,'web/tools/multiplayer-data-deadline-guard.mjs'));
      assert.equal(resolve(guard.command[guard.command.indexOf('--run-root')+1]),run);assert(Number.isInteger(guard.pid));
      try{process.kill(guard.pid);}catch(error){if(error.code!=='ESRCH')throw error;}
      await writeNew(resolve(run,'fixture-guard-cleanup.json'),{status:'FIXTURE_OWNED_PAUSED_GUARD_TERMINATED',pid:guard.pid,run,guardReceiptSha256:await hashFile(resolve(run,'original-deadline-guard.json'))});
    }}
}
