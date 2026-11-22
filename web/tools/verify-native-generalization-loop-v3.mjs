import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {assessNativeGenerationData,assessNativeGenerationManifest,scoreNativeGenerationDev} from './run-native-selfplay-loop-v3.mjs';
import {validateNativeV3Authorization} from './prepare-native-generation-v3.mjs';
import {sealed} from './neural-posttraining-data.mjs';
const schedule=Array.from({length:24},(_,i)=>({id:`g${i}`,openingId:`o${Math.floor(i/4)}`}));
const config={schedule}, cp={units:24,games:schedule.map((p,i)=>({id:p.id,opening:{id:p.openingId},actions:[],result:{status:i<8?'terminal':i%2?'timeout':'truncated'}}))};
assert.deepEqual(assessNativeGenerationData(config,cp).counts,{terminal:8,timeout:8,truncated:8});
for(const change of [c=>c.games.pop(),c=>c.games[0].result.status='timeout',c=>c.games[8].result.status='illegal',c=>c.games[8].result.status='identity-error',c=>c.games[8].result.status='error',c=>c.games[3].id='other',c=>c.units++]){const c=structuredClone(cp);change(c);assert.throws(()=>assessNativeGenerationData(config,c));}
const manifest={schema:'lifeline-native-policy-value-dataset-v1',status:'FROZEN_DATA_NOT_TRAINED',lineage:{generator_version:'native-mixed-dataset-from-arena-v3',counts:{search_policy_units:128}},records:[{kind:'native_search_policy-v1',states:Array.from({length:128},(_,i)=>({decision_index:i}))}]};
assert.equal(assessNativeGenerationManifest(manifest).new_qualified_policy_targets,128);
for(const change of [m=>m.records[0].states.pop(),m=>m.lineage.counts.search_policy_units=127,m=>m.lineage.generator_version='other']){const m=structuredClone(manifest);change(m);assert.throws(()=>assessNativeGenerationManifest(m));}
const sha=b=>createHash('sha256').update(b).digest('hex');const w=Buffer.from(JSON.stringify({schema:'lifeline-authorized-compute-window-v1',start_epoch_ms:1000,deadline_epoch_ms:2000,max_wall_ms:1000,scope:'native-pv-generalization-v3'}));const a=Buffer.from(JSON.stringify({schema:'lifeline-owner-training-direction-v1',parent_window_sha256:sha(w),master_start_epoch_ms:1000,absolute_deadline_epoch_ms:2000,training_allowed:true,publication_allowed:false,paid_compute_allowed:false}));const req={windowRaw:w,authorizationRaw:a,windowSha256:sha(w),authorizationSha256:sha(a),start:1000,deadline:2000,now:1500};
assert.equal(validateNativeV3Authorization(req).deadline_epoch_ms,2000);
for(const change of [r=>r.now=2000,r=>r.now=999,r=>r.now=NaN,r=>r.deadline=2001,r=>r.windowSha256='0'.repeat(64),r=>r.authorizationSha256='0'.repeat(64)]){const r={...req};change(r);assert.throws(()=>validateNativeV3Authorization(r));}
for(const change of [w=>delete w.scope,w=>w.scope='native-pv-generalization-v3 extra',w=>{w.deadline_epoch_ms=36001001;w.max_wall_ms=36000001}]){const obj=JSON.parse(w);change(obj);const raw=Buffer.from(JSON.stringify(obj));const auth=Buffer.from(JSON.stringify({...JSON.parse(a),parent_window_sha256:sha(raw),absolute_deadline_epoch_ms:obj.deadline_epoch_ms}));assert.throws(()=>validateNativeV3Authorization({...req,windowRaw:raw,windowSha256:sha(raw),authorizationRaw:auth,authorizationSha256:sha(auth),deadline:obj.deadline_epoch_ms}));}
const bad=Buffer.from(JSON.stringify({...JSON.parse(a),absolute_deadline_epoch_ms:2001}));assert.throws(()=>validateNativeV3Authorization({...req,authorizationRaw:bad,authorizationSha256:sha(bad)}));
const opens=[{id:'a'},{id:'b'}],dev=[];for(const o of opens)for(let x=1;x<=3;x++)for(const [b,w] of [[0,x],[x,0]])dev.push({id:`${o.id}-${b}-${w}`,openingId:o.id,blackProfileIndex:b,whiteProfileIndex:w});
const games=dev.map(p=>({id:p.id,result:{status:'terminal',outcome:{area:{BLACK:2,WHITE:1},leaders:['BLACK']}}}));const limits={minimumScore:8,minimumIncumbentScore:2.5,minimumM3Score:2,minimumHistoryScore:2};
assert.equal(scoreNativeGenerationDev({openings:opens,schedule:dev},sealed({games}),limits).natural_games,12);
games[0].result.status='timeout';assert.throws(()=>scoreNativeGenerationDev({openings:opens,schedule:dev},sealed({games}),limits));
console.log('PASS v3 complete schedule, status, 8 natural, 128 new policy targets, authorization and unchanged 12-natural dev gate');
