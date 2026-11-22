// Synthetic decision fixtures only: no power request, real window or worker.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir,mkdtemp,writeFile,unlink } from 'node:fs/promises';
import { dirname,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assessWorkflow } from '../../working/tools/check-native-generalization-v4-workflow-v1.mjs';
const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const base=await mkdtemp(resolve(repo,'working/tmp/display-v4-workflow-fixture-'));
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const put=(p,x)=>writeFile(p,JSON.stringify(x));const seal=x=>({...x,integrity:hash(x)});
const loop=resolve(base,'generalization-loop-v4-recovery'), a=resolve(base,'final-transfer-v3-20261122/batch-a'),b=resolve(base,'final-transfer-v3-20261122/batch-b');
for(const d of [loop,a,b])await mkdir(d,{recursive:true});
async function states(s='RUNNING',c='RUNNING'){await put(resolve(loop,'supervisor-state.json'),seal({schema:'lifeline-supervisor-state-v1',status:s}));await put(resolve(loop,'cycle-checkpoint.json'),seal({schema:'lifeline-native-selfplay-cycle-state-v4',status:c,active_job:null}));}
async function evalState(root,status){await put(resolve(root,'supervisor-state.json'),seal({schema:'lifeline-supervisor-state-v1',status,worker_identity:'fixture',active_attempt:null}));if(status==='COMPLETE')await put(resolve(root,'progress.json'),{status:'COMPLETE',identity:'fixture'});}
const result=[];async function expect(name,want){const v=await assessWorkflow(base);assert.equal(v.stop,want,`${name}: ${JSON.stringify(v)}`);result.push(name);}
await states();await expect('running',null);
const old=resolve(base,'generalization-loop-v3');await mkdir(old,{recursive:true});
await put(resolve(old,'supervisor-state.json'),seal({schema:'lifeline-supervisor-state-v1',status:'FATAL'}));
await expect('old_v3_fatal_does_not_block_v4',null);
await states('COMPLETE','COMPLETE');await expect('loop_completed_no_evaluations',null);
await evalState(a,'COMPLETE');await expect('one_batch_complete',null);
await evalState(b,'RUNNING');await expect('one_complete_one_running',null);
await evalState(b,'COMPLETE');await expect('both_evaluations_complete','ALL_EVALUATIONS_COMPLETE');
await states();await expect('both_batches_do_not_end_running_loop',null);
for(const [root,name,want] of [[base,'STOP','WORKFLOW_STOP'],[loop,'PAUSE','WORKFLOW_PAUSE'],[a,'STOP','batch-a_STOP'],[b,'PAUSE','batch-b_PAUSE']]){const p=resolve(root,name);await writeFile(p,'');await expect(want,want);await unlink(p);}
for(const [root,name,want] of [[a,'PAUSE','batch-a_PAUSE'],[b,'STOP','batch-b_STOP']]){const p=resolve(root,name);await writeFile(p,'');await expect(want,want);await unlink(p);}
const child=resolve(loop,'g001/data');await mkdir(child,{recursive:true});const childJob=resolve(child,'job.json');await put(childJob,{});
await put(resolve(loop,'cycle-checkpoint.json'),seal({schema:'lifeline-native-selfplay-cycle-state-v4',status:'RUNNING',active_job:childJob}));
await put(resolve(child,'supervisor-state.json'),seal({schema:'lifeline-supervisor-state-v1',status:'RUNNING'}));
for(const name of ['STOP','PAUSE']){const p=resolve(child,name);await writeFile(p,'');await expect(`active_child_${name}`,`CHILD_${name}`);await unlink(p);}
await put(resolve(child,'supervisor-state.json'),seal({schema:'lifeline-supervisor-state-v1',status:'FATAL'}));await expect('active_child_fatal','CHILD_FATAL');
await states('FATAL');await expect('loop_fatal','SUPERVISOR_FATAL');await states('RETRY_EXHAUSTED');await expect('loop_retry','SUPERVISOR_RETRY_EXHAUSTED');
await states();await evalState(a,'FATAL');await expect('evaluation_fatal','batch-a_FATAL');await evalState(a,'RETRY_EXHAUSTED');await expect('evaluation_retry','batch-a_RETRY_EXHAUSTED');
await evalState(a,'COMPLETE');await put(resolve(a,'progress.json'),{status:'COMPLETE',identity:'wrong'});await expect('mismatched_complete_progress','STATE_UNREADABLE');
await writeFile(resolve(loop,'cycle-checkpoint.json'),'{');await expect('corrupt_seal','STATE_UNREADABLE');
console.log(JSON.stringify({status:'PASS',cases:result.length,base,scope:'synthetic decision fixtures only'}));
