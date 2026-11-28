import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// Record-only audit: deliberately imports no game, search, worker or runtime module.
const root = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
const dir = 'docs/verification/multiplayer-20261022/';
const stem = 'multiplayer-hash-v3-v1-r1';
const paths = { summary: dir + stem + '.json', outer: dir + stem + '-outer.json',
  journal: 'local_artifacts/multiplayer-20261023/' + stem + '/cases.ndjson' };
const output = resolve(root, dir + stem + '-audit.json');
const bytes = p => readFileSync(resolve(root, p));
const sha = v => createHash('sha256').update(v).digest('hex');
const jsonSha = v => sha(JSON.stringify(v));
const parse = p => JSON.parse(bytes(p));
const inputs = Object.fromEntries(Object.entries(paths).map(([k,p]) => [k, { path:p, bytes:bytes(p).length, sha256:sha(bytes(p)) }]));
const report = parse(paths.summary), outer = parse(paths.outer), text = bytes(paths.journal).toString('utf8');
assert(text.endsWith('\n'), 'Journal ends in a complete persisted row');
const raw = text.trimEnd().split('\n').map(JSON.parse);
const expectedIds = [3,4,5,6].flatMap(p => [96,128].map(t => `p${p}-s15-t${t}`));
assert.equal(report.status, 'PASS_BOUNDED_DIAGNOSTIC');
assert.deepEqual(raw.map(r=>r.id), expectedIds); assert.deepEqual(report.rows.map(r=>r.id), expectedIds);
assert.equal(new Set(raw.map(r=>r.id)).size,8); assert.equal(report.expectedCases,8);
assert.equal(report.completedCases,8); assert.equal(report.enumerationCallsPerCase,2); assert.equal(report.failure,null);
assert.equal(report.maximumMs,20000); assert(report.elapsedMs < 20000);
assert.equal(report.productionAdmitted,false); assert.equal(report.strengthVerified,false);
assert.deepEqual(report.sourceHashesBefore, report.sourceHashesAfter);
assert.equal(report.sourceAndEvidenceHashesUnchanged,true);
const bindings = {...report.sourceClosure,...report.evidenceHashes};
const harness = 'web/tools/experiments/profile-multiplayer-hash-v3-v1.mjs';
const currentHashes = {};
for(const [p,h] of Object.entries(bindings)) {
  assert.equal(report.sourceHashesBefore[p],h); assert.equal(sha(bytes(p)),h,p); currentHashes[p]=h;
}
assert.equal(sha(bytes(harness)),report.sourceHashesBefore.harness);
assert.equal(report.sourceHashesBefore.harness,'ec3af041e4e849b287f8a4a5dafc46545a149ccd24709132ce5f86fd05305ea7');
currentHashes[harness]=report.sourceHashesBefore.harness;
assert.deepEqual(outer.sourcesBefore,outer.sourcesAfter); assert.equal(outer.sourcesUnchanged,true);
assert.equal(outer.sourcesBefore.length,11);
for(const {path,sha256} of outer.sourcesBefore) {
  assert.equal(sha(readFileSync(path)),sha256,path);
  const rel=relative(root,path).replaceAll('\\','/'); currentHashes[rel.startsWith('..') ? path : rel]=sha256;
}
assert.equal(outer.runId,stem); assert.equal(outer.exitCode,0); assert.equal(outer.reaped,true);
assert.equal(outer.timedOut,false); assert.equal(outer.killRequestedMs,null); assert.equal(outer.error,null);
assert.equal(outer.heldProcessHandle,true); assert.equal(outer.longJobAdmission,false);
assert.equal(outer.executionCutoffMs,23000); assert.equal(outer.maximumMs,25000);
assert(outer.exitObservedMs<23000 && outer.closedMs<25000 && outer.closedMs>=outer.exitObservedMs);
assert(Number.isSafeInteger(outer.pid)&&outer.pid>0); assert(/^\d{18}$/.test(outer.creationFileTimeUtc));
assert.equal(resolve(outer.summaryPath),resolve(root,paths.summary)); assert.equal(resolve(outer.rawPath),resolve(root,paths.journal));
assert.equal(resolve(report.rawOutput),resolve(root,paths.journal));
const receiptPath='docs/verification/multiplayer-20261022/metrics-loop-v3-fixtures-v2-r1.json';
const originalPath='local_artifacts/multiplayer-20261022/latency/fixtures.json';
const receipt=parse(receiptPath), originals=parse(originalPath);
assert.equal(receipt.status,'PASS_NATIVE_V3_FIXTURES'); assert.equal(receipt.sourcesUnchanged,true);
const enumBody=bytes('web/web前端/GameEngine.js').toString('utf8').match(/export const PointState = Object\.freeze\(\{([\s\S]*?)\}\);/)[1];
const lineStates=Object.fromEntries([...enumBody.matchAll(/([A-Z]+)_LINE:\s*(\d+)/g)].map(m=>[m[1],Number(m[2])]));
assert.equal(Object.keys(lineStates).length,6);
const auditRows=[], aggregate={candidates:0,featureScalarsPerVariant:0,attackProbes:0,nonAttackProbes:0,
  nativeHashCalls:0,nativeHashMs:0,nonAttackNativeHashMs:0,evaluateInclusiveMs:0,
  unmodifiedEnumerationMs:0,instrumentedEnumerationMs:0,nonAttackOtherEdgeReads:0,nonAttackOtherEdgeEntries:0};
const sum=(a,f)=>a.reduce((s,v)=>s+f(v),0);
const approx=(a,b)=>assert(Math.abs(a-b)<1e-7,`${a} differs from ${b}`);
for(let index=0;index<raw.length;index++) {
  const r=raw[index], s=report.rows[index], players=Number(r.id[1]),turn=Number(r.id.split('-t')[1]);
  const fixture=parse(r.fixturePath).find(v=>v.state.turnCount===turn), state=fixture.state;
  const original=originals.find(v=>v.state.playerCount===players && v.state.turnCount===turn);
  assert.equal(sha(bytes(r.fixturePath)),r.fixtureSha256); assert.equal(report.evidenceHashes[r.fixturePath],r.fixtureSha256);
  const ref=receipt.rows.find(v=>v.players===players).rawRef;
  assert.equal(resolve(ref.path),resolve(root,r.fixturePath)); assert.equal(ref.sha256,r.fixtureSha256);
  assert.equal(fixture.provenance,'native-v3-replay-of-frozen-v2-actions');
  assert.equal(fixture.sourceFixtureSha256,report.evidenceHashes[originalPath]);
  assert.equal(fixture.sourceStateSha256,jsonSha(original.state)); assert.deepEqual(fixture.actions,original.actions);
  assert.equal(fixture.actions.length,turn); assert.equal(fixture.actionsSha256,jsonSha(fixture.actions));
  assert.deepEqual(state,{...original.state,rulesVersion:'territory-v3'});
  assert.equal(r.stateSha256,jsonSha(state)); assert.equal(r.actionsSha256,fixture.actionsSha256);
  const p=r.plain,i=r.instrumented,grid=new Map(state.gridEntries),actor=state.currentPlayer;
  assert.deepEqual(p.candidates,i.candidates); assert.deepEqual(p.diagnostics,i.diagnostics);
  assert.equal(new Set(p.candidates.map(c=>c.point.join(','))).size,p.candidates.length);
  for(const c of p.candidates) {assert(c.point.length===2&&c.point.every(Number.isInteger));assert(c.features.length===16&&c.features.every(Number.isFinite));}
  assert.deepEqual(p.probes,[]); assert.equal(p.privateStateRestored,true); assert.equal(i.privateStateRestored,true);
  assert.equal(r.exactCandidatesAndFeatures,true); assert.equal(r.sourceAndPrivateStateRestored,true);
  assert.deepEqual(i.probes.filter(v=>v.legal).map(v=>v.point),i.candidates.map(v=>v.point));
  for(const probe of i.probes) {
    assert.equal(probe.actor,actor);
    const attack=state.activePlayers.some(p=>p!==actor&&grid.get(probe.point.join(','))===lineStates[p]);
    assert.equal(probe.kind,attack?'attack':'nonAttack'); assert.equal(probe.legal,true); assert.equal(probe.reason,null);
  }
  const d=i.diagnostics;
  assert.deepEqual(d,{potentialCandidates:i.probes.length,legalCandidates:i.candidates.length,hashProbes:i.candidates.length,
    superkoRejected:0,sampledLegalPositions:i.candidates.length,nodeEnumerations:1,hashOrderEnumerations:1});
  for(const kind of ['attack','nonAttack']) {
    const b=i.totals[kind], probes=i.probes.filter(v=>v.kind===kind);
    assert.equal(b.probes,probes.length); assert.equal(b.legal,probes.filter(v=>v.legal).length); assert.equal(b.hashCalls,b.legal);
    approx(b.evaluateInclusiveMs,sum(probes,v=>v.evaluateInclusiveMs));
    assert(b.nativeHashMs>=0&&b.nativeHashMs<=b.evaluateInclusiveMs+1e-7);
    assert.deepEqual(Object.keys(b.byPlayer).sort(),b.hashCalls?[...state.activePlayers].sort():[]);
    for(const [player,c] of Object.entries(b.byPlayer)) {
      assert.equal(c.role,player===actor?'actor':'other');assert.equal(c.calls,b.hashCalls);
      assert(Number.isSafeInteger(c.sizeTotal)&&c.sizeTotal>=0);
      if(kind==='nonAttack'&&player!==actor)assert.equal(c.sizeTotal,state.edges[player].length*b.hashCalls);
    }
    for(const role of ['actor','other']) {
      const values=Object.values(b.byPlayer).filter(v=>v.role===role);
      assert.deepEqual(b.edgeReads[role],{calls:sum(values,v=>v.calls),sizeTotal:sum(values,v=>v.sizeTotal)});
      assert.equal(b.edgeReads[role].calls,b.hashCalls*(role==='actor'?1:players-1));
    }
    const blank=p.totals[kind]; assert.equal(blank.probes,0); assert.equal(blank.hashCalls,0);
  }
  const a=i.totals.attack,n=i.totals.nonAttack,hashMs=a.nativeHashMs+n.nativeHashMs;
  const reconstructed={id:r.id,players,turn,stateSha256:r.stateSha256,actionsSha256:r.actionsSha256,
    candidateCount:p.candidates.length,diagnostics:d,totals:i.totals,unmodifiedEnumerationMs:p.elapsedMs,instrumentedEnumerationMs:i.elapsedMs,
    potentialRepeatedNonAttackOtherEdgeReads:n.edgeReads.other.calls,potentialRepeatedNonAttackOtherEdgeEntries:n.edgeReads.other.sizeTotal,
    exactCandidatesAndFeatures:true,sourceAndPrivateStateRestored:true};
  assert.deepEqual(s,reconstructed);
  auditRows.push({id:r.id,candidates:p.candidates.length,candidatesAndFeaturesSha256:jsonSha(p.candidates),
    attackProbes:a.probes,nonAttackProbes:n.probes,nativeHashMs:hashMs,nonAttackNativeHashMs:n.nativeHashMs,
    instrumentedEnumerationMs:i.elapsedMs,unmodifiedEnumerationMs:p.elapsedMs,
    nativeHashShareOfInstrumentedEnumerationPct:100*hashMs/i.elapsedMs,
    nonAttackOtherEdgeReads:n.edgeReads.other.calls,nonAttackOtherEdgeEntries:n.edgeReads.other.sizeTotal});
  aggregate.candidates+=p.candidates.length;aggregate.featureScalarsPerVariant+=16*p.candidates.length;
  aggregate.attackProbes+=a.probes;aggregate.nonAttackProbes+=n.probes;aggregate.nativeHashCalls+=a.hashCalls+n.hashCalls;
  aggregate.nativeHashMs+=hashMs;aggregate.nonAttackNativeHashMs+=n.nativeHashMs;
  aggregate.evaluateInclusiveMs+=a.evaluateInclusiveMs+n.evaluateInclusiveMs;
  aggregate.unmodifiedEnumerationMs+=p.elapsedMs;aggregate.instrumentedEnumerationMs+=i.elapsedMs;
  aggregate.nonAttackOtherEdgeReads+=n.edgeReads.other.calls;aggregate.nonAttackOtherEdgeEntries+=n.edgeReads.other.sizeTotal;
}
aggregate.nativeHashShareOfInstrumentedEnumerationPct=100*aggregate.nativeHashMs/aggregate.instrumentedEnumerationMs;
aggregate.nonAttackHashShareOfInstrumentedEnumerationPct=100*aggregate.nonAttackNativeHashMs/aggregate.instrumentedEnumerationMs;
for(const {path,sha256} of Object.values(inputs)) assert.equal(sha(bytes(path)),sha256);
for(const [p,h] of Object.entries(currentHashes)) assert.equal(sha(bytes(p)),h,p);
const audit={schema:'lifeline-multiplayer-hash-v3-record-audit-v1',status:'PASS_RECORD_AUDIT_8_OF_8',
  verification:{method:'Record-only Node.js audit; no game/search/runtime modules imported; no replay, enumeration, training or benchmark executed.',
    command:[process.execPath,fileURLToPath(import.meta.url)],scriptSha256:sha(readFileSync(fileURLToPath(import.meta.url)))},
  evidence:inputs,checks:{fixedCaseOrderAndUniqueJournalRows:true,summaryExactlyReconstructedFromJournal:true,
    candidatesOrderAndAllFinite16FeaturesExactAcrossVariants:true,attackClassificationRecomputedFromFrozenGrid:true,
    probeAndPerPlayerRoleCountsRecomputed:true,nonAttackOtherEdgeEntriesMatchFrozenEdgeSizes:true,
    evaluateInclusiveTimesSummedFromProbeRows:true,historicalFixtureProvenanceRehashedSeparately:true,
    currentSourcesAndEvidenceMatchBeforeAfterAndAuditRead:true,restorationAssertionsRecordedInSuccessfulHarness:true},
  aggregate,rows:auditRows,currentHashes,
  outer:{pid:outer.pid,creationFileTimeUtc:outer.creationFileTimeUtc,heldProcessHandle:outer.heldProcessHandle,
    exitCode:outer.exitCode,reaped:outer.reaped,timedOut:outer.timedOut,exitObservedMs:outer.exitObservedMs,
    closedMs:outer.closedMs,executionCutoffMs:outer.executionCutoffMs,maximumMs:outer.maximumMs,longJobAdmission:false},
  limits:['Plain then instrumented is one ordered observation per state, not a randomized or repeated speed comparison; no optimization was tested.',
    'Native hash timings exclude the outer feature reader but include _getEdges counter overhead. They cover board serialization, all edge lists and other hash fields, not opponent-edge work alone.',
    'Opponent-edge removable time/fraction and optimization speedup were not measured; read or entry counts cannot establish either.',
    'Native hash per-call timings and post-probe edge snapshots are absent from the journal: nativeHashMs and attacking edge-size totals are cross-checked as recorded aggregates, not independently re-timed/replayed.',
    'Restoration is backed by the successful harness assertions and the static review; this audit does not rerun engine state restoration.',
    'The 25-second outer value is a final acceptance boundary, not preemptive protection against blocked synchronous parent I/O. This run exited and was reaped within it.',
    'Eight frozen size15 V3 states at turns96/128, with no rejected candidates in this run; no complete-game, browser, strength, universal-subsecond or long-job admission claim.']};
writeFileSync(output,JSON.stringify(audit,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({output,bytes:readFileSync(output).length,sha256:sha(readFileSync(output)),status:audit.status,aggregate}));
