// Two fixed-128-simulation diagnostic searches; not product strength or a timing claim.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {engineFromTrainingState} from '../../web/tools/defensive-training-data-v1.mjs';
import {serializeEngineState} from '../../web/web前端/AIStateProtocol.js';
import {createNativePolicyValueSearchEvaluator} from '../../web/tools/native-policy-value-search-evaluator-v1.mjs';
import {searchNativePolicyValue} from '../../web/tools/native-policy-value-search-v1.mjs';
import {createPinnedTrainedNativePolicyValueReferenceV2 as v2} from '../../web/tools/native-policy-value-trained-inference-v2.mjs';
import {createPinnedTrainedNativePolicyValueReferenceV3 as v3} from '../../web/tools/native-policy-value-trained-inference-v3.mjs';
const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../..');
const master=resolve(repo,'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000');
const profile=resolve(repo,'working/tmp/high-level-ai-20261117/native-pv-cpu-profile-8a-20261122-v2');
const sha=b=>createHash('sha256').update(b).digest('hex'),digest=x=>sha(JSON.stringify(x));
const check=(x,m)=>{if(!x)throw Error(m);};
check(Date.now()+20000<1795365000000,'Insufficient time in shared window');
const rawPlan=await readFile(resolve(profile,'plan.json'));
check(sha(rawPlan)==='dec4878fd5196e70423b083130ea299bd5537c7b97b0fd3217d5cdbf1ce4ddff','Profile plan drift');
const plan=JSON.parse(rawPlan),inputRaw=await readFile(plan.input_path),input=JSON.parse(inputRaw);
check(sha(inputRaw)===plan.input_sha256&&digest(input.state)===plan.state_sha256,'State drift');
const raw=await readFile(plan.candidate_path);check(sha(raw)===plan.candidate_sha256,'Model drift');
const results=[],semantic=[];
for(const [name,make] of [['v2',v2],['v3',v3]]){
  check(Date.now()+8000<1795365000000,'Shared deadline before search');
  const reference=await make(new Uint8Array(raw),plan.candidate_sha256),engine=engineFromTrainingState(input.state);
  const start=performance.now();
  const out=searchNativePolicyValue(engine,createNativePolicyValueSearchEvaluator(reference,{testOnly:false}),
    {testOnly:false,timeMs:7500,maxSimulations:128,maxNodes:2048,maxDepth:16,proofTimeMs:75,cPuct:1.4,
      priorMix:0.05,forceRootCoverage:true,proveLeafPassWins:true});
  const wall=performance.now()-start;
  check(digest(serializeEngineState(engine))===plan.state_sha256,'Search changed native source state');
  check(out.budget.simulations===128&&!out.budget.timedOut,'Fixed simulation work was not completed');
  const stable={...out,budget:Object.fromEntries(Object.entries(out.budget).filter(([k])=>!['elapsedMs'].includes(k)))};
  semantic.push(stable);
  results.push({backend:name,wall_ms:wall,semantic_sha256:digest(stable),simulations:out.budget.simulations,
    nodes:out.budget.nodes,selected_action:out.selected_action});
}
const parity=isDeepStrictEqual(semantic[0],semantic[1]),sources={};
for(const p of [self,resolve(repo,'web/tools/native-policy-value-trained-inference-v2.mjs'),
  resolve(repo,'web/tools/native-policy-value-trained-inference-v3.mjs'),resolve(repo,'web/tools/native-policy-value-search-v1.mjs'),
  resolve(repo,'web/tools/native-policy-value-search-evaluator-v1.mjs')])sources[p]=sha(await readFile(p));
const report={schema:'lifeline-inference-v3-fixed-search-parity-v1',status:parity?'PASS_FIXED_128_SEARCH_PARITY':'SEMANTIC_MISMATCH',
 candidate_sha256:plan.candidate_sha256,state_sha256:plan.state_sha256,source_hashes:sources,results,
 limitations:['One known development state and 128 simulations, not product-budget strength.',
 'Order and JIT are not balanced; search wall times are diagnostics, not a controlled speedup result.',
 'No training, labels, active-source replacement or promotion.']};
await writeFile(resolve(master,'inference-v3-fixed-search-r2.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(report));if(!parity)process.exitCode=1;
