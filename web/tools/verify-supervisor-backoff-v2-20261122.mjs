// Synthetic-only isolated regression; no game, model, or production run is started.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile, appendFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const tool = resolve(repo, 'web/tools/supervise-three-player-job-v2.mjs');
const wrapper = resolve(repo, 'web/tools/supervise-ai-experiment-20261122.mjs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const read = async p => JSON.parse(await readFile(p, 'utf8'));
const hash = async p => createHash('sha256').update(await readFile(p)).digest('hex');
const put = (p, v) => writeFile(p, JSON.stringify(v) + '\n');
const tmp = resolve(repo, 'working/tmp'); await mkdir(tmp, { recursive: true });
const base = await mkdtemp(resolve(tmp, 'supervisor-v2-synthetic-'));
const worker = resolve(base, 'synthetic-worker.mjs');
await writeFile(worker, `
import { readFile,writeFile,appendFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const root=process.argv[2],mode=process.argv[3],path=resolve(root,'checkpoint.json');
let units=[];try{let cp=JSON.parse(await readFile(path,'utf8'));if(cp.identity!=='synthetic'||!Array.isArray(cp.units))throw Error('invalid checkpoint');units=cp.units;}catch(e){if(e.code!=='ENOENT')throw e;}
const progress=async status=>{await writeFile(path,JSON.stringify({identity:'synthetic',units}));await writeFile(resolve(root,'progress.json'),JSON.stringify({identity:'synthetic',status,progress_units:units.length}));};
if(!units.length && mode!=='no-progress' && mode!=='fatal'){units.push(0);await appendFile(resolve(root,'commits.jsonl'),'0\\n');await progress('RUNNING');}
if(mode==='fatal')process.exit(78);
if(mode==='no-progress'||Number(process.env.LIFELINE_SUPERVISOR_ATTEMPT)===1)process.exit(9);
if(!units.includes(1)){units.push(1);await appendFile(resolve(root,'commits.jsonl'),'1\\n');}
await progress('COMPLETE');
`);
function launch(job, resume=false) {
  const child = spawn(process.execPath, [tool, '--job', job, ...(resume ? ['--resume'] : [])], { cwd: repo, windowsHide: true, stdio: ['ignore','pipe','pipe'] });
  let output = ''; child.stdout.on('data', b => output += b); child.stderr.on('data', b => output += b);
  return { child, done: new Promise((ok, no) => { child.once('error', no); child.once('close', (code, signal) => ok({code, signal, output})); }) };
}
async function waitFor(fn, label, timeout = 30000) {
  const end = Date.now()+timeout;
  while (Date.now()<end) { try { const v=await fn(); if(v)return v; } catch(e) { if (!['ENOENT','EBUSY','EPERM','EACCES'].includes(e.code) && !(e instanceof SyntaxError)) throw e; } await sleep(50); }
  throw Error(`Timeout: ${label}`);
}
async function setup(name, { mode='fail-once', backoff=5000, wall=45, maxNoProgress=3, absolute=true }={}) {
  const root=resolve(base,name); await mkdir(root); const config=resolve(root,'fixture-config.json'); await put(config,{name,mode});
  const job=resolve(root,'job.json'); await put(job,{schema:'lifeline-supervised-job-v1',run_root:root,cwd:repo,
    command:[process.execPath,worker,root,mode],identity_files:[worker,config,wrapper],max_wall_seconds:wall,
    ...(absolute ? {absolute_deadline_epoch_ms:Date.now()+wall*1000} : {}),worker_wall_seconds:20,max_restarts:3,max_no_progress_exits:maxNoProgress,
    retry_base_ms:backoff,retry_cap_ms:backoff*2,poll_ms:50,stop_grace_seconds:0.2});
  return {root,job,config};
}
async function waiting(f) { return waitFor(async()=>{const s=await read(resolve(f.root,'supervisor-state.json'));return s.retry_not_before_epoch_ms && s.active_attempt===null && s;},'retry wait'); }
const results=[];
try {
  const f=await setup('restart'); let p=launch(f.job); const before=await waiting(f);
  const dup=launch(f.job); assert.equal((await dup.done).code,76);
  p.child.kill('SIGKILL'); await p.done; p=launch(f.job);
  await sleep(800); const resumed=await read(resolve(f.root,'supervisor-state.json'));
  assert.equal(resumed.attempts,1); assert.equal(resumed.retry_not_before_epoch_ms,before.retry_not_before_epoch_ms);
  const done=await p.done; assert.equal(done.code,0,done.output);
  assert.deepEqual((await readFile(resolve(f.root,'commits.jsonl'),'utf8')).trim().split(/\r?\n/),['0','1']);
  const events=(await readFile(resolve(f.root,'supervisor-events.jsonl'),'utf8')).trim().split(/\r?\n/).map(JSON.parse);
  assert.ok(events.find(x=>x.type==='WORKER_START'&&x.attempt===2).time_epoch_ms>=before.retry_not_before_epoch_ms);
  assert.ok(['worker_host_report','worker_host_exit'].includes(events.find(x=>x.type==='WORKER_EXIT').code_source));
  results.push({case:'restart_preserves_wait_completed_units_and_duplicate_lock',status:'PASS'});

  for (const marker of ['STOP','PAUSE']) {
    const f=await setup(marker,{absolute:marker!=='STOP'}); const p=launch(f.job); await waiting(f); await writeFile(resolve(f.root,marker),'');
    const done=await p.done; assert.equal(done.code,75,done.output); const s=await read(resolve(f.root,'supervisor-state.json'));
    assert.equal(s.status,marker==='STOP'?'STOPPED':'PAUSED'); assert.equal(s.attempts,1);
    const again=launch(f.job); assert.equal((await again.done).code,75); assert.equal((await read(resolve(f.root,'supervisor-state.json'))).attempts,1);
    if (marker==='STOP') {
      const explicitly=launch(f.job,true); const final=await explicitly.done; assert.equal(final.code,0,final.output);
      assert.equal((await read(resolve(f.root,'supervisor-state.json'))).deadline_epoch_ms,s.deadline_epoch_ms);
    }
    results.push({case:`${marker.toLowerCase()}_during_wait_and_restart`,status:'PASS'});
  }
  {
    const f=await setup('deadline',{backoff:10000,wall:7}); const p=launch(f.job); await waiting(f);
    const done=await p.done; assert.equal(done.code,75,done.output); const s=await read(resolve(f.root,'supervisor-state.json'));
    assert.equal(s.status,'BUDGET_EXHAUSTED'); assert.equal(s.attempts,1); results.push({case:'deadline_interrupts_wait',status:'PASS'});
  }
  {
    const f=await setup('drift'); const p=launch(f.job); await waiting(f); await appendFile(f.config,' ');
    const done=await p.done; assert.equal(done.code,78,done.output); assert.equal((await read(resolve(f.root,'supervisor-state.json'))).status,'FATAL');
    assert.match(done.output,/drift/i); results.push({case:'frozen_config_drift_during_wait',status:'PASS'});
  }
  {
    const f=await setup('corrupt'); const p=launch(f.job); await waiting(f); await writeFile(resolve(f.root,'checkpoint.json'),'{');
    const done=await p.done; assert.equal(done.code,78,done.output); assert.equal((await read(resolve(f.root,'supervisor-state.json'))).status,'FATAL');
    results.push({case:'invalid_checkpoint_during_wait',status:'PASS'});
  }
  {
    const f=await setup('bounded',{mode:'no-progress',backoff:500,maxNoProgress:3}); const p=launch(f.job); const done=await p.done;
    assert.equal(done.code,1,done.output); const s=await read(resolve(f.root,'supervisor-state.json'));
    assert.equal(s.status,'RETRY_EXHAUSTED'); assert.equal(s.no_progress_exits,3); assert.equal(s.attempts,3);
    const events=(await readFile(resolve(f.root,'supervisor-events.jsonl'),'utf8')).trim().split(/\r?\n/).map(JSON.parse);
    assert.deepEqual(events.filter(x=>x.type==='RETRY_DEFERRED').map(x=>x.delay_ms),[500,1000]);
    results.push({case:'unknown_failures_still_bounded',status:'PASS'});
  }
  {
    const f=await setup('fatal',{mode:'fatal'}); const p=launch(f.job); const done=await p.done;
    assert.equal(done.code,78,done.output); assert.match(done.output,/inspect exit source/); assert.doesNotMatch(done.output,/rejected corrupt or changed evidence/);
    results.push({case:'exit_78_not_claimed_corrupt',status:'PASS'});
  }
  {
    // Construct a synthetic interruption after the exit receipt but before the
    // supervisor consumed it; it must not silently retry a known fatal exit.
    const f=await setup('recovered-fatal'); const p=launch(f.job); await waiting(f); p.child.kill('SIGKILL'); await p.done;
    const path=resolve(f.root,'supervisor-state.json'); const {integrity,...s}=await read(path);
    Object.assign(s,{active_attempt:1,attempt_start_units:0,abnormal_exits:0,no_progress_exits:0,retry_not_before_epoch_ms:null,status:'RUNNING'});
    await put(path,{...s,integrity:createHash('sha256').update(JSON.stringify(s)).digest('hex')});
    await put(resolve(f.root,'worker-1.exit.json'),{attempt:1,identity:s.identity,exit_code:78,cancelled:null});
    const resumed=launch(f.job), done=await resumed.done; assert.equal(done.code,78,done.output);
    assert.match(done.output,/Recovered worker reported fatal/); assert.equal((await read(path)).attempts,1);
    results.push({case:'recovered_fatal_receipt_fails_closed',status:'PASS'});
  }
  const sources={}; for (const p of [tool,wrapper,fileURLToPath(import.meta.url),worker,resolve(repo,'web/tools/supervise-three-player-job.mjs'),resolve(repo,'web/tools/supervise-ai-experiment-20261117.mjs')]) sources[p]=await hash(p);
  assert.equal(sources[resolve(repo,'web/tools/supervise-three-player-job.mjs')],'b786735c9b8e4d87900116fe17f75f18b8e946c3aaaa0233576b9e2ae65452b6');
  assert.equal(sources[resolve(repo,'web/tools/supervise-ai-experiment-20261117.mjs')],'c9aa523fdd126331060015470b327d59543f0ee38d5473c5712e5cb0d64cba2e');
  const receipt={status:'PASS',generated_utc:new Date().toISOString(),command:'node web/tools/verify-supervisor-backoff-v2-20261122.mjs',base,sources,results,limitation:'Synthetic workers only; no actual Windows shutdown, model, game or strength validation.'};
  await put(resolve(base,'receipt.json'),receipt); console.log(JSON.stringify(receipt,null,2));
} catch(e) { console.error(`FAILED; scratch=${base}\n${e.stack}`); process.exitCode=1; }
