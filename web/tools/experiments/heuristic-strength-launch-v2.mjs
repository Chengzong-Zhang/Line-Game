// Same detached supervisor/original-budget acknowledgement as hard-strength-v2.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { readFile, writeFile, realpath } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, unseal, sha, lease } from '../multiplayer-data-lib.mjs';
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'../../..'),at=process.argv.indexOf('--root');assert(at>=0&&process.argv[at+1]);
const run=resolve(process.argv[at+1]),resume=process.argv.includes('--resume'),launch=resolve(ROOT,'web/tools/multiplayer-fixed-teacher-launch-v1.mjs');
const release=await lease(resolve(run,'heuristic-strength-launcher')),sleep=ms=>new Promise(done=>setTimeout(done,ms));
let launchAttempted=false,dispatchedPid=null;
try{
  const protocol=unseal(await json(resolve(run,'protocol.json')));assert.equal(protocol.schema,'lifeline-heuristic-strength-protocol-v2');
  if(process.argv.includes('--test-drop-transport-ack'))assert.equal(protocol.config.recoveryFixture,true);
  const job=await json(resolve(run,'supervised-job.json'));assert.equal(resolve(job.run_root),run);assert.equal(resolve(job.command[1]),resolve(ROOT,'web/tools/experiments/heuristic-strength-v2.mjs'));
  assert.equal(job.command[2],'run');assert.equal(job.max_wall_seconds,protocol.config.maxWallSeconds);
  for(const[path,expected]of Object.entries({...protocol.files,...protocol.implementations,...protocol.runtimeSourceHashes}))assert.equal(sha(await readFile(path)),expected,'Heuristic arena source/input drift');
  for(const[name,expected]of Object.entries(protocol.frozen))assert.equal(sha(await readFile(resolve(run,'frozen',name))),expected,'Heuristic arena frozen drift');
  const previousRaw=await json(resolve(run,'supervisor-state.json'),true),previous=previousRaw?unseal(previousRaw):null;
  if(previous?.status==='COMPLETE'){
    const proof=unseal(await json(resolve(run,'manifest.json')));assert.equal(proof.schema,'lifeline-heuristic-strength-manifest-v2');assert.equal(proof.identity,sha(JSON.stringify(protocol)));
    assert.equal(proof.status,protocol.config.recoveryFixture?'COMPLETE_HEURISTIC_STRENGTH_RECOVERY_FIXTURE':'COMPLETE_ISOLATED_HEURISTIC_STRENGTH_GAMES_V2');
    assert.equal(proof.completed,protocol.tasks.length);assert.deepEqual(proof.gameRefs.map(row=>row.id),protocol.tasks.map(row=>row.id));assert.deepEqual(proof.candidateIdentity,protocol.candidateIdentity);
    assert.equal(proof.protocolSha256,sha(await readFile(resolve(run,'protocol.json'))));
    for(const ref of proof.gameRefs){assert.equal(ref.path,`games/${ref.id}/result.json`);const path=resolve(run,ref.path);assert.equal(sha(await readFile(path)),ref.sha256);const game=unseal(await json(path));
      assert.equal(game.identity,proof.identity);assert.equal(game.task.id,ref.id);for(const[ordinal,step]of game.stepRefs.entries()){assert.equal(step.path,`steps/${String(ordinal).padStart(5,'0')}.json`);assert.equal(sha(await readFile(resolve(dirname(path),step.path))),step.sha256);}}
    console.log(JSON.stringify({status:'ALREADY_COMPLETE_VERIFIED_ARTIFACTS',run,boundary:'Independent native replay and the 32-game gate remain separate.'}));
  }else{
    if(resume)assert(previous&&['PAUSED','INTERRUPTED'].includes(previous.status),'Only paused/interrupted Heuristic runs may resume');else assert(!previous,'Existing run requires explicit resume');
    const canonical=(await realpath(run)).toLowerCase(),dataPort=path=>42000+parseInt(sha(resolve(path).toLowerCase()).slice(0,8),16)%18000;
    const ports={supervisor:20000+parseInt(sha(`supervisor:${canonical}`).slice(0,8),16)%20000,
      workerHost:40000+parseInt(sha(`worker-host:${canonical}`).slice(0,8),16)%20000,worker:dataPort(run),guard:dataPort(resolve(run,'original-deadline-guard')),
      teacherLauncher:dataPort(resolve(run,'teacher-launcher')),heuristicLauncher:dataPort(resolve(run,'heuristic-strength-launcher'))};
    assert.equal(new Set(Object.values(ports)).size,Object.keys(ports).length,'Internal Heuristic arena lease collision');
    for(const[role,port]of Object.entries(ports)){if(role==='heuristicLauncher'||resume&&role==='guard')continue;const server=createServer(socket=>socket.destroy());
      try{await new Promise((done,reject)=>{server.once('error',reject);server.listen({host:'127.0.0.1',port,exclusive:true},done);});}catch(error){throw new Error(`Preflight ${role} lease port ${port}: ${error.message}`);}await new Promise(done=>server.close(done));}
    launchAttempted=true;
    const result=await new Promise((done,reject)=>{const child=spawn(process.execPath,[launch,'--root',run,...(resume?['--resume']:[])],{cwd:ROOT,windowsHide:true});let stdout='',stderr='';
      child.stdout.on('data',data=>stdout+=data);child.stderr.on('data',data=>stderr+=data);const timer=setTimeout(()=>child.kill(),25000);
      child.once('error',error=>{clearTimeout(timer);reject(error);});child.once('exit',code=>{clearTimeout(timer);done({code,stdout,stderr});});});
    if(process.argv.includes('--test-drop-transport-ack'))throw new Error('Fixture lost transport acknowledgement after dispatch');
    assert.equal(result.code,0,result.stderr);const dispatch=JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1));dispatchedPid=dispatch.supervisorPid;
    assert(Number.isInteger(dispatchedPid)&&dispatchedPid!==previous?.supervisor_pid,'New actual supervisor PID is required');let current;
    for(let index=0;index<150;index++){const raw=await json(resolve(run,'supervisor-state.json'),true);current=raw?unseal(raw):null;
      if(current?.supervisor_pid===dispatchedPid&&current.worker_identity&&(current.worker_pid||current.status==='COMPLETE'))break;
      assert(!current||!['FATAL','RETRY_EXHAUSTED','STOPPED','BUDGET_EXHAUSTED'].includes(current.status),`Heuristic arena supervisor ${current?.status}`);await sleep(100);}
    assert.equal(current?.supervisor_pid,dispatchedPid);assert(current.worker_identity&&(current.worker_pid||current.status==='COMPLETE'));const budget=unseal(await json(resolve(run,'absolute-budget.json')));
    console.log(JSON.stringify({status:'HEURISTIC_STRENGTH_SUPERVISED_WITH_ACTUAL_PROCESS_ACKNOWLEDGEMENT',run,supervisorPid:dispatchedPid,workerPid:current.worker_pid,guardPid:dispatch.guardPid,
      originalDeadlineEpochMs:budget.originalDeadlineEpochMs,absoluteBudgetSha256:sha(await readFile(resolve(run,'absolute-budget.json'))),ports,pause:resolve(run,'PAUSE'),stop:resolve(run,'STOP'),
      resume:'This launcher --resume preserves the original absolute budget.'}));
  }
}catch(error){if(launchAttempted||dispatchedPid)await writeFile(resolve(run,'STOP'),`Heuristic arena launch failed closed: ${error.message}\n`,{flag:'a'}).catch(()=>{});console.error(error.stack);process.exitCode=1;}
finally{await release();}
