// One frozen, owner-authorized two-generation plan. This entry prepares only; it never starts a job.
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile, realpath } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../../web/web前端/GameEngine.js';
import { serializeEngineState } from '../../web/web前端/AIStateProtocol.js';
import { nativeSelfplayLoopSourcePins } from '../../web/tools/run-native-selfplay-loop-v2.mjs';

const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),self=fileURLToPath(import.meta.url);
const master=resolve(repo,'working/tmp/high-level-ai-20261117/native-pv-followup-10h-1795097873219');
const windowPath=resolve(master,'compute-window.json'),authorizationPath=resolve(master,'owner-training-direction.json');
const windowSha256='1f7d069d9b77fa955ea70903a211fdc4c1145b42f654362a8e1697fd1e2a2111';
const authorizationSha256='e74a3e911664fadc1ec6ef71aba86979fba81d58512f6401e450a8e4c719d644';
const start=1795097873219,deadline=1795133873219,root=resolve(master,'generalization-loop-v2');
const check=(v,m)=>{if(!v)throw Error(m)},sha=x=>createHash('sha256').update(x).digest('hex');
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const hashFile=async path=>sha(await readFile(path));
const baseline=resolve(repo,'working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277');
const pins={best:{path:resolve(baseline,'round-2/joint/candidate.json'),sha256:'d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15'},
 history:{path:resolve(repo,'working/tmp/high-level-ai-20261117/native-pv-g11-pilot-1794989376574/fit/candidate.json'),sha256:'44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9'},
 recent:{path:resolve(baseline,'defense-quality-pilot-1/g001/fit/candidate.json'),sha256:'b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637'}};
const manifestPath=resolve(baseline,'round-2/dataset/manifest.json'),manifestSha='2053d529ec424da2a5fccc165cea3b0a34d94537fec5604434dc5c2d1e1ab726';
const settings={gridSize:11,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',rootMode:'classic',deferTerritoryUpdates:true,protectionRule:'duel-first-unprotected-v1'};
const search={timeLimitMs:10000,searchTimeMs:7500,maxSimulations:1024,maxNodes:2048,maxDepth:16,cPuct:1.4,priorMix:0.05,proofTimeMs:75};
const profile=p=>({strategy:'native-pv-puct-v1',candidatePath:p.path,candidateSha256:p.sha256,testOnly:false,...search});
const choose=(seed,generation,slot,attempt,step,n)=>Number(BigInt('0x'+sha(`lifeline-generalization-v2\0${seed}\0${generation}\0${slot}\0${attempt}\0${step}`))%BigInt(n));
function openings(seed,generation,groups,excludedStates,excludedSequences){
 const result=[];
 for(let slot=0;slot<7;slot++){
  let accepted;
  for(let attempt=0;attempt<256;attempt++){
   check(Date.now()<deadline-900000,'Insufficient window while generating openings');
   const g=new GameEngine(settings);g._isReplayingBatch=true;const actions=[];let terminal=false;
   for(let step=0;step<4;step++){
    const legal=g.getLegalMoves().map(m=>({type:'move',actor:g.currentPlayer,point:[...m.point]}));
    legal.push({type:'pass',actor:g.currentPlayer,point:null});
    const pool=slot<3?groups.train:slot<5?groups.validation:groups.dev;
    const first=slot<3?pool[(generation*3+slot)%pool.length]:slot<5?pool[(slot-3)%pool.length]:pool[slot-5];
    const a=step===0?first:legal[choose(seed,generation,slot,attempt,step,legal.length)];
    check(legal.some(x=>JSON.stringify(x)===JSON.stringify(a)),'Reserved opening first action is not legal');
    const r=a.type==='pass'?g.skipTurn():g.playMove(a.point);check(r?.success,'Generated illegal opening');
    actions.push(a);if(g.gameOver){terminal=true;break}
   }
   if(terminal)continue;
   const stateHash=sha(JSON.stringify(serializeEngineState(g))),sequence=JSON.stringify(actions);
   if(excludedStates.has(stateHash)||excludedSequences.has(sequence))continue;
   excludedStates.add(stateHash);excludedSequences.add(sequence);
   accepted={id:`g${generation}-${slot<3?'train':slot<5?'val':'dev'}-${slot+1}`,actions};break;
  }
  check(accepted,'Unable to generate distinct predeclared opening');result.push(accepted);
 }
 return {data:[{id:`g${generation}-canonical`,actions:[]},...result.slice(0,5)],dev:result.slice(5)};
}
export function buildOpeningPlan(prior){
 const historical=prior.lineage?.first_action_groups;
 check(historical&&typeof historical==='object'&&Array.isArray(prior.records),'Missing prior split groups or records');
 const map=new Map();
 for(const g of Object.values(historical)){
  check(['train','validation'].includes(g.split),'Invalid prior split group');
  const key=JSON.stringify(g.first_action??null);check(!map.has(key)||map.get(key)===g.split,'Prior first action crosses splits');map.set(key,g.split);
 }
 check(map.get('null')==='train','Canonical group must stay in train');
 const initial=new GameEngine(settings),legal=initial.getLegalMoves().map(m=>({type:'move',actor:initial.currentPlayer,point:[...m.point]}));
 legal.push({type:'pass',actor:initial.currentPlayer,point:null});
 const grouped=split=>legal.filter(a=>map.get(JSON.stringify(a))===split);
 const train=grouped('train'),validation=grouped('validation'),available=legal.filter(a=>!map.has(JSON.stringify(a)));
 check(train.length>=1&&validation.length>=1&&available.length>=2,'Insufficient split-safe opening first actions');
 const dev=[];for(let i=0;i<2;i++)dev.push(available.splice(choose(20261124,0,i,0,0,available.length),1)[0]);
 const groups={train,validation,dev},excludedStates=new Set(prior.records.flatMap(r=>(r.states??[])
  .map(s=>s.source_state_sha256).filter(h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h)))),excludedSequences=new Set();
 const generations=[1,2].map(i=>openings(20261124,i,groups,excludedStates,excludedSequences));
 return {generations,legalFirstActions:legal.length,historicalFirstGroups:train.length+validation.length,
  trainFirstGroups:train.length,validationFirstGroups:validation.length,reservedDevFirstActions:dev};
}
export function dataTemplate(items,generation){
 const profiles=[profile(pins.best),profile(pins.best),{strategy:'minimax',depth:3,timeLimitMs:7500},profile(pins.history),profile(pins.recent)];
 const schedule=[];
 for(const [i,o] of items.entries()){
  for(const [b,w] of [[0,1],[1,0],[0,2+i%3],[2+i%3,0]])
   schedule.push({id:`opening-${o.id}-black-${b}-white-${w}`,openingId:o.id,blackProfileIndex:b,whiteProfileIndex:w});
 }
 const splits=Object.fromEntries(items.map((o,i)=>[o.id,i<4?'train':'validation']));
 return {config:{schema:'lifeline-baseline-arena-v8-native-selfplay',description:`Generalization data g${generation}; no product admission`,settings,
  profiles,timeoutMs:10000,maxPlies:200,dataPolicy:{selection:'root-visits-temperature-1',seed:20261124+generation-1},openings:items,schedule},
  splitMap:{schema:'lifeline-arena-opening-split-v1',splits}};
}
function verifyOpeningPlan(prior,plan,templates){
 const groups=new Map(Object.values(prior.lineage.first_action_groups).map(g=>[JSON.stringify(g.first_action??null),g.split]));
 const dataFirst=new Set(),devFirst=new Set(),sequences=new Set(),states=new Set();
 const priorStates=new Set(prior.records.flatMap(r=>(r.states??[]).map(s=>s.source_state_sha256)));
 for(const [i,g] of plan.generations.entries()){
  const template=templates[i];check(template.config.schedule.length===24&&g.data.length===6&&g.dev.length===2,'Incorrect scheduled game counts');
  for(const opening of g.data){
   const first=JSON.stringify(opening.actions[0]??null);dataFirst.add(first);
   check(groups.get(first)===template.splitMap.splits[opening.id],'Data opening first-action split drift');
  }
  const pair=g.dev.map(o=>JSON.stringify(o.actions[0]));
  check(pair[0]!==pair[1]&&pair.every(first=>!groups.has(first)),'Development first-action group overlaps history');
  pair.forEach(first=>devFirst.add(first));
  for(const opening of [...g.data.slice(1),...g.dev]){
   const sequence=JSON.stringify(opening.actions);check(opening.actions.length===4&&!sequences.has(sequence),'Duplicate four-action sequence');sequences.add(sequence);
   const game=new GameEngine(settings);game._isReplayingBatch=true;
   for(const a of opening.actions){check(a.actor===game.currentPlayer,'Opening actor drift');const result=a.type==='pass'?game.skipTurn():game.playMove(a.point);
    check(result?.success&&!game.gameOver,'Invalid generated opening');}
   const hash=sha(JSON.stringify(serializeEngineState(game)));check(!states.has(hash)&&!priorStates.has(hash),'Duplicate or previously recorded target state');states.add(hash);
  }
 }
 check([...devFirst].every(first=>!dataFirst.has(first))&&sequences.size===14&&states.size===14,'Development/data opening isolation failed');
}
async function main(){
 check(process.argv.length===3&&['--prepare','--check-prefixes'].includes(process.argv[2]),'Usage: --prepare | --check-prefixes (neither launches)');
 check(await hashFile(windowPath)===windowSha256&&await hashFile(authorizationPath)===authorizationSha256,'Window or training direction changed');
 const window=await read(windowPath),authorization=await read(authorizationPath);
 check(window.schema==='lifeline-authorized-compute-window-v1'&&window.start_epoch_ms===start&&window.deadline_epoch_ms===deadline
  &&authorization.schema==='lifeline-owner-training-direction-v1'&&authorization.parent_window_sha256===windowSha256
  &&authorization.master_start_epoch_ms===start&&authorization.absolute_deadline_epoch_ms===deadline&&authorization.training_allowed===true
  &&authorization.publication_allowed===false&&authorization.paid_compute_allowed===false&&Date.now()>=start&&Date.now()<deadline-900000,'Invalid authorization or remaining time');
 check(await hashFile(manifestPath)===manifestSha,'Prior replay drift');
 for(const p of Object.values(pins))check(await hashFile(p.path)===p.sha256,'Candidate drift');
 const prior=await read(manifestPath),openingPlan=buildOpeningPlan(prior),generations=openingPlan.generations;
 const dataTemplates=generations.map((g,i)=>dataTemplate(g.data,i+1));
 verifyOpeningPlan(prior,openingPlan,dataTemplates);
 if(process.argv[2]==='--check-prefixes'){
  console.log(JSON.stringify({status:'PASS_NATIVE_PREFIXES_NO_SEARCH',legal_first_actions:openingPlan.legalFirstActions,
   historical_first_groups:openingPlan.historicalFirstGroups,train_groups:openingPlan.trainFirstGroups,
   validation_groups:openingPlan.validationFirstGroups,generations:generations.length,
   data_games:dataTemplates.map(x=>x.config.schedule.length),development_games:[12,12]}));return;
 }
 const config={schema:'lifeline-native-selfplay-loop-v2',runRoot:root,windowPath,windowSha256,authorizationPath,authorizationSha256,
  maxGenerations:2,dataSeed:20261124,...pins,initialBatches:[{id:'round2',manifestPath,sha256:manifestSha}],
  replay:{maxBatches:3,maxGames:78},fit:{python:'C:/Users/zcz/anaconda3/envs/rl310/python.exe',mode:'joint',updates:400,seed:20261124,batchSize:32,learningRate:0.0001},
  dataTemplates,dev:{search,opponentTimeMs:7500,openingsByGeneration:generations.map(g=>g.dev),
   selection:{minimumScore:8,minimumIncumbentScore:2.5,minimumM3Score:2,minimumHistoryScore:2}}};
 config.source_pins=await nativeSelfplayLoopSourcePins(config);
 check(Date.now()<deadline-900000,'Insufficient window before output');
 check((await realpath(master)).toLowerCase()===master.toLowerCase(),'Redirected master');await mkdir(root);
 const configPath=resolve(root,'config.json'),raw=Buffer.from(JSON.stringify(config,null,2)+'\n');await writeFile(configPath,raw,{flag:'wx'});const configHash=sha(raw);
 const supervisor=resolve(repo,'web/tools/supervise-ai-experiment-20261117.mjs'),loop=resolve(repo,'web/tools/run-native-selfplay-loop-v2.mjs');
 const protocol=resolve(repo,'working/task/high-level-ai-20261117/PERSISTENT-INFERENCE-V2-FOLLOWUP-10H-20261119.md');
 const loopProtocol=resolve(repo,'working/task/high-level-ai-20261117/NATIVE-PV-GENERALIZATION-LOOP-V2-PROTOCOL-20261119.md');
 const loginGuard=resolve(repo,'working/tools/resume-native-pv-generalization-login-20261119.ps1');
 const identity=[self,supervisor,loop,configPath,windowPath,authorizationPath,protocol,loopProtocol,loginGuard,manifestPath,...Object.values(pins).map(p=>p.path),...Object.keys(config.source_pins)];
 for(const p of identity)await readFile(p);
 const job={schema:'lifeline-supervised-job-v1',run_root:root,cwd:repo,command:[process.execPath,loop,'--config',configPath,'--config-sha256',configHash],
  identity_files:[...new Set(identity)].sort(),max_wall_seconds:36000,worker_wall_seconds:36000,absolute_deadline_epoch_ms:deadline,
  max_restarts:2,max_no_progress_exits:2,poll_ms:1000,stop_grace_seconds:5};
 const jobPath=resolve(root,'job.json'),jobRaw=Buffer.from(JSON.stringify(job,null,2)+'\n');await writeFile(jobPath,jobRaw,{flag:'wx'});
 console.log(JSON.stringify({status:'PREPARED_NOT_STARTED',root,config_sha256:configHash,job_sha256:sha(jobRaw),
  data_games_per_generation:24,dev_games_per_generation:12,generations:2,deadline_epoch_ms:deadline,
  start_command:[process.execPath,supervisor,'--job',jobPath,'--detach']}));
}
if(process.argv[1]&&resolve(process.argv[1])===self){try{await main()}catch(e){console.error(e.message);process.exitCode=1}}
