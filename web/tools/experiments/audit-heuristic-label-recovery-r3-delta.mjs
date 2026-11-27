// Narrow read-only follow-up to the r2 artifact audit. No producer is executed.
import assert from 'node:assert/strict';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { resolve, basename } from 'node:path';
import { createHash } from 'node:crypto';
const [receiptPath, outputPath]=process.argv.slice(2).map(path=>resolve(path));
const sha=x=>createHash('sha256').update(x).digest('hex');
const read=async p=>JSON.parse(await readFile(p));
const ref=async p=>({path:p,sha256:sha(await readFile(p))});
const unseal=x=>{const{integrity,...body}=x;assert.equal(integrity,sha(JSON.stringify(body)));return body;};
const r=await read(receiptPath);assert.equal(r.checks.length,21);
assert.equal(r.status,'PASS_UNQUALIFIED_HEURISTIC_LABEL_ENTRY_RECOVERY_V2');
assert.equal(r.fixture,true);for(const k of['teacherQualified','strengthVerified','productionPromoted'])assert.equal(r[k],false);
const sources=[];
assert.equal(r.sourceSnapshotRefs.length,Object.keys(r.sourceHashes).length);
for(const item of r.sourceSnapshotRefs){
  assert.equal(item.sha256,r.sourceHashes[item.path]);
  assert.equal(sha(await readFile(item.path)),item.sha256);
  assert.equal(sha(await readFile(item.snapshotPath)),item.sha256);sources.push(item);
}
const calls=[];assert.equal(r.invocationRefs.length,36);
for(const item of r.invocationRefs){
  assert.equal(sha(await readFile(item.path)),item.sha256);const call=await read(item.path);
  assert(Number.isInteger(call.pid)&&call.pid>0);assert.equal(call.signal,null);
  assert(Number.isInteger(call.code));assert(call.finishedEpochMs>=call.startedEpochMs);
  assert.equal(typeof call.stdout,'string');assert.equal(typeof call.stderr,'string');
  assert(call.command.includes('--root'));const root=call.command[call.command.indexOf('--root')+1];
  calls.push({id:call.id,case:basename(root),action:call.command[2],code:call.code,
    elapsedMs:call.finishedEpochMs-call.startedEpochMs,ref:item,command:call.command});
}
assert.deepEqual(calls.map(x=>x.id),Array.from({length:36},(_,i)=>i+1));
const codes={2:72,3:71,7:71,10:72,14:71,15:78,17:72,18:78,20:78,21:78,23:76,36:78};
for(const call of calls){if(call.id===33)assert.notEqual(call.code,0);else assert.equal(call.code,codes[call.id]??0,`Invocation ${call.id}`);}
assert.deepEqual(calls.filter(x=>x.case==='cost-only').map(x=>[x.action,x.code]),[['prepare-cost',0],['restore-cost',0],['run',78]]);
const costPath=resolve(r.fixtureRoot,'cost-only/restoration-cost.json'),cost=unseal(await read(costPath));
assert.equal(cost.status,'PREFLIGHT_FIRST_MISSING_CELL_ADMISSIBLE_NO_COMPUTATION');
assert.equal(cost.newCellBudgetsCreated,0);assert.equal(cost.newCellsComputed,0);
await assert.rejects(stat(resolve(r.fixtureRoot,'cost-only/units')),e=>e.code==='ENOENT');
const protocol=unseal(await read(resolve(r.fixtureRoot,'cost-only/protocol.json')));assert.equal(protocol.preflightOnly,true);
const worker=sources.find(x=>x.path.endsWith('unqualified-job-v2.mjs'));
const text=await readFile(worker.snapshotPath,'utf8');
assert(text.includes('assert.equal(protocol.preflightOnly, Boolean(options.preflightOnly)'));
assert(text.includes('Date.now() >= absoluteBudget.originalDeadlineEpochMs'));
const guardRef=r.originalGlobalBudgetEvidence.guardReceiptRef;
assert.equal(sha(await readFile(guardRef.path)),guardRef.sha256);const guard=unseal(await read(guardRef.path));
assert.equal(guard.originalDeadlineEpochMs,r.originalGlobalBudgetEvidence.originalGlobalDeadline);
assert.equal(guard.completedWithinOriginalDeadline,true);
const prior=resolve('docs/verification/multiplayer-20261022/heuristic-label-v2-recovery-independent-r2.json');
const report={schema:'lifeline-heuristic-recovery-r3-readonly-delta-v1',status:'PASS_CURRENT_SOURCE_SNAPSHOTS_INVOCATIONS_AND_PREFLIGHT_BOUNDARY',
  receiptRef:await ref(receiptPath),priorAuditRef:await ref(prior),sourceCount:sources.length,sources,
  invocationCount:calls.length,calls,costOnly:{receiptRef:await ref(costPath),status:cost.status,newCellBudgetsCreated:0,newCellsComputed:0,unitsDirectoryAbsent:true},
  originalGlobalBudgetEvidence:r.originalGlobalBudgetEvidence,command:process.argv,
  limits:['Only changed r3 source snapshots, raw invocation exit records and preflight-only separation independently checked; historical r2 artifact review is referenced, not replayed.',
    'The two in-process segment-clock checks and heldout alias check remain producer assertions backed by the frozen verifier source; they are not child invocations.',
    'Static worker-deadline check and immutable guard receipt supplement the deliberately reset generic supervisor deadline.',
    'No model execution, training, fault injection, browser run or real large-inheritance cost was performed by this audit.']};
await writeFile(outputPath,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:report.status,sources:sources.length,invocations:calls.length}));
