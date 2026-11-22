// Prepare immutable, supervised generation jobs. No worker is launched here.
import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, open, readFile, realpath, stat, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { sources as arenaSources } from './run-native-pv-arena-v8.mjs';
import { validNativePvProfile } from './native-pv-arena-adapter-v1.mjs';
import { inspectNativePolicyValueParentEvidence, nativePolicyValueFitSourceHashes } from './train-native-policy-value-v2.mjs';

const self=fileURLToPath(import.meta.url), repo=resolve(dirname(self),'../..');
const supervisor=resolve(repo,'web/tools/supervise-ai-experiment-20261122.mjs');
const arena=resolve(repo,'web/tools/run-native-pv-arena-v8.mjs');
const trainer=resolve(repo,'web/tools/train-native-policy-value-v2.mjs');

const settings={gridSize:11,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',rootMode:'classic',
  deferTerritoryUpdates:true,protectionRule:'duel-first-unprotected-v1'};
const domain={gridSize:11,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',rootMode:'classic',
  rootRulesVersion:'root-v1',protectionRule:'duel-first-unprotected-v1'};
const sha=x=>createHash('sha256').update(x).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const check=(condition,message)=>{if(!condition)throw Error(message);};
const norm=p=>process.platform==='win32'?resolve(p).toLowerCase():resolve(p);
const inside=(p,base)=>norm(p).startsWith(norm(base)+sep);
const scratch=['working/tmp','working/local_artifacts'].map(p=>resolve(repo,p));
const jsonBytes=x=>Buffer.from(JSON.stringify(x,null,2)+'\n');
async function physical(path){
  check(typeof path==='string'&&isAbsolute(path)&&norm(await realpath(path))===norm(path)
    &&(await stat(path)).isFile(),'Expected physical absolute file: '+path);
  return readFile(path);
}
async function ensureRoot(path){
  check(typeof path==='string'&&isAbsolute(path)&&scratch.some(base=>inside(path,base)),'Root must be local scratch');
  let parent=resolve(path);
  while(true){try{check(norm(await realpath(parent))===norm(parent),'Redirected output path');break;}
    catch(e){if(e.code!=='ENOENT')throw e;const next=dirname(parent);check(next!==parent,'No physical ancestor');parent=next;}}
  await mkdir(path,{recursive:true});
  check(norm(await realpath(path))===norm(path)&&(await stat(path)).isDirectory(),'Redirected output root');
}
// A complete temp is linked without overwriting; a crash never leaves a partial final file.
async function putExact(path,bytes){
  try { const old=await physical(path);check(old.equals(bytes),'Existing prepared file differs: '+path);return; }
  catch(e){if(e.code!=='ENOENT')throw e;}
  const temp=path+'.'+randomUUID()+'.tmp';let f;
  try{
    f=await open(temp,'wx');await f.writeFile(bytes);await f.sync();await f.close();f=null;
    try{await link(temp,path);}catch(e){if(e.code!=='EEXIST')throw e;check((await physical(path)).equals(bytes),'Concurrent prepared file differs: '+path);}
  } finally {if(f)await f.close();await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
async function candidate(pin){
  check(pin&&isAbsolute(pin.path??'')&&hex(pin.sha256),'Invalid candidate pin');
  const path=resolve(pin.path), detail=await inspectNativePolicyValueParentEvidence(path,pin.sha256,{size:11,testOnly:false});
  const files=[path,...detail.files];for(const file of files)await physical(file);
  check(sha(await physical(path))===pin.sha256,'Candidate changed');
  return {path,sha256:pin.sha256,detail,files};
}
function profile(pin,search){
  const p={strategy:'native-pv-puct-v1',candidatePath:pin.path,candidateSha256:pin.sha256,testOnly:false,...search};
  check(validNativePvProfile(p),'Invalid native search profile');return p;
}
function devConfig(spec){
  check(spec.dev&&spec.dev.candidate&&spec.best&&spec.history&&Array.isArray(spec.dev.openings)
    &&spec.dev.openings.length===2&&new Set(spec.dev.openings.map(o=>o.id)).size===2
    &&spec.dev.openings.every(o=>/^[a-z0-9-]{1,32}$/.test(o.id??'')&&Array.isArray(o.actions)&&o.actions.length===4)
    &&Number.isInteger(spec.dev.opponentTimeMs)
    &&spec.dev.opponentTimeMs>=25&&spec.dev.opponentTimeMs<=spec.dev.search?.timeLimitMs,'Invalid dev budget');
  const trainFirst=new Set((spec.data?.config?.openings??[]).map(o=>JSON.stringify(o.actions[0]??null))),first=new Set(),states=new Set();
  for(const opening of spec.dev.openings){
    const key=JSON.stringify(opening.actions[0]);check(!trainFirst.has(key)&&!first.has(key),'Development first action appears in current training');first.add(key);
    const game=new GameEngine(settings);game._isReplayingBatch=true;
    for(const a of opening.actions){
      check(Object.keys(a).sort().join('|')==='actor|point|type'&&a.actor===game.currentPlayer&&!game.gameOver
        &&['move','pass'].includes(a.type),'Invalid development opening action');
      const result=a.type==='pass'?(check(a.point===null,'Invalid PASS'),game.skipTurn())
        :(check(Array.isArray(a.point)&&a.point.length===2&&a.point.every(Number.isInteger),'Invalid move'),game.playMove(a.point));
      check(result?.success&&!game.gameOver,'Illegal or terminal development opening');
    }
    const hash=sha(JSON.stringify(serializeEngineState(game)));check(!states.has(hash),'Duplicate development state');states.add(hash);
  }
  const profiles=[profile(spec.dev.candidate,spec.dev.search),profile(spec.best,spec.dev.search),
    {strategy:'minimax',depth:3,timeLimitMs:spec.dev.opponentTimeMs},
    profile(spec.history,spec.dev.search)];
  const schedule=[];
  for(const {id} of spec.dev.openings)for(let opponent=1;opponent<=3;opponent++)for(const [b,w] of [[0,opponent],[opponent,0]])
    schedule.push({id:`opening-${id}-black-${b}-white-${w}`,openingId:id,blackProfileIndex:b,whiteProfileIndex:w});
  return {schema:'lifeline-baseline-arena-v8-native-evaluation',description:'Two held-out-prefix development comparison; not admission',
    settings,profiles,timeoutMs:spec.dev.search.timeLimitMs,maxPlies:200,openings:spec.dev.openings,schedule};
}

// Returns only the executable source/runtime closure. Candidate and dataset bytes
// are pinned separately in the spec and frozen in the supervisor identity.
export async function nativeGenerationSourcePins({stage,spec}){
  check(['data','fit','dev'].includes(stage)&&spec&&typeof spec==='object','Invalid source-pins request');
  let hashes;
  if(stage==='fit'){
    check(isAbsolute(spec.fit?.python??''),'Expected absolute Python executable');
    const raw=await nativePolicyValueFitSourceHashes(resolve(spec.fit.python));
    hashes=Object.fromEntries(Object.entries(raw).map(([p,h])=>[isAbsolute(p)?resolve(p):resolve(repo,p),h]));
  }else{
    const config=stage==='data'?spec.data?.config:devConfig(spec);
    check(config&&Array.isArray(config.profiles),'Missing arena configuration');
    hashes=await arenaSources(config,{sourceHashes:{}},{sourceHashes:{}});
  }
  for(const path of [self,supervisor,resolve(repo,'web/tools/supervise-three-player-job-v2.mjs')])hashes[path]=sha(await physical(path));
  return Object.fromEntries(Object.entries(hashes).sort(([a],[b])=>a.localeCompare(b)));
}

function validateArenaData(config,split,best,history,recent){
  check(config?.schema==='lifeline-baseline-arena-v8-native-selfplay'&&same(config.settings,settings)
    &&Number.isInteger(config.timeoutMs)&&config.timeoutMs>=100&&config.timeoutMs<=10000
    &&Number.isInteger(config.maxPlies)&&config.maxPlies>=1&&config.maxPlies<=1000
    &&config.dataPolicy?.selection==='root-visits-temperature-1'&&Number.isSafeInteger(config.dataPolicy.seed)
    &&Object.keys(config.dataPolicy).length===2&&Array.isArray(config.profiles)&&config.profiles.length>=2&&config.profiles.length<=6
    &&Array.isArray(config.openings)&&config.openings.length>=1&&config.openings.length<=16
    &&Array.isArray(config.schedule)&&config.schedule.length>=1&&config.schedule.length<=100
    &&split?.schema==='lifeline-arena-opening-split-v1'&&split.splits&&typeof split.splits==='object', 'Invalid data arena');
  check(Object.keys(config).every(k=>['schema','description','settings','profiles','timeoutMs','maxPlies','dataPolicy','openings','schedule'].includes(k)),
    'Unsupported data arena field');
  for(const p of config.profiles){
    if(p.strategy==='native-pv-puct-v1')check(validNativePvProfile(p)&&!p.testOnly&&p.timeLimitMs===config.timeoutMs
      &&[best,history,recent].some(pin=>norm(p.candidatePath)===norm(pin.path)&&p.candidateSha256===pin.sha256),'Unknown data C');
    else if(p.strategy==='minimax')check(Object.keys(p).sort().join('|')==='depth|strategy|timeLimitMs'&&[2,3,4].includes(p.depth)
      &&Number.isInteger(p.timeLimitMs)&&p.timeLimitMs>=25&&p.timeLimitMs<=10000,'Invalid minimax profile');
    else check(p.strategy==='model-free'&&Object.keys(p).sort().join('|')==='modelId|strategy|timeLimitMs'
      &&p.modelId==='gail-all-sizes'&&Number.isInteger(p.timeLimitMs)&&p.timeLimitMs>=25&&p.timeLimitMs<=10000,'Invalid opponent profile');
  }
  const openings=new Set(),states=new Set(),groups=new Map();
  for(const opening of config.openings){
    check(Object.keys(opening).sort().join('|')==='actions|id'&&/^[a-z0-9-]{1,32}$/.test(opening.id??'')
      &&!openings.has(opening.id)&&Array.isArray(opening.actions)&&opening.actions.length<=4
      &&['train','validation'].includes(split.splits[opening.id]),'Invalid opening/split');openings.add(opening.id);
    const first=JSON.stringify(opening.actions[0]??null),section=split.splits[opening.id];
    check(!groups.has(first)||groups.get(first)===section,'First action crosses split');groups.set(first,section);
    const game=new GameEngine(settings);game._isReplayingBatch=true;
    for(const a of opening.actions){
      check(Object.keys(a).sort().join('|')==='actor|point|type'&&a.actor===game.currentPlayer&&!game.gameOver
        &&['move','pass'].includes(a.type),'Invalid opening action');
      const result=a.type==='pass'?(check(a.point===null,'Invalid PASS'),game.skipTurn())
        :(check(Array.isArray(a.point)&&a.point.length===2&&a.point.every(Number.isInteger),'Invalid move'),game.playMove(a.point));
      check(result?.success&&!game.gameOver,'Illegal/terminal opening');
    }
    const hash=sha(JSON.stringify(serializeEngineState(game)));check(!states.has(hash),'Duplicate opening state');states.add(hash);
  }
  check(same(Object.keys(split.splits).sort(),[...openings].sort())
    &&Object.values(split.splits).includes('train')&&Object.values(split.splits).includes('validation'),'Incomplete data splits');
  const ids=new Set();let selfplay=false;
  for(const g of config.schedule){
    const b=g.blackProfileIndex,w=g.whiteProfileIndex;
    check(Object.keys(g).sort().join('|')==='blackProfileIndex|id|openingId|whiteProfileIndex'&&openings.has(g.openingId)
      &&Number.isInteger(b)&&Number.isInteger(w)&&b>=0&&w>=0&&b<config.profiles.length&&w<config.profiles.length&&b!==w
      &&g.id===`opening-${g.openingId}-black-${b}-white-${w}`&&!ids.has(g.id),'Invalid data schedule');ids.add(g.id);
    if(config.profiles[b].strategy==='native-pv-puct-v1'&&config.profiles[w].strategy==='native-pv-puct-v1'
      &&config.profiles[b].candidateSha256===best.sha256&&config.profiles[w].candidateSha256===best.sha256){
      check(same(config.profiles[b],config.profiles[w]),'Self-play profiles must use identical search budgets');selfplay=true;
    }
  }
  const usedProfiles=new Set(config.schedule.flatMap(g=>[g.blackProfileIndex,g.whiteProfileIndex]));
  check(selfplay&&config.openings.length===6&&config.schedule.length===24
    &&config.openings[0].actions.length===0&&config.openings.slice(1).every(o=>o.actions.length===4)
    &&config.profiles.length===5&&same(config.profiles[0],config.profiles[1])
    &&config.profiles[0].candidateSha256===best.sha256&&config.profiles[2].strategy==='minimax'&&config.profiles[2].depth===3
    &&config.profiles[3].candidateSha256===history.sha256&&config.profiles[4].candidateSha256===recent.sha256
    &&[history,recent].every(pin=>config.profiles.some((p,i)=>usedProfiles.has(i)&&p.strategy==='native-pv-puct-v1'&&p.candidateSha256===pin.sha256))
    &&config.profiles.some((p,i)=>usedProfiles.has(i)&&p.strategy==='minimax'&&p.depth===3),'Generation requires six openings, 24 games, self-play, M3 and both historical Cs');
  for(const [i,opening] of config.openings.entries()){
    const actual=config.schedule.filter(g=>g.openingId===opening.id).map(g=>`${g.blackProfileIndex}:${g.whiteProfileIndex}`).sort();
    const op=2+i%3,expected=[`0:1`,`1:0`,`0:${op}`,`${op}:0`].sort();
    check(same(actual,expected),'Data opening must use paired self-play and its assigned paired opponent');
  }
}
async function datasetEvidence(spec){
  const root=resolve(spec.fit.datasetRoot),path=resolve(root,'manifest.json');
  check(norm(await realpath(root))===norm(root),'Redirected dataset');
  const raw=await physical(path),manifest=JSON.parse(raw);
  check(hex(spec.fit.manifestSha256)&&sha(raw)===spec.fit.manifestSha256
    &&manifest.schema==='lifeline-native-policy-value-dataset-v1'&&manifest.status==='FROZEN_DATA_NOT_TRAINED'
    &&manifest.test_only===false&&same(manifest.domain,domain)&&Array.isArray(manifest.records)&&manifest.records.length>0,
    'Invalid pinned replay manifest');
  const files=new Set([path]);
  for(const row of manifest.records)for(const ref of [row.trajectory,row.proof,row.search].filter(Boolean)){
    check(typeof ref.path==='string'&&!isAbsolute(ref.path)&&!ref.path.includes('\\')
      &&ref.path.split('/').every(x=>x&&x!=='.'&&x!=='..')&&hex(ref.sha256),'Invalid replay reference');
    const p=resolve(root,ref.path);check(inside(p,root)&&sha(await physical(p))===ref.sha256,'Replay reference mismatch');files.add(p);
  }
  for(const batch of manifest.lineage?.input_batches??[]){
    check(isAbsolute(batch.manifest_path??'')&&hex(batch.manifest_sha256)
      &&sha(await physical(batch.manifest_path))===batch.manifest_sha256,'Replay input manifest mismatch');files.add(resolve(batch.manifest_path));
  }
  check(['train','validation'].every(split=>manifest.records.some(r=>r.split===split&&Array.isArray(r.states)&&r.states.length>0)),
    'Replay lacks train or validation records');
  return {root,path,manifest,files:[...files]};
}
// Validates existing grants only; never manufactures or extends a compute window.
export function validateNativeV3Authorization({windowRaw, authorizationRaw, windowSha256, authorizationSha256, start, deadline, now=Date.now()}) {
  check(hex(windowSha256)&&hex(authorizationSha256) && sha(windowRaw)===windowSha256
    && sha(authorizationRaw)===authorizationSha256,'Authorization or window hash mismatch');
  const w=JSON.parse(windowRaw), a=JSON.parse(authorizationRaw);
  check(w.schema==='lifeline-authorized-compute-window-v1' && Number.isSafeInteger(w.start_epoch_ms)
    && Number.isSafeInteger(w.deadline_epoch_ms) && Number.isSafeInteger(w.max_wall_ms)
    && w.deadline_epoch_ms>w.start_epoch_ms && w.max_wall_ms===w.deadline_epoch_ms-w.start_epoch_ms
    && w.max_wall_ms<=36000000 && w.scope==='native-pv-generalization-v3'
    && Number.isFinite(now) && start===w.start_epoch_ms && deadline===w.deadline_epoch_ms && now>=start && now<deadline,
    'Wrong or expired authorized window');
  check(a.schema==='lifeline-owner-training-direction-v1' && a.parent_window_sha256===windowSha256
    && a.master_start_epoch_ms===start && a.absolute_deadline_epoch_ms===deadline
    && a.training_allowed===true && a.publication_allowed===false && a.paid_compute_allowed===false,
    'Invalid separate training direction');
  return {start_epoch_ms:start,deadline_epoch_ms:deadline};
}
export async function prepareNativeGeneration({stage,specPath,windowPath,mode}){
  check(['data','fit','dev'].includes(stage)&&isAbsolute(specPath??'')&&isAbsolute(windowPath??'')
    &&(stage!=='fit'||mode===undefined||['joint','head_only'].includes(mode)),'Invalid preparation request');
  const specRaw=await physical(specPath),windowRaw=await physical(windowPath),spec=JSON.parse(specRaw),window=JSON.parse(windowRaw);
  const start=window.start_epoch_ms, deadline=window.deadline_epoch_ms;
  check(spec.schema==='native-generation-v4' && /^[a-zA-Z0-9_-]{1,80}$/.test(spec.generation_id??'')
    && isAbsolute(spec.authorization_path??''),'Invalid generation spec');
  const authorizationRaw=await physical(spec.authorization_path);
  validateNativeV3Authorization({windowRaw,authorizationRaw,windowSha256:spec.window_sha256,
    authorizationSha256:spec.authorization_sha256,start:spec.start_epoch_ms,deadline:spec.deadline_epoch_ms});
  check(spec.roots&&['data','fit','dev'].every(k=>isAbsolute(spec.roots[k]??'')&&scratch.some(p=>inside(spec.roots[k],p)))
    &&new Set(Object.values(spec.roots).map(norm)).size===Object.values(spec.roots).length
    &&Object.values(spec.roots).every((a,i,all)=>all.every((b,j)=>i===j||!inside(a,b))),'Invalid or overlapping roots');
  const best=await candidate(spec.best),history=await candidate(spec.history),recent=await candidate(spec.recent),sourcePins=await nativeGenerationSourcePins({stage,spec});
  check(history.sha256==='44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9'
    &&recent.sha256==='b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637'
    &&history.sha256!==best.sha256&&recent.sha256!==best.sha256,'Historical controls changed or equal incumbent');
  check(same(sourcePins,spec.source_pins),'Source pins do not match current closure');
  const files=new Set([self,supervisor,resolve(specPath),resolve(windowPath),resolve(spec.authorization_path),...best.files,...history.files,...recent.files,...Object.keys(sourcePins)]);
  const run=resolve(spec.roots[stage]);let config,split=null,command,extra={};
  if(stage==='data'){
    config=spec.data?.config;split=spec.data?.splitMap;validateArenaData(config,split,best,history,recent);
  }else if(stage==='fit'){
    check(spec.fit&&isAbsolute(spec.fit.datasetRoot??'')&&isAbsolute(spec.fit.python??'')
      &&Number.isSafeInteger(spec.fit.seed)&&spec.fit.seed>=0&&spec.fit.seed<=2147483646
      &&Number.isSafeInteger(spec.fit.updates)&&spec.fit.updates>0
      &&Number.isSafeInteger(spec.fit.batchSize)&&spec.fit.batchSize>=1&&spec.fit.batchSize<=256
      &&Number.isFinite(spec.fit.learningRate)&&spec.fit.learningRate>0&&spec.fit.learningRate<=1,'Invalid fit settings');
    const ds=await datasetEvidence(spec);for(const p of ds.files)files.add(p);await physical(spec.fit.python);
    check(Array.isArray(spec.fit.v8SourceConfigs)&&spec.fit.v8SourceConfigs.every(x=>x&&isAbsolute(x.path??'')&&hex(x.sha256)), 'Missing V8 source config pins');
    for(const x of spec.fit.v8SourceConfigs){check(sha(await physical(x.path))===x.sha256,'V8 source config drift');files.add(resolve(x.path));}
    const fitMode=mode??spec.fit.mode??'joint';check(['joint','head_only'].includes(fitMode)&&(!spec.fit.mode||spec.fit.mode===fitMode),'Invalid fit mode');
    const fit={testOnly:false,size:11,mode:fitMode,device:'cuda',seed:spec.fit.seed,batchSize:spec.fit.batchSize,
      learningRate:spec.fit.learningRate,policyWeight:fitMode==='joint'?1:0,valueWeight:1,totalUpdates:spec.fit.updates,absoluteDeadlineEpochMs:deadline};
    config={schema:'lifeline-native-policy-value-fit-config-v1',datasetRoot:ds.root,manifestPath:ds.path,
      manifestSha256:spec.fit.manifestSha256,runRoot:run,parentCandidatePath:best.path,parentCandidateSha256:best.sha256,
      pythonExecutable:resolve(spec.fit.python),fit,v8SourceConfigs:spec.fit.v8SourceConfigs};
    extra={dataset_manifest_sha256:spec.fit.manifestSha256};
  }else{
    const child=await candidate(spec.dev?.candidate);
    const receipt=JSON.parse(await physical(resolve(spec.roots.fit,'fit-receipt.json')));
    const childConfig=child.detail.body.config;
    check(norm(child.path)===norm(resolve(spec.roots.fit,'candidate.json'))
      &&child.detail.body.parent_candidate_sha256===best.sha256&&childConfig?.mode===(spec.fit.mode??'joint')
      &&child.detail.body.dataset_manifest_sha256===spec.fit?.manifestSha256
      &&Number.isSafeInteger(childConfig.totalUpdates)&&childConfig.totalUpdates>0
      &&child.detail.body.step===childConfig.totalUpdates&&receipt.completed_updates===childConfig.totalUpdates,
      'Dev candidate not this generation completed fit');
    for(const p of child.files)files.add(p);config=devConfig(spec);
    const replay=await datasetEvidence(spec),seen=new Set(replay.manifest.records.flatMap(row=>
      (row.states??[]).map(state=>state.source_state_sha256).filter(hex)));
    for(const p of replay.files)files.add(p);
    for(const opening of config.openings){
      const game=new GameEngine(settings);game._isReplayingBatch=true;
      for(const a of opening.actions){const result=a.type==='pass'?game.skipTurn():game.playMove(a.point);
        check(result?.success&&!game.gameOver,'Invalid development opening');}
      check(!seen.has(sha(JSON.stringify(serializeEngineState(game)))),
        'Predeclared development root already appears in replay; stop without promotion');
    }
    extra={candidate_sha256:child.sha256,games:12,scope:'Two-prefix paired development comparison, not admission.'};
  }
  check(Date.now()<deadline,'Deadline expired before output');await ensureRoot(run);
  const configPath=resolve(run,'config.json'),configRaw=jsonBytes(config),configHash=sha(configRaw);
  const configBytes=await Promise.all([...files].sort().map(async p=>[p,sha(await physical(p))]));
  await putExact(configPath,configRaw);files.add(configPath);
  if(split){const p=resolve(run,'split-map.json');await putExact(p,jsonBytes(split));files.add(p);}
  if(stage==='fit')command=[process.execPath,trainer,'--config',configPath,'--config-sha256',configHash,
    '--resume','--max-new-prepare-records','100000','--max-new-updates',String(config.fit.totalUpdates),'--max-seconds','36000'];
  else command=[process.execPath,arena,'--config',configPath,'--run-root',run];
  const job={schema:'lifeline-supervised-job-v1',run_root:run,cwd:repo,command,identity_files:[...files].sort(),
    max_wall_seconds:36000,absolute_deadline_epoch_ms:deadline,worker_wall_seconds:36000,max_restarts:2,
    max_no_progress_exits:2,poll_ms:1000,stop_grace_seconds:5};
  const jobPath=resolve(run,'job.json'),jobRaw=jsonBytes(job),jobHash=sha(jobRaw);
  for(const [p,h] of configBytes)check(sha(await physical(p))===h,'Input changed during preparation: '+p);
  check(Date.now()<deadline,'Deadline expired before job finalization');await putExact(jobPath,jobRaw);
  const plan={schema:'native-generation-plan-v4',generation_id:spec.generation_id,stage,
    spec_sha256:sha(specRaw),window_sha256:sha(windowRaw),best_sha256:best.sha256,config_sha256:configHash,
    job_sha256:jobHash,deadline_epoch_ms:deadline,...extra};
  await putExact(resolve(run,'plan.json'),jsonBytes(plan));
  return {status:'DRAFT_NOT_STARTED',stage,run_root:run,config:configPath,config_sha256:configHash,
    job:jobPath,job_sha256:jobHash,deadline_epoch_ms:deadline,start_command:[process.execPath,supervisor,'--job',jobPath,'--detach']};
}
async function main(args){
  const names=new Map([['--stage','stage'],['--spec','specPath'],['--window','windowPath'],['--mode','mode']]),values={};
  for(let i=0;i<args.length;i++){const key=names.get(args[i]);check(key&&!Object.hasOwn(values,key)&&args[i+1]!==undefined,'Invalid option');values[key]=args[++i];}
  console.log(JSON.stringify(await prepareNativeGeneration(values)));
}
if(process.argv[1]&&resolve(process.argv[1])===self){try{await main(process.argv.slice(2));}catch(e){console.error(e.message);process.exitCode=1;}}
