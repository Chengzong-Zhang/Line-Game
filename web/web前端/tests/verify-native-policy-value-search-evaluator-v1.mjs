import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {GameEngine} from '../GameEngine.js';
import {serializeEngineState} from '../AIStateProtocol.js';
import {createPinnedTrainedNativePolicyValueReference} from '../../tools/native-policy-value-trained-inference-v1.mjs';
import {createNativePolicyValueSearchEvaluator} from '../../tools/native-policy-value-search-evaluator-v1.mjs';
import {searchNativePolicyValue} from '../../tools/native-policy-value-search-v1.mjs';
const zeros=(r,c)=>c===undefined?Array(r).fill(0):Array.from({length:r},()=>Array(c).fill(0));
const w={'input.weight':zeros(64,13),'input.bias':zeros(64),'point1.weight':zeros(64,145),'point1.bias':zeros(64),
 'point2.weight':zeros(1,64),'point2.bias':[.25],'pass1.weight':zeros(64,81),'pass1.bias':zeros(64),
 'pass2.weight':zeros(1,64),'pass2.bias':[.5],'value1.weight':zeros(64,64),'value1.bias':zeros(64),
 'value2.weight':zeros(1,64),'value2.bias':[.125]};
for(let l=0;l<2;l++){w[`selfs.${l}.weight`]=zeros(64,64);w[`selfs.${l}.bias`]=zeros(64);
 w[`selfs.${l}.weight`][0][0]=1;for(let r=0;r<3;r++)w[`relations.${l}.${r}.weight`]=zeros(64,64);}
w['input.bias'][0]=.5;w['value1.weight'][0][0]=.25;w['value2.weight'][0][0]=.5;
const body={schema:'lifeline-native-relation-policy-value-trained-v1',status:'FIT_PENDING_STRENGTH_VERIFICATION',
 runtime_admitted:false,value_head_trained:true,size:5,identity:'a'.repeat(64),step:2,
 parent_candidate_sha256:'b'.repeat(64),dataset_manifest_sha256:'c'.repeat(64),prepared_index_sha256:'d'.repeat(64),
 config:{size:5,testOnly:true,totalUpdates:2,mode:'head_only'},weights:w};
const bytes=new TextEncoder().encode(JSON.stringify({body,sha256:'0'.repeat(64)}));
const sha=b=>createHash('sha256').update(b).digest('hex');
const reference=await createPinnedTrainedNativePolicyValueReference(bytes,sha(bytes));
const evaluator=createNativePolicyValueSearchEvaluator(reference,{testOnly:true});
const e=new GameEngine({gridSize:5,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',rootMode:'classic',
 rootRulesVersion:'root-v1',protectionRule:'duel-first-unprotected-v1',startPlayer:'BLACK',deferTerritoryUpdates:true});
const capture=engine=>({state:serializeEngineState(engine),replay:engine._captureReplayState(),batch:engine._isReplayingBatch,
 scratch:['_bfsQueue','_bfsWall','_bfsWater','_bfsRequired'].map(k=>Array.from(engine[k])),epoch:engine._bfsEpoch,
 cacheOwn:Object.hasOwn(engine,'_snapshotLegalCache'),cache:structuredClone(engine._snapshotLegalCache),
 probeOwn:Object.hasOwn(engine,'_moveProbeUndo'),probe:structuredClone(engine._moveProbeUndo)});
const before=capture(e),prediction=evaluator(e);
assert.deepEqual(capture(e),before);assert.equal(prediction.source_model_sha256,sha(bytes));
assert.equal(prediction.actor,'BLACK');assert.equal(prediction.source,'NETWORK_PREDICTION');
assert.ok(Math.abs(prediction.value-Math.tanh(.1875))<1e-14);
assert.equal(prediction.legal_mask.at(-1),true);
const result=searchNativePolicyValue(e,evaluator,{testOnly:true,maxSimulations:1,maxNodes:4,maxDepth:1,
 timeMs:60000,proofTimeMs:0,cPuct:1,priorMix:0,clock:()=>0});
assert.equal(result.decision_source,'PUCT_APPROX_VISITS');assert.equal(result.selected_index,15);
const pass=result.roots.find(r=>r.index===15);
assert.equal(pass.visits,1);assert.equal(pass.terminal_leaves,0);assert.equal(pass.network_leaves,1);
assert.ok(Math.abs(pass.valueSum+Math.tanh(.1875))<1e-14);assert.deepEqual(capture(e),before);
const throwing=createNativePolicyValueSearchEvaluator({metadata:reference.metadata,scores(){throw Error('fixture failure');}},{testOnly:true});
assert.throws(()=>throwing(e),/fixture failure/);assert.deepEqual(capture(e),before);
assert.throws(()=>createNativePolicyValueSearchEvaluator(reference,{testOnly:false}));
console.log(JSON.stringify({status:'PASS_NATIVE_PV_PURE_EVALUATOR_BRIDGE',
 scope:'Synthetic nonzero JS weights plus native g5 feature/search bridge; no fitted model, torch or strength'}));
