import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const manifestURL = new URL('./hard-probe-nodes-v1.manifest.json', import.meta.url);
const fixtureURL = new URL('../../../local_artifacts/multiplayer-20261022/latency/fixtures.json', import.meta.url);
const fixtureSha = '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e';
const hashes = async manifest => Object.fromEntries(await Promise.all(Object.keys(manifest.sourceHashes)
  .map(async name => [name, sha(await readFile(new URL(name, import.meta.url)))])));
const stable = v => JSON.stringify(v, (_, x) => typeof x === 'number' && !Number.isFinite(x) ? String(x) : x);
async function verify() {
  const [{ GameEngine }, { saveState, restoreState }, native, cached, { installSearchLineGeometryCache },
    { MultiplayerRolloutAI: Original }, { MultiplayerRolloutAI: Candidate }] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'), import('../../web前端/MultiplayerSearch.js'),
    import('./MultiplayerProbeNodesSearch.generated.mjs'), import('./SearchLineGeometryCacheV1.mjs'),
    import('./MultiplayerHardLineGeometryRollout.generated.mjs'), import('./MultiplayerHardProbeNodesRollout.generated.mjs'),
  ]);
  const record = (name, details = {}) => parentPort.postMessage({ kind: 'CASE', row: { name, pass: true, ...details } });
  const create = (players, size = 5) => {
    const e = new GameEngine({ playerCount: players, gridSize: size, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
    e._isReplayingBatch = true; return e;
  };
  const state = e => ({ saved: saveState(e), keys: Object.keys(e), refs: Object.entries(e) });
  const unchanged = (e, before) => {
    assert.deepEqual(saveState(e), before.saved); assert.deepEqual(Object.keys(e), before.keys);
    for (const [k,v] of before.refs) assert.equal(e[k],v,`Caller reference ${k}`);
  };
  for (const players of [3,4,5,6]) {
    const e = create(players), original = e.getLinePoints, cache = installSearchLineGeometryCache(e, { maximumEntries: 32 });
    let pairs = 0;
    for (const a of e.validPositions) for (const b of e.validPositions) {
      const expected = original.call(e,a,b), first = e.getLinePoints(a,b), reverse = e.getLinePoints(b,a);
      assert.deepEqual(first,expected); assert.deepEqual(reverse,expected); assert.equal(first,reverse);
      assert(Object.isFrozen(first) && first.every(Object.isFrozen)); pairs++;
    }
    assert(cache.size <= 32 && cache.stats.evictions > 0 && cache.stats.hits > 0);
    record(`p${players}-all-small-board-lines-native-identical`, { pairs, ...cache.stats });
    const large = create(players,15), originalLarge = large.getLinePoints;
    installSearchLineGeometryCache(large);
    for (let i=0;i<2000;i++) {
      const a=large.validPositions[(i*37)%large.validPositions.length], b=large.validPositions[(i*71+13)%large.validPositions.length];
      assert.deepEqual(large.getLinePoints(a,b),originalLarge.call(large,a,b));
    }
    record(`p${players}-large-board-line-values-identical`, { pairs: 2000 });
  }
  const invalid = create(4); installSearchLineGeometryCache(invalid); invalid.gridSize++;
  assert.throws(()=>invalid.getLinePoints([0,0],[1,0]),/geometry changed/);
  const overridden = create(4); overridden.getLinePoints=()=>[];
  assert.throws(()=>installSearchLineGeometryCache(overridden),/native geometry/);
  record('changed-geometry-and-nonnative-method-rejected');
  const fixtureBytes=await readFile(fixtureURL); assert.equal(sha(fixtureBytes),fixtureSha);
  const fixtures=JSON.parse(fixtureBytes).filter(f=>(f.state?.turnCount??f.actions?.length)===128);
  assert.equal(fixtures.length,4);
  for(const fixture of fixtures) {
    assert(Array.isArray(fixture.actions),'This replay diagnostic requires the original action prefixes');
    const a=new GameEngine({...(fixture.settings ?? fixture.state),deferTerritoryUpdates:true}),b=new GameEngine({...(fixture.settings ?? fixture.state),deferTerritoryUpdates:true});
    a._isReplayingBatch=b._isReplayingBatch=true; const cache=installSearchLineGeometryCache(b);
    let attacks=0;
    for(const point of fixture.actions) {
      if(point!==null&&a._getOpponents(a.currentPlayer).some(p=>a._getState(point)===a._getPlayerStates(p).line)) attacks++;
      const ra=point===null?a.skipTurn():a.playMove(point),rb=point===null?b.skipTurn():b.playMove(point);
      assert.equal(rb.success,ra.success);assert(ra.success);assert.deepEqual(saveState(b),saveState(a));
    }
    assert(attacks>0,'Replay must include actual attacks');
    const before=state(a),expected=native.fastPolicyCandidates(a),actual=cached.fastPolicyCandidates(a);
    assert.deepEqual(actual,expected);unchanged(a,before);
    const indexed=cached.isolatedSearchEngine(a),indexedBefore=saveState(indexed);let nodeChecks=0;
    cached.visitPolicyCandidates(indexed,indexed.currentPlayer,()=>{}, {featureReader:(e,p,point,before,previous)=>{
      for(const who of e.activePlayers) {
        assert.deepEqual(e._getPlayerNodes(who),GameEngine.prototype._getPlayerNodes.call(e,who));nodeChecks++;
      }
      return native.multiplayerMoveFeatures(e,p,point,before,native.multiplayerMetrics(e),previous);
    }});
    assert(nodeChecks>0);assert.equal(indexed._getPlayerNodes,GameEngine.prototype._getPlayerNodes);
    assert.deepEqual(saveState(indexed),indexedBefore);
    const injected=new Error('injected feature-reader failure');
    assert.throws(()=>cached.visitPolicyCandidates(indexed,indexed.currentPlayer,()=>{}, {featureReader:()=>{throw injected;}}),e=>e===injected);
    assert.equal(indexed._getPlayerNodes,GameEngine.prototype._getPlayerNodes);assert.deepEqual(saveState(indexed),indexedBefore);
    record('p'+a.playerCount+'-every-native-probe-node-list-and-exception-restore',{nodeChecks});
    const copy=native.isolatedSearchEngine(a),point=expected[0].point,oldHistory=new Set(copy.historyHashes);
    assert(copy.playMove(point).success);
    const appended=[...copy.historyHashes].filter(h=>!oldHistory.has(h));assert.equal(appended.length,1);
    a.historyHashes.add(appended[0]);
    assert(!cached.isolatedSearchEngine(a)._evaluateMove(point,a.currentPlayer).legal);
    assert.deepEqual(cached.fastPolicyCandidates(a),native.fastPolicyCandidates(a));
    record(`p${a.playerCount}-late-replay-features-and-superko-identical`, { actions: fixture.actions.length,
      attacks,candidates:actual.length,geometry:cache.stats });
  }
  const work = stats => Object.fromEntries(['policyCandidates','simulatedActions','terminalLeaves','evaluatedLeaves',
    'completedPhases','legalRoots','completedRootComparisons','anytimePhases','decisionSource','selectedEvaluation',
    'usedFallback','acceptedPartialImprovements'].map(k=>[k,stats[k]]));
  for(const players of [3,4,5,6]) {
    const a=create(players);
    for(let i=0;i<2;i++)assert(a.playMove(a.getLegalMoves()[0].point).success);
    const before=state(a),spec=JSON.parse(await readFile(new URL(players===3?
      '../../web前端/assets/research-ai/three-player-policy-v1.json':'../../web前端/assets/research-ai/hex-player-policy-v1.json',import.meta.url)));
    const options={basePolicy:spec,responsePolicies:[spec],timeMs:Infinity,nodeBudget:2000,
      rolloutPlies:[12,24],publishCompletedComparisons:true,traceComparisons:true};
    const old=new Original(options),next=new Candidate(options);
    assert.equal(stable(next.getTopMoves(a,a.currentPlayer,5)),stable(old.getTopMoves(a,a.currentPlayer,5)));
    assert.equal(stable(work(next.lastSearch)),stable(work(old.lastSearch)));
    assert(next.lastSearch.completedRootComparisons>0);unchanged(a,before);
    const terminalA=native.isolatedSearchEngine(a),terminalB=cached.isolatedSearchEngine(a);
    for(let i=0;i<players&&!terminalA.gameOver;i++) {
      assert(terminalA.skipTurn().success);assert(terminalB.skipTurn().success);
      assert.deepEqual(saveState(terminalA),saveState(terminalB));
    }
    assert(terminalA.gameOver);terminalA._updateTerritories();terminalB._updateTerritories();
    assert.deepEqual(terminalB.cachedTerritories,terminalA.cachedTerritories);
    record(`p${players}-fixed-work-and-terminal-scores-identical`,{comparisons:next.lastSearch.completedRootComparisons});
  }
}
if(!isMainThread) {
  try { await verify();parentPort.postMessage({kind:'COMPLETE'}); }
  catch(e) { parentPort.postMessage({kind:'FAILURE',error:{message:e.message,stack:e.stack}}); }
} else {
  const output=resolve(process.argv[2]??'');assert(process.argv[2]&&!existsSync(output),'Fresh output required');
  const bytes=await readFile(manifestURL),manifest=JSON.parse(bytes),inputs=await hashes(manifest);
  assert.deepEqual(inputs,manifest.sourceHashes);
  const started=performance.now(),rows=[],worker=new Worker(new URL(import.meta.url));let error=null;
  try { await new Promise((yes,no)=>{
    const timer=setTimeout(()=>no(new Error('45-second verifier budget')),45000);
    worker.on('message',v=>{if(v.kind==='CASE')rows.push(v.row);else{clearTimeout(timer);v.kind==='COMPLETE'?yes():no(new Error(JSON.stringify(v.error)));}});
    worker.once('error',e=>{clearTimeout(timer);no(e);});
    worker.once('exit',code=>{if(code){clearTimeout(timer);no(new Error(`Worker exited ${code}`));}});
  }); } catch(e) { error=e.message; } finally { await worker.terminate(); }
  const unchanged=stable(await hashes(manifest))===stable(inputs);
  const report={schema:'lifeline-hard-probe-nodes-correctness-v1',status:!error&&unchanged?'PASS_ISOLATED_PROBE_NODES':'FAIL_ISOLATED_PROBE_NODES',
    command:[process.execPath,...process.argv.slice(1)],manifestSha256:sha(bytes),sourceHashes:inputs,sourceHashesUnchanged:unchanged,
    fixtureSha256:fixtureSha,harnessSha256:sha(await readFile(new URL(import.meta.url))),workerTerminated:true,elapsedMs:performance.now()-started,rows,error,
    predecessorHarnessSha256:'101a03ead164e269d839d1eab5be1ebc2be598ffcb2634c97aa62f9fe2488135',limits:['Scoped node-index plus inherited geometry correctness only; no speed, strength, browser or promotion claim.']};
  await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({status:report.status,checks:rows.length,elapsedMs:report.elapsedMs,error}));
  if(error||!unchanged)process.exitCode=1;
}
