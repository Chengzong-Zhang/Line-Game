// New experiment-only host. Preparation requires the unchanged 32-game screen.
// Launch and guard retain one absolute budget; no restart extends an attempt.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { openSync, closeSync } from 'node:fs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname, relative, isAbsolute, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReader, writeNew, sha } from '../multiplayer-conditional-io-v2.mjs';
import { loadCandidatePackage, EXPERIMENT_ID, ALGORITHM, FLAGS } from './heuristic-strength-v3.mjs';

const SELF=fileURLToPath(import.meta.url),REPO=resolve(dirname(SELF),'../../..'),MODE=process.argv[2];
const option=(name,fallback)=>process.argv.includes(name)?process.argv[process.argv.indexOf(name)+1]:fallback;
const root=resolve(option('--root',''));assert(option('--root'),'Explicit run root required');
const digest=value=>sha(JSON.stringify(value)),hash=async path=>sha(await readFile(path));
const plain=async path=>JSON.parse(await readFile(path,'utf8'));
const readSealed=path=>createReader().readPath(path);
const inside=(base,name)=>{const path=resolve(base,name),child=relative(base,path);assert(child&&!child.startsWith('..')&&!isAbsolute(child),'Unsafe local artifact path');return path;};
const alive=pid=>{try{process.kill(pid,0);return true;}catch(error){if(error.code==='ESRCH')return false;throw error;}};
const pause=ms=>new Promise(done=>setTimeout(done,ms));
const required=name=>{assert(option(name),`Missing ${name}`);return resolve(option(name));};
const reference=async path=>({path,sha256:await hash(path)});
const FLAGS_CHECK=value=>{for(const[name,expected]of Object.entries(FLAGS))assert.equal(value[name],expected);};
const SCHEDULE=[{batchId:'resident-0',mode:'resident',batchIndex:0,count:24},{batchId:'resident-1',mode:'resident',batchIndex:1,count:4},
  {batchId:'cold-0',mode:'cold',batchIndex:0,count:12}];

async function prepare(){
  const arena=required('--arena'),auditPath=required('--audit'),candidateDirectory=required('--candidate-output'),runtimeProofPath=required('--runtime-verification');
  const protocolPath=resolve(arena,'protocol.json'),protocol=await readSealed(protocolPath),audit=await readSealed(auditPath),runtimeProof=await readSealed(runtimeProofPath);
  const candidate=await loadCandidatePackage(candidateDirectory),identity=digest(protocol);
  assert.equal(protocol.schema,'lifeline-heuristic-strength-protocol-v3');assert.equal(protocol.config.recoveryFixture,false);FLAGS_CHECK(protocol);
  assert.equal(protocol.algorithmVersion,ALGORITHM);assert.deepEqual(protocol.candidateIdentity,candidate.candidateIdentity);
  assert.equal(audit.schema,'lifeline-heuristic-strength-native-audit-v3');assert.equal(audit.status,'PASS_ISOLATED_HEURISTIC_STRENGTH_NATIVE_REPLAY_V3');
  assert.equal(audit.fixture,false);assert.equal(audit.identity,identity);assert.equal(audit.protocolSha256,await hash(protocolPath));FLAGS_CHECK(audit);
  assert.equal(audit.developmentGate.id,'four-tier-development-screen-v2');assert.equal(audit.developmentGate.status,'PASS-DEVELOPMENT-SCREEN');
  assert(Object.values(audit.developmentGate.checks).every(value=>value===true));assert.equal(audit.games,32);assert.equal(audit.terminal,32);assert.equal(audit.truncated,0);
  assert.deepEqual(audit.candidateIdentity,candidate.candidateIdentity);assert.equal(audit.algorithmVersion,ALGORITHM);
  assert.equal(runtimeProof.status,'PASS_HARD_ANCHOR_GNN_ORDER_RUNTIME_V1');assert.equal(runtimeProof.fixture,false);FLAGS_CHECK(runtimeProof);
  assert.equal(runtimeProof.algorithmVersion,ALGORITHM);assert.equal(runtimeProof.checks,127);
  assert.equal(runtimeProof.sourceHashesUnchanged,true);assert.equal(runtimeProof.inputHashesUnchanged,true);
  assert.deepEqual(runtimeProof.candidateIdentity,candidate.candidateIdentity);assert.deepEqual(runtimeProof.runtimeSourceHashes,protocol.runtimeSourceHashes);
  assert.equal(protocol.files[runtimeProofPath],await hash(runtimeProofPath),'Arena did not bind this runtime verification');
  for(const[path,expected]of Object.entries({...protocol.files,...protocol.implementations,...protocol.runtimeSourceHashes}))
    assert.equal(await hash(path),expected,'Arena source or input drift');
  assert.equal(await hash(resolve(arena,'manifest.json')),audit.manifestSha256);
  const fixturesPath=resolve(option('--fixtures','local_artifacts/multiplayer-20261022/latency/fixtures.json'));
  const fixtureBytes=await readFile(fixturesPath),fixtures=JSON.parse(fixtureBytes);assert.equal(fixtures.length,12);
  assert.equal(sha(fixtureBytes),'9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e','Original fixed large-board fixture bytes changed');
  for(const players of[3,4,5,6])assert.deepEqual(fixtures.filter(row=>row.state.playerCount===players).map(row=>row.state.turnCount).sort((a,b)=>a-b),[32,96,128]);
  for(const row of fixtures)assert.equal(row.state.gridSize,15);
  await mkdir(root,{recursive:false});const sources=[];
  const freeze=async(name,url,bytes,originalPath=null)=>{const path=inside(root,`served/${url.slice(1)}`);await mkdir(dirname(path),{recursive:true});
    await writeFile(path,bytes,{flag:'wx'});sources.push({name,url,path,sha256:sha(bytes),originalPath});};
  for(const[name,expected]of Object.entries(protocol.frozen)){
    const path=inside(resolve(arena,'frozen'),name),bytes=await readFile(path);assert.equal(sha(bytes),expected,'Arena frozen source drift');
    const normalized=name.replaceAll('\\','/');
    if(normalized.startsWith('web/'))await freeze(`frozen/${normalized}`,'/isolated/'+(normalized==='web/web前端/MultiplayerRuntime.js'?'web/web前端/MultiplayerRuntime.oracle.js':normalized),bytes,path);
    else if(normalized.startsWith('candidate/'))await freeze(normalized,'/'+normalized,bytes,path);
  }
  const originalWorker=resolve(REPO,'web/web前端/AIWorker.js');
  await freeze('worker-original-bytes','/isolated/web/web前端/AIWorker.js',await readFile(originalWorker),originalWorker);
  for(const[name,url,file]of[
    ['runtime-shim','/isolated/web/web前端/MultiplayerRuntime.js','HardAnchorGnnOrderBrowserRuntimeV1.mjs'],
    ['browser-harness','/hard-anchor-gnn-order-browser-v1.mjs','hard-anchor-gnn-order-browser-v1.mjs'],
    ['browser-page','/','hard-anchor-gnn-order-browser-v1.html'],
    ['host-source','/__candidate/host-source','hard-anchor-gnn-order-browser-host-v1.mjs']]){
    const path=resolve(dirname(SELF),file);await freeze(name,url==='/'?'/index.html':url,await readFile(path),path);}
  await freeze('fixtures','/__candidate/fixtures',fixtureBytes,fixturesPath);
  const context={schema:'lifeline-hard-anchor-gnn-order-browser-context-v1',modelId:EXPERIMENT_ID,algorithmVersion:ALGORITHM,
    experimentIdentity:identity,candidateIdentity:candidate.candidateIdentity,...FLAGS};
  await freeze('candidate-context','/__candidate/context',Buffer.from(JSON.stringify(context)+'\n'));
  assert.equal(new Set(sources.map(row=>row.url)).size,sources.length);
  const frozenNames=new Set(sources.map(row=>row.name));
  for(const name of['candidate/manifest.json','candidate/numerical-verification.json','frozen/web/tools/experiments/MultiplayerHardAnchorGnnOrderRuntimeV1.mjs'])assert(frozenNames.has(name));
  // Make the exact frozen browser engine importable by the independent auditor.
  await writeFile(resolve(root,'served/package.json'),'{"type":"module"}\n',{flag:'wx'});
  const preparation={...context,schema:'lifeline-hard-anchor-gnn-order-browser-preparation-v1',status:'PREPARED_NOT_BROWSER_VERIFIED',
    sources,schedule:SCHEDULE,contract:{topN:5,resident:28,cold:12,requestTimeoutMs:3000,batchTimeoutMs:45000,
      algorithmTimeMs:650,rolloutPlies:[12,24],latencyLimitMs:1000,maximumWallSeconds:300,firstAttemptOnly:true,
      unchangedAIWorkerBytes:true,productionSourceChanged:false,timingStart:'before-worker-construction-or-compute',
      timingEnd:'complete-result-received-and-caller-identity-validated',requestVisibilityMustRemainVisible:true},originalWorkerRef:await reference(originalWorker),
    arenaProtocolRef:await reference(protocolPath),nativeAuditRef:await reference(auditPath),runtimeProofRef:await reference(runtimeProofPath),
    originalFixturesRef:await reference(fixturesPath),candidateFiles:candidate.files,
    nativeReplayPackageRef:await reference(resolve(root,'served/package.json')),
    tooling:await reference(SELF),readerTool:await reference(resolve(dirname(SELF),'../multiplayer-conditional-io-v2.mjs')),
    candidateReaderTool:await reference(resolve(dirname(SELF),'heuristic-strength-v3.mjs')),
    auditorTool:await reference(resolve(dirname(SELF),'audit-hard-anchor-gnn-order-browser-v1.mjs'))};
  for(const row of sources)assert.equal(await hash(row.path),row.sha256);
  await writeNew(resolve(root,'preparation.json'),preparation);
  console.log(JSON.stringify({status:preparation.status,root,identity:digest(preparation),sources:sources.length}));
}
async function verifyPreparation(){
  const prep=await readSealed(resolve(root,'preparation.json'));
  assert.equal(prep.schema,'lifeline-hard-anchor-gnn-order-browser-preparation-v1');assert.equal(prep.modelId,EXPERIMENT_ID);FLAGS_CHECK(prep);
  assert.equal(prep.tooling.sha256,await hash(SELF));
  for(const row of[...prep.sources,prep.readerTool,prep.candidateReaderTool,prep.auditorTool,prep.nativeReplayPackageRef])assert.equal(await hash(row.path),row.sha256,'Browser preparation source drift');
  return prep;
}
async function launch(){
  const prep=await verifyPreparation(),seconds=Number(option('--seconds','300')),port=Number(option('--port','8786'));
  assert(Number.isInteger(seconds)&&seconds>=60&&seconds<=300);assert(Number.isInteger(port)&&port>=1024&&port<=65535);
  const startedEpochMs=Date.now(),budget={schema:'lifeline-hard-anchor-gnn-order-browser-budget-v1',preparationIdentity:digest(prep),
    startedEpochMs,originalDeadlineEpochMs:startedEpochMs+seconds*1000,noResumeBudgetExtension:true,port};
  await writeNew(resolve(root,'absolute-budget.json'),budget); // A duplicate launch cannot replace or extend it.
  const log=openSync(resolve(root,'host.log'),'ax'),child=spawn(process.execPath,[SELF,'serve','--root',root],{
    cwd:REPO,detached:true,windowsHide:true,stdio:['ignore',log,log]});closeSync(log);child.unref();
  await writeNew(resolve(root,'launch.json'),{schema:'lifeline-hard-anchor-gnn-order-browser-launch-v1',pid:child.pid,
    startedEpochMs,originalDeadlineEpochMs:budget.originalDeadlineEpochMs,preparationIdentity:budget.preparationIdentity});
  const ackDeadline=Math.min(startedEpochMs+10000,budget.originalDeadlineEpochMs-10000);
  while(Date.now()<ackDeadline){
    try{const ready=await readSealed(resolve(root,'ready.json'));assert.equal(ready.pid,child.pid);assert.equal(ready.preparationIdentity,budget.preparationIdentity);
      console.log(JSON.stringify(ready));return;}catch(error){if(error.code!=='ENOENT')throw error;}
    if(!alive(child.pid))throw new Error('Browser host exited before READY');await pause(100);
  }
  await writeFile(resolve(root,'STOP'),'Launch acknowledgment missing.\n',{flag:'a'});
  throw new Error('Browser host READY acknowledgment exceeded original startup allowance');
}
async function guard(){
  const pid=Number(option('--host-pid')),budget=await readSealed(resolve(root,'absolute-budget.json'));
  assert(Number.isInteger(pid)&&pid>0);const startedEpochMs=Date.now();let sent=false;
  while(alive(pid)){
    if(Date.now()>=budget.originalDeadlineEpochMs-2000&&!sent){await writeFile(resolve(root,'STOP'),'Original browser deadline reached.\n',{flag:'a'});sent=true;}
    if(Date.now()>=budget.originalDeadlineEpochMs){try{process.kill(pid);}catch(error){if(error.code!=='ESRCH')throw error;}break;}
    await pause(100);
  }
  await writeNew(resolve(root,'guard-exit.json'),{schema:'lifeline-hard-anchor-gnn-order-browser-guard-exit-v1',pid:process.pid,hostPid:pid,
    startedEpochMs,finishedEpochMs:Date.now(),originalDeadlineEpochMs:budget.originalDeadlineEpochMs,stopSent:sent,hostStillAlive:alive(pid)});
}
async function serve(){
  const prep=await verifyPreparation(),identity=digest(prep),budget=await readSealed(resolve(root,'absolute-budget.json'));
  assert.equal(budget.preparationIdentity,identity);assert(Date.now()<budget.originalDeadlineEpochMs-15000,'Original browser budget exhausted');
  const port=budget.port,entries=new Map(prep.sources.map(row=>[row.url,row])),batches=new Map();
  // No replay or best-attempt selection: an existing begin record makes the
  // original measurement explicitly non-restartable and retains its evidence.
  const sourceHashes=Object.fromEntries(prep.sources.map(row=>[row.name,row.sha256]));
  let closing=false,mutation=Promise.resolve(),guardPid=null;
  const stop=async(reason,exitCode=0)=>{
    if(closing)return;closing=true;clearInterval(marker);clearTimeout(expiry);
    await mutation.catch(()=>{});
    await writeNew(resolve(root,'host-exit.json'),{schema:'lifeline-hard-anchor-gnn-order-browser-host-exit-v1',pid:process.pid,guardPid,
      preparationIdentity:identity,reason,exitCode,finishedEpochMs:Date.now(),originalDeadlineEpochMs:budget.originalDeadlineEpochMs}).catch(()=>{});
    server.closeAllConnections();server.close(()=>process.exit(exitCode));setTimeout(()=>process.exit(exitCode),500).unref();
  };
  const respond=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
  const mutate=async(path,body)=>{
    assert(Date.now()<budget.originalDeadlineEpochMs,'Original browser deadline passed');assert.equal(body.preparationIdentity,identity);
    if(path==='/__candidate/begin'){
      const expected=SCHEDULE.find(row=>row.batchId===body.batchId);assert(expected);assert.equal(body.mode,expected.mode);assert.equal(body.batchIndex,expected.batchIndex);
      assert.equal(body.plannedCases.length,expected.count);assert.equal(new Set(body.plannedCases).size,expected.count);assert.deepEqual(body.sourceHashes,sourceHashes);
      assert(!batches.has(body.batchId),'Duplicate first attempt');
      const ref=await writeNew(resolve(root,'reports',body.batchId,'begin.json'),body);batches.set(body.batchId,{body,ref,rows:[],finished:false});return{saved:true};
    }
    if(path==='/__candidate/step'){
      const batch=batches.get(body.batchId);assert(batch&&!batch.finished);assert.equal(body.index,batch.rows.length);assert(body.index<batch.body.plannedCases.length);
      assert.equal(body.row.case,batch.body.plannedCases[body.index]);
      const ref=await writeNew(resolve(root,'reports',body.batchId,`step-${String(body.index).padStart(2,'0')}.json`),body);batch.rows.push(ref);return{saved:true};
    }
    if(path==='/__candidate/batch'){
      const batch=batches.get(body.batchId);assert(batch&&!batch.finished);assert.equal(body.receipt.rows,batch.rows.length);
      assert.equal(body.receipt.preparationIdentity,identity);assert.equal(body.receipt.allWorkersTerminated,true);
      const ref=await writeNew(resolve(root,'reports',body.batchId,'batch.json'),{...body.receipt,beginRef:batch.ref,stepRefs:batch.rows});batch.finished=true;batch.finalRef=ref;
      return{saved:true};
    }
    if(path==='/__candidate/finish'){
      assert.equal(body.allWorkersTerminated,true);
      if(body.complete){assert.equal(batches.size,3);for(const expected of SCHEDULE){const b=batches.get(expected.batchId);assert(b?.finished&&b.rows.length===expected.count);}}
      const result={schema:'lifeline-hard-anchor-gnn-order-browser-run-v1',...body,serverFinishedEpochMs:Date.now(),modelId:EXPERIMENT_ID,
        candidateIdentity:prep.candidateIdentity,...FLAGS,absoluteBudgetRef:await reference(resolve(root,'absolute-budget.json')),
        batches:[...batches.values()].map(b=>({batchId:b.body.batchId,beginRef:b.ref,stepRefs:b.rows,finalRef:b.finalRef??null}))};
      await writeNew(resolve(root,'browser-run.json'),result);setTimeout(()=>stop(body.complete?'FIXED_POOL_FINISHED':'FIRST_ATTEMPT_FAILED'),1000);return{saved:true};
    }
    throw new Error('Unknown evidence endpoint');
  };
  const server=createServer(async(req,res)=>{try{
    assert.equal(req.headers.host,`127.0.0.1:${port}`);if(req.headers.origin)assert.equal(req.headers.origin,`http://127.0.0.1:${port}`);
    assert(Date.now()<budget.originalDeadlineEpochMs,'Original browser deadline passed');
    const path=decodeURIComponent(new URL(req.url,`http://127.0.0.1:${port}`).pathname);
    if(req.method==='POST'){
      let bytes='';for await(const chunk of req){bytes+=chunk;assert(bytes.length<=20e6);}
      const body=JSON.parse(bytes),result=mutation.then(()=>mutate(path,body));mutation=result.catch(()=>{});respond(res,200,await result);return;
    }
    assert.equal(req.method,'GET');
    if(path==='/__candidate/budget'){respond(res,200,budget);return;}
    if(path==='/__candidate/sources'){respond(res,200,{schema:'lifeline-hard-anchor-gnn-order-browser-catalogue-v1',identity,modelId:EXPERIMENT_ID,
      candidateIdentity:prep.candidateIdentity,experimentIdentity:prep.experimentIdentity,sources:prep.sources.map(({name,url,sha256})=>({name,url,sha256}))});return;}
    const row=entries.get(path==='/'?'/index.html':path);if(!row){respond(res,404,{error:'Outside frozen experiment'});return;}
    const bytes=await readFile(row.path);assert.equal(sha(bytes),row.sha256,'Frozen source drift');
    const type={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.f32':'application/octet-stream'}[extname(row.path)]
      ??(path.startsWith('/__candidate/')?'application/json':'application/octet-stream');
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(bytes);
  }catch(error){respond(res,400,{error:error.message});}});
  const marker=setInterval(async()=>{try{await readFile(resolve(root,'STOP'));await stop('STOP_MARKER');}catch(error){if(error.code!=='ENOENT')await stop('STOP_READ_FAILURE',1);}},200);
  const expiry=setTimeout(()=>stop('ORIGINAL_DEADLINE'),Math.max(1,budget.originalDeadlineEpochMs-Date.now()-1500));
  process.once('SIGTERM',()=>stop('SIGTERM'));process.once('SIGINT',()=>stop('SIGINT'));
  try{await new Promise((done,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',done);});}
  catch(error){await stop('STARTUP_FAILURE',78);throw error;}
  const log=openSync(resolve(root,'guard.log'),'ax'),child=spawn(process.execPath,[SELF,'guard','--root',root,'--host-pid',String(process.pid)],
    {cwd:REPO,detached:true,windowsHide:true,stdio:['ignore',log,log]});closeSync(log);guardPid=child.pid;child.unref();
  const ready={schema:'lifeline-hard-anchor-gnn-order-browser-ready-v1',status:'READY',pid:process.pid,guardPid,preparationIdentity:identity,
    url:`http://127.0.0.1:${port}/`,startedEpochMs:Date.now(),originalDeadlineEpochMs:budget.originalDeadlineEpochMs,stop:resolve(root,'STOP')};
  await writeNew(resolve(root,'ready.json'),ready);console.log(JSON.stringify(ready));
}
try{
  if(MODE==='prepare')await prepare();else if(MODE==='launch')await launch();else if(MODE==='serve')await serve();else if(MODE==='guard')await guard();
  else throw new Error('Expected prepare, launch, serve, or guard');
}catch(error){console.error(error.stack);process.exitCode=78;}
