// Append-only preparation for the single relative-import repair. Reuses the
// original server/harness and every frozen algorithm byte; r1 remains intact.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const SELF=fileURLToPath(import.meta.url), REPO=resolve(dirname(SELF),'../../..');
const [priorName,nextName,summaryName]=process.argv.slice(2); assert(priorName&&nextName&&summaryName);
const prior=resolve(priorName),next=resolve(nextName),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const bytes=await readFile(resolve(prior,'preparation.json'));
const {integrity,...body}=JSON.parse(bytes);assert.equal(integrity,sha(JSON.stringify(body)));
assert.equal(integrity,'46156bf6db3bd40c4753d494b9a5bef9b8735035f2952096dcffa8acf4c1f380');
for(const row of body.sources)assert.equal(sha(await readFile(row.path)),row.sha256,`Changed r1 source ${row.name}`);
const reports=[];
for(const name of (await readdir(resolve(prior,'reports'))).filter(name=>name.endsWith('.json')).sort()){
  const path=resolve(prior,'reports',name),raw=await readFile(path),r=JSON.parse(raw);
  assert.equal(r.preparationIdentity,integrity);assert.equal(r.status,'FAIL_LEGALITY_OR_IDENTITY');
  assert.equal(r.completedRequests,0);assert.equal(r.rows.length,0);assert.equal(r.sourceHashesUnchanged,true);
  const expectedSources=Object.fromEntries(body.sources.map(row=>[row.name,row.sha256]));
  assert.deepEqual(r.sourceHashes,expectedSources);assert.deepEqual(r.endSourceHashes,expectedSources);
  assert.equal(r.expectedRequests,r.mode==='cold'?12:r.batchIndex===0?24:4);
  assert.equal(r.errors.length,1);assert.equal(r.allWorkersTerminated,true);
  reports.push({path,sha256:sha(raw),mode:r.mode,batchIndex:r.batchIndex,planned:r.expectedRequests,
    completed:0,error:r.errors[0],failedRequest:r.diagnostic.failedRequest});
}
assert.deepEqual(reports.map(r=>`${r.mode}:${r.batchIndex}`).sort(),['cold:0','resident:0','resident:1']);
const oldShim=body.sources.find(row=>row.name==='runtime-shim'),newShim=resolve(REPO,'web/tools/experiments/HardV2BrowserRuntimeR2.mjs');
const oldText=await readFile(oldShim.path,'utf8'),newText=await readFile(newShim,'utf8');
const imports=text=>text.split(/\r?\n/).filter(line=>!line.startsWith('//')).join('\n');
assert.equal(imports(newText),imports(oldText).replace("'../../tools/experiments/","'../tools/experiments/"));
const base='http://127.0.0.1:8784/isolated/web/web前端/MultiplayerRuntime.js';
const oldRoute=new URL('../../tools/experiments/MultiplayerHardHeuristicRuntimeV2.generated.mjs',base).pathname;
const newRoute=new URL('../tools/experiments/MultiplayerHardHeuristicRuntimeV2.generated.mjs',base).pathname;
assert(!body.sources.some(row=>row.url===decodeURIComponent(oldRoute)));
assert(body.sources.some(row=>row.url===decodeURIComponent(newRoute)));
const summary={schema:'lifeline-hard-v2-browser-loader-failure-r1',status:'FAIL_BROWSER_MODULE_ROUTE_NO_RESULTS',
  preparationIdentity:integrity,preparationSha256:sha(bytes),plannedRequests:40,attemptedRequests:3,completedRequests:0,
  allThreeOriginalBatchesPreserved:true,sourcesUnchanged:true,independentAuditExitCode:1,
  independentAuditFailure:'audit-hard-v2-browser-v1.mjs:40 rejects errors.length = 1; no successful audit receipt produced',
  independentAuditLog:{path:resolve(prior,'independent-audit-failure.txt'),sha256:sha(await readFile(resolve(prior,'independent-audit-failure.txt')))},
  rootCause:{shim:oldShim.path,incorrectImport:'../../tools/experiments/MultiplayerHardHeuristicRuntimeV2.generated.mjs',
    resolvedMissingRoute:oldRoute,correctImport:'../tools/experiments/MultiplayerHardHeuristicRuntimeV2.generated.mjs',resolvedKnownRoute:newRoute},
  rawBatches:reports,latencyGate:'NOT_EVALUATED',nativeLegality:'NOT_EVALUATED',productionChanged:false,
  limits:['The failure is module loading in the isolated browser shim, not a decision, playing-strength or latency result.']};
await writeFile(resolve(summaryName),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
await mkdir(next); // Existing attempts must never be overwritten or reused.
const repaired=structuredClone(body);
for(const name of ['worker-original-bytes','fixtures']){
  const row=repaired.sources.find(row=>row.name===name),destination=resolve(next,name==='fixtures'?'fixtures.json':'AIWorker.original.js');
  const raw=await readFile(row.path);assert.equal(sha(raw),row.sha256);await writeFile(destination,raw,{flag:'wx'});row.path=destination;
}
Object.assign(repaired.sources.find(row=>row.name==='runtime-shim'),{path:newShim,sha256:sha(await readFile(newShim))});
repaired.routeRepair={parentPreparationPath:resolve(prior,'preparation.json'),parentPreparationSha256:sha(bytes),parentIdentity:integrity,
  changedSource:'runtime-shim',change:'Relative import ../../tools/experiments becomes ../tools/experiments at the existing runtime URL.',
  failedAttemptsPreserved:true,algorithmBudgetFixtureCasePoolAndWorkerUnchanged:true,
  preparationTool:{path:SELF,sha256:sha(await readFile(SELF))},failureSummary:{path:resolve(summaryName),sha256:sha(await readFile(resolve(summaryName)))}};
const result={...repaired,integrity:sha(JSON.stringify(repaired))};
await writeFile(resolve(next,'preparation.json'),JSON.stringify(result)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:'PREPARED_ROUTE_REPAIR_NOT_BROWSER_TESTED',root:next,identity:result.integrity,sources:result.sources.length,
  unchangedWorkerSha256:result.originalWorkerRef.sha256,changedSource:'runtime-shim',oldRoute,newRoute}));
