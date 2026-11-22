// Build an isolated offline human-play candidate at the final evaluation budget.
// No Python, fitting, model promotion or external publication.
import {createHash} from 'node:crypto';
import {readFile,readdir,mkdir,open,realpath} from 'node:fs/promises';
import {resolve,dirname,relative,isAbsolute,sep,posix} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parsePythonCandidateEnvelope} from './python-candidate-envelope-v1.mjs';
import {createPinnedTrainedNativePolicyValueReferenceV3} from './native-policy-value-trained-inference-v3.mjs';
import {PLAY_SEARCH} from './native-pv-play-lab-v2/budget.mjs';

const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../..');
const host='web/tools/relation-play-lab-20261118',cLab='web/tools/native-pv-play-lab-v2',v3Lab='web/tools/native-pv-play-lab-v3-inference3';
const sha=b=>createHash('sha256').update(b).digest('hex'),check=(v,m)=>{if(!v)throw Error(m);};
const args=process.argv.slice(2),flags=['--candidate','--fit-receipt','--candidate-sha256'];
check(args.length===6&&flags.every(f=>args.filter(a=>a===f).length===1),
 'Use --candidate ABS --fit-receipt ABS --candidate-sha256 HEX');
const option=f=>args[args.indexOf(f)+1];
const candidatePath=option('--candidate'),receiptPath=option('--fit-receipt'),expected=option('--candidate-sha256');
check(isAbsolute(candidatePath??'')&&isAbsolute(receiptPath??'')&&/^[a-f0-9]{64}$/.test(expected??''),'Invalid inputs');
const sourceHashes={},files=new Map(),rewrites=[];
async function source(name){const p=isAbsolute(name)?name:resolve(repo,name),raw=await readFile(p);
 const label=isAbsolute(name)?p===resolve(candidatePath)?'input/candidate.json':'input/fit-receipt.json':name;
 if(sourceHashes[label])check(sourceHashes[label]===sha(raw),'Source changed: '+label);
 sourceHashes[label]=sha(raw);return raw;}
function add(name,raw){check(!files.has(name)&&!name.startsWith('/')&&!name.split('/').some(x=>!x||x==='..'),'Invalid resource path');
 files.set(name,Buffer.isBuffer(raw)?raw:Buffer.from(raw));}
const rawCandidate=await source(resolve(candidatePath)),rawReceipt=await source(resolve(receiptPath));
const envelope=parsePythonCandidateEnvelope(rawCandidate,expected),reference=await createPinnedTrainedNativePolicyValueReferenceV3(new Uint8Array(rawCandidate),expected);
const receipt=JSON.parse(rawReceipt),meta=reference.metadata;
check(meta.reference_version===3&&meta.size===11&&meta.test_only===false&&receipt.schema==='lifeline-native-policy-value-fit-receipt-v1'
 &&receipt.status==='FIT_COMPLETE_NOT_ADMITTED'&&receipt.candidate_sha256===expected&&receipt.identity===meta.identity
 &&receipt.completed_updates===meta.step&&receipt.runtime_admitted===false
 &&receipt.manifest_sha256===envelope.body.dataset_manifest_sha256
 &&receipt.prepared_index_sha256===envelope.body.prepared_index_sha256
 &&receipt.parent_candidate_sha256===envelope.body.parent_candidate_sha256,'Candidate/fit receipt mismatch');
add('web/package.json',await source('web/package.json'));
for(const entry of await readdir(resolve(repo,'web/web前端'),{withFileTypes:true}))
 if(entry.isFile()&&/\.(?:js|mjs)$/.test(entry.name))add('web/web前端/'+entry.name,await source('web/web前端/'+entry.name));
for(const name of ['defensive-neural-encoder-v1.mjs','native-policy-value-trained-inference-v3.mjs','native-browser-primitives-v1.mjs'])
 add('web/tools/'+name,await source('web/tools/'+name));
for(const name of ['native-policy-value-search-v1.mjs','native-terminal-root-proof-v1.mjs','native-policy-value-search-evaluator-v1.mjs']){
 const path='web/tools/'+name,original=await source(path);let code=original.toString('utf8');
 const transforms=[["import { createHash } from 'node:crypto';","import { createHash } from './native-browser-primitives-v1.mjs';"]];
 if(name==='native-policy-value-search-v1.mjs')transforms.push(["import { isDeepStrictEqual } from 'node:util';","import { isDeepStrictEqual } from './native-browser-primitives-v1.mjs';"]);
 for(const [before,after]of transforms){check(code.split(before).length===2,'Expected one browser import seam: '+name);code=code.replace(before,after);}
 add(path,code);rewrites.push({path,original_sha256:sha(original),browser_sha256:sha(Buffer.from(code)),change:'Node imports only; algorithm body unchanged'});
}
for(const name of ['index.html','state.mjs'])add(host+'/'+name,await source(host+'/'+name));
add(host+'/decision.mjs',await source('web/tools/native-pv-play-lab-v1/decision.mjs'));
for(const name of ['app.mjs','budget.mjs','transaction.mjs'])add(host+'/'+name,await source(cLab+'/'+name));
add(host+'/worker.mjs',await source(v3Lab+'/worker.mjs'));
// Record the old builder, worker and inference as a non-packaged comparison baseline.
for(const name of ['web/tools/build-native-pv-play-lab-v2.mjs', cLab+'/worker.mjs',
  'web/tools/native-policy-value-trained-inference-v1.mjs', 'web/tools/native-policy-value-trained-inference-v2.mjs',
  'web/tools/native-pv-play-lab-v3/worker.mjs']) await source(name);
add('web/assets/candidate.json',rawCandidate);
const settings={gridSize:11,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',rootMode:'classic',rootRulesVersion:'root-v1',
 protectionRule:'duel-first-unprotected-v1',startPlayer:'BLACK'};
const config={kind:'native-policy-value-search',candidateSha256:expected,candidateIdentity:meta.identity,candidateURL:'../../assets/candidate.json',
 receiptSha256:sha(rawReceipt),manifestSha256:envelope.body.dataset_manifest_sha256,settings,
 storagePrefix:'lifeline-native-pv-play-lab-v3-inference3-'+expected.slice(0,16),sessionFormat:'lifeline-native-pv-play-session-v3',
 search:PLAY_SEARCH};
add(host+'/config.mjs','export const LAB_CONFIG = Object.freeze('+JSON.stringify(config)+');\n');
let html=files.get(host+'/index.html').toString('utf8');
check(html.includes('生命线 · 实验对战') && html.includes('这个AI尚未通过棋力验收，可能出现明显失误。对局仅保存在本机。'),
 'Unexpected play lab HTML');
html=html.replaceAll('生命线 · 实验对战','生命线 · 本轮实验AI')
 .replace('这个AI尚未通过棋力验收，可能出现明显失误。对局仅保存在本机。',
  '本轮实验AI尚未完成人类对局及手机验收，可能出现明显失误。对局仅保存在本机。');
files.set(host+'/index.html',Buffer.from(html));
let status=(await source('web/tools/offline-preview-20261118/status.js.txt')).toString('utf8');
for(const [before,after]of [["new URL('./offline-worker.js', location.href)","new URL('../../../offline-worker.js', location.href)"],
 ["register('./offline-worker.js', { scope: './' })","register('../../../offline-worker.js', { scope: '../../../' })"],
 ["new URL('./', location.href).pathname","new URL('../../../', location.href).pathname"],
 ["const fail = () => { badge.textContent = '离线资源尚未就绪；请检查连接与存储后重新加载。'; };",
  "const fail = () => { badge.textContent = '离线资源尚未就绪；请检查连接与存储后重新加载。'; globalThis.__RELATION_LAB_OFFLINE_READY__ = false; globalThis.dispatchEvent(new Event('relation-lab-offline-failed')); };"],
 ["badge.textContent = '离线资源已就绪（仅限已打包资源）';",
  "badge.textContent = '离线资源已就绪（仅限已打包资源）'; globalThis.__RELATION_LAB_OFFLINE_READY__ = true; globalThis.dispatchEvent(new Event('relation-lab-offline-ready'));"],
 ]){check(status.split(before).length===2,'Offline status seam changed');status=status.replace(before,after);}
add(host+'/offline-status.js',status);
// Check only the actual application/worker import closure; unrelated packaged Web routes are not claimed to work.
const pending=[host+'/app.mjs',host+'/worker.mjs'],seen=new Set();
while(pending.length){const name=pending.pop();if(seen.has(name))continue;seen.add(name);
 const raw=files.get(name);check(raw,'Missing imported module: '+name);
 const pattern=/\b(?:import|export)\s+(?:[^;"']*?\s+from\s*)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/gs;
 for(const m of raw.toString('utf8').matchAll(pattern)){const spec=m[1]??m[2];check(spec.startsWith('.'),'Nonbrowser dependency '+spec+' in '+name);
  const target=posix.normalize(posix.join(posix.dirname(name),spec.split(/[?#]/)[0]));check(files.has(target),'Unpackaged import '+target);pending.push(target);}}
check(seen.has('web/tools/native-policy-value-trained-inference-v3.mjs')
  && !seen.has('web/tools/native-policy-value-trained-inference-v2.mjs')
  && !seen.has('web/tools/native-policy-value-trained-inference-v1.mjs')
  && seen.has('web/tools/native-policy-value-search-v1.mjs'), 'Unexpected browser inference or search closure');
const template=await source('web/tools/offline-preview-20261118/worker.js.txt');
const list=[...files].sort(([a],[b])=>a.localeCompare(b,'en')).map(([path,raw])=>({path,size:raw.length,sha256:sha(raw)}));
const version=sha(JSON.stringify({schema:'lifeline-native-pv-play-lab-v3',files:list,workerTemplateSha256:sha(template)}));
const worker=Buffer.from(template.toString('utf8').replace('__VERSION__',JSON.stringify(version)).replace('__FILES__',JSON.stringify(list)));
const manifest={schema:'lifeline-native-pv-play-lab-v3',version,files:list,worker:{path:'offline-worker.js',size:worker.length,sha256:sha(worker)}};
const base=resolve(repo,'working/tmp/high-level-ai-20261117/native-pv-play-lab-v3');await mkdir(base,{recursive:true});
check((await realpath(base)).toLowerCase()===base.toLowerCase(),'Output base redirected');
const out=resolve(base,version);await mkdir(out);
const build={schema:'lifeline-native-pv-play-lab-build-v3',version,candidate_sha256:expected,candidate_identity:meta.identity,
 fit_receipt_sha256:sha(rawReceipt),embedded_body_sha256:envelope.embedded_body_sha256,source_hashes:sourceHashes,rewrites,
 entry_path:host+'/index.html',packaged_resources:list.length,search_budget:PLAY_SEARCH,
 inference_comparison: { before:'web/tools/native-policy-value-trained-inference-v2.mjs',
   after:'web/tools/native-policy-value-trained-inference-v3.mjs',
   old_worker: 'web/tools/native-pv-play-lab-v3/worker.mjs', new_worker: v3Lab+'/worker.mjs',
   change:'Private double workspaces with empty-neighbor fast path; same v1 search and budget; no model scores called during build' },
 browser_import_closure:[...seen].sort(), status:'BUILT_NOT_BROWSER_VERIFIED',
 scope:'Isolated unadmitted browser candidate, no training/strength/phone acceptance'};
build.source_hashes[relative(repo,self).split(sep).join('/')]=sha(await readFile(self));
async function put(name,raw){const path=resolve(out,...name.split('/'));await mkdir(dirname(path),{recursive:true});
 const file=await open(path,'wx');try{await file.writeFile(raw);await file.sync();}finally{await file.close();}}
for(const [name,raw]of files)await put(name,raw);
await put('offline-manifest.json',JSON.stringify(manifest,null,2)+'\n');await put('build-receipt.json',JSON.stringify(build,null,2)+'\n');
for(const file of list)check(sha(await readFile(resolve(out,file.path)))===file.sha256,'Written resource drift: '+file.path);
// Last write makes this immutable package installable by the existing offline worker.
await put('offline-worker.js',worker);
console.log(JSON.stringify({status:'BUILT_NOT_BROWSER_VERIFIED',directory:out,version,entry_relative:version+'/'+host+'/index.html',
 candidate_sha256:expected,resources:list.length}));
