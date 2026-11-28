// Read-only verification of identities, fixed coverage, ordering and arithmetic.
// Does not import any engine/model or repeat inference, legality or timing work.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const [inputName,outputName]=process.argv.slice(2);assert(inputName&&outputName);
const input=resolve(inputName),output=resolve(outputName),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const raw=await readFile(input),r=JSON.parse(raw),hash=async path=>sha(await readFile(path));
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
assert.equal(r.schema,'lifeline-lazy-gnn-paired-timing-v1');assert.equal(r.status,'PASS_LAZY_GNN_PAIRED_TIMING');
assert.equal(r.maximumWallMs,60000);assert(r.elapsedMs>0&&r.elapsedMs<r.maximumWallMs);
assert.equal(r.completedPositions,12);assert.equal(r.expectedPositions,12);assert.equal(r.rows.length,12);
assert.equal(r.warmupPairsPerPosition,1);assert.equal(r.measuredPairsPerPosition,7);
for(const key of ['sourceHashesUnchanged','inputHashesUnchanged','correctnessProofUnchanged'])assert.equal(r[key],true);
for(const [name,expected]of Object.entries(r.sourceHashes))assert.equal(await hash(new URL(name,import.meta.url)),expected);
assert.equal(await hash(r.correctnessRef.path),r.correctnessRef.sha256);
const proof=JSON.parse(await readFile(r.correctnessRef.path,'utf8'));
assert.equal(proof.status,'PASS_LAZY_GNN_ARGMAX_CORRECTNESS');assert.equal(proof.scope,'all');assert.equal(proof.checks,118);
assert.equal(proof.modelAssetSha256,r.modelAssetSha256);assert.deepEqual(proof.pinnedInputs,r.pinnedInputs);
for(const [name,expected]of Object.entries(proof.sourceHashes))assert.equal(r.sourceHashes[name],expected);
const pinned=r.pinnedInputs;
for(const [name,path]of Object.entries({probes:pinned.probesPath,fixtures:pinned.fixturesPath,asset:pinned.assetPath}))
  assert.equal(await hash(path),pinned.hashes[name]);
assert.equal(r.modelAssetSha256,'34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a');
const fixtures=JSON.parse(await readFile(pinned.fixturesPath,'utf8'));assert.equal(fixtures.length,12);
const summaries=[];let fasterPairs=0;
for(const [i,row]of r.rows.entries()){
  const state=fixtures[i].state;
  assert.equal(row.id,`p${state.playerCount}-s${state.gridSize}-turn${state.turnCount}`);
  assert.equal(row.players,state.playerCount);assert.equal(row.size,state.gridSize);assert.equal(row.turn,state.turnCount);
  assert.equal(row.stateSha256,sha(JSON.stringify(state)));
  assert.equal(row.warmupPairs,1);assert.equal(row.measuredPairs,7);assert.equal(row.pairs.length,7);
  for(const [j,pair]of row.pairs.entries()){
    assert.equal(pair.pair,j);assert.deepEqual(pair.order,(i+j)%2?['lazy','original']:['original','lazy']);
    assert(Number.isFinite(pair.originalMs)&&pair.originalMs>0&&Number.isFinite(pair.lazyMs)&&pair.lazyMs>0);
    assert.equal(pair.sameArgmaxAndLogitBits,true);
    for(const name of ['originalNativeProbes','lazyRankedNativeProbes','lazyTotalNativeProbes','originalFullEvaluations'])
      assert(Number.isInteger(pair[name])&&pair[name]>=0);
    assert.equal(pair.lazyTotalNativeProbes,pair.lazyRankedNativeProbes+pair.originalFullEvaluations*pair.originalNativeProbes);
    assert.equal(pair.originalNativeProbes,row.pairs[0].originalNativeProbes);
    assert.deepEqual(pair.selectedPoint,row.pairs[0].selectedPoint);
    if(pair.lazyMs<pair.originalMs)fasterPairs++;
  }
  assert.equal(row.originalMedianMs,median(row.pairs.map(pair=>pair.originalMs)));
  assert.equal(row.lazyMedianMs,median(row.pairs.map(pair=>pair.lazyMs)));
  assert.equal(row.medianRatioOriginalOverLazy,row.originalMedianMs/row.lazyMedianMs);
  summaries.push({id:row.id,originalMedianMs:row.originalMedianMs,lazyMedianMs:row.lazyMedianMs,
    ratioOfMedians:row.medianRatioOriginalOverLazy,fasterPairs:row.pairs.filter(pair=>pair.lazyMs<pair.originalMs).length});
}
assert.equal(new Set(summaries.map(row=>row.id)).size,12);
const ratios=summaries.map(row=>row.ratioOfMedians),report={schema:'lifeline-lazy-gnn-paired-timing-independent-v1',
  status:'PASS_READONLY_PAIRED_TIMING_IDENTITIES_COVERAGE_ARITHMETIC',inputRef:{path:input,sha256:sha(raw)},
  sourceCount:Object.keys(r.sourceHashes).length,inputCount:3,positions:12,measuredPairs:84,fasterPairs,
  ratioOfMediansRange:[Math.min(...ratios),Math.max(...ratios)],summaries,
  repeatedInference:false,repeatedTiming:false,modelOrRuntimeChanged:false,auditorSha256:await hash(fileURLToPath(import.meta.url)),command:process.argv,
  limits:['Independent read-only artifact/protocol/arithmetic audit; per-pair floating-point equality is asserted by the pinned producer and supported by the separate 118-case correctness proof, not rerun here.',
    'Ratios are original median divided by lazy median, not the median of seven individual ratios.',
    'This fixed-state CPU inference timing excludes rollout and browser/Worker startup. It is not a full AI or universal speed/strength result.']};
await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:report.status,positions:12,pairs:84,fasterPairs,ratioOfMediansRange:report.ratioOfMediansRange}));
