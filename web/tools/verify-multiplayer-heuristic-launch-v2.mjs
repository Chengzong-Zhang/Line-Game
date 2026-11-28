// Candidate-entry transport checks; generic supervisor recovery remains covered
// by the existing device and conditional launcher receipts. Synthetic data only.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReader, jsHash, sha, writeNew } from './multiplayer-conditional-io-v2.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),started=Date.now(),maximumWallMs=180000,deadline=started+maximumWallMs;
const option=name=>{const at=process.argv.indexOf(name);assert(at>=0&&process.argv[at+1],`Missing ${name}`);return resolve(process.argv[at+1]);};
const root=option('--root'),output=option('--output'),python=option('--python'),entryPath=option('--entry-verification');
const data=option('--data-root'),auditPath=option('--assembly-audit'),cost=option('--cost-exclusions');
const flags={teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true};
const checkFlags=value=>{for(const[name,expected]of Object.entries(flags))assert.equal(value[name],expected);};
const reader=createReader(),read=path=>reader.readPath(path),hashFile=async path=>sha(await readFile(path));
const exists=path=>readFile(path).then(()=>true,error=>error.code==='ENOENT'?false:Promise.reject(error));
// Mutable records are atomically replaced: validate one complete read.
const maybe=async path=>{try{const{integrity,...body}=JSON.parse(await readFile(path,'utf8'));assert.equal(integrity,jsHash(body));return body;}
  catch(error){if(error.code==='ENOENT')return null;throw error;}};
assert(!await exists(output),'Fresh evidence required');await mkdir(root,{recursive:false});
const entry=await read(entryPath),corePath=entry.coreRecoveryRef.path,core=await reader.read(entry.coreRecoveryRef),audit=await read(auditPath);
assert.equal(entry.schema,'lifeline-unqualified-heuristic-entry-verification-v2');
assert(['cpu','cuda'].includes(entry.device));assert.equal(entry.fixtureConfig.device,entry.device);
assert.equal(entry.status,`PASS_UNQUALIFIED_HEURISTIC_${entry.device.toUpperCase()}_ENTRY_V2`);assert.equal(entry.fixture,true);assert.equal(entry.sourceHashesUnchanged,true);checkFlags(entry);
assert.equal(core.device,entry.device);assert.equal(core.fixtureConfig.device,entry.device);
assert.equal(core.status,`PASS_CONDITIONAL_TRAINING_V2_${entry.device.toUpperCase()}_RECOVERY_FIXTURE`);
assert.equal(audit.status,'PASS_UNQUALIFIED_HEURISTIC_ASSEMBLY_FIXTURE_V2');assert.equal(audit.fixture,true);checkFlags(audit);
assert.equal(entry.assemblyAuditRef.path,auditPath);assert.equal(entry.assemblyAuditRef.sha256,await hashFile(auditPath));
for(const[name,expected]of Object.entries(entry.sourceHashes))assert.equal(await hashFile(resolve(ROOT,name)),expected);
const prepare=resolve(ROOT,'web/tools/prepare-multiplayer-heuristic-v2.py'),launch=resolve(ROOT,'web/tools/multiplayer-heuristic-training-launch-v2.mjs');
const sources=[...Object.keys(entry.sourceHashes),'web/tools/prepare-multiplayer-heuristic-v2.py','web/tools/multiplayer-heuristic-training-launch-v2.mjs',
  'web/tools/multiplayer-heuristic-dispatch-v2.mjs','web/tools/multiplayer-conditional-io-v2.mjs','web/tools/multiplayer-data-lib.mjs',
  'web/tools/multiplayer-data-deadline-guard.mjs','web/tools/supervise-three-player-job.mjs','web/tools/verify-multiplayer-heuristic-entry-v2.py',
  'web/tools/verify-multiplayer-heuristic-launch-v2.mjs'];
const sourceHashes=Object.fromEntries(await Promise.all(sources.map(async name=>[name,await hashFile(resolve(ROOT,name))])));
const parent=resolve(entry.localFixtureRoot,'parent'),checks=[],children=new Set(),runs=new Set(),childRuns=[];
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
const remaining=maximum=>{assert(Date.now()<deadline,'Candidate launcher fixture wall budget exhausted');return Math.min(maximum,deadline-Date.now());};
async function execute(executable,args,label){
  const directory=resolve(root,'child-logs');await mkdir(directory,{recursive:true});
  const prefix=resolve(directory,`${String(childRuns.length+1).padStart(3,'0')}-${label}`),record={label,command:[executable,...args],stdout:`${prefix}.stdout.log`,stderr:`${prefix}.stderr.log`};
  childRuns.push(record);const child=spawn(executable,args,{cwd:ROOT,windowsHide:true});children.add(child);record.pid=child.pid;let stdout='',stderr='';
  child.stdout.on('data',value=>stdout+=value);child.stderr.on('data',value=>stderr+=value);
  const timer=setTimeout(()=>{record.timedOut=true;child.kill();},remaining(label.startsWith('launch-')?75000:45000));
  const code=await new Promise((done,reject)=>{child.once('error',reject);child.once('exit',done);}).finally(()=>{clearTimeout(timer);children.delete(child);});
  await writeFile(record.stdout,stdout,{flag:'wx'});await writeFile(record.stderr,stderr,{flag:'wx'});record.exitCode=code;
  return{code,stdout,stderr};
}
async function until(test,maximum=45000){const end=Date.now()+remaining(maximum);while(!await test()){assert(Date.now()<end,'Candidate launcher fixture bounded wait exhausted');await sleep(50);}}
const config={...entry.fixtureConfig,testStepDelayMs:1000,maxWallSeconds:180,entryVerificationSha256:await hashFile(entryPath)};
const configPath=resolve(root,'config.json');await writeFile(configPath,`${JSON.stringify(config)}\n`,{flag:'wx'});
const prepareArgs=(run,path=configPath,proof=entryPath)=>['-B',prepare,'--fixture','--run-root',run,'--config',path,'--data-root',data,'--assembly-audit',auditPath,
  '--cost-exclusions',cost,'--parent-output',parent,'--parent-verification',resolve(parent,'verification.json'),'--recovery-verification',corePath,'--entry-verification',proof,'--python',python];
async function prepared(name){const run=resolve(root,name),result=await execute(python,prepareArgs(run),`prepare-${name}`);assert.equal(result.code,0,result.stderr);runs.add(run);return run;}
const start=(run,extra=[])=>execute(process.execPath,[launch,'--root',run,...extra],`launch-${run.split(/[\\/]/).at(-1)}`);
const watchdog=setTimeout(async()=>{for(const run of runs)await writeFile(resolve(run,'STOP'),'Candidate fixture wall limit.\n').catch(()=>{});for(const child of children)child.kill();},remaining(maximumWallMs));
let report;
try{
  const invalidProof=await writeNew(resolve(root,'invalid-entry.json'),{...entry,teacherQualified:true});
  const invalidConfig=resolve(root,'invalid-config.json');await writeFile(invalidConfig,`${JSON.stringify({...config,entryVerificationSha256:invalidProof.sha256})}\n`,{flag:'wx'});
  const refused=await execute(python,prepareArgs(resolve(root,'invalid-preparation'),invalidConfig,invalidProof.path),'reject-promoted-proof');
  assert.notEqual(refused.code,0);assert.match(refused.stderr,/Invalid entry flag teacherQualified/);assert(!await exists(resolve(root,'invalid-preparation','protocol.json')));
  checks.push('preparation-refuses-resealed-promoted-entry-proof');
  const run=await prepared('main');assert(!await exists(resolve(run,'absolute-budget.json'))&&!await exists(resolve(run,'supervisor-state.json')));checks.push('prepare-is-not-launch');
  const result=await start(run);assert.equal(result.code,0,result.stderr);const ack=JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1));
  assert.equal(ack.status,'UNQUALIFIED_HEURISTIC_V2_SUPERVISED_WITH_ACTUAL_PROCESS_ACKNOWLEDGEMENT');assert(Number.isInteger(ack.supervisorPid));
  assert.equal(ack.startupAllowanceMs,Math.min(60000,config.workerWallSeconds*1000));assert.equal(ack.workerWallSeconds,config.workerWallSeconds);
  const budgetBytes=await readFile(resolve(run,'absolute-budget.json')),budget=await read(resolve(run,'absolute-budget.json'));
  assert.equal(ack.originalDeadlineEpochMs,budget.originalDeadlineEpochMs);
  const duplicate=await start(run);assert.notEqual(duplicate.code,0);assert.match(duplicate.stderr,/Existing execution requires/);assert(!await exists(resolve(run,'STOP')));
  await until(async()=>{const progress=await maybe(resolve(run,'progress.json'));return progress?.progress_units>=2;});
  await writeFile(resolve(run,'PAUSE'),'Candidate launcher pause exercise.\n',{flag:'wx'});
  await until(async()=>{const state=await maybe(resolve(run,'supervisor-state.json'));return state?.status==='PAUSED'&&state.worker_pid===null;});
  const paused=await read(resolve(run,'checkpoint.json'));assert(paused.step>=2&&paused.step<12);
  const resumed=await start(run,['--resume']);assert.equal(resumed.code,0,resumed.stderr);
  assert.notEqual(JSON.parse(resumed.stdout.trim().split(/\r?\n/).at(-1)).supervisorPid,ack.supervisorPid);
  assert.equal(await hashFile(resolve(run,'absolute-budget.json')),sha(budgetBytes));
  await until(async()=>{const state=await maybe(resolve(run,'supervisor-state.json'));assert(!state||!['FATAL','RETRY_EXHAUSTED','BUDGET_EXHAUSTED'].includes(state.status),JSON.stringify(state));return state?.status==='COMPLETE'&&state.worker_pid===null;},60000);
  await until(async()=>{const guard=await maybe(resolve(run,'original-deadline-guard.json'));return guard?.status==='COMPLETE_BEFORE_ORIGINAL_DEADLINE';});
  const completed=await read(resolve(run,'checkpoint.json'));assert.equal(completed.status,'COMPLETE');assert.equal(completed.step,12);checkFlags(completed);
  const completedFiles=Object.fromEntries(await Promise.all(['checkpoint.json','identity.json','training-receipt.json',completed.active.path,
    ...completed.candidates.flatMap(row=>[row.asset,row.manifest])].map(async name=>[name,await hashFile(resolve(run,name))])));
  const again=await start(run);assert.equal(again.code,0,again.stderr);assert.equal(JSON.parse(again.stdout.trim()).status,'ALREADY_COMPLETE_UNQUALIFIED_HEURISTIC_V2_VERIFIED');
  for(const[name,hash]of Object.entries(completedFiles))assert.equal(await hashFile(resolve(run,name)),hash);
  checks.push('actual-new-supervisor-and-worker-ack','duplicate-launch-refused-without-STOP','pause-worker-exited',
    'resume-new-PID-and-original-deadline-preserved','complete-12-candidate-updates','completed-candidates-and-optimizer-byte-preserved');
  const asset=resolve(run,completed.candidates[0].asset),original=await readFile(asset);
  try{const damaged=Buffer.from(original);damaged[0]^=1;await writeFile(asset,damaged);const rejected=await start(run);assert.notEqual(rejected.code,0);assert(!await exists(resolve(run,'STOP')));}
  finally{await writeFile(asset,original);}checks.push('completed-corruption-refused');
  const lost=await prepared('lost-ack'),lostResult=await start(lost,['--test-drop-transport-ack']);
  assert.notEqual(lostResult.code,0);assert.match(lostResult.stderr,/Fixture lost conditional transport acknowledgement/);assert(await exists(resolve(lost,'STOP')));
  await until(async()=>{const state=await maybe(resolve(lost,'supervisor-state.json'));return state&&['STOPPED','COMPLETE'].includes(state.status)&&state.worker_pid===null;});
  await until(async()=>{const guard=await maybe(resolve(lost,'original-deadline-guard.json'));return guard&&['TERMINAL_SUPERVISOR','COMPLETE_BEFORE_ORIGINAL_DEADLINE'].includes(guard.status);});
  checks.push('lost-transport-ack-stops-dispatched-worker');
  for(const[name,expected]of Object.entries(sourceHashes))assert.equal(await hashFile(resolve(ROOT,name)),expected);
  report={schema:'lifeline-unqualified-heuristic-launch-fixture-verification-v2',status:'PASS_UNQUALIFIED_HEURISTIC_V2_LAUNCH_FIXTURE',...flags,fixture:true,
    checks,sourceHashes,sourceHashesUnchanged:true,device:entry.device,entryRef:{path:entryPath,sha256:await hashFile(entryPath)},coreRecoveryRef:entry.coreRecoveryRef,
    assemblyAuditRef:entry.assemblyAuditRef,completedUpdates:12,pausedStep:paused.step,originalBudgetSha256:sha(budgetBytes),
    originalDeadlineEpochMs:budget.originalDeadlineEpochMs,childRuns,elapsedMs:Date.now()-started,maximumWallMs,localFixtureRoot:root,nodeVersion:process.version,
    verificationCommand:process.argv,limits:['Synthetic six-node/four-channel candidate entry only. No real fitting, strength, full-model parity, browser or promotion claim.',
      'Shared supervisor/device recovery is reused from the unchanged core; this checks the new typed prepare/launch boundary.']};
  assert(report.elapsedMs<=maximumWallMs);await writeNew(output,report);console.log(JSON.stringify({status:report.status,checks:checks.length,elapsedMs:report.elapsedMs}));
}catch(error){
  report={schema:'lifeline-unqualified-heuristic-launch-fixture-verification-v2',status:'FAIL_UNQUALIFIED_HEURISTIC_V2_LAUNCH_FIXTURE',...flags,fixture:true,
    checks,sourceHashes,childRuns,elapsedMs:Date.now()-started,localFixtureRoot:root,error:{message:error.message,stack:error.stack}};
  await writeNew(output,report);throw error;
}finally{
  clearTimeout(watchdog);
  for(const run of runs){const state=await maybe(resolve(run,'supervisor-state.json')).catch(()=>null);
    if(state&&!['COMPLETE','STOPPED','FATAL','RETRY_EXHAUSTED','BUDGET_EXHAUSTED'].includes(state.status))await writeFile(resolve(run,'STOP'),'Candidate fixture finalizer.\n').catch(()=>{});}
  for(const child of children)child.kill();
  const cleanupEnd=Date.now()+8000;
  while(Date.now()<cleanupEnd){const active=await Promise.all([...runs].map(async run=>(await maybe(resolve(run,'supervisor-state.json')).catch(()=>null))?.worker_pid));
    if(active.every(pid=>!pid))break;await sleep(100);}
  for(const run of runs){const state=await maybe(resolve(run,'supervisor-state.json')).catch(()=>null),guard=await maybe(resolve(run,'original-deadline-guard.json')).catch(()=>null);
    if(state&&guard&&!state.worker_pid&&['PAUSED','INTERRUPTED'].includes(state.status)&&['RUNNING','STOP_SENT'].includes(guard.status)){
      assert.equal(guard.run,run);assert.equal(guard.supervisorIdentity,state.identity);assert.equal(guard.workerIdentity,state.worker_identity);
      assert.equal(resolve(guard.command[1]),resolve(ROOT,'web/tools/multiplayer-data-deadline-guard.mjs'));
      assert.equal(resolve(guard.command[guard.command.indexOf('--run-root')+1]),run);assert(Number.isInteger(guard.pid));
      try{process.kill(guard.pid);}catch(error){if(error.code!=='ESRCH')throw error;}
      await writeNew(resolve(run,'fixture-guard-cleanup.json'),{status:'FIXTURE_OWNED_PAUSED_GUARD_TERMINATED',pid:guard.pid,run,guardReceiptSha256:await hashFile(resolve(run,'original-deadline-guard.json'))});
    }}
}
