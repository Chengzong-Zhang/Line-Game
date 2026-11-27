import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
const sha = x => createHash('sha256').update(x).digest('hex');
const manifestURL = new URL('./hard-settled-crawl-v1.manifest.json', import.meta.url);
const fixtureURL = new URL('../../../local_artifacts/multiplayer-20261022/latency/fixtures.json', import.meta.url);
const snapshot = async m => Object.fromEntries(await Promise.all(Object.keys(m.sourceHashes).map(async n => [n, sha(await readFile(new URL(n, import.meta.url)))])));
async function verify() {
  const [{ GameEngine }, { restoreState, saveState }, protocol, parent, candidate] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'), import('../../web前端/AIStateProtocol.js'),
    import('./MultiplayerEdgeGeometrySearch.generated.mjs'), import('./MultiplayerSettledCrawlSearchV1.mjs')]);
  const bytes = await readFile(fixtureURL);
  assert.equal(sha(bytes), '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e');
  const fixtures = JSON.parse(bytes).filter(f => f.state.turnCount === 128); assert.equal(fixtures.length, 4);
  for (const fixture of fixtures) {
    const s = fixture.state, source = new GameEngine({ ...s, deferTerritoryUpdates: true });
    restoreState(source, { ...s, grid: new Map(s.gridEntries), edges: protocol.deserializeEngineEdges(s, source.activePlayers),
      historyHashes: new Set(s.historyHashes), resignedPlayers: new Set(s.resignedPlayers), cachedTerritories: source.cachedTerritories });
    const engine = candidate.isolatedSearchEngine(source), before = saveState(engine), diag = {}, actual = [];
    const descriptors = ['_addNode','_connectAllCrawl'].map(n => [n, Object.getOwnPropertyDescriptor(engine,n)]);
    candidate.visitPolicyCandidates(engine, engine.currentPlayer, c => actual.push(c), { crawlDiagnostics: diag });
    assert.deepEqual(actual, parent.fastPolicyCandidates(source)); assert.deepEqual(saveState(engine), before);
    assert.equal(diag.settled, true); assert(diag.skipped > 0); assert(diag.attacks > 0 && diag.nativeCalls >= diag.attacks);
    for (const [n,d] of descriptors) assert.deepEqual(Object.getOwnPropertyDescriptor(engine,n),d);
    const injected = new Error('before candidate failure');
    assert.throws(() => candidate.visitPolicyCandidates(engine,engine.currentPlayer,()=>{},
      { beforeCandidate: () => { throw injected; } }), e => e === injected);
    assert.deepEqual(saveState(engine),before);
    for (const [n,d] of descriptors) assert.deepEqual(Object.getOwnPropertyDescriptor(engine,n),d);
    // Remove a presently visible nearest-node edge while retaining its board.
    // Native crawl would recreate it; the proof witness must disable skipping.
    const actor = engine.currentPlayer, own = engine._getPlayerStates(actor).node;
    const enemy = new Set(engine._getOpponents(actor).flatMap(p => Object.values(engine._getPlayerStates(p))));
    let missing;
    outer: for(const node of engine._getPlayerNodes(actor)) for(const ray of engine._getCrawlRays(node)) for(const cell of ray){
      const state=engine.grid.get(cell.key); if(enemy.has(state)) break;
      if(state===own){ const edge=engine._edgeKey(node,cell.point); if(engine._getEdges(actor).has(edge)){missing=edge;break outer;} break; }
    }
    assert(missing); engine._getEdges(actor).delete(missing);
    const damagedBefore=saveState(engine), damagedExpected=parent.fastPolicyCandidates(engine), damaged=[], negative={};
    candidate.visitPolicyCandidates(engine,actor,c=>damaged.push(c),{crawlDiagnostics:negative});
    assert.equal(negative.settled,false); assert.equal(negative.skipped,0);
    assert.deepEqual(damaged,damagedExpected); assert.deepEqual(saveState(engine),damagedBefore);
    parentPort.postMessage({kind:'ROW',row:{players:source.playerCount,pass:true,positive:diag,negative,
      positiveCandidates:actual.length,negativeCandidates:damaged.length,exceptionRestored:true}});
  }
}
if (!isMainThread) {
  try { await verify(); parentPort.postMessage({kind:'COMPLETE'}); }
  catch(e){parentPort.postMessage({kind:'FAILURE',error:{message:e.message,stack:e.stack}});}
} else {
  const output=resolve(process.argv[2]??''); assert(process.argv[2]&&!existsSync(output),'Fresh receipt required');
  const mb=await readFile(manifestURL),m=JSON.parse(mb),inputs=await snapshot(m);assert.deepEqual(inputs,m.sourceHashes);
  const rows=[],started=performance.now(),worker=new Worker(new URL(import.meta.url));let error=null;
  try { await new Promise((yes,no)=>{const timer=setTimeout(()=>no(new Error('20 second verification bound')),20000);
    worker.on('message',v=>{if(v.kind==='ROW')rows.push(v.row);else{clearTimeout(timer);v.kind==='COMPLETE'?yes():no(new Error(JSON.stringify(v.error)));}});
    worker.once('error',e=>{clearTimeout(timer);no(e);});worker.once('exit',code=>{if(code){clearTimeout(timer);no(new Error(`Worker exited ${code}`));}});
  });}catch(e){error=e.message;}finally{await worker.terminate();}
  const unchanged=JSON.stringify(await snapshot(m))===JSON.stringify(inputs);
  const report={schema:'lifeline-settled-crawl-witness-v1',status:!error&&unchanged&&rows.length===4?'PASS':'FAIL',
    command:[process.execPath,...process.argv.slice(1)],sourceHashes:inputs,manifestSha256:sha(mb),harnessSha256:sha(await readFile(new URL(import.meta.url))),
    sourceHashesUnchanged:unchanged,rows,error,elapsedMs:performance.now()-started,workerTerminated:true,
    limits:['Supplemental trigger and proof-witness rejection checks, not performance or integration evidence.']};
  await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,rows,elapsedMs:report.elapsedMs,error}));
  if(report.status!=='PASS')process.exitCode=1;
}
