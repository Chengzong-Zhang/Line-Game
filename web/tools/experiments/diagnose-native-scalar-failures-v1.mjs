// Capture real scalar candidates by source insertion, then classify them with
// the independent original full flood. No production edits, label or scoring.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadRuntime, restoreEngine, sha, unseal } from '../multiplayer-data-lib.mjs';

const replaceOnce = (source, before, after) => {
  assert.equal(source.split(before).length, 2, `Unique source injection required: ${before.slice(0, 90)}`);
  return source.replace(before, after);
};

function captureSource(source) {
  source = source.replaceAll('\r\n', '\n');
  const start = source.indexOf('  _getValidatedTerritoryArea(polygon, friendlyKeys, enemyKeys) {');
  const end = source.indexOf('\n  /**', start);
  assert(start >= 0 && end > start);
  let method = source.slice(start, end);
  assert.equal((method.match(/return null;/g) ?? []).length, 6);
  method = method.replaceAll('return null;', 'return __record(null);');
  method = replaceOnce(method, 'return covered.size;', 'return __record(covered.size);');
  method = replaceOnce(method, 'return this.validPositions.length - length;', 'return __record(this.validPositions.length - length);');
  method = replaceOnce(method, '  _getValidatedTerritoryArea(polygon, friendlyKeys, enemyKeys) {',
    `  _getValidatedTerritoryArea(polygon, friendlyKeys, enemyKeys) {
    const __record = result => {
      this._scalarDiagnosticCapture.push({ ...this._scalarDiagnosticContext,
        polygon: polygon.map(point => [...point]), friendlyKeys: [...friendlyKeys], enemyKeys: [...enemyKeys], result });
      if (this._scalarDiagnosticCapture.length >= 256) throw this._scalarDiagnosticStop;
      return result;
    };`);
  source = source.slice(0, start) + method + source.slice(end);
  source = replaceOnce(source, '    const friendlyNodeKeys = new Set(friendlyNodes.map(pointKey));',
    '    const __diagnosticRaw = this._scalarDiagnosticRawSequence++;\n    const friendlyNodeKeys = new Set(friendlyNodes.map(pointKey));');
  source = replaceOnce(source, '        const covered = useScalarValidation ? null : this._getCoveredPoints(candidate);',
    `        this._scalarDiagnosticContext = { raw: __diagnosticRaw, candidatePerimeter: candidate.length,
          incumbentPerimeter: bestCandPerim, incumbentArea: bestCandArea, contourPerimeter: curPerim };
        const covered = useScalarValidation ? null : this._getCoveredPoints(candidate);`);
  return source;
}

if (!isMainThread) {
  const runtime = await loadRuntime(resolve(workerData.root, 'frozen'));
  const frozen = await readFile(resolve(workerData.root, 'frozen/GameEngine.js'), 'utf8');
  const instrumented = captureSource(frozen);
  const Engine = (await import(`data:text/javascript;base64,${Buffer.from(instrumented).toString('base64')}`)).GameEngine;
  const checkpoint = unseal(JSON.parse(await readFile(workerData.checkpoint, 'utf8')));
  const state = checkpoint.checkpoint.state;
  const native = restoreEngine(runtime, state), engine = new Engine({ ...state, deferTerritoryUpdates: true });
  runtime.restoreState(engine, runtime.saveState(native)); engine._isReplayingBatch = true;
  engine._scalarDiagnosticCapture = []; engine._scalarDiagnosticRawSequence = 0;
  const stop = Symbol('scalar capture bound'); engine._scalarDiagnosticStop = stop;
  const initial = sha(JSON.stringify(runtime.serializeEngineState(engine)));
  const index = engine._keyToIdx, original = index.get, captureStarted = performance.now();
  let lookups = 0, complete = false;
  index.get = function(key) {
    if ((++lookups & 63) === 0 && performance.now() - captureStarted >= 2000) throw stop;
    return original.call(this, key);
  };
  try { Engine.prototype._updateTerritories.call(engine); complete = true; }
  catch (error) { if (error !== stop) throw error; }
  finally { delete index.get; }
  const captureMs = performance.now() - captureStarted;
  assert.equal(sha(JSON.stringify(runtime.serializeEngineState(engine))), initial, 'Instrumentation mutated rule state');
  const analysisStarted = performance.now(), outcomes = {}, byRaw = new Map(), perimeterPairs = new Map();
  const captures = engine._scalarDiagnosticCapture;
  let analyzed = 0, analysisComplete = true;
  for (const capture of captures) {
    if (performance.now() - analysisStarted >= 3000) { analysisComplete = false; break; }
    const covered = native._getCoveredPoints(capture.polygon);
    const missingFriends = capture.friendlyKeys.filter(key => !covered.has(key));
    const coveredEnemies = capture.enemyKeys.filter(key => covered.has(key));
    const valid = missingFriends.length === 0 && coveredEnemies.length === 0;
    assert.equal(capture.result, valid ? covered.size : null, 'Original scalar disagrees with independent full flood');
    const reason = missingFriends.length ? (coveredEnemies.length ? 'friend-and-enemy' : 'friendly-flooded')
      : coveredEnemies.length ? 'enemy-covered' : 'valid';
    const improvement = valid && (capture.candidatePerimeter < capture.incumbentPerimeter || covered.size < capture.incumbentArea);
    Object.assign(capture, { independentArea: covered.size, missingFriends, coveredEnemies, reason, improvement });
    outcomes[reason] = (outcomes[reason] ?? 0) + 1;
    const raw = byRaw.get(capture.raw) ?? { raw: capture.raw, friendlySetSha256: sha(JSON.stringify(capture.friendlyKeys)),
      friendlyCount: capture.friendlyKeys.length, enemyCount: capture.enemyKeys.length, captures: 0, valid: 0, improving: 0,
      missingFriendFrequency: {}, coveredEnemyFrequency: {}, incumbentChanges: [] };
    raw.captures++; raw.valid += Number(valid); raw.improving += Number(improvement);
    for (const key of missingFriends) raw.missingFriendFrequency[key] = (raw.missingFriendFrequency[key] ?? 0) + 1;
    for (const key of coveredEnemies) raw.coveredEnemyFrequency[key] = (raw.coveredEnemyFrequency[key] ?? 0) + 1;
    const incumbent = { perimeter: capture.incumbentPerimeter, area: capture.incumbentArea, contourPerimeter: capture.contourPerimeter };
    if (JSON.stringify(raw.incumbentChanges.at(-1)) !== JSON.stringify(incumbent)) raw.incumbentChanges.push(incumbent);
    byRaw.set(capture.raw, raw);
    const pairKey = `${capture.candidatePerimeter}/${capture.incumbentPerimeter}`;
    const pair = perimeterPairs.get(pairKey) ?? { candidatePerimeter: capture.candidatePerimeter, incumbentPerimeter: capture.incumbentPerimeter,
      captures: 0, valid: 0, improving: 0 };
    pair.captures++; pair.valid += Number(valid); pair.improving += Number(improvement); perimeterPairs.set(pairKey, pair);
    analyzed++;
  }
  parentPort.postMessage({ status: analysisComplete ? 'COMPLETE_BOUNDED_NATIVE_SCALAR_CLASSIFICATION' : 'INCOMPLETE_SCALAR_ANALYSIS',
    instrumentedSourceSha256: sha(instrumented), captureMs, analysisMs: performance.now() - analysisStarted,
    nativeScoringComplete: complete, rawCallsReached: engine._scalarDiagnosticRawSequence,
    captured: captures.length, analyzed, outcomes, byRaw: [...byRaw.values()], perimeterPairs: [...perimeterPairs.values()], captures });
} else {
  const [rootArg, outputArg, rawArg] = process.argv.slice(2); assert(rootArg && outputArg && rawArg);
  const root = resolve(rootArg), checkpoint = resolve(root, 'units/late-p4-s15-r0-train-ply96/candidate-0-h12-medium.checkpoint.json');
  const files = [checkpoint, resolve(root, 'frozen/GameEngine.js'), new URL('../multiplayer-data-lib.mjs', import.meta.url), new URL(import.meta.url)];
  const sourceHashes = Object.fromEntries(await Promise.all(files.map(async path => [String(path), sha(await readFile(path))])));
  const started = performance.now();
  const result = await new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { root, checkpoint } }); let settled = false;
    const finish = async (value, error) => { if (settled) return; settled = true; clearTimeout(timer); await worker.terminate(); error ? fail(error) : done(value); };
    const timer = setTimeout(() => finish({ status: 'INCOMPLETE_SCALAR_DIAGNOSTIC_OUTER_STOP' }), 8000);
    worker.on('message', value => finish(value)); worker.on('error', error => finish(null, error));
    worker.on('exit', code => { if (!settled) finish(null, new Error(`Unexpected scalar diagnostic exit ${code}`)); });
  });
  for (const path of files) assert.equal(sha(await readFile(path)), sourceHashes[String(path)], 'Diagnostic source drift');
  if (result.captures) {
    const bytes = JSON.stringify(result.captures) + '\n';
    await writeFile(resolve(rawArg), bytes, { flag: 'wx' });
    result.rawCapture = { path: resolve(rawArg), sha256: sha(bytes) }; delete result.captures;
  }
  const report = { ...result, elapsedMs: performance.now() - started, sourceHashes, command: process.argv,
    scope: 'First up to 256 actual scalar candidates from one cost-excluded native leaf. Source insertion preserves native guards. Independent original full flood classification; no teacher label, terminal result or performance claim.' };
  await writeFile(resolve(outputArg), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify(report));
}
