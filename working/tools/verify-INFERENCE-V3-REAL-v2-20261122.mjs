// Fixed real corpus: exact parity and a short balanced CPU timing comparison only.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createPinnedTrainedNativePolicyValueReferenceV2 as makeV2} from '../../web/tools/native-policy-value-trained-inference-v2.mjs';
import {createPinnedTrainedNativePolicyValueReferenceV3 as makeV3} from '../../web/tools/native-policy-value-trained-inference-v3.mjs';
const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../..');
const master=resolve(repo,'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000');
const fit=resolve(master,'generalization-loop-v4-recovery/g001/fit');
const sha=b=>createHash('sha256').update(b).digest('hex');
const started=performance.now(),deadline=1795365000000;
const budget=()=>assert(Date.now()<deadline&&performance.now()-started<60000,'Shared deadline or 60-second diagnostic limit');
const candidate=await readFile(resolve(fit,'candidate.json'));
const expected='8a20937fc2ef0a916e6d17e57af55eb5040aa8e4a5d2155baea8a0cc3c992567';
assert.equal(sha(candidate),expected);budget();
const receipt=JSON.parse(await readFile(resolve(fit,'fit-receipt.json')));
assert.equal(receipt.candidate_sha256,expected);assert.equal(receipt.completed_updates,400);
const indexRaw=await readFile(resolve(fit,'prepared-index.json')),index=JSON.parse(indexRaw);
assert.equal(sha(indexRaw),receipt.prepared_index_sha256);
const observations=[];
for(const record of index.records){
  assert(/^prepared\/[0-9]{8}\.json$/.test(record.path));
  const raw=await readFile(resolve(fit,record.path));assert.equal(sha(raw),record.sha256);
  const prepared=JSON.parse(raw);assert.equal(prepared.id,record.id);
  for(const unit of prepared.units)observations.push(unit.observation);
}
assert.equal(observations.length,1403);
const [a,b]=await Promise.all([makeV2(new Uint8Array(candidate),expected),makeV3(new Uint8Array(candidate),expected)]);
let count=0;
for(const obs of observations){
  budget();const left=a.scores(obs),right=b.scores(obs);
  assert.equal(left.logits.length,right.logits.length);
  for(let i=0;i<left.logits.length;i++){
    assert(Object.is(left.logits[i],right.logits[i]));assert(Object.is(left.probabilities[i],right.probabilities[i]));
  }
  assert(Object.is(left.value,right.value));count++;
}
const corpus=Array.from({length:32},(_,i)=>observations[Math.floor(i*observations.length/32)]);
const times=[];let checksum=0;
const measure=ref=>{budget();const t=performance.now();for(const obs of corpus)checksum+=ref.scores(obs).value;return performance.now()-t;};
for(let round=0;round<4;round++){
  let v2Ms,v3Ms;
  if(round%2===0){v2Ms=measure(a);v3Ms=measure(b);}else{v3Ms=measure(b);v2Ms=measure(a);}
  times.push({round,order:round%2===0?'v2-v3':'v3-v2',v2_ms:v2Ms,v3_ms:v3Ms,v2_over_v3:v2Ms/v3Ms});
}
budget();const sourceHashes={};
for(const path of [self,resolve(repo,'web/tools/native-policy-value-trained-inference-v2.mjs'),resolve(repo,'web/tools/native-policy-value-trained-inference-v3.mjs')])sourceHashes[path]=sha(await readFile(path));
const result={schema:'lifeline-inference-v3-real-parity-bench-v1',status:'EXACT_PARITY_AND_SCOPED_BENCH_COMPLETE',
 candidate_sha256:expected,prepared_index_sha256:sha(indexRaw),source_hashes:sourceHashes,
 exact_observations:count,corpus_size:32,balanced_rounds:times,checksum,
 aggregate_v2_over_v3:times.reduce((s,x)=>s+x.v2_ms,0)/times.reduce((s,x)=>s+x.v3_ms,0),
 elapsed_ms:performance.now()-started,
 limitations:['Same 1403-row retained corpus, not all reachable states or strength.',
  'Single Node process while development search runs; CPU timing can vary. No phone timing.',
  'No training, search, active source replacement, or model promotion.']};
await writeFile(resolve(master,'inference-v3-real-parity-bench-r2.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(result));
