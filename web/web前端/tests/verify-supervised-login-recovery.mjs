import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, copyFile, readdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"../../..");
const supervisor=resolve(root,"web/tools/supervise-three-player-job.mjs");
const entry=resolve(root,"web/tools/recover-supervised-job-at-login.ps1");
const fixture=resolve(root,"web/web前端/tests/fixtures/supervised-job-worker.mjs");
const base=resolve(root,`local_artifacts/login recovery-${Date.now()}`);
const started=Date.now(), deadline=started+60000, rows=[], children=new Set(), owned=[];
const sha=b=>createHash("sha256").update(b).digest("hex");
const json=async p=>JSON.parse(await readFile(p,"utf8"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const seal=body=>({...body,integrity:sha(JSON.stringify(body))});
await mkdir(base,{recursive:true});
async function waitFor(read,predicate,label){
  while(Date.now()<deadline){try{const v=await read();if(predicate(v))return v;}catch(e){if(e.code!=="ENOENT")throw e;}await sleep(30);}
  throw new Error(`Bounded recovery test timeout: ${label}`);
}
function run(binary,args,limit=10000){
  assert.ok(Date.now()<deadline,"Overall 60 second fixture limit reached");
  const child=spawn(binary,args,{cwd:root,windowsHide:true,stdio:["ignore","pipe","pipe"]});children.add(child);
  let stdout="",stderr="";child.stdout.on("data",x=>stdout+=x);child.stderr.on("data",x=>stderr+=x);
  const timer=setTimeout(()=>child.kill("SIGKILL"),Math.min(limit,deadline-Date.now()));
  const result=new Promise((done,fail)=>{child.once("error",fail);child.once("close",(code,signal)=>{clearTimeout(timer);children.delete(child);done({code,signal,stdout,stderr});});});
  return {child,result};
}
async function check(job,only=true){
  const result=await run("powershell.exe",["-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-File",entry,"-JobPath",job.path,...only?["-CheckOnly"]:[]]).result;
  assert.equal(result.code,0,result.stderr||result.stdout);return JSON.parse(result.stdout.trim());
}
async function setup(name,units=10,delay=100){
  const runRoot=resolve(base,name);await mkdir(runRoot);
  const source=resolve(runRoot,"worker.mjs"),config=resolve(runRoot,"config.json"),path=resolve(runRoot,"job.json");
  await copyFile(fixture,source);await writeFile(config,JSON.stringify({units,delay_ms:delay}));
  const job={schema:"lifeline-supervised-job-v1",run_root:runRoot,cwd:root,command:[process.execPath,source,"--run-root",runRoot,"--config",config],
    identity_files:[source,config],max_wall_seconds:25,worker_wall_seconds:10,max_restarts:3,max_no_progress_exits:3,poll_ms:40,stop_grace_seconds:0.2};
  await writeFile(path,JSON.stringify(job));
  const files={};for(const f of [supervisor,...job.identity_files])files[f]=sha(await readFile(f));
  const identity=sha(JSON.stringify({raw_job_sha256:sha(await readFile(path)),identity_files:files}));
  const value={runRoot,path,source,config,job,identity};owned.push(value);return value;
}
async function putState(job,status,remaining=20000){
  const state={schema:"lifeline-supervisor-state-v1",identity:job.identity,status,attempts:0,abnormal_exits:0,no_progress_exits:0,
    progress_units:0,worker_identity:null,active_attempt:null,deadline_epoch_ms:Date.now()+remaining};
  await writeFile(resolve(job.runRoot,"supervisor-state.json"),JSON.stringify(seal(state)));return state;
}
async function snapshot(directory){
  const files={};for(const f of await readdir(directory)){files[f]=sha(await readFile(resolve(directory,f)));}return files;
}
const alive=pid=>{try{process.kill(pid,0);return true;}catch(e){if(e.code==="ESRCH")return false;throw e;}};
let succeeded=false;
try {
  for(const status of ["PREPARED","RUNNING","PAUSED","STOPPED","COMPLETE","FATAL","RETRY_EXHAUSTED","BUDGET_EXHAUSTED","INTERRUPTED"]){
    const job=await setup(`state-${status}`);await putState(job,status);
    const before=await snapshot(job.runRoot),decision=await check(job);
    assert.equal(decision.recoverable,["PREPARED","RUNNING"].includes(status));assert.equal(decision.launched,false);
    assert.deepEqual(await snapshot(job.runRoot),before,"CheckOnly must be read-only");rows.push({case:`state-${status}`,pass:true});
  }
  for(const marker of ["PAUSE","STOP"]){
    const job=await setup(`marker-${marker}`);await putState(job,"RUNNING");await writeFile(resolve(job.runRoot,marker),"");
    const before=await snapshot(job.runRoot),decision=await check(job,false);
    assert.equal(decision.recoverable,false);assert.equal(decision.reason,`${marker}_MARKER`);assert.equal(decision.launched,false);
    assert.deepEqual(await snapshot(job.runRoot),before);rows.push({case:`marker-${marker}-never-removed`,pass:true});
  }
  const expired=await setup("expired");await putState(expired,"RUNNING",-1);
  assert.equal((await check(expired,false)).reason,"ABSOLUTE_DEADLINE_EXPIRED");rows.push({case:"expired-never-launched",pass:true});
  const missing=await setup("missing-state");assert.equal((await check(missing,false)).reason,"MISSING_STATE_NO_FIRST_LAUNCH");
  rows.push({case:"missing-state-no-new-budget",pass:true});
  const corrupt=await setup("corrupt-state");const body=await putState(corrupt,"RUNNING");
  await writeFile(resolve(corrupt.runRoot,"supervisor-state.json"),JSON.stringify({...seal(body),deadline_epoch_ms:Date.now()+999999}));
  assert.equal((await check(corrupt,false)).reason,"CORRUPT_STATE_SEAL");rows.push({case:"corrupt-deadline-rejected",pass:true});
  const drift=await setup("source-drift");await putState(drift,"RUNNING");await writeFile(drift.source,"// drift\n");
  assert.equal((await check(drift,false)).reason,"JOB_IDENTITY_MISMATCH");rows.push({case:"frozen-source-drift-rejected",pass:true});

  const actual=await setup("actual killed supervisor",12,150);
  const first=run(process.execPath,[supervisor,"--job",actual.path],25000);
  const cpPath=resolve(actual.runRoot,"checkpoint.json"),statePath=resolve(actual.runRoot,"supervisor-state.json");
  await waitFor(()=>json(cpPath),cp=>cp.units.length>=2,"durable units");
  const prior=await waitFor(()=>json(statePath),s=>s.worker_pid,"worker pid");
  first.child.kill("SIGKILL");await first.result;
  await waitFor(async()=>alive(prior.worker_pid),v=>!v,"original worker reaped");
  const cpBefore=await json(cpPath),oldState=await json(statePath);
  assert.equal(oldState.status,"RUNNING");
  const eligible=await check(actual);assert.equal(eligible.recoverable,true);
  assert.equal(eligible.originalDeadlineEpochMs,prior.deadline_epoch_ms);
  const launch=await check(actual,false);assert.equal(launch.launched,true);
  // A second wrapper may spawn a supervisor; the existing supervisor lease
  // rejects overlap. The wrapper must not remove locks or reset the budget.
  const duplicate=await check(actual,false);
  const final=await waitFor(()=>json(statePath),s=>s.status==="COMPLETE","login recovery complete");
  const cpAfter=await json(cpPath);
  assert.equal(final.deadline_epoch_ms,prior.deadline_epoch_ms,"Login recovery extended the original deadline");
  assert.deepEqual(cpAfter.units,Array.from({length:12},(_,i)=>i));
  assert.deepEqual(cpAfter.units.slice(0,cpBefore.units.length),cpBefore.units);
  assert.equal(final.attempts,2);assert.equal(final.abnormal_exits,1);
  await waitFor(async()=>alive(launch.supervisorPid),v=>!v,"resumed supervisor exited");
  if(duplicate.supervisorPid)await waitFor(async()=>alive(duplicate.supervisorPid),v=>!v,"duplicate supervisor exited");
  const afterComplete=await check(actual,false);assert.equal(afterComplete.launched,false);assert.equal(afterComplete.recoverable,false);
  rows.push({case:"actual-supervisor-kill-login-recovery",pass:true,preservedUnits:cpBefore.units.length,completedUnits:12,
    originalDeadlineEpochMs:prior.deadline_epoch_ms,recoveredDeadlineEpochMs:final.deadline_epoch_ms,attempts:2,noCompletedUnitsRepeated:true,
    duplicateLaunchAttempted:duplicate.launched,completedStateNeverRerun:true});
  const files=Object.fromEntries(await Promise.all([supervisor,fixture,entry,fileURLToPath(import.meta.url)].map(async f=>[f.slice(root.length+1).replaceAll("\\","/"),sha(await readFile(f))])));
  const receipt={status:"PASS_LOGIN_RECOVERY_FIXTURES",cases:rows,elapsedMs:Date.now()-started,files,artifactDirectory:base,
    command:"node --unhandled-rejections=strict web/web前端/tests/verify-supervised-login-recovery.mjs",sourceSupervisorModified:false,
    loginItemInstalled:false,formalJobStarted:false,scope:"Read-only state decisions plus real fixture supervisor kill and hidden restart retaining its original absolute deadline; no real Hex run"};
  await writeFile(resolve(base,"receipt.json"),`${JSON.stringify(receipt,null,2)}\n`);
  console.log(JSON.stringify(receipt,null,2));succeeded=true;
} finally {
  if(!succeeded){
    for(const child of children)child.kill("SIGKILL");
    // Only isolated fixture roots created by this test are eligible for cleanup.
    for(const job of owned){try{const s=await json(resolve(job.runRoot,"supervisor-state.json"));if(s.supervisor_pid&&alive(s.supervisor_pid))process.kill(s.supervisor_pid,"SIGKILL");}catch(e){if(!["ENOENT","ESRCH"].includes(e.code))console.error(e.message);}}
  }
}
