// End-to-end CheckOnly guard fixtures: no model, no supervisor, no real loop.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const scratch=resolve(repo,'working/tmp/high-level-ai-20261117');
const base=resolve(scratch,`guard-checkonly-synthetic-${Date.now()}-${randomUUID().slice(0,8)}`);
const guard=resolve(repo,'working/tools/resume-native-generalization-login-v3-20261122.ps1');
const supervisor=resolve(repo,'web/tools/supervise-three-player-job-v2.mjs');
const loop=resolve(repo,'web/tools/run-native-selfplay-loop-v3.mjs');
const guardian=resolve(repo,'web/tools/windows-job-guardian-20261117.ps1');
const shell=resolve(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
const sha=x=>createHash('sha256').update(x).digest('hex');
const shaFile=async p=>sha(await readFile(p));
const put=async(p,x)=>writeFile(p,JSON.stringify(x)+'\n');
const seal=body=>({...body,integrity:sha(JSON.stringify(body))});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fixed=new Map(); for(const p of [supervisor,guardian,shell,process.execPath,loop])fixed.set(p,await shaFile(p));
await mkdir(base,{recursive:true});
async function identity(jobPath, nodeHashOverride=null) {
  const raw=await readFile(jobPath),job=JSON.parse(raw),files={};
  for(const p of [supervisor,guardian,shell,process.execPath,...job.identity_files.map(p=>resolve(job.cwd,p))])
    files[p]=(p===process.execPath && nodeHashOverride) ? nodeHashOverride : fixed.get(p)??await shaFile(p);
  return sha(JSON.stringify({raw_job_sha256:sha(raw),identity_files:files}));
}
async function make(name,opts={}) {
  const master=resolve(base,name), root=resolve(master,'generalization-loop-v3'), child=resolve(root,'g001/data');
  await mkdir(child,{recursive:true});
  const windowPath=resolve(master,'compute-window.json'),authPath=resolve(master,'owner-training-direction.json');
  const configPath=resolve(root,'config.json'),jobPath=resolve(root,'job.json'),childJob=resolve(child,'job.json');
  const pinPath=resolve(master,'SYNTHETIC-ONLY-source.txt'); await writeFile(pinPath,'synthetic guard fixture; never training\n');
  const now=Date.now(),start=now-120000,deadline=opts.expired?now-60000:now+3600000;
  const window={schema:'lifeline-authorized-compute-window-v1',scope:opts.scope??'native-pv-generalization-v3',
    start_epoch_ms:start,deadline_epoch_ms:deadline,max_wall_ms:deadline-start};
  if(opts.future){window.start_epoch_ms=now+3600000;window.deadline_epoch_ms=now+3700000;window.max_wall_ms=100000;}
  if(opts.tooLong){window.start_epoch_ms=now-120000;window.deadline_epoch_ms=now+36000001;window.max_wall_ms=window.deadline_epoch_ms-window.start_epoch_ms;}
  await put(windowPath,window);const windowHash=await shaFile(windowPath);
  const authorization={schema:'lifeline-owner-training-direction-v1',parent_window_sha256:opts.badGrant?'f'.repeat(64):windowHash,
    master_start_epoch_ms:window.start_epoch_ms,absolute_deadline_epoch_ms:window.deadline_epoch_ms,
    training_allowed:opts.trainingAllowed??true,publication_allowed:false,paid_compute_allowed:false};
  await put(authPath,authorization);const authHash=await shaFile(authPath);
  // Deliberately lacks best, fit, replay and many mandatory loop fields.
  const config={schema:'lifeline-native-selfplay-loop-v3',runRoot:root,windowPath,windowSha256:windowHash,
    authorizationPath:authPath,authorizationSha256:authHash,source_pins:{[pinPath]:await shaFile(pinPath)}};
  assert.ok(!Object.hasOwn(config,'best')&&!Object.hasOwn(config,'fit')&&!Object.hasOwn(config,'replay'), 'Fixture must not be a valid training configuration');
  if(opts.configGrantMismatch)config.authorizationSha256='f'.repeat(64);
  await put(configPath,config);const configHash=await shaFile(configPath);
  const identityOnly=resolve(master,'SYNTHETIC-ONLY-identity.txt');await writeFile(identityOnly,'identity fixture\n');
  const job={schema:'lifeline-supervised-job-v1',run_root:root,cwd:repo,
    command:[process.execPath,loop,'--config',configPath,'--config-sha256',configHash],
    identity_files:[windowPath,authPath,configPath,loop,pinPath,identityOnly],absolute_deadline_epoch_ms:window.deadline_epoch_ms};
  if(opts.badJobDeadline)job.absolute_deadline_epoch_ms--;
  await put(jobPath,job);const jobHash=await shaFile(jobPath),id=await identity(jobPath,opts.fakeNodeDigest?'0'.repeat(64):null);
  const childConfig=resolve(child,'fixture.txt');await writeFile(childConfig,'NOT A MODEL OR TRAINING TASK\n');
  await put(childJob,{cwd:repo,identity_files:[childConfig]});const childId=await identity(childJob);
  const state={schema:'lifeline-supervisor-state-v1',identity:opts.badSupervisorIdentity?'0'.repeat(64):id,
    status:opts.status??'RUNNING',worker_identity:opts.badWorkerIdentity?'different':'fixture-cycle',deadline_epoch_ms:window.deadline_epoch_ms};
  const cycle={schema:'lifeline-native-selfplay-cycle-state-v3',identity:'fixture-cycle',status:opts.progressStatus??'RUNNING',
    active_job:opts.child===false?null:childJob};
  await put(resolve(root,'supervisor-state.json'),seal(state));await put(resolve(root,'cycle-checkpoint.json'),seal(cycle));
  await put(resolve(child,'supervisor-state.json'),seal({schema:'lifeline-supervisor-state-v1',
    identity:opts.badChildIdentity?'0'.repeat(64):childId,status:opts.childStatus??'RUNNING',
    deadline_epoch_ms:window.deadline_epoch_ms+(opts.badChildDeadline?1:0)}));
  if(opts.corruptState)await writeFile(resolve(root,'supervisor-state.json'),'{"integrity":"bad"}');
  if(opts.corruptChild)await writeFile(resolve(child,'supervisor-state.json'),'{"integrity":"bad"}');
  if(opts.drift)await writeFile(pinPath,'tampered fixture source\n');
  if(opts.identityDrift)await writeFile(identityOnly,'tampered identity-only fixture\n');
  if(opts.configDrift)await writeFile(configPath,JSON.stringify(config)+' ');
  if(opts.marker)await writeFile(resolve(opts.childMarker?child:root,opts.marker),'');
  return {master,root,child,windowPath,authPath,configPath,jobPath,windowHash,authHash,jobHash};
}
function invoke(f, override={}) {
  const args=['-NoLogo','-NoProfile','-NonInteractive','-File',guard,
    '-WindowPath',override.windowPath??f.windowPath,'-ExpectedWindowSha256',override.windowHash??f.windowHash,
    '-AuthorizationPath',override.authPath??f.authPath,'-ExpectedAuthorizationSha256',override.authHash??f.authHash,
    '-JobPath',override.jobPath??f.jobPath,'-ExpectedJobSha256',override.jobHash??f.jobHash,'-CheckOnly'];
  return new Promise((ok,no)=>{const p=spawn(shell,args,{cwd:repo,windowsHide:true,stdio:['ignore','pipe','pipe']});let out='',err='';
    p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);p.once('error',no);p.once('close',code=>ok({code,out,err}));});
}
const results=[];
async function test(name,opts,expected,override={}) {
  const f=await make(name,opts),r=await invoke(f,override);
  if(expected.startsWith('BLOCKED_')||expected==='RECOVERABLE'){
    assert.equal(r.code,0,`${name}: ${r.err}`);const data=JSON.parse(r.out);assert.equal(data.status,expected,name);assert.equal(data.check_only,true);
  }else{assert.notEqual(r.code,0,`${name} unexpectedly accepted: ${r.out}`);assert.match(r.err,new RegExp(expected,'i'),name);}
  assert.ok(!(await readdir(f.root)).some(x=>/^worker-/.test(x)),`${name} launched worker`);
  results.push({name,expected,status:'PASS'});return f;
}
try {
  await test('valid',{},'RECOVERABLE');
  await test('valid_no_child',{child:false},'RECOVERABLE');
  await test('wrong_window_hash',{},'Window or job SHA-256 mismatch',{windowHash:'0'.repeat(64)});
  await test('wrong_auth_hash',{},'Window or job SHA-256 mismatch',{authHash:'0'.repeat(64)});
  await test('wrong_job_hash',{},'Window or job SHA-256 mismatch',{jobHash:'0'.repeat(64)});
  await test('expired',{expired:true},'BLOCKED_DEADLINE');
  await test('future',{future:true},'Invalid authorized window');
  await test('scope',{scope:'native-pv-followup-screen'},'Invalid authorized window');
  await test('too_long',{tooLong:true},'Invalid authorized window');
  await test('grant_hash_binding',{badGrant:true},'Invalid owner training direction');
  await test('grant_denied',{trainingAllowed:false},'Invalid owner training direction');
  await test('job_deadline',{badJobDeadline:true},'Invalid loop job');
  await test('config_grant',{configGrantMismatch:true},'Loop config grant mismatch');
  await test('source_drift',{drift:true},'Loop source pin validation failed');
  await test('identity_only_drift',{identityDrift:true},'Supervisor source, runtime or job identity changed');
  await test('node_digest_drift',{fakeNodeDigest:true},'Supervisor source, runtime or job identity changed');
  await test('config_hash_drift',{configDrift:true},'Invalid loop config binding');
  await test('supervisor_identity',{badSupervisorIdentity:true},'Supervisor source, runtime or job identity changed');
  await test('worker_identity',{badWorkerIdentity:true},'worker identity mismatch');
  await test('sealed_parent',{corruptState:true},'invalid or unsealed');
  await test('sealed_child',{corruptChild:true},'invalid or unsealed');
  await test('child_identity',{badChildIdentity:true},'Child identity or deadline mismatch');
  await test('child_deadline',{badChildDeadline:true},'Child identity or deadline mismatch');
  for(const marker of ['STOP','PAUSE'])for(const childMarker of [false,true])
    await test(`${childMarker?'child':'parent'}_${marker.toLowerCase()}`,{marker,childMarker},'BLOCKED_USER_MARKER');
  for(const status of ['FATAL','RETRY_EXHAUSTED','STOPPED','COMPLETE'])
    await test(`parent_${status.toLowerCase()}`,{status},'BLOCKED_SUPERVISOR_STATUS');
  for(const childStatus of ['FATAL','RETRY_EXHAUSTED','STOPPED'])
    await test(`child_${childStatus.toLowerCase()}`,{childStatus},'BLOCKED_USER_MARKER');
  await test('progress_fatal',{progressStatus:'FATAL'},'BLOCKED_PROGRESS_STATUS');
  {
    const f=await make('junction_target');const junction=resolve(base,'junction_alias');await symlink(f.master,junction,'junction');
    const r=await invoke(f,{windowPath:resolve(junction,'compute-window.json'),authPath:resolve(junction,'owner-training-direction.json'),jobPath:resolve(junction,'generalization-loop-v3/job.json')});
    assert.notEqual(r.code,0);assert.match(r.err,/Reparse point/i);results.push({name:'physical_path_junction',expected:'reject reparse',status:'PASS'});
  }
  {
    const f=await make('live_supervisor');
    // An inert node process with supervisor-like arguments tests liveness matching;
    // the supervisor file is an argument and is never executed.
    const p=spawn(process.execPath,['-e','setInterval(()=>{},1000)','--',supervisor,'--job',f.jobPath],{cwd:repo,windowsHide:true,stdio:'ignore'});
    try{await sleep(600);assert.equal(p.exitCode,null,'inert process exited');const r=await invoke(f);assert.equal(r.code,0,r.err);
      assert.equal(JSON.parse(r.out).status,'BLOCKED_SUPERVISOR_LIVE');results.push({name:'live_process_exact_match',expected:'BLOCKED_SUPERVISOR_LIVE',status:'PASS'});
    }finally{p.kill();await new Promise(done=>p.once('exit',done));}
  }
  const receipt={status:'PASS',time_utc:new Date().toISOString(),command:'node web/tools/verify-generalization-login-v3-checkonly-20261122.mjs',
    cases:results,fixture_root:base,hashes:{guard:await shaFile(guard),test:await shaFile(fileURLToPath(import.meta.url)),supervisor:await shaFile(supervisor),loop:await shaFile(loop)},
    scope:'Synthetic, intentionally invalid training configurations; CheckOnly only. No real supervisor, login, model, game or training.'};
  await put(resolve(base,'receipt.json'),receipt);console.log(JSON.stringify(receipt,null,2));
}catch(e){console.error(`FAILED; synthetic fixture ${base}\n${e.stack}`);process.exitCode=1;}
