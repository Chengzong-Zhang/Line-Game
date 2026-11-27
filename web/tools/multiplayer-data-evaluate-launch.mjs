import { spawn } from 'node:child_process';
import { openSync,closeSync } from 'node:fs';
import { resolve,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json,unseal,atomic } from './multiplayer-data-lib.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),option=(k,f)=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:f;
const run=resolve(option('--run-root','local_artifacts/multiplayer-20261022/runtime-pilot')),worker=resolve(root,option('--worker','web/tools/multiplayer-data-evaluate.mjs')),config=resolve(option('--config','web/tools/configs/multiplayer-data-runtime-pilot.json')),job=resolve(run,'supervised-job.json'),supervisor=resolve(root,'web/tools/supervise-three-player-job.mjs');
const settings=await json(config);
if(settings.prerequisiteReport){const prerequisite=await json(resolve(root,settings.prerequisiteReport));if(prerequisite.status!=='PASS-RUNTIME-PILOT-REPLAY'||prerequisite.developmentGate?.status!=='PASS-DEVELOPMENT-SCREEN')throw new Error('Held-out evaluation requires the configured size-5 development gate to pass');}
const prepare=spawn(process.execPath,[worker,'--config',config,'--run-root',run,'--freeze','--prepare-only'],{cwd:root,windowsHide:true,stdio:'inherit'});
const code=await new Promise(done=>prepare.once('exit',done));if(code!==0)throw new Error('Runtime snapshot preparation failed');
const frozen=unseal(await json(resolve(run,'frozen-files.json')));
await atomic(job,{schema:'lifeline-supervised-job-v1',command:[process.execPath,worker,'--config',config,'--run-root',run],cwd:root,run_root:run,identity_files:[worker,config,resolve(root,'web/tools/multiplayer-data-lib.mjs'),resolve(root,'web/tools/multiplayer-data-eval-actions.mjs'),...Object.keys(frozen).map(n=>resolve(run,'frozen',n))],max_wall_seconds:settings.budgetMinutes*60,worker_wall_seconds:600,max_restarts:5,max_no_progress_exits:2,poll_ms:500});
const stdout=openSync(resolve(run,'supervisor.stdout.log'),'a'),stderr=openSync(resolve(run,'supervisor.stderr.log'),'a');
const child=spawn(process.execPath,[supervisor,'--job',job],{cwd:root,windowsHide:true,detached:true,stdio:['ignore',stdout,stderr]});child.unref();closeSync(stdout);closeSync(stderr);
console.log(JSON.stringify({pid:child.pid,runRoot:run,job,pause:resolve(run,'PAUSE'),stop:resolve(run,'STOP'),gameBudget:settings.matchups.length*settings.playerCounts.length*(settings.gridSizes?.length??1)*2,wallMinutes:settings.budgetMinutes}));
