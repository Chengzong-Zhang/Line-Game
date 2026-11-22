// Read-only native rule replay for parent-d0 supplement; no model, search or result writes.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {GameEngine} from '../../web/web前端/GameEngine.js';
import {serializeEngineState} from '../../web/web前端/AIStateProtocol.js';
const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../..');
const master=resolve(repo,'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000');
const root=resolve(master,'parent-d0-supplement-20261122'),primary=resolve(master,'final-transfer-v3-20261122');
const PLAN='7d9d576134f81468f4f2fe5baf18ab8d45a767562541b14c8105b47d3d5046c2',BIND='1a8c0a7bd42a8c18efaadd4cc79e36e97ecc9cbc2f724b0e1d55068e8b54f9ac';
const JOBS={a:'bdff123c8ccdf911c971142408a1f5587caa218fc488ca4f617651d55ece20b7',b:'cef8b7f2a7294fc73b54c4ed0cd4a717f2496f882bd292dc7fd961dd925ab03e'};
const CAND='bfc28d6156cc3fc835ed2fc6f18050104061cd42f30c36fd353ac9d8137f0e7a',PARENT='d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15';
const sha=x=>createHash('sha256').update(x).digest('hex'),digest=x=>sha(JSON.stringify(x));
async function load(path,optional=false){try{const raw=await readFile(path);return {path:resolve(path),sha256:sha(raw),value:JSON.parse(raw)}}catch(e){if(optional&&e.code==='ENOENT')return null;throw e}}
const hash=async path=>sha(await readFile(path));function unseal(x){const {integrity,...v}=x;assert.equal(integrity,digest(v));return v;}
function blank(){return {planned:0,natural:0,timeout:0,error:0,truncated:0,in_progress:0,unplayed:0,wins:0,draws:0,losses:0}}
export function applyChecked(engine,a){assert(!engine.gameOver);assert.equal(engine.currentPlayer,a.actor);assert.equal(digest(serializeEngineState(engine)),a.before);const z=a.type==='move'?engine.playMove(a.point):a.type==='pass'?engine.skipTurn():null;assert(z?.success);assert.equal(digest(serializeEngineState(engine)),a.after);}
export function replayGame(config,p,g,opening,frozen){
 assert.equal(g.id,p.id);assert.equal(g.opening.id,opening.id);assert.equal(g.opening.steps.length,opening.actions.length);const engine=new GameEngine(config.settings);engine._isReplayingBatch=true;let moves=0;
 for(const [i,a]of g.opening.steps.entries()){assert.deepEqual({type:a.type,actor:a.actor,point:a.point},opening.actions[i]);applyChecked(engine,a);moves++;}
 assert.deepEqual(serializeEngineState(engine),g.opening.state);assert.equal(digest(serializeEngineState(engine)),g.opening.stateHash);assert.equal(g.opening.stateHash,frozen.state_sha256);
 for(const a of g.actions){assert.equal(a.profileIndex,a.actor==='BLACK'?p.blackProfileIndex:p.whiteProfileIndex);applyChecked(engine,a);moves++;}
 const seat=p.blackProfileIndex===0?'BLACK':'WHITE';let status='in_progress',outcome=null,area=null,leaders=null;
 if(g.result?.status==='terminal'){assert(engine.gameOver);GameEngine.prototype._updateTerritories.call(engine);area=Object.fromEntries(['BLACK','WHITE'].map(k=>[k,engine.cachedTerritories[k].area]));const max=Math.max(...Object.values(area));leaders=Object.keys(area).filter(k=>area[k]===max);assert.deepEqual({area,leaders},g.result.outcome);assert.equal(engine.getWinner(),leaders.length===1?leaders[0]:'DRAW');status='natural';outcome=leaders.length===2?'draws':leaders[0]===seat?'wins':'losses';}
 else if(g.result?.status==='truncated'){assert(!engine.gameOver);assert.equal(g.actions.length,config.maxPlies);status='truncated';}
 else if(g.result){assert(['timeout','error','identity-error','no-result','illegal'].includes(g.result.status));assert(!engine.gameOver);assert.equal(g.result.actor,engine.currentPlayer);const timeout=g.result.status==='timeout';assert.equal(g.result.timeoutForfeit,timeout);assert.equal(g.result.winner,timeout?(engine.currentPlayer==='BLACK'?'WHITE':'BLACK'):null);assert(Number.isFinite(g.result.returnedMs)&&g.result.returnedMs>=0);if(timeout)assert(g.result.returnedMs+2>=config.timeoutMs);status=timeout?'timeout':'error';}
 return {status,outcome,area,leaders,moves};
}
async function selfTest(){
 const c=(await load(resolve(root,'batch-a/config.json'))).value,opening=c.openings[0],p=c.schedule[0],e=new GameEngine(c.settings);e._isReplayingBatch=true;const steps=[];
 function perform(type,point){const actor=e.currentPlayer,before=digest(serializeEngineState(e));const z=type==='move'?e.playMove(point):e.skipTurn();assert(z.success);return {type,actor,point,before,after:digest(serializeEngineState(e))};}
 for(const a of opening.actions){assert.equal(e.currentPlayer,a.actor);steps.push(perform(a.type,a.point));}
 const state=serializeEngineState(e),stateHash=digest(state),actions=[];
 while(!e.gameOver&&actions.length<2){const a=perform('pass',null);a.profileIndex=a.actor==='BLACK'?p.blackProfileIndex:p.whiteProfileIndex;actions.push(a);}
 assert(e.gameOver);GameEngine.prototype._updateTerritories.call(e);const area=Object.fromEntries(['BLACK','WHITE'].map(k=>[k,e.cachedTerritories[k].area]));const top=Math.max(...Object.values(area)),leaders=Object.keys(area).filter(k=>area[k]===top);
 const game={id:p.id,opening:{id:opening.id,steps,state,stateHash},actions,result:{status:'terminal',outcome:{area,leaders}}};const frozen={state_sha256:stateHash};const verified=replayGame(c,p,game,opening,frozen);assert.equal(verified.status,'natural');assert.deepEqual(verified.area,area);
 const bad=structuredClone(game);bad.actions[0].after='0'.repeat(64);assert.throws(()=>replayGame(c,p,bad,opening,frozen));const badWinner=structuredClone(game);badWinner.result.outcome.area.BLACK++;assert.throws(()=>replayGame(c,p,badWinner,opening,frozen));
 console.log(JSON.stringify({status:'SELF_TEST_PASS',scope:'isolated frozen prefix, native terminal replay, hash and area tamper rejection; no model/search'}));
}
async function audit(mode){
 assert(['--partial','--complete'].includes(mode),'Use --partial or --complete');const inputs={},keep=(k,f)=>{inputs[k]={path:f.path,sha256:f.sha256};return f.value};
 const pf=await load(resolve(root,'plan.json')),plan=keep('plan',pf);assert.equal(pf.sha256,PLAN);assert.equal(plan.planned_games,8);assert.equal(plan.candidate_sha256,CAND);assert.equal(plan.parent_sha256,PARENT);assert.equal(plan.deadline_epoch_ms,1795365000000);assert.equal(plan.start_before_epoch_ms,1795360800000);
 const bf=await load(resolve(root,'binding.json')),binding=keep('binding',bf);assert.equal(bf.sha256,BIND);assert.equal(binding.plan_sha256,PLAN);for(const [p,h]of Object.entries(binding.source_hashes))assert.equal(await hash(p),h,`source drift ${p}`);
 const frozenf=await load(plan.frozen_openings_path),frozen=keep('frozen_openings',frozenf);assert.equal(frozenf.sha256,plan.frozen_openings_sha256);assert.equal(frozen.openings.length,4);
 const primaryPlan=await load(plan.primary_plan_path);keep('primary_plan',primaryPlan);assert.equal(primaryPlan.sha256,plan.primary_plan_sha256);
 const firstFile=await load(resolve(root,'first-start.json'),true);let first=null;
 if(firstFile){first=unseal(keep('first_start',firstFile));assert.equal(first.schema,'lifeline-parent-d0-first-start-v1');assert.equal(first.plan_sha256,PLAN);assert.equal(first.binding_sha256,BIND);assert(Number.isSafeInteger(first.started_epoch_ms)&&first.started_epoch_ms<1795360800000);
  const reporter=resolve(repo,'working/tools/report-final-transfer-v3-20261122.mjs');const proc=spawnSync(process.execPath,[reporter,'--partial'],{cwd:repo,encoding:'utf8',maxBuffer:8*1024*1024});assert.equal(proc.status,0,proc.stderr);const x=JSON.parse(proc.stdout);assert.equal(x.status,'COMPLETE_RULE_REPLAY_NOT_ADMISSION');assert(x.batches.every(b=>b.clean_complete));const keys=['plan',...['a','b'].flatMap(b=>['config','job','checkpoint','supervisor','progress','summary','final_exit'].map(k=>`batch_${b}_${k}`))];assert.equal(first.primary_evidence_sha256,digest(keys.map(k=>{assert(x.inputs[k]);return [k,x.inputs[k].sha256]})));
 }
 const totals=blank(),bySeat={BLACK:blank(),WHITE:blank()},games=[],batches=[];let moves=0,allComplete=true;
 for(const [i,id]of ['a','b'].entries()){
  const batch=plan.batches[i],dir=resolve(root,`batch-${id}`);assert.equal(batch.batch,id);assert.equal(resolve(batch.path),resolve(dir,'config.json'));const cf=await load(batch.path),cfg=keep(`batch_${id}_config`,cf);assert.equal(cf.sha256,batch.sha256);assert.equal(cf.sha256,binding.config_sha256[id]);assert.equal(cfg.profiles.length,2);assert.equal(cfg.profiles[0].candidateSha256,CAND);assert.equal(cfg.profiles[1].candidateSha256,PARENT);for(const profile of cfg.profiles)assert.equal(await hash(profile.candidatePath),profile.candidateSha256);
  assert.deepEqual(cfg.openings,frozen.openings.slice(i*2,i*2+2).map(({id,actions})=>({id,actions})));const schedule=cfg.openings.flatMap(o=>[[0,1],[1,0]].map(([blackProfileIndex,whiteProfileIndex])=>({id:`opening-${o.id}-black-${blackProfileIndex}-white-${whiteProfileIndex}`,openingId:o.id,blackProfileIndex,whiteProfileIndex})));assert.deepEqual(cfg.schedule,schedule);assert.equal(schedule.length,4);
  const jf=await load(resolve(dir,'job.json')),job=keep(`batch_${id}_job`,jf);assert.equal(jf.sha256,JOBS[id]);assert.equal(job.absolute_deadline_epoch_ms,1795365000000);assert.equal(resolve(job.run_root),dir);assert.deepEqual(job.command.slice(1),[resolve(repo,'working/tools/run-PARENT-D0-SUPPLEMENT-20261122-checked.mjs'),'--binding',resolve(root,'binding.json'),'--binding-sha256',BIND,'--batch',id]);assert(job.identity_files.includes(resolve(root,'binding.json')));
  const ifiles={},supervisor=resolve(repo,'web/tools/supervise-three-player-job-v2.mjs'),guardian=resolve(dirname(supervisor),'windows-job-guardian-20261117.ps1');for(const p of [supervisor,...(process.platform==='win32'?[guardian,resolve(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),process.execPath]:[]),...job.identity_files.map(p=>resolve(job.cwd,p))])ifiles[p]=await hash(p);const jobIdentity=digest({raw_job_sha256:jf.sha256,identity_files:ifiles});
  const cpFile=await load(resolve(dir,'checkpoint.json'),true),supFile=await load(resolve(dir,'supervisor-state.json'),true),progFile=await load(resolve(dir,'progress.json'),true),summaryFile=await load(resolve(dir,'summary.json'),true);let cp=null,sup=null,prog=null,summary=null,clean=false;
  if(cpFile){cp=unseal(keep(`batch_${id}_checkpoint`,cpFile));assert(first,'A first-start receipt is required');assert(cp.games.length<=4);assert.equal(cp.units,cp.games.reduce((n,g)=>n+g.actions.length+(g.result?1:0),0));}
  if(supFile){sup=unseal(keep(`batch_${id}_supervisor`,supFile));assert.equal(sup.identity,jobIdentity);assert.equal(sup.deadline_epoch_ms,1795365000000);if(cp&&sup.worker_identity)assert.equal(sup.worker_identity,cp.identity);}
  if(progFile){prog=keep(`batch_${id}_progress`,progFile);assert.equal(prog.planned_games,4);if(cp)assert.equal(prog.identity,cp.identity);}
  if(summaryFile){summary=keep(`batch_${id}_summary`,summaryFile);assert(cp);assert.equal(summary.identity,cp.identity);assert.equal(summary.configHash,cf.sha256);assert.equal(cp.identity,digest({configHash:summary.configHash,sourceHashes:summary.sourceHashes,runtime:summary.runtime}));for(const [p,h]of Object.entries(summary.sourceHashes))assert.equal(await hash(p),h,`arena source drift ${p}`);assert.equal(summary.games.length,cp.games.length);for(let j=0;j<cp.games.length;j++)assert.deepEqual(summary.games[j],{id:cp.games[j].id,actions:cp.games[j].actions.length,result:cp.games[j].result});}
  if(sup?.status==='COMPLETE'){assert(cp&&prog&&summary);const exit=keep(`batch_${id}_final_exit`,await load(resolve(dir,`worker-${sup.attempts}.exit.json`)));assert.equal(exit.attempt,sup.attempts);assert.equal(exit.identity,sup.identity);assert.equal(exit.exit_code,0);assert.equal(exit.signal,null);assert.equal(exit.cancelled,null);assert.equal(sup.worker_pid,null);assert.equal(sup.active_attempt,null);assert.equal(prog.status,'COMPLETE');assert.equal(prog.completed_games,4);assert.equal(prog.progress_units,cp.units);assert.equal(cp.games.length,4);assert(cp.games.every(g=>g.result));clean=true;}
  if(id==='b'&&(sup||cp||prog||summary))assert(batches[0].clean_complete,'Batch B started without a completed A');
  allComplete&&=clean;batches.push({id,supervisor_status:sup?.status??'NOT_STARTED',checkpoint_games:cp?.games.length??0,completed_games:cp?.games.filter(g=>g.result).length??0,clean_complete:clean});
  for(let j=0;j<4;j++){const p=schedule[j],seat=p.blackProfileIndex===0?'BLACK':'WHITE',g=cp?.games[j];let r={status:'unplayed',outcome:null,area:null,leaders:null,moves:0};if(g){if(j<cp.games.length-1)assert(g.result);const o=cfg.openings.find(o=>o.id===p.openingId);r=replayGame(cfg,p,g,o,frozen.openings.find(x=>x.id===o.id));}moves+=r.moves;for(const t of [totals,bySeat[seat]]){t.planned++;t[r.status]++;if(r.outcome)t[r.outcome]++;}games.push({batch:id,id:p.id,opening:p.openingId,candidate_seat:seat,status:r.status,raw_status:g?.result?.status??null,actions_after_prefix:g?.actions.length??0,area:r.area,leaders:r.leaders,candidate_result:r.outcome});}
 }
 for(const t of [totals,...Object.values(bySeat)])assert.equal(t.planned,t.natural+t.timeout+t.error+t.truncated+t.in_progress+t.unplayed);
 if(mode==='--complete')assert(allComplete&&totals.planned===8&&totals.in_progress+totals.unplayed===0,'Both batches must have four results and clean final exits');
 const notStarted=batches.every(x=>x.supervisor_status==='NOT_STARTED'&&x.checkpoint_games===0)&&!first;
 return {schema:'parent-d0-independent-native-replay-v1',status:allComplete?'COMPLETE_RULE_REPLAY_NOT_ADMISSION':notStarted?'NOT_STARTED':'PARTIAL_SNAPSHOT_NOT_FORMAL',audited_at:new Date().toISOString(),plan_sha256:PLAN,binding_sha256:BIND,candidate_sha256:CAND,parent_sha256:PARENT,source_hashes_verified:Object.keys(binding.source_hashes).length,inputs,batches,totals,by_seat:bySeat,replayed_actions_including_prefix:moves,games,limitations:['Native rule replay uses the same engine; no search/model execution.','Only natural terminals enter WDL; failures and unfinished games remain in the planned denominator.','Eight games cannot establish stable superiority or product admission.']};
}
if(process.argv[1]&&resolve(process.argv[1])===self){try{assert.equal(process.argv.length,3);if(process.argv[2]==='--self-test')await selfTest();else console.log(JSON.stringify(await audit(process.argv[2])));}catch(e){console.error(e.stack);process.exitCode=1;}}
