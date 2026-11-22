// Preparation only: verify and copy frozen evidence; never creates a grant or launches a worker.
import {createHash} from 'node:crypto';
import {readFile,mkdir,realpath,stat,writeFile} from 'node:fs/promises';
import {dirname,isAbsolute,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {sources} from '../../web/tools/run-native-pv-arena-v8.mjs';
import {nativeSelfplayLoopSourcePins} from '../../web/tools/run-native-selfplay-loop-v3.mjs';
import {validateNativeV3Authorization} from '../../web/tools/prepare-native-generation-v3.mjs';
const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../..');
const old=resolve(repo,'working/tmp/high-level-ai-20261117/native-pv-followup-10h-1795097873219/generalization-loop-v2');
const data=resolve(old,'g001/data'), sha=x=>createHash('sha256').update(x).digest('hex');
const check=(v,m)=>{if(!v)throw Error(m);};const hash=async p=>sha(await readFile(p));
const norm=p=>process.platform==='win32'?resolve(p).toLowerCase():resolve(p);
const inside=(p,b)=>norm(p).startsWith(norm(b)+sep);
const parse=raw=>JSON.parse(raw.toString('utf8'));
const unseal=v=>{const {integrity,...body}=v;check(integrity===sha(JSON.stringify(body)),'Invalid sealed evidence');return body;};
const rawWrite=async(p,b)=>writeFile(p,b,{flag:'wx'});
const jsonBytes=v=>Buffer.from(JSON.stringify(v,null,2)+'\n');
export async function checkMigration() {
 check(process.platform==='win32'&&!process.execArgv.length&&!process.env.NODE_OPTIONS&&!process.env.NODE_PATH,'Original clean Windows Node runtime required');
 const paths=['config.json','g001/data/config.json','g001/data/job.json','g001/data/plan.json','g001/data/checkpoint.json','g001/data/progress.json','g001/data/supervisor-state.json','g001/data/worker-1.exit.json'];
 const raws=Object.fromEntries(await Promise.all(paths.map(async p=>[p,await readFile(resolve(old,p))])));
 const hashes=Object.fromEntries(paths.map(p=>[p,sha(raws[p])]));
 const oldConfig=parse(raws['config.json']),config=parse(raws['g001/data/config.json']),job=parse(raws['g001/data/job.json']),plan=parse(raws['g001/data/plan.json']);
 const cp=unseal(parse(raws['g001/data/checkpoint.json'])),supervisor=unseal(parse(raws['g001/data/supervisor-state.json'])),progress=parse(raws['g001/data/progress.json']),exit=parse(raws['g001/data/worker-1.exit.json']);
 check(oldConfig.schema==='lifeline-native-selfplay-loop-v2' && oldConfig.maxGenerations===2 && oldConfig.dataTemplates.length===2, 'Unexpected original loop plan');
 check(hashes['g001/data/config.json']===plan.config_sha256 && hashes['g001/data/job.json']===plan.job_sha256
   && norm(job.run_root)===norm(data) && norm(job.cwd)===norm(repo), 'Original job/config pin mismatch');
 check(jsonBytes(oldConfig.dataTemplates[0].config).equals(raws['g001/data/config.json']), 'V3 generated data config would change original bytes');
 check(supervisor.status==='RETRY_EXHAUSTED' && supervisor.worker_identity===cp.identity && supervisor.progress_units===cp.units
   && exit.identity===supervisor.identity && exit.exit_code!==0 && exit.cancelled===null, 'Original failed job identity/status mismatch');
 check(cp.units===73 && cp.games.length===6 && cp.games.reduce((n,g)=>n+g.actions.length+(g.result?1:0),0)===73
   && progress.identity===cp.identity && progress.progress_units===73 && progress.completed_games===5 && progress.planned_games===24
   && cp.games.every((g,i)=>g.id===config.schedule[i].id && g.opening?.id===config.schedule[i].openingId)
   && cp.games.filter(g=>g.result?.status==='terminal').length===2 && cp.games.filter(g=>g.result?.status==='timeout').length===3
   && cp.games[5].result===null && config.schedule.length===24,'Old checkpoint schedule/count mismatch');
 const identityFiles={};
 for(const p of [resolve(repo,'web/tools/supervise-three-player-job.mjs'),resolve(repo,'web/tools/windows-job-guardian-20261117.ps1'),resolve(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),process.execPath,...job.identity_files.map(p=>resolve(job.cwd,p))])identityFiles[p]=await hash(p);
 const supervisorIdentity=sha(JSON.stringify({raw_job_sha256:hashes['g001/data/job.json'],identity_files:identityFiles}));
 check(supervisorIdentity===supervisor.identity,'Original supervisor Node/source closure drift');
 const candidatePins={};for(const p of config.profiles.filter(p=>p.strategy==='native-pv-puct-v1')){check(await hash(p.candidatePath)===p.candidateSha256,'Original candidate bytes drift');candidatePins[resolve(p.candidatePath)]=p.candidateSha256;}
 const sourceHashes=await sources(config,null,{sourceHashes:candidatePins});
 const runtime={nodeVersion:process.version,nodeExecPath:process.execPath,nodeExecArgv:[],platform:process.platform,arch:process.arch,environment:{NODE_OPTIONS:null,NODE_PATH:null}};
 const workerIdentity=sha(JSON.stringify({configHash:hashes['g001/data/config.json'],sourceHashes,runtime}));
 check(workerIdentity===cp.identity,'Original V8 source/Node/runtime identity drift');
 for(const p of [oldConfig.best,oldConfig.history,oldConfig.recent])check(await hash(p.path)===p.sha256,'Original plan candidate changed');
 for(const p of oldConfig.initialBatches)check(await hash(p.manifestPath)===p.sha256,'Original replay changed');
 const reread=Object.fromEntries(await Promise.all(paths.map(async p=>[p,await hash(resolve(old,p))])));
 check(JSON.stringify(reread)===JSON.stringify(hashes),'Original evidence changed during inspection');
 return {status:'MIGRATION_CHECK_PASSED_NOT_STARTED',old_root:old,old_data_root:data,old_sha256:hashes,worker_identity:workerIdentity,supervisor_identity:supervisorIdentity,
  node_version:process.version,node_executable_sha256:await hash(process.execPath),source_count:Object.keys(sourceHashes).length,
  status_counts:{planned:24,finished:5,natural:2,timeout:3,in_progress:1,units:73},oldConfig,configRaw:raws['g001/data/config.json'],checkpointRaw:raws['g001/data/checkpoint.json']};
}
async function main(args){
 const keys=new Map([['--window','window'],['--window-sha','windowSha'],['--authorization','authorization'],['--authorization-sha','authorizationSha'],['--run-root','runRoot']]);const opts={};let checkOnly=false;
 for(let i=0;i<args.length;i++){if(args[i]==='--check-migration'||args[i]==='--plan'){check(!checkOnly,'Duplicate mode');checkOnly=true;continue;}const k=keys.get(args[i]);check(k&&!Object.hasOwn(opts,k)&&args[i+1],'Invalid option');opts[k]=args[++i];}
 const migration=await checkMigration();const {oldConfig,configRaw,checkpointRaw,...evidence}=migration;
 if(checkOnly){check(Object.keys(opts).length===0,'Read-only check needs no grant or output options');console.log(JSON.stringify(evidence,null,2));return;}
 check(['window','windowSha','authorization','authorizationSha','runRoot'].every(k=>typeof opts[k]==='string')&&[opts.window,opts.authorization,opts.runRoot].every(isAbsolute),'Required absolute window, authorization and new run root');
 const root=resolve(opts.runRoot),master=dirname(root);check(['working/tmp','working/local_artifacts'].some(p=>inside(root,resolve(repo,p))),'Run root must be scratch');
 check(norm(root)!==norm(old)&&norm(root)===norm(resolve(master,'generalization-loop-v3')),'Expected new master/generalization-loop-v3');
 check(norm(opts.window)===norm(resolve(master,'compute-window.json'))&&norm(opts.authorization)===norm(resolve(master,'owner-training-direction.json')),'Window and authorization must belong to new master');
 check(norm(await realpath(master))===norm(master),'Redirected master');
 const windowRaw=await readFile(opts.window),authRaw=await readFile(opts.authorization),window=parse(windowRaw);
 validateNativeV3Authorization({windowRaw,authorizationRaw:authRaw,windowSha256:opts.windowSha,authorizationSha256:opts.authorizationSha,start:window.start_epoch_ms,deadline:window.deadline_epoch_ms});
 check(window.max_wall_ms<=36000000 && window.scope==='native-pv-generalization-v3','Grant lacks explicit v3 scope or exceeds 10h');
 const loop=resolve(repo,'web/tools/run-native-selfplay-loop-v3.mjs'),supervisor=resolve(repo,'web/tools/supervise-ai-experiment-20261122.mjs'),guard=resolve(repo,'working/tools/resume-native-generalization-login-v3-20261122.ps1');
 const protocol=resolve(repo,'working/task/high-level-ai-20261117/NATIVE-PV-RECOVERY-V3-PROTOCOL-20261122.md');
 for(const p of [loop,supervisor,guard,protocol])await readFile(p);
 const protocolHash=await hash(protocol);
 const config={...oldConfig,schema:'lifeline-native-selfplay-loop-v3',runRoot:root,windowPath:resolve(opts.window),windowSha256:opts.windowSha,authorizationPath:resolve(opts.authorization),authorizationSha256:opts.authorizationSha};
 config.source_pins=await nativeSelfplayLoopSourcePins(config);
 check(jsonBytes(config.dataTemplates[0].config).equals(configRaw),'Prepared data bytes mismatch');
 const configPath=resolve(root,'config.json'),newConfigRaw=jsonBytes(config),configHash=sha(newConfigRaw);
 const identity=[self,guard,supervisor,loop,protocol,configPath,resolve(opts.window),resolve(opts.authorization),...config.initialBatches.map(x=>x.manifestPath),...Object.values({best:config.best,history:config.history,recent:config.recent}).map(p=>p.path),...Object.keys(config.source_pins)];
 const job={schema:'lifeline-supervised-job-v1',run_root:root,cwd:repo,command:[process.execPath,loop,'--config',configPath,'--config-sha256',configHash],identity_files:[...new Set(identity)].sort(),max_wall_seconds:36000,worker_wall_seconds:36000,absolute_deadline_epoch_ms:window.deadline_epoch_ms,max_restarts:2,max_no_progress_exits:2,poll_ms:1000,stop_grace_seconds:5};
 // No output is touched until all preflight checks pass. The root must not exist.
 check(await hash(protocol)===protocolHash,'Protocol changed during preparation');
 await mkdir(root);check(norm(await realpath(root))===norm(root)&&(await stat(root)).isDirectory(),'Unsafe new root');
 await mkdir(resolve(root,'g001'));await mkdir(resolve(root,'g001/data'));
 await rawWrite(resolve(root,'g001/data/config.json'),configRaw);await rawWrite(resolve(root,'g001/data/checkpoint.json'),checkpointRaw);
 await rawWrite(configPath,newConfigRaw);const jobRaw=jsonBytes(job);await rawWrite(resolve(root,'job.json'),jobRaw);
 const receipt={schema:'native-generalization-migration-v3',status:'PREPARED_NOT_STARTED',new_root:root,...evidence,
  new_config_sha256:configHash,new_job_sha256:sha(jobRaw),protocol_sha256:protocolHash,copied_config_sha256:sha(configRaw),copied_checkpoint_sha256:sha(checkpointRaw),
  note:'Copied checkpoint and config bytes only; this is a new supervised job, not a claim that the old process resumed. No game was rerun.'};
 await rawWrite(resolve(root,'migration-receipt.json'),jsonBytes(receipt));
 console.log(JSON.stringify(receipt,null,2));
}
if(process.argv[1]&&resolve(process.argv[1])===self){try{await main(process.argv.slice(2));}catch(e){console.error(e.message);process.exitCode=1;}}
