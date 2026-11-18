import { createHash } from 'node:crypto';
import { mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { sources as arenaSources } from './run-ai-baseline-arena-20261117.mjs';
import { nativePolicyValueFitSourceHashes } from './train-native-policy-value-v1.mjs';
import { parsePythonCandidateEnvelope } from './python-candidate-envelope-v1.mjs';

const self = fileURLToPath(import.meta.url), repo = resolve(dirname(self),'../..');
const arena = resolve(repo,'web/tools/run-ai-baseline-arena-20261117.mjs');
const controller = resolve(repo,'web/tools/train-native-policy-value-v1.mjs');
const supervisor = resolve(repo,'web/tools/supervise-ai-experiment-20261117.mjs');
const sha = x => createHash('sha256').update(x).digest('hex'), digest = x => sha(JSON.stringify(x));
const check = (ok,msg) => { if(!ok) throw new Error(msg); };
const bytes = x => Buffer.from(JSON.stringify(x,null,2)+'\n');
const norm = p => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
const inside = (p,base) => norm(p).startsWith(norm(base)+sep);
const option = (args,name) => { const i=args.indexOf(name); check(i>=0 && i+1<args.length && args.indexOf(name,i+1)<0,`Required unique ${name}`); return args[i+1]; };
const absolute = (args,name) => { const p=option(args,name); check(isAbsolute(p),`Expected absolute ${name}`); return resolve(p); };
async function put(path,value) { const raw=bytes(value), f=await open(path,'wx'); try{await f.writeFile(raw);await f.sync();}finally{await f.close();} return sha(raw); }
async function physical(path) { check(norm(await realpath(path))===norm(path),'Input path redirected'); return readFile(path); }
const settings = { gridSize:11,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',
  rootMode:'classic',deferTerritoryUpdates:true,protectionRule:'duel-first-unprotected-v1' };
const oldFirst = new Set(['0,1','0,2']);

// Four deterministically selected legal two-action openings, excluding the
// known c/d first actions. This is setup replay only, not a played game.
function selectOpenings() {
  const initial = new GameEngine(settings), candidates = initial.getLegalMoves()
    .map(x=>x.point).filter(point=>!oldFirst.has(point.join(',')))
    .sort((a,b)=>initial._keyToIdx.get(a.join(','))-initial._keyToIdx.get(b.join(',')));
  const result=[];
  for(const black of candidates) {
    const game=new GameEngine(settings); game._isReplayingBatch=true;
    if(game.currentPlayer!=='BLACK'||!game.playMove(black).success||game.gameOver||game.currentPlayer!=='WHITE')continue;
    const white=game.getLegalMoves().map(x=>x.point).sort((a,b)=>game._keyToIdx.get(a.join(','))-game._keyToIdx.get(b.join(',')))[0];
    if(!white||!game.playMove(white).success||game.gameOver)continue;
    result.push({ actions:[{type:'move',actor:'BLACK',point:[...black]},{type:'move',actor:'WHITE',point:[...white]}],
      state_sha256:digest(serializeEngineState(game)) });
    if(result.length===4)break;
  }
  check(result.length===4 && new Set(result.map(x=>x.state_sha256)).size===4,'Not enough distinct legal openings');
  return result;
}
function schedule(openings, opponents) {
  return openings.flatMap(o=>opponents.flatMap(opponent=>[[0,opponent],[opponent,0]].map(([black,white])=>({
    id:`opening-${o.id}-black-${black}-white-${white}`,openingId:o.id,blackProfileIndex:black,whiteProfileIndex:white }))));
}
function makeJob(runRoot,command,identityFiles,start,deadline) {
  const seconds=Math.max(1,Math.ceil((deadline-start)/1000));
  return { schema:'lifeline-supervised-job-v1',run_root:runRoot,cwd:repo,command,
    identity_files:[...new Set([supervisor,...identityFiles])].sort(),max_wall_seconds:seconds,absolute_deadline_epoch_ms:deadline,
    worker_wall_seconds:seconds,max_restarts:2,max_no_progress_exits:2,poll_ms:1000,stop_grace_seconds:5 };
}
async function prepare(args) {
  const stage=option(args,'--stage'), pilot=absolute(args,'--pilot-root');
  const start=Number(option(args,'--start-epoch-ms')), deadline=Number(option(args,'--deadline-epoch-ms'));
  check(['data','fit','eval'].includes(stage) && Number.isSafeInteger(start) && Number.isSafeInteger(deadline)
    && deadline-start===3600000 && Date.now()>=start && Date.now()<deadline,'Expected active fixed one-hour window');
  const allowed=['working/tmp','working/local_artifacts'].map(p=>resolve(repo,p));
  check(allowed.some(p=>inside(pilot,p)),'Pilot root must be local scratch');
  if(stage==='data') {
    check(norm(await realpath(dirname(pilot)))===norm(dirname(pilot)),'Pilot parent must be physical');
    await mkdir(pilot); await put(resolve(pilot,'window.json'),{schema:'native-pv-pilot-window-v1',start_epoch_ms:start,deadline_epoch_ms:deadline});
  } else {
    check(norm(await realpath(pilot))===norm(pilot),'Pilot root must be physical');
    const window=JSON.parse(await readFile(resolve(pilot,'window.json')));
    check(window.schema==='native-pv-pilot-window-v1' && window.start_epoch_ms===start && window.deadline_epoch_ms===deadline,
      'Pilot window mismatch; start/deadline cannot be extended');
  }
  const stageRoot=resolve(pilot,stage); await mkdir(stageRoot);
  const remaining=Math.max(1,Math.floor((deadline-Date.now())/1000));
  const windowPath=resolve(pilot,'window.json'), jobPath=resolve(stageRoot,'job.json');
  const note={schema:'native-pv-pilot-plan-v1',stage,start_epoch_ms:start,deadline_epoch_ms:deadline,
    limitations:['One-hour shared deadline, not a promise all stages finish.',
      'Opening freshness is checked against c/d and other pilot openings, not every historical state.',
      'Development pilot only; not a blind strength result, long-run recovery proof or product admission.']};
  let configPath,configHash,job,splitPath=null;
  if(stage==='data'||stage==='eval') {
    const selected=selectOpenings(), pair=stage==='data'?selected.slice(0,2):[
      {actions:[],state_sha256:digest(serializeEngineState(new GameEngine(settings)))},selected[2],
    ];
    const openings=pair.map((x,i)=>({id:`${stage}-${i+1}`,actions:x.actions}));
    let profiles;
    if(stage==='data') profiles=[{strategy:'greedy',timeLimitMs:250},{strategy:'minimax',depth:2,timeLimitMs:250},
      {strategy:'mcts',simulations:64,rolloutDepth:24,seed:20261118,timeLimitMs:250}];
    else {
      const candidate=absolute(args,'--c-candidate'), candidateRaw=await physical(candidate);
      const body=parsePythonCandidateEnvelope(candidateRaw,sha(candidateRaw)).body;
      const fitReceiptPath=resolve(dirname(candidate),'fit-receipt.json');
      const fitReceipt=JSON.parse(await physical(fitReceiptPath));
      check(body?.status==='FIT_PENDING_STRENGTH_VERIFICATION' && body.runtime_admitted===false
        && body.value_head_trained===true && body.size===11 && body.config?.mode==='head_only'
        && fitReceipt.schema==='lifeline-native-policy-value-fit-receipt-v1'
        && fitReceipt.status==='FIT_COMPLETE_NOT_ADMITTED' && fitReceipt.candidate_sha256===sha(candidateRaw)
        && fitReceipt.identity===body.identity && fitReceipt.runtime_admitted===false,
      'Expected head-only fitted g11 candidate');
      const pv={strategy:'native-pv-puct-v1',candidatePath:candidate,candidateSha256:sha(candidateRaw),testOnly:false,
        timeLimitMs:5000,searchTimeMs:2500,maxSimulations:64,maxNodes:64,maxDepth:12,cPuct:1.4,priorMix:0.05,proofTimeMs:75};
      profiles=[pv,{...pv,maxSimulations:0,proofTimeMs:0,priorMix:0},
        {strategy:'minimax',depth:3,timeLimitMs:2500}];
      const dataPlan=JSON.parse(await physical(resolve(pilot,'data/plan.json')));
      check(Array.isArray(dataPlan.openings) && dataPlan.openings.length===2
        && pair.every(item=>item.actions.length===0||dataPlan.openings.every(prior=>prior.state_sha256!==item.state_sha256
          && prior.actions[0].point.join(',')!==item.actions[0].point.join(','))), 'Eval opening overlaps pilot data');
      note.limitations.push('Same-candidate zero-simulation policy control is not a value-only ablation; report legal-fallback separately.');
      note.limitations.push('Evaluation includes canonical shared genesis plus a separate opening; genesis is not an independent held-out opening.');
    }
    const config={schema:stage==='data'?'lifeline-baseline-arena-v4-protection':'lifeline-baseline-arena-v6-native-pv',
      description:'Isolated native policy/value pilot; not blind strength or product admission',
      settings,profiles,timeoutMs:stage==='data'?1000:5000,maxPlies:200,openings,schedule:schedule(openings,[1,2])};
    configPath=resolve(stageRoot,'config.json'); configHash=await put(configPath,config);
    if(stage==='data') {
      splitPath=resolve(stageRoot,'split-map.json');
      await put(splitPath,{schema:'lifeline-arena-opening-split-v1',splits:{[openings[0].id]:'train',[openings[1].id]:'validation'}});
    }
    const known=await arenaSources(config,{sourceHashes:{}},{sourceHashes:{}});
    const files=[self,arena,configPath,windowPath,...Object.keys(known),...(splitPath?[splitPath]:[])];
    if(stage==='eval') files.push(profiles[0].candidatePath, resolve(dirname(profiles[0].candidatePath),'fit-receipt.json'),
      resolve(pilot,'data/plan.json'));
    job=makeJob(stageRoot,[process.execPath,arena,'--config',configPath,'--run-root',stageRoot],files,start,deadline);
    note.openings=pair.map((item,i)=>({id:openings[i].id,state_sha256:item.state_sha256,actions:item.actions}));
    note.games=config.schedule.length; note.config_sha256=configHash;
  } else {
    const dataset=absolute(args,'--dataset-root'), parent=absolute(args,'--parent-candidate'), python=absolute(args,'--python');
    const manifestPath=resolve(dataset,'manifest.json'), manifestRaw=await physical(manifestPath), parentRaw=await physical(parent);
    await physical(python);
    const manifest=JSON.parse(manifestRaw);
    const parentBody=parsePythonCandidateEnvelope(parentRaw,sha(parentRaw)).body;
    check(parentBody?.schema==='lifeline-native-relation-policy-value-v1' && parentBody.size===11
      && parentBody.status==='UNTRAINED_VALUE_HEAD' && parentBody.runtime_admitted===false
      && parentBody.value_head_trained===false,'Expected untrained g11 C parent');
    check(manifest.schema==='lifeline-native-policy-value-dataset-v1' && manifest.status==='FROZEN_DATA_NOT_TRAINED'
      && manifest.test_only===false && manifest.domain?.gridSize===11 && Array.isArray(manifest.records),'Expected frozen g11 value dataset');
    const fit={testOnly:false,size:11,mode:'head_only',device:'cuda',seed:20261118,batchSize:32,learningRate:0.001,
      policyWeight:0,valueWeight:1,totalUpdates:100,absoluteDeadlineEpochMs:deadline};
    const config={schema:'lifeline-native-policy-value-fit-config-v1',datasetRoot:dataset,manifestPath,
      manifestSha256:sha(manifestRaw),runRoot:stageRoot,parentCandidatePath:parent,parentCandidateSha256:sha(parentRaw),
      pythonExecutable:python,fit};
    configPath=resolve(stageRoot,'config.json'); configHash=await put(configPath,config);
    const frozen=await nativePolicyValueFitSourceHashes(python);
    const files=[self,controller,configPath,windowPath,manifestPath,parent,python,
      ...Object.keys(frozen).map(p=>isAbsolute(p)?p:resolve(repo,p))];
    for(const row of manifest.records) for(const ref of [row.trajectory,row.proof].filter(Boolean)) {
      check(typeof ref.path==='string'&&!isAbsolute(ref.path)&&!ref.path.includes('..'),'Invalid dataset record path');
      const path=resolve(dataset,ref.path);check(inside(path,dataset)&&sha(await physical(path))===ref.sha256,'Dataset record drift');files.push(path);
    }
    job=makeJob(stageRoot,[process.execPath,controller,'--config',configPath,'--config-sha256',configHash,
      '--max-new-prepare-records','100000','--max-new-updates','100','--max-seconds',String(remaining)],files,start,deadline);
    note.config_sha256=configHash;note.dataset_manifest_sha256=sha(manifestRaw);note.parent_candidate_sha256=sha(parentRaw);
  }
  check(Date.now()<deadline,'Pilot deadline passed while preparing');
  const jobHash=await put(jobPath,job); await put(resolve(stageRoot,'plan.json'),{...note,job_sha256:jobHash});
  return {status:'DRAFT_NOT_STARTED',stage,run_root:stageRoot,config:configPath,config_sha256:configHash,
    job:jobPath,job_sha256:jobHash,split_map:splitPath,deadline_epoch_ms:deadline,
    start_command:[process.execPath,supervisor,'--job',jobPath,'--detach']};
}
console.log(JSON.stringify(await prepare(process.argv.slice(2))));
