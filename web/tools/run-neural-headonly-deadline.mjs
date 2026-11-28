// Independent absolute deadline guard; underlying supervisor owns recovery/leases.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { resolve, dirname } from 'node:path';
const jobPath=resolve(process.argv[2]);
const job=JSON.parse(await readFile(jobPath));
const budget=JSON.parse(await readFile(resolve('local_artifacts/neural-terminal-headonly-r3-20261021/arena-budget.json')));
assert.ok(Date.now()<budget.deadlineEpochMs,'Absolute arena budget exhausted');
const child=spawn(process.execPath,['--unhandled-rejections=strict',resolve('web/tools/supervise-three-player-job.mjs'),'--job',jobPath],
  {cwd:job.cwd,windowsHide:true,stdio:'inherit'});
let stopped=false;
const stop=()=>{if(child.exitCode===null&&child.signalCode===null){stopped=true;child.kill('SIGKILL');}};
// The supervisor host reaps its worker when this supervisor disconnects.
const timer=setTimeout(stop,Math.max(1,budget.deadlineEpochMs-Date.now()));
process.on('SIGINT',stop);process.on('SIGTERM',stop);
const result=await new Promise((done,fail)=>{child.once('error',fail);child.once('exit',(code,signal)=>done({code,signal}));});
clearTimeout(timer);
await writeFile(resolve(dirname(jobPath),'absolute-deadline-exit.json'),JSON.stringify({
  ...result,stoppedAtAbsoluteDeadline:stopped,deadlineEpochMs:budget.deadlineEpochMs,endedEpochMs:Date.now(),supervisorPid:child.pid})+'\n',{flag:'wx'});
process.exitCode=stopped?75:result.code??1;
