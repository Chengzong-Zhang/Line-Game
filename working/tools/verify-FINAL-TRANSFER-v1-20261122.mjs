// Independent rule-only audit of frozen prefixes and the 30 historical trajectories.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname,resolve } from 'node:path';
import { GameEngine } from '../../web/web前端/GameEngine.js';
import { serializeEngineState } from '../../web/web前端/AIStateProtocol.js';
const sha=x=>createHash('sha256').update(x).digest('hex'),digest=x=>sha(JSON.stringify(x));
const openPath=resolve('working/task/high-level-ai-20261117/FINAL-TRANSFER-v1-20261122-OPENINGS-R2.json');
const frozenBytes=await readFile(openPath);assert.equal(sha(frozenBytes),'06169fa9df941ad83eacd9083e0272de44fb1297b3ee05903302d10f60b17493');
const frozen=JSON.parse(frozenBytes),cfg=JSON.parse(await readFile('working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000/generalization-loop-v3/config.json','utf8'));
assert.equal(sha(await readFile('working/tools/prepare-FINAL-TRANSFER-v1-20261122-r2.mjs')),frozen.preparer_sha256);
const manifestPath=cfg.initialBatches[0].manifestPath,raw=await readFile(manifestPath);
assert.equal(sha(raw),frozen.historical_manifest_sha256);const manifest=JSON.parse(raw),firsts=new Set(),states=new Set(),paths=new Set();
for(const g of Object.values(manifest.lineage.first_action_groups))firsts.add(JSON.stringify(g.first_action??null));
for(const t of cfg.dataTemplates)for(const o of t.config.openings)firsts.add(JSON.stringify(o.actions[0]??null));
for(const group of cfg.dev.openingsByGeneration)for(const o of group)firsts.add(JSON.stringify(o.actions[0]??null));
for(const record of manifest.records){
 const f=resolve(dirname(manifestPath),record.trajectory.path);if(paths.has(f))continue;paths.add(f);
 const bytes=await readFile(f);assert.equal(sha(bytes),record.trajectory.sha256);const t=JSON.parse(bytes);
 const e=new GameEngine(t.settings);e._isReplayingBatch=true;
 assert.equal(digest(serializeEngineState(e)),t.initial_state_sha256);states.add(t.initial_state_sha256);
 if(t.actions.length){const a=t.actions[0];firsts.add(JSON.stringify({type:a.type,actor:a.actor,point:a.point}));}
 for(const a of t.actions){assert.equal(e.currentPlayer,a.actor);assert.equal(digest(serializeEngineState(e)),a.before_sha256);
  const result=a.type==='pass'?e.skipTurn():e.playMove(a.point);assert.equal(result.success,true);
  const hash=digest(serializeEngineState(e));assert.equal(hash,a.after_sha256);states.add(hash);}
 if(t.result.final_state_sha256)assert.equal(digest(serializeEngineState(e)),t.result.final_state_sha256);
}
assert.equal(paths.size,30);
const initial=new GameEngine(cfg.dataTemplates[0].config.settings),legal=initial.getLegalMoves().map(m=>({type:'move',actor:initial.currentPlayer,point:m.point}));
legal.sort((a,b)=>initial._keyToIdx.get(a.point.join(','))-initial._keyToIdx.get(b.point.join(',')));
const available=legal.filter(a=>!firsts.has(JSON.stringify(a)));assert.ok(available.length>=4);
assert.deepEqual(frozen.openings.map(x=>x.actions[0]),available.slice(0,4));
assert.deepEqual(frozen.openings.map(x=>x.actions[0].point),[[1,0],[2,0],[4,0],[6,0]]);
const newStates=new Set();
for(const o of frozen.openings){const e=new GameEngine(cfg.dataTemplates[0].config.settings);e._isReplayingBatch=true;
 assert.equal(o.actions.length,4);for(const a of o.actions){assert.equal(e.currentPlayer,a.actor);assert.equal(e.playMove(a.point).success,true);assert.equal(e.gameOver,false);}
 const h=digest(serializeEngineState(e));assert.equal(h,o.state_sha256);assert(!states.has(h));assert(!newStates.has(h));newStates.add(h);}
console.log(JSON.stringify({status:'PASS_FINAL_TRANSFER_PREFIX_RULE_REPLAY',historical_trajectories:paths.size,
 historical_states:states.size,available_move_first_groups:available.length,openings:newStates.size,scope:'native rule replay only; no model or search'}));
