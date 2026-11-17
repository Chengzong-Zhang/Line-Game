// Bounded eligibility diagnostic, not a product patch or strength evaluation.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {engineFromTrainingState} from './defensive-training-data-v1.mjs';
import {serializeEngineState} from '../web前端/AIStateProtocol.js';
import {solveExactEndgame as baseline} from '../web前端/ExactEndgame.js';

const sha=b=>createHash('sha256').update(b).digest('hex');
const digest=v=>sha(JSON.stringify(v));
const rawPath=resolve('working/tmp/high-level-ai-20261117/arena/screening-v2-duel-M1UPbq/checkpoint.json');
const raw=await readFile(rawPath);assert.equal(sha(raw),'4515c01a39662ff84378fba1df526bd5d7ac51e2c4e66c792815a1275cce9e2e');
const checkpoint=JSON.parse(raw),{integrity,...body}=checkpoint;assert.equal(integrity,digest(body));
const solverPath=resolve('web/web前端/ExactEndgame.js'),original=await readFile(solverPath,'utf8');
const gate='source.validPositions.length <= 55';assert.equal(original.split(gate).length,2);
const widened=original.replace(gate,'source.validPositions.length <= 66');
const moduleCode=widened.replace("'./GameEngine.js?v=20261029-unified-r1'",JSON.stringify(pathToFileURL(resolve('web/web前端/GameEngine.js')).href+'?v=20261029-unified-r1'));
const {solveExactEndgame:candidate}=await import('data:text/javascript;base64,'+Buffer.from(moduleCode).toString('base64'));
const eligible=[],seen=new Set();
for(const game of checkpoint.games){
 const engine=engineFromTrainingState(game.opening.state);
 assert.equal(digest(serializeEngineState(engine)),game.opening.stateHash);
 for(const [i,action]of game.actions.entries()){
  const state=serializeEngineState(engine),hash=digest(state);assert.equal(hash,action.before);assert.equal(engine.currentPlayer,action.actor);
  const roots=engine.getLegalMoves().length+1;
  if(roots>=2&&roots<=4&&!seen.has(hash)){seen.add(hash);eligible.push({gameId:game.id,workerPly:i,actor:engine.currentPlayer,roots,state,stateHash:hash});}
  const applied=action.type==='pass'?engine.skipTurn():engine.playMove(action.point);assert.equal(applied.success,true);assert.equal(digest(serializeEngineState(engine)),action.after);
 }
 assert.equal(engine.gameOver,true);
}
const selected=[];
for(const actor of ['BLACK','WHITE'])for(const wanted of [2,3]){
 const found=eligible.find(c=>c.actor===actor&&c.roots===wanted&&!selected.some(p=>p.gameId===c.gameId));
 if(found)selected.push(found);
}
for(const c of eligible)if(selected.length<4&&!selected.some(p=>p.stateHash===c.stateHash))selected.push(c);
const stop=Symbol('reference-budget');
function reference(state){
 const e=engineFromTrainingState(state),actor=e.currentPlayer,end=performance.now()+500,max=15000;let nodes=0;
 const budget=()=>{if(performance.now()>=end||nodes>=max)throw stop;};
 const actions=()=>{budget();return [...e.getLegalMoves().map(m=>m.point),null];};
 const apply=p=>{budget();assert.equal((p===null?e.skipTurn():e.playMove(p)).success,true);budget();};
 const visit=ply=>{budget();nodes++;if(ply>=256)throw stop;
  if(e.gameOver){e._updateTerritories();budget();const enemy=e.activePlayers.find(p=>p!==actor);return Math.sign(e.cachedTerritories[actor].area-e.cachedTerritories[enemy].area);}
  const maxing=e.currentPlayer===actor;let best=maxing?-Infinity:Infinity;
  for(const point of actions()){const saved=e._captureReplayState();try{apply(point);const value=visit(ply+1);best=maxing?Math.max(best,value):Math.min(best,value);}finally{e._restoreReplayState(saved);}}
  return best;
 };
 try{const roots=[];for(const point of actions()){const saved=e._captureReplayState();let value;try{apply(point);value=visit(1);}finally{e._restoreReplayState(saved);}roots.push({point,value});}return {status:'complete',nodes,roots};}
 catch(error){if(error!==stop)throw error;return {status:'unknown',nodes,roots:[]};}
}
const rows=[];
for(const item of selected){const engine=engineFromTrainingState(item.state),saved=engine._captureReplayState();
 const old=baseline(engine,{timeMs:100,maxNodes:5000});assert.equal(old.status,'not-applicable');
 const tested=candidate(engine,{timeMs:100,maxNodes:5000});assert.deepEqual(engine._captureReplayState(),saved);
 const ref=reference(item.state);
 if(tested.status==='complete'&&ref.status==='complete')assert.deepEqual(tested.roots.map(r=>({point:r.point,value:r.value})),ref.roots);
 rows.push({...item,baseline:old,candidate:tested,reference:ref});
}
const base=resolve('working/tmp/high-level-ai-20261117/endgame-g11');await mkdir(base,{recursive:true});const run=await mkdtemp(resolve(base,'eligibility-'));
const result={schema:'lifeline-exact-g11-eligibility-calibration-v1',observedUtc:new Date().toISOString(),scope:'Four native game-prefix probes; derived solver changes only point eligibility 55 to 66; no product modification or strength claim',
source:{checkpoint:rawPath,checkpointSha256:sha(raw),solver:solverPath,originalSha256:sha(original),widenedSha256:sha(widened),dataUrlModuleSha256:sha(moduleCode)},eligibleStates:eligible.length,
selected:rows.map(({state,...row})=>row),runRoot:run,limits:['Independent exhaustive algorithm uses the same native rules engine.','Unknown or incomplete trees provide no action values.','No Worker routing, target phone or strength improvement has been tested.']};
await writeFile(resolve(run,'selected-states.json'),JSON.stringify(selected,null,2)+'\n');await writeFile(resolve(run,'result.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({runRoot:run,eligible:eligible.length,results:rows.map(r=>({game:r.gameId,ply:r.workerPly,actor:r.actor,roots:r.roots,candidate:r.candidate.status,nodes:r.candidate.nodes,elapsedMs:r.candidate.elapsedMs,reference:r.reference.status,values:r.candidate.roots.map(v=>v.value)}))}));
