// Record-only audit. Never imports generated game/search modules or reruns a case.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const args = process.argv.slice(2); assert(args.length === 0 || (args.length === 1 && args[0] === '--check'));
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const stem = 'opponent-edge-json-v1-r1', doc = 'docs/verification/multiplayer-20261022/';
const paths = { summary: doc + stem + '.json', outer: doc + stem + '-outer.json',
  journal: 'local_artifacts/multiplayer-20261023/' + stem + '/cases.ndjson',
  preflight: doc + 'opponent-edge-json-v1-preflight-rejection.json' };
const output = resolve(ROOT, doc + stem + '-audit.json'), checkedHashes = new Map();
const read = p => readFileSync(resolve(ROOT, p));
const sha = b => createHash('sha256').update(b).digest('hex'), jsonSha = v => sha(JSON.stringify(v));
function bind(p, expected) { const b = read(p), h = sha(b); if (expected) assert.equal(h, expected, p); checkedHashes.set(resolve(ROOT,p), h); return { path:p, bytes:b.length, sha256:h }; }
const evidence = Object.fromEntries(Object.entries(paths).map(([k,p]) => [k,bind(p)]));
const parse = p => JSON.parse(read(p)), s = parse(paths.summary), o = parse(paths.outer), rejected = parse(paths.preflight);
const journalText = read(paths.journal).toString('utf8'); assert(journalText.endsWith('\n'));
const rows = journalText.trimEnd().split('\n').map(JSON.parse), units = rows.slice(0,29), complete = rows[29], rawPairs = rows.slice(30);
assert.equal(rows.length,54); assert.equal(s.status,'PASS_FINITE_SCREEN'); assert.equal(s.failure,null);
assert.equal(s.identity,stem); assert.equal(s.completedPairs,24); assert.equal(s.expectedPairs,24);
assert.equal(s.expectedCorrectnessUnits,29); assert.equal(s.correctnessPassed,true); assert.equal(s.maximumMs,20000); assert(s.elapsedMs<20000);
for(const field of ['productionAdmitted','fullHardVerified','strengthVerified']) assert.equal(s[field],false);
assert.deepEqual(s.sourceHashesBefore,s.sourceHashesAfter); assert.equal(s.sourceAndEvidenceHashesUnchanged,true);
for(const [p,h] of Object.entries(s.sourceHashesBefore)) bind(p,h);
assert.deepEqual(o.sourcesBefore,o.sourcesAfter); assert.equal(o.sourcesUnchanged,true);
for(const {path,sha256} of o.sourcesBefore) bind(path,sha256);
assert.equal(Object.keys(s.generatedHashes).length,10);
for(const [p,h] of Object.entries(s.generatedHashes)) bind(p,h);
// This source-bound module is a string-only generator; it does not import/run engines.
const patchPath='web/tools/experiments/opponent-edge-json-v1-patch.mjs';
const {ORIGINALS,deriveModules}=await import(pathToFileURL(resolve(ROOT,patchPath)));
const derived=deriveModules(Object.fromEntries(Object.keys(ORIGINALS).map(n=>[n,read('web/web前端/'+n)])));
const generated = {};
for(const side of ['baseline','candidate']) for(const [name,text] of Object.entries(derived[side])) {
  const p=resolve(ROOT,'local_artifacts/multiplayer-20261023/'+stem+'/modules',side,name);
  assert.equal(read(p).toString('utf8'),text); assert.equal(s.generatedHashes[p],sha(text));
  generated[side+'/'+name]=sha(text);
  for(const match of text.matchAll(/\bfrom\s+["']([^"']+)["']/g)) {
    const spec=match[1].split('?')[0]; assert(spec.startsWith('./')); assert(Object.hasOwn(derived[side],spec.slice(2)),spec);
  }
}
assert.equal(rejected.status,'REJECTED_BEFORE_DISPATCH');
for(const field of ['controlledNodeStarts','generatedModules','correctnessUnits','pairs']) assert.equal(rejected[field],0);
assert.equal(rejected.runDirectoryExistedAfter,false); assert.equal(rejected.constantFormattingWasNotTheDifferenceBetweenTheseHashes,true);
bind(rejected.oldWrapper,rejected.oldWrapperSha256); bind(rejected.newWrapper,rejected.newWrapperSha256);
bind(rejected.priorCheckerReconstruction.path,rejected.expectedCheckerSha256);
const checker='web/tools/experiments/screen-opponent-edge-json-v1.mjs'; bind(checker,rejected.observedCheckerSha256);
const rebuilt=read(checker).toString('utf8')
  .replace(/^      const disabledAt = trace\.guards\.indexOf\('original'\);.*\r?\n/m,'')
  .replace(/^      assert\(trace\.guards\.slice\(disabledAt\).*\r?\n/m,'')
  .replace('assert.equal(units.length, 29); correctnessPassed = true;','correctnessPassed = true;')
  .replace('completedPairs: pairs.length, expectedCorrectnessUnits: 29, correctnessPassed','completedPairs: pairs.length, correctnessPassed');
assert.equal(sha(rebuilt),rejected.expectedCheckerSha256);
assert.equal(read(rejected.priorCheckerReconstruction.path).toString('utf8'),rebuilt);
assert.equal(read(rejected.newWrapper).toString('utf8').replace(rejected.observedCheckerSha256,rejected.expectedCheckerSha256),read(rejected.oldWrapper).toString('utf8'));
assert.equal(o.runId,stem); assert.equal(o.exitCode,0); assert.equal(o.reaped,true); assert.equal(o.timedOut,false);
assert.equal(o.error,null); assert.equal(o.killRequestedMs,null); assert.equal(o.heldProcessHandle,true); assert.equal(o.longJobAdmission,false);
assert.equal(o.executionCutoffMs,23000); assert.equal(o.maximumMs,25000); assert(o.exitObservedMs<23000 && o.closedMs<25000 && o.closedMs>=o.exitObservedMs);
assert(Number.isInteger(o.pid)&&o.pid>0); assert(/^\d{18}$/.test(o.creationFileTimeUtc));
assert.equal(resolve(o.summaryPath),resolve(ROOT,paths.summary)); assert.equal(resolve(o.rawPath),resolve(ROOT,paths.journal));
const ids=[3,4,5,6].flatMap(p=>[96,128].map(t=>`p${p}-s15-t${t}`));
const contracts=['same-size-visit','different-size-before','order-change','set-replacement','custom-evaluate','custom-hash','custom-get-edges',
  'nested-feature-hash','before-candidate-hash','wrong-receiver','wrong-order','double-hash','feature-throws','visit-throws','own-native-descriptor'];
assert.deepEqual(units.map(r=>r.name),[...ids.map(id=>'native-'+id),'native-hash-format-variants',...contracts.map(c=>'synthetic-'+c),
  ...['iterator','has','size','nonstring'].map(c=>'custom-set-'+c),'native-superko-rejection']);
assert.equal(new Set(units.map(r=>r.name)).size,29); const guards=new Set(),events=new Set(), correctness=[];
let outputCandidates=0,hashDigests=0,nativeCandidates=0,nativeHits=0,formatVariants=0;
function candidatesEqual(b,c) { assert.deepEqual(b,c); for(const x of b) { assert(x.point.length===2&&x.point.every(Number.isInteger)); assert(x.features.length===16&&x.features.every(Number.isFinite)); } }
for(const u of units) {
  assert.equal(u.status,'PASS'); const {baseline:b,candidate:c,variants,...compact}=u;
  assert.deepEqual(compact,s.correctnessUnits[correctness.length]);
  if(variants) {
    assert.equal(variants.length,16);assert.equal(u.variantCount,16);formatVariants=16;
    const expected=['territory-v2','territory-v3'].flatMap(r=>['<undefined>','BLACK'].flatMap(n=>[false,true].flatMap(v=>[false,true].map(q=>JSON.stringify([r,n,v,q])))));
    assert.deepEqual(variants.map(v=>JSON.stringify([v.rules,v.next,v.reverse,v.resign])),expected);
    for(const v of variants) assert.equal(v.candidate,v.baseline);
    correctness.push({name:u.name,variants:16}); continue;
  }
  const trace=c.trace; for(const g of trace.guards??[]) guards.add(g); for(const e of trace.cacheEvents??[])events.add(e);
  assert.equal(trace.hits,trace.cacheEvents.filter(e=>e==='cache-hit').length);
  assert.equal(trace.builds,trace.cacheEvents.filter(e=>e==='cache-built').length);
  assert.equal(trace.invalidations,trace.cacheEvents.filter(e=>e.startsWith('disabled-')).length);
  if(u.kind==='synthetic-custom-set') {
    assert.equal(c.hash,b.hash);assert.equal(c.calls,b.calls);
    assert.equal(c.calls,u.contract==='iterator'?1:0);
    assert.deepEqual(trace.cacheEvents,[u.contract==='nonstring'?'disabled-nonstring-edge':'disabled-custom-set']);
    correctness.push({name:u.name,accessorCalls:c.calls,fallback:trace.cacheEvents[0]});continue;
  }
  candidatesEqual(b.candidates,c.candidates); outputCandidates+=c.candidates.length;hashDigests+=c.hashes.length;
  for(const key of ['hashes','diagnostics','error','after','before','sideEffects'])assert.deepEqual(c[key],b[key],u.name+'/'+key);
  assert.deepEqual(trace.hashes,c.hashes); assert.equal(trace.guards.length,c.hashes.length);
  for(const h of c.hashes) assert(/^[a-f0-9]{64}$/.test(h));
  for(const v of [b,c]) {assert.equal(v.sourceUnchanged,true);assert.equal(v.descriptorRestored,true);}
  if(u.kind==='native-fixture') {
    const [,ps,turns]=u.name.match(/^native-p(\d)-s15-t(\d+)$/),p=Number(ps),turn=Number(turns);
    const f=parse(`local_artifacts/multiplayer-20261023/metrics-loop-v3-fixtures-v2-r1/p${p}-native-v3-complete-prefix-replay.json`).find(x=>x.state.turnCount===turn);
    assert.equal(u.stateSha256,jsonSha(f.state));assert.equal(u.actionsSha256,jsonSha(f.actions));
    assert.equal(u.candidateCount,c.candidates.length);assert.equal(u.hashCount,c.hashes.length);assert.equal(u.hits,trace.hits);
    assert.equal(c.before,c.after);assert.equal(c.error,null);assert.equal(c.diagnostics.superkoRejected,0);
    assert.equal(trace.invalidations,0);assert.equal(c.hashes.length,c.candidates.length);
    const count=trace.guards.filter(g=>g==='reuse').length;
    assert.equal(trace.hits,Math.max(0,count-1));assert.equal(trace.builds,count?1:0);
    nativeCandidates+=c.candidates.length;nativeHits+=trace.hits;
  }
  if(['same-size-visit','different-size-before','order-change','custom-evaluate'].includes(u.contract)) {
    assert(trace.hits>=1);assert.equal(trace.invalidations,1);assert.equal(trace.builds,1);
    const at=trace.guards.indexOf('original');assert(at>=2);assert(trace.guards.slice(at).every(g=>g==='original'));
    assert.notEqual(b.hashes[2],b.hashes[0]);assert(c.sideEffects.mutations>0);
  }
  if(u.contract==='set-replacement') {assert(trace.hits>=2);assert.equal(trace.invalidations,0);assert(c.sideEffects.mutations>0);}
  if(['custom-hash','custom-get-edges'].includes(u.contract)) {assert(c.sideEffects.customCalls>0);assert(trace.guards.every(g=>g==='original'));}
  if(['nested-feature-hash','before-candidate-hash'].includes(u.contract))assert(c.sideEffects.nested.length>0);
  if(['wrong-receiver','wrong-order','double-hash','feature-throws','visit-throws'].includes(u.contract)) {assert(c.error);assert.equal(c.before,c.after);}
  if(u.name==='native-superko-rejection') {assert(c.diagnostics.superkoRejected>0);assert(!c.candidates.some(x=>JSON.stringify(x.point)===JSON.stringify(u.rejectedPoint)));}
  correctness.push({name:u.name,candidates:c.candidates.length,hashDigests:c.hashes.length,hits:trace.hits,invalidations:trace.invalidations,
    outputSha256:jsonSha(c.candidates),hashSequenceSha256:jsonSha(c.hashes),exception:c.error?.message??null});
}
assert.equal(complete.phase,'correctness-complete');assert.equal(complete.units,29);
assert.deepEqual([...guards],complete.guards);assert.deepEqual([...events],complete.cacheEvents);
assert.deepEqual(s.coverage,{guards:[...guards],cacheEvents:[...events]});
const pairs=[];let timedCandidates=0;
for(const [index,r] of rawPairs.entries()) {
  assert.equal(r.phase,'timing');const {phase,baseline:b,candidate:c,...p}=r;
  assert.equal(p.pairIndex,index);assert.equal(p.id,ids[Math.floor(index/3)]);assert.equal(p.repeat,index%3);
  assert.deepEqual(p.order,index%2?['candidate','baseline']:['baseline','candidate']);
  assert.equal(p.players,Number(p.id[1]));assert.equal(p.turn,Number(p.id.split('-t')[1]));
  assert.equal(p.baselineMs,b.elapsedMs);assert.equal(p.candidateMs,c.elapsedMs);assert(b.elapsedMs>0&&c.elapsedMs>0);
  assert.equal(p.ratio,b.elapsedMs/c.elapsedMs);assert.equal(p.savedMs,b.elapsedMs-c.elapsedMs);
  candidatesEqual(b.candidates,c.candidates);assert.deepEqual(b.diagnostics,c.diagnostics);
  const original=units.find(u=>u.name==='native-'+p.id).baseline;
  assert.deepEqual(b.candidates,original.candidates);assert.deepEqual(b.diagnostics,original.diagnostics);
  assert.equal(p.candidateCount,b.candidates.length);assert.deepEqual(p,s.pairs[index]);pairs.push(p);timedCandidates+=p.candidateCount;
}
assert.equal(pairs.length,24);
const median=a=>{a=[...a].sort((x,y)=>x-y);return(a[(a.length-1)>>1]+a[a.length>>1])/2;};
const group=a=>({count:a.length,medianRatio:median(a.map(p=>p.ratio)),medianSavedMs:median(a.map(p=>p.savedMs)),
  medianBaselineMs:median(a.map(p=>p.baselineMs)),medianCandidateMs:median(a.map(p=>p.candidateMs)),orders:a.map(p=>p.order.join('/'))});
const overall=group(pairs),byPlayer=Object.fromEntries([3,4,5,6].map(p=>[p,group(pairs.filter(x=>x.players===p))]));
const cells=Object.fromEntries(ids.map(id=>[id,group(pairs.filter(p=>p.id===id))]));
assert.deepEqual(overall,s.overall);assert.deepEqual(byPlayer,s.byPlayer);assert.deepEqual(cells,s.cells);
const byOrder=Object.fromEntries(['baseline','candidate'].map(first=>[first+'First',group(pairs.filter(p=>p.order[0]===first))]));
for(const g of Object.values(byOrder))assert.equal(g.count,12);
const gate=overall.medianRatio>=1.05&&Object.values(byPlayer).every(g=>g.medianRatio>=1);
assert.deepEqual(s.gate,{overallMedianRatioAtLeast:1.05,eachPlayerPooledMedianAtLeast:1,gatePassed:gate});assert.equal(gate,true);
const stripOrders=g=>{const{orders,...x}=g;return{...x,baselineFirst:orders.filter(o=>o==='baseline/candidate').length,candidateFirst:orders.filter(o=>o==='candidate/baseline').length};};
const self=bind(fileURLToPath(import.meta.url));for(const[p,h]of checkedHashes)assert.equal(sha(read(p)),h,p);
const audit={schema:'lifeline-opponent-edge-json-v1-record-audit-v1',status:'PASS_RECORD_AUDIT',
  method:'Read existing records, hash sources and reproduce generated source strings only; no engine/search module imported, no case or timing rerun.',
  verification:{script:relative(ROOT,self.path).replaceAll('\\','/'),sha256:self.sha256,command:[process.execPath,fileURLToPath(import.meta.url),'--check']},
  evidence,counts:{journalRows:54,correctnessUnits:29,formatVariants,completeMarker:1,pairs:24,nativeCandidatesPerSide:nativeCandidates,nativeCacheHits:nativeHits,
    allCorrectnessCandidatesPerSide:outputCandidates,correctnessHashDigestsPerSide:hashDigests,timedCandidatesPerSide:timedCandidates,timedFeatureScalarsPerSide:16*timedCandidates},
  gatePassed:gate,overall:stripOrders(overall),byPlayer:Object.fromEntries(Object.entries(byPlayer).map(([k,v])=>[k,stripOrders(v)])),
  byOrder:Object.fromEntries(Object.entries(byOrder).map(([k,v])=>[k,stripOrders(v)])),cells:Object.fromEntries(Object.entries(cells).map(([k,v])=>[k,stripOrders(v)])),
  slowerPairs:pairs.filter(p=>p.ratio<1).length,slowerCells:ids.filter(id=>cells[id].medianRatio<1),
  pairs:pairs.map(({pairIndex,id,repeat,order,baselineMs,candidateMs,ratio,savedMs,candidateCount})=>({pairIndex,id,repeat,order:order.join('/'),baselineMs,candidateMs,ratio,savedMs,candidateCount})),
  correctness,coverage:{guards:[...guards],cacheEvents:[...events]},generatedHashes:generated,
  sourcesVerified:{checkerSourceBindings:Object.keys(s.sourceHashesBefore).length,parentSourceBindings:o.sourcesBefore.length,generatedModules:10,allMatchedBeforeAfterAndAuditRead:true},
  preflight:{status:rejected.status,controlledNodeStarts:0,completedUnits:0,pairs:0,prior39dfReconstructedExactly:true,newWrapperOnlyChangesExpectedHash:true,
    oldCheckerSha256:rejected.expectedCheckerSha256,executedCheckerSha256:rejected.observedCheckerSha256},
  outer:{pid:o.pid,creationFileTimeUtc:o.creationFileTimeUtc,heldProcessHandle:o.heldProcessHandle,exitCode:o.exitCode,reaped:o.reaped,timedOut:o.timedOut,
    exitObservedMs:o.exitObservedMs,closedMs:o.closedMs,executionCutoffMs:o.executionCutoffMs,maximumMs:o.maximumMs,longJobAdmission:false},
  limits:['Gate uses the median of the 24 paired ratios, not the ratio of separate medians. Three of eight cell medians and nine individual pairs regress.',
    'Three fixed pairs per cell, ordered AB/BA globally; correctness had already exercised both runtimes. No extra warmup, repetition, discarded pair or changed gate is inferred.',
    'Raw correctness rows store per-hash SHA256 for most probes; full-string equality and descriptor/source-state restoration were assertions in the successful source-bound harness, not independently rerun here.',
    'Custom evaluation/callback cases test hash contracts on synthetic states; they do not demonstrate improved game strategy.',
    'Preflight rejection was before run directory/Node creation; the reconstruction is verified source evidence, not a contemporaneously captured old file.',
    'The parent reports one child exited and reaped within the 25-second final acceptance boundary. This is not a long-job admission or hard guarantee against blocked parent I/O.',
    'PASS permits separate full-Hard validation only; product was unchanged and full-Hard, browser latency, universal subsecond response and strength are unverified.']};
const serialized=JSON.stringify(audit,null,2)+'\n';
if(args[0]==='--check')assert.equal(read(output).toString('utf8'),serialized);else writeFileSync(output,serialized,{flag:'wx'});
console.log(JSON.stringify({status:audit.status,output,bytes:Buffer.byteLength(serialized),sha256:sha(serialized),gatePassed:gate,
  overall:audit.overall,byOrder:audit.byOrder,slowerPairs:audit.slowerPairs,slowerCells:audit.slowerCells,counts:audit.counts}));
