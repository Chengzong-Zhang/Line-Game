import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, atomic, unseal, sha, freezeRuntime, sourceNames, lease,loadRuntime,restoreEngine,outcome } from './multiplayer-data-lib.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),out=resolve(root,`local_artifacts/multiplayer-20261022/recovery-${Date.now()}`);
const worker=resolve(root,'web/tools/multiplayer-data-run.mjs'),supervisor=resolve(root,'web/tools/supervise-three-player-job.mjs');
await mkdir(out,{recursive:true});
const source=resolve(out,'frozen'),config=resolve(out,'config.json');
await freezeRuntime(resolve(root,'web/web前端'),source);
const runtime=await loadRuntime(source),terminalEngine=new runtime.GameEngine({gridSize:5,playerCount:2,rulesVersion:'territory-v2',deferTerritoryUpdates:true});
terminalEngine.playMove(terminalEngine.getLegalMoves()[0].point);terminalEngine.skipTurn();terminalEngine.skipTurn();
assert(terminalEngine.gameOver);assert.deepEqual(outcome(restoreEngine(runtime,runtime.serializeEngineState(terminalEngine))),outcome(terminalEngine));
await atomic(config,{schema:'lifeline-multiplayer-data-config-v1',mode:'training',seed:2123,playerCounts:[3],sizes:[5],replicas:2,maxSteps:5,teacherDepth:2,teacherNodes:80,temperature:1,exploration:0.15});
function command(run,extra=[]) {return [worker,'--config',config,'--sources',source,'--run-root',resolve(out,run),...extra];}
function execute(args){return new Promise(done=>{let stderr='';const p=spawn(process.execPath,args,{cwd:root,windowsHide:true});p.stderr.on('data',d=>stderr+=d);p.on('exit',code=>done({code,stderr}));});}
assert.equal((await execute(command('clean'))).code,0);
assert.equal((await execute(command('interrupted',['--crash-after','3']))).code,86);
await writeFile(resolve(out,'interrupted','incomplete.tmp'),'{');
assert.equal((await execute(command('interrupted',['--crash-after','3']))).code,0);
const expected=unseal(await json(resolve(out,'clean','manifest.json')));
for(const record of expected.episodes)assert.equal(sha(await readFile(resolve(out,'clean',record.path))),sha(await readFile(resolve(out,'interrupted',record.path))));
const release=await lease(resolve(out,'duplicate'));assert.equal((await execute(command('duplicate'))).code,76);await release();
for(const marker of ['PAUSE','STOP']) {
  const run=marker.toLowerCase();await mkdir(resolve(out,run),{recursive:true});await writeFile(resolve(out,run,marker),'requested\n');
  assert.equal((await execute(command(run))).code,75);assert.equal((await json(resolve(out,run,'progress.json'))).status,marker==='PAUSE'?'PAUSED':'STOPPED');
}
const corrupt=await json(resolve(out,'interrupted','checkpoint.json'));corrupt.steps++;await atomic(resolve(out,'interrupted','checkpoint.json'),corrupt);
assert.equal((await execute(command('interrupted'))).code,78);
const jobPath=resolve(out,'job.json');
await atomic(jobPath,{schema:'lifeline-supervised-job-v1',command:[process.execPath,...command('supervised',['--crash-after','3'])],cwd:root,run_root:resolve(out,'supervised'),identity_files:[worker,resolve(root,'web/tools/multiplayer-data-lib.mjs'),config,...sourceNames.map(n=>resolve(source,n))],max_wall_seconds:60,worker_wall_seconds:20,max_restarts:3,max_no_progress_exits:2,poll_ms:100});
const supervised=await execute([supervisor,'--job',jobPath]);assert.equal(supervised.code,0,supervised.stderr);
const state=unseal(await json(resolve(out,'supervised','supervisor-state.json')));assert.equal(state.status,'COMPLETE');assert.equal(state.attempts,2);
for(const record of expected.episodes)assert.equal(sha(await readFile(resolve(out,'clean',record.path))),sha(await readFile(resolve(out,'supervised',record.path))));
const report={status:'PASS',checks:['step-atomic-resume-byte-parity','terminal-cache-invalidation-on-restore','partial-write-isolation','duplicate-worker-exclusion','pause','stop','corruption-refusal','supervisor-kill-recovery-byte-parity'],runRoot:out,source_hashes:expected.source_hashes,supervisorAttempts:state.attempts,scope:'Reliability fixtures only; not strength evidence'};
await atomic(resolve(root,'docs/verification/multiplayer-20261022/data-recovery.json'),report);console.log(JSON.stringify(report));
