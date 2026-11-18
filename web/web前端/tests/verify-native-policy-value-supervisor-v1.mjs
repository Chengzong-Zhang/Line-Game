// Preparation-only integration: real legacy supervisor/Windows guardian,
// no Python or optimizer. The deliberately killed worker owns only this fixture.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,writeFile,stat} from 'node:fs/promises';
import {dirname,isAbsolute,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {GameEngine} from '../GameEngine.js';
import {serializeEngineState} from '../AIStateProtocol.js';
import {nativeTargetSourceHashes} from '../../tools/prepare-native-policy-value-data-v1.mjs';
import {nativePolicyValueFitSourceHashes} from '../../tools/train-native-policy-value-v1.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex'),digest=o=>sha(JSON.stringify(o));
const json=o=>Buffer.from(JSON.stringify(o)+'\n');
const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const work=await mkdtemp(resolve(repo,'working/tmp/native-pv-supervisor-fixture-'));
const dataset=resolve(work,'dataset');await mkdir(dataset);
const domain={gridSize:5,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',rootMode:'classic',
 rootRulesVersion:'root-v1',protectionRule:'duel-first-unprotected-v1'};
function episode(moveFirst){
 const settings={...domain,startPlayer:'BLACK'},e=new GameEngine({...settings,deferTerritoryUpdates:true});e._isReplayingBatch=true;
 const initial=serializeEngineState(e),actions=[],states=[];
 const seq=moveFirst?[['BLACK',[1,0]],['WHITE',null],['BLACK',null]]:[['BLACK',null],['WHITE',null]];
 for(const [actor,point]of seq){assert.equal(e.currentPlayer,actor);const before=serializeEngineState(e);
  states.push({decision_index:actions.length,source_state_sha256:digest(before),actor});
  assert.equal((point===null?e.skipTurn():e.playMove(point)).success,true);
  actions.push({actor,type:point===null?'pass':'move',point,before_sha256:digest(before),after_sha256:digest(serializeEngineState(e))});}
 assert.equal(e.gameOver,true);e._updateTerritories();const area=Object.fromEntries(e.activePlayers.map(p=>[p,e.cachedTerritories[p].area]));
 const max=Math.max(...Object.values(area));
 return{states,initial:digest(initial),raw:json({schema:'lifeline-native-terminal-trajectory-v1',run_id:'fixture',game_id:moveFirst?'b':'a',
  source:{generator:'fixture',config_sha256:'a'.repeat(64),generator_source_sha256:'b'.repeat(64)},settings,
  initial_state:initial,initial_state_sha256:digest(initial),actions,
  result:{kind:'natural_terminal',final_state_sha256:digest(serializeEngineState(e)),area,leaders:e.activePlayers.filter(p=>area[p]===max)}})};
}
const a=episode(false),b=episode(true);await writeFile(resolve(dataset,'a.json'),a.raw);await writeFile(resolve(dataset,'b.json'),b.raw);
const record=(id,split,e)=>({id,split,game_group:id+'_game',opening_group:id+'_opening',kind:'native_terminal_value',
 trajectory:{path:id+'.json',sha256:sha(e.raw)},states:e.states});
const manifest={schema:'lifeline-native-policy-value-dataset-v1',status:'FROZEN_DATA_NOT_TRAINED',test_only:true,domain,
 source_hashes:await nativeTargetSourceHashes(),shared_initial_states:[a.initial],records:[record('a','train',a),record('b','validation',b)]};
const manifestPath=resolve(dataset,'manifest.json'),manifestRaw=json(manifest);await writeFile(manifestPath,manifestRaw);
const moduleUrl=pathToFileURL(resolve(repo,'web/tools/prepare-native-policy-value-data-v1.mjs')).href;
const workerPath=resolve(work,'prepare-worker.mjs');
await writeFile(workerPath,`
import {readFile,writeFile,rename,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {prepareNativePolicyValueDataset} from ${JSON.stringify(moduleUrl)};
const config=JSON.parse(await readFile(process.argv[2]));
const attempt=Number(process.env.LIFELINE_SUPERVISOR_ATTEMPT),sha=b=>createHash('sha256').update(b).digest('hex');
if(!Number.isSafeInteger(attempt)||attempt<1)throw Error('Actual supervisor attempt required');
const result=await prepareNativePolicyValueDataset({datasetRoot:config.dataset,manifestPath:config.manifest,
 expectedManifestSha256:config.manifestHash,runRoot:config.runRoot,resume:attempt>1,
 deadlineEpochMs:config.deadline,maxNewUnits:1});
const records=[];
for(let i=0;i<result.completedRecords;i++){const p=resolve(config.runRoot,'prepared',String(i).padStart(8,'0')+'.json');
 const info=await stat(p,{bigint:true});records.push({index:i,sha256:sha(await readFile(p)),mtime_ns:String(info.mtimeNs)});}
await writeFile(resolve(config.journal,'attempt-'+attempt+'.json'),JSON.stringify({attempt,result,records})+'\\n',{flag:'wx'});
if(config.killFirst&&attempt===1){process.kill(process.pid,'SIGKILL');await new Promise(()=>{});}
const status=result.status==='PREPARED_NOT_TRAINED'?'COMPLETE':(['STOPPED','PAUSED'].includes(result.status)?result.status:'YIELDED');
const progress={schema:'native-pv-preparation-only-engineering-v1',identity:result.identity,status,
 progress_units:result.completedRecords,completed_records:result.completedRecords,total_records:result.totalRecords,
 scope:'Preparation-only fixture completion, not model fitting'};
const path=resolve(config.runRoot,'progress.json'),temp=path+'.fixture.tmp';
await writeFile(temp,JSON.stringify(progress)+'\\n');await rename(temp,path);
console.log(JSON.stringify({status,scope:progress.scope}));process.exit(status==='COMPLETE'?0:75);
`);
const entry=resolve(repo,'web/tools/supervise-ai-experiment-20261117.mjs');
const sources=await nativePolicyValueFitSourceHashes(process.execPath);
const baseIdentity=[entry,workerPath,manifestPath,resolve(dataset,'a.json'),resolve(dataset,'b.json'),
 ...Object.keys(sources).map(p=>isAbsolute(p)?p:resolve(repo,p))];
const outputs=[];
for(const kind of ['clean','killed']){
 const journal=resolve(work,kind+'-journal');await mkdir(journal);
 const runRoot=resolve(work,kind),configPath=resolve(work,kind+'-config.json'),jobPath=resolve(work,kind+'-job.json');
 const deadline=Date.now()+60000;
 const config={dataset,manifest:manifestPath,manifestHash:sha(manifestRaw),runRoot,journal,deadline,killFirst:kind==='killed'};
 await writeFile(configPath,json(config));
 const job={schema:'lifeline-supervised-job-v1',run_root:runRoot,cwd:repo,
  command:[process.execPath,workerPath,configPath],identity_files:[...new Set([...baseIdentity,configPath])],
  max_wall_seconds:45,absolute_deadline_epoch_ms:deadline,worker_wall_seconds:20,
  max_restarts:2,max_no_progress_exits:2,poll_ms:100,stop_grace_seconds:1};
 await writeFile(jobPath,json(job));
 const start=performance.now(),r=spawnSync(process.execPath,[entry,'--job',jobPath],{cwd:repo,encoding:'utf8',windowsHide:true,timeout:55000,maxBuffer:1000000});
 assert.equal(r.status,0,JSON.stringify({kind,status:r.status,signal:r.signal,stdout:r.stdout,stderr:r.stderr,runRoot}));
 const state=JSON.parse(await readFile(resolve(runRoot,'supervisor-state.json')));
 const first=JSON.parse(await readFile(resolve(journal,'attempt-1.json'))),second=JSON.parse(await readFile(resolve(journal,'attempt-2.json')));
 const progress=JSON.parse(await readFile(resolve(runRoot,'progress.json'))),index=JSON.parse(await readFile(resolve(runRoot,'prepared-index.json')));
 assert.equal(state.status,'COMPLETE');assert.equal(state.attempts,2);assert.equal(state.progress_units,2);
 assert.equal(first.result.completedRecords,1);assert.equal(first.result.newRecords,1);
 assert.equal(second.result.completedRecords,2);assert.equal(second.result.newRecords,1);
 assert.deepEqual(first.records[0],second.records[0]);
 assert.equal(progress.schema,'native-pv-preparation-only-engineering-v1');assert.equal(index.status,'PREPARED_NOT_TRAINED');
 assert.equal(state.abnormal_exits,kind==='killed'?1:0);
 outputs.push({kind,elapsed_ms:performance.now()-start,supervisor_status:state.status,attempts:state.attempts,
  abnormal_exits:state.abnormal_exits,progress_units:state.progress_units,first_record_unchanged:true,runRoot,
  job_sha256:sha(await readFile(jobPath)),progress_sha256:sha(await readFile(resolve(runRoot,'progress.json'))),
  index_sha256:sha(await readFile(resolve(runRoot,'prepared-index.json')))});
 console.log(JSON.stringify(outputs.at(-1)));
}
const summary={schema:'native-pv-supervised-preparation-fixture-v1',status:'PASS_PREPARATION_SUPERVISION_NOT_FITTING',
 fixture_root:work,results:outputs,scope:'Real supervisor/guardian, one actual worker self-kill; no Python, model, optimizer or strength run'};
await writeFile(resolve(work,'summary.json'),json(summary));console.log(JSON.stringify(summary));
