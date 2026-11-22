// Read-only rule replay and immutable preparation only. Never starts an arena, model, or training.
import { createHash, randomUUID } from 'node:crypto';
import { readFile, mkdir, open, realpath, link, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';
import { GameEngine } from '../../web/web前端/GameEngine.js';
import { serializeEngineState } from '../../web/web前端/AIStateProtocol.js';
import { inspectNativePolicyValueParentEvidence } from '../../web/tools/train-native-policy-value-v1.mjs';
import { sources as arenaSources } from '../../web/tools/run-native-pv-arena-v8.mjs';
import { validateNativeV3Authorization } from '../../web/tools/prepare-native-generation-v4.mjs';
const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../..');
const master=resolve(repo,'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000');
const loop=resolve(master,'generalization-loop-v4-recovery'), configPath=resolve(loop,'config.json');
const originalConfigPath=resolve(master,'generalization-loop-v3/config.json');
const frozenPath=resolve(repo,'working/task/high-level-ai-20261117/FINAL-TRANSFER-v1-20261122-OPENINGS-R2.json');
const protocol=resolve(repo,'working/task/high-level-ai-20261117/FINAL-TRANSFER-v3-20261122-PROTOCOL.md');
const r2Preparer=resolve(repo,'working/tools/prepare-FINAL-TRANSFER-v1-20261122-r2.mjs');
const checkedRunner=resolve(repo,'working/tools/run-FINAL-TRANSFER-v3-20261122-checked.mjs');
const runner=resolve(repo,'web/tools/run-native-pv-arena-v8.mjs'),supervisor=resolve(repo,'web/tools/supervise-ai-experiment-20261122.mjs');
const settings={gridSize:11,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',rootMode:'classic',
 deferTerritoryUpdates:true,protectionRule:'duel-first-unprotected-v1'};
const search={timeLimitMs:10000,searchTimeMs:7500,maxSimulations:1024,maxNodes:2048,maxDepth:16,cPuct:1.4,priorMix:0.05,proofTimeMs:75};
const expectedOld='44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9';
const expectedManifest='2053d529ec424da2a5fccc165cea3b0a34d94537fec5604434dc5c2d1e1ab726';
const sha=x=>createHash('sha256').update(x).digest('hex'),digest=x=>sha(JSON.stringify(x));
const check=(v,m)=>{if(!v)throw Error(m);},hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const norm=x=>process.platform==='win32'?resolve(x).toLowerCase():resolve(x);
const inside=(p,r)=>norm(p).startsWith(norm(r)+sep);
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const fileHash=async p=>sha(await readFile(p));
export async function put(path,value){
 const raw=Buffer.from(JSON.stringify(value,null,2)+'\n');
 try{const old=await readFile(path);check(old.equals(raw),'Existing frozen file differs: '+path);return sha(raw);}
 catch(e){if(e.code!=='ENOENT')throw e;}
 const temp=path+'.'+randomUUID()+'.tmp',h=await open(temp,'wx');
 try{await h.writeFile(raw);await h.sync();await h.close();
  try{await link(temp,path);}catch(e){if(e.code!=='EEXIST')throw e;check((await readFile(path)).equals(raw),'Concurrent frozen file differs: '+path);}
 }finally{await h.close().catch(()=>{});await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
 return sha(raw);}
async function config(){const c=await read(configPath);check(c.schema==='lifeline-native-selfplay-loop-v4'
 &&c.maxGenerations===2&&norm(c.runRoot)===norm(loop)&&c.initialBatches?.length===2&&c.initialBatches[0].sha256===expectedManifest
 &&c.history?.sha256===expectedOld&&c.dataTemplates?.length===2&&c.dev?.openingsByGeneration?.length===2,'Unexpected loop configuration');
 check(await fileHash(c.initialBatches[0].manifestPath)===expectedManifest,'Historical replay changed');
 const receipt=await read(c.recovery?.receipt_path);
 check(await fileHash(c.recovery.receipt_path)===c.recovery.receipt_sha256
  &&receipt.schema==='native-loop-v4-recovery-receipt-v1'&&receipt.status==='REVALIDATED_PREPARED_NOT_TRAINED'
  &&receipt.old_loop_config_sha256===await fileHash(originalConfigPath)
  &&same(receipt.batches,c.initialBatches)&&receipt.deadline_epoch_ms===1795365000000,
  'Continuation does not bind original configuration and replay');
 for(const [p,h] of Object.entries(c.source_pins??{}))check(hex(h)&&await fileHash(p)===h,'Frozen loop source drift: '+p);
 check(Object.keys(c.source_pins??{}).length>=99,'Incomplete loop source closure');return c;}
function getFirstGroups(c,m){const groups=new Map(),add=(a,source)=>{const key=JSON.stringify(a??null),v=groups.get(key)??[];v.push(source);groups.set(key,v)};
 check(m.lineage?.first_action_groups&&Array.isArray(m.records),'Missing first action lineage');
 for(const x of Object.values(m.lineage.first_action_groups))add(x.first_action,'historical-'+x.split);
 for(const [i,t] of c.dataTemplates.entries())for(const x of t.config.openings)add(x.actions[0],`data-${i+1}`);
 for(const [i,t] of c.dev.openingsByGeneration.entries())for(const x of t)add(x.actions[0],`dev-${i+1}`);
 return groups;}
function prefix(first){
 const game=new GameEngine(settings);game._isReplayingBatch=true;const actions=[];
 for(let step=0;step<4;step++){
  const moves=game.getLegalMoves().map(r=>r.point).sort((a,b)=>game._keyToIdx.get(a.join(','))-game._keyToIdx.get(b.join(',')));
  const choice=step===0?first:moves[0];check(choice&&moves.some(p=>same(p,choice)),'Invalid deterministic continuation');
  const actor=game.currentPlayer;check(game.playMove(choice)?.success&&!game.gameOver,'Illegal or terminal prefix');
  actions.push({type:'move',actor,point:[...choice]});
 }
 return {actions,state_sha256:digest(serializeEngineState(game))};
}
async function trajectoryStates(manifestPath, expected, stateSet, pins, firsts=new Set()){
 const raw=await readFile(manifestPath);check(sha(raw)===expected,'Replay manifest drift');const m=JSON.parse(raw);
 check(m.schema==='lifeline-native-policy-value-dataset-v1'&&m.status==='FROZEN_DATA_NOT_TRAINED'&&Array.isArray(m.records),'Invalid frozen replay');
 pins.set(resolve(manifestPath),expected);const seen=new Set();let count=0;
 for(const row of m.records){
  for(const s of row.states??[])if(hex(s.source_state_sha256))stateSet.add(s.source_state_sha256);
  const ref=row.trajectory;check(ref&&typeof ref.path==='string'&&!isAbsolute(ref.path)&&!ref.path.includes('\\')
   &&ref.path.split('/').every(x=>x&&x!=='.'&&x!=='..')&&hex(ref.sha256),'Invalid trajectory reference');
  const p=resolve(dirname(manifestPath),ref.path);check(inside(p,dirname(manifestPath)),'Trajectory escaped replay root');
  if(seen.has(p)){check(pins.get(p)===ref.sha256,'Repeated trajectory hash mismatch');continue;}
  seen.add(p);const bytes=await readFile(p);check(sha(bytes)===ref.sha256,'Trajectory hash mismatch');pins.set(p,ref.sha256);
  const t=JSON.parse(bytes);check(t.schema==='lifeline-native-terminal-trajectory-v1'&&Array.isArray(t.actions)
   &&digest(t.initial_state)===t.initial_state_sha256,'Invalid trajectory');
  if(t.actions.length){const a=t.actions[0];firsts.add(JSON.stringify({type:a.type,actor:a.actor,point:a.point}));}
  stateSet.add(t.initial_state_sha256);let previous=t.initial_state_sha256;
  for(const a of t.actions){check(hex(a.before_sha256)&&hex(a.after_sha256)&&a.before_sha256===previous,'Broken trajectory state chain');
    stateSet.add(a.before_sha256);stateSet.add(a.after_sha256);previous=a.after_sha256;}
  check(!t.result?.final_state_sha256||t.result.final_state_sha256===previous,'Trajectory final state mismatch');count++;
 }
 return {records:m.records.length,trajectories:count};
}
async function candidate(pin){check(pin&&isAbsolute(pin.path??'')&&hex(pin.sha256),'Invalid candidate pin');
 const detail=await inspectNativePolicyValueParentEvidence(resolve(pin.path),pin.sha256,{size:11,testOnly:false});
 check(await fileHash(pin.path)===pin.sha256,'Candidate drift');return {path:resolve(pin.path),sha256:pin.sha256,files:[resolve(pin.path),...detail.files],detail};}
function verifyCycle(envelope){const {integrity,...state}=envelope;check(integrity===digest(state)
 &&state.schema==='lifeline-native-selfplay-cycle-state-v4'&&Number.isInteger(state.completed_generations)
 &&state.completed_generations>=1&&['COMPLETE','PAUSED','STOPPED'].includes(state.status)&&!state.active_job
 &&Array.isArray(state.batches),'Loop must have completed a generation and be quiescent before freezing final replay');return state;}
export function makeBatchConfigs(openings,profiles) {
 check(Array.isArray(openings)&&openings.length===4&&new Set(openings.map(o=>o.id)).size===4
  &&Array.isArray(profiles)&&profiles.length===5,'Expected four openings and five profiles');
 return [0,1].map(batch=>{
  const selected=openings.slice(batch*2,batch*2+2);
  const schedule=selected.flatMap(o=>[1,2,3,4].flatMap(other=>[[0,other],[other,0]].map(([b,w])=>({
   id:`opening-${o.id}-black-${b}-white-${w}`,openingId:o.id,blackProfileIndex:b,whiteProfileIndex:w}))));
  check(schedule.length===16,'Unexpected batch schedule');
  return {schema:'lifeline-baseline-arena-v8-native-evaluation',description:'Frozen transfer evaluation; no admission or publication',
   settings,profiles,timeoutMs:10000,maxPlies:200,openings:selected,schedule};
 });
}
export async function prepare({candidatePath,candidateSha256,receiptPath,useBest=false}){
 const c=await config(),windowRaw=await readFile(c.windowPath),authRaw=await readFile(c.authorizationPath);
 validateNativeV3Authorization({windowRaw,authorizationRaw:authRaw,windowSha256:c.windowSha256,
  authorizationSha256:c.authorizationSha256,start:1795329000000,deadline:1795365000000});
 const frozenRaw=await readFile(frozenPath),frozen=JSON.parse(frozenRaw);
 check(sha(frozenRaw)==='06169fa9df941ad83eacd9083e0272de44fb1297b3ee05903302d10f60b17493'
  &&frozen.schema==='lifeline-final-transfer-openings-v1'&&frozen.preparer_sha256===await fileHash(r2Preparer)
  &&frozen.existing_generator_sha256===await fileHash(frozen.existing_generator_path)
  &&frozen.config_sha256===await fileHash(originalConfigPath)&&frozen.historical_manifest_sha256===expectedManifest
  &&frozen.openings.length===4,'Frozen openings/source/config drift');
 const cyclePath=resolve(loop,'cycle-checkpoint.json'),cycleRaw=await readFile(cyclePath),cycle=verifyCycle(JSON.parse(cycleRaw));
 check(cycle.completed_generations<=2&&cycle.identity===digest({config_sha256:await fileHash(configPath),source_pins:c.source_pins}),
  'Cycle does not belong to frozen V4 configuration');
 if(useBest){check(!candidatePath&&!candidateSha256&&!receiptPath,'Do not mix best checkpoint and explicit candidate');
  candidatePath=cycle.best?.path;candidateSha256=cycle.best?.sha256;receiptPath=resolve(dirname(candidatePath),'fit-receipt.json');}
 else {check(isAbsolute(candidatePath??'')&&hex(candidateSha256)&&isAbsolute(receiptPath??'')
   &&inside(candidatePath,loop)&&norm(receiptPath)===norm(resolve(dirname(candidatePath),'fit-receipt.json')),
   'Explicit frozen fit must belong to this loop and match its fit receipt');}
 if(!useBest){
  let latest=null;
  for(const generation of ['g002','g001']){
   const rp=resolve(loop,generation,'fit/fit-receipt.json');let raw;
   try{raw=await readFile(rp);}catch(e){if(e.code==='ENOENT')continue;throw e;}
   const item=JSON.parse(raw);check(item.schema==='lifeline-native-policy-value-fit-receipt-v1'
    &&item.status==='FIT_COMPLETE_NOT_ADMITTED'&&item.completed_updates===400&&hex(item.candidate_sha256),
    'Latest fit receipt is invalid; do not fall back to an earlier candidate');
   latest={path:resolve(loop,generation,'fit/candidate.json'),sha256:item.candidate_sha256,receipt_path:rp};break;
  }
  check(latest&&norm(candidatePath)===norm(latest.path)&&candidateSha256===latest.sha256&&norm(receiptPath)===norm(latest.receipt_path),
   'Explicit candidate must be the latest completed V4 fit');
 }
 const chosen=await candidate({path:candidatePath,sha256:candidateSha256});
 check(norm(receiptPath)===norm(resolve(dirname(chosen.path),'fit-receipt.json')),'Fit receipt mismatch');
 const receipt=await read(receiptPath);check(receipt.candidate_sha256===candidateSha256&&receipt.status==='FIT_COMPLETE_NOT_ADMITTED','Invalid fit receipt');
 const historical=await candidate(c.history);const states=new Set(),pins=new Map(),actualFirsts=new Set();const batches=[];
 // Include every trajectory in every final loop replay batch and the candidate's actual fit manifest.
 const manifests=new Map(cycle.batches.map(x=>[resolve(x.manifestPath),x.sha256]));
 const fitManifest=chosen.detail.files.find(x=>/manifest\.json$/i.test(x));
 check(fitManifest,'Missing candidate fit manifest');const fitSha=chosen.detail.body.dataset_manifest_sha256;
 if(manifests.has(resolve(fitManifest)))check(manifests.get(resolve(fitManifest))===fitSha,'Fit replay hash mismatch');
 manifests.set(resolve(fitManifest),fitSha);
 for(const [p,h] of manifests){check(hex(h),'Invalid replay hash');batches.push({path:p,sha256:h,...await trajectoryStates(p,h,states,pins,actualFirsts)});}
 const groups=getFirstGroups(c,await read(c.initialBatches[0].manifestPath));
 const hashes=new Set();for(const opening of frozen.openings){const fresh=prefix(opening.actions[0].point);
  check(same(fresh.actions,opening.actions)&&fresh.state_sha256===opening.state_sha256&&!states.has(fresh.state_sha256)
   &&!groups.has(JSON.stringify(opening.actions[0]))&&!actualFirsts.has(JSON.stringify(opening.actions[0]))&&!hashes.has(fresh.state_sha256),'Frozen prefix overlaps replay/groups');hashes.add(fresh.state_sha256);}
 const profile=pin=>({strategy:'native-pv-puct-v1',candidatePath:pin.path,candidateSha256:pin.sha256,testOnly:false,...search});
 const profiles=[profile(chosen),profile(historical),{strategy:'minimax',depth:3,timeLimitMs:7500},
  {strategy:'minimax',depth:4,timeLimitMs:7500},{strategy:'model-free',modelId:'gail-all-sizes',timeLimitMs:2500}];
 const openings=frozen.openings.map(({id,actions})=>({id,actions})),configs=makeBatchConfigs(openings,profiles);
 const allGames=configs.flatMap(x=>x.schedule);
 check(allGames.length===32&&new Set(allGames.map(x=>x.id)).size===32,'Invalid aggregate schedule');
 const sources=await arenaSources(configs[0],{sourceHashes:{}},{sourceHashes:{}}),run=resolve(master,'final-transfer-v3-20261122');
 check(norm(await realpath(master))===norm(master),'Redirected master');
 const paths=new Set([self,r2Preparer,checkedRunner,protocol,configPath,originalConfigPath,c.recovery.receipt_path,frozenPath,cyclePath,c.windowPath,c.authorizationPath,runner,supervisor,
  resolve(repo,'web/tools/supervise-three-player-job-v2.mjs'),...chosen.files,...historical.files,...pins.keys(),...Object.keys(sources),...Object.keys(c.source_pins)]);
 const files={};for(const p of [...paths].sort())files[p]=await fileHash(p);
 check(sha(await readFile(cyclePath))===sha(cycleRaw),'Cycle changed during final preparation');
 validateNativeV3Authorization({windowRaw:await readFile(c.windowPath),authorizationRaw:await readFile(c.authorizationPath),
  windowSha256:c.windowSha256,authorizationSha256:c.authorizationSha256,start:1795329000000,deadline:1795365000000});
 await mkdir(run,{recursive:true});check(norm(await realpath(run))===norm(run),'Redirected final run');
 const batchDefs=[];
 for(let i=0;i<2;i++){
  const id=i===0?'a':'b',batchRoot=resolve(run,`batch-${id}`);await mkdir(batchRoot,{recursive:true});check(norm(await realpath(batchRoot))===norm(batchRoot),'Redirected final batch');
  const configPath=resolve(batchRoot,'config.json'),configSha=await put(configPath,configs[i]);
  batchDefs.push({id,run_root:batchRoot,config_path:configPath,config_sha256:configSha,
   opening_ids:configs[i].openings.map(o=>o.id),planned_games:16});
 }
 const plan={schema:'lifeline-final-transfer-plan-v3',status:'PREPARED_NOT_STARTED',openings_path:frozenPath,openings_sha256:sha(frozenRaw),
  checked_runner_path:checkedRunner,v8_runner_path:runner,cycle_path:cyclePath,
  cycle_sha256:sha(cycleRaw),candidate:{path:chosen.path,sha256:chosen.sha256,receipt_path:receiptPath,
  selection:useBest?'internal-best-checkpoint':'latest-completed-v4-fit'},replay_batches:batches,replay_distinct_states:states.size,
  window_path:c.windowPath,window_sha256:c.windowSha256,authorization_path:c.authorizationPath,authorization_sha256:c.authorizationSha256,
  deadline_epoch_ms:1795365000000,opponents:['44ae','minimax-request-3','minimax-request-4','gail-all-sizes'],
  planned_games:32,batches:batchDefs,source_hashes:files,
  limitations:['Run batch b only after batch a is completed; both share the existing deadline.',
   'Non-natural results are failures, not win/loss labels.','No strength admission or publication.']};
 const planPath=resolve(run,'plan.json'),planSha=await put(planPath,plan),jobs=[];
 for(const batch of batchDefs){const jobPath=resolve(batch.run_root,'job.json');
  const job={schema:'lifeline-supervised-job-v1',run_root:batch.run_root,cwd:repo,
   command:[process.execPath,checkedRunner,'--plan',planPath,'--plan-sha256',planSha,'--batch',batch.id],
   identity_files:[...new Set([...paths,planPath,...batchDefs.map(x=>x.config_path)])].sort(),
   max_wall_seconds:36000,worker_wall_seconds:36000,absolute_deadline_epoch_ms:1795365000000,
   max_restarts:2,max_no_progress_exits:2,poll_ms:1000,stop_grace_seconds:5};
  jobs.push({batch:batch.id,path:jobPath,sha256:await put(jobPath,job)});
 }
 for(const [p,h] of Object.entries(files))check(await fileHash(p)===h,'Source changed during preparation: '+p);
 check(sha(await readFile(planPath))===planSha&&Date.now()<1795365000000,'Plan changed or deadline expired');
 return {status:plan.status,run_root:run,plan_sha256:planSha,candidate_sha256:chosen.sha256,games:32,jobs,
  deadline_epoch_ms:1795365000000,start_batch_a:[process.execPath,supervisor,'--job',jobs[0].path,'--detach'],
  start_batch_b_after_a_complete:[process.execPath,supervisor,'--job',jobs[1].path,'--detach']};
}
if(process.argv[1]&&resolve(process.argv[1])===self){try{
 const a=process.argv.slice(2),get=k=>{const i=a.indexOf(k);return i<0?undefined:a[i+1]};let result;
 if(a.length===1&&a[0]==='--best-checkpoint')result=await prepare({useBest:true});
 else {check(a.length===6&&['--candidate','--candidate-sha256','--receipt'].every(k=>a.filter(x=>x===k).length===1),'Usage: --best-checkpoint | --candidate ABS --candidate-sha256 HEX --receipt ABS');
  result=await prepare({candidatePath:get('--candidate'),candidateSha256:get('--candidate-sha256'),receiptPath:get('--receipt')});}
 console.log(JSON.stringify(result));
}catch(e){console.error(e.stack);process.exitCode=1;}}
