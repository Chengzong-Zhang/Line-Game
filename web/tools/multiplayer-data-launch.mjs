import { spawn } from 'node:child_process';
import { openSync, closeSync } from 'node:fs';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { resolve,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { freezeRuntime,sourceNames,atomic } from './multiplayer-data-lib.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),mode=process.argv[2]??'selection';
if(!['selection','data'].includes(mode))throw new Error('Usage: multiplayer-data-launch.mjs selection|data');
const run=resolve(root,`local_artifacts/multiplayer-20261022/${mode==='selection'?'selection-v2':'data-v2'}`),sources=resolve(run,'frozen');
await mkdir(run,{recursive:true});
// Keep rule identity from the calibrated snapshot; other chats may edit live rules.
await freezeRuntime(resolve(root,`local_artifacts/multiplayer-20261022/${mode==='data'?'data':'selection'}/frozen`),sources);
const worker=resolve(root,'web/tools/multiplayer-data-run.mjs'),config=resolve(root,`web/tools/configs/multiplayer-data-${mode==='data'?'pilot':'selection'}.json`),supervisor=resolve(root,'web/tools/supervise-three-player-job.mjs');
const job=resolve(run,'supervised-job.json');
await atomic(job,{schema:'lifeline-supervised-job-v1',command:[process.execPath,worker,'--config',config,'--run-root',run,'--sources',sources,'--migrate-from',resolve(root,`local_artifacts/multiplayer-20261022/${mode}`)],cwd:root,run_root:run,identity_files:[worker,config,resolve(root,'web/tools/multiplayer-data-lib.mjs'),...sourceNames.map(n=>resolve(sources,n))],max_wall_seconds:7200,worker_wall_seconds:1800,max_restarts:8,max_no_progress_exits:3,poll_ms:500});
const stdout=openSync(resolve(run,'supervisor.stdout.log'),'a'),stderr=openSync(resolve(run,'supervisor.stderr.log'),'a');
const child=spawn(process.execPath,[supervisor,'--job',job],{cwd:root,windowsHide:true,detached:true,stdio:['ignore',stdout,stderr]});
child.unref();closeSync(stdout);closeSync(stderr);console.log(JSON.stringify({pid:child.pid,runRoot:run,job,pause:resolve(run,'PAUSE'),stop:resolve(run,'STOP')}));
