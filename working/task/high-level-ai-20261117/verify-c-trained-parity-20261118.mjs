import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {createPinnedTrainedNativePolicyValueReference} from '../../../web/tools/native-policy-value-trained-inference-v1.mjs';
import {parsePythonCandidateEnvelope} from '../../../web/tools/python-candidate-envelope-v1.mjs';
const base=resolve('working/tmp/high-level-ai-20261117/c-engineering-window-20261118-v1');
const protocolRaw=await readFile(resolve(base,'protocol.json')),protocol=JSON.parse(protocolRaw),deadline=protocol.deadline_epoch_ms;
const python='C:/Users/zcz/anaconda3/envs/rl310/python.exe',helper='web/tools/verify_native_trained_forward_v1.py';
const sha=b=>createHash('sha256').update(b).digest('hex');
const paths=[helper,'web/tools/native_policy_value_core_v1.py','web/tools/train_defensive_neural_v1.py',
 'web/tools/native-policy-value-trained-inference-v1.mjs','web/tools/python-candidate-envelope-v1.mjs',python];
const hashes={};for(const p of paths)hashes[p]=sha(await readFile(p));
assert.equal(hashes[helper],'e5a001854bd81935e698165a323069fb11b8560669983437f4c2609b3ee835a3');
const synthetic='working/tmp/native-pv-test-only-xdldk24x/cpu-head_only/run/prepared/00000000.json';
const native='working/tmp/native-pv-controller-fixture-81bnDF/fit/prepared/00000001.json';
const rawSynthetic=await readFile(synthetic),rawNative=await readFile(native);
const samples=[JSON.parse(rawSynthetic).units[0].observation,
 JSON.parse(rawNative).units[1].observation,JSON.parse(rawNative).units[2].observation];
const sample_sources=[{path:synthetic,sha256:sha(rawSynthetic),unit:0,scope:'synthetic recovery'},
 {path:native,sha256:sha(rawNative),unit:1,scope:'native g5 engineered fixture'},
 {path:native,sha256:sha(rawNative),unit:2,scope:'native g5 engineered fixture'}];
const tolerance=1e-4,reports=[],maximum={cpu:{logits:0,probabilities:0,value:0},cuda:{logits:0,probabilities:0,value:0}};
for(const kind of ['cpu-head_only','cpu-joint','cuda-head_only','cuda-joint']){
 assert.ok(Date.now()<deadline,'New verification budget expired');
 const path=`working/tmp/native-pv-test-only-xdldk24x/${kind}/run/candidate.json`,raw=await readFile(path),candidateHash=sha(raw);
 const parsed=parsePythonCandidateEnvelope(raw,candidateHash),reference=await createPinnedTrainedNativePolicyValueReference(new Uint8Array(raw),candidateHash);
 const js=samples.map(sample=>reference.scores(sample));assert.ok(js.some(row=>Math.abs(row.value)>1e-6),'Nonzero trained branch not exercised');
 const request={schema:'native-trained-forward-request-v1',candidate_json:raw.toString('utf8'),candidate_sha256:candidateHash,
  samples,deadline_epoch_ms:deadline};
 const requestBytes=Buffer.from(JSON.stringify(request));
 await writeFile(resolve(base,`trained-forward-${kind}-request.json`),requestBytes,{flag:'wx'});
 const t=performance.now(),r=spawnSync(python,[helper],{input:requestBytes,encoding:'utf8',windowsHide:true,
  maxBuffer:10*1024*1024,timeout:Math.min(60000,deadline-Date.now())});
 const run={command:[python,helper],elapsed_ms:performance.now()-t,exit_code:r.status,signal:r.signal,error:r.error?.message??null,stderr:r.stderr};
 await writeFile(resolve(base,`trained-forward-${kind}-raw.json`),r.stdout??'',{flag:'wx'});
 assert.equal(r.status,0,JSON.stringify(run));
 const result=JSON.parse(r.stdout);assert.equal(result.request_sha256,sha(requestBytes));assert.equal(result.candidate_sha256,candidateHash);
 assert.equal(result.results.length,samples.length*2);
 for(const [p,h]of Object.entries(result.source_sha256))assert.equal(h,hashes[p]);
 const errors={cpu:{logits:0,probabilities:0,value:0},cuda:{logits:0,probabilities:0,value:0}};
 for(const row of result.results){
  assert.ok(['cpu','cuda'].includes(row.device));assert.equal(row.sample_sha256,result.sample_sha256[row.sample_index]);
  const expected=js[row.sample_index],err=errors[row.device];
  for(const name of ['logits','probabilities']){
   assert.equal(row[name].length,expected[name].length);
   row[name].forEach((v,i)=>{assert.ok(Number.isFinite(v));err[name]=Math.max(err[name],Math.abs(v-expected[name][i]));
    if(name==='probabilities'&&!samples[row.sample_index].legal[i])assert.equal(v,0);});
  }
  err.value=Math.max(err.value,Math.abs(row.value-expected.value));
 }
 for(const device of ['cpu','cuda'])for(const key of ['logits','probabilities','value']){
  assert.ok(errors[device][key]<=tolerance,`${kind}/${device}/${key}: ${errors[device][key]}`);
  maximum[device][key]=Math.max(maximum[device][key],errors[device][key]);
 }
 reports.push({kind,path,candidate_sha256:candidateHash,step:parsed.body.step,mode:parsed.body.config.mode,
  nonzero_value_branch:true,js_values:js.map(row=>row.value),max_absolute_error:errors,environment:result.environment,execution:run});
 console.log(JSON.stringify({kind,exit_code:r.status,elapsed_ms:run.elapsed_ms,max_absolute_error:errors}));
}
for(const p of paths)assert.equal(sha(await readFile(p)),hashes[p],'Source drift');
assert.equal(sha(await readFile(synthetic)),sha(rawSynthetic));assert.equal(sha(await readFile(native)),sha(rawNative));
assert.ok(Date.now()<deadline,'Result finished beyond verification budget');
const report={schema:'native-c-trained-cpu-cuda-js-parity-v1',status:'PASS_NUMERICAL_SYNTHETIC_TRAINING_NOT_PRODUCT',
 protocol_sha256:sha(protocolRaw),deadline_epoch_ms:deadline,finished_utc:new Date().toISOString(),source_hashes:hashes,
 sample_sources,samples:3,candidates:4,python_forward_rows:24,tolerance,max_absolute_error:maximum,reports,
 limitations:['Weights came from synthetic g5 recovery tests, not a product training experiment.',
 'Two observations use native g5 fixture encoding; this is not independent rules or complete history representation proof.',
 'Numerical parity does not establish search quality, strength, phone timing or runtime admission.']};
await writeFile(resolve(base,'trained-parity-summary.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:report.status,max_absolute_error:maximum}));
