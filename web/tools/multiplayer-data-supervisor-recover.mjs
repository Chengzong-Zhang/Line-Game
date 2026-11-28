// One explicit migration for the diagnosed signal/null-exit segment bug.
// Worker identity, checkpoint, games, frozen sources and original wall cap stay intact.
import assert from 'node:assert/strict';
import { readFile,appendFile } from 'node:fs/promises';
import { openSync,closeSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { json,unseal,seal,sha,atomic,immutable,lease } from './multiplayer-data-lib.mjs';

const root=resolve('.'),run=resolve(process.argv[2]??'local_artifacts/multiplayer-20261022/runtime-pilot');
const supervisor=resolve(root,'web/tools/supervise-three-player-job.mjs'),jobPath=resolve(run,'supervised-job.json'),statePath=resolve(run,'supervisor-state.json');
const unlock=await lease(run);
try {
  const stateRaw=await readFile(statePath),state=unseal(JSON.parse(stateRaw)),jobRaw=await readFile(jobPath),job=JSON.parse(jobRaw);
  assert.equal(state.status,'FATAL');assert.equal(state.error,'Worker exit 0 without COMPLETE progress.');
  assert.equal(job.run_root,run);
  const exit=await json(resolve(run,`worker-${state.attempts}.exit.json`));
  assert.equal(exit.cancelled,'WORKER_TIMEOUT');assert.equal(exit.exit_code,null);assert.equal(exit.signal,'SIGKILL');
  const oldSupervisor=await readFile(resolve(run,'supervisor-before-segment-fix.mjs'));
  const identityFiles={};for(const path of [supervisor,...job.identity_files])identityFiles[path]=sha(await readFile(path));
  const oldIdentityFiles={...identityFiles,[supervisor]:sha(oldSupervisor)};
  assert.equal(sha(JSON.stringify({raw_job_sha256:sha(jobRaw),identity_files:oldIdentityFiles})),state.identity,'Only the diagnosed supervisor source may change');
  const newIdentity=sha(JSON.stringify({raw_job_sha256:sha(jobRaw),identity_files:identityFiles}));
  const cpRaw=await readFile(resolve(run,'checkpoint.json')),cp=unseal(JSON.parse(cpRaw)),progress=await json(resolve(run,'progress.json'));
  assert.equal(cp.identity,state.worker_identity);assert.equal(progress.identity,cp.identity);assert.equal(cp.steps,progress.progress_units);assert.equal(cp.steps,state.progress_units);
  for(const game of cp.completed)assert.equal(sha(await readFile(resolve(run,game.path))),game.sha256);
  const last=unseal(await json(resolve(run,'steps',cp.current.id,`${String(cp.current.count-1).padStart(5,'0')}.json`)));
  assert.deepEqual(last.after,cp.current.state);assert.equal(last.ordinal,cp.current.count-1);
  assert(Date.now()<state.deadline_epoch_ms,'Original total wall budget must not be extended');
  await immutable(resolve(run,'supervisor-state-before-segment-repair.json'),JSON.parse(stateRaw));
  const {error,...prior}=state;
  const next={...prior,identity:newIdentity,status:'PREPARED',abnormal_exits:state.abnormal_exits+1,active_attempt:null,worker_pid:null,
    recovered_from_supervisor_identity:state.identity,recovery_reason:'Preserve null worker exit code after WORKER_TIMEOUT instead of substituting clean host exit 0'};
  const receipt={status:'VALIDATED-SUPERVISOR-ONLY-MIGRATION',oldSupervisorIdentity:state.identity,newSupervisorIdentity:newIdentity,
    unchangedWorkerIdentity:cp.identity,checkpoint_sha256:sha(cpRaw),preservedSteps:cp.steps,preservedCompletedGames:cp.completed.length,
    currentGame:{id:cp.current.id,steps:cp.current.count},originalDeadlineEpochMs:state.deadline_epoch_ms,
    oldSupervisorSha256:sha(oldSupervisor),newSupervisorSha256:identityFiles[supervisor],job_sha256:sha(jobRaw),
    recoveryFixture:'docs/verification/multiplayer-20261022/supervisor-worker-segment.json',command:'node web/tools/multiplayer-data-supervisor-recover.mjs'};
  await immutable(resolve(run,'supervisor-migration.json'),receipt);
  await atomic(statePath,seal(next));
  await appendFile(resolve(run,'supervisor-events.jsonl'),JSON.stringify({type:'VALIDATED_SEGMENT_REPAIR',time_epoch_ms:Date.now(),...receipt})+'\n');
  await atomic(resolve(root,'docs/verification/multiplayer-20261022/runtime-pilot-supervisor-recovery.json'),receipt);
} finally { await unlock(); }
const stdout=openSync(resolve(run,'supervisor.stdout.log'),'a'),stderr=openSync(resolve(run,'supervisor.stderr.log'),'a');
const child=spawn(process.execPath,[supervisor,'--job',jobPath],{cwd:root,windowsHide:true,detached:true,stdio:['ignore',stdout,stderr]});
child.unref();closeSync(stdout);closeSync(stderr);console.log(JSON.stringify({pid:child.pid,runRoot:run,status:'RESUMING-SAME-WORKER-CHECKPOINT'}));
