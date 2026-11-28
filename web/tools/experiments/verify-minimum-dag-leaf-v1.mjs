// Bounded diagnosis only; original cost evidence is read-only and hash-bound.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadRuntime, restoreEngine, sha, unseal } from '../multiplayer-data-lib.mjs';
import { minimumAreaDagEngineSource } from './MinimumAreaDagShortcut.mjs';

if (!isMainThread) {
  const runtime = await loadRuntime(resolve(workerData.root, 'frozen'));
  const source = await readFile(resolve(workerData.root, 'frozen/GameEngine.js'), 'utf8');
  const generated = minimumAreaDagEngineSource(source);
  const Candidate = (await import(`data:text/javascript;base64,${Buffer.from(generated).toString('base64')}`)).GameEngine;
  if (workerData.sanity) {
    let cases = 0; const statistics = {};
    for (const playerCount of [3, 4, 5, 6]) {
      const options = { gridSize: 9, playerCount, rulesVersion: 'territory-v2', deferTerritoryUpdates: true };
      const a = new runtime.GameEngine(options), b = new Candidate(options); b._minimumDagStatistics = statistics;
      const s = playerCount === 3 ? 2 : 5;
      const ring = [[s+1,s],[s+1,s-1],[s,s-1],[s-1,s],[s-1,s+1],[s,s+1]];
      for (const friends of [[[s,s]],[ring[0],ring[3]]]) for (const enemies of [[],[a.validPositions.at(-1)]]) {
        const opts = { requireClosedRegion: true, initialContour: ring };
        assert.deepEqual(b._computeRawTerritory(friends, ring, enemies, opts), a._computeRawTerritory(friends, ring, enemies, opts)); cases++;
      }
    }
    parentPort.postMessage({ status: 'PASS_SMALL_RAW_TERRITORY_EQUALITY', cases, statistics, sourceSha256: sha(generated) });
  } else {
    const Engine = workerData.variant === 'native' ? runtime.GameEngine : Candidate;
    const record = unseal(JSON.parse(await readFile(workerData.checkpoint, 'utf8'))), state = record.checkpoint.state;
    const plain = restoreEngine(runtime, state); assert.deepEqual(runtime.serializeEngineState(plain), state);
    const engine = new Engine({ ...state, deferTerritoryUpdates: true });
    runtime.restoreState(engine, runtime.saveState(plain)); engine._isReplayingBatch = true;
    assert.deepEqual(runtime.serializeEngineState(engine), state); engine._minimumDagStatistics = {};
    const initial = sha(JSON.stringify(state)), started = performance.now(), sentinel = Symbol('bounded leaf');
    const index = engine._keyToIdx, original = index.get; let lookups = 0, complete = false;
    index.get = function(key) { if ((++lookups & 63) === 0 && performance.now() - started >= 3000) throw sentinel; return original.call(this,key); };
    try { Engine.prototype._updateTerritories.call(engine); complete = true; }
    catch (error) { if (error !== sentinel) throw error; } finally { delete index.get; }
    assert.equal(sha(JSON.stringify(runtime.serializeEngineState(engine))), initial);
    parentPort.postMessage({ variant: workerData.variant, complete, elapsedMs: performance.now() - started, lookups,
      statistics: engine._minimumDagStatistics, sourceSha256: workerData.variant === 'native' ? sha(source) : sha(generated),
      territories: complete ? engine.cachedTerritories : null });
  }
} else {
  const [rootArg, outputArg] = process.argv.slice(2); assert(rootArg && outputArg);
  const root = resolve(rootArg), output = resolve(outputArg);
  const summaryPath = resolve('docs/verification/multiplayer-20261022/fixed-teacher-cost-v1-summary.json');
  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  const protocolPath = resolve(root, 'protocol.json'), protocolRaw = await readFile(protocolPath), protocol = unseal(JSON.parse(protocolRaw));
  assert.equal(sha(protocolRaw), summary.fileHashes['protocol.json']);
  const identity = sha(JSON.stringify(protocol));
  const files = [summaryPath, protocolPath, ...Object.keys(protocol.frozen).map(name => resolve(root, 'frozen', name)),
    new URL(import.meta.url), new URL('./MinimumAreaDagPath.mjs', import.meta.url), new URL('./MinimumAreaDagShortcut.mjs', import.meta.url),
    new URL('./PickAreaTerritory.mjs', import.meta.url), new URL('../multiplayer-data-lib.mjs', import.meta.url)];
  for (const [name, expected] of Object.entries(protocol.frozen)) assert.equal(sha(await readFile(resolve(root, 'frozen', name))), expected);
  const samples = summary.rows.flatMap(row => row.cells.filter(cell => cell.status === 'BUDGET_EXHAUSTED').map(cell => ({
    sampleId: row.sampleId, players: row.players, horizon: cell.horizon, response: cell.response,
    checkpoint: resolve(root, `units/${row.sampleId}/candidate-0-h${cell.horizon}-${cell.response}.checkpoint.json`),
    result: resolve(root, `units/${row.sampleId}/candidate-0-h${cell.horizon}-${cell.response}.json`) })));
  assert.equal(samples.length, 5);
  for (const sample of samples) {
    for (const path of [sample.checkpoint, sample.result]) {
      assert.equal(sha(await readFile(path)), summary.fileHashes[relative(root,path).replaceAll('\\','/')]); files.push(path);
    }
    const cp = unseal(JSON.parse(await readFile(sample.checkpoint))), result = unseal(JSON.parse(await readFile(sample.result)));
    assert.equal(cp.identity, identity); assert.equal(result.identity, identity); assert.equal(result.status, 'BUDGET_EXHAUSTED');
    assert.equal(cp.checkpoint.cellIdentity, sha(JSON.stringify({ teacher: cp.checkpoint.teacherIdentity,
      sourceIdentity: cp.checkpoint.sourceIdentity, point: cp.checkpoint.point, response: sample.response, horizon: sample.horizon })));
    assert.equal(result.checkpointCellIdentity, cp.checkpoint.cellIdentity);
  }
  const sourceHashes = Object.fromEntries(await Promise.all(files.map(async path => [String(path), sha(await readFile(path))])));
  const run = (data, maxMs) => new Promise(resolveResult => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { root, ...data } }); let settled = false;
    const finish = async value => { if (settled) return; settled = true; clearTimeout(timer); await worker.terminate(); resolveResult(value); };
    const timer = setTimeout(() => finish({ status: 'INCOMPLETE_WORKER_DEADLINE', complete: false, ...data }), maxMs);
    worker.once('message', finish); worker.once('error', error => finish({ status: 'FAIL', error: error.stack }));
    worker.once('exit', code => finish({ status: 'FAIL_WORKER_EXIT', code }));
  });
  const sanity = await run({ sanity: true }, 6000); assert.equal(sanity.status, 'PASS_SMALL_RAW_TERRITORY_EQUALITY');
  const rows = [], started = performance.now();
  for (const sample of samples) {
    const pair = [];
    for (const variant of ['native','minimum-dag']) pair.push(await run({ variant, checkpoint: sample.checkpoint }, 3900));
    let exact = false;
    if (pair.every(result => result.complete)) { assert.deepEqual(pair[0].territories, pair[1].territories); exact = true; }
    for (const result of pair) {
      if (result.complete) result.areas = Object.fromEntries(Object.entries(result.territories).map(([player, row]) => [player,row.area]));
      delete result.territories;
    }
    rows.push({ sampleId: sample.sampleId, players: sample.players, horizon: sample.horizon, response: sample.response,
      exactNativeFullTerritoryComparison: exact, pair });
    await writeFile(`${output}.row-${rows.length}.json`, `${JSON.stringify(rows.at(-1))}\n`, { flag:'wx' });
    console.log(JSON.stringify(rows.at(-1)));
  }
  for (const path of files) assert.equal(sha(await readFile(path)), sourceHashes[String(path)]);
  const report = { status: 'COMPLETE_BOUNDED_MINIMUM_DAG_LEAF_DIAGNOSTIC', command: process.argv, sourceHashes,
    sanity, elapsedMs: performance.now() - started, rows, budgets: { perLeafSoftMs:3000, perLeafWorkerMs:3900, sanityWorkerMs:6000 },
    limits:['Finite small raw equality plus five original cost-excluded failing leaves; two timeouts are not equality.',
      'Candidate minima must equal native validated area before any full family is skipped. No application change, label or strength claim.'] };
  await writeFile(output, `${JSON.stringify(report,null,2)}\n`, { flag:'wx' });
  if (rows.some(row => row.pair.some(result => String(result.status).startsWith('FAIL')))) process.exitCode = 1;
}
