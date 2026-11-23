// Two fixed known-state mechanism probes. No model, training, or strength claim.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {GameEngine} from '../../web/web前端/GameEngine.js';
import {serializeEngineState} from '../../web/web前端/AIStateProtocol.js';
import {MinimaxAI} from '../../web/web前端/AIEngine.js';
import {nativeAnytimeMinimax} from '../../web/tools/native-anytime-minimax-v1.mjs';

const sha=x=>createHash('sha256').update(x).digest('hex'), digest=x=>sha(JSON.stringify(x));
const base=resolve('working/tmp/high-level-ai-20261117');
const final=resolve(base,'native-pv-generalization-10h-1795329000000/final-transfer-v3-20261122');
const deadline=1795365000000, timeMs=1000, requestedDepth=4;
const load=async p=>{const b=await readFile(p);return {path:resolve(p),sha256:sha(b),value:JSON.parse(b)}};
assert(Date.now()<deadline,'Original window expired');
const sources={};
for(const p of ['working/tools/compare-native-anytime-minimax-20261122.mjs',
 'web/tools/native-anytime-minimax-v1.mjs','web/web前端/AIEngine.js',
 'web/web前端/GameEngine.js','web/web前端/AIStateProtocol.js'])sources[p]=sha(await readFile(p));
const plan=await load(resolve(final,'plan.json'));
assert.equal(plan.sha256,'adc83cebb455c1f3b27c228544d3c40ecf477357ad8031b3f9d218583b079982');
for(const [p,h]of Object.entries(plan.value.source_hashes))assert.equal(sha(await readFile(p)),h,`Frozen drift ${p}`);
const snapshotHash='9baf86914a610df38ac16e70aad224cc47f3043bb253be73938c2cd83c0ea9b2';
const snapshot=await load(resolve(base,`loss-diagnostic-b-${snapshotHash}.json`));
assert.equal(snapshot.sha256,snapshotHash);const {integrity,...cp}=snapshot.value;assert.equal(integrity,digest(cp));
const config=await load(resolve(final,'batch-b/config.json'));
assert.equal(config.sha256,plan.value.batches[1].config_sha256);
function apply(e,a){assert.equal(e.currentPlayer,a.actor);assert.equal(digest(serializeEngineState(e)),a.before);
 const r=a.type==='pass'?e.skipTurn():e.playMove(a.point);assert(r?.success);assert.equal(digest(serializeEngineState(e)),a.after);}
function clone(e){const c=new GameEngine(config.value.settings);c._restoreReplayState(e._captureReplayState());c._isReplayingBatch=true;
 assert.equal(digest(serializeEngineState(c)),digest(serializeEngineState(e)));return c;}
const chosen=cp.games.find(g=>g.id==='opening-final-transfer-4-black-0-white-2');assert(chosen?.result);
const cases=[];
for(const [id,pastActions,order] of [['opening-only',0,['anytime','legacy']],['known-loss-before-action-17',16,['legacy','anytime']]]){
 const e=new GameEngine(config.value.settings);e._isReplayingBatch=true;
 for(const a of chosen.opening.steps)apply(e,a);for(const a of chosen.actions.slice(0,pastActions))apply(e,a);
 assert(!e.gameOver);const stateHash=digest(serializeEngineState(e)), actor=e.currentPlayer, runs=[];
 const legal=new Set(clone(e).getLegalMoves().map(m=>m.point.join(',')));legal.add('PASS');
 for(const kind of order){
  assert(Date.now()<deadline,'Original window expired');const work=clone(e),before=digest(serializeEngineState(work));
  const start=performance.now(),end=start+timeMs;let moves,stats;
  if(kind==='legacy'){const ai=new MinimaxAI(requestedDepth);moves=ai.getTopMoves(work,actor,1,{deadline:end,clock:()=>performance.now()});stats=ai.lastSearch;}
  else {const r=nativeAnytimeMinimax(work,{requestedDepth,deadline:end,topN:1,clock:()=>performance.now()});moves=r.moves;
   const {moves:_moves,...rest}=r;stats=rest;}
  const elapsedMs=performance.now()-start;
  assert.equal(digest(serializeEngineState(work)),before,'Search changed caller state');
  assert.equal(digest(serializeEngineState(e)),stateHash,'Original position changed');
  const normalized=(moves??[]).map(m=>({type:m.point===null?'pass':'move',point:m.point,score:m.score??null}));
  for(const m of normalized){assert(legal.has(m.point===null?'PASS':m.point.join(',')));const p=clone(e);
   assert((m.type==='pass'?p.skipTurn():p.playMove(m.point)).success);}
  runs.push({kind,elapsedMs,budgetMs:timeMs,overrunMs:Math.max(0,elapsedMs-timeMs),moves:normalized,stats});
 }
 cases.push({id,game_id:chosen.id,opening:chosen.opening.id,actions_after_prefix:pastActions,state_sha256:stateHash,actor,order,runs});
}
for(const [p,h]of Object.entries(sources))assert.equal(sha(await readFile(p)),h,`Source changed ${p}`);
assert(Date.now()<deadline,'Original window expired');
console.log(JSON.stringify({schema:'lifeline-anytime-minimax-known-state-probe-v1',status:'COMPLETE_MECHANISM_PROBE_NOT_STRENGTH',
 time_ms_per_request:timeMs,requested_depth:requestedDepth,source_hashes:sources,inputs:{plan:plan.sha256,config:config.sha256,snapshot:snapshot.sha256},cases,
 limitations:['Two preselected known states, no complete games or independent strength comparison.',
 'Each method gets a separate cooperative 1000ms deadline; operations may overrun and elapsed time is recorded.',
 'Both reuse the legacy candidate cap and scoring; completed iteration is not a full-legal-root teacher certificate.',
 'Balanced order over two cases does not establish a performance improvement.','No model or training, product integration or publication.']},null,2));
