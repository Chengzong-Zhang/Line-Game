// Frozen task-specific preparation. --check-static never opens a game, model, or output job.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir,readdir,realpath,lstat} from 'node:fs/promises';
import {resolve,dirname,basename,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const taskDir=resolve(repo,'working/task/high-level-ai-20261117');
const contractFiles={preparer:fileURLToPath(import.meta.url),original_preparer:resolve(taskDir,'prepare-defense-quality-transfer-screen-20261119.mjs'),reporter:resolve(taskDir,'report-defense-quality-transfer-screen-20261119.mjs'),protocol:resolve(taskDir,'DEFENSE-QUALITY-TRANSFER-SCREEN-PROTOCOL-20261119.md'),followup_protocol:resolve(taskDir,'PERSISTENT-INFERENCE-V2-FOLLOWUP-PROTOCOL-20261119.md'),followup_10h_protocol:resolve(taskDir,'PERSISTENT-INFERENCE-V2-FOLLOWUP-10H-20261119.md')};
const total=resolve(repo,'working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277');
const pilot=resolve(total,'defense-quality-pilot-1'),scratch=resolve(repo,'working/tmp/high-level-ai-20261117');
const seed=20261123;
const check=(v,m)=>{if(!v)throw Error(m)}, sha=b=>createHash('sha256').update(b).digest('hex'),digest=v=>sha(JSON.stringify(v));
const read=async p=>JSON.parse(await readFile(p,'utf8')); const bytes=async p=>sha(await readFile(p));
const sealed=x=>{const {integrity,...body}=x;check(integrity===digest(body),'Corrupt sealed state');return body};
const chooser=(pair,attempt,step,n)=>Number(BigInt('0x'+sha(`lifeline-transfer-openings-v1\0${seed}\0${pair}\0${attempt}\0${step}`))%BigInt(n));
const pidBelongs=(row,job)=>{if(!row)return false;check(typeof row.CommandLine==='string'&&row.CommandLine.length>0,'Cannot inspect supervisor command line');const norm=x=>x.replaceAll('/','\\').toLowerCase();const cmd=norm(row.CommandLine),target=norm(job),at=cmd.indexOf(target);return at>=0&&(at===0||/[\s"']/.test(cmd[at-1]))&&(at+target.length===cmd.length||/[\s"']/.test(cmd[at+target.length]))&&cmd.includes('supervise-three-player-job.mjs')};
const schedule=openings=>openings.flatMap(({id})=>[1,2].flatMap(op=>[[0,op],[op,0]].map(([b,w])=>({id:`opening-${id}-black-${b}-white-${w}`,openingId:id,blackProfileIndex:b,whiteProfileIndex:w}))));
const within=(parent,child)=>{const r=relative(parent,child);return r!==''&&r!=='..'&&!r.startsWith(`..${sep}`)&&!isAbsolute(r)};
// Window contents do not authenticate chat authorization; the coordinator creates the window only after explicit approval.
function validateWindow(w,now){
 check(w?.schema==='lifeline-authorized-compute-window-v1'&&typeof w.authorization==='string'&&w.authorization.trim().length>0
  &&typeof w.scope==='string'&&/(?:^|[^a-z0-9-])native-pv-followup-screen(?:$|[^a-z0-9-])/.test(w.scope)&&Number.isSafeInteger(w.start_epoch_ms)
  &&Number.isSafeInteger(w.deadline_epoch_ms)&&Number.isSafeInteger(w.max_wall_ms)
  &&w.max_wall_ms>0&&w.max_wall_ms<=36000000&&w.deadline_epoch_ms-w.start_epoch_ms===w.max_wall_ms
  &&w.start_epoch_ms!==1794998400277&&w.start_epoch_ms<=now&&w.deadline_epoch_ms-now>=900000,
 'Invalid, old, future, expired or insufficient independent compute window');
}
function parseArgs(args){
 check(['--prepare','--check-static'].includes(args[0]),'Expected --prepare or --check-static');
 if(args[0]==='--check-static'&&args.length===1)return {mode:args[0]};
 const flags=['--window','--window-sha','--out-root'];
 check(args.length===7&&flags.every(f=>args.filter(x=>x===f).length===1),'Required --window ABS --window-sha SHA --out-root ABS');
 const get=f=>args[args.indexOf(f)+1],windowPath=get('--window'),windowSha=get('--window-sha'),outPath=get('--out-root');
 check(isAbsolute(windowPath)&&isAbsolute(outPath)&&/^[a-f0-9]{64}$/.test(windowSha),'Invalid absolute paths or SHA');
 return {mode:args[0],windowPath,outPath,windowSha};
}
const opts=parseArgs(process.argv.slice(2));
if(opts.mode==='--check-static'){
 const s=schedule([{id:'a'},{id:'b'}]),now=1800000000000,valid={schema:'lifeline-authorized-compute-window-v1',authorization:'fixture',scope:'native-pv-followup-screen',start_epoch_ms:now-1000,deadline_epoch_ms:now+3599000,max_wall_ms:3600000};
 validateWindow(valid,now);
 validateWindow({...valid,deadline_epoch_ms:now+35999000,max_wall_ms:36000000},now);
 const invalid=[
  [{...valid,start_epoch_ms:1794998400277,deadline_epoch_ms:1795002000277},1794998400278],
  [{...valid,start_epoch_ms:now+1,deadline_epoch_ms:now+3600001},now],
  [{...valid,start_epoch_ms:now-3600001,deadline_epoch_ms:now-1},now],
  [{...valid,start_epoch_ms:now-1000,deadline_epoch_ms:now+36000000,max_wall_ms:36001000},now],
  [{...valid,schema:'wrong'},now], [{...valid,scope:'native-pv-v2-live-parity'},now],
  [{...valid,start_epoch_ms:now-3000000,deadline_epoch_ms:now+600000},now]
 ];
 check(invalid.every(([w,t])=>{try{validateWindow(w,t);return false}catch{return true}}),'Window rejection checks');
 const validArgs=['--check-static','--window',resolve(scratch,'new-window.json'),'--window-sha','a'.repeat(64),'--out-root',resolve(scratch,'fresh')];
 check(parseArgs(validArgs).mode==='--check-static'&&[validArgs.slice(0,-1),[...validArgs,'--out-root'],
  ['--prepare','--window','relative','--window-sha','a'.repeat(64),'--out-root',resolve(scratch,'fresh')],
  ['--prepare','--window',resolve(scratch,'new-window.json'),'--window-sha','bad','--out-root',resolve(scratch,'fresh')]]
  .every(a=>{try{parseArgs(a);return false}catch{return true}}),'Argument rejection checks');
 check(s.length===8&&new Set(s.map(x=>x.id)).size===8&&[1,2].every(op=>s.filter(x=>x.blackProfileIndex===0&&x.whiteProfileIndex===op).length===2&&s.filter(x=>x.whiteProfileIndex===0&&x.blackProfileIndex===op).length===2)
  &&chooser(0,0,0,67)===chooser(0,0,0,67)&&[1,2,67].every(n=>chooser(0,2,3,n)<n)
  &&within(scratch,resolve(scratch,'fresh'))&&!within(scratch,resolve(scratch,'../elsewhere'))
  &&pidBelongs(null,'C:/x/job.json')===false&&pidBelongs({CommandLine:'node supervise-three-player-job.mjs --job C:/x/job.json'},'C:/x/job.json')===true
  &&pidBelongs({CommandLine:'node unrelated.mjs'},'C:/x/job.json')===false&&pidBelongs({CommandLine:'node supervise-three-player-job.mjs --job C:/x/job.json2'},'C:/x/job.json')===false,'Static contract');
 if(!opts.windowPath){console.log(JSON.stringify({status:'PASS_PURE_METADATA',games:s.length,seed,window:'synthetic only'}));process.exit(0)}
}
const windowPath=await realpath(opts.windowPath),windowRaw=await readFile(windowPath);
check(sha(windowRaw)===opts.windowSha,'Window SHA mismatch');
const window=JSON.parse(windowRaw.toString('utf8'));validateWindow(window,Date.now());
const scratchPhysical=await realpath(scratch),oldPhysical=await realpath(total),outParent=await realpath(dirname(opts.outPath));
const out=resolve(outParent,basename(opts.outPath));
check(within(scratchPhysical,out)&&!within(oldPhysical,out)&&out!==oldPhysical,'Output must be physically inside scratch and outside old frozen root');
try{await lstat(out);throw Error('Output directory already exists')}catch(e){if(e.code!=='ENOENT')throw e}
const deadline=window.deadline_epoch_ms;
if(opts.mode==='--check-static'){console.log(JSON.stringify({status:'PASS_METADATA_WINDOW_PATH',games:8,seed,window_sha256:opts.windowSha,deadline_epoch_ms:deadline,out}));process.exit(0)}
const recheckWindow=async()=>{check(await bytes(windowPath)===opts.windowSha,'Window changed');validateWindow(window,Date.now())};
const config=await read(resolve(pilot,'config.json')),loop=sealed(await read(resolve(pilot,'cycle-checkpoint.json'))),progress=sealed(await read(resolve(pilot,'progress.json'))),sup=sealed(await read(resolve(pilot,'supervisor-state.json')));
check(loop.status==='COMPLETE'&&loop.phase==='complete'&&loop.completed_generations===1&&loop.active_job==null&&progress.status==='COMPLETE'&&progress.active_job==null&&sup.status==='COMPLETE'&&sup.worker_pid==null,'Pilot not fully complete or active child');
function liveSupervisor(pid,job){
 if(!Number.isInteger(pid)||pid<=0)return false;
 // A missing PID is safe; inaccessible or malformed CIM information fails closed.
 const script=`$p=Get-CimInstance Win32_Process -Filter 'ProcessId = ${pid}' -ErrorAction Stop; if ($null -eq $p) { 'null' } else { $p | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress }`;
 let row;try{row=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{encoding:'utf8',windowsHide:true,timeout:10000}).trim())}catch(e){throw Error(`Unable to inspect supervisor PID ${pid}: ${e.message}`)}
 return pidBelongs(row,job);
}
check(!liveSupervisor(sup.supervisor_pid,resolve(pilot,'job.json')),'Pilot supervisor still active');
async function walk(d){let ret=[];for(const e of await readdir(d,{withFileTypes:true})){const p=resolve(d,e.name);if(e.isDirectory())ret.push(...await walk(p));else if(e.name==='supervisor-state.json')ret.push(p)}return ret}
for(const p of await walk(resolve(pilot,'g001'))){const s=sealed(await read(p));check(['COMPLETE','STOPPED','PAUSED','FATAL','RETRY_EXHAUSTED','BUDGET_EXHAUSTED'].includes(s.status)&&s.worker_pid==null&&!liveSupervisor(s.supervisor_pid,resolve(dirname(p),'job.json')),`Child supervisor active: ${p}`)}
for(const [p,h] of Object.entries(config.source_pins)){check(await bytes(p)===h,`Pilot source drift: ${p}`)}
const fit=resolve(pilot,'g001/fit'),candidate=resolve(fit,'candidate.json'),parent=resolve(total,'round-2/joint/candidate.json'),parentHash='d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15',candidateHash='b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637';
check(await bytes(candidate)===candidateHash,'Frozen pilot candidate drift');
check(await bytes(parent)===parentHash,'Parent drift');
// Strictly bind three native fits, and stop at the older numerical/B ancestor.
const candidates=[candidate,parent,resolve(repo,'working/tmp/high-level-ai-20261117/native-pv-g11-pilot-1794989376574/fit/candidate.json')],ancestors=[],excluded=new Set(),trajectories=new Map();
for(let k=0;k<candidates.length;k++){
 const c=candidates[k],dir=dirname(c),r=await read(resolve(dir,'fit-receipt.json')),cfg=await read(resolve(dir,'config.json')),cHash=await bytes(c);
 check(r.schema==='lifeline-native-policy-value-fit-receipt-v1'&&r.status==='FIT_COMPLETE_NOT_ADMITTED'&&r.candidate_sha256===cHash&&r.config_sha256===await bytes(resolve(dir,'config.json'))&&r.manifest_sha256===cfg.manifestSha256&&r.parent_candidate_sha256===cfg.parentCandidateSha256&&r.completed_updates===cfg.fit.totalUpdates,'Incomplete fit identity');
 if(k<2)check(resolve(cfg.parentCandidatePath)===candidates[k+1]&&await bytes(candidates[k+1])===cfg.parentCandidateSha256,'Unexpected native ancestry');
 const m=await read(cfg.manifestPath);check(await bytes(cfg.manifestPath)===cfg.manifestSha256&&m.schema==='lifeline-native-policy-value-dataset-v1'&&Array.isArray(m.records)&&m.records.length>0,'Manifest identity');
 for(const rec of m.records){const rel=rec.trajectory?.path;check(typeof rel==='string'&&!rel.includes('..')&&!rel.includes('\\')&&!rel.startsWith('/'),'Unsafe trajectory path');const path=resolve(dirname(cfg.manifestPath),rel),expected=rec.trajectory.sha256;
  check(await bytes(path)===expected,'Trajectory hash drift');const t=await read(path);check(t.schema==='lifeline-native-terminal-trajectory-v1'&&Array.isArray(t.actions)&&/^[a-f0-9]{64}$/.test(t.initial_state_sha256)&&digest(t.initial_state)===t.initial_state_sha256,'Trajectory schema');
  excluded.add(t.initial_state_sha256);let prev=t.initial_state_sha256;for(const a of t.actions){check(a.before_sha256===prev&&/^[a-f0-9]{64}$/.test(a.after_sha256),'Broken trajectory hash chain');excluded.add(a.after_sha256);prev=a.after_sha256}trajectories.set(path,expected);
 }
 ancestors.push({candidate:c,candidate_sha256:cHash,fit_receipt_sha256:await bytes(resolve(dir,'fit-receipt.json')),config_sha256:r.config_sha256,manifest_path:cfg.manifestPath,manifest_sha256:cfg.manifestSha256,records:m.records.length,parent_candidate_sha256:cfg.parentCandidateSha256});
}
check(ancestors[0].parent_candidate_sha256===parentHash,'Pilot parent mismatch');
await recheckWindow();
const {GameEngine}=await import('../../web/web前端/GameEngine.js');const {serializeEngineState}=await import('../../web/web前端/AIStateProtocol.js');
const settings={gridSize:11,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',rootMode:'classic',deferTerritoryUpdates:true,protectionRule:'duel-first-unprotected-v1'};const openings=[], details=[];
for(let pair=0;pair<2;pair++){let accepted=null;for(let attempt=0;attempt<128;attempt++){
 check(deadline-Date.now()>=900000,'Gate expired while preparing');const g=new GameEngine(settings);g._isReplayingBatch=true;const actions=[];let bad=false;
 for(let step=0;step<4;step++){const legal=g.getLegalMoves().map(m=>({type:'move',actor:g.currentPlayer,point:[...m.point]}));legal.push({type:'pass',actor:g.currentPlayer,point:null});const a=legal[chooser(pair,attempt,step,legal.length)],result=a.type==='pass'?g.skipTurn():g.playMove(a.point);check(result?.success,'Native legal action rejected');actions.push(a);if(g.gameOver){bad=true;break}}
 if(bad)continue;const state=serializeEngineState(g),stateHash=digest(state);if(excluded.has(stateHash)||details.some(x=>x.state_sha256===stateHash)||openings.some(x=>JSON.stringify(x.actions)===JSON.stringify(actions)))continue;
 accepted={opening:{id:`transfer-${pair+1}`,actions},detail:{attempt,state_sha256:stateHash,state}};break;
 }check(accepted,'No eligible prefix in 128 attempts');openings.push(accepted.opening);details.push(accepted.detail)}
const template=config.dataTemplate.config.profiles[0];const profile=(p,h)=>({...template,candidatePath:p,candidateSha256:h});
const arena={schema:'lifeline-baseline-arena-v6-native-pv',description:'Two novel four-action full-state-filtered transfer prefixes; conditional screen only',settings,profiles:[profile(candidate,ancestors[0].candidate_sha256),profile(parent,parentHash),{strategy:'minimax',depth:3,timeLimitMs:7500}],timeoutMs:10000,maxPlies:200,openings,schedule:schedule(openings)};
await recheckWindow();
const {sources}=await import('../../web/tools/run-ai-baseline-arena-20261117.mjs');const {prepareNativePvAssets}=await import('../../web/tools/native-pv-arena-adapter-v1.mjs');const assets=await prepareNativePvAssets(arena),sourceHashes=await sources(arena,{sourceHashes:{}},assets);
for(const [p,h] of Object.entries(sourceHashes)){if(config.source_pins[p])check(config.source_pins[p]===h,`Source changed from pilot: ${p}`)}
await recheckWindow();await mkdir(out);
const put=async(p,v)=>{const b=Buffer.from(JSON.stringify(v,null,2)+'\n');await writeFile(p,b,{flag:'wx'});return sha(b)};
const openingPath=resolve(out,'openings.json'),configPath=resolve(out,'config.json'),jobPath=resolve(out,'job.json');
const openingHash=await put(openingPath,{schema:'lifeline-defense-quality-transfer-openings-v1',seed,method:'SHA256 domain, pair, attempt, step modulo stable native legal moves plus PASS',max_attempts_per_prefix:128,openings,details,ancestry:ancestors,trajectory_hashes:Object.fromEntries(trajectories),trajectory_path_count:trajectories.size,distinct_trajectory_sha256_count:new Set(trajectories.values()).size,excluded_full_state_hashes:excluded.size,earlier_ancestor_boundary:ancestors[2].parent_candidate_sha256});
const configHash=await put(configPath,arena),supervisor=resolve(repo,'web/tools/supervise-ai-experiment-20261117.mjs');
await recheckWindow();const remaining=Math.floor((deadline-Date.now())/1000);
const contractFileHashes=Object.fromEntries(await Promise.all(Object.entries(contractFiles).map(async ([name,path])=>[name,{path,sha256:await bytes(path)}])));
const identity=[...Object.values(contractFiles),supervisor,resolve(repo,'web/tools/supervise-three-player-job.mjs'),resolve(repo,'web/tools/windows-job-guardian-20261117.ps1'),configPath,openingPath,windowPath,resolve(total,'compute-window.json'),...Object.keys(sourceHashes),...candidates,...ancestors.flatMap(a=>[resolve(dirname(a.candidate),'fit-receipt.json'),resolve(dirname(a.candidate),'config.json'),a.manifest_path]),...trajectories.keys()];
const job={schema:'lifeline-supervised-job-v1',run_root:out,cwd:repo,command:[process.execPath,resolve(repo,'web/tools/run-ai-baseline-arena-20261117.mjs'),'--config',configPath,'--run-root',out],identity_files:[...new Set(identity)],max_wall_seconds:remaining,worker_wall_seconds:remaining,absolute_deadline_epoch_ms:deadline,max_restarts:2,max_no_progress_exits:2,poll_ms:1000,stop_grace_seconds:5};const jobHash=await put(jobPath,job);
const start=[process.execPath,supervisor,'--job',jobPath,'--detach'];const plan={schema:'lifeline-defense-quality-transfer-followup-plan-v1',status:'PREPARED_NOT_STARTED',seed,window_path:windowPath,window_sha256:opts.windowSha,window_start_epoch_ms:window.start_epoch_ms,deadline_epoch_ms:deadline,openings_sha256:openingHash,config_sha256:configHash,job_sha256:jobHash,contract_files:contractFileHashes,source_hashes:sourceHashes,ancestors,trajectory_path_count:trajectories.size,distinct_trajectory_sha256_count:new Set(trajectories.values()).size,excluded_full_state_hashes:excluded.size,start_command:start,limitations:['Independent followup window supersedes only the original protocol deadline; all other transfer-screen limitations remain.','Four-action final full states filtered against all trajectory states of three traceable native training ancestors, not their every shorter prefix.','Older numerical/B ancestor not traceable here; no claim that first moves are unseen, fully independent, representative or blinded.','The same fixed pilot fit candidate is evaluated regardless of development selection.','Two prefixes and eight games form a conditional screen, not formal strength evidence.','Native 7.5s/1024/2048/16 with 10s external cap; Minimax requested depth 3 and 7500ms, arena clamps to 5000ms.','Hard new window deadline; partial outcomes stay partial.']};await put(resolve(out,'plan.json'),plan);console.log(JSON.stringify({status:plan.status,root:out,config_sha256:configHash,job_sha256:jobHash,openings_sha256:openingHash,start_command:start}));
