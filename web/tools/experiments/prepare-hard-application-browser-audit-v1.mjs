// Retain the original fixed-pool native replay/coverage/timing arithmetic;
// replace only source provenance and expected actual application identity.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
const input='web/tools/experiments/audit-hard-v2-browser-v1.mjs';
const output='web/tools/experiments/audit-hard-application-browser-v1.generated.mjs';
let source=await readFile(input,'utf8');
const change=(a,b)=>{assert.equal(source.split(a).length,2);source=source.replace(a,b);};
change('[rootName,outputName]=process.argv.slice(2);assert(rootName&&outputName);','[rootName,outputName,nodeName]=process.argv.slice(2);assert(rootName&&outputName&&nodeName);');
change("prep.schema,'lifeline-hard-v2-browser-preparation-v1'","prep.schema,'lifeline-hard-application-browser-preparation-v1'");
change("prep.modelId,'multiplayer-hard-heuristic-deadline-v2-experiment'","prep.modelId,'multiplayer-hard-v1'");
change("assert.equal(sources['worker-original-bytes'],prep.originalWorkerRef.sha256);",
 `assert.equal(sources['worker-original-bytes'],prep.originalWorkerRef.sha256);
assert.equal(await hash(prep.buildReceiptRef.path),prep.buildReceiptRef.sha256);
const build=unseal(await plain(prep.buildReceiptRef.path));assert.equal(sha(JSON.stringify(build)),prep.buildIdentity);
assert.equal(sources['frozen/web/web前端/MultiplayerHardAIWorker.bundle.mjs'],build.output.sha256);
for(const row of[...build.inputs,...build.evidence])assert.equal(sources[row.name==='AIWorker.js'?'worker-original-bytes':'frozen/web/web前端/'+row.name],row.sha256);
const nodePath=resolve(nodeName),nodeReceipt=await plain(nodePath);
assert.equal(nodeReceipt.status,'PASS_APPLICATION_BUNDLE_CONTRACT');assert.equal(nodeReceipt.bundleSha256,build.output.sha256);
assert.equal(nodeReceipt.buildReceipt.integrity,prep.buildIdentity);assert.equal(nodeReceipt.contexts.length,20);
const nodeVerification={path:nodePath,sha256:await hash(nodePath),status:nodeReceipt.status};`);
change("assert.equal(r.schema,'lifeline-hard-v2-browser-v1');",
 "assert.equal(r.schema,'lifeline-hard-v2-browser-v1');assert.equal(r.startupImplementation,'actual-application-factory-single-file-v1');");
change('    assert.equal(row.requestedTopN,5);',
 `    assert.equal(row.startupStats.formalDispatchCount,1);assert.equal(row.startupStats.implementation,'application-single-file-hard-v1');
    assert.equal(row.modelInfo.id,'multiplayer-hard-v1');assert.equal(row.modelInfo.implementationId,'multiplayer-hard-heuristic-deadline-v2');
    assert.equal(row.modelInfo.sourceManifestSha256,prep.hardManifestSha256);assert.equal(row.modelInfo.absoluteDeadlineMs,650);
    assert.equal(row.requestedTopN,5);`);
change("schema:'lifeline-hard-v2-browser-independent-audit-v1'","schema:'lifeline-hard-application-browser-independent-audit-v1'");
change("'PASS_HARD_V2_BROWSER_LEGALITY_LATENCY_GATE_FAILED':'PASS_HARD_V2_BROWSER_LEGALITY_AND_MEASURED_UNDER_1000MS'",
 "'PASS_APPLICATION_FACTORY_LEGALITY_LATENCY_GATE_FAILED':'PASS_APPLICATION_FACTORY_LEGALITY_AND_MEASURED_UNDER_1000MS'");
change('originalWorkerSha256:prep.originalWorkerRef.sha256,fullFixedPoolComplete:true',
 'originalWorkerSha256:prep.originalWorkerRef.sha256,bundleSha256:prep.bundleSha256,buildReceiptRef:prep.buildReceiptRef,nodeVerification,fullFixedPoolComplete:true');
change('productionRouteChanged:false,teacherRuntimeChanged:false','actualApplicationFactoryUsed:true,interactiveGameVerifiedSeparately:true,deployed:false,teacherRuntimeChanged:false');
change('Real desktop browser and unchanged AIWorker bytes through a separate loopback runtime shim; not a production difficulty integration or full interactive game.',
 'Real desktop browser through the actual application Worker factory and bundled current AIWorker; full interactive application behavior is audited separately.');
await writeFile(output,source,{flag:'wx'});console.log(output);
