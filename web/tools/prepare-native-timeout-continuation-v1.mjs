// Prepare one isolated continuation from an immutable timeout checkpoint.
// The original timeout remains evidence; no replacement score is asserted.
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdir,open,readFile,realpath,rename} from 'node:fs/promises';
import {dirname,isAbsolute,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {sources as arenaSources} from './run-ai-baseline-arena-20261117.mjs';
import {sealed,unseal} from './neural-posttraining-data.mjs';

const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../..');
const runner=resolve(repo,'web/tools/run-ai-baseline-arena-20261117.mjs');
const supervisor=resolve(repo,'web/tools/supervise-ai-experiment-20261117.mjs');
const sha=x=>createHash('sha256').update(x).digest('hex'),digest=x=>sha(JSON.stringify(x));
const norm=x=>process.platform==='win32'?resolve(x).toLowerCase():resolve(x),inside=(p,r)=>norm(p).startsWith(norm(r)+sep);
const approved={'opening-canonical-black-1-white-0':{actions:9,actor:'WHITE'},
 'opening-canonical-black-0-white-2':{actions:2,actor:'BLACK'}};
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),check=(x,m)=>{if(!x)throw Error(m);};
async function pinned(path,hash){check(isAbsolute(path??'')&&hex(hash),'Absolute input and SHA-256 required');
 const raw=await readFile(path);check(sha(raw)===hash,`Input hash mismatch: ${path}`);return raw;}
async function put(path,value){const raw=Buffer.isBuffer(value)?value:Buffer.from(JSON.stringify(value,null,2)+'\n');const f=await open(path,'wx');
 try{await f.writeFile(raw);await f.sync();}finally{await f.close();}return sha(raw);}
async function zero(config,root,deadline){
 check(Date.now()<deadline,'Deadline reached before prefix replay');
 const child=spawn(process.execPath,[runner,'--config',config,'--run-root',root,'--max-new-units','0'],
  {cwd:repo,windowsHide:true,stdio:['ignore','pipe','pipe']});let stdout='',stderr='';
 child.stdout.on('data',x=>stdout+=x);child.stderr.on('data',x=>stderr+=x);
 const timer=setTimeout(()=>child.kill('SIGKILL'),Math.max(1,deadline-Date.now()));
 const result=await new Promise((yes,no)=>{child.once('error',no);child.once('close',(code,signal)=>yes({code,signal,stdout,stderr}));});clearTimeout(timer);
 check(result.code===75&&result.signal===null,`Zero-unit replay failed: ${result.code} ${result.stderr}`);
 check(Date.now()<deadline,'Deadline reached during prefix replay');return result;
}
export async function prepareNativeTimeoutContinuation({configPath,configSha256,checkpointPath,checkpointSha256,
 sourceJobPath,sourceJobSha256,eventEvidencePath,eventEvidenceSha256,gameId,expectedActions,outputRoot,deadlineEpochMs}){
 check(isAbsolute(outputRoot??'')&&typeof gameId==='string'&&gameId.length>0&&Number.isSafeInteger(expectedActions)&&expectedActions>0
  &&Number.isSafeInteger(deadlineEpochMs)&&Date.now()<deadlineEpochMs
  &&approved[gameId]?.actions===expectedActions,'Invalid or unauthorized recovery options');
 const inputs=await Promise.all([[configPath,configSha256],[checkpointPath,checkpointSha256],[sourceJobPath,sourceJobSha256],
  [eventEvidencePath,eventEvidenceSha256]].map(([p,h])=>pinned(p,h)));
 const [config,cpEnvelope,sourceJob,events]=inputs.map(x=>JSON.parse(x));const cp=unseal(cpEnvelope);
 check(config.schema==='lifeline-baseline-arena-v6-native-pv'&&Array.isArray(config.schedule)&&Array.isArray(cp.games)
  &&sourceJob.schema==='lifeline-supervised-job-v1'&&sourceJob.absolute_deadline_epoch_ms===deadlineEpochMs
  &&Array.isArray(sourceJob.identity_files)&&Array.isArray(sourceJob.command)
  &&sourceJob.command.includes(configPath),'Unsupported source, job or fixed deadline mismatch');
 check(events&&Array.isArray(events.events)&&events.events.some(x=>x.id===506)&&events.events.some(x=>x.id===507),
 'Event evidence must record both system sleep and wake');
 const sources=await arenaSources(config),runtime={nodeVersion:process.version,nodeExecPath:process.execPath,nodeExecArgv:process.execArgv,
  platform:process.platform,arch:process.arch,environment:{NODE_OPTIONS:null,NODE_PATH:null}};
 check(!process.execArgv.length&&!process.env.NODE_OPTIONS&&!process.env.NODE_PATH
  &&cp.identity===digest({configHash:configSha256,sourceHashes:sources,runtime}),'Original checkpoint source/config/runtime identity mismatch');
 const matches=cp.games.filter(x=>x.id===gameId),plans=config.schedule.filter(x=>x.id===gameId);
 check(matches.length===1&&plans.length===1,'Expected one recorded game and schedule entry');
 const original=matches[0],plan=plans[0],opening=config.openings.find(x=>x.id===plan.openingId);
 check(opening&&original.result?.status==='timeout'&&original.result.timeoutForfeit===true
  &&Array.isArray(original.actions)&&original.actions.length===expectedActions
  &&original.result.actor===approved[gameId].actor
  &&original.result.returnedMs+2>=config.timeoutMs,'Source is not the expected timeout prefix');
 const out=resolve(outputRoot),parent=await realpath(dirname(out));
 const roots=await Promise.all(['working/tmp','working/local_artifacts'].map(p=>realpath(resolve(repo,p))));
 check(norm(parent)===norm(dirname(out))&&roots.some(r=>norm(parent)===norm(r)||inside(parent,r)), 'Output parent must be physical scratch');
 await mkdir(out);check(norm(await realpath(out))===norm(out),'Redirected output root');
 const sourcePath=resolve(out,'source-checkpoint.json'),eventsPath=resolve(out,'system-events.json');
 await put(sourcePath,inputs[1]);await put(eventsPath,inputs[3]);
 const newConfig={...config,openings:[opening],schedule:[plan]},newConfigPath=resolve(out,'config.json');
 const newConfigHash=await put(newConfigPath,newConfig);
 const first=await zero(newConfigPath,out,deadlineEpochMs);
 const freshRaw=await readFile(resolve(out,'checkpoint.json')),fresh=unseal(JSON.parse(freshRaw));
 check(fresh.games.length===0&&fresh.units===0&&hex(fresh.identity),'Fresh arena identity initialization failed');
 await put(resolve(out,'fresh-checkpoint.json'),freshRaw);await put(resolve(out,'fresh-progress.json'),await readFile(resolve(out,'progress.json')));
 const prefix={identity:fresh.identity,units:original.actions.length,games:[{id:original.id,opening:original.opening,
  actions:original.actions,result:null}]};
 const temp=resolve(out,'prefix-checkpoint.new');await put(temp,Buffer.from(JSON.stringify(sealed(prefix))+'\n'));
 await rename(temp,resolve(out,'checkpoint.json'));
 const second=await zero(newConfigPath,out,deadlineEpochMs),validatedRaw=await readFile(resolve(out,'checkpoint.json')),
  validated=unseal(JSON.parse(validatedRaw)),progress=JSON.parse(await readFile(resolve(out,'progress.json')));
 check(validated.identity===fresh.identity&&validated.units===expectedActions&&validated.games.length===1
  &&isDeepStrictEqual(validated.games[0],prefix.games[0])&&progress.status==='YIELDED'
  &&progress.completed_games===0&&progress.progress_units===expectedActions,'Validated prefix changed');
 const runnerHashes=await arenaSources(newConfig),identityFiles=[...new Set([supervisor,runner,self,newConfigPath,sourcePath,eventsPath,
  resolve(sourceJobPath),...sourceJob.identity_files,...Object.keys(runnerHashes)])].sort();
 for(const path of identityFiles)check(isAbsolute(path),'Identity source must be absolute');
 const job={schema:'lifeline-supervised-job-v1',run_root:out,cwd:repo,
  command:[process.execPath,runner,'--config',newConfigPath,'--run-root',out],identity_files:identityFiles,
  max_wall_seconds:36000,absolute_deadline_epoch_ms:deadlineEpochMs,worker_wall_seconds:36000,
  max_restarts:2,max_no_progress_exits:2,poll_ms:1000,stop_grace_seconds:5};
 const jobPath=resolve(out,'job.json'),jobHash=await put(jobPath,job);
 const lineage={schema:'lifeline-native-timeout-continuation-v1',status:'PREFIX_VALIDATED_NOT_RESUMED',game_id:gameId,
  source_config_path:configPath,source_config_sha256:configSha256,source_checkpoint_path:checkpointPath,
  source_checkpoint_sha256:checkpointSha256,source_job_path:sourceJobPath,source_job_sha256:sourceJobSha256,
  event_evidence_path:eventEvidencePath,event_evidence_sha256:eventEvidenceSha256,source_identity:cp.identity,
  original_result:original.result,recorded_action_count:expectedActions,opening_action_count:original.opening.steps.length,
  new_config_sha256:newConfigHash,new_identity:fresh.identity,validated_checkpoint_sha256:sha(validatedRaw),job_sha256:jobHash,
  zero_unit_exit_codes:[first.code,second.code],new_result:null,deadline_epoch_ms:deadlineEpochMs,
  scope:'Separate continuation; original timeout stays unchanged. Event correlation does not prove causal attribution or substitute for completed game.'};
 const lineagePath=resolve(out,'continuation-lineage.json'),lineageHash=await put(lineagePath,lineage);
 return {status:lineage.status,run_root:out,game_id:gameId,recorded_actions:expectedActions,identity:fresh.identity,
  checkpoint_sha256:sha(validatedRaw),job:jobPath,job_sha256:jobHash,lineage:lineagePath,lineage_sha256:lineageHash,
  start_command:[process.execPath,supervisor,'--job',jobPath,'--detach']};
}
if(process.argv[1]&&resolve(process.argv[1])===self){
 const names=new Map([['--config','configPath'],['--config-sha256','configSha256'],['--checkpoint','checkpointPath'],
  ['--checkpoint-sha256','checkpointSha256'],['--source-job','sourceJobPath'],['--source-job-sha256','sourceJobSha256'],
  ['--event-evidence','eventEvidencePath'],['--event-evidence-sha256','eventEvidenceSha256'],['--game-id','gameId'],
  ['--expected-actions','expectedActions'],['--output-root','outputRoot'],['--deadline-epoch-ms','deadlineEpochMs']]);
 const a=process.argv.slice(2),options={};check(a.length===names.size*2,'All pinned inputs, game, output and deadline required');
 for(let i=0;i<a.length;i+=2){const key=names.get(a[i]);check(key&&!Object.hasOwn(options,key)&&a[i+1]!==undefined,'Invalid CLI');options[key]=a[i+1];}
 options.expectedActions=Number(options.expectedActions);options.deadlineEpochMs=Number(options.deadlineEpochMs);
 console.log(JSON.stringify(await prepareNativeTimeoutContinuation(options)));
}
