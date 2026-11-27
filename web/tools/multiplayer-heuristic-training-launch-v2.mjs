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

const FLAGS={teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true};
const checkFlags=value=>{for(const[k,v]of Object.entries(FLAGS))assert.equal(value[k],v,`Candidate-only flag ${k}`);};
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),at=process.argv.indexOf('--root');
assert(at>=0&&process.argv[at+1],'Expected --root');
const run=resolve(process.argv[at+1]),resume=process.argv.includes('--resume'),reader=createReader();
const transport=resolve(ROOT,'web/tools/multiplayer-heuristic-dispatch-v2.mjs');
const unlock=await lease(resolve(run,'unqualified-heuristic-training-launcher'));let supervisorPid=null,launchAttempted=false;
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
// Keep the Python entry gate authoritative for both the legacy core scope and
// the separately recovered 300/25 scope. This imports only stdlib entry code.
const proofBundleScript=`import json, sys
from pathlib import Path
sys.path.insert(0, str(Path.cwd() / "web/tools"))
from multiplayer_heuristic_entry_v2 import require_proof_bundle, SCOPE_SCHEMA
from multiplayer_heuristic_dataset_v2 import read_sealed
request = json.load(sys.stdin)
config = request["config"]
_, entry, _ = require_proof_bundle(request["core"], request["entry"], config)
schema = read_sealed(entry)["schema"]
allowance = min(300000 if schema == SCOPE_SCHEMA else 60000, config["workerWallSeconds"] * 1000)
print(json.dumps({"status": "PASS_STDLIB_ENTRY_PROOF_BUNDLE", "entryScopeSchema": schema, "startupAllowanceMs": allowance}))
`;
async function proofBundle(protocol,python){
  const result=await new Promise((done,reject)=>{
    const child=spawn(python,['-B','-c',proofBundleScript],{cwd:ROOT,windowsHide:true});let stdout='',stderr='';
    child.stdout.on('data',value=>stdout+=value);child.stderr.on('data',value=>stderr+=value);
    const timer=setTimeout(()=>child.kill(),10000);
    child.once('error',error=>{clearTimeout(timer);reject(error);});
    child.once('exit',code=>{clearTimeout(timer);done({code,stdout,stderr});});
    child.stdin.end(JSON.stringify({config:protocol.config,core:protocol.recoveryRef.path,entry:protocol.entryRef.path}));
  });
  assert.equal(result.code,0,`Authoritative entry proof bundle rejected: ${result.stderr}`);
  const receipt=JSON.parse(result.stdout.trim());assert.equal(receipt.status,'PASS_STDLIB_ENTRY_PROOF_BUNDLE');return receipt;
}
// Supervisor state is atomically replaced while polling. Verify one complete
// read; the immutable-artifact reader intentionally compares two file reads.
const maybe=async path=>{try{const{integrity,...body}=JSON.parse(await readFile(path,'utf8'));
  assert.equal(integrity,jsHash(body),'Supervisor state seal mismatch');return body;
}catch(error){if(error.code==='ENOENT')return null;throw error;}};
try{
  const protocol=await reader.readPath(resolve(run,'protocol.json')),job=JSON.parse(await readFile(resolve(run,'supervised-job.json'),'utf8'));
  assert.equal(protocol.schema,'lifeline-heuristic-distillation-unqualified-training-protocol-v2');assert.equal(protocol.runRoot,run);checkFlags(protocol);checkFlags(protocol.config);
  if(process.argv.includes('--test-drop-transport-ack'))assert.equal(protocol.fixture,true,'Lost-ack injection is fixture-only');
  assert.equal(typeof protocol.fixture,'boolean');assert.deepEqual(job.command,protocol.command);
  assert.equal(resolve(job.run_root),run);assert.equal(resolve(job.cwd),ROOT);assert.equal(job.max_wall_seconds,protocol.config.maxWallSeconds);
  assert.equal(job.worker_wall_seconds,protocol.config.workerWallSeconds);
  assert.equal(job.command[1],'-B');assert.equal(resolve(job.command[2]),resolve(ROOT,'web/tools/train-multiplayer-heuristic-v2.py'));
  const argument=name=>{const index=job.command.indexOf(name);assert(index>=0&&job.command[index+1]);return job.command[index+1];};
  assert.equal(resolve(argument('--run-root')),run);assert.deepEqual(JSON.parse(await readFile(argument('--config'),'utf8')),protocol.config);
  assert.equal(job.command.includes('--fixture'),protocol.fixture);assert.equal(protocol.config.fixture,protocol.fixture);
  if(!protocol.fixture)assert(/^REAL_DATA_CONTRACT_FINALIZED = True$/m.test(await readFile(job.command[2],'utf8')),'Real training gate remains closed');
  for(const[path,expected]of Object.entries({...protocol.files,...protocol.implementations}))assert.equal(sha(await readFile(path)),expected,`Frozen input drift: ${path}`);
  assert.deepEqual(protocol.frozen,{});
  const audit=await reader.read(protocol.assemblyAuditRef);checkFlags(audit);assert.equal(audit.datasetIdentity,protocol.datasetIdentity);
  assert.equal(audit.status,protocol.fixture?'PASS_UNQUALIFIED_HEURISTIC_ASSEMBLY_FIXTURE_V2':'PASS_UNQUALIFIED_HEURISTIC_ASSEMBLY_V2');
  const recovery=await reader.read(protocol.recoveryRef);
  assert.equal(recovery.status,`PASS_CONDITIONAL_TRAINING_V2_${protocol.config.device.toUpperCase()}_RECOVERY_FIXTURE`);
  assert.equal(recovery.device,protocol.config.device);assert.equal(recovery.sourceHashesUnchanged,true);
  for(const[path,expected]of Object.entries(recovery.sourceHashes))assert.equal(sha(await readFile(resolve(ROOT,path))),expected,'Recovery source drift');
  assert.equal(recovery.testSha256,sha(await readFile(resolve(ROOT,'web/tools/verify-multiplayer-conditional-v2.py'))));
  const entry=await reader.read(protocol.entryRef);checkFlags(entry);
  assert.equal(protocol.entryRef.sha256,protocol.config.entryVerificationSha256);
  assert.equal(protocol.recoveryRef.sha256,protocol.config.recoveryVerificationSha256);
  assert.equal(resolve(argument('--entry-verification')),resolve(protocol.entryRef.path));
  assert.equal(resolve(argument('--recovery-verification')),resolve(protocol.recoveryRef.path));
  const scope=await proofBundle(protocol,job.command[0]);assert.equal(scope.entryScopeSchema,entry.schema);
  const transportWaitLimitMs=scope.startupAllowanceMs+15000;

  const old=await maybe(resolve(run,'supervisor-state.json'));
  if(old?.status==='COMPLETE'){
    const checkpoint=await reader.readPath(resolve(run,'checkpoint.json')),identity=await reader.readPath(resolve(run,'identity.json'));
    assert.equal(checkpoint.schema,'lifeline-heuristic-distillation-unqualified-checkpoint-v2');assert.equal(checkpoint.status,'COMPLETE');checkFlags(checkpoint);checkFlags(identity);
    assert.equal(checkpoint.identity,JSON.parse(await readFile(resolve(run,'identity.json'),'utf8')).integrity);
    assert.equal(identity.datasetIdentity,protocol.datasetIdentity);assert.equal(identity.assemblyAuditSha256,protocol.assemblyAuditRef.sha256);
    for(const[path,expected]of Object.entries(identity.files))assert.equal(sha(await readFile(path)),expected);
    assert.equal(sha(await readFile(safePath(run,checkpoint.active.path))),checkpoint.active.sha256);
    const receipt=await reader.read({path:resolve(run,'training-receipt.json'),sha256:checkpoint.receiptSha256});
    checkFlags(receipt);assert.equal(receipt.identity,checkpoint.identity);assert.equal(receipt.status,protocol.fixture?'FIXTURE_ONLY_COMPLETE':'UNQUALIFIED_HEURISTIC_TRAINING_COMPLETE');
    for(const candidate of checkpoint.candidates)for(const field of['asset','manifest'])assert.equal(sha(await readFile(safePath(run,candidate[field]))),candidate[`${field}Sha256`]);
    for(const candidate of checkpoint.candidates){const manifest=await reader.read({path:safePath(run,candidate.manifest),sha256:candidate.manifestSha256});checkFlags(manifest);checkFlags(manifest.ultimate);assert.equal(manifest.schema,'lifeline-heuristic-distillation-unqualified-candidate-v2');}
    console.log(JSON.stringify({status:'ALREADY_COMPLETE_UNQUALIFIED_HEURISTIC_V2_VERIFIED',run}));
  }else{
    if(resume)assert(old&&['PAUSED','INTERRUPTED'].includes(old.status),'Only paused/interrupted runs may resume');else assert(!old,'Existing execution requires --resume');
    const canonical=(await realpath(run)).toLowerCase(),port=path=>42000+parseInt(sha(resolve(path).toLowerCase()).slice(0,8),16)%18000;
    const ports={supervisor:20000+parseInt(sha(`supervisor:${canonical}`).slice(0,8),16)%20000,
      workerHost:40000+parseInt(sha(`worker-host:${canonical}`).slice(0,8),16)%20000,
      worker:40000+parseInt(sha(`conditional-training:${run.toLowerCase()}`).slice(0,8),16)%20000,
      guard:port(resolve(run,'original-deadline-guard')),transport:port(resolve(run,'unqualified-heuristic-dispatch-v2')),
      transportRunProbe:port(run),launcher:port(resolve(run,'unqualified-heuristic-training-launcher'))};
    assert.equal(new Set(Object.values(ports)).size,Object.keys(ports).length,'Internal conditional lease collision');
    for(const[role,value]of Object.entries(ports)){
      if(role==='launcher'||resume&&role==='guard')continue;const server=createServer(socket=>socket.destroy());
      await new Promise((done,reject)=>{server.once('error',reject);server.listen({host:'127.0.0.1',port:value,exclusive:true},done);});
      await new Promise(done=>server.close(done));}
    launchAttempted=true;
    const originalBudget=await reader.readPath(resolve(run,'absolute-budget.json')).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
    const transportWaitMs=Math.min(transportWaitLimitMs,protocol.config.maxWallSeconds*1000,
      originalBudget?originalBudget.originalDeadlineEpochMs-Date.now():Infinity);
    assert(transportWaitMs>0,'Original absolute budget exhausted before transport');
    const dispatched=await new Promise((done,reject)=>{
      const child=spawn(process.execPath,[transport,'--root',run,...(resume?['--resume']:[])],{cwd:ROOT,windowsHide:true});let stdout='',stderr='';
      child.stdout.on('data',value=>stdout+=value);child.stderr.on('data',value=>stderr+=value);
      const timer=setTimeout(()=>child.kill(),transportWaitMs);
      child.once('error',error=>{clearTimeout(timer);reject(error);});child.once('exit',code=>{clearTimeout(timer);done({code,stdout,stderr});});});
    if(process.argv.includes('--test-drop-transport-ack'))throw new Error('Fixture lost conditional transport acknowledgement after dispatch');
    assert.equal(dispatched.code,0,dispatched.stderr);const dispatch=JSON.parse(dispatched.stdout.trim().split(/\r?\n/).at(-1));
    assert.equal(dispatch.status,'UNQUALIFIED_HEURISTIC_V2_SUPERVISED_WITH_ORIGINAL_ABSOLUTE_BUDGET');
    assert.equal(dispatch.workerWallSeconds,protocol.config.workerWallSeconds);
    assert.equal(dispatch.startupAllowanceMs,scope.startupAllowanceMs);assert.equal(dispatch.entryScopeSchema,scope.entryScopeSchema);
    supervisorPid=dispatch.supervisorPid;assert(Number.isInteger(supervisorPid)&&supervisorPid!==old?.supervisor_pid);
    const budget=await reader.readPath(resolve(run,'absolute-budget.json'));assert.equal(budget.protocolSha256,sha(await readFile(resolve(run,'protocol.json'))));
    assert.equal(dispatch.originalDeadlineEpochMs,budget.originalDeadlineEpochMs);
    const acknowledgementDeadline=Math.min(Date.now()+15000,budget.originalDeadlineEpochMs);
    let current;for(let index=0;index<150&&Date.now()<acknowledgementDeadline;index++){
      current=await maybe(resolve(run,'supervisor-state.json'));
      assert(!current||!['FATAL','RETRY_EXHAUSTED','STOPPED','BUDGET_EXHAUSTED'].includes(current.status),`Conditional supervisor ${current?.status}`);
      if(current?.supervisor_pid===supervisorPid&&current.worker_identity&&(current.worker_pid||current.status==='COMPLETE'))break;
      await sleep(100);}
    assert.equal(current?.supervisor_pid,supervisorPid);assert(current.worker_identity&&(current.worker_pid||current.status==='COMPLETE'),'New conditional worker did not acknowledge readiness');
    assert(Date.now()<budget.originalDeadlineEpochMs,'Original absolute budget exhausted before acknowledgement');
    console.log(JSON.stringify({status:'UNQUALIFIED_HEURISTIC_V2_SUPERVISED_WITH_ACTUAL_PROCESS_ACKNOWLEDGEMENT',run,supervisorPid,workerPid:current.worker_pid,
      guardPid:dispatch.guardPid,startupAllowanceMs:dispatch.startupAllowanceMs,workerWallSeconds:dispatch.workerWallSeconds,
      entryScopeSchema:scope.entryScopeSchema,transportWaitLimitMs,transportWaitMs,
      startupDeadlineEpochMs:dispatch.startupDeadlineEpochMs,
      protocolIdentity:jsHash(protocol),originalDeadlineEpochMs:budget.originalDeadlineEpochMs,ports,
      pause:resolve(run,'PAUSE'),stop:resolve(run,'STOP'),resume:'Use --resume within the unchanged original deadline.'}));
  }
}catch(error){
  if(supervisorPid||launchAttempted)await writeFile(resolve(run,'STOP'),`Conditional-v2 launch acknowledgement failed: ${error.message}\n`,{flag:'a'}).catch(()=>{});
  console.error(error.stack);process.exitCode=78;
}finally{await unlock();}
