// Isolated preparation of the frozen 32-game final protocol; never starts games.
import { createHash } from 'node:crypto';
import { mkdir, open, readFile, realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';
import { selectRound2Openings } from './prepare-native-search-round-v2.mjs';
import { inspectNativePolicyValueParentEvidence } from './train-native-policy-value-v1.mjs';
import { validNativePvProfile } from './native-pv-arena-adapter-v1.mjs';
import { sources as arenaSources } from './run-ai-baseline-arena-20261117.mjs';

const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../..');
const arena=resolve(repo,'web/tools/run-ai-baseline-arena-20261117.mjs'),supervisor=resolve(repo,'web/tools/supervise-ai-experiment-20261117.mjs');
const openingSource=resolve(repo,'web/tools/prepare-native-search-round-v2.mjs');
const gailManifest=resolve(repo,'web/web前端/assets/research-ai/model-free-manifest.json');
const gailAsset=resolve(repo,'web/web前端/assets/research-ai/gail-all-sizes.f32');
const start=1794998400277,deadline=1795034400277,oldSha='44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9';
const hashes=['0f8705f4a227d87f84a77af9c35dfb1ce5c4d9f6efb2be048f5344364b1a8790',
 '9218c8674cb78691d40c19f3943f24a1623657fb2beeae46ec3b21af863a466b',
 '12340e2ef1e5c0b9e72df3fb51e34ff2d47fab65c1c74cff85ecef01eee825ce',
 'cf8fbc3a89bc4880ae4e55730a0c917d15d82fd4b031e51441f97982757a0d0c'];
const settings={gridSize:11,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',rootMode:'classic',
 deferTerritoryUpdates:true,protectionRule:'duel-first-unprotected-v1'};
const expectedSearch={timeLimitMs:10000,searchTimeMs:7500,maxSimulations:1024,maxNodes:2048,maxDepth:16,
 cPuct:1.4,priorMix:0.05,proofTimeMs:75};
const sha=x=>createHash('sha256').update(x).digest('hex'),hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const norm=x=>process.platform==='win32'?resolve(x).toLowerCase():resolve(x),inside=(p,r)=>norm(p).startsWith(norm(r)+sep);
const check=(condition,message)=>{if(!condition)throw Error(message);};
async function physical(path){check(isAbsolute(path??'')&&norm(await realpath(path))===norm(path)&&(await stat(path)).isFile(),
 'Expected physical absolute file');return readFile(path);}
async function putExact(path,value){
 const raw=Buffer.from(JSON.stringify(value,null,2)+'\n');let f;
 try{f=await open(path,'wx');try{await f.writeFile(raw);await f.sync();}finally{await f.close();}}
 catch(e){if(e.code!=='EEXIST')throw e;check((await readFile(path)).equals(raw),`Existing file conflicts: ${path}`);}
 return sha(raw);
}
async function candidate(pin){
 check(pin&&isAbsolute(pin.path??'')&&hex(pin.sha256),'Invalid candidate pin');
 const path=resolve(pin.path),details=await inspectNativePolicyValueParentEvidence(path,pin.sha256,{size:11,testOnly:false});
 const files=[path,...details.files];for(const file of files)await physical(file);
 check(sha(await physical(path))===pin.sha256,'Candidate bytes changed');
 return {path,sha256:pin.sha256,files,details};
}
function profile(pin,search){const p={strategy:'native-pv-puct-v1',candidatePath:pin.path,candidateSha256:pin.sha256,testOnly:false,...search};
 check(validNativePvProfile(p),'Invalid search profile');return p;}
function paired(opening,other){return [[0,other],[other,0]].map(([black,white])=>({
 id:`opening-${opening}-black-${black}-white-${white}`,openingId:opening,blackProfileIndex:black,whiteProfileIndex:white}));}

export async function prepareNativeFinalEvaluation({specPath,windowPath,batch}){
 check(isAbsolute(specPath??'')&&isAbsolute(windowPath??'')&&[1,2].includes(batch),'Expected absolute spec/window and batch 1 or 2');
 const specRaw=await physical(specPath),windowRaw=await physical(windowPath),spec=JSON.parse(specRaw),window=JSON.parse(windowRaw);
 check(spec.schema==='native-search-final-evaluation-v1'&&spec.start_epoch_ms===start&&spec.deadline_epoch_ms===deadline
  &&window.schema==='lifeline-authorized-compute-window-v1'&&window.start_epoch_ms===start&&window.deadline_epoch_ms===deadline
  &&Date.now()>=start&&Date.now()<deadline,'Invalid or expired fixed authorized window');
 check(spec.roots&&[spec.roots.eval_1,spec.roots.eval_2].every(isAbsolute)
  &&norm(spec.roots.eval_1)!==norm(spec.roots.eval_2)
  &&[spec.roots.eval_1,spec.roots.eval_2].every(p=>['working/tmp','working/local_artifacts'].some(x=>inside(p,resolve(repo,x)))),
 'Evaluation roots must be distinct local scratch paths');
 check(spec.eval&&same(spec.eval.search,expectedSearch)&&spec.eval.opponentTimeMs===7500
  &&same(spec.eval.opponents,['old_c','minimax3','minimax4','gail'])&&spec.old_c?.sha256===oldSha,
 'Final opponents or budgets differ from frozen reference');
 const openings=selectRound2Openings().evaluation;
 check(openings.length===4&&openings.every((o,i)=>o.id===`r2-eval-${i+1}`&&o.state_sha256===hashes[i])
  &&same(spec.openings,openings),'Four frozen opening prefixes or hashes differ');
 const chosen=await candidate(spec.eval.candidate),old=await candidate(spec.old_c);
 const manifest=JSON.parse(await physical(gailManifest)),asset=await physical(gailAsset);
 check(manifest.models?.some(x=>x.id==='gail-all-sizes'&&x.asset==='gail-all-sizes.f32'&&x.asset_sha256===sha(asset)),
 'GAIL manifest or model asset changed');
 const selected=openings.slice((batch-1)*2,batch*2),rows=selected.map(({id,actions})=>({id,actions}));
 const profiles=[profile(chosen,spec.eval.search),profile(old,spec.eval.search),
  {strategy:'minimax',depth:3,timeLimitMs:7500},{strategy:'minimax',depth:4,timeLimitMs:7500},
  {strategy:'model-free',modelId:'gail-all-sizes',timeLimitMs:7500}];
 const schedule=rows.flatMap(row=>[1,2,3,4].flatMap(i=>paired(row.id,i)));
 check(schedule.length===16,'Unexpected final game count');
 const config={schema:'lifeline-baseline-arena-v6-native-pv',description:'Fixed final evaluation; no product admission',
  settings,profiles,timeoutMs:10000,maxPlies:200,openings:rows,schedule};
 const runRoot=resolve(spec.roots[`eval_${batch}`]);
 await mkdir(dirname(runRoot),{recursive:true});check(norm(await realpath(dirname(runRoot)))===norm(dirname(runRoot)),'Redirected job parent');
 await mkdir(runRoot,{recursive:true});check(norm(await realpath(runRoot))===norm(runRoot),'Redirected job root');
 const configPath=resolve(runRoot,'config.json'),jobPath=resolve(runRoot,'job.json');
 const sources=await arenaSources(config,{sourceHashes:{}},{sourceHashes:{}});
 const sourceFiles=[...new Set([self,openingSource,resolve(specPath),resolve(windowPath),arena,supervisor,
  gailManifest,gailAsset,...chosen.files,...old.files,...Object.keys(sources)])].sort();
 const recorded={};for(const file of sourceFiles)recorded[file]=sha(await physical(file));
 check(sha(await physical(specPath))===sha(specRaw)&&sha(await physical(windowPath))===sha(windowRaw)
  &&Date.now()<deadline,'Spec/window changed or deadline expired');
 const configHash=await putExact(configPath,config);
 const command=[process.execPath,arena,'--config',configPath,'--run-root',runRoot];
 const job={schema:'lifeline-supervised-job-v1',run_root:runRoot,cwd:repo,command,
  identity_files:[...new Set([supervisor,...sourceFiles,configPath])].sort(),max_wall_seconds:36000,
  absolute_deadline_epoch_ms:deadline,worker_wall_seconds:36000,max_restarts:2,max_no_progress_exits:2,poll_ms:1000,stop_grace_seconds:5};
 const jobHash=await putExact(jobPath,job);
 const plan={schema:'lifeline-native-final-evaluation-plan-v1',status:'DRAFT_NOT_STARTED',batch,start_epoch_ms:start,
  deadline_epoch_ms:deadline,spec_sha256:sha(specRaw),window_sha256:sha(windowRaw),candidate_sha256:chosen.sha256,
  old_c_sha256:old.sha256,openings:selected,all_opening_hashes:hashes,opponents:spec.eval.opponents,
  games:schedule.length,config_sha256:configHash,job_sha256:jobHash,source_hashes:recorded,
  limitation:'Post-prefix development assessment; check actual training trajectory overlap before calling openings held out.'};
 await putExact(resolve(runRoot,'plan.json'),plan);
 for(const [file,hash] of Object.entries(recorded))check(sha(await physical(file))===hash,`Source changed while preparing: ${file}`);
 return {status:'DRAFT_NOT_STARTED',batch,run_root:runRoot,config:configPath,config_sha256:configHash,job:jobPath,
  job_sha256:jobHash,deadline_epoch_ms:deadline,start_command:[process.execPath,supervisor,'--job',jobPath,'--detach']};
}
if(process.argv[1]&&resolve(process.argv[1])===self){
 const a=process.argv.slice(2),flags=['--spec','--window','--batch'];
 check(a.length===6&&flags.every(f=>a.filter(x=>x===f).length===1),'Required --spec ABS --window ABS --batch 1|2');
 const get=f=>a[a.indexOf(f)+1];console.log(JSON.stringify(await prepareNativeFinalEvaluation({specPath:get('--spec'),windowPath:get('--window'),batch:Number(get('--batch'))})));
}
