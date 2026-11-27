// Bounded diagnostic: profile a persisted cost-only leaf, never create labels.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Session } from 'node:inspector';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadRuntime, restoreEngine, sha, unseal } from '../multiplayer-data-lib.mjs';

if (!isMainThread) {
  const runtime = await loadRuntime(workerData.runtime);
  const saved = unseal(JSON.parse(await readFile(workerData.checkpoint, 'utf8')));
  const engine = restoreEngine(runtime, saved.checkpoint.state);
  const session = new Session(); session.connect();
  const post = (method, params = {}) => new Promise((done, fail) => session.post(method, params, (error, result) => error ? fail(error) : done(result)));
  await post('Profiler.enable'); await post('Profiler.start');
  const index = engine._keyToIdx, original = index.get, started = performance.now();
  const deadline = Symbol('profile bound'); let lookups = 0, complete = false;
  index.get = function(key) {
    if ((++lookups & 63) === 0 && performance.now() - started >= 4500) throw deadline;
    return original.call(this, key);
  };
  try { runtime.GameEngine.prototype._updateTerritories.call(engine); complete = true; }
  catch (error) { if (error !== deadline) throw error; }
  finally { delete index.get; }
  const elapsedMs = performance.now() - started;
  const { profile } = await post('Profiler.stop'); session.disconnect();
  const counts = new Map();
  for (let i = 0; i < profile.samples.length; i++) counts.set(profile.samples[i], (counts.get(profile.samples[i]) || 0) + profile.timeDeltas[i]);
  const hot = profile.nodes.map(node => ({ function: node.callFrame.functionName, url: node.callFrame.url,
    line: node.callFrame.lineNumber + 1, selfMs: (counts.get(node.id) || 0) / 1000 })).sort((a, b) => b.selfMs - a.selfMs).slice(0, 30);
  parentPort.postMessage({ complete, elapsedMs, lookups, hot, profile });
} else {
  const [runArg, checkpointArg, outputArg, rawProfileArg] = process.argv.slice(2);
  assert.ok(runArg && checkpointArg && outputArg && rawProfileArg);
  const runtime = resolve(runArg, 'frozen'), checkpoint = resolve(checkpointArg);
  const bound = [checkpoint, resolve(runtime, 'GameEngine.js'), resolve(runtime, 'MultiplayerSearch.js'),
    resolve('web/tools/multiplayer-data-lib.mjs'), new URL(import.meta.url)];
  const hashes = Object.fromEntries(await Promise.all(bound.map(async path => [String(path), sha(await readFile(path))])));
  const result = await new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { runtime, checkpoint } });
    let settled = false;
    const finish = async (value, error) => { if (settled) return; settled = true; clearTimeout(timer); await worker.terminate(); error ? fail(error) : done(value); };
    const timer = setTimeout(() => finish({ complete: false, hardTimeout: true }), 6500);
    worker.on('message', value => finish(value)); worker.on('error', error => finish(null, error));
    worker.on('exit', code => { if (!settled) finish(null, new Error(`Unexpected diagnostic worker exit ${code}`)); });
  });
  for (const path of bound) assert.equal(sha(await readFile(path)), hashes[String(path)], 'Diagnostic input drift');
  if (result.profile) { await writeFile(resolve(rawProfileArg), JSON.stringify(result.profile), { flag: 'wx' }); delete result.profile; }
  const report = { status: 'BOUNDED_TEACHER_LEAF_PROFILE', sourceHashes: hashes, command: process.argv,
    result, scope: 'Cost-excluded persisted leaf only; profiling overhead included; no labels, no latency or strength claim.' };
  await writeFile(resolve(outputArg), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify(report));
}
