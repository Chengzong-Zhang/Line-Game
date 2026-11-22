// Synthetic data only: no real model, search, or benchmark is run here.
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { createPinnedTrainedNativePolicyValueReferenceV2 as v2 } from './native-policy-value-trained-inference-v2.mjs';
import { createPinnedTrainedNativePolicyValueReferenceV3 as v3 } from './native-policy-value-trained-inference-v3.mjs';
if (!globalThis.crypto) globalThis.crypto = webcrypto;
let seed = 7137;
const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 0x100000000; };
const vector = n => Array.from({length:n}, () => Math.fround((random() - .5) * .16));
const matrix = (n,m) => Array.from({length:n}, () => vector(m));
function candidate(size) {
  const w = {'input.weight':matrix(64,13),'input.bias':vector(64),
    'point1.weight':matrix(64,145),'point1.bias':vector(64),'point2.weight':matrix(1,64),'point2.bias':vector(1),
    'pass1.weight':matrix(64,81),'pass1.bias':vector(64),'pass2.weight':matrix(1,64),'pass2.bias':vector(1),
    'value1.weight':matrix(64,64),'value1.bias':vector(64),'value2.weight':matrix(1,64),'value2.bias':vector(1)};
  for (let i=0;i<2;i++) { w[`selfs.${i}.weight`]=matrix(64,64); w[`selfs.${i}.bias`]=vector(64);
    for (let r=0;r<3;r++) w[`relations.${i}.${r}.weight`]=matrix(64,64); }
  return {sha256:'a'.repeat(64),body:{schema:'lifeline-native-relation-policy-value-trained-v1',
    status:'FIT_PENDING_STRENGTH_VERIFICATION',runtime_admitted:false,value_head_trained:true,size,
    identity:'b'.repeat(64),parent_candidate_sha256:'c'.repeat(64),dataset_manifest_sha256:'d'.repeat(64),
    prepared_index_sha256:'e'.repeat(64),step:1,config:{size,totalUpdates:1,testOnly:size===5,mode:'joint'},weights:w}};
}
const bytes = x => new TextEncoder().encode(JSON.stringify(x));
const hash = x => createHash('sha256').update(x).digest('hex');
function observation(size, mode) {
  const n=size*(size+1)/2, nodes=Array.from({length:n},()=>vector(13)), actions=Array.from({length:n},()=>[...vector(16),0]);
  actions.push([...Array(16).fill(0),1]);
  const legal=Array.from({length:n},(_,i)=>mode===0 || (i+mode)%3!==0);legal.push(true);
  const relations=Array.from({length:3},()=>Array.from({length:n},()=>[]));
  for(let r=0;r<3;r++)for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(mode && (i*3+j*5+r+mode)%11===0){relations[r][i].push(j);relations[r][j].push(i);}
  return {size,nodes,actions,legal,relations};
}
for (const size of [5,11]) {
  const data=bytes(candidate(size)), expected=hash(data), a=await v2(data,expected), b=await v3(data,expected);
  assert.equal(b.metadata.reference_version,3);assert(Object.isFrozen(b));assert(Object.isFrozen(b.metadata));
  assert(!('weights' in b) && !('body' in b) && !('weights' in b.metadata));
  let saved, snapshot;
  for(let mode=0;mode<5;mode++) {
    const obs=observation(size,mode), before=structuredClone(obs), expectedOutput=a.scores(obs), actual=b.scores(obs);
    assert.deepStrictEqual(actual,expectedOutput,`v2/v3 exact numerical parity size=${size} mode=${mode}`);
    assert.deepStrictEqual(obs,before,'input observation mutated');
    if(saved)assert.deepStrictEqual(saved,snapshot,'prior result changed after later scores');
    saved=actual;snapshot=structuredClone(actual);
    const bad=structuredClone(obs);bad.legal[bad.legal.length-1]=false;
    assert.throws(()=>b.scores(bad),/Invalid observation/);
    assert.deepStrictEqual(b.scores(obs),expectedOutput,'workspace corrupted after rejected observation');
  }
  const invalids=[x=>x.nodes[0].pop(),x=>x.actions[0][16]=1,x=>x.relations[0][0].push(0),x=>x.relations[0][0].push(1),x=>x.nodes[0][0]=Infinity];
  for(const mutate of invalids){const obs=observation(size,1);mutate(obs);assert.throws(()=>a.scores(obs));assert.throws(()=>b.scores(obs));}
  const mutable=new Uint8Array(data), pending=v3(mutable,expected);mutable.fill(0);const pinned=await pending;
  const obs=observation(size,2);assert.deepStrictEqual(pinned.scores(obs),a.scores(obs),'constructor did not snapshot weights');
  await assert.rejects(v3(data,'0'.repeat(64)),/SHA-256 mismatch/);
  await assert.rejects(v3(Buffer.from(data),expected),/exact Uint8Array/);
}
for(const mutate of [x=>delete x.body.weights['input.bias'],x=>x.body.weights['input.weight'][0].pop(),
  x=>x.body.weights['input.weight'][0][0]=0.1,x=>x.body.config.testOnly=false,x=>x.extra=true]) {
  const c=candidate(5);mutate(c);const data=bytes(c);await assert.rejects(v2(data,hash(data)));await assert.rejects(v3(data,hash(data)));
}
console.log('PASS synthetic v2/v3 exact parity, rejects, input and output lifetime; no real model or search');
