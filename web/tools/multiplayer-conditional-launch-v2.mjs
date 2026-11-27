// Typed preflight around the existing detached supervisor/deadline transport.
// Preparation and launch are distinct. Neither path opens the real-data gate.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { readFile, writeFile, realpath } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReader, jsHash, sha, safePath } from './multiplayer-conditional-io-v2.mjs';
import { lease } from './multiplayer-data-lib.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),at=process.argv.indexOf('--root');
assert(at>=0&&process.argv[at+1],'Expected --root');
const run=resolve(process.argv[at+1]),resume=process.argv.includes('--resume'),reader=createReader();
const transport=resolve(ROOT,'web/tools/multiplayer-conditional-dispatch-v2.mjs');
const unlock=await lease(resolve(run,'conditional-v2-launcher'));let supervisorPid=null,launchAttempted=false;
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
// Supervisor state is atomically replaced while polling. Verify one complete
// read; the immutable-artifact reader intentionally compares two file reads.
const maybe=async path=>{try{const{integrity,...body}=JSON.parse(await readFile(path,'utf8'));
  assert.equal(integrity,jsHash(body),'Supervisor state seal mismatch');return body;
}catch(error){if(error.code==='ENOENT')return null;throw error;}};
try{
  const protocol=await reader.readPath(resolve(run,'protocol.json')),job=JSON.parse(await readFile(resolve(run,'supervised-job.json'),'utf8'));
  assert.equal(protocol.schema,'lifeline-conditional-training-protocol-v2');assert.equal(protocol.runRoot,run);
  if(process.argv.includes('--test-drop-transport-ack'))assert.equal(protocol.fixture,true,'Lost-ack injection is fixture-only');
  assert.equal(typeof protocol.fixture,'boolean');assert.deepEqual(job.command,protocol.command);
  assert.equal(resolve(job.run_root),run);assert.equal(resolve(job.cwd),ROOT);assert.equal(job.max_wall_seconds,protocol.config.maxWallSeconds);
  assert.equal(job.command[1],'-B');assert.equal(resolve(job.command[2]),resolve(ROOT,'web/tools/train-multiplayer-conditional-v2.py'));
  const argument=name=>{const index=job.command.indexOf(name);assert(index>=0&&job.command[index+1]);return job.command[index+1];};
  assert.equal(resolve(argument('--run-root')),run);assert.deepEqual(JSON.parse(await readFile(argument('--config'),'utf8')),protocol.config);
  assert.equal(job.command.includes('--fixture'),protocol.fixture);assert.equal(protocol.config.fixture,protocol.fixture);
  if(!protocol.fixture)assert(/^REAL_DATA_CONTRACT_FINALIZED = True$/m.test(await readFile(job.command[2],'utf8')),'Real training gate remains closed');
  for(const[path,expected]of Object.entries({...protocol.files,...protocol.implementations}))assert.equal(sha(await readFile(path)),expected,`Frozen input drift: ${path}`);
  assert.deepEqual(protocol.frozen,{});
  const audit=await reader.read(protocol.assemblyAuditRef);assert.equal(audit.datasetIdentity,protocol.datasetIdentity);
  assert.equal(audit.status,protocol.fixture?'PASS_CONDITIONAL_ASSEMBLY_FIXTURE_V2':'PASS_EXACT_CANONICAL_TEACHER_QUALIFIED_CONDITIONAL_ASSEMBLY_V2');
  const recovery=await reader.read(protocol.recoveryRef);
  assert.equal(recovery.status,`PASS_CONDITIONAL_TRAINING_V2_${protocol.config.device.toUpperCase()}_RECOVERY_FIXTURE`);
  assert.equal(recovery.device,protocol.config.device);assert.equal(recovery.sourceHashesUnchanged,true);
  for(const[path,expected]of Object.entries(recovery.sourceHashes))assert.equal(sha(await readFile(resolve(ROOT,path))),expected,'Recovery source drift');
  assert.equal(recovery.testSha256,sha(await readFile(resolve(ROOT,'web/tools/verify-multiplayer-conditional-v2.py'))));
  const old=await maybe(resolve(run,'supervisor-state.json'));
  if(old?.status==='COMPLETE'){
    const checkpoint=await reader.readPath(resolve(run,'checkpoint.json')),identity=await reader.readPath(resolve(run,'identity.json'));
    assert.equal(checkpoint.schema,'lifeline-conditional-checkpoint-v2');assert.equal(checkpoint.status,'COMPLETE');
    assert.equal(checkpoint.identity,JSON.parse(await readFile(resolve(run,'identity.json'),'utf8')).integrity);
    assert.equal(identity.datasetIdentity,protocol.datasetIdentity);assert.equal(identity.assemblyAuditSha256,protocol.assemblyAuditRef.sha256);
    for(const[path,expected]of Object.entries(identity.files))assert.equal(sha(await readFile(path)),expected);
    assert.equal(sha(await readFile(safePath(run,checkpoint.active.path))),checkpoint.active.sha256);
    const receipt=await reader.read({path:resolve(run,'training-receipt.json'),sha256:checkpoint.receiptSha256});
    assert.equal(receipt.identity,checkpoint.identity);assert.equal(receipt.status,protocol.fixture?'FIXTURE_ONLY_COMPLETE':'TRAINING_COMPLETE_NOT_STRENGTH_VERIFIED');
    for(const candidate of checkpoint.candidates)for(const field of['asset','manifest'])assert.equal(sha(await readFile(safePath(run,candidate[field]))),candidate[`${field}Sha256`]);
    console.log(JSON.stringify({status:'ALREADY_COMPLETE_CONDITIONAL_V2_VERIFIED',run}));
  }else{
    if(resume)assert(old&&['PAUSED','INTERRUPTED'].includes(old.status),'Only paused/interrupted runs may resume');else assert(!old,'Existing execution requires --resume');
    const canonical=(await realpath(run)).toLowerCase(),port=path=>42000+parseInt(sha(resolve(path).toLowerCase()).slice(0,8),16)%18000;
    const ports={supervisor:20000+parseInt(sha(`supervisor:${canonical}`).slice(0,8),16)%20000,
      workerHost:40000+parseInt(sha(`worker-host:${canonical}`).slice(0,8),16)%20000,
      worker:40000+parseInt(sha(`conditional-training:${run.toLowerCase()}`).slice(0,8),16)%20000,
      guard:port(resolve(run,'original-deadline-guard')),transport:port(resolve(run,'conditional-v2-dispatch')),
      transportRunProbe:port(run),launcher:port(resolve(run,'conditional-v2-launcher'))};
    assert.equal(new Set(Object.values(ports)).size,Object.keys(ports).length,'Internal conditional lease collision');
    for(const[role,value]of Object.entries(ports)){
      if(role==='launcher'||resume&&role==='guard')continue;const server=createServer(socket=>socket.destroy());
      await new Promise((done,reject)=>{server.once('error',reject);server.listen({host:'127.0.0.1',port:value,exclusive:true},done);});
      await new Promise(done=>server.close(done));}
    launchAttempted=true;
    const dispatched=await new Promise((done,reject)=>{
      const child=spawn(process.execPath,[transport,'--root',run,...(resume?['--resume']:[])],{cwd:ROOT,windowsHide:true});let stdout='',stderr='';
      child.stdout.on('data',value=>stdout+=value);child.stderr.on('data',value=>stderr+=value);const timer=setTimeout(()=>child.kill(),45000);
      child.once('error',error=>{clearTimeout(timer);reject(error);});child.once('exit',code=>{clearTimeout(timer);done({code,stdout,stderr});});});
    if(process.argv.includes('--test-drop-transport-ack'))throw new Error('Fixture lost conditional transport acknowledgement after dispatch');
    assert.equal(dispatched.code,0,dispatched.stderr);const dispatch=JSON.parse(dispatched.stdout.trim().split(/\r?\n/).at(-1));
    supervisorPid=dispatch.supervisorPid;assert(Number.isInteger(supervisorPid)&&supervisorPid!==old?.supervisor_pid);
    let current;for(let index=0;index<150;index++){
      current=await maybe(resolve(run,'supervisor-state.json'));
      if(current?.supervisor_pid===supervisorPid&&current.worker_identity&&(current.worker_pid||current.status==='COMPLETE'))break;
      assert(!current||!['FATAL','RETRY_EXHAUSTED','STOPPED','BUDGET_EXHAUSTED'].includes(current.status),`Conditional supervisor ${current?.status}`);await sleep(100);}
    assert.equal(current?.supervisor_pid,supervisorPid);assert(current.worker_identity&&(current.worker_pid||current.status==='COMPLETE'),'New conditional worker did not acknowledge readiness');
    const budget=await reader.readPath(resolve(run,'absolute-budget.json'));assert.equal(budget.protocolSha256,sha(await readFile(resolve(run,'protocol.json'))));
    console.log(JSON.stringify({status:'CONDITIONAL_V2_SUPERVISED_WITH_ACTUAL_PROCESS_ACKNOWLEDGEMENT',run,supervisorPid,workerPid:current.worker_pid,
      guardPid:dispatch.guardPid,protocolIdentity:jsHash(protocol),originalDeadlineEpochMs:budget.originalDeadlineEpochMs,ports,
      pause:resolve(run,'PAUSE'),stop:resolve(run,'STOP'),resume:'Use --resume within the unchanged original deadline.'}));
  }
}catch(error){
  if(supervisorPid||launchAttempted)await writeFile(resolve(run,'STOP'),`Conditional-v2 launch acknowledgement failed: ${error.message}\n`,{flag:'a'}).catch(()=>{});
  console.error(error.stack);process.exitCode=78;
}finally{await unlock();}
