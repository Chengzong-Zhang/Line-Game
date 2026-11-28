// Bounded synthetic arena recovery. It exercises native rules and persistence,
// but never runs a real Hard policy, a real 16-game arena, or training.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, mkdtemp, readFile, writeFile, readdir, unlink } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, unseal, seal, sha, atomic, immutable } from '../multiplayer-data-lib.mjs';
import { IMPLEMENTATIONS } from './hard-strength-v2.mjs';
import { requireExplicitMove } from '../multiplayer-data-eval-actions.mjs';
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'../../..'),started=Date.now(),deadline=started+180000;
const reportPath=resolve(process.argv[2]??'');assert(process.argv[2],'Fresh report path is required');
assert.equal(await json(reportPath,true),null,'Refuse to replace recovery evidence');
const hashFile=async path=>sha(await readFile(path)),hash=value=>sha(JSON.stringify(value));
const implementationHashes=Object.fromEntries(await Promise.all(IMPLEMENTATIONS.map(async name=>{const path=resolve(ROOT,name);return[path,await hashFile(path)];})));
const manifestSha256=await hashFile(resolve(ROOT,'web/tools/experiments/hard-heuristic-anytime-v2.manifest.json'));
const base=resolve(ROOT,'local_artifacts/multiplayer-20261023');await mkdir(base,{recursive:true});const root=await mkdtemp(resolve(base,'hard-strength-recovery-v2-'));
const worker=resolve(ROOT,'web/tools/experiments/hard-strength-v2.mjs'),launcher=resolve(ROOT,'web/tools/experiments/hard-strength-launch-v2.mjs'),audit=resolve(ROOT,'web/tools/experiments/verify-hard-strength-v2.mjs');
const supervisor=resolve(ROOT,'web/tools/supervise-three-player-job.mjs'),children=new Set(),supervised=new Set(),checks=[];
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
const exists=async path=>readFile(path).then(()=>true,error=>error.code==='ENOENT'?false:Promise.reject(error));
function start(args,env={}){assert(Date.now()<deadline,'Hard recovery 180-second bound exhausted');const child=spawn(process.execPath,args,{cwd:ROOT,windowsHide:true,env:{...process.env,...env}});children.add(child);let stdout='',stderr='';
  child.stdout.on('data',data=>stdout+=data);child.stderr.on('data',data=>stderr+=data);const timer=setTimeout(()=>child.kill(),Math.min(45000,deadline-Date.now()));
  const completed=new Promise((done,reject)=>{child.once('error',error=>{clearTimeout(timer);children.delete(child);reject(error);});child.once('exit',code=>{clearTimeout(timer);children.delete(child);done({code,stdout,stderr});});});return{child,completed};}
const execute=(args,env)=>start(args,env).completed;
async function until(test,maximum=45000){const end=Math.min(deadline,Date.now()+maximum);while(!await test()){assert(Date.now()<end,'Bounded Hard recovery wait exhausted');await sleep(50);}}
const watchdog=setTimeout(async()=>{for(const run of supervised)await writeFile(resolve(run,'STOP'),'Hard recovery outer bound.\n').catch(()=>{});for(const child of children)child.kill();},180000);
try{
  const shape={_keyToIdx:new Map([['0,0',0]])};
  for(const invalid of[undefined,[],[null],[{}],[{point:null}],[{point:[1,1]}],[{type:'pass',point:[0,0]}]])assert.throws(()=>requireExplicitMove(invalid,shape));
  assert.deepEqual(requireExplicitMove([{type:'pass',point:null}],shape),{type:'pass',point:null});checks.push('explicit-action-required');
  const config={schema:'lifeline-hard-strength-config-v2',recoveryFixture:true,playerCounts:[3],gridSize:5,maxSteps:5,maxWallSeconds:120,workerWallSeconds:30,
    seed:null,initialPosition:'native-empty-board',seats:'first-and-last',developmentGate:'hard-only-development-screen-v1',freshPairedGate:'same-eight-opening-nonnegative-share-v1',fixtureActionDelayMs:80};
  const configPath=resolve(root,'config.json');await atomic(configPath,config);
  async function prepare(name,crashes=false,changes=null){const run=resolve(root,name),path=changes?resolve(root,`${name}-config.json`):configPath;if(changes)await atomic(path,{...config,...changes});
    const result=await execute([worker,'prepare','--root',run,'--config',path]);assert.equal(result.code,0,result.stderr);
    if(crashes){const jobPath=resolve(run,'supervised-job.json'),job=await json(jobPath);job.command.push('--crash-after-actions','1','--crash-after-games','1');await atomic(jobPath,job);}return run;}
  async function budget(run,milliseconds=120000){const createdEpochMs=Date.now();await immutable(resolve(run,'absolute-budget.json'),seal({schema:'lifeline-absolute-budget-v1',createdEpochMs,
    originalDeadlineEpochMs:createdEpochMs+milliseconds,noResumeBudgetExtension:true,protocolSha256:await hashFile(resolve(run,'protocol.json')),jobSha256:await hashFile(resolve(run,'supervised-job.json'))}));}
  const environment={LIFELINE_SUPERVISOR_ATTEMPT:'hard-recovery-fixture-direct'},direct=(run,extra=[])=>[worker,'run','--root',run,...extra];
  const run=await prepare('supervised',true),clean=await prepare('clean');supervised.add(run);
  const port=40000+parseInt(sha(`worker-host:${run.toLowerCase()}`).slice(0,8),16)%20000,blocker=createServer(socket=>socket.destroy());
  await new Promise((done,reject)=>{blocker.once('error',reject);blocker.listen({host:'127.0.0.1',port,exclusive:true},done);});
  let collision;try{collision=await execute([launcher,'--root',run]);}finally{await new Promise(done=>blocker.close(done));}
  assert.notEqual(collision.code,0);assert.match(collision.stderr,/Preflight workerHost lease port/);assert(!await exists(resolve(run,'absolute-budget.json')));checks.push('host-port-collision-before-budget');
  const launch=await execute([launcher,'--root',run]);assert.equal(launch.code,0,launch.stderr);const dispatch=JSON.parse(launch.stdout.trim()),originalBudget=await readFile(resolve(run,'absolute-budget.json'));
  const duplicate=await execute([launcher,'--root',run]);assert.notEqual(duplicate.code,0);assert(!await exists(resolve(run,'STOP')));
  await until(async()=>{const p=await json(resolve(run,'progress.json'),true);return p?.actions>=1;});await writeFile(resolve(run,'PAUSE'),'Fixture pause.\n');
  await until(async()=>unseal(await json(resolve(run,'supervisor-state.json'))).status==='PAUSED');
  const progressAtPause=unseal(await json(resolve(run,'supervisor-state.json'))).progress_units;assert(progressAtPause>0);
  await mkdir(resolve(run,'games','interrupted'),{recursive:true});await writeFile(resolve(run,'games','interrupted','step.json.999.tmp'),'{');
  const resume=await execute([launcher,'--root',run,'--resume']);assert.equal(resume.code,0,resume.stderr);assert.notEqual(JSON.parse(resume.stdout.trim()).supervisorPid,dispatch.supervisorPid);
  assert.equal(await hashFile(resolve(run,'absolute-budget.json')),sha(originalBudget));
  await until(async()=>{const state=unseal(await json(resolve(run,'supervisor-state.json')));assert(!['FATAL','RETRY_EXHAUSTED','BUDGET_EXHAUSTED'].includes(state.status),JSON.stringify(state));return state.status==='COMPLETE';});
  await until(async()=>unseal(await json(resolve(run,'original-deadline-guard.json'))).status==='COMPLETE_BEFORE_ORIGINAL_DEADLINE');
  const state=unseal(await json(resolve(run,'supervisor-state.json')));assert.equal(state.abnormal_exits,2);assert((await readdir(resolve(run,'interrupted-writes'))).length>0);
  await budget(clean);const control=await execute(direct(clean),environment);assert.equal(control.code,0,control.stderr);
  const proof=unseal(await json(resolve(run,'manifest.json'))),cleanProof=unseal(await json(resolve(clean,'manifest.json')));assert.deepEqual(cleanProof,proof);
  for(const ref of proof.gameRefs){assert.equal(await hashFile(resolve(clean,ref.path)),ref.sha256);const game=unseal(await json(resolve(run,ref.path)));
    for(const step of game.stepRefs)assert.equal(await hashFile(resolve(dirname(resolve(clean,ref.path)),step.path)),step.sha256);}
  const nativeAuditPath=resolve(root,'native-audit.json'),verified=await execute([audit,run,nativeAuditPath]);assert.equal(verified.code,0,verified.stderr);
  const nativeAudit=unseal(await json(nativeAuditPath));assert.equal(nativeAudit.status,'PASS_HARD_STRENGTH_RECOVERY_FIXTURE_NATIVE_REPLAY');assert.equal(nativeAudit.games,4);assert.equal(nativeAudit.actions,20);
  const again=await execute([launcher,'--root',run]);assert.equal(again.code,0,again.stderr);assert.equal(JSON.parse(again.stdout.trim()).status,'ALREADY_COMPLETE_VERIFIED_ARTIFACTS');
  assert.deepEqual(unseal(await json(resolve(run,'manifest.json'))),proof);
  checks.push('actual-pid-ack','duplicate-no-stop','pause-resume-same-original-deadline','durable-orphan-action-crash-recovery','durable-game-crash-recovery','nested-temp-quarantine',
    'clean-recovered-step-game-manifest-byte-parity','completed-rerun-preserves-bytes','independent-native-replay');
  const corrupt=await prepare('corrupt-orphan');await budget(corrupt);const interrupted=await execute(direct(corrupt,['--crash-after-actions','1']),environment);assert.equal(interrupted.code,86,interrupted.stderr);
  const protocol=unseal(await json(resolve(corrupt,'protocol.json'))),task=protocol.tasks[0],gameRoot=resolve(corrupt,'games',task.id),stepPath=resolve(gameRoot,'steps/00000.json'),stepBytes=await readFile(stepPath),originalStep=unseal(JSON.parse(stepBytes));
  for(const[name,alter]of[['actor',row=>{row.actor='WRONG';}],['before-state',row=>{row.beforeStateSha256='0'.repeat(64);}],['after-state',row=>{row.afterState.gameOver=!row.afterState.gameOver;}],['model-id',row=>{row.modelId='WRONG';}]]){
    const altered=structuredClone(originalStep);alter(altered);await atomic(stepPath,seal(altered));const rejected=await execute(direct(corrupt),environment);assert.equal(rejected.code,78,rejected.stderr);await writeFile(stepPath,stepBytes);checks.push(`resealed-orphan-${name}-rejected-by-native-recovery`);}
  const cpPath=resolve(gameRoot,'checkpoint.json');await atomic(cpPath,seal({schema:'old-runtime-pilot-checkpoint',identity:hash(protocol),unitIdentity:hash({identity:hash(protocol),task}),count:0,stateSha256:originalStep.beforeStateSha256}));
  assert.equal((await execute(direct(corrupt),environment)).code,78);await unlink(cpPath);checks.push('old-checkpoint-schema-rejected');
  const frozenPath=resolve(corrupt,'frozen/package.json'),frozenBytes=await readFile(frozenPath);await writeFile(frozenPath,Buffer.concat([frozenBytes,Buffer.from(' ')]));
  const drift=await execute(direct(corrupt),environment);assert.equal(drift.code,78);assert.match(drift.stderr,/Hard strength frozen drift/);await writeFile(frozenPath,frozenBytes);checks.push('frozen-runtime-drift-rejected');
  const expired=await prepare('expired');await budget(expired,-1);const expiry=await execute(direct(expired),environment);assert.equal(expiry.code,78);assert.match(expiry.stderr,/Original Hard strength budget exhausted/);checks.push('expired-original-budget-rejected');
  const stopped=await prepare('stopped');await budget(stopped);await writeFile(resolve(stopped,'STOP'),'Fixture stop.\n');assert.equal((await execute(direct(stopped),environment)).code,75);assert.equal((await json(resolve(stopped,'progress.json'))).actions,0);checks.push('explicit-stop-before-actions');
  const lost=await prepare('lost-ack');supervised.add(lost);const lostResult=await execute([launcher,'--root',lost,'--test-drop-transport-ack']);assert.equal(lostResult.code,1);assert(await exists(resolve(lost,'STOP')));
  await until(async()=>{const value=await json(resolve(lost,'supervisor-state.json'),true);return value&&['STOPPED','COMPLETE'].includes(unseal(value).status)&&unseal(value).worker_pid===null;});checks.push('lost-transport-ack-fails-closed');
  const restarted=await prepare('supervisor-restart',false,{fixtureActionDelayMs:150});supervised.add(restarted);await budget(restarted);
  const active=start([supervisor,'--job',resolve(restarted,'supervised-job.json')]);await until(async()=>{const p=await json(resolve(restarted,'progress.json'),true);return p?.actions>=2;});active.child.kill('SIGKILL');await active.completed;await sleep(500);
  const recovered=await execute([supervisor,'--job',resolve(restarted,'supervised-job.json')]);assert.equal(recovered.code,0,recovered.stderr);
  const restartProof=unseal(await json(resolve(restarted,'manifest.json')));assert.equal(restartProof.completed,4);const restartAudit=await execute([audit,restarted,resolve(root,'restart-native-audit.json')]);assert.equal(restartAudit.code,0,restartAudit.stderr);checks.push('supervisor-death-reaps-child-and-resumes-native-steps');
  for(const[path,expected]of Object.entries(implementationHashes))assert.equal(await hashFile(path),expected,'Source changed during Hard recovery');
  assert.equal(await hashFile(resolve(ROOT,'web/tools/experiments/hard-heuristic-anytime-v2.manifest.json')),manifestSha256);
  const report={schema:'lifeline-hard-strength-recovery-verification-v2',status:'PASS_BOUNDED_HARD_STRENGTH_RECOVERY_V2',fixture:true,checks,implementationHashes,sourceHashesUnchanged:true,
    manifestSha256,nodeVersion:process.version,elapsedMs:Date.now()-started,maximumFixtureWallMs:180000,localFixtureRoot:root,abnormalExits:state.abnormal_exits,progressAtPause,
    completed:proof.completed,actions:proof.actions,originalBudgetSha256:sha(originalBudget),originalDeadlineEpochMs:unseal(JSON.parse(originalBudget)).originalDeadlineEpochMs,
    verificationCommand:process.argv,limits:['Four synthetic five-step games only; no real Hard decisions, real strength, training, browser or promotion evidence.']};
  assert(report.elapsedMs<=180000);await immutable(reportPath,seal(report));console.log(JSON.stringify({status:report.status,checks:checks.length,elapsedMs:report.elapsedMs}));
}catch(error){await immutable(reportPath,seal({schema:'lifeline-hard-strength-recovery-verification-v2',status:'FAIL_BOUNDED_HARD_STRENGTH_RECOVERY_V2',fixture:true,
  checks,implementationHashes,manifestSha256,elapsedMs:Date.now()-started,localFixtureRoot:root,error:{message:error.message,stack:error.stack}}));throw error;}
finally{clearTimeout(watchdog);for(const run of supervised){const raw=await json(resolve(run,'supervisor-state.json'),true).catch(()=>null);if(raw&&!['COMPLETE','STOPPED','FATAL','RETRY_EXHAUSTED','BUDGET_EXHAUSTED'].includes(unseal(raw).status))await writeFile(resolve(run,'STOP'),'Hard recovery fixture closed.\n').catch(()=>{});}for(const child of children)child.kill();}
