// Metadata and immutable-job preparation only. Never imports an engine/model,
// runs a game, launches a supervisor or changes a previous artifact.
import {createHash} from 'node:crypto';
import {open,mkdir,readFile,realpath} from 'node:fs/promises';
import {dirname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const base=resolve(repo,'working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277');
const template=resolve(repo,'working/task/high-level-ai-20261117/DEFENSE-QUALITY-PILOT-1-CONFIG-20261119.json');
const expectedTemplate='d4f1bcdd791aae55977de26b018019569d52c583ea28653dd4b128bb8f7b8ac5';
const parentSha='d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15';
const deadline=1795034400277,start=1794998400277,minimumRemainingMs=75*60*1000;
const sha=x=>createHash('sha256').update(x).digest('hex');
const norm=x=>process.platform==='win32'?resolve(x).toLowerCase():resolve(x);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const check=(ok,message)=>{if(!ok)throw Error(message);};
const read=async p=>readFile(p),json=async p=>JSON.parse(await read(p));
async function absent(path){try{await readFile(path);return false;}catch(e){if(e.code==='ENOENT')return true;throw e;}}
const loop=resolve(repo,'web/tools/run-native-selfplay-loop-v1.mjs');
const supervisor=resolve(repo,'web/tools/supervise-ai-experiment-20261117.mjs');
const runRoot=resolve(base,'defense-quality-pilot-1');
const browserRoot=resolve(repo,'working/tmp/high-level-ai-20261117/native-pv-v2-browser-supervised-20261119');
function unseal(value){const {integrity,...body}=value;check(typeof integrity==='string'&&sha(JSON.stringify(body))===integrity,'Corrupt sealed evidence');return body;}
async function staticAudit(){
 const raw=await read(template);check(sha(raw)===expectedTemplate,'Draft config changed');const c=JSON.parse(raw);
 const baseline=await json(resolve(base,'auto-loop-1-config.json'));
 const e1=await json(resolve(base,'auto-loop-1/g001/final-eval-1/config.json'));
 const e2=await json(resolve(base,'auto-loop-1/g001/final-eval-2/config.json'));
 const evals=[...e1.openings,...e2.openings],valid=baseline.dataTemplate.config.openings.find(x=>x.id==='r2-data-09');
 check(norm(c.runRoot)===norm(runRoot)&&c.best.sha256===parentSha&&same(c.best,baseline.best)
   &&c.maxGenerations===1&&c.dataSeed===20261122&&c.replay.maxBatches===2&&c.replay.maxGames===40
   &&c.fit.updates===300&&c.fit.seed===20261122&&c.fit.batchSize===32&&c.fit.learningRate===0.0001,
   'Unexpected pilot training settings');
 check(c.windowSha256===baseline.windowSha256&&norm(c.windowPath)===norm(baseline.windowPath)
   &&same(c.initialBatches,baseline.initialBatches)&&c.initialBatches.length===1
   &&c.initialBatches[0].sha256==='2053d529ec424da2a5fccc165cea3b0a34d94537fec5604434dc5c2d1e1ab726',
   'Unexpected window or replay input');
 const p=c.dataTemplate.config, split=c.dataTemplate.splitMap;
 check(p.schema==='lifeline-baseline-arena-v7-native-selfplay'&&p.timeoutMs===10000&&p.maxPlies===200
   &&p.dataPolicy.selection==='root-visits-temperature-1'&&p.dataPolicy.seed===20261122
   &&p.profiles.length===4&&p.profiles[2].strategy==='minimax'&&p.profiles[2].depth===3
   &&p.profiles[2].timeLimitMs===7500&&p.profiles[3].strategy==='model-free', 'Unexpected behavior profiles');
 const search={timeLimitMs:10000,searchTimeMs:7500,maxSimulations:1024,maxNodes:2048,maxDepth:16,cPuct:1.4,priorMix:0.05,proofTimeMs:75};
 for(const x of p.profiles.slice(0,2))check(x.strategy==='native-pv-puct-v1'&&norm(x.candidatePath)===norm(c.best.path)
   &&x.candidateSha256===parentSha&&x.testOnly===false&&Object.entries(search).every(([k,v])=>x[k]===v), 'Unexpected candidate data budget');
 check(same(p.openings,[...evals,valid])&&evals.length===4&&split.schema==='lifeline-arena-opening-split-v1'
   &&same(split.splits,Object.fromEntries([...evals.map(x=>[x.id,'train']),[valid.id,'validation']]))
   &&baseline.dataTemplate.splitMap.splits[valid.id]==='validation','Unexpected openings/splits');
 const schedule=[];for(const x of evals)for(const [b,w] of [[0,2],[2,0]])schedule.push({id:`opening-${x.id}-black-${b}-white-${w}`,openingId:x.id,blackProfileIndex:b,whiteProfileIndex:w});
 for(const [b,w] of [[0,1],[1,0]])schedule.push({id:`opening-${valid.id}-black-${b}-white-${w}`,openingId:valid.id,blackProfileIndex:b,whiteProfileIndex:w});
 check(same(p.schedule,schedule)&&same(c.dev,baseline.dev)&&c.dev.selection.minimumScore===6
   &&c.dev.selection.minimumIncumbentScore===2,'Unexpected data schedule/dev gate');
 const pins={...baseline.source_pins};for(const x of baseline.dataTemplate.config.profiles.slice(0,2)){
   check(pins[x.candidatePath]===x.candidateSha256,'Baseline candidate pin absent');delete pins[x.candidatePath];}
 pins[c.best.path]=parentSha;
 check(Object.keys(pins).length===96&&same(c.source_pins,Object.fromEntries(Object.entries(pins).sort(([a],[b])=>a.localeCompare(b)))),
   'Pilot closure differs from baseline candidate-path substitution');
 const manifestRaw=await read(c.initialBatches[0].manifestPath),manifest=JSON.parse(manifestRaw);
 check(sha(manifestRaw)===c.initialBatches[0].sha256,'Round2 manifest mismatch');
 const validationFirst=valid.actions[0],firstSeen=new Map();
 for(const meta of Object.values(manifest.lineage.first_action_groups))
   if(same(meta.first_action,validationFirst))check(meta.split==='validation','Old explicit first-action split conflict');
 for(const row of manifest.records){
   if(firstSeen.has(row.game_group))continue;
   const path=resolve(dirname(c.initialBatches[0].manifestPath),row.trajectory.path);
   check(path.startsWith(dirname(c.initialBatches[0].manifestPath)+sep),'Old trajectory path escaped');
   const rawTrajectory=await read(path);check(sha(rawTrajectory)===row.trajectory.sha256,'Old trajectory hash mismatch');
   const trajectory=JSON.parse(rawTrajectory);firstSeen.set(row.game_group,true);
   if(row.split==='train')check(!same(trajectory.actions[0]?.point,validationFirst.point),
     'Old train actual first action matches pilot validation first action');
 }
 check(firstSeen.size===30,'Expected 30 original games');
 const windowRaw=await read(c.windowPath),window=JSON.parse(windowRaw);
 check(sha(windowRaw)===c.windowSha256&&window.start_epoch_ms===start&&window.deadline_epoch_ms===deadline,'Window mismatch');
 const receiptPath=resolve(base,'round-2/joint/fit-receipt.json'),receiptRaw=await read(receiptPath),receipt=JSON.parse(receiptRaw);
 const candidateRaw=await read(c.best.path),candidate=JSON.parse(candidateRaw).body;
 check(sha(candidateRaw)===parentSha&&receipt.candidate_sha256===parentSha&&receipt.identity===candidate.identity
   &&receipt.completed_updates===candidate.step&&receipt.status==='FIT_COMPLETE_NOT_ADMITTED'&&receipt.runtime_admitted===false,
   'Parent/fit receipt mismatch');
 return {config:c,raw,receiptPath,manifestPath:c.initialBatches[0].manifestPath,validation_opening:valid.id,
   source_pins:Object.keys(c.source_pins).length,old_games:firstSeen.size};
}
async function verifyGate(){
 check(Date.now()>=start&&deadline-Date.now()>=minimumRemainingMs,'Less than 75 minutes remain or window has not started');
 const inputs=[];
 for(const [i,expected] of [[1,'e9de794012e62a164db59896371b3ee0355c634ba0fd52ce600949088394c364'],
   [2,'7fecc6c7594170513d9260bafcb6d2817bbdd5ed293a6f7bcf39ebb079568b10']]){
   const root=resolve(base,`auto-loop-1/g001/final-eval-${i}`),paths=['config.json','supervisor-state.json','progress.json'].map(x=>resolve(root,x));
   const raws=await Promise.all(paths.map(read)),cfg=JSON.parse(raws[0]),sup=unseal(JSON.parse(raws[1])),progress=JSON.parse(raws[2]);
   check(sha(raws[0])===expected&&cfg.schedule.length===16&&cfg.profiles[0].candidateSha256===parentSha
     &&sup.status==='COMPLETE'&&sup.worker_pid==null&&progress.status==='COMPLETE'&&progress.completed_games===16,
   `Final evaluation batch ${i} is not complete`);
   inputs.push(...paths.map((path,n)=>({path,sha256:sha(raws[n])})));
 }
 const browser=resolve(browserRoot,'browser-report.json'),bs=resolve(browserRoot,'supervisor-state.json');
 const br=await read(browser),sr=await read(bs),b=JSON.parse(br),s=unseal(JSON.parse(sr));
 check(b.candidate_sha256===parentSha&&b.bundle_version==='580a710637ce3a6efe74f32ffb847419e9fd3509be7f6146fa20651a04da3d94'
   &&['PASS_SCOPED_REAL_CHROMIUM','FAIL','INCOMPLETE_DEADLINE'].includes(b.status)
   &&['COMPLETE','FATAL','RETRY_EXHAUSTED','BUDGET_EXHAUSTED'].includes(s.status)&&s.worker_pid==null,
   'Browser acceptance has not reached a recorded terminal state');
 inputs.push({path:browser,sha256:sha(br)},{path:bs,sha256:sha(sr)});
 const alias=resolve(base,'value-history-successors-20261119/report.json'),ar=await read(alias),a=JSON.parse(ar);
 check(a.schema==='lifeline-native-history-one-step-audit-v1'
   &&a.pairs_report_sha256==='bd784f05a047c73c516eb3c2dfb0e99cd117180628a4db0724f89dfd3fa951ef'
   &&a.deadline_epoch_ms===deadline&&(a.status==='COMPLETE_SINGLE_STEP_SCOPE'
     ||a.status==='PARTIAL_UNKNOWN'&&a.incomplete_reason==='cooperative deadline reached'),
   'Alias audit missing, incomplete for unverified evidence, or wrong identity');
 inputs.push({path:alias,sha256:sha(ar)});
 check(deadline-Date.now()>=minimumRemainingMs,'Less than 75 minutes remain');
 return {remaining_ms:deadline-Date.now(),browser_status:b.status,alias_status:a.status,inputs};
}
async function writeNew(path,bytes){const file=await open(path,'wx');try{await file.writeFile(bytes);await file.sync();}finally{await file.close();}}
async function main(){
 const mode=process.argv[2];check(process.argv.length===3&&['--check-static','--prepare','--check-ready'].includes(mode),'Use --check-static | --prepare | --check-ready');
 const audit=await staticAudit();
 if(mode==='--check-static'){console.log(JSON.stringify({status:'STATIC_CONFIG_OK_NOT_STARTED',source_pins:audit.source_pins,old_games:audit.old_games,validation_opening:audit.validation_opening,
   limitation:'No native engine, model, dynamic source-closure recomputation, game or training was run; cross-split states remain subject to actual merge.'}));return;}
 const gate=await verifyGate();
 if(mode==='--check-ready'){
   const jobPath=resolve(runRoot,'job.json'),configPath=resolve(runRoot,'config.json'),jobRaw=await read(jobPath);
   const j=JSON.parse(jobRaw),configRaw=await read(configPath),plan=await json(resolve(runRoot,'plan.json'));
   check(plan.schema==='lifeline-defense-quality-pilot-plan-v1'&&plan.status==='PREPARED_NOT_STARTED'
     &&plan.job_sha256===sha(jobRaw)&&plan.config_sha256===expectedTemplate
     &&sha(configRaw)===expectedTemplate&&norm(j.run_root)===norm(runRoot)&&j.absolute_deadline_epoch_ms===deadline
     &&same(j.command,[process.execPath,loop,'--config',configPath,'--config-sha256',expectedTemplate]),'Prepared job/config mismatch');
   for(const entry of plan.gate.inputs)check(sha(await read(entry.path))===entry.sha256,'Prepared gate evidence changed');
   for(const [path,expected] of Object.entries(audit.config.source_pins))check(sha(await read(path))===expected,`Pinned source drift: ${path}`);
   for(const name of ['PAUSE','STOP','supervisor-state.json','cycle-checkpoint.json'])
     check(await absent(resolve(runRoot,name)),`Initial launch blocked by ${name}`);
   check(deadline-Date.now()>=minimumRemainingMs,'Less than 75 minutes remain immediately before start');
   console.log(JSON.stringify({status:'GATE_OK_NOT_STARTED',remaining_ms:deadline-Date.now(),job:jobPath,job_sha256:sha(jobRaw),browser_status:gate.browser_status,alias_status:gate.alias_status}));return;
 }
 for(const [path,expected] of Object.entries(audit.config.source_pins))check(sha(await read(path))===expected,`Pinned source drift: ${path}`);
 check(sha(await read(audit.config.best.path))===parentSha&&sha(await read(audit.manifestPath))===audit.config.initialBatches[0].sha256,'Pinned input drift');
 const receipt=await json(audit.receiptPath),parentConfig=resolve(base,'round-2/joint/config.json');
 check(sha(await read(parentConfig))===receipt.config_sha256,'Parent config drift');
 check(norm(await realpath(base))===norm(base),'Scratch root redirected');
 check(deadline-Date.now()>=minimumRemainingMs,'Less than 75 minutes remain before preparation');
 await mkdir(runRoot);const configPath=resolve(runRoot,'config.json'),jobPath=resolve(runRoot,'job.json');
 await writeNew(configPath,audit.raw);
 const identities=[...new Set([...Object.keys(audit.config.source_pins),template,configPath,audit.config.windowPath,
   audit.manifestPath,audit.receiptPath,parentConfig,supervisor,...gate.inputs.map(x=>x.path)])].sort();
 const job={schema:'lifeline-supervised-job-v1',run_root:runRoot,cwd:repo,
   command:[process.execPath,loop,'--config',configPath,'--config-sha256',expectedTemplate],identity_files:identities,
   max_wall_seconds:36000,absolute_deadline_epoch_ms:deadline,worker_wall_seconds:36000,
   max_restarts:3,max_no_progress_exits:3,poll_ms:1000,stop_grace_seconds:5};
 const jobRaw=Buffer.from(JSON.stringify(job,null,2)+'\n');await writeNew(jobPath,jobRaw);
 const plan={schema:'lifeline-defense-quality-pilot-plan-v1',status:'PREPARED_NOT_STARTED',config_sha256:expectedTemplate,
   job_sha256:sha(jobRaw),deadline_epoch_ms:deadline,minimum_remaining_ms:minimumRemainingMs,gate,
   limitation:'Metadata/source checks only; source closure and real data validity still checked by the frozen loop. No model, game, training, login hook or supervisor started.'};
 await writeNew(resolve(runRoot,'plan.json'),Buffer.from(JSON.stringify(plan,null,2)+'\n'));
 console.log(JSON.stringify({status:plan.status,run_root:runRoot,job:jobPath,job_sha256:plan.job_sha256,remaining_ms:gate.remaining_ms,
   next:'Install scoped login guard, then rerun --check-ready immediately before a deliberate supervised launch.'}));
}
try{await main();}catch(e){console.error(e.message);process.exitCode=1;}
