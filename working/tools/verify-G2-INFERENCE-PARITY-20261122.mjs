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
const fit=resolve(master,'generalization-loop-v4-recovery/g002/fit');
const sha=b=>createHash('sha256').update(b).digest('hex');
const started=performance.now(),deadline=1795365000000;
const budget=()=>assert(Date.now()<deadline&&performance.now()-started<60000,'Shared deadline or 60-second diagnostic limit');
const v3path=resolve(repo,'web/tools/native-policy-value-trained-inference-v3.mjs');
assert.equal(sha(await readFile(v3path)),'4474916f11161a13fb0ff05462fb413f3ae0b07e8d035be916805267a9b5925d');
const candidate=await readFile(resolve(fit,'candidate.json'));
const expected='bfc28d6156cc3fc835ed2fc6f18050104061cd42f30c36fd353ac9d8137f0e7a';
assert.equal(sha(candidate),expected);budget();
const receiptRaw=await readFile(resolve(fit,'fit-receipt.json')),receipt=JSON.parse(receiptRaw);
assert.equal(receipt.candidate_sha256,expected);assert.equal(receipt.completed_updates,400);
const indexRaw=await readFile(resolve(fit,'prepared-index.json')),index=JSON.parse(indexRaw);
assert.equal(sha(indexRaw),receipt.prepared_index_sha256);
const observations=[];
for(const record of index.records){
  assert(/^prepared\/[0-9]{8}\.json$/.test(record.path));
  const raw=await readFile(resolve(fit,record.path));assert.equal(sha(raw),record.sha256);
  const prepared=JSON.parse(raw);assert.equal(prepared.id,record.id);assert.equal(prepared.units.length,record.unit_count);
  for(const unit of prepared.units)observations.push(unit.observation);
}
assert.equal(index.records.length,148);assert.equal(receipt.prepared_records,148);assert.equal(receipt.prepared_rows,2343);assert.equal(observations.length,2343);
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
budget();const sourceHashes={};
for(const path of [self,resolve(repo,'web/tools/native-policy-value-trained-inference-v2.mjs'),v3path])sourceHashes[path]=sha(await readFile(path));
assert.equal(sourceHashes[v3path],'4474916f11161a13fb0ff05462fb413f3ae0b07e8d035be916805267a9b5925d');
const result={schema:'lifeline-g2-inference-parity-v1',status:'EXACT_PARITY_COMPLETE',
 candidate_sha256:expected,fit_receipt_sha256:sha(receiptRaw),prepared_index_sha256:sha(indexRaw),source_hashes:sourceHashes,
 prepared_records:index.records.length,exact_observations:count,elapsed_ms:performance.now()-started,
 comparison:'Object.is on every logit, probability and value',
 limitations:['Prepared corpus only; not all reachable states or strength.', 'No training, search, GPU, performance benchmark, product admission or publication.']};
await writeFile(resolve(master,'G2-INFERENCE-PARITY-20261122.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(result));
