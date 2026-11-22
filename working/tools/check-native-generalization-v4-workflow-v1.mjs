// Read-only display-guard decision for one authorized v4 recovery workflow.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const terminal=new Set(['STOPPING','STOPPED','PAUSING','PAUSED','FATAL','FAILED','RETRY_EXHAUSTED','BUDGET_EXHAUSTED','INTERRUPTED','DATA_INCOMPLETE']);
async function optional(p){try{return await readFile(p,'utf8');}catch(e){if(e.code==='ENOENT')return null;throw e;}}
async function marker(root){for(const n of ['STOP','PAUSE'])if(await optional(resolve(root,n))!==null)return n;return null;}
async function sealed(path,required=true){const raw=await optional(path);if(raw===null){if(required)throw Error('Missing state');return null;}
  const {integrity,...body}=JSON.parse(raw);if(!/^[a-f0-9]{64}$/.test(integrity??'')||integrity!==sha(body))throw Error('Invalid state integrity');return body;}
function inside(child,root){const rel=relative(root,child);return rel && rel!=='..' && !rel.startsWith('..'+sep) && !isAbsolute(rel);}
export async function assessWorkflow(master){
  try {
    master=resolve(master);const loop=resolve(master,'generalization-loop-v4-recovery'),stop=await marker(master)??await marker(loop);
    if(stop)return {stop:`WORKFLOW_${stop}`};
    const sup=await sealed(resolve(loop,'supervisor-state.json')),cycle=await sealed(resolve(loop,'cycle-checkpoint.json'));
    if(sup.schema!=='lifeline-supervisor-state-v1'||cycle.schema!=='lifeline-native-selfplay-cycle-state-v4')throw Error('Bad loop schema');
    if(terminal.has(sup.status))return {stop:`SUPERVISOR_${sup.status}`};
    if(terminal.has(cycle.status))return {stop:`CYCLE_${cycle.status}`};
    if(!['RUNNING','PREPARED','COMPLETE'].includes(sup.status)||!['RUNNING','COMPLETE'].includes(cycle.status))throw Error('Unknown loop status');
    if(cycle.active_job){const job=resolve(cycle.active_job);if(!inside(job,loop)||basename(job).toLowerCase()!=='job.json')throw Error('Invalid child path');
      const root=dirname(job),m=await marker(root);if(m)return {stop:`CHILD_${m}`};
      const child=await sealed(resolve(root,'supervisor-state.json'),false);
      if(child&&terminal.has(child.status))return {stop:`CHILD_${child.status}`};}
    let completed=0;
    for(const batch of ['batch-a','batch-b']){
      const root=resolve(master,'final-transfer-v3-20261122',batch),m=await marker(root);
      if(m)return {stop:`${batch}_${m}`};
      const state=await sealed(resolve(root,'supervisor-state.json'),false);
      if(!state)continue;
      if(state.schema!=='lifeline-supervisor-state-v1')throw Error('Bad evaluation schema');
      if(terminal.has(state.status))return {stop:`${batch}_${state.status}`};
      if(state.status==='COMPLETE'){
        const raw=await optional(resolve(root,'progress.json'));
        if(raw===null)throw Error('Completed evaluation missing progress');
        const progress=JSON.parse(raw);
        if(progress.status!=='COMPLETE'||!state.worker_identity||state.worker_identity!==progress.identity||state.active_attempt!=null)throw Error('Completed evaluation inconsistent');
        completed++;
      }else if(!['RUNNING','PREPARED'].includes(state.status))throw Error('Unknown evaluation status');
    }
    if(sup.status==='COMPLETE'&&cycle.status==='COMPLETE'&&completed===2)return {stop:'ALL_EVALUATIONS_COMPLETE'};
    return {stop:null,loop_supervisor:sup.status,cycle:cycle.status,completed_evaluations:completed};
  }catch(e){return {stop:'STATE_UNREADABLE',error:e.message};}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.argv.length!==3||!isAbsolute(process.argv[2])){console.error('Expected absolute master path');process.exitCode=2;}
  else console.log(JSON.stringify(await assessWorkflow(process.argv[2])));
}
