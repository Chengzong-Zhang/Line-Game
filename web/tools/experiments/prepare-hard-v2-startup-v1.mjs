// Freeze a new isolated startup implementation; no search or browser run.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const SELF=fileURLToPath(import.meta.url), REPO=resolve(dirname(SELF),'../../..');
const [parentName,outputName]=process.argv.slice(2);assert(parentName&&outputName);
const root=resolve(outputName), parentPath=resolve(parentName,'preparation.json');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const ref=async path=>({path,sha256:sha(await readFile(path))});
const unseal=raw=>{const{integrity,...body}=raw;assert.equal(integrity,sha(JSON.stringify(body)));return body;};
const parent=unseal(JSON.parse(await readFile(parentPath)));
assert.equal(sha(JSON.stringify(parent)),'51c3c618b3c3db83f50c850396ad368e495b07e305a7c58c188b1ad8e7dff891');
for(const row of parent.sources)assert.equal(sha(await readFile(row.path)),row.sha256,`Changed parent ${row.name}`);
const preparationPath=resolve(REPO,'docs/verification/multiplayer-20261022/hard-v2-application-preparation-v1.json');
const auditPath=resolve(REPO,'docs/verification/multiplayer-20261022/hard-v2-application-independent-preparation-v1.json');
const app=JSON.parse(await readFile(preparationPath)), audit=JSON.parse(await readFile(auditPath));
assert.equal(audit.status,'PASS_UNUSED_APPLICATION_REVERSE_DERIVATION');
for(const [path,expected] of Object.entries(app.outputHashes))assert.equal(sha(await readFile(resolve(REPO,path))),expected);
await mkdir(root);await mkdir(resolve(root,'served'),{recursive:true});
const sources=[],deltas=[];
async function freeze(name,url,bytes,sourcePath){
  const path=resolve(root,'served',url.slice(1)||'index.html');
  await mkdir(dirname(path),{recursive:true});await writeFile(path,bytes,{flag:'wx'});
  const row={name,url,path,sha256:sha(bytes),originalSourcePath:sourcePath};sources.push(row);return row;
}
for(const row of parent.sources){
  if(['runtime-shim','browser-harness','browser-page','server-source'].includes(row.name))continue;
  await freeze(row.name,row.url,await readFile(row.path),row.path);
}
const runtime=resolve(REPO,'web/tools/experiments/HardV2StartupRuntimeV1.mjs');
await freeze('runtime-shim','/isolated/web/web前端/MultiplayerRuntime.js',await readFile(runtime),runtime);
deltas.push({name:'runtime-shim',change:'Minimal Hard factory imports and context-keyed immutable policy resources'});
for(const path of Object.keys(app.outputHashes))await freeze(`startup/${path}`,`/isolated/${path}`,await readFile(resolve(REPO,path)),resolve(REPO,path));
const bootstrap=resolve(REPO,'web/tools/experiments/HardV2StartupWorkerV1.mjs');
await freeze('startup-worker','/isolated/web/tools/experiments/HardV2StartupWorkerV1.mjs',await readFile(bootstrap),bootstrap);
const warmup=resolve(REPO,'web/web前端/MultiplayerAIWarmup.js');
await freeze('original-warmup-helper','/isolated/web/web前端/MultiplayerAIWarmup.js',await readFile(warmup),warmup);
deltas.push({name:'startup-worker',change:'New explicit-queue bootstrap around byte-identical original AIWorker; parallel resource import and diagnostic metadata'});
const oldHarness=parent.sources.find(row=>row.name==='browser-harness');let harness=await readFile(oldHarness.path,'utf8');
const replace=(from,to)=>{assert.equal(harness.split(from).length,2,`Nonunique harness substitution: ${from}`);harness=harness.replace(from,to);};
replace('// The actual AIWorker bytes are unchanged; only a loopback runtime route is adapted.',
  '// New startup bootstrap wraps unchanged original AIWorker; resource phases are diagnostic only.');
replace('/isolated/web/web前端/AIWorker.js?v=hard-v2-frozen','/isolated/web/tools/experiments/HardV2StartupWorkerV1.mjs?v=startup1');
replace('validateIdentity(data, state, requestId, tier);',
  'validateIdentity(data, state, requestId, tier);\n          check(data.startupStats?.formalDispatchCount === 1, "Original handler must receive each request exactly once");');
replace('stats: result.data.searchStats ?? null, diagnostic: result.diagnostic',
  'stats: result.data.searchStats ?? null, startupStats: result.data.startupStats, diagnostic: result.diagnostic');
replace('harnessVersion: 1, preparationIdentity',
  'harnessVersion: 1, startupImplementation: "minimal-dependencies-explicit-queue-v1", preparationIdentity');
replace('Unchanged real AIWorker bytes with the isolated frozen Hard V2 runtime shim',
  'New minimal startup bootstrap around unchanged real AIWorker bytes with isolated Hard V2 factory');
await freeze('browser-harness',oldHarness.url,Buffer.from(harness),oldHarness.path);
deltas.push({name:'browser-harness',change:'Only Worker entry URL, once-dispatch assertion, startup metadata and accurate entry description; same 40-case pool/timers/cold contract'});
const page=parent.sources.find(row=>row.name==='browser-page');
const pageText=(await readFile(page.path,'utf8')).replace('</html>',
 '<button id="lifecycle">单独验证启动消息与资源复用</button><pre id="lifecycle-status">尚未运行。</pre><script type="module" src="/hard-v2-startup-lifecycle.mjs"></script></html>');
await freeze('browser-page',page.url,Buffer.from(pageText),page.path);
const lifecycle=resolve(REPO,'web/tools/experiments/hard-v2-startup-lifecycle.mjs');
await freeze('browser-lifecycle','/hard-v2-startup-lifecycle.mjs',await readFile(lifecycle),lifecycle);
const oldServer=parent.sources.find(row=>row.name==='server-source');let server=await readFile(oldServer.path,'utf8');
const changeServer=(from,to)=>{assert.equal(server.split(from).length,2);server=server.replace(from,to);};
changeServer("assert.equal(receipt.schema, 'lifeline-hard-v2-browser-v1');",
 "assert.equal(receipt.schema, receipt.mode === 'lifecycle' ? 'lifeline-hard-v2-startup-native-lifecycle-v1' : 'lifeline-hard-v2-browser-v1');");
changeServer("assert(['resident', 'cold'].includes(receipt.mode));","assert(['resident', 'cold', 'lifecycle'].includes(receipt.mode));");
changeServer("resolve(root, 'reports', `${receipt.mode}-", "resolve(root, receipt.mode === 'lifecycle' ? 'lifecycle-reports' : 'reports', `${receipt.mode}-");
const serverPath=resolve(root,'hard-v2-startup-server.mjs');await writeFile(serverPath,server,{flag:'wx'});
sources.push({name:'server-source',url:oldServer.url,path:serverPath,sha256:sha(server),originalSourcePath:oldServer.path});
deltas.push({name:'lifecycle-page-and-server',change:'Separate lifecycle button/module and receipt directory; timing request path/contract unchanged'});
for(const [name,path] of [['application-preparation',preparationPath],['application-independent-audit',auditPath],['startup-preparation-tool',SELF]])
  await freeze(name,`/__hard_v2/${name}`,await readFile(path),path);
// Node loads the same route graph as browser, with file-backed model fetches.
await writeFile(resolve(root,'served/package.json'),'{"type":"module"}\n',{flag:'wx'});
const body={...parent,status:'PREPARED_STARTUP_CANDIDATE_NOT_VERIFIED',sources,
  startup:{parentPreparation:await ref(parentPath),parentIdentity:sha(JSON.stringify(parent)),
    bootstrapUrl:'/isolated/web/tools/experiments/HardV2StartupWorkerV1.mjs?v=startup1',
    applicationPreparation:await ref(preparationPath),applicationAudit:await ref(auditPath),preparationTool:await ref(SELF),deltas,
    originalWorkerBytesUnchanged:true,newWorkerEntry:true,prewarmBeforeCold:false,
    algorithmBudgetAndCasesUnchanged:true,legacyWarmup:'Helper frozen; unsupported experiment model is ignored by original helper. PREPARE_HARD_RESOURCES is the successful experimental resource route.'}};
await writeFile(resolve(root,'preparation.json'),JSON.stringify({...body,integrity:sha(JSON.stringify(body))})+'\n',{flag:'wx'});
console.log(JSON.stringify({status:body.status,root,identity:sha(JSON.stringify(body)),sources:sources.length}));
