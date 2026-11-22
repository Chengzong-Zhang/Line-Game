// Same-process launch gate. No V8 import, worker, model, or search before all pins pass.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, dirname, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const SELF=fileURLToPath(import.meta.url),REPO=resolve(dirname(SELF),'../..');
const V8=resolve(REPO,'web/tools/run-native-pv-arena-v8.mjs'),DEADLINE=1795365000000,START=1795329000000;
const sha=x=>createHash('sha256').update(x).digest('hex'),digest=x=>sha(JSON.stringify(x));
const check=(v,m)=>{if(!v)throw Error(m)},hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const norm=x=>process.platform==='win32'?resolve(x).toLowerCase():resolve(x);
async function bytes(path){check(isAbsolute(path??''),'Expected absolute path');return readFile(path);}
async function json(path){return JSON.parse(await bytes(path));}
function unseal(envelope){const {integrity,...body}=envelope;check(hex(integrity)&&digest(body)===integrity,'Invalid sealed state');return body;}
function checkConfig(c,batch,plan){
 check(c?.schema==='lifeline-baseline-arena-v8-native-evaluation'&&c.openings?.length===2&&c.schedule?.length===16
  &&JSON.stringify(c.openings.map(x=>x.id))===JSON.stringify(batch.opening_ids)&&c.profiles?.length===5
  &&c.timeoutMs===10000&&c.maxPlies===200,'Invalid batch configuration');
 const [selected,old,m3,m4,gail]=c.profiles;
 const native=p=>p?.strategy==='native-pv-puct-v1'&&p.testOnly===false&&p.timeLimitMs===10000
  &&p.searchTimeMs===7500&&p.maxSimulations===1024&&p.maxNodes===2048&&p.maxDepth===16
  &&p.cPuct===1.4&&p.priorMix===0.05&&p.proofTimeMs===75;
 check(native(selected)&&native(old)&&norm(selected.candidatePath)===norm(plan.candidate.path)
  &&selected.candidateSha256===plan.candidate.sha256
  &&old.candidateSha256==='44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9'
  &&m3?.strategy==='minimax'&&m3.depth===3&&m3.timeLimitMs===7500
  &&m4?.strategy==='minimax'&&m4.depth===4&&m4.timeLimitMs===7500
  &&gail?.strategy==='model-free'&&gail.modelId==='gail-all-sizes'&&gail.timeLimitMs===2500,'Invalid batch profiles');
 const expected=c.openings.flatMap(o=>[1,2,3,4].flatMap(i=>[[0,i],[i,0]].map(([b,w])=>({
  id:`opening-${o.id}-black-${b}-white-${w}`,openingId:o.id,blackProfileIndex:b,whiteProfileIndex:w}))));
 check(JSON.stringify(c.schedule)===JSON.stringify(expected),'Invalid pairing schedule');
}
async function completedBatchA(plan){
 const a=plan.batches[0],root=a.run_root;
 const [supRaw,progressRaw,cpRaw,summaryRaw]=await Promise.all(['supervisor-state.json','progress.json','checkpoint.json','summary.json']
  .map(n=>bytes(resolve(root,n))));
 const sup=unseal(JSON.parse(supRaw)),progress=JSON.parse(progressRaw),cp=unseal(JSON.parse(cpRaw)),summary=JSON.parse(summaryRaw);
 check(sup.schema==='lifeline-supervisor-state-v1'&&sup.status==='COMPLETE'&&sup.worker_pid===null
  &&sup.active_attempt===null&&Number.isSafeInteger(sup.attempts)&&sup.attempts>=1,'Batch A supervisor not complete');
 const exitRaw=await bytes(resolve(root,`worker-${sup.attempts}.exit.json`)),exit=JSON.parse(exitRaw);
 check(exit.attempt===sup.attempts&&exit.identity===sup.identity&&exit.exit_code===0&&exit.signal===null
  &&exit.cancelled===null,'Batch A final worker exit not clean');
 check(progress.status==='COMPLETE'&&progress.completed_games===16&&progress.planned_games===16
  &&cp.identity===progress.identity&&summary.identity===cp.identity&&sup.worker_identity===cp.identity
  &&summary.configHash===a.config_sha256&&cp.games?.length===16&&summary.games?.length===16,'Batch A evidence incomplete');
 const config=await json(a.config_path);
 for(let i=0;i<16;i++)check(cp.games[i]?.id===config.schedule[i].id&&cp.games[i]?.result
  &&summary.games[i]?.id===config.schedule[i].id&&summary.games[i]?.result?.status===cp.games[i].result.status,
  'Batch A schedule/result mismatch');
 return digest([sha(supRaw),sha(progressRaw),sha(cpRaw),sha(summaryRaw),sha(exitRaw)]);
}
export async function validatePrepared(planPath,expectedSha,batchId,now=Date.now()){
 check(isAbsolute(planPath??'')&&hex(expectedSha)&&['a','b'].includes(batchId),'Invalid launch arguments');
 const raw=await bytes(planPath);check(sha(raw)===expectedSha,'Plan bytes changed');const plan=JSON.parse(raw);
 check(plan.schema==='lifeline-final-transfer-plan-v3'&&plan.status==='PREPARED_NOT_STARTED'
  &&plan.deadline_epoch_ms===DEADLINE&&Number.isFinite(now)&&now>=START&&now<DEADLINE
  &&plan.planned_games===32&&plan.batches?.length===2&&plan.batches[0].id==='a'&&plan.batches[1].id==='b'
  &&plan.batches.every(b=>b.planned_games===16)&&plan.source_hashes&&hex(plan.candidate?.sha256),'Invalid or expired plan');
 const mustPin=[[SELF,plan.source_hashes[SELF]],[V8,plan.source_hashes[V8]],
  [plan.openings_path,plan.openings_sha256],[plan.cycle_path,plan.cycle_sha256],
  [plan.candidate.path,plan.candidate.sha256],[plan.window_path,plan.window_sha256],[plan.authorization_path,plan.authorization_sha256]];
 check(norm(plan.checked_runner_path)===norm(SELF)&&norm(plan.v8_runner_path)===norm(V8),'Wrong executable paths');
 for(const [p,h] of mustPin)check(isAbsolute(p??'')&&hex(h)&&plan.source_hashes[p]===h,'Required source pin missing');
 for(const [p,h] of Object.entries(plan.source_hashes))check(isAbsolute(p)&&hex(h)&&sha(await bytes(p))===h,'Pinned source drift: '+p);
 const cycle=unseal(await json(plan.cycle_path));
 check(cycle.schema==='lifeline-native-selfplay-cycle-state-v4'&&cycle.completed_generations>=1
  &&['COMPLETE','PAUSED','STOPPED'].includes(cycle.status)&&!cycle.active_job,'Training cycle is not quiescent');
 const window=await json(plan.window_path),authorization=await json(plan.authorization_path);
 check(window.schema==='lifeline-authorized-compute-window-v1'&&window.start_epoch_ms===START
  &&window.deadline_epoch_ms===DEADLINE&&window.max_wall_ms===36000000
  &&authorization.schema==='lifeline-owner-training-direction-v1'&&authorization.parent_window_sha256===plan.window_sha256
  &&authorization.master_start_epoch_ms===START&&authorization.absolute_deadline_epoch_ms===DEADLINE
  &&authorization.training_allowed===true&&authorization.publication_allowed===false&&authorization.paid_compute_allowed===false,
  'Window or authorization mismatch');
 const receipt=await json(plan.candidate.receipt_path);
 check(receipt.status==='FIT_COMPLETE_NOT_ADMITTED'&&receipt.candidate_sha256===plan.candidate.sha256
  &&plan.source_hashes[plan.candidate.receipt_path]===sha(await bytes(plan.candidate.receipt_path)),'Candidate receipt mismatch');
 for(const batch of plan.batches){
  check(isAbsolute(batch.run_root)&&isAbsolute(batch.config_path)&&norm(dirname(batch.config_path))===norm(batch.run_root)
   &&hex(batch.config_sha256)&&sha(await bytes(batch.config_path))===batch.config_sha256,'Batch configuration drift');
  checkConfig(await json(batch.config_path),batch,plan);
 }
 check(new Set(plan.batches.flatMap(x=>x.opening_ids)).size===4,'Duplicate prefix across batches');
 const gate=batchId==='b'?await completedBatchA(plan):null;
 return {plan,planSha:expectedSha,batch:plan.batches.find(b=>b.id===batchId),gate};
}
async function main(args){
 check(args.length===6&&args[0]==='--plan'&&args[2]==='--plan-sha256'&&args[4]==='--batch','Invalid CLI');
 let info=await validatePrepared(resolve(args[1]),args[3],args[5]);
 check(Date.now()<DEADLINE,'Deadline reached during first validation');
 const gateBefore=info.gate;
 const {main:v8Main}=await import(pathToFileURL(V8).href);
 info=await validatePrepared(resolve(args[1]),args[3],args[5]);
 check(info.gate===gateBefore,'Preceding batch evidence changed during load');
 check(Date.now()<DEADLINE,'Deadline reached during final validation; do not start arena');
 return v8Main(['--config',info.batch.config_path,'--run-root',info.batch.run_root]);
}
if(process.argv[1]&&resolve(process.argv[1])===SELF){try{process.exitCode=await main(process.argv.slice(2));}
 catch(e){console.error(e.stack);process.exitCode=78;}}
