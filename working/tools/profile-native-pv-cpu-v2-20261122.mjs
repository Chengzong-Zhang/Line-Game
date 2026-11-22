// One-shot, CPU-only sampling of an existing native search. Preparation/check do not score or search.
// Raw .cpuprofile remains local. The caller, not this file, decides whether to run the one authorized request.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { dirname, resolve, isAbsolute, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GameEngine } from '../../web/web前端/GameEngine.js';
import { serializeEngineState } from '../../web/web前端/AIStateProtocol.js';
import { sources as arenaSources } from '../../web/tools/run-native-pv-arena-v8.mjs';
import { inspectNativePolicyValueParentEvidence } from '../../web/tools/train-native-policy-value-v1.mjs';
const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../..');
const master=resolve(repo,'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000');
const dev=resolve(master,'generalization-loop-v4-recovery/g001/dev');
const output=resolve(repo,'working/tmp/high-level-ai-20261117/native-pv-cpu-profile-8a-20261122-v2');
const expectedCandidate='8a20937fc2ef0a916e6d17e57af55eb5040aa8e4a5d2155baea8a0cc3c992567';
const gameId='opening-g1-dev-6-black-0-white-1',decisionIndex=12;
const expectedState='f3ce37556cdab2520e0dc2ae050037bfb930a9a908141fadf0130e9ad27b6549';
const deadline=1795365000000;
const sha=x=>createHash('sha256').update(x).digest('hex'),digest=x=>sha(JSON.stringify(x));
const check=(x,m)=>{if(!x)throw Error(m)},hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const readJson=async p=>JSON.parse(await readFile(p,'utf8'));
function unseal(v){const {integrity,...body}=v;check(hex(integrity)&&digest(body)===integrity,'Corrupt dev checkpoint');return body;}
async function writeNew(p,obj){await writeFile(p,JSON.stringify(obj,null,2)+'\n',{flag:'wx'});}
function replay(config,cp){
 const game=cp.games.find(g=>g.id===gameId);check(game?.result?.status==='terminal'&&game.actions.length>decisionIndex,'Expected completed dev game');
 const schedule=config.schedule.find(g=>g.id===gameId);check(schedule&&schedule.blackProfileIndex===0,'Unexpected dev schedule');
 const e=new GameEngine(config.settings);e._isReplayingBatch=true;
 const replayOne=a=>{check(a.actor===e.currentPlayer&&!e.gameOver&&digest(serializeEngineState(e))===a.before,'Native replay before mismatch');
  const r=a.type==='move'?e.playMove(a.point):a.type==='pass'?e.skipTurn():null;
  check(r?.success&&digest(serializeEngineState(e))===a.after,'Native replay after mismatch');};
 for(const a of game.opening.steps)replayOne(a);
 check(digest(serializeEngineState(e))===game.opening.stateHash,'Opening replay mismatch');
 for(const a of game.actions.slice(0,decisionIndex))replayOne(a);
 const state=serializeEngineState(e),target=game.actions[decisionIndex];
 check(target.profileIndex===0&&target.actor===state.currentPlayer&&target.before===expectedState
  &&digest(state)===expectedState&&target.transport?.candidateSha256===expectedCandidate,'Target state or model mismatch');
 return {state,original:{game_id:gameId,post_opening_action_index:decisionIndex,actor:target.actor,
  state_sha256:expectedState,recorded_search_simulations:target.workerEvidence.search.budget.simulations,
  recorded_search_ms:target.transport.timings.searchMs,recorded_request_ms:target.transport.timings.sessionRequestMs,
  recorded_action:target.point,result:game.result}};
}
export function summarizeProfile(profile){
 check(profile&&Array.isArray(profile.nodes)&&Array.isArray(profile.samples)&&Array.isArray(profile.timeDeltas)
  &&profile.samples.length===profile.timeDeltas.length,'Invalid CPU profile');
 const nodes=new Map(profile.nodes.map(n=>[n.id,n])),parent=new Map();
 for(const node of profile.nodes)for(const child of node.children??[])parent.set(child,node.id);
 const categories={inference:0,native_rules_territory:0,clone_history_hash:0,root_terminal_proof:0,gc:0,other:0},functions=new Map();
 for(let i=0;i<profile.samples.length;i++){
  const us=profile.timeDeltas[i];check(Number.isFinite(us)&&us>=0,'Invalid CPU sample delta');
  let id=profile.samples[i],stack=[];while(id&&nodes.has(id)){const n=nodes.get(id);stack.push(n.callFrame??{});id=parent.get(id);}
  const leaf=stack[0]??{}, all=stack.map(f=>`${f.functionName??''} ${f.url??''}`).join('\n');
  let category='other';
  if((leaf.functionName??'')==='(garbage collector)')category='gc';
  else if(/native-terminal-root-proof-v1\.mjs|proveNativeTerminalRoots/.test(all))category='root_terminal_proof';
  else if(/native-policy-value-trained-inference-v2\.mjs/.test(all))category='inference';
  else if(/cloneEngine|_captureReplayState|_restoreReplayState|serializeEngineState|_computeStateHash|\bdigest\b/.test(all))category='clone_history_hash';
  else if(/GameEngine\.js|MultiplayerSearch\.js|defensive-neural-encoder-v1\.mjs|native-policy-value-search-evaluator-v1\.mjs/.test(all))category='native_rules_territory';
  categories[category]+=us;
  const key=`${leaf.functionName||'(anonymous)'}|${leaf.url||'(native)'}:${(leaf.lineNumber??-1)+1}`;
  functions.set(key,(functions.get(key)??0)+us);
 }
 const total=Object.values(categories).reduce((a,b)=>a+b,0);
 return {sample_count:profile.samples.length,sampled_ms:total/1000,categories:Object.fromEntries(Object.entries(categories)
  .map(([k,v])=>[k,{sampled_ms:v/1000,fraction:total?v/total:null}])),
  top_self_functions:[...functions].sort((a,b)=>b[1]-a[1]).slice(0,30).map(([name,us])=>({name,sampled_ms:us/1000})),
  attribution:'exclusive sample buckets, priority GC > root proof > inference > clone/history > native > other; root proof excludes inline leaf-PASS probing; stacks/JIT/builtins can blur attribution; samples are estimates, not additive instrumented wall-time.'};
}
async function prepare(){
 const configPath=resolve(dev,'config.json'),checkpointPath=resolve(dev,'checkpoint.json');
 const [configRaw,cpRaw]=await Promise.all([readFile(configPath),readFile(checkpointPath)]),config=JSON.parse(configRaw),cp=unseal(JSON.parse(cpRaw));
 check(config.schema==='lifeline-baseline-arena-v8-native-evaluation'&&config.profiles[0]?.candidateSha256===expectedCandidate,'Wrong dev config/model');
 const profile=config.profiles[0],search={timeLimitMs:10000,searchTimeMs:7500,maxSimulations:1024,maxNodes:2048,maxDepth:16,cPuct:1.4,priorMix:0.05,proofTimeMs:75};
 check(Object.entries(search).every(([k,v])=>profile[k]===v)&&profile.testOnly===false,'Wrong frozen search budget');
 const selected=await inspectNativePolicyValueParentEvidence(profile.candidatePath,expectedCandidate,{size:11,testOnly:false});
 const {state,original}=replay(config,cp);
 const runtime=await arenaSources(config,{sourceHashes:{}},{sourceHashes:{}}),files={...runtime};
 for(const p of [self,profile.candidatePath,...selected.files,configPath,resolve(master,'compute-window.json'),resolve(master,'owner-training-direction.json')])files[p]=sha(await readFile(p));
 check(files[profile.candidatePath]===expectedCandidate,'Candidate bytes changed');
 await mkdir(output);const inputPath=resolve(output,'input.json'),snapshotPath=resolve(output,'dev-checkpoint-snapshot.json');
 await writeFile(snapshotPath,cpRaw,{flag:'wx'});await writeNew(inputPath,{schema:'lifeline-native-pv-cpu-profile-input-v1',state,original});
 const plan={schema:'lifeline-native-pv-cpu-profile-plan-v1',status:'PREPARED_NOT_RUN',run_root:output,
  source_config_path:configPath,source_config_sha256:sha(configRaw),checkpoint_snapshot_path:snapshotPath,checkpoint_snapshot_sha256:sha(cpRaw),
  input_path:inputPath,input_sha256:sha(await readFile(inputPath)),state_sha256:expectedState,actor:state.currentPlayer,
  candidate_path:profile.candidatePath,candidate_sha256:expectedCandidate,candidate_identity:selected.body.identity,
  source_hashes:files,search,external_hard_timeout_ms:10000,deadline_epoch_ms:deadline,
  limitations:['One known development position, not representative throughput or strength.',
   'One cold isolated process uses the same V2 evaluator and V1 search, not a persistent arena session.',
   'Sampling can perturb timings and timed searches can complete a different number of simulations.']};
 const planPath=resolve(output,'plan.json');await writeNew(planPath,plan);const planSha=sha(await readFile(planPath));
 await writeNew(resolve(output,'prepare-receipt.json'),{status:'PREPARED_NOT_RUN',plan_sha256:planSha,
  model_inference_executed:false,search_executed:false,source_checkpoint_sha256:sha(cpRaw),
  pending_command:[process.execPath,self,'--run','--plan',planPath,'--plan-sha256',planSha]});
 return {status:'PREPARED_NOT_RUN',plan:planPath,plan_sha256:planSha,state_sha256:expectedState,
  original,model_inference_executed:false,search_executed:false};
}
async function validate(planPath,expected,{requireWindow=false}={}){
 check(isAbsolute(planPath??'')&&hex(expected),'Explicit plan path/hash required');const raw=await readFile(planPath);check(sha(raw)===expected,'Plan bytes changed');
 const p=JSON.parse(raw);check(p.schema==='lifeline-native-pv-cpu-profile-plan-v1'&&p.status==='PREPARED_NOT_RUN'
  &&p.run_root===output&&p.input_path===resolve(output,'input.json')&&p.checkpoint_snapshot_path===resolve(output,'dev-checkpoint-snapshot.json')
  &&p.candidate_sha256===expectedCandidate&&p.state_sha256===expectedState&&p.deadline_epoch_ms===deadline&&p.external_hard_timeout_ms===10000,
  'Invalid immutable profile plan');
 const exp={timeLimitMs:10000,searchTimeMs:7500,maxSimulations:1024,maxNodes:2048,maxDepth:16,cPuct:1.4,priorMix:0.05,proofTimeMs:75};
 check(JSON.stringify(p.search)===JSON.stringify(exp),'Search parameters drifted');
 for(const [path,h] of Object.entries(p.source_hashes)){check(isAbsolute(path)&&hex(h)&&sha(await readFile(path))===h,'Source drift: '+path);}
 check(p.source_hashes[self]===sha(await readFile(self))&&p.source_hashes[p.candidate_path]===expectedCandidate,'Missing fixed source/model pin');
 const inputRaw=await readFile(p.input_path),cpRaw=await readFile(p.checkpoint_snapshot_path);
 check(sha(inputRaw)===p.input_sha256&&sha(cpRaw)===p.checkpoint_snapshot_sha256,'Input/snapshot drift');
 const config=await readJson(p.source_config_path),original=replay(config,unseal(JSON.parse(cpRaw))),input=JSON.parse(inputRaw);
 check(digest(input.state)===expectedState&&JSON.stringify(input.state)===JSON.stringify(original.state)
  &&input.original.state_sha256===expectedState&&input.state.currentPlayer===p.actor,'State reconstruction mismatch');
 if(requireWindow){const window=await readJson(resolve(master,'compute-window.json')),auth=await readJson(resolve(master,'owner-training-direction.json'));
  check(window.schema==='lifeline-authorized-compute-window-v1'&&window.deadline_epoch_ms===deadline
   &&auth.schema==='lifeline-owner-training-direction-v1'&&auth.parent_window_sha256===p.source_hashes[resolve(master,'compute-window.json')]
   &&auth.absolute_deadline_epoch_ms===deadline&&auth.training_allowed===true&&Date.now()>=window.start_epoch_ms
   &&Date.now()+10000<deadline,'Invalid/expired window or insufficient time');}
 return {plan:p,input};
}
const post=(session,method,params={})=>new Promise((yes,no)=>session.post(method,params,(e,r)=>e?no(e):yes(r)));
async function child(planPath,planSha){
 const token=process.env.LIFELINE_CPU_PROFILE_TOKEN,attempt=await readJson(resolve(output,'attempt.json'));
 check(typeof token==='string'&&token.length===64&&attempt.token_sha256===sha(token)&&attempt.plan_sha256===planSha
  &&Date.now()<attempt.hard_deadline_epoch_ms,'Unauthorized or expired one-shot child');
 const {plan,input}=await validate(planPath,planSha,{requireWindow:true});
 // Model and scoring modules load only inside the one-request child.
 const [{Session},{engineFromTrainingState},{parsePythonCandidateEnvelope},{createPinnedTrainedNativePolicyValueReferenceV2},
  {createNativePolicyValueSearchEvaluator},{searchNativePolicyValue}] = await Promise.all([
   import('node:inspector'),import('../../web/tools/defensive-training-data-v1.mjs'),import('../../web/tools/python-candidate-envelope-v1.mjs'),
   import('../../web/tools/native-policy-value-trained-inference-v2.mjs'),import('../../web/tools/native-policy-value-search-evaluator-v1.mjs'),
   import('../../web/tools/native-policy-value-search-v1.mjs')]);
 const raw=new Uint8Array(await readFile(plan.candidate_path)),envelope=parsePythonCandidateEnvelope(raw,plan.candidate_sha256);
 const ref=await createPinnedTrainedNativePolicyValueReferenceV2(raw,plan.candidate_sha256);
 check(ref.metadata.identity===plan.candidate_identity&&envelope.body.identity===plan.candidate_identity&&ref.metadata.test_only===false,'Candidate metadata mismatch');
 const engine=engineFromTrainingState(input.state);check(digest(serializeEngineState(engine))===plan.state_sha256,'Worker state mismatch');
 const evaluator=createNativePolicyValueSearchEvaluator(ref,{testOnly:false});
 const session=new Session();session.connect();await post(session,'Profiler.enable');await post(session,'Profiler.setSamplingInterval',{interval:1000});
 check(Date.now()+7600<attempt.hard_deadline_epoch_ms&&Date.now()+7600<deadline,'Insufficient hard-window for unchanged search');
 await post(session,'Profiler.start');const start=performance.now();let result,prof,searchEnd;
 try{
  const s=plan.search;result=searchNativePolicyValue(engine,evaluator,{testOnly:false,timeMs:s.searchTimeMs,maxSimulations:s.maxSimulations,
   maxNodes:s.maxNodes,maxDepth:s.maxDepth,proofTimeMs:s.proofTimeMs,cPuct:s.cPuct,priorMix:s.priorMix,
   forceRootCoverage:true,proveLeafPassWins:true});
  searchEnd=performance.now();
  prof=(await post(session,'Profiler.stop')).profile;
 }finally{session.disconnect();}
 check(digest(serializeEngineState(engine))===plan.state_sha256,'Search changed source state');
 const analysis=summarizeProfile(prof),profilePath=resolve(output,'search.cpuprofile'),profileBytes=Buffer.from(JSON.stringify(prof));
 await writeFile(profilePath,profileBytes,{flag:'wx'});
 await writeNew(resolve(output,'profile-summary.json'),{schema:'lifeline-native-pv-cpu-profile-summary-v1',status:'PROFILED_ONE_SEARCH',
  plan_sha256:planSha,profile_sha256:sha(profileBytes),state_sha256:plan.state_sha256,candidate_sha256:plan.candidate_sha256,
  search_budget:plan.search,search_wall_ms:searchEnd-start,simulations:result.budget.simulations,
  search_elapsed_ms:result.budget.elapsedMs,search_internal_timed_out:result.budget.timedOut,selected_action:result.selected_action,
  policy_mask:false,training_label:false,analysis});
}
async function run(planPath,planSha){
 await validate(planPath,planSha,{requireWindow:true});const token=randomBytes(32).toString('hex'),started=Date.now();
 await writeNew(resolve(output,'attempt.json'),{schema:'lifeline-native-pv-cpu-profile-attempt-v1',plan_sha256:planSha,
  token_sha256:sha(token),started_epoch_ms:started,hard_deadline_epoch_ms:started+10000});
 const worker=spawn(process.execPath,[self,'--child','--plan',planPath,'--plan-sha256',planSha],
  {cwd:repo,windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,LIFELINE_CPU_PROFILE_TOKEN:token}});
 let stdout='',stderr='',timedOut=false;worker.stdout.on('data',b=>{stdout+=b});worker.stderr.on('data',b=>{stderr+=b});
 const timer=setTimeout(()=>{timedOut=true;worker.kill('SIGKILL')},Math.max(0,started+10000-Date.now()));
 let result;try{result=await new Promise((ok,no)=>{worker.once('error',no);worker.once('close',(code,signal)=>ok({code,signal}));});}
 finally{clearTimeout(timer);}
 const receipt={schema:'lifeline-native-pv-cpu-profile-receipt-v1',plan_sha256:planSha,
  status:timedOut?'HARD_TIMEOUT_NO_AUTOMATIC_RETRY':result.code===0?'COMPLETE_ONE_PROFILE':'FAILED_NO_AUTOMATIC_RETRY',
  started_epoch_ms:started,ended_epoch_ms:Date.now(),external_timeout_ms:10000,exit_code:result.code,signal:result.signal,
  stderr:stderr.slice(0,3000),stdout:stdout.slice(0,1000)};
 await writeNew(resolve(output,'run-receipt.json'),receipt);return receipt;
}
if(process.argv[1]&&resolve(process.argv[1])===self){try{
 const a=process.argv.slice(2);if(a.length===1&&a[0]==='--prepare')console.log(JSON.stringify(await prepare()));
 else {check(a.length===5&&['--check','--run','--child'].includes(a[0])&&a[1]==='--plan'&&a[3]==='--plan-sha256','Invalid usage');
  const plan=resolve(a[2]),hash=a[4];if(a[0]==='--check'){await validate(plan,hash);console.log(JSON.stringify({status:'CHECK_OK_NO_INFERENCE'}));}
  else if(a[0]==='--run')console.log(JSON.stringify(await run(plan,hash)));else await child(plan,hash);}
}catch(e){console.error(e.stack);process.exitCode=1;}}
