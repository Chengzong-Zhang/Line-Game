// Parent-vs-d0 supplemental launch gate; never mutates primary evaluation.
import assert from 'node:assert/strict';
import {readFile,open} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../..');
const master=resolve(repo,'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000'),root=resolve(master,'parent-d0-supplement-20261122'),primary=resolve(master,'final-transfer-v3-20261122'),loop=resolve(master,'generalization-loop-v4-recovery');
const reporter=resolve(repo,'working/tools/report-final-transfer-v3-20261122.mjs'),arena=resolve(repo,'web/tools/run-native-pv-arena-v8.mjs');
const deadline=1795365000000,cutoff=1795360800000,planHash='7d9d576134f81468f4f2fe5baf18ab8d45a767562541b14c8105b47d3d5046c2';
const sha=x=>createHash('sha256').update(x).digest('hex'),digest=x=>sha(JSON.stringify(x));
async function bytes(p){return readFile(p)}async function json(p){return JSON.parse(await bytes(p))}async function hash(p){return sha(await bytes(p))}
function unseal(x){const {integrity,...body}=x;assert.equal(integrity,digest(body));return body}
async function absent(p){try{await readFile(p);return false}catch(e){if(e.code==='ENOENT')return true;throw e}}
async function primaryEvidence(){
 const proc=spawnSync(process.execPath,[reporter,'--partial'],{cwd:repo,encoding:'utf8',maxBuffer:8*1024*1024});assert.equal(proc.status,0,`Primary audit failed: ${proc.stderr}`);const result=JSON.parse(proc.stdout);assert.equal(result.status,'COMPLETE_RULE_REPLAY_NOT_ADMISSION');assert.equal(result.totals.planned,32);assert.equal(result.totals.in_progress+result.totals.unplayed,0);assert(result.batches.every(b=>b.clean_complete));
 const keys=['plan',...['a','b'].flatMap(b=>['config','job','checkpoint','supervisor','progress','summary','final_exit'].map(x=>`batch_${b}_${x}`))];
 return digest(keys.map(k=>{assert(result.inputs[k],`Missing ${k}`);return [k,result.inputs[k].sha256]}));
}
async function completeA(binding){
 const r=resolve(root,'batch-a'),cfg=await json(resolve(r,'config.json'));
 const cp=unseal(await json(resolve(r,'checkpoint.json'))),sup=unseal(await json(resolve(r,'supervisor-state.json'))),progress=await json(resolve(r,'progress.json')),summary=await json(resolve(r,'summary.json'));
 assert.equal(sup.status,'COMPLETE');assert.equal(sup.active_attempt,null);assert.equal(sup.worker_pid,null);const exit=await json(resolve(r,`worker-${sup.attempts}.exit.json`));assert.equal(exit.identity,sup.identity);assert.equal(exit.attempt,sup.attempts);assert.equal(exit.exit_code,0);assert.equal(exit.signal,null);assert.equal(exit.cancelled,null);
 assert.equal(cp.identity,sup.worker_identity);assert.equal(cp.identity,progress.identity);assert.equal(cp.identity,summary.identity);assert.equal(progress.status,'COMPLETE');assert.equal(progress.completed_games,4);assert.equal(progress.planned_games,4);assert.equal(cp.games.length,4);assert.equal(cp.units,progress.progress_units);assert.equal(summary.configHash,binding.config_sha256.a);assert.equal(cp.identity,digest({configHash:summary.configHash,sourceHashes:summary.sourceHashes,runtime:summary.runtime}));assert.equal(summary.games.length,4);
 for(let i=0;i<4;i++){const g=cp.games[i];assert.equal(g.id,cfg.schedule[i].id);assert(g.result);assert.deepEqual(summary.games[i],{id:g.id,actions:g.actions.length,result:g.result});}
 for(const [p,h]of Object.entries(summary.sourceHashes))assert.equal(await hash(p),h,`Arena source drift: ${p}`);
 return digest([await hash(resolve(r,'checkpoint.json')),await hash(resolve(r,'supervisor-state.json')),await hash(resolve(r,'progress.json')),await hash(resolve(r,'summary.json')),await hash(resolve(r,`worker-${sup.attempts}.exit.json`))]);
}
export async function validatePrepared(bindingPath,expectedSha,batchId,now=Date.now(),createReceipt=false){
 assert.equal(resolve(bindingPath),resolve(root,'binding.json'));assert(['a','b'].includes(batchId));assert(Number.isSafeInteger(now)&&now<deadline);assert.equal(await hash(bindingPath),expectedSha);const binding=await json(bindingPath);assert.equal(binding.schema,'lifeline-parent-d0-execution-binding-v1');assert.equal(binding.plan_sha256,planHash);assert.equal(await hash(resolve(root,'plan.json')),planHash);assert.equal(binding.deadline_epoch_ms,deadline);assert.equal(binding.start_before_epoch_ms,cutoff);
 for(const [p,h]of Object.entries(binding.source_hashes))assert.equal(await hash(p),h,`Frozen source drift: ${p}`);assert.equal(binding.source_hashes[self],await hash(self));
 for(const dir of [master,loop,primary,resolve(primary,'batch-a'),resolve(primary,'batch-b'),root,resolve(root,'batch-a'),resolve(root,'batch-b')])for(const name of ['STOP','PAUSE'])assert(await absent(resolve(dir,name)),`Blocked marker ${dir}/${name}`);
 const primaryDigest=await primaryEvidence();assert(Date.now()<deadline,'Deadline reached during validation');
 const receiptPath=resolve(root,'first-start.json');let receipt=null;try{receipt=unseal(await json(receiptPath))}catch(e){if(e.code!=='ENOENT')throw e;}
 if(receipt){assert.equal(receipt.schema,'lifeline-parent-d0-first-start-v1');assert.equal(receipt.binding_sha256,expectedSha);assert.equal(receipt.plan_sha256,planHash);assert.equal(receipt.primary_evidence_sha256,primaryDigest);assert(Number.isSafeInteger(receipt.started_epoch_ms)&&receipt.started_epoch_ms<cutoff);}
 else {assert.equal(batchId,'a','Batch B requires first-start receipt');assert(now<cutoff&&Date.now()<cutoff,'Initial supplement launch cutoff reached');}
 if(batchId==='a')assert(await absent(resolve(root,'batch-b/supervisor-state.json')),'Cannot run A after B started');
 const gate=batchId==='b'?await completeA(binding):null;
 if(!receipt&&createReceipt){const started=Date.now();assert(started<cutoff);const body={schema:'lifeline-parent-d0-first-start-v1',plan_sha256:planHash,binding_sha256:expectedSha,primary_evidence_sha256:primaryDigest,started_epoch_ms:started};const h=await open(receiptPath,'wx');try{await h.writeFile(JSON.stringify({...body,integrity:digest(body)},null,2)+'\n');await h.sync();}finally{await h.close();}receipt=body;}
 assert(Date.now()<deadline);return {binding,batch:batchId,configPath:resolve(root,`batch-${batchId}/config.json`),runRoot:resolve(root,`batch-${batchId}`),primaryDigest,priorBatchDigest:gate,receipt:!!receipt};
}
async function main(args){assert.equal(args.length,6);assert.equal(args[0],'--binding');assert.equal(args[2],'--binding-sha256');assert.equal(args[4],'--batch');const info=await validatePrepared(resolve(args[1]),args[3],args[5],Date.now(),false);const {main:v8Main}=await import(pathToFileURL(arena).href);const verified=await validatePrepared(resolve(args[1]),args[3],args[5],Date.now(),true);assert.equal(info.primaryDigest,verified.primaryDigest);assert.equal(info.priorBatchDigest,verified.priorBatchDigest);assert(Date.now()<deadline);return v8Main(['--config',verified.configPath,'--run-root',verified.runRoot]);}
if(process.argv[1]&&resolve(process.argv[1])===self){try{process.exitCode=await main(process.argv.slice(2));}catch(e){console.error(e.stack);process.exitCode=78;}}
