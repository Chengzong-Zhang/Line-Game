import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { unseal } from './neural-posttraining-data.mjs';
import { sampleNativeSearchAction } from './native-search-sampling-v1.mjs';

// Bounded engineering exercise only. Caller supplies the frozen production-scope
// g11 candidate; no model is trained and no strength claim is made.
const args=process.argv.slice(2), flags=['--candidate','--candidate-sha','--absolute-deadline-ms'];
assert.equal(args.length,6); for(const flag of flags) assert.equal(args.filter(x=>x===flag).length,1);
const opt=k=>args[args.indexOf(k)+1], candidate=opt('--candidate'), expected=opt('--candidate-sha');
const deadline=Number(opt('--absolute-deadline-ms')), start=Date.now(), end=Math.min(deadline,start+120000);
assert.ok(isAbsolute(candidate) && /^[a-f0-9]{64}$/.test(expected));
assert.ok(Number.isSafeInteger(deadline) && end-start>1000,'Insufficient deadline');
const sha=x=>createHash('sha256').update(x).digest('hex'), digest=x=>sha(JSON.stringify(x));
assert.equal(sha(await readFile(candidate)),expected,'Candidate bytes changed');
const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const work=await mkdtemp(resolve(repo,'working/tmp/native-search-arena-recovery-'));
const run=resolve(work,'arena'), configPath=resolve(work,'config.json');
const settings={gridSize:11,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',
  rootMode:'classic',deferTerritoryUpdates:true,protectionRule:'duel-first-unprotected-v1'};
function opening(id, firstChoice) {
  const engine=new GameEngine(settings); engine._isReplayingBatch=true; const actions=[];
  for(let i=0;i<4;i++) {
    const moves=engine.getLegalMoves(); assert.ok(moves.length>firstChoice);
    const action={actor:engine.currentPlayer,type:'move',point:[...moves[i===0?firstChoice:0].point]};
    assert.equal(engine.playMove(action.point).success,true); actions.push(action);
  }
  assert.equal(engine.gameOver,false); return {id,actions};
}
const openings=[opening('one',0),opening('two',1)];
const profile={strategy:'native-pv-puct-v1',candidatePath:candidate,candidateSha256:expected,testOnly:false,
  timeLimitMs:5000,searchTimeMs:2500,maxSimulations:256,maxNodes:256,maxDepth:16,cPuct:1.4,priorMix:0.05,proofTimeMs:0};
const config={schema:'lifeline-baseline-arena-v7-native-selfplay',description:'bounded real worker recovery check',settings,
  profiles:[profile,{...profile}],timeoutMs:5000,maxPlies:4,dataPolicy:{selection:'root-visits-temperature-1',seed:27},openings,
  schedule:openings.map(o=>({id:`opening-${o.id}-black-0-white-1`,openingId:o.id,blackProfileIndex:0,whiteProfileIndex:1}))};
await writeFile(configPath,JSON.stringify(config)+'\n',{flag:'wx'});
const runner=resolve(repo,'web/tools/run-ai-baseline-arena-20261117.mjs');
let child=null, timer=null;
function launch(extra=[]) {
  const p=spawn(process.execPath,[runner,'--config',configPath,'--run-root',run,...extra],{stdio:['ignore','pipe','pipe'],windowsHide:true});
  let output=''; p.stdout.on('data',x=>output+=x); p.stderr.on('data',x=>output+=x);
  const done=new Promise((resolveDone,reject)=>{p.once('error',reject);p.once('exit',(code,signal)=>resolveDone({code,signal,output}));});
  return {p,done};
}
async function readCheckpoint() {
  try { return unseal(JSON.parse(await readFile(resolve(run,'checkpoint.json'),'utf8'))); }
  catch(e) { if(e.code==='ENOENT') return null; throw e; }
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try {
  child=launch();
  timer=setTimeout(()=>child?.p.kill('SIGKILL'),Math.max(1,end-Date.now()));
  let first=null, exited=false; child.done.then(()=>{exited=true;});
  while(Date.now()<end && !exited) {
    const cp=await readCheckpoint();
    if(cp?.games?.[0]?.actions?.length>=1) { first=cp; break; }
    await sleep(25);
  }
  assert.ok(first,'No persisted action before process exit or deadline');
  assert.equal(child.p.kill('SIGKILL'),true,'Could not kill arena');
  const killed=await child.done; child=null;
  assert.ok(killed.code!==0,'Arena exited normally before interruption');
  const prefix=await readCheckpoint();
  assert.ok(prefix?.games?.[0]?.actions?.length>=1 && prefix.games.some(g=>!g.result),'No interrupted persisted prefix');
  await writeFile(resolve(work,'interrupted-checkpoint.json'),JSON.stringify(prefix)+'\n',{flag:'wx'});
  assert.ok(Date.now()<end,'Deadline expired before resume');
  child=launch(['--resume']);
  const resumed=await child.done; child=null;
  assert.equal(resumed.code,0,`Resume failed: ${resumed.output}`);
  assert.ok(Date.now()<end,'Deadline expired');
  const complete=await readCheckpoint();
  assert.equal(complete.identity,prefix.identity); assert.equal(complete.games.length,2);
  for(let i=0;i<prefix.games.length;i++) {
    const prior=prefix.games[i], after=complete.games[i];
    assert.equal(after.id,prior.id); assert.deepEqual(after.opening,prior.opening);
    assert.deepEqual(after.actions.slice(0,prior.actions.length),prior.actions,'Persisted actions changed or repeated');
    if(prior.result) assert.deepEqual(after.result,prior.result);
  }
  let sampled=0, total=0;
  for(const game of complete.games) {
    assert.ok(game.result && ['truncated','terminal'].includes(game.result.status),'Incomplete or failed game');
    const engine=new GameEngine(settings); engine._isReplayingBatch=true;
    const replay=row=>{assert.equal(row.actor,engine.currentPlayer);assert.equal(row.before,digest(serializeEngineState(engine)));
      const r=row.type==='pass'?engine.skipTurn():engine.playMove(row.point);assert.equal(r.success,true);
      assert.equal(row.after,digest(serializeEngineState(engine)));};
    for(const row of game.opening.steps) replay(row);
    assert.deepEqual(serializeEngineState(engine),game.opening.state);
    assert.equal(digest(serializeEngineState(engine)),game.opening.stateHash);
    for(const [i,row] of game.actions.entries()) {
      assert.ok(row.searchSampling,'Search did not cover all roots; no sampling evidence');
      const picked=sampleNativeSearchAction({search:row.workerEvidence.search,runSeed:config.dataPolicy.seed,
        gameId:game.id,decisionIndex:game.opening.steps.length+i,stateSha256:row.before});
      assert.deepEqual(picked.selection,row.searchSampling);assert.deepEqual(picked.action,{type:row.type,point:row.point});
      replay(row); sampled++;total++;
    }
    assert.equal(engine.gameOver,game.result.status==='terminal');
  }
  const receipt={status:'PASS_REAL_NATIVE_V7_INTERRUPTION_RECOVERY',candidate_sha256:expected,
    interrupted_units:prefix.units,completed_units:complete.units,games:complete.games.length,actions:total,sampled_actions:sampled,
    opening_plies:4,max_arena_actions:4,deadline_epoch_ms:deadline,elapsed_ms:Date.now()-start,
    scope:'real g11 worker and sampled-action replay; bounded interruption recovery, no training or strength claim'};
  await writeFile(resolve(work,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({...receipt,evidence_root:work}));
} finally {
  clearTimeout(timer);
  if(child) { child.p.kill('SIGKILL'); await child.done; }
}
