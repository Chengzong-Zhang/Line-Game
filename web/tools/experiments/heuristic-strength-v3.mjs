// Isolated candidate arena derived from hard-strength-v2's durable native runner.
// The original 32-game screen is unchanged; this is a new algorithm identity.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, readdir, rename } from 'node:fs/promises';
import { resolve, dirname, relative, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { json, unseal, seal, sha, atomic, immutable, lease, loadRuntime, outcome } from '../multiplayer-data-lib.mjs';
import { requireExplicitMove } from '../multiplayer-data-eval-actions.mjs';
import { createReader } from '../multiplayer-conditional-io-v2.mjs';

const SELF=fileURLToPath(import.meta.url), ROOT=resolve(dirname(SELF),'../../..');
const option=(key,fallback)=>process.argv.includes(key)?process.argv[process.argv.indexOf(key)+1]:fallback;
const digest=value=>sha(JSON.stringify(value)),hashFile=async path=>sha(await readFile(path));
const HEX=/^[a-f0-9]{64}$/;
export const CANDIDATE_ID='multiplayer-ultimate-heuristic-unqualified-v2-candidate';
export const EXPERIMENT_ID='multiplayer-ultimate-hard-anchor-gnn-order-v1-experiment';
export const ALGORITHM='hard-anchor-gnn-order-v1';
export const FLAGS=Object.freeze({teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true});
export const MATCHUPS=Object.freeze([['easy','medium'],['hard','medium'],['ultimate','medium'],['ultimate','hard']]);
export const RUNTIME_ENTRY='web/tools/experiments/MultiplayerHardAnchorGnnOrderRuntimeV1.mjs';
export const IMPLEMENTATIONS=[
  'web/tools/experiments/heuristic-strength-v3.mjs','web/tools/experiments/heuristic-strength-launch-v3.mjs',
  'web/tools/experiments/verify-heuristic-strength-v3.mjs','web/tools/experiments/verify-heuristic-strength-recovery-v3.mjs',
  'web/tools/multiplayer-data-lib.mjs','web/tools/multiplayer-data-eval-actions.mjs','web/tools/multiplayer-conditional-io-v2.mjs',
  'web/tools/multiplayer-fixed-teacher-launch-v1.mjs','web/tools/multiplayer-data-deadline-guard.mjs','web/tools/supervise-three-player-job.mjs'];
const inside=(root,name)=>{const path=resolve(root,name),child=relative(root,path);assert(child&&!child.startsWith('..')&&!isAbsolute(child),'Unsafe artifact path');return path;};
const flags=value=>{for(const[name,expected]of Object.entries(FLAGS))assert.equal(value?.[name],expected,`Candidate flag ${name}`);};
export const expectedModel=(role,fixture)=>fixture?`fixture-${role}`:role==='ultimate'?EXPERIMENT_ID:`multiplayer-${role}-v1`;
export function schedule(config){return config.matchups.flatMap(([challenger,opponent])=>config.playerCounts.flatMap(players=>[0,players-1].map(seat=>({
  id:`${challenger}-vs-${opponent}-p${players}-seat${seat}`,players,seat,challenger,opponent,gridSize:5}))));}

// Collect only the local import graph and the model JSONs used by the unchanged
// size-5 Easy/Medium/Hard routes. Real candidate weights enter separately.
export async function runtimeFiles(){
  const pending=[RUNTIME_ENTRY,...['GameEngine','AIEngine','MultiplayerSearch','ResearchAI','AIStateProtocol','MultiplayerModel','MultiplayerRuntime'].map(name=>`web/web前端/${name}.js`)],files={};
  const imports=/(?:\bfrom\s*|\bimport\s*\()\s*['"](\.[^'"]+)['"]/g;
  while(pending.length){const name=pending.pop(),path=inside(ROOT,name);if(files[path])continue;
    const raw=await readFile(path);files[path]=sha(raw);
    for(const match of raw.toString('utf8').matchAll(imports)){const target=resolve(dirname(path),match[1].split('?')[0]);
      if(/\.(?:js|mjs)$/.test(target))pending.push(relative(ROOT,target));}}
  for(const name of ['multiplayer-v1/manifest.json','three-player-search-v4-round12.json','three-player-policy-v1.json','hex-player-policy-v1.json']){
    const path=resolve(ROOT,'web/web前端/assets/research-ai',name);files[path]=await hashFile(path);}
  return files;
}
export async function loadCandidatePackage(directory){
  directory=resolve(directory);const reader=createReader(),proofPath=resolve(directory,'numerical-verification.json'),manifestPath=resolve(directory,'manifest.json');
  const proof=await reader.readPath(proofPath),manifest=await reader.readPath(manifestPath);
  assert.equal(proof.schema,'lifeline-unqualified-heuristic-numerical-verification-v2');assert.equal(proof.status,'PASS_UNQUALIFIED_HEURISTIC_V2_NUMERICS');assert.equal(proof.fixture,false);
  flags(proof);flags(manifest);assert.equal(manifest.strength_verified,false);assert.equal(manifest.production_promoted,false);
  assert.deepEqual(manifest.schema,{name:'lifeline-multiplayer-runtime',version:1});assert.equal(manifest.models.length,1);
  assert.equal(proof.outputManifestSha256,reader.files[manifestPath]);const spec=manifest.models[0];flags(spec);
  assert.equal(spec.id,CANDIDATE_ID);assert.equal(spec.status,'TRAINED_UNQUALIFIED_HEURISTIC_CANDIDATE');
  assert(HEX.test(proof.trainingIdentity));assert.equal(spec.training.identity,proof.trainingIdentity);
  assert(Number.isInteger(proof.selectedStep)&&proof.selectedStep>0);assert.equal(spec.training.updates,proof.selectedStep);assert.equal(manifest.selection.step,proof.selectedStep);
  assert.equal(proof.assetSha256,spec.asset_sha256);assert(HEX.test(spec.asset_sha256));assert(/^[-a-z\d]+\.f32$/.test(spec.asset));
  const assetPath=inside(directory,spec.asset);assert.equal(await hashFile(assetPath),spec.asset_sha256);reader.files[assetPath]=spec.asset_sha256;
  assert.equal(proof.float32RoundTripBitIdentical,true);assert.equal(proof.frozenHeadParametersBitIdentical,true);
  assert.equal(proof.javascriptParity?.status,'PASS_MULTIPLAYER_MODEL_PARITY');assert.equal(proof.javascriptParity.assetSha256,spec.asset_sha256);
  assert.equal(proof.javascriptParity.actualEngineLegalMasks,true);assert.equal(proof.javascriptParity.statePreserved,true);
  assert(Object.keys(proof.sourceHashes??{}).length>0);for(const[path,expected]of Object.entries(proof.sourceHashes)){assert(HEX.test(expected));assert.equal(await hashFile(path),expected,'Numerical source drift');reader.files[path]=expected;}
  const candidateIdentity={sourceModelId:spec.id,assetSha256:spec.asset_sha256,trainingIdentity:proof.trainingIdentity,selectedStep:proof.selectedStep,
    numericalVerificationSha256:reader.files[proofPath],outputManifestSha256:reader.files[manifestPath],numericalStatus:proof.status,...FLAGS};
  return{candidateIdentity,files:reader.files,packageFiles:{'candidate/numerical-verification.json':proofPath,'candidate/manifest.json':manifestPath,[`candidate/${spec.asset}`]:assetPath}};
}
async function implementations(){return Object.fromEntries(await Promise.all(IMPLEMENTATIONS.map(async name=>{const path=resolve(ROOT,name);return[path,await hashFile(path)];})));}
async function freeze(run,sources,candidate){
  const files={};for(const[path,expected]of Object.entries(sources)){const name=relative(ROOT,path),raw=await readFile(path);assert.equal(sha(raw),expected,'Runtime changed during freeze');
    const destination=inside(resolve(run,'frozen'),name);await mkdir(dirname(destination),{recursive:true});await writeFile(destination,raw,{flag:'wx'});files[name]=expected;}
  for(const[name,path]of Object.entries(candidate?.packageFiles??{})){const raw=await readFile(path);assert.equal(sha(raw),candidate.files[path],'Candidate changed during freeze');
    const destination=inside(resolve(run,'frozen'),name);await mkdir(dirname(destination),{recursive:true});await writeFile(destination,raw,{flag:'wx'});files[name]=sha(raw);}
  const packageBytes=Buffer.from('{"type":"module"}\n');await writeFile(resolve(run,'frozen/package.json'),packageBytes,{flag:'wx'});files['package.json']=sha(packageBytes);return files;
}
async function prepare(run,configPath){
  const config=await json(configPath),fixture=config.recoveryFixture===true;
  assert.equal(config.schema,'lifeline-heuristic-strength-config-v3');assert.equal(config.gridSize,5);assert.equal(config.seed,null);
  assert.equal(config.seats,'first-and-last');assert.equal(config.initialPosition,'native-empty-board');assert.deepEqual(config.matchups,MATCHUPS);
  assert.deepEqual(config.playerCounts,fixture?[3]:[3,4,5,6]);assert.equal(config.maxSteps,fixture?5:200);
  assert(Number.isInteger(config.maxWallSeconds)&&config.maxWallSeconds>30&&config.maxWallSeconds<=1800);assert.equal(config.workerWallSeconds,fixture?30:60);
  assert.equal(config.developmentGate,'four-tier-development-screen-v2');assert.equal(config.algorithm,ALGORITHM);
  const impl=await implementations(),sources=await runtimeFiles(),files={[configPath]:await hashFile(configPath)};let candidate=null;
  if(!fixture){
    const frozenConfig=resolve(ROOT,'web/tools/experiments/heuristic-strength-v3.config.json');assert.deepEqual(config,await json(frozenConfig),'Real arena configuration differs from the frozen 32-game screen');files[frozenConfig]=await hashFile(frozenConfig);
    assert(option('--candidate-output'),'Numerically verified candidate package is required');candidate=await loadCandidatePackage(option('--candidate-output'));Object.assign(files,candidate.files);
    assert(option('--recovery-verification'),'Current arena recovery receipt is required');const path=resolve(option('--recovery-verification')),recovery=unseal(await json(path));
    assert.equal(recovery.schema,'lifeline-heuristic-strength-recovery-verification-v3');assert.equal(recovery.status,'PASS_BOUNDED_HEURISTIC_STRENGTH_RECOVERY_V3');
    assert.equal(recovery.fixture,true);assert.equal(recovery.sourceHashesUnchanged,true);assert.deepEqual(recovery.implementationHashes,impl);assert.deepEqual(recovery.runtimeSourceHashes,sources);
    assert.equal(recovery.nodeVersion,process.version);assert(recovery.elapsedMs<=180000);assert.equal(recovery.completed,8);assert.equal(recovery.actions,40);assert.equal(recovery.abnormalExits,2);
    for(const name of ['pause-resume-same-original-deadline','durable-orphan-action-crash-recovery','durable-game-crash-recovery','clean-recovered-step-game-manifest-byte-parity',
      'independent-native-replay','resealed-orphan-model-id-rejected-by-native-recovery','expired-original-budget-rejected','lost-transport-ack-fails-closed',
      'supervisor-death-reaps-child-and-resumes-native-steps','all-four-roles-and-experiment-admission-boundary'])assert(recovery.checks.includes(name));files[path]=await hashFile(path);
    assert(option('--runtime-verification'),'Exact candidate runtime composition receipt is required');
    const runtimeProofPath=resolve(option('--runtime-verification')),runtimeProof=unseal(await json(runtimeProofPath));
    assert.equal(runtimeProof.status,'PASS_HARD_ANCHOR_GNN_ORDER_RUNTIME_V1');assert.equal(runtimeProof.fixture,false);flags(runtimeProof);
    assert.deepEqual(runtimeProof.candidateIdentity,candidate.candidateIdentity);assert.equal(runtimeProof.algorithmVersion,ALGORITHM);
    assert.equal(runtimeProof.sourceHashesUnchanged,true);assert.deepEqual(runtimeProof.runtimeSourceHashes,sources);files[runtimeProofPath]=await hashFile(runtimeProofPath);
  }
  await mkdir(run,{recursive:false});const frozen=await freeze(run,sources,candidate);
  const protocol={schema:'lifeline-heuristic-strength-protocol-v3',config,tasks:schedule(config),files,implementations:impl,runtimeSourceHashes:sources,frozen,
    candidateIdentity:candidate?.candidateIdentity??null,...FLAGS,seed:null,opening:'Native empty size-5 board, first and last challenger seats.',
    algorithmVersion:ALGORITHM,gateOrigin:'Unchanged four-tier-development-screen-v2; original runtime-pilot-v4 and heuristic-strength-v2 evidence remain immutable.',
    limits:['Hard-anchored GNN root visit ordering is a new algorithm, not a strength-equivalence or causal diagnosis claim.','Only the original 32-game development gate; no formal strength or production admission.','Truncation has null outcome. No restart extends the original absolute deadline.']};
  await immutable(resolve(run,'protocol.json'),seal(protocol));
  await writeFile(resolve(run,'supervised-job.json'),JSON.stringify({schema:'lifeline-supervised-job-v1',command:[process.execPath,SELF,'run','--root',run],cwd:ROOT,run_root:run,
    identity_files:[resolve(run,'protocol.json'),...Object.keys(impl),...Object.keys(files),...Object.keys(frozen).map(name=>resolve(run,'frozen',name))],
    max_wall_seconds:config.maxWallSeconds,worker_wall_seconds:config.workerWallSeconds,stop_grace_seconds:3,poll_ms:200,max_restarts:3,max_no_progress_exits:3})+'\n',{flag:'wx'});
  console.log(JSON.stringify({status:'PREPARED_ISOLATED_HEURISTIC_STRENGTH_V2_NOT_RUN',root:run,tasks:protocol.tasks.length,identity:digest(protocol)}));
}
async function quarantine(run,directory=run){for(const item of await readdir(directory,{withFileTypes:true})){
  if(['frozen','interrupted-writes'].includes(item.name))continue;const path=resolve(directory,item.name);
  if(item.isDirectory())await quarantine(run,path);else if(item.name.endsWith('.tmp')){const destination=inside(run,`interrupted-writes/${Date.now()}-${relative(run,path).replaceAll(/[\\/]/g,'_')}`);
    await mkdir(dirname(destination),{recursive:true});await rename(path,destination);}}}
function initial(runtime,task){const e=new runtime.GameEngine({gridSize:5,playerCount:task.players,rulesVersion:'territory-v2',deferTerritoryUpdates:true});e._isReplayingBatch=true;return e;}
function validateGame(game,task,identity,fixture,candidateIdentity){
  assert.equal(game.schema,'lifeline-heuristic-strength-game-v3');assert.equal(game.identity,identity);assert.deepEqual(game.task,task);flags(game);
  assert.equal(game.unitIdentity,digest({identity,task}));assert.equal(game.terminal,game.finalState.gameOver);assert.equal(game.truncated,!game.terminal);assert.equal(game.actions,game.stepRefs.length);
  for(const role of [task.challenger,task.opponent]){assert.equal(game.models[role].id,expectedModel(role,fixture));if(!fixture&&role==='ultimate')assert.deepEqual(game.models[role].candidateIdentity,candidateIdentity);}
  if(!fixture&&game.models.medium)assert.equal(game.models.medium.lineage,task.players===3?'three-player-search-v4-round12':'hex-player-policy-v1');
  if(!game.terminal){assert.equal(game.outcome,null);assert.equal(game.challengerShare,null);}
}
class ControlStop extends Error{constructor(status){super(status);this.status=status;}}
async function worker(run){
  const release=await lease(run),started=performance.now();let identity,actions=0,completed=0;
  const progress=(status,message=null)=>atomic(resolve(run,'progress.json'),{status,identity,progress_units:actions+completed,actions,completed,message});
  try{
    const protocol=unseal(await json(resolve(run,'protocol.json')));assert.equal(protocol.schema,'lifeline-heuristic-strength-protocol-v3');identity=digest(protocol);flags(protocol);
    assert.deepEqual(protocol.tasks,schedule(protocol.config));assert.equal(protocol.algorithmVersion,ALGORITHM);
    for(const[path,expected]of Object.entries({...protocol.files,...protocol.implementations,...protocol.runtimeSourceHashes}))assert.equal(await hashFile(path),expected,`Heuristic strength input/source drift: ${path}`);
    for(const[name,expected]of Object.entries(protocol.frozen))assert.equal(await hashFile(inside(resolve(run,'frozen'),name)),expected,`Heuristic strength frozen drift: ${name}`);
    assert(process.env.LIFELINE_SUPERVISOR_ATTEMPT,'Independent supervision is required');const budget=unseal(await json(resolve(run,'absolute-budget.json')));
    assert.equal(budget.noResumeBudgetExtension,true);assert.equal(budget.protocolSha256,await hashFile(resolve(run,'protocol.json')));assert.equal(budget.jobSha256,await hashFile(resolve(run,'supervised-job.json')));
    assert(Number.isSafeInteger(budget.originalDeadlineEpochMs)&&Date.now()<budget.originalDeadlineEpochMs,'Original Heuristic strength budget exhausted');
    await quarantine(run);const fixture=protocol.config.recoveryFixture===true;
    for(const task of protocol.tasks){const result=await json(resolve(run,'games',task.id,'result.json'),true),cp=await json(resolve(run,'games',task.id,'checkpoint.json'),true);
      if(result){const game=unseal(result);validateGame(game,task,identity,fixture,protocol.candidateIdentity);actions+=game.actions;completed++;}
      else if(cp){const body=unseal(cp);assert.equal(body.schema,'lifeline-heuristic-strength-checkpoint-v3');assert.equal(body.identity,identity);assert.equal(body.unitIdentity,digest({identity,task}));assert(Number.isInteger(body.count)&&body.count>=0&&body.count<=protocol.config.maxSteps);actions+=body.count;}}
    await progress('RUNNING');const control=async()=>{
      if(Date.now()>=budget.originalDeadlineEpochMs)await writeFile(resolve(run,'STOP'),'Original Heuristic strength deadline reached.\n',{flag:'a'});
      for(const[name,status]of [['STOP','STOPPED'],['PAUSE','PAUSED']])if(await readFile(resolve(run,name)).catch(error=>error.code==='ENOENT'?null:Promise.reject(error)))throw new ControlStop(status);
      if(performance.now()-started>=protocol.config.workerWallSeconds*1000-5000)throw new ControlStop('YIELDED');};
    const crash=async(stage,count)=>{if(fixture&&Number(option(`--crash-after-${stage}`,-1))===count&&!await json(resolve(run,`crashed-${stage}.json`),true)){await atomic(resolve(run,`crashed-${stage}.json`),{count});process.exit(86);}};
    const runtime=await loadRuntime(resolve(run,'frozen/web/web前端'));let adapter,ordinary,model;
    if(!fixture){
      globalThis.fetch=async input=>{const url=new URL(input);url.search='';assert.equal(url.protocol,'file:');const path=fileURLToPath(url),name=relative(resolve(run,'frozen'),path);
        assert(Object.hasOwn(protocol.frozen,name)&&name.replaceAll('\\','/').includes('/assets/research-ai/'),'Fetch outside frozen model whitelist');const bytes=await readFile(path);assert.equal(sha(bytes),protocol.frozen[name]);return new Response(bytes,{status:200});};
      adapter=await import(pathToFileURL(resolve(run,'frozen',RUNTIME_ENTRY)));ordinary=await import(pathToFileURL(resolve(run,'frozen/web/web前端/MultiplayerRuntime.js')));
      const reader=createReader(),packageDoc=await reader.readPath(resolve(run,'frozen/candidate/manifest.json')),spec=packageDoc.models[0];
      const bytes=await readFile(inside(resolve(run,'frozen/candidate'),spec.asset));assert.equal(sha(bytes),protocol.candidateIdentity.assetSha256);
      const {createMultiplayerModel}=await import(pathToFileURL(resolve(run,'frozen/web/web前端/MultiplayerModel.js')));model=createMultiplayerModel(spec,bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));}
    const gameRefs=[];
    for(const task of protocol.tasks){
      await control();const directory=resolve(run,'games',task.id),resultPath=resolve(directory,'result.json'),cpPath=resolve(directory,'checkpoint.json'),unitIdentity=digest({identity,task});
      const prior=await json(resultPath,true);if(prior){const game=unseal(prior);validateGame(game,task,identity,fixture,protocol.candidateIdentity);for(const ref of game.stepRefs){assert.equal(await hashFile(inside(directory,ref.path)),ref.sha256);unseal(await json(inside(directory,ref.path)));}
        gameRefs.push({id:task.id,path:`games/${task.id}/result.json`,sha256:await hashFile(resultPath)});continue;}
      const engine=initial(runtime,task),initialStateSha256=digest(runtime.serializeEngineState(engine));const raw=await json(cpPath,true),cp=raw?unseal(raw):{schema:'lifeline-heuristic-strength-checkpoint-v3',identity,unitIdentity,count:0,stateSha256:initialStateSha256};
      assert.equal(cp.schema,'lifeline-heuristic-strength-checkpoint-v3');assert.equal(cp.identity,identity);assert.equal(cp.unitIdentity,unitIdentity);
      const apply=(step,ordinal)=>{assert.equal(step.schema,'lifeline-heuristic-strength-action-v3');assert.equal(step.identity,identity);assert.equal(step.unitIdentity,unitIdentity);assert.equal(step.taskId,task.id);assert.equal(step.ordinal,ordinal);
        assert.equal(step.beforeStateSha256,digest(runtime.serializeEngineState(engine)));assert(!engine.gameOver);assert.equal(step.actor,engine.currentPlayer);const role=engine.activePlayers[task.seat]===engine.currentPlayer?task.challenger:task.opponent;
        assert.equal(step.role,role);assert.equal(step.modelId,expectedModel(role,fixture));assert.deepEqual(step.candidateIdentity,!fixture&&role==='ultimate'?protocol.candidateIdentity:null);
        assert(Number.isFinite(step.elapsedMs)&&step.elapsedMs>=0);assert((step.point===null?engine.skipTurn():engine.playMove(step.point)).success,'Native action replay rejected');
        assert.equal(step.afterStateSha256,digest(runtime.serializeEngineState(engine)));assert.deepEqual(step.afterState,runtime.serializeEngineState(engine));};
      const stepRefs=[];for(let ordinal=0;ordinal<cp.count;ordinal++){await control();const path=`steps/${String(ordinal).padStart(5,'0')}.json`,step=unseal(await json(resolve(directory,path)));apply(step,ordinal);stepRefs.push({path,sha256:await hashFile(resolve(directory,path))});}
      assert.equal(cp.stateSha256,digest(runtime.serializeEngineState(engine)),'Checkpoint state does not match committed native actions');const agents={};
      for(const role of [task.challenger,task.opponent]){agents[role]=fixture?{modelInfo:{id:expectedModel(role,true)},ai:{getTopMoves:e=>{const point=e.getLegalMoves()[0]?.point??null;return[{type:point===null?'pass':'move',point}];}}}:
        role==='ultimate'?await adapter.loadHardAnchorGnnOrderRuntime(engine,{model,experimentIdentity:identity,candidateIdentity:protocol.candidateIdentity}):await ordinary.loadMultiplayerRuntime(expectedModel(role,false),engine);
        assert.equal(agents[role].modelInfo.id,expectedModel(role,fixture));if(!fixture&&role==='ultimate')assert.deepEqual(agents[role].modelInfo.candidateIdentity,protocol.candidateIdentity);}
      while(!engine.gameOver&&cp.count<protocol.config.maxSteps){await control();const path=`steps/${String(cp.count).padStart(5,'0')}.json`,fullPath=resolve(directory,path),orphan=await json(fullPath,true);let step;
        if(orphan){step=unseal(orphan);apply(step,cp.count);}else{
          const actor=engine.currentPlayer,role=engine.activePlayers[task.seat]===actor?task.challenger:task.opponent,before=runtime.serializeEngineState(engine),start=performance.now();
          // Inference deadline errors are fatal evidence, never a fabricated PASS
          // or a fresh search budget. The supervisor does not retry exit 78.
          const move=requireExplicitMove(agents[role].ai.getTopMoves(engine,actor,1),engine),elapsedMs=fixture?0:performance.now()-start;
          assert.deepEqual(runtime.serializeEngineState(engine),before,'Runtime changed caller state');assert((move.point===null?engine.skipTurn():engine.playMove(move.point)).success,'Runtime selected illegal action');
          const afterState=runtime.serializeEngineState(engine);step={schema:'lifeline-heuristic-strength-action-v3',identity,unitIdentity,taskId:task.id,ordinal:cp.count,actor,role,
            modelId:agents[role].modelInfo.id,candidateIdentity:!fixture&&role==='ultimate'?protocol.candidateIdentity:null,point:move.point,elapsedMs,beforeStateSha256:digest(before),afterStateSha256:digest(afterState),afterState,
            search:fixture?null:structuredClone(agents[role].ai.lastSearch??null)};await immutable(fullPath,seal(step));await crash('actions',actions+1);}
        stepRefs.push({path,sha256:await hashFile(fullPath)});cp.count++;cp.stateSha256=step.afterStateSha256;await atomic(cpPath,seal(cp));actions++;await progress('RUNNING');
        if(fixture&&protocol.config.fixtureActionDelayMs)await new Promise(done=>setTimeout(done,protocol.config.fixtureActionDelayMs));}
      await control();const score=outcome(engine),game={schema:'lifeline-heuristic-strength-game-v3',identity,unitIdentity,task,initialStateSha256,...FLAGS,
        models:Object.fromEntries(Object.entries(agents).map(([role,value])=>[role,value.modelInfo])),stepRefs,actions:cp.count,terminal:engine.gameOver,truncated:!engine.gameOver,
        finalState:runtime.serializeEngineState(engine),outcome:score,challengerShare:score?.shares[engine.activePlayers[task.seat]]??null};
      validateGame(game,task,identity,fixture,protocol.candidateIdentity);await immutable(resultPath,seal(game));await crash('games',completed+1);completed++;
      gameRefs.push({id:task.id,path:`games/${task.id}/result.json`,sha256:await hashFile(resultPath)});await progress('RUNNING');}
    await control();assert.equal(completed,protocol.tasks.length);await immutable(resolve(run,'manifest.json'),seal({schema:'lifeline-heuristic-strength-manifest-v3',
      status:fixture?'COMPLETE_HEURISTIC_STRENGTH_RECOVERY_FIXTURE':'COMPLETE_ISOLATED_HEURISTIC_STRENGTH_GAMES_V3',fixture,...FLAGS,identity,protocolSha256:await hashFile(resolve(run,'protocol.json')),
      candidateIdentity:protocol.candidateIdentity,algorithmVersion:ALGORITHM,actions,completed,gameRefs,boundary:'Operational completion only. Separate native audit applies the unchanged 32-game gate; no production admission.'}));
    await progress('COMPLETE');console.log(JSON.stringify({status:'COMPLETE',actions,completed,fixture}));
  }catch(error){if(error instanceof ControlStop){await progress(error.status);process.exitCode=75;}else{if(identity)await progress('FATAL',`${error.code??error.name}: ${error.message}`).catch(()=>{});throw error;}}finally{await release();}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){const run=resolve(option('--root',''));assert(option('--root'),'Explicit fresh/resume root required');
  try{if(process.argv[2]==='prepare'){assert(option('--config'));await prepare(run,resolve(option('--config')));}else if(process.argv[2]==='run')await worker(run);else throw new Error('Expected prepare or run');}
  catch(error){console.error(error.stack);process.exitCode=error.code==='EADDRINUSE'?76:78;}}
