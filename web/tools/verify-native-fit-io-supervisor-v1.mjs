import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nativePolicyValueFitSourceHashes } from './train-native-policy-value-v1.mjs';

// Two tiny test-only CPU fits; no product candidate or strength claim.
assert.equal(process.platform,'win32','This test requires Windows file-sharing semantics');
const argv=process.argv.slice(2), flags=['--dataset','--parent','--python','--absolute-deadline-ms'];
assert.equal(argv.length,8);for(const f of flags) assert.equal(argv.filter(x=>x===f).length,1);
const get=k=>argv[argv.indexOf(k)+1], dataset=get('--dataset'),parent=get('--parent'),python=get('--python');
const globalDeadline=Number(get('--absolute-deadline-ms')), deadline=Math.min(globalDeadline,Date.now()+120000);
assert.ok([dataset,parent,python].every(isAbsolute)&&Number.isSafeInteger(globalDeadline)&&deadline>Date.now()+5000);
const sha=x=>createHash('sha256').update(x).digest('hex'), json=async p=>JSON.parse(await readFile(p,'utf8'));
const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),manifest=resolve(dataset,'manifest.json');
assert.equal(resolve(await realpath(dataset)),resolve(dataset));
const manifestRaw=await readFile(manifest), m=JSON.parse(manifestRaw);assert.equal(m.test_only,true);assert.equal(m.domain.gridSize,5);
const parentHash=sha(await readFile(parent)), manifestHash=sha(manifestRaw);
const work=await mkdtemp(resolve(repo,'working/tmp/native-fit-io-supervisor-'));
const supervisor=resolve(repo,'web/tools/supervise-ai-experiment-20261117.mjs');
const controller=resolve(repo,'web/tools/train-native-policy-value-v1.mjs');
const helper=resolve(repo,'web/tools/verify-native-fit-io-supervisor-v1-helper.py');
const sourceHashes=await nativePolicyValueFitSourceHashes(python);
const sourcePaths=Object.keys(sourceHashes).map(x=>isAbsolute(x)?x:resolve(repo,x));
const datasetFiles=[manifest,...m.records.flatMap(r=>['trajectory','search','proof'].flatMap(k=>r[k]?[resolve(dataset,r[k].path)]:[]))];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const children=new Set(), roots=[];
function run(command,args) {
 const p=spawn(command,args,{cwd:repo,windowsHide:true,stdio:['pipe','pipe','pipe']});children.add(p);
 let stdout='',stderr='';p.stdout.on('data',v=>stdout+=v);p.stderr.on('data',v=>stderr+=v);
 const done=new Promise((yes,no)=>{p.once('error',no);p.once('close',(code,signal)=>{children.delete(p);yes({code,signal,stdout,stderr});});});
 return {p,done,get stdout(){return stdout;},get stderr(){return stderr;}};
}
async function freePort(port) {
 const server=createServer(socket=>socket.destroy());
 return await new Promise((yes,no)=>{
  server.once('error',e=>e.code==='EADDRINUSE'?yes(false):no(e));
  server.listen({host:'127.0.0.1',port,exclusive:true},()=>server.close(e=>e?no(e):yes(true)));
 });
}
async function configFor(name) {
 let root=null;
 for(let attempt=0;attempt<20;attempt++) {
  const candidate=await mkdtemp(resolve(work,name+'-'));
  const normalized=process.platform==='win32'?resolve(candidate).toLowerCase():resolve(candidate);
  const controllerPort=10000+parseInt(sha(normalized+'|native-pv-controller').slice(0,8),16)%5000;
  const preparerPort=15000+parseInt(sha(normalized).slice(0,8),16)%5000;
  if(await freePort(controllerPort) && await freePort(preparerPort)) {root=candidate;break;}
 }
 assert.ok(root,`No available ${name} lease ports after 20 attempts`);roots.push(root);
 const config={schema:'lifeline-native-policy-value-fit-config-v1',datasetRoot:dataset,manifestPath:manifest,
  manifestSha256:manifestHash,runRoot:root,parentCandidatePath:parent,parentCandidateSha256:parentHash,pythonExecutable:python,
  fit:{testOnly:true,size:5,mode:'joint',device:'cpu',seed:17,batchSize:2,learningRate:0.001,policyWeight:1,valueWeight:1,
    totalUpdates:6,absoluteDeadlineEpochMs:deadline}};
 const configPath=resolve(root,'config.json'),raw=Buffer.from(JSON.stringify(config)+'\n');await writeFile(configPath,raw,{flag:'wx'});
 const job={schema:'lifeline-supervised-job-v1',run_root:root,cwd:repo,
  command:[process.execPath,controller,'--config',configPath,'--config-sha256',sha(raw),
   '--max-new-prepare-records','1000','--max-new-updates','6','--max-seconds','120'],
  identity_files:[...new Set([supervisor,controller,configPath,parent,python,helper,...sourcePaths,...datasetFiles])],
  max_wall_seconds:120,absolute_deadline_epoch_ms:deadline,worker_wall_seconds:120,max_restarts:3,max_no_progress_exits:3,
  poll_ms:25,stop_grace_seconds:1};
 const jobPath=resolve(root,'job.json');await writeFile(jobPath,JSON.stringify(job)+'\n',{flag:'wx'});return {root,jobPath};
}
let timeout;
try {
 const clean=await configFor('clean'), recovery=await configFor('recovery');
 timeout=setTimeout(async()=>{for(const root of roots)try{await writeFile(resolve(root,'STOP'),'deadline\n');}catch{}
  setTimeout(()=>{for(const p of children)if(p.exitCode===null)p.kill('SIGKILL');},2000).unref();},Math.max(1,deadline-Date.now()));
 const c=run(process.execPath,[supervisor,'--job',clean.jobPath]);
 const cresult=await c.done;assert.equal(cresult.code,0,`Clean supervisor failed: ${cresult.stderr}`);
 assert.ok(Date.now()<deadline,'Deadline expired before recovery');
 const locker=run(python,[helper,resolve(recovery.root,'progress.json'),String(deadline)]);
 while(!locker.stdout.includes('READY')&&Date.now()<deadline) {assert.equal(locker.p.exitCode,null,locker.stderr);await sleep(10);}
 assert.ok(locker.stdout.includes('READY'),'Lock helper not ready');
 const r=run(process.execPath,[supervisor,'--job',recovery.jobPath]);
 const [rresult,lresult]=await Promise.all([r.done,locker.done]);
 assert.equal(lresult.code,0,`Lock failed: ${lresult.stderr}`);
 assert.match(lresult.stdout,/LOCKED\r?\nUNLOCKED/);
 assert.equal(rresult.code,0,`Recovery supervisor failed: ${rresult.stderr}`);
 const firstExit=await json(resolve(recovery.root,'worker-1.exit.json'));
 const nextExit=await json(resolve(recovery.root,'worker-2.exit.json'));
 const firstOutput=(await readFile(resolve(recovery.root,'worker-1.stdout.log'),'utf8')).trim();
 const firstError=await readFile(resolve(recovery.root,'worker-1.stderr.log'),'utf8');
 assert.equal(firstExit.exit_code,77,'First controller did not classify actual IO failure as retryable');
 assert.equal(firstExit.cancelled,null);assert.equal(nextExit.exit_code,0,'Automatic resumed attempt did not complete');
 assert.deepEqual(JSON.parse(firstOutput),{status:'RETRYABLE_IO',exitCode:77},'Unexpected controller stdout or leaked Python output');
 assert.equal(firstError.trim(),'','Unexpected controller stderr');
 const cleanState=await json(resolve(clean.root,'supervisor-state.json')),
  state=await json(resolve(recovery.root,'supervisor-state.json'));
 assert.equal(state.status,'COMPLETE');assert.equal(cleanState.status,'COMPLETE');assert.equal(state.attempts,2);
 const events=(await readFile(resolve(recovery.root,'supervisor-events.jsonl'),'utf8')).trim().split(/\r?\n/).map(JSON.parse);
 assert.ok(events.some(e=>e.type==='WORKER_EXIT' && e.attempt===1 && e.code===77),'Missing retry event');
 const cleanProgress=await json(resolve(clean.root,'progress.json')),progress=await json(resolve(recovery.root,'progress.json'));
 assert.equal(progress.completed_updates,6);assert.equal(cleanProgress.completed_updates,6);
 assert.equal(progress.training_identity,cleanProgress.training_identity);
 const cleanCandidate=await readFile(resolve(clean.root,'candidate.json')),candidate=await readFile(resolve(recovery.root,'candidate.json'));
 assert.deepEqual(candidate,cleanCandidate,'Recovered candidate differs from uninterrupted fit');
 const body=JSON.parse(candidate).body;
 assert.equal(body.step,6);assert.equal(body.update_counts.policy_updates,6);assert.equal(body.update_counts.value_updates,6);
 const cleanCp=await json(resolve(clean.root,'native-pv-checkpoint.json')),cp=await json(resolve(recovery.root,'native-pv-checkpoint.json'));
 assert.equal(cp.body.step,6);assert.equal(cp.body.identity,cleanCp.body.identity);
 // Compare deserialized full state: torch serialization need not be byte-identical.
 const comparison=run(python,[helper,'--compare',resolve(clean.root,'native-pv-checkpoint.json'),resolve(recovery.root,'native-pv-checkpoint.json')]);
 const compared=await comparison.done;assert.equal(compared.code,0,`Full state mismatch: ${compared.stderr}`);
 assert.equal(compared.stdout.trim(),'FULL_STATE_EQUAL');assert.ok(Date.now()<deadline,'Deadline expired during full-state check');
 const receipt={status:'PASS_NATIVE_FIT_IO_SUPERVISOR',scope:'test-only g5 real Windows sharing violation, two bounded CPU fits; no strength or product admission',
  candidate_sha256:sha(candidate),training_identity:body.identity,checkpoint_payload_sha256:cp.body.payload_sha256,full_state_comparison:'model, Adam, CPU/sampling RNG and counters equal',
  clean_attempts:cleanState.attempts,recovery_attempts:state.attempts,first_exit:77,second_exit:0,
  updates:body.step,policy_updates:body.update_counts.policy_updates,value_updates:body.update_counts.value_updates,
  limitation:'Equality of final full-state payload and candidate supports exact recovery, not an independently replayed update trace.',work};
 await writeFile(resolve(work,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(receipt));
} finally {
 clearTimeout(timeout);
 if(children.size) {
  for(const root of roots)try{await writeFile(resolve(root,'STOP'),'cleanup\n');}catch{}
  await Promise.race([Promise.all([...children].map(p=>new Promise(r=>p.once('close',r)))),sleep(5000)]);
  for(const p of children) if(p.exitCode===null) p.kill('SIGKILL');
  await Promise.all([...children].map(p=>new Promise(r=>p.exitCode!==null?r():p.once('close',r))));
 }
}
