// Bounded cost-excluded native/Pick+strict-row-v2 canonical leaf comparison.
// Never edit old teacher outputs or turn a timed-out score into a label.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadRuntime, restoreEngine, sha, unseal, sourceNames } from '../multiplayer-data-lib.mjs';
import { pickAreaEngineSource } from './PickAreaTerritory.mjs';

if (!isMainThread) {
  const runtime = await loadRuntime(resolve(workerData.root, 'frozen'));
  let Engine = runtime.GameEngine, sourceSha256;
  if (workerData.variant !== 'native') {
    let source = pickAreaEngineSource(await readFile(resolve(workerData.root, 'frozen/GameEngine.js'), 'utf8'));
    const call = 'this._getValidatedTerritoryArea(candidate, friendlyNodeKeys, enemyKeySet)';
    assert.equal(source.split(call).length, 2);
    if (workerData.variant === 'pick-and-scalar-row-v2') {
      const declaration = '    const useScalarValidation = useSharedValidation;';
      assert.equal(source.split(declaration).length, 2);
      source = `import { createRowTerritoryFlood } from ${JSON.stringify(new URL('./RowTerritoryFloodV2.mjs', import.meta.url).href)};\n${source}`
        .replace(declaration, `${declaration}\n    const pickRowArea = useScalarValidation ? createRowTerritoryFlood(this) : null;`)
        .replace(call, `(pickRowArea ? pickRowArea(candidate, friendlyNodeKeys, enemyKeySet) : ${call})`);
    }
    sourceSha256 = sha(source);
    Engine = (await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)).GameEngine;
  }
  const checkpoint = unseal(JSON.parse(await readFile(workerData.checkpoint, 'utf8')));
  const plain = restoreEngine(runtime, checkpoint.checkpoint.state);
  assert.deepEqual(runtime.serializeEngineState(plain), checkpoint.checkpoint.state, 'Native restore differs from persisted checkpoint');
  const engine = new Engine({ ...checkpoint.checkpoint.state, deferTerritoryUpdates: true });
  runtime.restoreState(engine, runtime.saveState(plain)); engine._isReplayingBatch = true;
  assert.deepEqual(runtime.serializeEngineState(engine), checkpoint.checkpoint.state, 'Candidate restore differs from persisted checkpoint');
  engine._pickAreaStatistics = {};
  const initial = sha(JSON.stringify(runtime.serializeEngineState(engine)));
  // The row helper owns a private map; this hook is only cooperative. The
  // parent Worker timer below is the independent bound for every variant.
  const started = performance.now(), index = engine._keyToIdx, original = index.get, deadline = Symbol('leaf bound');
  let lookups = 0, complete = false;
  index.get = function(key) {
    if ((++lookups & 63) === 0 && performance.now() - started >= 3000) throw deadline;
    return original.call(this, key);
  };
  try { Engine.prototype._updateTerritories.call(engine); complete = true; }
  catch (error) { if (error !== deadline) throw error; }
  finally { delete index.get; }
  const elapsedMs = performance.now() - started;
  assert.equal(sha(JSON.stringify(runtime.serializeEngineState(engine))), initial, 'Scoring mutated rule state');
  parentPort.postMessage({ variant: workerData.variant, complete, elapsedMs, lookups, sourceSha256,
    pickAreaStatistics: engine._pickAreaStatistics,
    areas: complete ? Object.fromEntries(engine.activePlayers.map(p => [p, engine.cachedTerritories[p].area])) : null,
    territories: complete ? engine.cachedTerritories : null });
} else {
  const [rootArg, outputArg] = process.argv.slice(2); assert.ok(rootArg && outputArg);
  const summaryPath = resolve('docs/verification/multiplayer-20261022/fixed-teacher-cost-v1-summary.json');
  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  const root = resolve(rootArg), protocolPath = resolve(root, 'protocol.json');
  const protocol = unseal(JSON.parse(await readFile(protocolPath, 'utf8')));
  const frozenPaths = new Set(Object.keys(protocol.frozen).map(name => resolve(root, 'frozen', name)));
  for (const name of sourceNames) assert(frozenPaths.has(resolve(root, 'frozen', name)), 'Runtime entry not protocol-bound');
  for (const [name, expected] of Object.entries(protocol.frozen)) {
    const path = resolve(root, 'frozen', name), bytes = await readFile(path);
    assert.equal(sha(bytes), expected, `Frozen runtime drift: ${name}`);
    if (name.endsWith('.js')) for (const match of bytes.toString().matchAll(/(?:from\s+|import\s*\(\s*)["'](\.[^"']+)["']/g))
      assert(frozenPaths.has(resolve(path, '..', match[1].split(/[?#]/)[0])), `Unbound frozen relative import: ${name} -> ${match[1]}`);
  }
  const files = [summaryPath, protocolPath, resolve(root, 'frozen/package.json'), ...frozenPaths, new URL('./PickAreaTerritory.mjs', import.meta.url),
    new URL('./RowTerritoryFloodV2.mjs', import.meta.url), new URL('../multiplayer-data-lib.mjs', import.meta.url), new URL(import.meta.url)];
  const samples = summary.rows.flatMap(row => row.cells.filter(cell => cell.status === 'BUDGET_EXHAUSTED').map(cell => ({
    sampleId: row.sampleId, players: row.players, horizon: cell.horizon, response: cell.response,
    checkpoint: resolve(root, `units/${row.sampleId}/candidate-0-h${cell.horizon}-${cell.response}.checkpoint.json`),
    result: resolve(root, `units/${row.sampleId}/candidate-0-h${cell.horizon}-${cell.response}.json`) })));
  assert.equal(samples.length, 5, 'Bind exactly the five failed v1 cost leaves');
  files.push(...samples.flatMap(sample => [sample.checkpoint, sample.result]));
  const sourceHashes = Object.fromEntries(await Promise.all(files.map(async path => [String(path), sha(await readFile(path))])));
  const rows = [];
  for (const sample of samples) {
    const pair = [];
    for (const variant of ['native', 'pick-only', 'pick-and-scalar-row-v2']) {
      const result = await new Promise((done, fail) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: { root, variant, checkpoint: sample.checkpoint } }); let settled = false;
        const finish = async (value, error) => { if (settled) return; settled = true; clearTimeout(timer); await worker.terminate(); error ? fail(error) : done(value); };
        const timer = setTimeout(() => finish({ variant, complete: false, hardTimeout: true }), 3900);
        worker.on('message', value => finish(value)); worker.on('error', error => finish(null, error));
        worker.on('exit', code => { if (!settled) finish(null, new Error(`Unexpected leaf worker exit ${code}`)); });
      });
      pair.push(result);
    }
    const original = unseal(JSON.parse(await readFile(sample.result, 'utf8')));
    let exact = false, candidatesEquivalent = false;
    if (pair.every(result => result.complete)) {
      assert.deepEqual(pair[0].territories, pair[1].territories); assert.deepEqual(pair[0].territories, pair[2].territories); exact = true;
    }
    if (pair[1].complete && pair[2].complete) { assert.deepEqual(pair[1].territories, pair[2].territories); candidatesEquivalent = true; }
    for (const result of pair) {
      if (result.complete && original.status === 'COMPLETE') assert.deepEqual(result.areas, original.cell.areas, 'Frozen cost leaf area mismatch');
      delete result.territories;
    }
    rows.push({ sampleId: sample.sampleId, players: sample.players, horizon: sample.horizon, response: sample.response,
      exactNativeFullTerritoryComparison: exact, candidatesEquivalent, originalCostStatus: original.status, pair });
    console.log(JSON.stringify(rows.at(-1)));
  }
  for (const path of files) assert.equal(sha(await readFile(path)), sourceHashes[String(path)], 'Source drift');
  const report = { status: 'COMPLETE_BOUNDED_PICK_AREA_LEAF_DIAGNOSTIC', command: process.argv, sourceHashes, rows,
    budgets: { scoringCooperativeStopMs: 3000, perWorkerHardStopMs: 3900, hardTimerIncludesSetup: true, workers: 15 },
    limits: ['Exactly five originally failed cost-excluded size15 leaves; observed times are exploratory, not a robust benchmark.',
      'Full canonical polygon/area equivalence requires both computations complete. Two timeouts are never equal.',
      'No production change, teacher label, training or strength claim. Original timeouts remain immutable.'] };
  await writeFile(resolve(outputArg), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
}
