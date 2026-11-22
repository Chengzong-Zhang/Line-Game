// Read-only rule replay and immutable preparation only. Never starts an arena, model, or training.
import { createHash } from 'node:crypto';
import { readFile, mkdir, open, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';
import { GameEngine } from '../../web/web前端/GameEngine.js';
import { serializeEngineState } from '../../web/web前端/AIStateProtocol.js';
import { selectRound2Openings } from '../../web/tools/prepare-native-search-round-v2.mjs';
import { inspectNativePolicyValueParentEvidence } from '../../web/tools/train-native-policy-value-v1.mjs';
import { sources as arenaSources } from '../../web/tools/run-native-pv-arena-v8.mjs';
import { validateNativeV3Authorization } from '../../web/tools/prepare-native-generation-v3.mjs';
const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../..');
const master=resolve(repo,'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000');
const loop=resolve(master,'generalization-loop-v3'), configPath=resolve(loop,'config.json');
const frozenPath=resolve(repo,'working/task/high-level-ai-20261117/FINAL-TRANSFER-v1-20261122-OPENINGS-R2.json');
const protocol=resolve(repo,'working/task/high-level-ai-20261117/FINAL-TRANSFER-v1-20261122-PROTOCOL.md');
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
async function put(path,value){const raw=Buffer.from(JSON.stringify(value,null,2)+'\n'),h=await open(path,'wx');
 try{await h.writeFile(raw);await h.sync();}finally{await h.close()}return sha(raw);}
async function config(){const c=await read(configPath);check(c.schema==='lifeline-native-selfplay-loop-v3'
 &&c.initialBatches?.length===1&&c.initialBatches[0].sha256===expectedManifest
 &&c.history?.sha256===expectedOld&&c.dataTemplates?.length===2&&c.dev?.openingsByGeneration?.length===2,'Unexpected loop configuration');
 check(await fileHash(c.initialBatches[0].manifestPath)===expectedManifest,'Historical replay changed');return c;}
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
export async function freeze(){
 const c=await config(),m=await read(c.initialBatches[0].manifestPath),groups=getFirstGroups(c,m);
 const reference=selectRound2Openings();
 for(const e of reference.evaluation){const actual=prefix(e.actions[0].point);
  check(same(actual.actions,e.actions)&&actual.state_sha256===e.state_sha256,'Existing deterministic generator parity failed');}
 const replayStates=new Set(),pins=new Map(),actualFirsts=new Set(),historical=await trajectoryStates(
  c.initialBatches[0].manifestPath,expectedManifest,replayStates,pins,actualFirsts);
 for(const key of actualFirsts)groups.set(key,[...(groups.get(key)??[]),'historical-actual-first']);
 // Snapshot already observed current first moves; future replay firsts are checked again during prepare.
 const currentPath=resolve(loop,'g001/data/checkpoint.json'),currentRaw=await readFile(currentPath);
 const {integrity,...current}=JSON.parse(currentRaw);check(integrity===digest(current)&&Array.isArray(current.games),'Invalid live checkpoint snapshot');
 for(const g of current.games){const a=g.opening?.steps?.[0]??g.actions?.[0];if(a){const key=JSON.stringify({type:a.type,actor:a.actor,point:a.point});
  groups.set(key,[...(groups.get(key)??[]),'current-observed-first']);}}
 const game=new GameEngine(settings);const legal=game.getLegalMoves().map(x=>({type:'move',actor:game.currentPlayer,point:[...x.point]}));
 const all=[...legal,{type:'pass',actor:game.currentPlayer,point:null}],available=all.filter(a=>!groups.has(JSON.stringify(a)));
 const moves=available.filter(a=>a.type==='move').sort((a,b)=>game._keyToIdx.get(a.point.join(','))-game._keyToIdx.get(b.point.join(',')));
 check(moves.length>=4,'Fewer than four unused legal move first groups');
 const rows=moves.slice(0,4).map((a,i)=>({id:`final-transfer-${i+1}`,...prefix(a.point)}));
 check(new Set(rows.map(x=>x.state_sha256)).size===4&&rows.every(x=>!replayStates.has(x.state_sha256)),'Frozen prefix state overlaps historical replay');
 const firstKeys=new Set(rows.map(x=>JSON.stringify(x.actions[0])));check(firstKeys.size===4&&[...firstKeys].every(k=>!groups.has(k)),'First group overlap');
 const frozen={schema:'lifeline-final-transfer-openings-v1',status:'FROZEN_PREFIXES_NOT_EVALUATED',
  selection:'Original round2 canonical-index deterministic continuation; earliest four first actions unused by group metadata or observed trajectory first moves, no seed search',
  existing_generator_path:resolve(repo,'web/tools/prepare-native-search-round-v2.mjs'),
  existing_generator_sha256:await fileHash(resolve(repo,'web/tools/prepare-native-search-round-v2.mjs')),
  preparer_sha256:await fileHash(self),config_sha256:await fileHash(configPath),historical_manifest_sha256:expectedManifest,current_checkpoint_snapshot_sha256:sha(currentRaw),
  exclusion:{historical_first_groups:Object.keys(m.lineage.first_action_groups).length,all_distinct_including_null:groups.size,
   legal_first_actions:all.length,available_first_actions:available.length,available_move_first_actions:moves.length,
   old_replay_records:historical.records,old_replay_trajectories:historical.trajectories,
   old_replay_distinct_state_hashes:replayStates.size,old_replay_trajectory_sha256:[...pins].filter(([p])=>p!==resolve(c.initialBatches[0].manifestPath)).map(([,h])=>h).sort()},
  openings:rows,limitations:'New candidate and all final replay trajectories must be rechecked before any held-out evaluation.'};
 const hash=await put(frozenPath,frozen);return {status:frozen.status,path:frozenPath,sha256:hash,available_first_actions:available.length,openings:rows};
}
async function candidate(pin){check(pin&&isAbsolute(pin.path??'')&&hex(pin.sha256),'Invalid candidate pin');
 const detail=await inspectNativePolicyValueParentEvidence(resolve(pin.path),pin.sha256,{size:11,testOnly:false});
 check(await fileHash(pin.path)===pin.sha256,'Candidate drift');return {path:resolve(pin.path),sha256:pin.sha256,files:[resolve(pin.path),...detail.files],detail};}
function verifyCycle(envelope){const {integrity,...state}=envelope;check(integrity===digest(state)
 &&state.schema==='lifeline-native-selfplay-cycle-state-v3'&&Number.isInteger(state.completed_generations)
 &&state.completed_generations>=1&&['COMPLETE','PAUSED','STOPPED'].includes(state.status)&&!state.active_job
 &&Array.isArray(state.batches),'Loop must have completed a generation and be quiescent before freezing final replay');return state;}
export async function prepare({candidatePath,candidateSha256,receiptPath,useBest=false}){
 const c=await config(),windowRaw=await readFile(c.windowPath),authRaw=await readFile(c.authorizationPath);
 validateNativeV3Authorization({windowRaw,authorizationRaw:authRaw,windowSha256:c.windowSha256,
  authorizationSha256:c.authorizationSha256,start:1795329000000,deadline:1795365000000});
 const frozenRaw=await readFile(frozenPath),frozen=JSON.parse(frozenRaw);
 check(frozen.schema==='lifeline-final-transfer-openings-v1'&&frozen.preparer_sha256===await fileHash(self)
  &&frozen.config_sha256===await fileHash(configPath)&&frozen.historical_manifest_sha256===expectedManifest
  &&frozen.openings.length===4,'Frozen openings/source/config drift');
 const cyclePath=resolve(loop,'cycle-checkpoint.json'),cycleRaw=await readFile(cyclePath),cycle=verifyCycle(JSON.parse(cycleRaw));
 if(useBest){check(!candidatePath&&!candidateSha256&&!receiptPath,'Do not mix best checkpoint and explicit candidate');
  candidatePath=cycle.best?.path;candidateSha256=cycle.best?.sha256;receiptPath=resolve(dirname(candidatePath),'fit-receipt.json');}
 else {check(isAbsolute(candidatePath??'')&&hex(candidateSha256)&&isAbsolute(receiptPath??'')
   &&inside(candidatePath,loop)&&norm(receiptPath)===norm(resolve(dirname(candidatePath),'fit-receipt.json')),
   'Explicit frozen fit must belong to this loop and match its fit receipt');}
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
 const openings=frozen.openings.map(({id,actions})=>({id,actions}));
 const schedule=openings.flatMap(o=>[1,2,3,4].flatMap(other=>[[0,other],[other,0]].map(([b,w])=>({
  id:`opening-${o.id}-black-${b}-white-${w}`,openingId:o.id,blackProfileIndex:b,whiteProfileIndex:w}))));
 check(schedule.length===32,'Unexpected schedule length');
 const cfg={schema:'lifeline-baseline-arena-v8-native-evaluation',description:'Frozen transfer evaluation; no admission or publication',
  settings,profiles,timeoutMs:10000,maxPlies:200,openings,schedule};
 const sources=await arenaSources(cfg,{sourceHashes:{}},{sourceHashes:{}}),run=resolve(master,'final-transfer-v1-20261122');
 check(norm(await realpath(master))===norm(master),'Redirected master');
 const paths=new Set([self,protocol,configPath,frozenPath,cyclePath,c.windowPath,c.authorizationPath,runner,supervisor,
  resolve(repo,'web/tools/supervise-three-player-job-v2.mjs'),...chosen.files,...historical.files,...pins.keys(),...Object.keys(sources)]);
 const files={};for(const p of [...paths].sort())files[p]=await fileHash(p);
 check(sha(await readFile(cyclePath))===sha(cycleRaw),'Cycle changed during final preparation');
 validateNativeV3Authorization({windowRaw:await readFile(c.windowPath),authorizationRaw:await readFile(c.authorizationPath),
  windowSha256:c.windowSha256,authorizationSha256:c.authorizationSha256,start:1795329000000,deadline:1795365000000});
 await mkdir(run);const cfgPath=resolve(run,'config.json'),jobPath=resolve(run,'job.json');const cfgSha=await put(cfgPath,cfg);
 const job={schema:'lifeline-supervised-job-v1',run_root:run,cwd:repo,command:[process.execPath,runner,'--config',cfgPath,'--run-root',run],
  identity_files:[...new Set([...paths,cfgPath])].sort(),max_wall_seconds:36000,worker_wall_seconds:36000,
  absolute_deadline_epoch_ms:1795365000000,max_restarts:2,max_no_progress_exits:2,poll_ms:1000,stop_grace_seconds:5};
 const jobSha=await put(jobPath,job);
 const plan={schema:'lifeline-final-transfer-plan-v1',status:'PREPARED_NOT_STARTED',openings_sha256:sha(frozenRaw),cycle_sha256:sha(cycleRaw),
  candidate:{path:chosen.path,sha256:chosen.sha256,receipt_path:receiptPath,selection:useBest?'internal-best-checkpoint':'explicit-v3-frozen-fit'},
  replay_batches:batches,replay_distinct_states:states.size,window_sha256:c.windowSha256,authorization_sha256:c.authorizationSha256,
  deadline_epoch_ms:1795365000000,opponents:['44ae','minimax-request-3','minimax-request-4','gail-all-sizes'],
  requested_games:32,config_sha256:cfgSha,job_sha256:jobSha,source_hashes:files,
  limitations:['Completion within the existing deadline is not guaranteed.','Failures stay in denominators; natural outcomes alone count as win/loss.','No strength admission or publication.']};
 const planSha=await put(resolve(run,'plan.json'),plan);
 return {status:plan.status,run_root:run,plan_sha256:planSha,candidate_sha256:chosen.sha256,games:32,
  deadline_epoch_ms:1795365000000,start_command:[process.execPath,supervisor,'--job',jobPath,'--detach']};
}
if(process.argv[1]&&resolve(process.argv[1])===self){try{
 const a=process.argv.slice(2),get=k=>{const i=a.indexOf(k);return i<0?undefined:a[i+1]};let result;
 if(a.length===1&&a[0]==='--freeze-openings')result=await freeze();
 else if(a.length===1&&a[0]==='--best-checkpoint')result=await prepare({useBest:true});
 else {check(a.length===6&&['--candidate','--candidate-sha256','--receipt'].every(k=>a.filter(x=>x===k).length===1),'Usage: --freeze-openings | --best-checkpoint | --candidate ABS --candidate-sha256 HEX --receipt ABS');
  result=await prepare({candidatePath:get('--candidate'),candidateSha256:get('--candidate-sha256'),receiptPath:get('--receipt')});}
 console.log(JSON.stringify(result));
}catch(e){console.error(e.stack);process.exitCode=1;}}
