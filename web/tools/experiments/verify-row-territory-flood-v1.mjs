import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createRowTerritoryFlood } from './RowTerritoryFlood.mjs';
import { loadRuntime, restoreEngine, sha, unseal } from '../multiplayer-data-lib.mjs';

if (!isMainThread) {
  const runtime = await loadRuntime(resolve(workerData.root, 'frozen'));
  let state = 123456789;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  let comparisons = 0;
  const configurations = [];
  for (const players of [2, 3, 4, 5, 6]) for (const size of [5, 9, 15]) {
    const engine = new runtime.GameEngine({ gridSize: size, playerCount: players, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
    const fast = createRowTerritoryFlood(engine); assert.ok(fast);
    for (let repeat = 0; repeat < 200; repeat++) {
      const polygon = engine.validPositions.filter(() => random() < (repeat % 5) * .2);
      const friendly = new Set(engine.validPositions.filter(() => random() < .03).map(p => p.join(',')));
      const enemy = new Set(engine.validPositions.filter(() => random() < .03).map(p => p.join(',')));
      if (repeat % 21 === 0) friendly.add('999,999');
      if (repeat % 23 === 0) enemy.add('999,999');
      assert.equal(fast(polygon, friendly, enemy), engine._getValidatedTerritoryArea(polygon, friendly, enemy));
      comparisons++;
    }
    const old = engine._adjIdxList[0]; engine._adjIdxList[0] = [];
    assert.equal(createRowTerritoryFlood(engine), null); engine._adjIdxList[0] = old;
    configurations.push({ players, size, comparisons: 200, modifiedTopologyRejected: true });
  }
  // Capture native scalar calls inside the method body so native-reference
  // guards remain enabled. This source copy is a diagnostic only.
  let source = await readFile(resolve(workerData.root, 'frozen/GameEngine.js'), 'utf8');
  const startMark = '  _getValidatedTerritoryArea(polygon, friendlyKeys, enemyKeys) {', start = source.indexOf(startMark);
  const end = source.indexOf('\n  /** 从源点', start);
  assert.ok(start >= 0 && end > start);
  const original = source.slice(start, end), body = original.slice(startMark.length, original.lastIndexOf('\n  }'));
  const replacement = `${startMark}\n const result = (() => {${body}\n })();\n globalThis.__captureTerritoryCase(polygon, friendlyKeys, enemyKeys, result);\n return result;\n  }\n`;
  source = source.slice(0, start) + replacement + source.slice(end);
  const { GameEngine } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const checkpoint = unseal(JSON.parse(await readFile(workerData.checkpoint, 'utf8')));
  const plain = restoreEngine(runtime, checkpoint.checkpoint.state);
  const engine = new GameEngine({ ...checkpoint.checkpoint.state, deferTerritoryUpdates: true });
  runtime.restoreState(engine, runtime.saveState(plain)); engine._isReplayingBatch = true;
  const cases = []; let calls = 0;
  globalThis.__captureTerritoryCase = (polygon, friendly, enemy, result) => {
    calls++;
    if (cases.length < 256 && (calls <= 64 || calls % 128 === 0)) cases.push({ polygon: structuredClone(polygon), friendly: new Set(friendly), enemy: new Set(enemy), result });
  };
  const started = performance.now(), originalGet = engine._keyToIdx.get, deadline = Symbol('bounded capture'); let lookups = 0;
  engine._keyToIdx.get = function(key) { if ((++lookups & 63) === 0 && performance.now() - started >= 1500) throw deadline; return originalGet.call(this, key); };
  let captureComplete = false;
  try { GameEngine.prototype._updateTerritories.call(engine); captureComplete = true; }
  catch (error) { if (error !== deadline) throw error; }
  finally { delete engine._keyToIdx.get; delete globalThis.__captureTerritoryCase; }
  const fast = createRowTerritoryFlood(plain);
  for (const item of cases) { assert.equal(fast(item.polygon, item.friendly, item.enemy), item.result); comparisons++; }
  // Scalar fixed-input timing is a local diagnostic, not full scoring speed.
  const timing = [];
  for (let repeat = 0; repeat < 5; repeat++) {
    for (const variant of repeat % 2 ? ['row', 'native'] : ['native', 'row']) {
      const began = performance.now();
      for (const item of cases) assert.equal(variant === 'row' ? fast(item.polygon, item.friendly, item.enemy)
        : plain._getValidatedTerritoryArea(item.polygon, item.friendly, item.enemy), item.result);
      timing.push({ repeat, variant, elapsedMs: performance.now() - began });
    }
  }
  parentPort.postMessage({ comparisons, configurations, nativeCapturedCalls: calls, capturedCases: cases.length, captureComplete, timing });
} else {
  const [root, checkpoint, output] = process.argv.slice(2); assert.ok(root && checkpoint && output);
  const files = [resolve(root, 'frozen/GameEngine.js'), resolve(checkpoint), resolve('web/tools/experiments/RowTerritoryFlood.mjs'), new URL(import.meta.url)];
  const sourceHashes = Object.fromEntries(await Promise.all(files.map(async p => [String(p), sha(await readFile(p))])));
  const result = await new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { root, checkpoint } }); let settled = false;
    const finish = async (value, error) => { if (settled) return; settled = true; clearTimeout(timer); await worker.terminate(); error ? fail(error) : done(value); };
    const timer = setTimeout(() => finish(null, new Error('Row flood diagnostic exceeded 20-second hard bound')), 20000);
    worker.on('message', value => finish(value)); worker.on('error', error => finish(null, error));
    worker.on('exit', code => { if (!settled) finish(null, new Error(`Unexpected worker exit ${code}`)); });
  });
  for (const p of files) assert.equal(sha(await readFile(p)), sourceHashes[String(p)], 'Source drift');
  const report = { status: 'PASS_ROW_FLOOD_SCALAR_DIAGNOSTIC', command: process.argv, sourceHashes, result,
    scope: 'Exact scalar flood output on deterministic synthetic walls and sampled native cost-leaf candidates. Not full canonical scoring, browser latency or strength.' };
  await writeFile(resolve(output), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify(report));
}
