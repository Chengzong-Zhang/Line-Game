// Derive a separate development decision only after both interrupted games
// have naturally finished. Original failure evidence is never overwritten.
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdir,open,readFile,realpath,rename} from 'node:fs/promises';
import {dirname,isAbsolute,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import {sealed,unseal} from './neural-posttraining-data.mjs';
import {scoreNativeGenerationDev} from './run-native-selfplay-loop-v1.mjs';
import {sources as arenaSources} from './run-ai-baseline-arena-20261117.mjs';
import {inspectNativePolicyValueParentEvidence} from './train-native-policy-value-v1.mjs';
const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../..');
const runner=resolve(repo,'web/tools/run-ai-baseline-arena-20261117.mjs');
const sha=x=>createHash('sha256').update(x).digest('hex'),hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const check=(v,m)=>{if(!v)throw Error(m);},norm=x=>process.platform==='win32'?resolve(x).toLowerCase():resolve(x);
const inside=(p,r)=>norm(p).startsWith(norm(r)+sep);
const approved={'opening-canonical-black-1-white-0':{actions:9,actor:'WHITE'},
 'opening-canonical-black-0-white-2':{actions:2,actor:'BLACK'}};
async function readPin(pin){check(pin&&isAbsolute(pin.path??'')&&hex(pin.sha256),'Expected pinned absolute input');
 const raw=await readFile(pin.path);check(sha(raw)===pin.sha256,`Input drift: ${pin.path}`);return raw;}
async function put(path,value){const raw=Buffer.isBuffer(value)?value:Buffer.from(JSON.stringify(value,null,2)+'\n');const f=await open(path,'wx');
 try{await f.writeFile(raw);await f.sync();}finally{await f.close();}return sha(raw);}
async function zero(config,root,deadline,expectedExit){check(Date.now()<deadline,'Deadline reached');
 const p=spawn(process.execPath,[runner,'--config',config,'--run-root',root,'--max-new-units','0'],
  {cwd:repo,windowsHide:true,stdio:['ignore','pipe','pipe']});let stdout='',stderr='';
 p.stdout.on('data',x=>stdout+=x);p.stderr.on('data',x=>stderr+=x);
 const timer=setTimeout(()=>p.kill('SIGKILL'),Math.max(1,deadline-Date.now()));
 const result=await new Promise((yes,no)=>{p.once('error',no);p.once('close',(code,signal)=>yes({code,signal,stdout,stderr}));});clearTimeout(timer);
 check(result.code===expectedExit&&result.signal===null&&Date.now()<deadline,`Zero-unit native replay failed: ${result.code} ${stderr}`);return result;
}
// This routine is pure so malformed lineage/prefixes can be checked without
// running a model, worker, match, or even native board replay.
export function validateTimeoutReplacement({originalConfig,originalGame,plan,continuationConfig,continuationCheckpoint,lineage,eventSha256,originalConfigSha256}){
 const rule=approved[originalGame?.id];check(rule&&originalGame.result?.status==='timeout'
  &&originalGame.result.actor===rule.actor&&originalGame.actions?.length===rule.actions,'Unexpected original timeout');
 const cp=unseal(continuationCheckpoint),opening=originalConfig.openings.find(x=>x.id===plan.openingId);
 const expectedConfig={...originalConfig,openings:[opening],schedule:[plan]};
 check(same(continuationConfig,expectedConfig),'Continuation profiles, budget, opening or schedule changed');
 check(lineage?.schema==='lifeline-native-timeout-continuation-v1'&&lineage.game_id===originalGame.id
  &&lineage.source_config_sha256===originalConfigSha256&&lineage.event_evidence_sha256===eventSha256
  &&lineage.recorded_action_count===rule.actions&&same(lineage.original_result,originalGame.result)
  &&lineage.new_identity===cp.identity&&lineage.new_result===null,'Continuation lineage mismatch');
 check(cp.games?.length===1&&cp.games[0].id===originalGame.id&&cp.games[0].result?.status==='terminal'
  &&cp.units===cp.games[0].actions.length+1,'Continuation is not a complete natural terminal');
 const game=cp.games[0];check(JSON.stringify(game.opening)===JSON.stringify(originalGame.opening)
  &&JSON.stringify(game.actions.slice(0,rule.actions))===JSON.stringify(originalGame.actions), 'Original prefix bytes differ');
 return game;
}
export async function deriveNativeDevContinuation({specPath,specSha256,outputRoot}){
 check(isAbsolute(specPath??'')&&hex(specSha256)&&isAbsolute(outputRoot??''),'Pinned spec and absolute output required');
 const specRaw=await readPin({path:specPath,sha256:specSha256}),spec=JSON.parse(specRaw),deadline=spec.deadline_epoch_ms;
 check(spec.schema==='lifeline-derived-dev-continuation-v1'&&deadline===1795034400277&&Date.now()<deadline
  &&Array.isArray(spec.continuations)&&spec.continuations.length===2,'Invalid spec or expired window');
 const ocRaw=await readPin(spec.original.config),origConfig=JSON.parse(ocRaw),originalConfigSha=sha(ocRaw);
 const cpRaw=await readPin(spec.original.checkpoint),originalEnvelope=JSON.parse(cpRaw),original=unseal(originalEnvelope);
 const eventRaw=await readPin(spec.system_events),events=JSON.parse(eventRaw);
 const runtime={nodeVersion:process.version,nodeExecPath:process.execPath,nodeExecArgv:process.execArgv,
  platform:process.platform,arch:process.arch,environment:{NODE_OPTIONS:null,NODE_PATH:null}};
 check(!process.execArgv.length&&!process.env.NODE_OPTIONS&&!process.env.NODE_PATH
  &&original.identity===sha(JSON.stringify({configHash:originalConfigSha,sourceHashes:await arenaSources(origConfig),runtime})),
  'Original source/config/runtime identity mismatch');
 check(Array.isArray(events.events)&&events.events.some(x=>x.id===506)&&events.events.some(x=>x.id===507),'Missing system event evidence');
 check(origConfig.schema==='lifeline-baseline-arena-v6-native-pv'&&origConfig.schedule?.length===8&&original.games?.length===8
  &&original.units===original.games.reduce((n,g)=>n+g.actions.length+(g.result?1:0),0),'Invalid completed original development batch');
 const broken=original.games.filter(g=>g.result?.status==='timeout');
 check(broken.length===2&&original.games.filter(g=>g.result?.status==='terminal').length===6
  &&broken.every(g=>approved[g.id]),'Original batch must preserve exactly the two recorded timeouts');
 const replacements=new Map(),provenance=[];
 for(const entry of spec.continuations){
  const [configRaw,checkpointRaw,lineageRaw,progressRaw,supervisorRaw]=await Promise.all(
   [entry.config,entry.checkpoint,entry.lineage,entry.progress,entry.supervisor_state].map(readPin));
  const config=JSON.parse(configRaw),envelope=JSON.parse(checkpointRaw),lineage=JSON.parse(lineageRaw),
   progress=JSON.parse(progressRaw),supervisor=unseal(JSON.parse(supervisorRaw));
  const game=original.games.find(g=>g.id===lineage.game_id),plan=origConfig.schedule.find(p=>p.id===lineage.game_id);
  check(game&&plan&&!replacements.has(game.id)&&lineage.new_config_sha256===sha(configRaw)
   &&progress.status==='COMPLETE'&&progress.identity===lineage.new_identity&&progress.completed_games===1
   &&progress.planned_games===1&&supervisor.status==='COMPLETE'
   &&supervisor.worker_identity===lineage.new_identity,'Continuation completion evidence mismatch');
  const replacement=validateTimeoutReplacement({originalConfig:origConfig,originalGame:game,plan,continuationConfig:config,
   continuationCheckpoint:envelope,lineage,eventSha256:spec.system_events.sha256,originalConfigSha256:originalConfigSha});
  // The recorded snapshot predates later original games, but the timeout and
  // committed prefix for this exact game must remain byte-for-byte unchanged.
  const sourceSnapshot=unseal(JSON.parse(await readPin({path:lineage.source_checkpoint_path,sha256:lineage.source_checkpoint_sha256})));
  const sourceGame=sourceSnapshot.games.find(g=>g.id===game.id);
  check(sourceSnapshot.identity===original.identity&&JSON.stringify(sourceGame)===JSON.stringify(game),
   'Source timeout snapshot differs from final original game');
  replacements.set(game.id,replacement);
  provenance.push({game_id:game.id,prefix_actions:game.actions.length,original_result:game.result,
   source_snapshot_sha256:lineage.source_checkpoint_sha256,config_sha256:sha(configRaw),checkpoint_sha256:sha(checkpointRaw),
   lineage_sha256:sha(lineageRaw),progress_sha256:sha(progressRaw),supervisor_state_sha256:sha(supervisorRaw)});
 }
 check(replacements.size===2,'Both natural continuations are required');
 // No output has been created before every source is complete and validated.
 const out=resolve(outputRoot),parent=await realpath(dirname(out)),roots=await Promise.all(['working/tmp','working/local_artifacts'].map(p=>realpath(resolve(repo,p))));
 check(norm(parent)===norm(dirname(out))&&roots.some(r=>norm(parent)===norm(r)||inside(parent,r)),'Output parent must be physical scratch');
 await mkdir(out);check(norm(await realpath(out))===norm(out),'Redirected output');
 const config={...origConfig,description:'Derived development results with two separately resumed timeout prefixes; not admission'},
  configPath=resolve(out,'config.json'),configHash=await put(configPath,config);
 const first=await zero(configPath,out,deadline,75),fresh=unseal(JSON.parse(await readFile(resolve(out,'checkpoint.json'))));
 check(fresh.games.length===0&&fresh.units===0,'Expected new empty identity');
 const games=original.games.map(game=>replacements.get(game.id)??game);
 const body={identity:fresh.identity,units:games.reduce((n,g)=>n+g.actions.length+1,0),games};
 const temp=resolve(out,'derived-checkpoint.new');await put(temp,Buffer.from(JSON.stringify(sealed(body))+'\n'));
 await rename(temp,resolve(out,'checkpoint.json'));
 const replay=await zero(configPath,out,deadline,0),validatedRaw=await readFile(resolve(out,'checkpoint.json')),
  validated=unseal(JSON.parse(validatedRaw));
 check(validated.identity===fresh.identity&&same(validated.games,games)&&validated.units===body.units,'Derived native replay changed games');
 for(let i=0;i<8;i++)if(!replacements.has(original.games[i].id))
  check(JSON.stringify(validated.games[i])===JSON.stringify(original.games[i]),'Original natural game changed');
 const score=scoreNativeGenerationDev(config,JSON.parse(validatedRaw),{minimumScore:6,minimumIncumbentScore:2});
 const chosen=config.profiles[score.replace_internal_best?0:1];
 check(chosen?.strategy==='native-pv-puct-v1'&&isAbsolute(chosen.candidatePath??'')&&hex(chosen.candidateSha256),'Missing selected model');
 const evidence=await inspectNativePolicyValueParentEvidence(chosen.candidatePath,chosen.candidateSha256,{size:11,testOnly:false});
 await readPin({path:chosen.candidatePath,sha256:chosen.candidateSha256});
 for(const input of [spec.original.config,spec.original.checkpoint,spec.system_events,...spec.continuations.flatMap(e=>
  [e.config,e.checkpoint,e.lineage,e.progress,e.supervisor_state])])await readPin(input);
 check(sha(await readFile(specPath))===specSha256&&Date.now()<deadline,'Input changed or deadline reached');
 const decision={schema:'lifeline-derived-native-dev-decision-v1',status:'DERIVED_DEVELOPMENT_SELECTION_NOT_ADMITTED',
  spec_sha256:specSha256,source_config_sha256:originalConfigSha,source_checkpoint_sha256:sha(cpRaw),
  event_evidence_sha256:sha(eventRaw),source_identity:original.identity,derived_config_sha256:configHash,
  derived_identity:fresh.identity,derived_checkpoint_sha256:sha(validatedRaw),replacements:provenance,
  copied_natural_games:6,replayed_games:8,zero_unit_exit_codes:[first.code,replay.code],score,
  selected_best:{path:chosen.candidatePath,sha256:chosen.candidateSha256,role:score.replace_internal_best?'candidate':'incumbent'},
  selected_fit_identity:evidence.body.identity,deadline_epoch_ms:deadline,
  limitations:['Original two timeouts remain unchanged; this is a derived continuation analysis, not the original eight-game result.',
   'System events are correlated evidence, not proof of causality.','Eight development games are not independent strength or product admission.']};
 const path=resolve(out,'derived-best.json'),hash=await put(path,decision);
 return {status:decision.status,output_root:out,decision:path,decision_sha256:hash,derived_identity:fresh.identity,
  derived_checkpoint_sha256:sha(validatedRaw),score,selected_best:decision.selected_best};
}
if(process.argv[1]&&resolve(process.argv[1])===self){
 const a=process.argv.slice(2);check(a.length===6&&a[0]==='--spec'&&a[2]==='--spec-sha256'&&a[4]==='--output-root',
 'Usage: --spec ABS --spec-sha256 HEX --output-root ABS_NEW');
 console.log(JSON.stringify(await deriveNativeDevContinuation({specPath:a[1],specSha256:a[3],outputRoot:a[5]})));
}
