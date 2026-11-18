import { createHash } from 'node:crypto';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { fastPolicyCandidates } from '../web前端/MultiplayerSearch.js';
import { encodeDefensiveNeuralPosition } from './defensive-neural-encoder-v1.mjs';

const check=(ok,message)=>{if(!ok)throw new Error(message);};
const digest=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
// Adapt an already pinned, isolated trained reference to the synchronous pure
// evaluator contract. Feature derivation may refresh native caches; the adapter
// restores them before returning. No fitting, data label or admission is done.
export function createNativePolicyValueSearchEvaluator(reference, {testOnly}={}) {
  check(typeof testOnly==='boolean'&&reference&&typeof reference.scores==='function'
    &&reference.metadata?.schema==='lifeline-native-relation-policy-value-trained-v1'
    &&reference.metadata.status==='FIT_PENDING_STRENGTH_VERIFICATION'
    &&reference.metadata.runtime_admitted===false&&reference.metadata.size===(testOnly?5:11)
    &&reference.metadata.test_only===testOnly&&typeof reference.metadata.raw_sha256==='string'
    &&/^[a-f0-9]{64}$/.test(reference.metadata.raw_sha256),'Expected pinned isolated trained reference');
  const modelHash=reference.metadata.raw_sha256;
  return engine=>{
    check(engine instanceof GameEngine&&!engine.gameOver&&engine._moveProbeUndo==null,'Expected idle live native engine');
    const before=serializeEngineState(engine),hash=digest(before),snapshot=engine._captureReplayState(),batch=engine._isReplayingBatch;
    const scratch=['_bfsQueue','_bfsWall','_bfsWater','_bfsRequired'].map(name=>({name,value:engine[name],data:engine[name]?.slice()}));
    const transient=['_bfsEpoch','_snapshotLegalCache','_moveProbeUndo'].map(name=>({name,
      has:Object.hasOwn(engine,name),value:structuredClone(engine[name])}));
    try {
      engine._isReplayingBatch=true;
      const moves=fastPolicyCandidates(engine).map(m=>({point:m.point,features:[...m.features,0]}));
      moves.push({point:null,features:[...Array(16).fill(0),1]});
      const observation=encodeDefensiveNeuralPosition(engine,moves,{testOnly});
      check(digest(serializeEngineState(engine))===hash,'Feature derivation changed native rule state');
      const scores=reference.scores(observation);
      if(scores&&typeof scores.then==='function'){
        Promise.resolve(scores).catch(()=>{});throw new Error('Reference scoring must be synchronous');
      }
      check(scores&&Array.isArray(scores.probabilities)&&Number.isFinite(scores.value)
        &&scores.value>=-1&&scores.value<=1&&digest(serializeEngineState(engine))===hash,'Invalid or mutating model reference');
      return {actor:before.currentPlayer,state_sha256:hash,legal_mask:[...observation.legal],
        probabilities:[...scores.probabilities],value:scores.value,source:'NETWORK_PREDICTION',
        source_model_sha256:modelHash,limitation:'Prediction only; raw model pin is not strength or runtime admission'};
    } finally {
      engine._restoreReplayState(snapshot);engine._isReplayingBatch=batch;
      for(const item of scratch){engine[item.name]=item.value;if(item.value&&item.data)item.value.set(item.data);}
      for(const item of transient){if(item.has)engine[item.name]=item.value;else delete engine[item.name];}
      check(digest(serializeEngineState(engine))===hash,'Evaluator failed to restore native state');
    }
  };
}
