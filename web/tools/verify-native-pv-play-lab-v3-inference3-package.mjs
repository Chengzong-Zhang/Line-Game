// Read-only artifact verification: hashes and browser import graph only; no model evaluation.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, posix } from 'node:path';
const args=process.argv.slice(2), at=f=>args[args.indexOf(f)+1];
if(args.length!==6||args[0]!=='--build-dir'||args[2]!=='--version'||args[4]!=='--candidate-sha256'
  ||!/^[a-f0-9]{64}$/.test(at('--version')??'')||!/^[a-f0-9]{64}$/.test(at('--candidate-sha256')??''))
  throw Error('Use --build-dir PATH --version SHA256 --candidate-sha256 SHA256');
const dir=resolve(at('--build-dir')),version=at('--version'),expectedCandidate=at('--candidate-sha256'),
  sha=b=>createHash('sha256').update(b).digest('hex');
const check=(x,m)=>{if(!x)throw Error(m);}, read=p=>readFile(resolve(dir,...p.split('/')));
const manifest=JSON.parse(await read('offline-manifest.json')),receipt=JSON.parse(await read('build-receipt.json'));
check(manifest.schema==='lifeline-native-pv-play-lab-v3'&&receipt.schema==='lifeline-native-pv-play-lab-build-v3'
  &&manifest.version===version&&receipt.version===version&&receipt.status==='BUILT_NOT_BROWSER_VERIFIED','Wrong package identity');
const map=new Map();
for(const f of manifest.files){check(typeof f.path==='string'&&!f.path.startsWith('/')&&!f.path.split('/').some(x=>!x||x==='..')
  &&!map.has(f.path),'Invalid resource name');const raw=await read(f.path);
  check(raw.length===f.size&&sha(raw)===f.sha256,'Resource mismatch: '+f.path);map.set(f.path,raw);}
check(map.size===receipt.packaged_resources,'Resource count mismatch');
check(manifest.worker?.path==='offline-worker.js','Invalid offline worker path');
const offline=await read(manifest.worker.path);
check(offline.length===manifest.worker.size&&sha(offline)===manifest.worker.sha256,
  'Offline worker hash mismatch');
check(offline.toString('utf8').includes(`const VERSION = ${JSON.stringify(version)};`)
  &&offline.toString('utf8').includes(`const FILES = ${JSON.stringify(manifest.files)};`),'Offline worker resource binding mismatch');
const host='web/tools/relation-play-lab-20261118';
const stack=[host+'/app.mjs',host+'/worker.mjs'],visited=new Set();
while(stack.length){const name=stack.pop();if(visited.has(name))continue;visited.add(name);
  const raw=map.get(name);check(raw,'Missing module: '+name);
  const pattern=/\b(?:import|export)\s+(?:[^;"']*?\s+from\s*)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/gs;
  for(const m of raw.toString('utf8').matchAll(pattern)){
    const spec=m[1]??m[2];check(spec.startsWith('.'),'Unbundled dependency: '+spec);
    const next=posix.normalize(posix.join(posix.dirname(name),spec.split(/[?#]/)[0]));
    check(map.has(next),'Missing module import: '+next);stack.push(next);
  }
}
check(JSON.stringify([...visited].sort())===JSON.stringify(receipt.browser_import_closure),'Import closure mismatch');
check(visited.has('web/tools/native-policy-value-trained-inference-v3.mjs')
  &&!visited.has('web/tools/native-policy-value-trained-inference-v2.mjs')
  &&!visited.has('web/tools/native-policy-value-trained-inference-v1.mjs')
  &&visited.has('web/tools/native-policy-value-search-v1.mjs'),'Wrong inference or search dependency');
const candidateEntry=manifest.files.find(f=>f.path==='web/assets/candidate.json');
check(candidateEntry?.sha256===expectedCandidate && receipt.candidate_sha256===expectedCandidate
  && sha(map.get('web/assets/candidate.json'))===expectedCandidate,'Wrong candidate');
const config=map.get(host+'/config.mjs').toString('utf8');
check(config.includes('lifeline-native-pv-play-lab-v3-inference3-'+expectedCandidate.slice(0,16))&&config.includes('lifeline-native-pv-play-session-v3'),'Storage is not isolated');
for(const name of ['app.mjs','budget.mjs','transaction.mjs']){
  const source=await readFile(resolve('web/tools/native-pv-play-lab-v2',name));
  check(sha(source)===sha(map.get(host+'/'+name)),'Shared component drift: '+name);
}
check(sha(await readFile(resolve('web/tools/native-pv-play-lab-v3-inference3/worker.mjs')))===sha(map.get(host+'/worker.mjs')),'Worker drift');
check(sha(await readFile(resolve('web/tools/native-pv-play-lab-v1/decision.mjs')))===sha(map.get(host+'/decision.mjs')),'Decision drift');
check(sha(await readFile(resolve('web/tools/native-policy-value-trained-inference-v3.mjs')))===sha(map.get('web/tools/native-policy-value-trained-inference-v3.mjs')),'Inference source drift');
check(receipt.inference_comparison?.after==='web/tools/native-policy-value-trained-inference-v3.mjs','Missing inference provenance');
console.log(JSON.stringify({status:'PASS_STATIC_V3_INFERENCE3_PACKAGE',version,resources:map.size,import_closure:visited.size,
  candidate_sha256:receipt.candidate_sha256,scope:'read-only hashes and import closure; no scores or browser execution'}));
