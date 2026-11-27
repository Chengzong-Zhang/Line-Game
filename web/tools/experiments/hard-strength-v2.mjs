// New isolated arena revision. Reuses durable-step/supervisor conventions;
// never resumes an older runtime-pilot directory or changes production routes.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, readdir, rename } from 'node:fs/promises';
import { resolve, dirname, relative, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { json, unseal, seal, sha, atomic, immutable, lease, loadRuntime, outcome } from '../multiplayer-data-lib.mjs';
import { requireExplicitMove } from '../multiplayer-data-eval-actions.mjs';

const SELF=fileURLToPath(import.meta.url), ROOT=resolve(dirname(SELF),'../../..');
const option=(key,fallback)=>process.argv.includes(key)?process.argv[process.argv.indexOf(key)+1]:fallback;
const HASH_MANIFEST='8d89b9074be7a79b706a345eedfeda2d174337061e9424ebe8ff526ba41668bc';
const REAL_CONFIG_SHA256='2e309498d10918000a6447f7253d87fffe4e260da103291947b95eb17f2d887d';
const MANIFEST=resolve(ROOT,'web/tools/experiments/hard-heuristic-anytime-v2.manifest.json');
export const IMPLEMENTATIONS=[
  'web/tools/experiments/hard-strength-v2.mjs','web/tools/experiments/hard-strength-launch-v2.mjs',
  'web/tools/experiments/verify-hard-strength-v2.mjs','web/tools/experiments/verify-hard-strength-recovery-v2.mjs',
  'web/tools/multiplayer-data-lib.mjs','web/tools/multiplayer-data-eval-actions.mjs',
  'web/tools/multiplayer-fixed-teacher-launch-v1.mjs','web/tools/multiplayer-data-deadline-guard.mjs',
  'web/tools/supervise-three-player-job.mjs'];
const digest=value=>sha(JSON.stringify(value));
const hashFile=async path=>sha(await readFile(path));
const expectedModel=(role,players,fixture)=>fixture?`fixture-${role}`:role==='candidate-hard'?'multiplayer-hard-heuristic-deadline-v2-experiment':role==='baseline-hard'?'multiplayer-hard-canonical-v1-oracle':'multiplayer-medium-v1';
export function schedule(config){
  return config.playerCounts.flatMap(players=>[0,players-1].flatMap((seat,index)=>
    (index?['baseline-hard','candidate-hard']:['candidate-hard','baseline-hard']).map(variant=>({
      id:`${variant}-vs-medium-p${players}-seat${seat}`,pairId:`s5-p${players}-seat${seat}`,players,seat,variant,gridSize:5}))));
}
async function implementations(){return Object.fromEntries(await Promise.all(IMPLEMENTATIONS.map(async name=>{const path=resolve(ROOT,name);return[path,await hashFile(path)];})));}
async function freeze(run){
  assert.equal(await hashFile(MANIFEST),HASH_MANIFEST);
  const manifest=await json(MANIFEST),files={};
  for(const[path,expected]of [...Object.entries(manifest.sourceHashes).map(([name,hash])=>[resolve(dirname(MANIFEST),name),hash]),[MANIFEST,HASH_MANIFEST]]){
    const name=relative(ROOT,path);assert(name&&!name.startsWith('..')&&!isAbsolute(name));
    const bytes=await readFile(path);assert.equal(sha(bytes),expected,`Hard V2 frozen source drift: ${name}`);
    const destination=resolve(run,'frozen',name);await mkdir(dirname(destination),{recursive:true});await writeFile(destination,bytes,{flag:'wx'});files[name]=expected;
  }
  const packageBytes=Buffer.from('{"type":"module"}\n');await writeFile(resolve(run,'frozen/package.json'),packageBytes,{flag:'wx'});files['package.json']=sha(packageBytes);
  return files;
}
async function prepare(run,configPath){
  const config=await json(configPath),fixture=config.recoveryFixture===true;
  assert.equal(config.schema,'lifeline-hard-strength-config-v2');assert.equal(config.gridSize,5);assert.equal(config.seed,null);
  assert.equal(config.seats,'first-and-last');assert.equal(config.initialPosition,'native-empty-board');
  assert.deepEqual(config.playerCounts,fixture?[3]:[3,4,5,6]);assert.equal(config.maxSteps,fixture?5:200);
  assert(Number.isInteger(config.maxWallSeconds)&&config.maxWallSeconds>30&&config.maxWallSeconds<=1800);
  assert.equal(config.workerWallSeconds,fixture?30:60);assert.equal(config.developmentGate,'hard-only-development-screen-v1');
  assert.equal(config.freshPairedGate,'same-eight-opening-nonnegative-share-v1');
  const impl=await implementations(),files={[configPath]:await hashFile(configPath)};
  if(!fixture){
    assert.equal(await hashFile(configPath),REAL_CONFIG_SHA256,'Real Hard arena configuration is frozen before games');
    const correctnessPath=resolve(ROOT,'docs/verification/multiplayer-20261022/hard-heuristic-anytime-v2-correctness-r3.json');
    const correctness=await json(correctnessPath);assert.equal(correctness.status,'PASS_ISOLATED_HARD_V2_CORRECTNESS');
    assert.equal(correctness.rows.length,22);assert(correctness.rows.every(row=>row.pass===true));assert.equal(correctness.manifestSha256,HASH_MANIFEST);
    assert.equal(correctness.verifierSourceUnchanged,true);assert.equal(correctness.workerTerminated,true);
    assert.equal(await hashFile(resolve(ROOT,'web/tools/experiments/verify-hard-heuristic-anytime-v2-r3.mjs')),correctness.verifierSha256);
    assert(option('--recovery-verification'),'Current-revision recovery receipt is required');
    const recoveryPath=resolve(option('--recovery-verification')),recovery=unseal(await json(recoveryPath));
    assert.equal(recovery.schema,'lifeline-hard-strength-recovery-verification-v2');assert.equal(recovery.status,'PASS_BOUNDED_HARD_STRENGTH_RECOVERY_V2');
    assert.equal(recovery.fixture,true);assert.equal(recovery.sourceHashesUnchanged,true);assert.deepEqual(recovery.implementationHashes,impl);
    assert.equal(recovery.manifestSha256,HASH_MANIFEST);assert.equal(recovery.nodeVersion,process.version);assert(recovery.elapsedMs<=180000);
    assert.equal(recovery.completed,4);assert.equal(recovery.actions,20);assert.equal(recovery.abnormalExits,2);
    for(const name of['pause-resume-same-original-deadline','durable-orphan-action-crash-recovery','durable-game-crash-recovery',
      'clean-recovered-step-game-manifest-byte-parity','independent-native-replay','resealed-orphan-actor-rejected-by-native-recovery',
      'expired-original-budget-rejected','lost-transport-ack-fails-closed','supervisor-death-reaps-child-and-resumes-native-steps'])assert(recovery.checks.includes(name));
    files[correctnessPath]=await hashFile(correctnessPath);files[recoveryPath]=await hashFile(recoveryPath);
  }
  await mkdir(run,{recursive:false});const frozen=await freeze(run);
  const protocol={schema:'lifeline-hard-strength-protocol-v2',config,tasks:schedule(config),files,implementations:impl,frozen,
    hardManifestSha256:HASH_MANIFEST,seed:null,opening:'Identical native empty board for both variants in each fixed player-count/seat pair.',
    candidateGate:'All 8 candidate games naturally terminal, all actions/identities native-verified, candidate mean share > 0.2375.',
    pairedComparison:'Fresh baseline on the same 8 openings/seats. All 8 pairs must naturally finish and candidate-minus-baseline total terminal share must be nonnegative, in addition to the original candidate gate. Fixed-opening development only; no statistical noninferiority claim.',
    limits:['Fixed V2 algorithm, 650ms shared cooperative budget. No production integration.','Sixteen development games do not establish formal strength or a monotone four-tier hierarchy.','Known size15 limitation: all nine 4–6-player diagnostic decisions completed zero comparisons and retained linear fallback.']};
  await immutable(resolve(run,'protocol.json'),seal(protocol));
  await writeFile(resolve(run,'supervised-job.json'),JSON.stringify({schema:'lifeline-supervised-job-v1',command:[process.execPath,SELF,'run','--root',run],cwd:ROOT,run_root:run,
    identity_files:[resolve(run,'protocol.json'),...Object.keys(impl),...Object.keys(files),...Object.keys(frozen).map(name=>resolve(run,'frozen',name))],
    max_wall_seconds:config.maxWallSeconds,worker_wall_seconds:config.workerWallSeconds,stop_grace_seconds:3,poll_ms:200,max_restarts:3,max_no_progress_exits:3})+'\n',{flag:'wx'});
  console.log(JSON.stringify({status:'PREPARED_ISOLATED_HARD_STRENGTH_V2_NOT_RUN',root:run,tasks:protocol.tasks.length,identity:digest(protocol)}));
}
async function quarantine(run,directory=run){
  for(const item of await readdir(directory,{withFileTypes:true})){
    if(['frozen','interrupted-writes'].includes(item.name))continue;const path=resolve(directory,item.name);
    if(item.isDirectory())await quarantine(run,path);
    else if(item.name.endsWith('.tmp')){const destination=resolve(run,'interrupted-writes',`${Date.now()}-${relative(run,path).replaceAll(/[\\/]/g,'_')}`);
      assert(!relative(run,path).startsWith('..')&&!relative(run,destination).startsWith('..'));await mkdir(dirname(destination),{recursive:true});await rename(path,destination);}
  }
}
function initial(runtime,task){const e=new runtime.GameEngine({gridSize:5,playerCount:task.players,rulesVersion:'territory-v2',deferTerritoryUpdates:true});e._isReplayingBatch=true;return e;}
function validateGame(game,task,identity,fixture){
  assert.equal(game.schema,'lifeline-hard-strength-game-v2');assert.equal(game.identity,identity);assert.deepEqual(game.task,task);
  assert.equal(game.unitIdentity,digest({identity,task}));assert.equal(game.terminal,game.finalState.gameOver);assert.equal(game.truncated,!game.terminal);
  assert.equal(game.actions,game.stepRefs.length);assert.equal(game.models[task.variant].id,expectedModel(task.variant,task.players,fixture));
  assert.equal(game.models.medium.id,expectedModel('medium',task.players,fixture));
  if(!fixture)assert.equal(game.models.medium.lineage,task.players===3?'three-player-search-v4-round12':'hex-player-policy-v1');
  if(!game.terminal){assert.equal(game.outcome,null);assert.equal(game.challengerShare,null);}
}
class ControlStop extends Error{constructor(status){super(status);this.status=status;}}
async function worker(run){
  const release=await lease(run),started=performance.now();let identity,actions=0,completed=0;
  const progress=status=>atomic(resolve(run,'progress.json'),{status,identity,progress_units:actions+completed,actions,completed});
  try{
    const protocol=unseal(await json(resolve(run,'protocol.json')));assert.equal(protocol.schema,'lifeline-hard-strength-protocol-v2');identity=digest(protocol);
    assert.deepEqual(protocol.tasks,schedule(protocol.config));assert.equal(protocol.hardManifestSha256,HASH_MANIFEST);
    for(const[path,expected]of Object.entries({...protocol.files,...protocol.implementations}))assert.equal(await hashFile(path),expected,`Hard strength input/source drift: ${path}`);
    for(const[name,expected]of Object.entries(protocol.frozen))assert.equal(await hashFile(resolve(run,'frozen',name)),expected,`Hard strength frozen drift: ${name}`);
    assert(process.env.LIFELINE_SUPERVISOR_ATTEMPT,'Independent supervision is required');
    const budget=unseal(await json(resolve(run,'absolute-budget.json')));assert.equal(budget.noResumeBudgetExtension,true);
    assert.equal(budget.protocolSha256,await hashFile(resolve(run,'protocol.json')));assert.equal(budget.jobSha256,await hashFile(resolve(run,'supervised-job.json')));
    assert(Number.isSafeInteger(budget.originalDeadlineEpochMs)&&Date.now()<budget.originalDeadlineEpochMs,'Original Hard strength budget exhausted');
    await quarantine(run);const fixture=protocol.config.recoveryFixture===true;
    for(const task of protocol.tasks){
      const result=await json(resolve(run,'games',task.id,'result.json'),true),cp=await json(resolve(run,'games',task.id,'checkpoint.json'),true);
      if(result){const game=unseal(result);validateGame(game,task,identity,fixture);actions+=game.actions;completed++;}
      else if(cp){const body=unseal(cp);assert.equal(body.schema,'lifeline-hard-strength-checkpoint-v2');assert.equal(body.identity,identity);assert.equal(body.unitIdentity,digest({identity,task}));assert(Number.isInteger(body.count)&&body.count>=0&&body.count<=protocol.config.maxSteps);actions+=body.count;}
    }
    await progress('RUNNING');
    const control=async()=>{
      if(Date.now()>=budget.originalDeadlineEpochMs)await writeFile(resolve(run,'STOP'),'Original Hard strength deadline reached.\n',{flag:'a'});
      for(const[name,status]of[['STOP','STOPPED'],['PAUSE','PAUSED']])if(await readFile(resolve(run,name)).catch(error=>error.code==='ENOENT'?null:Promise.reject(error)))throw new ControlStop(status);
      if(performance.now()-started>=protocol.config.workerWallSeconds*1000-5000)throw new ControlStop('YIELDED');
    };
    const crash=async(stage,count)=>{if(fixture&&Number(option(`--crash-after-${stage}`,-1))===count&&!await json(resolve(run,`crashed-${stage}.json`),true)){await atomic(resolve(run,`crashed-${stage}.json`),{count});process.exit(86);}};
    const runtime=await loadRuntime(resolve(run,'frozen/web/web前端'));
    let adapter,mediumModule;
    if(!fixture){
      globalThis.fetch=async input=>{const url=new URL(input);url.search='';assert.equal(url.protocol,'file:');const path=fileURLToPath(url),key=relative(resolve(run,'frozen'),path);
        assert(Object.hasOwn(protocol.frozen,key)&&key.replaceAll('\\','/').includes('/assets/research-ai/'),'Fetch outside frozen model whitelist');const bytes=await readFile(path);assert.equal(sha(bytes),protocol.frozen[key]);return new Response(bytes,{status:200});};
      adapter=await import(pathToFileURL(resolve(run,'frozen/web/tools/experiments/MultiplayerHardHeuristicRuntimeV2.generated.mjs')));
      mediumModule=await import(pathToFileURL(resolve(run,'frozen/web/web前端/MultiplayerRuntime.js')));
    }
    const gameRefs=[];
    for(const task of protocol.tasks){
      await control();const directory=resolve(run,'games',task.id),resultPath=resolve(directory,'result.json'),cpPath=resolve(directory,'checkpoint.json'),unitIdentity=digest({identity,task});
      const prior=await json(resultPath,true);
      if(prior){const game=unseal(prior);validateGame(game,task,identity,fixture);for(const ref of game.stepRefs){assert.equal(await hashFile(resolve(directory,ref.path)),ref.sha256);unseal(await json(resolve(directory,ref.path)));}
        gameRefs.push({id:task.id,path:`games/${task.id}/result.json`,sha256:await hashFile(resultPath)});continue;}
      const engine=initial(runtime,task),initialStateSha256=digest(runtime.serializeEngineState(engine));
      const raw=await json(cpPath,true),cp=raw?unseal(raw):{schema:'lifeline-hard-strength-checkpoint-v2',identity,unitIdentity,count:0,stateSha256:initialStateSha256};
      assert.equal(cp.schema,'lifeline-hard-strength-checkpoint-v2');assert.equal(cp.identity,identity);assert.equal(cp.unitIdentity,unitIdentity);
      const apply=(step,ordinal)=>{
        assert.equal(step.schema,'lifeline-hard-strength-action-v2');assert.equal(step.identity,identity);assert.equal(step.unitIdentity,unitIdentity);
        assert.equal(step.taskId,task.id);assert.equal(step.ordinal,ordinal);assert.equal(step.beforeStateSha256,digest(runtime.serializeEngineState(engine)));
        assert(!engine.gameOver);assert.equal(step.actor,engine.currentPlayer);const role=engine.activePlayers[task.seat]===engine.currentPlayer?task.variant:'medium';
        assert.equal(step.role,role);assert.equal(step.modelId,expectedModel(role,task.players,fixture));
        assert(Number.isFinite(step.elapsedMs)&&step.elapsedMs>=0);assert((step.point===null?engine.skipTurn():engine.playMove(step.point)).success,'Native action replay rejected');
        assert.equal(step.afterStateSha256,digest(runtime.serializeEngineState(engine)));assert.deepEqual(step.afterState,runtime.serializeEngineState(engine));
      };
      const stepRefs=[];
      for(let ordinal=0;ordinal<cp.count;ordinal++){await control();const path=`steps/${String(ordinal).padStart(5,'0')}.json`,step=unseal(await json(resolve(directory,path)));apply(step,ordinal);stepRefs.push({path,sha256:await hashFile(resolve(directory,path))});}
      assert.equal(cp.stateSha256,digest(runtime.serializeEngineState(engine)),'Checkpoint state does not match committed native actions');
      const agents={};
      for(const role of[task.variant,'medium'])agents[role]=fixture?{modelInfo:{id:expectedModel(role,task.players,true)},ai:{getTopMoves:e=>{const point=e.getLegalMoves()[0]?.point??null;return[{type:point===null?'pass':'move',point}];}}}:role==='medium'?await mediumModule.loadMultiplayerRuntime('multiplayer-medium-v1',engine):await adapter.loadHardExperimentRuntime(role,engine);
      for(const role of[task.variant,'medium'])assert.equal(agents[role].modelInfo.id,expectedModel(role,task.players,fixture));
      while(!engine.gameOver&&cp.count<protocol.config.maxSteps){
        await control();const path=`steps/${String(cp.count).padStart(5,'0')}.json`,fullPath=resolve(directory,path),orphan=await json(fullPath,true);let step;
        if(orphan){step=unseal(orphan);apply(step,cp.count);}
        else{
          const actor=engine.currentPlayer,role=engine.activePlayers[task.seat]===actor?task.variant:'medium',before=runtime.serializeEngineState(engine),start=performance.now();
          const move=requireExplicitMove(agents[role].ai.getTopMoves(engine,actor,1),engine),elapsedMs=fixture?0:performance.now()-start;
          assert.deepEqual(runtime.serializeEngineState(engine),before,'Runtime changed caller state');
          assert((move.point===null?engine.skipTurn():engine.playMove(move.point)).success,'Runtime selected illegal action');
          const afterState=runtime.serializeEngineState(engine);step={schema:'lifeline-hard-strength-action-v2',identity,unitIdentity,taskId:task.id,ordinal:cp.count,
            actor,role,modelId:agents[role].modelInfo.id,point:move.point,elapsedMs,beforeStateSha256:digest(before),afterStateSha256:digest(afterState),afterState,
            search:fixture?null:structuredClone(agents[role].ai.lastSearch??null)};
          await immutable(fullPath,seal(step));await crash('actions',actions+1);
        }
        stepRefs.push({path,sha256:await hashFile(fullPath)});cp.count++;cp.stateSha256=step.afterStateSha256;
        await atomic(cpPath,seal(cp));actions++;await progress('RUNNING');
        if(fixture&&protocol.config.fixtureActionDelayMs)await new Promise(done=>setTimeout(done,protocol.config.fixtureActionDelayMs));
      }
      await control();const score=outcome(engine),game={schema:'lifeline-hard-strength-game-v2',identity,unitIdentity,task,initialStateSha256,
        models:Object.fromEntries(Object.entries(agents).map(([role,value])=>[role,value.modelInfo])),stepRefs,actions:cp.count,terminal:engine.gameOver,truncated:!engine.gameOver,
        finalState:runtime.serializeEngineState(engine),outcome:score,challengerShare:score?.shares[engine.activePlayers[task.seat]]??null};
      validateGame(game,task,identity,fixture);await immutable(resultPath,seal(game));await crash('games',completed+1);completed++;
      gameRefs.push({id:task.id,path:`games/${task.id}/result.json`,sha256:await hashFile(resultPath)});await progress('RUNNING');
    }
    await control();assert.equal(completed,protocol.tasks.length);
    await immutable(resolve(run,'manifest.json'),seal({schema:'lifeline-hard-strength-manifest-v2',status:fixture?'COMPLETE_HARD_STRENGTH_RECOVERY_FIXTURE':'COMPLETE_ISOLATED_HARD_STRENGTH_GAMES_V2',fixture,
      identity,protocolSha256:await hashFile(resolve(run,'protocol.json')),hardManifestSha256:HASH_MANIFEST,actions,completed,gameRefs,
      boundary:'Operational completion only. Native replay and unchanged candidate gate require the separate independent verifier.'}));
    await progress('COMPLETE');console.log(JSON.stringify({status:'COMPLETE',actions,completed,fixture}));
  }catch(error){if(error instanceof ControlStop){await progress(error.status);process.exitCode=75;}else{if(identity)await progress('FATAL').catch(()=>{});throw error;}}
  finally{await release();}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const run=resolve(option('--root',''));assert(option('--root'),'Explicit fresh/resume root required');
  try{if(process.argv[2]==='prepare'){assert(option('--config'));await prepare(run,resolve(option('--config')));}else if(process.argv[2]==='run')await worker(run);else throw new Error('Expected prepare or run');}
  catch(error){console.error(error.stack);process.exitCode=error.code==='EADDRINUSE'?76:78;}
}
