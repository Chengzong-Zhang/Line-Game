// Worker wiring and constructor-only fixture. No scores, browser or real model.
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createPinnedTrainedNativePolicyValueReferenceV3 as createReference } from './native-policy-value-trained-inference-v3.mjs';
import { PLAY_SEARCH, requireLabConfig, requireLabRequest, requireCandidateMetadata,
  searchTimeBeforeDeadline } from './native-pv-play-lab-v2/budget.mjs';
if (!globalThis.crypto) globalThis.crypto = webcrypto;
const vec = n => Array(n).fill(0), mat = (n,m) => Array.from({length:n},()=>vec(m));
const weights = {'input.weight':mat(64,13),'input.bias':vec(64),'point1.weight':mat(64,145),
  'point1.bias':vec(64),'point2.weight':mat(1,64),'point2.bias':vec(1),
  'pass1.weight':mat(64,81),'pass1.bias':vec(64),'pass2.weight':mat(1,64),'pass2.bias':vec(1),
  'value1.weight':mat(64,64),'value1.bias':vec(64),'value2.weight':mat(1,64),'value2.bias':vec(1)};
for(let i=0;i<2;i++){weights[`selfs.${i}.weight`]=mat(64,64);weights[`selfs.${i}.bias`]=vec(64);
  for(let r=0;r<3;r++)weights[`relations.${i}.${r}.weight`]=mat(64,64);}
const identity='b'.repeat(64), body={schema:'lifeline-native-relation-policy-value-trained-v1',
  status:'FIT_PENDING_STRENGTH_VERIFICATION',runtime_admitted:false,value_head_trained:true,size:11,identity,
  parent_candidate_sha256:'c'.repeat(64),dataset_manifest_sha256:'d'.repeat(64),prepared_index_sha256:'e'.repeat(64),
  step:1,config:{size:11,totalUpdates:1,testOnly:false,mode:'joint'},weights};
const raw = new TextEncoder().encode(JSON.stringify({body,sha256:'a'.repeat(64)}));
const hash = b => createHash('sha256').update(b).digest('hex'), candidate=hash(raw);
const config={kind:'native-policy-value-search',candidateSha256:candidate,candidateIdentity:identity,
  candidateURL:'../../assets/candidate.json',search:PLAY_SEARCH};
const state={currentPlayer:'BLACK',positionRevision:1}, stateHash=hash(JSON.stringify(state));
const request={type:'COMPUTE',requestId:'fixture',candidateSha256:candidate,stateSha256:stateHash,
  serializedState:state,deadlineEpochMs:110000};
const path3 = new URL('./native-pv-play-lab-v3-inference3/worker.mjs',import.meta.url);
let source = await readFile(path3,'utf8');
const baseline = await readFile(new URL('./native-pv-play-lab-v3/worker.mjs',import.meta.url),'utf8');
const normalized = s=>s.replace(/\r\n/g,'\n');
assert.equal(normalized(source)
  .replaceAll('createPinnedTrainedNativePolicyValueReferenceV3','createPinnedTrainedNativePolicyValueReferenceV2')
  .replace('native-policy-value-trained-inference-v3.mjs','native-policy-value-trained-inference-v2.mjs')
  .replace("\n  check(reference.metadata.reference_version === 3, 'Wrong inference reference version');",''),
  normalized(baseline),'Worker differs from existing protocol beyond intended inference seam');
const imports=["import { LAB_CONFIG } from './config.mjs';", "import { nativePvPlayDecision } from './decision.mjs';",
  "import { createPinnedTrainedNativePolicyValueReferenceV3 } from '../native-policy-value-trained-inference-v3.mjs';",
  "import { requireLabConfig, requireLabRequest, requireCandidateMetadata, searchTimeBeforeDeadline } from './budget.mjs';"];
for(const line of imports){assert.equal(source.split(line).length,2);source=source.replace(line,'');}
source=source.replace('import.meta.url',"'https://fixture.invalid/web/tools/relation-play-lab-20261118/worker.mjs'");
const names='LAB_CONFIG,nativePvPlayDecision,createPinnedTrainedNativePolicyValueReferenceV3,requireLabConfig,requireLabRequest,requireCandidateMetadata,searchTimeBeforeDeadline';
const script=new vm.Script(`const {${names}}=globalThis.fixture;\n`+source,{filename:'v3-worker-fixture'});
async function simulate({now=100000,input=request,expireInSearch=false,expireInDigest=false,badMetadata=false,badVersion=false,busy=false}={}) {
  let clock=now,digests=0,constructors=0,decisions=0,scores=0,release;
  const calls=[],messages=[]; const gate=busy?new Promise(r=>release=r):Promise.resolve();
  const fixture={LAB_CONFIG:config,requireLabConfig,requireLabRequest,requireCandidateMetadata,searchTimeBeforeDeadline,
    createPinnedTrainedNativePolicyValueReferenceV3:async (bytes,expected)=>{constructors++;
      const ref=await createReference(bytes,expected);
      assert.equal(ref.metadata.reference_version,3);assert.equal(ref.metadata.raw_sha256,candidate);
      return {metadata:badMetadata?{...ref.metadata,identity:'f'.repeat(64)}:badVersion?{...ref.metadata,reference_version:2}:ref.metadata,
        scores(){scores++;throw Error('no forward in fixture');}};},
    nativePvPlayDecision:(ref,observed,search,time)=>{decisions++;calls.push({search,time,identity:ref.metadata.identity});
      if(expireInSearch)clock=input.deadlineEpochMs;
      return {point:[0,1],selectedIndex:1,positionRevision:1,rulesVersion:'territory-v3',
        protectionRule:'duel-first-unprotected-v1',currentPlayer:'BLACK',rootStateIdentity:'fixture',
        legal:[true,true],decisionSource:'FIXTURE',searchStats:{root_state_sha256:stateHash}};}};
  const crypto={subtle:{digest:async(...args)=>{digests++;if(expireInDigest&&digests===2)clock=input.deadlineEpochMs;
    return webcrypto.subtle.digest(...args);}}};
  const self={postMessage:x=>messages.push(x)};
  const context=vm.createContext({fixture,crypto,self,TextEncoder,Uint8Array,URL,
    performance:{timeOrigin:0,now:()=>clock},fetch:async()=>{await gate;return {ok:true,arrayBuffer:async()=>raw.slice().buffer};}});
  script.runInContext(context);
  if(busy){const first=self.onmessage({data:input});await new Promise(r=>setImmediate(r));
    await self.onmessage({data:{...input,requestId:'second'}});release();await first;
  }else await self.onmessage({data:input});
  assert.equal(scores,0,'No synthetic or product model scores in this test');
  return {messages,calls,constructors,decisions};
}
let r=await simulate();
assert.equal(r.messages[0].type,'RESULT');assert.equal(r.constructors,1);assert.equal(r.decisions,1);
assert.equal(r.calls[0].time,7500);assert.deepEqual(r.calls[0].search,PLAY_SEARCH);
r=await simulate({now:102000});assert.equal(r.calls[0].time,7250);
for(const options of [{now:109250},{badMetadata:true},{badVersion:true},{expireInSearch:true},{expireInDigest:true},
  {input:{...request,stateSha256:'f'.repeat(64)}},{input:{...request,candidateSha256:'f'.repeat(64)}}]){
  r=await simulate(options);assert.equal(r.messages.length,1);assert.equal(r.messages[0].type,'ERROR');
}
r=await simulate({busy:true});
assert.equal(r.messages.length,2);assert.equal(r.messages[0].type,'ERROR');assert.match(r.messages[0].error,/already computing/);
assert.equal(r.messages[1].type,'RESULT');assert.equal(r.constructors,1);
const host=await readFile(new URL('./native-pv-play-lab-v2/app.mjs',import.meta.url),'utf8');
assert.match(host,/deadline: started \+ 10000/);
assert.match(host,/if \(current\) \{ clearTimeout\(current\.timer\); current\.worker\?\.terminate\(\); current = null; \}/);
assert.match(host,/addEventListener\('pagehide', \(\) => \{ closing = true; cancel\(\); \}\)/);
assert.match(host,/document\.addEventListener\('visibilitychange'/);
const builder=await readFile(new URL('./build-native-pv-play-lab-v3-inference3.mjs',import.meta.url),'utf8');
assert.match(builder,/storagePrefix:'lifeline-native-pv-play-lab-v3-inference3-'\+expected\.slice\(0,16\)/);
assert.match(builder,/sessionFormat:'lifeline-native-pv-play-session-v3'/);
assert.match(builder,/BUILT_NOT_BROWSER_VERIFIED/);
assert.match(builder,/native-policy-value-search-v1\.mjs/);
assert.match(builder,/!seen\.has\('web\/tools\/native-policy-value-trained-inference-v1\.mjs'\)/);
assert.match(builder,/!seen\.has\('web\/tools\/native-policy-value-trained-inference-v2\.mjs'\)/);
assert.match(builder,/seen\.has\('web\/tools\/native-policy-value-trained-inference-v3\.mjs'\)/);
assert.match(builder,/meta\.reference_version===3/);
assert.match(builder,/native-pv-play-lab-v3-inference3/);
// Browser verifier requires the version-addressed bundle directly under this base.
assert.match(builder,/working\/tmp\/high-level-ai-20261117\/native-pv-play-lab-v3'/);
const decision=await readFile(new URL('./native-pv-play-lab-v1/decision.mjs',import.meta.url),'utf8');
assert.match(decision,/native-policy-value-search-v1\.mjs/);
console.log(JSON.stringify({status:'PASS_V3_INFERENCE3_SYNTHETIC_WORKER_CONSTRUCTOR',scope:'Synthetic weights, no scores, same V2 worker protocol and V1 search; no browser or training'}));
