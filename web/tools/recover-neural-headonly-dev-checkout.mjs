// Restore proven original bytes and continue saved games in a new run root.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
const sha = b => createHash('sha256').update(b).digest('hex');
const base = resolve('local_artifacts/neural-terminal-headonly-r3-20261021');
const old = resolve(base, 'dev'), next = resolve(base, 'dev-checkout-recovery');
const read = async p => JSON.parse(await readFile(p));
const diagnosis = await read(resolve(base,'checkout-byte-diagnosis.json'));
const identity = await read(resolve(old,'identity.json'));
const restorations = [];
for (const entry of diagnosis.changed) {
  const current = await readFile(entry.path);
  assert.equal(sha(current),entry.current,'Working file changed since diagnosis');
  const original = entry.path.endsWith('research-ai\\manifest.json')
    ? await readFile(resolve('local_artifacts/neural-arena-v2-recovery-1792517887310/parent-manifests/manifest.json'))
    : Buffer.from(current.toString().replace(/\r?\n/g,'\r\n'));
  assert.equal(sha(original),entry.hash,'Recovered bytes must match the original hash exactly');
  assert.equal(original.toString().replace(/\r\n/g,'\n'),current.toString().replace(/\r\n/g,'\n'),'Only newline bytes may differ');
  const backup=resolve(base,`checkout-lf-${sha(entry.path).slice(0,12)}.bytes`);
  await writeFile(backup,current,{flag:'wx'});
  await writeFile(entry.path,original);
  restorations.push({...entry,backup});
}
const jobBytes=await readFile(resolve(old,'job.json')), job=JSON.parse(jobBytes);
const hashes={};
for(const p of [resolve('web/tools/supervise-three-player-job.mjs'),...job.identity_files.map(p=>resolve(job.cwd,p))])hashes[p]=sha(await readFile(p));
const originalState=await read(resolve(old,'supervisor-state.json'));
assert.equal(sha(JSON.stringify({raw_job_sha256:sha(jobBytes),identity_files:hashes})),originalState.identity);
for(const[p,h]of Object.entries(identity.source_hashes))assert.equal(sha(await readFile(resolve(p))),h);
const checkpoint=await read(resolve(old,'checkpoint.json'));
for(const ref of checkpoint.completed)assert.equal(sha(await readFile(resolve(old,ref.path))),ref.sha256);
await mkdir(next);
for(const name of ['games','identity.json','checkpoint.json','progress.json'])await cp(resolve(old,name),resolve(next,name),{recursive:true,errorOnExist:true,force:false});
const budget=await read(resolve(base,'arena-budget.json'));
const remaining=Math.floor((budget.deadlineEpochMs-Date.now())/1000)-5;
assert.ok(remaining>0);
const command=[...job.command], index=command.indexOf('--run-root');command[index+1]=next;
const nextJob={...job,run_root:next,command,max_wall_seconds:remaining,worker_wall_seconds:Math.min(330,remaining),
  identity_files:[...job.identity_files,resolve('web/tools/recover-neural-headonly-dev-checkout.mjs'),resolve('web/tools/run-neural-headonly-deadline.mjs')]};
await writeFile(resolve(next,'job.json'),JSON.stringify(nextJob,null,2)+'\n',{flag:'wx'});
const receipt={status:'EXACT_IDENTITY_RECOVERED_READY_TO_RESUME',oldRun:old,newRun:next,
  originalSupervisorIdentity:originalState.identity,scientificIdentity:identity.identity,
  completedGamesPreserved:checkpoint.completed.length,progressUnits:checkpoint.units,
  checkpointSha256:sha(await readFile(resolve(next,'checkpoint.json'))),restorations,
  deadlineEpochMs:budget.deadlineEpochMs,createdUtc:new Date().toISOString(),
  cause:'Concurrent checkout temporarily removed frozen files and normalized three parent manifest newline encodings. Original mixed/CRLF bytes restored exactly; no semantic, model or numerical protocol change.'};
await writeFile(resolve(base,'checkout-recovery.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(receipt));
