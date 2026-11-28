// Reuse independent native legality/coverage arithmetic; add startup boundaries.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const oldPath=resolve('web/tools/experiments/audit-hard-v2-browser-v1.mjs');
const output=resolve('web/tools/experiments/audit-hard-v2-startup-browser-v1.generated.mjs');
let source=await readFile(oldPath,'utf8');
const change=(a,b)=>{assert.equal(source.split(a).length,2);source=source.replace(a,b);};
change('// Independently checks saved browser evidence against the frozen native engine.',
 '// Derived from audit-hard-v2-browser-v1.mjs: same independent native legality, plus explicit startup entry and lifecycle checks.');
change("const rows=[],batches=[];let candidates=0;",
 `const lifecycleFiles=(await readdir(resolve(root,'lifecycle-reports'))).filter(name=>name.endsWith('.json'));assert.equal(lifecycleFiles.length,1);
const lifecyclePath=resolve(root,'lifecycle-reports',lifecycleFiles[0]),lifecycle=await plain(lifecyclePath);
assert.equal(lifecycle.schema,'lifeline-hard-v2-startup-native-lifecycle-v1');assert.equal(lifecycle.preparationIdentity,identity);
assert.equal(lifecycle.status,'PASS_NATIVE_WORKER_STARTUP_LIFECYCLE');assert.equal(lifecycle.allWorkersTerminated,true);assert(!lifecycle.saveError);
assert.equal(lifecycle.diagnostic.pendingCount,0);assert.equal(lifecycle.diagnostic.forwarded.length,3);
assert(lifecycle.diagnostic.forwarded.every(row=>row.dispatchCount===1));
assert.deepEqual(lifecycle.diagnostic.forwarded.map(row=>row.type),['WARMUP','COMPUTE','COMPUTE']);
assert.deepEqual(lifecycle.messages.filter(row=>row.requestId===9001).map(row=>row.type),['READY','RESULT']);
assert.deepEqual(lifecycle.messages.filter(row=>row.requestId===9002).map(row=>row.type),['ERROR']);
const lifecycleState=fixtures.find(row=>row.state.playerCount===4&&row.state.turnCount===128).state;
assert.equal(lifecycle.historyHashes,lifecycleState.historyHashes.length);
const lifecycleResult=lifecycle.messages.find(row=>row.requestId===9001&&row.type==='RESULT');assert.equal(lifecycleResult.moves.length,1);
const lifecycleEngine=restore(lifecycleState),lifecycleMove=lifecycleResult.moves[0];
assert(lifecycleMove.point===null?lifecycleEngine.skipTurn().success:lifecycleEngine.playMove(lifecycleMove.point).success);
const rows=[],batches=[];let candidates=0;`);
change("assert.equal(r.schema,'lifeline-hard-v2-browser-v1');",
 "assert.equal(r.schema,'lifeline-hard-v2-browser-v1');assert.equal(r.startupImplementation,'minimal-dependencies-explicit-queue-v1');");
change("assert.equal(row.requestedTopN,5);",
 "assert.equal(row.startupStats.formalDispatchCount,1);assert.equal(row.requestedTopN,5);");
change("schema:'lifeline-hard-v2-browser-independent-audit-v1'", "schema:'lifeline-hard-v2-startup-browser-independent-audit-v1'");
change("originalWorkerSha256:prep.originalWorkerRef.sha256,fullFixedPoolComplete:true",
 "originalWorkerSha256:prep.originalWorkerRef.sha256,startupBootstrapSha256:sources['startup-worker'],newWorkerEntry:true,lifecycle:{path:lifecyclePath,sha256:await hash(lifecyclePath),status:lifecycle.status,checks:lifecycle.checks},fullFixedPoolComplete:true");
change("Real desktop browser and unchanged AIWorker bytes through a separate loopback runtime shim; not a production difficulty integration or full interactive game.",
 "Real desktop browser with new startup bootstrap around unchanged AIWorker bytes and the reverse-derived Hard factory; not a production difficulty integration or full interactive game.");
await writeFile(output,source,{flag:'wx'});console.log(output);
