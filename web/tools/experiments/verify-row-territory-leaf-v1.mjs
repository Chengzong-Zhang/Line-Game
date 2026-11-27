// Full-leaf experiment using the same greedy contour/candidate order. The row
// helper is scoped to one raw scoring call, after all native-reference guards.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadRuntime, restoreEngine, sha, unseal } from '../multiplayer-data-lib.mjs';

if (!isMainThread) {
  const runtime = await loadRuntime(resolve(workerData.root, 'frozen'));
  let Engine = runtime.GameEngine;
  if (workerData.variant === 'row') {
    let source = await readFile(resolve(workerData.root, 'frozen/GameEngine.js'), 'utf8');
    const declaration = '    const useScalarValidation = useSharedValidation;';
    const call = 'this._getValidatedTerritoryArea(candidate, friendlyNodeKeys, enemyKeySet)';
    assert.equal(source.split(declaration).length, 2); assert.equal(source.split(call).length, 2);
    source = `import { createRowTerritoryFlood } from ${JSON.stringify(new URL('./RowTerritoryFlood.mjs', import.meta.url).href)};\n${source}`
      .replace(declaration, `${declaration}\n    const rowArea = useScalarValidation ? createRowTerritoryFlood(this) : null;`)
      .replace(call, `(rowArea ? rowArea(candidate, friendlyNodeKeys, enemyKeySet) : ${call})`);
    Engine = (await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)).GameEngine;
  }
  const checkpoint = unseal(JSON.parse(await readFile(workerData.checkpoint, 'utf8')));
  const plain = restoreEngine(runtime, checkpoint.checkpoint.state);
  const engine = new Engine({ ...checkpoint.checkpoint.state, deferTerritoryUpdates: true });
  runtime.restoreState(engine, runtime.saveState(plain)); engine._isReplayingBatch = true;
  const initial = sha(JSON.stringify(runtime.serializeEngineState(engine)));
  const started = performance.now(), index = engine._keyToIdx, original = index.get, deadline = Symbol('leaf bound'); let lookups = 0, complete = false;
  index.get = function(key) { if ((++lookups & 63) === 0 && performance.now() - started >= 4500) throw deadline; return original.call(this, key); };
  try { Engine.prototype._updateTerritories.call(engine); complete = true; }
  catch (error) { if (error !== deadline) throw error; }
  finally { delete index.get; }
  const elapsedMs = performance.now() - started;
  assert.equal(sha(JSON.stringify(runtime.serializeEngineState(engine))), initial, 'Scoring mutated rule state');
  parentPort.postMessage({ variant: workerData.variant, complete, elapsedMs, lookups,
    areas: complete ? Object.fromEntries(engine.activePlayers.map(p => [p, engine.cachedTerritories[p].area])) : null,
    territories: complete ? engine.cachedTerritories : null });
} else {
  const [rootArg, outputArg] = process.argv.slice(2); assert.ok(rootArg && outputArg);
  const root = resolve(rootArg), files = [resolve(root, 'frozen/GameEngine.js'), new URL('./RowTerritoryFlood.mjs', import.meta.url), new URL(import.meta.url)];
  const samples = [3, 4, 5, 6].map(players => ({ players,
    checkpoint: resolve(root, `units/late-p${players}-s15-r0-train-ply96/candidate-0-h12-medium.checkpoint.json`),
    result: resolve(root, `units/late-p${players}-s15-r0-train-ply96/candidate-0-h12-medium.json`) }));
  files.push(...samples.flatMap(s => [s.checkpoint, s.result]));
  const sourceHashes = Object.fromEntries(await Promise.all(files.map(async p => [String(p), sha(await readFile(p))])));
  const rows = [];
  for (const sample of samples) {
    const pair = [];
    for (const variant of ['native', 'row']) {
      const result = await new Promise((done, fail) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: { root, variant, checkpoint: sample.checkpoint } }); let settled = false;
        const finish = async (value, error) => { if (settled) return; settled = true; clearTimeout(timer); await worker.terminate(); error ? fail(error) : done(value); };
        const timer = setTimeout(() => finish({ variant, complete: false, hardTimeout: true }), 5500);
        worker.on('message', value => finish(value)); worker.on('error', error => finish(null, error));
        worker.on('exit', code => { if (!settled) finish(null, new Error(`Unexpected leaf worker exit ${code}`)); });
      });
      pair.push(result);
    }
    const original = unseal(JSON.parse(await readFile(sample.result, 'utf8')));
    let exact = false;
    if (pair.every(r => r.complete)) { assert.deepEqual(pair[0].territories, pair[1].territories); exact = true; }
    for (const result of pair) {
      if (result.complete && original.status === 'COMPLETE') assert.deepEqual(result.areas, original.cell.areas, 'Frozen cost leaf area mismatch');
      delete result.territories;
    }
    rows.push({ players: sample.players, exactFullTerritoryComparison: exact, originalCostStatus: original.status, pair });
    console.log(JSON.stringify(rows.at(-1)));
  }
  for (const p of files) assert.equal(sha(await readFile(p)), sourceHashes[String(p)], 'Source drift');
  const report = { status: 'COMPLETE_BOUNDED_ROW_LEAF_DIAGNOSTIC', command: process.argv, sourceHashes, rows,
    limits: ['One native/row pair per excluded size15 cost leaf; timing is exploratory, not a robust benchmark.',
      'Both computations must finish to establish full canonical polygon/area equivalence. Unfinished results do not count as equal.',
      'No production change, label, training or strength claim. Original timeouts remain immutable.'] };
  await writeFile(resolve(outputArg), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
}
