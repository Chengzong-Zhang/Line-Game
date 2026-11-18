// Pure metadata regression; no native replay, model, search or training.
import assert from 'node:assert/strict';
import { validateTimeoutReplacement } from './derive-native-dev-continuation-v1.mjs';
import { sealed } from './neural-posttraining-data.mjs';
const event='b'.repeat(64),configHash='c'.repeat(64),identity='a'.repeat(64);
function fixture(id,count,actor){
 const plan={id,openingId:'canonical',blackProfileIndex:0,whiteProfileIndex:1};
 const config={schema:'lifeline-baseline-arena-v6-native-pv',profiles:[{strategy:'candidate',budget:7500},{strategy:'incumbent',budget:7500}],
  openings:[{id:'canonical',actions:[]}],schedule:[plan],timeoutMs:10000};
 const actions=Array.from({length:count},(_,i)=>({actor:i%2?'WHITE':'BLACK',type:'move',point:[i,0]}));
 const original={id,opening:{id:'canonical',steps:[]},actions,result:{status:'timeout',actor}};
 const complete={...original,opening:structuredClone(original.opening),actions:[...structuredClone(actions),{actor,type:'pass',point:null}],result:{status:'terminal'}};
 const lineage={schema:'lifeline-native-timeout-continuation-v1',game_id:id,source_config_sha256:configHash,
  event_evidence_sha256:event,recorded_action_count:count,original_result:original.result,new_identity:identity,new_result:null};
 return {args:{originalConfig:config,originalGame:original,plan,continuationConfig:structuredClone(config),
  continuationCheckpoint:sealed({identity,units:complete.actions.length+1,games:[complete]}),lineage,
  eventSha256:event,originalConfigSha256:configHash},complete};
}
for(const [id,count,actor] of [['opening-canonical-black-1-white-0',9,'WHITE'],['opening-canonical-black-0-white-2',2,'BLACK']]){
 const {args,complete}=fixture(id,count,actor);assert.deepEqual(validateTimeoutReplacement(args),complete);
 const cases=[
  x=>{x.continuationConfig.profiles[0].budget++;},
  x=>{x.continuationConfig.profiles[1].strategy='other-incumbent';},
  x=>{const cp=x.continuationCheckpoint;delete cp.integrity;cp.games[0].actions[0].point=[99,99];x.continuationCheckpoint=sealed(cp);},
  x=>{const cp=x.continuationCheckpoint;delete cp.integrity;cp.games[0].actions[1]=structuredClone(cp.games[0].actions[0]);x.continuationCheckpoint=sealed(cp);},
  x=>{const cp=x.continuationCheckpoint;delete cp.integrity;cp.games[0].result=null;x.continuationCheckpoint=sealed(cp);},
  x=>{x.lineage.event_evidence_sha256='d'.repeat(64);},
  x=>{x.originalGame.id='not-authorized';},
  x=>{const cp=x.continuationCheckpoint;delete cp.integrity;cp.games.push(structuredClone(cp.games[0]));x.continuationCheckpoint=sealed(cp);},
  x=>{const cp=x.continuationCheckpoint;delete cp.integrity;cp.games[0].id='wrong-game';x.continuationCheckpoint=sealed(cp);},
 ];
 for(const mutate of cases){const bad=structuredClone(args);mutate(bad);assert.throws(()=>validateTimeoutReplacement(bad));}
}
console.log(JSON.stringify({status:'PASS_PURE_DEV_CONTINUATION_METADATA',cases:20,
 scope:'synthetic prefix metadata only; no replay, inference, search or training'}));
