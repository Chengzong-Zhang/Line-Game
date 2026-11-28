// Bounded correctness check only. No performance or strength claim.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fixtureURL = new URL('../../../local_artifacts/multiplayer-20261022/latency/fixtures.json', import.meta.url);
const fixtureSha256 = '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e';
const sources = ['./verify-hard-delta-edges-v1.mjs', './NativeDeltaEdgeCleanupV1.mjs', './MultiplayerDeltaEdgeSearchV1.mjs',
  './MultiplayerEdgeGeometrySearch.generated.mjs', './NativeEdgeGeometryV1.mjs',
  '../../web前端/GameEngine.js', '../../web前端/AIEngine.js', '../../web前端/MultiplayerSearch.js'];
const sourceHashes = async () => Object.fromEntries(await Promise.all(sources.map(async path => [path, hash(await readFile(new URL(path, import.meta.url)))])));

async function verify() {
  const [{ GameEngine }, { saveState }, baseline, candidate] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'),
    import('./MultiplayerEdgeGeometrySearch.generated.mjs'), import('./MultiplayerDeltaEdgeSearchV1.mjs')
  ]);
  const bytes = await readFile(fixtureURL); assert.equal(hash(bytes), fixtureSha256);
  const fixtures = JSON.parse(bytes).filter(row => row.actions?.length === 128);
  assert.equal(fixtures.length, 4);
  const counts = [];
  const check = (source, label, { expectWork = true, expectBroken = false } = {}) => {
    const original = saveState(source), engine = candidate.isolatedSearchEngine(source);
    const snapshot = saveState(engine), descriptor = Object.getOwnPropertyDescriptor(engine, '_cleanupBrokenEdges');
    const grid = engine.grid, undo = engine._moveProbeUndo, hashDescriptor = Object.getOwnPropertyDescriptor(engine, '_computeStateHash');
    const expected = baseline.fastPolicyCandidates(source), actual = [], diagnostics = {};
    candidate.visitPolicyCandidates(engine, engine.currentPlayer, value => actual.push(value), { deltaEdgeDiagnostics: diagnostics });
    assert.deepEqual(actual, expected); assert.deepEqual(saveState(source), original);
    assert.deepEqual(saveState(engine), snapshot); assert.deepEqual(Object.getOwnPropertyDescriptor(engine, '_cleanupBrokenEdges'), descriptor);
    assert.equal(engine.grid, grid); assert.equal(engine._moveProbeUndo, undo);
    assert.deepEqual(Object.getOwnPropertyDescriptor(engine, '_computeStateHash'), hashDescriptor);
    if (expectWork) assert(diagnostics.calls > 0 && diagnostics.skippedEdges > 0 && diagnostics.checkedEdges > 0
      && diagnostics.dirtyEdges > 0 && diagnostics.newEdges > 0);
    if (expectBroken) assert(diagnostics.baselineInvalidEdges > 0 && diagnostics.invalidBaselineChecks > 0);
    parentPort.postMessage({ kind: 'CASE', label, candidates: actual.length, diagnostics });
    return expected;
  };
  for (const fixture of fixtures) {
    const source = new GameEngine({ ...(fixture.settings ?? fixture.state), deferTerritoryUpdates: true });
    counts.push(source.playerCount);
    source._isReplayingBatch = true;
    for (const [i, point] of fixture.actions.entries()) {
      assert((point === null ? source.skipTurn() : source.playMove(point)).success);
      if ([31, 63, 127].includes(i)) check(source, `p${source.playerCount}-ply${i + 1}`, { expectWork: i === 127 });
    }
    const before = saveState(source), engine = candidate.isolatedSearchEngine(source), snapshot = saveState(engine);
    const descriptor = Object.getOwnPropertyDescriptor(engine, '_cleanupBrokenEdges'), injected = new Error('injected feature failure');
    const grid = engine.grid, undo = engine._moveProbeUndo, hashDescriptor = Object.getOwnPropertyDescriptor(engine, '_computeStateHash');
    assert.throws(() => candidate.visitPolicyCandidates(engine, engine.currentPlayer, () => {}, {
      featureReader: () => { throw injected; }
    }), error => error === injected);
    assert.deepEqual(saveState(engine), snapshot);
    assert.deepEqual(Object.getOwnPropertyDescriptor(engine, '_cleanupBrokenEdges'), descriptor);
    assert.equal(engine.grid, grid); assert.equal(engine._moveProbeUndo, undo);
    assert.deepEqual(Object.getOwnPropertyDescriptor(engine, '_computeStateHash'), hashDescriptor);
    const first = baseline.fastPolicyCandidates(source)[0]?.point;
    assert(first);
    const played = baseline.isolatedSearchEngine(source), history = new Set(played.historyHashes);
    assert(played.playMove(first).success);
    const added = [...played.historyHashes].filter(value => !history.has(value)); assert.equal(added.length, 1);
    source.historyHashes.add(added[0]);
    assert.equal(source._evaluateMove(first).reason, 'SUPERKO_VIOLATION');
    check(source, `p${source.playerCount}-full-superko`);
    source.historyHashes.delete(added[0]); assert.deepEqual(saveState(source), before);
    // A broken edge already present at enumeration start must not be skipped.
    const broken = baseline.isolatedSearchEngine(source);
    const edge = broken.activePlayers.flatMap(player => [...broken.edges[player]])
      .map(value => value.split('|').map(key => key.split(',').map(Number)))
      .find(([a, b]) => broken.getLinePoints(a, b).length > 2);
    assert(edge);
    broken._setState(broken.getLinePoints(...edge)[1], 0);
    check(broken, `p${source.playerCount}-preexisting-broken-edge`, { expectWork: false, expectBroken: true });
    parentPort.postMessage({ kind: 'CASE', label: `p${source.playerCount}-exception-restoration`, candidates: 0 });
  }
  assert.deepEqual(counts.sort(), [3, 4, 5, 6]);
}
if (!isMainThread) {
  try { await verify(); parentPort.postMessage({ kind: 'COMPLETE' }); }
  catch (error) { parentPort.postMessage({ kind: 'FAILURE', message: error.message, stack: error.stack }); }
} else {
  assert(process.argv[2], 'Fresh receipt path required'); const output = resolve(process.argv[2]);
  assert(!existsSync(output)); const inputs = await sourceHashes(), rows = [], started = performance.now();
  const worker = new Worker(new URL(import.meta.url)); let error = null;
  try {
    await new Promise((yes, no) => {
      const timer = setTimeout(() => no(new Error('45-second correctness limit')), 45000);
      worker.on('message', result => {
        if (result.kind === 'CASE') rows.push(result);
        else { clearTimeout(timer); result.kind === 'COMPLETE' ? yes() : no(new Error(result.stack ?? result.message)); }
      });
      worker.once('error', value => { clearTimeout(timer); no(value); });
      worker.once('exit', code => { if (code) { clearTimeout(timer); no(new Error(`Exit ${code}`)); } });
    });
  } catch (value) { error = value.message; } finally { await worker.terminate(); }
  const unchanged = JSON.stringify(await sourceHashes()) === JSON.stringify(inputs);
  const passed = !error && unchanged && rows.length === 24;
  const report = { schema: 'lifeline-hard-delta-edge-correctness-v1', status: passed ? 'PASS' : 'FAIL',
    command: [process.execPath, ...process.argv.slice(1)], sourceHashes: inputs, sourceHashesUnchanged: unchanged,
    fixtureSha256, rows, error, elapsedMs: performance.now() - started, workerTerminated: true,
    boundary: 'Only one native policy enumeration with observational callbacks. No support for arbitrary callback board mutations or nested probes. No performance, full-runtime, strength or promotion claim.' };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, checks: rows.length, error, elapsedMs: report.elapsedMs }));
  if (!passed) process.exitCode = 1;
}
