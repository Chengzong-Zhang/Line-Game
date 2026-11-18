// Read completed reference evidence and freeze a development choice; no play or training.
import { createHash, randomUUID } from 'node:crypto';
import { link, open, readFile, realpath, stat, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';
import { unseal } from './neural-posttraining-data.mjs';
import { inspectNativePolicyValueParentEvidence } from './train-native-policy-value-v1.mjs';
import { validNativePvProfile } from './native-pv-arena-adapter-v1.mjs';
import { scoreNativeGenerationDev } from './run-native-selfplay-loop-v1.mjs';

const self=fileURLToPath(import.meta.url), repo=resolve(dirname(self),'../..');
const supervisor=resolve(repo,'web/tools/supervise-three-player-job.mjs');
const guardian=resolve(repo,'web/tools/windows-job-guardian-20261117.ps1');
const deadline=1795034400277, sha=x=>createHash('sha256').update(x).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const check=(ok,message)=>{if(!ok)throw Error(message);};
const norm=p=>process.platform==='win32'?resolve(p).toLowerCase():resolve(p);
const inside=(p,base)=>norm(p).startsWith(norm(base)+sep);
async function physical(path){
  check(isAbsolute(path??'')&&norm(await realpath(path))===norm(path)&&(await stat(path)).isFile(),
    'Expected physical absolute file: '+path);return readFile(path);
}
async function optional(path){try{return await physical(path);}catch(e){if(e.code==='ENOENT')return null;throw e;}}
function candidateProfile(p){
  check(validNativePvProfile(p)&&p.testOnly===false,'Invalid native profile');return p;
}
function validateConfig(config){
  check(config?.schema==='lifeline-baseline-arena-v6-native-pv'&&Array.isArray(config.profiles)
    &&config.profiles.length===5&&Array.isArray(config.openings)&&config.openings.length===1
    &&config.openings[0].id==='canonical-reference'&&same(config.openings[0].actions,[])
    &&Array.isArray(config.schedule)&&config.schedule.length===8,'Expected canonical reference configuration');
  const [candidate,old,m3,m4,gail]=config.profiles;candidateProfile(candidate);candidateProfile(old);
  const fields=['timeLimitMs','searchTimeMs','maxSimulations','maxNodes','maxDepth','cPuct','priorMix','proofTimeMs'];
  check(fields.every(k=>candidate[k]===old[k])&&candidate.timeLimitMs===config.timeoutMs
    &&m3?.strategy==='minimax'&&m3.depth===3&&m4?.strategy==='minimax'&&m4.depth===4
    &&gail?.strategy==='model-free'&&gail.modelId==='gail-all-sizes'
    &&Number.isInteger(m3.timeLimitMs)&&m3.timeLimitMs===m4.timeLimitMs&&m3.timeLimitMs===gail.timeLimitMs
    &&m3.timeLimitMs>=25&&m3.timeLimitMs<=config.timeoutMs,'Reference opponent or budget mismatch');
  const expected=[];for(let i=1;i<=4;i++)for(const [b,w] of [[0,i],[i,0]])
    expected.push({id:`opening-canonical-reference-black-${b}-white-${w}`,openingId:'canonical-reference',blackProfileIndex:b,whiteProfileIndex:w});
  check(same(config.schedule,expected),'Reference schedule differs');
  return {candidate,old};
}
function withoutCandidate(config){
  const result=structuredClone(config);result.profiles[0].candidatePath='<candidate>';result.profiles[0].candidateSha256='<candidate>';
  return result;
}

// Eligibility and ranking logic, independently fixture-testable with no game engine.
export function selectReferenceScores(rows){
  check(Array.isArray(rows)&&rows.length===2&&same(rows.map(r=>r.mode),['head_only','joint'])
    &&rows.every(r=>['COMPLETE','FATAL','RETRY_EXHAUSTED'].includes(r.status)),
  'Both reference batches must reach allowed terminal supervisor states');
  const qualified=rows.filter(r=>r.status==='COMPLETE');
  for(const r of qualified)check(Number.isFinite(r.total)&&Number.isFinite(r.minimax)
    &&Number.isFinite(r.minimum_seat),'Missing completed reference scores');
  qualified.sort((a,b)=>b.total-a.total||b.minimax-a.minimax||b.minimum_seat-a.minimum_seat
    ||(a.mode==='head_only'?-1:1));
  return {selected:qualified[0]?.mode??null,ranked:qualified.map(r=>r.mode)};
}
async function inspectReference(root,mode){
  check(isAbsolute(root??'')&&norm(await realpath(root))===norm(root)&&(await stat(root)).isDirectory(),
    'Reference root must be physical and absolute');
  root=resolve(root);const hashes={},read=async path=>{const bytes=await physical(path),digest=sha(bytes);
    check(!Object.hasOwn(hashes,path)||hashes[path]===digest,'Input changed between reads: '+path);hashes[path]=digest;return bytes;};
  const configPath=resolve(root,'config.json'),jobPath=resolve(root,'job.json');
  const config=JSON.parse(await read(configPath)), {candidate,old}=validateConfig(config);
  const jobRaw=await read(jobPath),job=JSON.parse(jobRaw),state=unseal(JSON.parse(await read(resolve(root,'supervisor-state.json'))));
  check(job.schema==='lifeline-supervised-job-v1'&&norm(job.run_root)===norm(root)&&isAbsolute(job.cwd??'')
    &&job.absolute_deadline_epoch_ms===deadline&&Array.isArray(job.identity_files)&&Array.isArray(job.command)
    &&job.identity_files.some(p=>norm(resolve(job.cwd,p))===norm(configPath))
    &&job.command.includes(configPath)&&job.command.includes(root)
    &&['COMPLETE','FATAL','RETRY_EXHAUSTED'].includes(state.status)&&state.active_attempt===null&&state.worker_pid===null,
    'Reference supervisor is not in an allowed terminal state');
  const identityFiles={},ordered=[supervisor,...(process.platform==='win32'?
    [guardian,resolve(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),process.execPath]:[]),
    ...job.identity_files.map(p=>resolve(job.cwd,p))];
  for(const path of ordered)identityFiles[path]=sha(await read(path));
  check(state.identity===sha(JSON.stringify({raw_job_sha256:sha(jobRaw),identity_files:identityFiles})),
    'Reference job identity or source bytes changed');
  for(const p of [candidate,old])check(Object.entries(identityFiles).some(([path,digest])=>
    norm(path)===norm(p.candidatePath)&&digest===p.candidateSha256),'Candidate is not pinned in job identity');
  const pin={path:resolve(candidate.candidatePath),sha256:candidate.candidateSha256};
  const detail=await inspectNativePolicyValueParentEvidence(pin.path,pin.sha256,{size:11,testOnly:false});
  for(const file of [pin.path,...detail.files])await read(file);
  const receipt=JSON.parse(await read(resolve(dirname(pin.path),'fit-receipt.json'))),body=detail.body;
  check(body.config?.mode===mode&&Number.isSafeInteger(body.config.totalUpdates)
    &&body.step===body.config.totalUpdates&&receipt.completed_updates===body.step
    &&hex(body.parent_candidate_sha256)&&hex(body.dataset_manifest_sha256),'Candidate fit is not complete');
  let score=null,checkpointRaw=await optional(resolve(root,'checkpoint.json'));
  if(checkpointRaw)hashes[resolve(root,'checkpoint.json')]=sha(checkpointRaw);
  if(state.status==='COMPLETE'){
    check(checkpointRaw,'Missing completed checkpoint');const checkpoint=JSON.parse(checkpointRaw),cp=unseal(checkpoint);
    const progress=JSON.parse(await read(resolve(root,'progress.json')));
    check(progress.status==='COMPLETE'&&progress.completed_games===8&&progress.planned_games===8
      &&progress.identity===cp.identity&&state.worker_identity===cp.identity,'Completed progress/checkpoint identity mismatch');
    const result=scoreNativeGenerationDev(config,checkpoint,{minimumScore:6,minimumIncumbentScore:2});
    const seats={BLACK:0,WHITE:0};
    for(let i=0;i<8;i++){
      const game=cp.games[i],seat=config.schedule[i].blackProfileIndex===0?'BLACK':'WHITE';
      seats[seat]+=game.result.outcome.leaders.length===2?.5:game.result.outcome.leaders[0]===seat?1:0;
    }
    score={total:result.score,minimax:result.by_opponent[2].score+result.by_opponent[3].score,
      minimum_seat:Math.min(seats.BLACK,seats.WHITE),by_seat:seats,by_opponent:result.by_opponent,
      planned_games:8,natural_games:8};
  }
  return {mode,status:state.status,candidate:pin,old:{path:resolve(old.candidatePath),sha256:old.candidateSha256},
    parent_sha256:body.parent_candidate_sha256,dataset_manifest_sha256:body.dataset_manifest_sha256,
    score,config,hashes};
}

export async function selectNativeReferenceCandidate({headRoot,jointRoot,output,deadlineEpochMs}){
  check(deadlineEpochMs===deadline&&Date.now()<deadline&&isAbsolute(output??''),'Invalid or expired selection deadline');
  const target=resolve(output),parent=dirname(target);
  check(['working/tmp','working/local_artifacts'].some(base=>inside(target,resolve(repo,base)))
    &&norm(await realpath(parent))===norm(parent)&&(await stat(parent)).isDirectory(),'Output must be in physical scratch');
  const [head,joint]=await Promise.all([inspectReference(headRoot,'head_only'),inspectReference(jointRoot,'joint')]);
  check(head.parent_sha256===joint.parent_sha256&&head.dataset_manifest_sha256===joint.dataset_manifest_sha256
    &&same(head.old,joint.old)&&head.old.sha256===head.parent_sha256
    &&same(withoutCandidate(head.config),withoutCandidate(joint.config)),
    'Candidates have different parent, dataset, opponents, schedule or evaluation budget');
  const decision=selectReferenceScores([head,joint].map(r=>({mode:r.mode,status:r.status,...r.score})));
  const chosen=decision.selected===null?null:[head,joint].find(r=>r.mode===decision.selected).candidate;
  const hashes={...head.hashes,...joint.hashes};
  for(const [path,expected] of Object.entries(head.hashes))if(Object.hasOwn(joint.hashes,path))
    check(joint.hashes[path]===expected,'Shared input changed between reads');
  for(const path of [self,resolve(repo,'web/tools/run-native-selfplay-loop-v1.mjs'),
    resolve(repo,'web/tools/train-native-policy-value-v1.mjs'),resolve(repo,'web/tools/neural-posttraining-data.mjs'),
    resolve(repo,'web/tools/native-pv-arena-adapter-v1.mjs')])hashes[path]=sha(await physical(path));
  const outputValue={schema:'lifeline-native-reference-selection-v1',status:chosen?'SELECTED_NOT_ADMITTED':'NO_ELIGIBLE_CANDIDATE',
    selected:chosen?{...chosen,mode:decision.selected}:null,selected_mode:decision.selected,
    selected_candidate:chosen,ranked_modes:decision.ranked,
    candidates:[head,joint].map(({mode,status,candidate,score})=>({mode,status,candidate,score})),
    parent_sha256:head.parent_sha256,dataset_manifest_sha256:head.dataset_manifest_sha256,
    old_candidate:head.old,input_sha256:Object.fromEntries(Object.entries(hashes).sort(([a],[b])=>a.localeCompare(b))),
    deadline_epoch_ms:deadline,scope:'Development choice from canonical reference; no independent strength or product admission.'};
  for(const [path,expected] of Object.entries(hashes))check(sha(await physical(path))===expected,'Input changed before selection output');
  check(Date.now()<deadline,'Selection deadline expired');
  const temp=target+'.'+randomUUID()+'.tmp';let file;
  try{file=await open(temp,'wx');await file.writeFile(JSON.stringify(outputValue,null,2)+'\n');await file.sync();await file.close();file=null;
    await link(temp,target);
  }finally{if(file)await file.close();await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
  return {status:outputValue.status,selected:outputValue.selected,selected_mode:outputValue.selected_mode,
    selected_candidate:chosen,output:target};
}
async function main(args){
  const names=new Map([['--head-root','headRoot'],['--joint-root','jointRoot'],['--output','output'],['--deadline-epoch-ms','deadlineEpochMs']]),values={};
  for(let i=0;i<args.length;i++){
    let key=names.get(args[i]);if(args[i]==='--deadline-epoch-ms1795034400277'){key='deadlineEpochMs';check(!Object.hasOwn(values,key),'Duplicate option');values[key]=deadline;continue;}
    check(key&&!Object.hasOwn(values,key)&&args[i+1]!==undefined,'Invalid CLI option');values[key]=args[++i];
  }
  values.deadlineEpochMs=Number(values.deadlineEpochMs);
  console.log(JSON.stringify(await selectNativeReferenceCandidate(values)));
}
if(process.argv[1]&&resolve(process.argv[1])===self){try{await main(process.argv.slice(2));}catch(e){console.error(e.message);process.exitCode=1;}}
