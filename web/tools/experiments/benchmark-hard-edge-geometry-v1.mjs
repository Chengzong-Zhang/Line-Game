// Generated bounded comparison: frozen Hard v2 vs native-on-use root validation.
// Uses only previously published diagnostic fixtures, never training/heldout data.
import assert from 'node:assert/strict';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const repo = new URL('../../../', import.meta.url);
const manifestURL = new URL('./hard-edge-geometry-v1.manifest.json', import.meta.url);
const fixtureNames = {
  large: 'local_artifacts/multiplayer-20261022/latency/fixtures.json',
  v4: 'local_artifacts/multiplayer-20261022/medium-v4-stress/fixtures.json',
};
const fixtureHashes = {
  large: '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e',
  v4: '5db476bf7fc2271ec38ad6aa39ee9cb093a93fa91a77db98cde7c4f2c362e6b2',
};
const key = point => point === null ? 'PASS' : point.join(',');
const encode = data => JSON.stringify(data, (_, value) =>
  typeof value === 'number' && !Number.isFinite(value) ? { numberSentinel: String(value) } : value);

async function snapshot(manifest) {
  return Object.fromEntries(await Promise.all(Object.keys(manifest.sourceHashes).map(async name =>
    [name, sha(await readFile(new URL(name, import.meta.url)))])));
}

async function workerRun() {
  const { fixture, variant, sourceHashes, manifest, inputs } = workerData;
  assert.deepEqual(await snapshot(manifest), sourceHashes);
  for (const [name, expected] of Object.entries(inputs)) assert.equal(sha(await readFile(new URL(name, repo))), expected);
  const [{ GameEngine }, { saveState, restoreState }, { serializeEngineState, deserializeEngineEdges }, adapter] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'),
    import('../../web前端/AIStateProtocol.js'), import('./MultiplayerHardEdgeGeometryRuntime.generated.mjs'),
  ]);
  const allowedAssets = new Map(Object.entries(sourceHashes).filter(([name]) => name.includes('/assets/'))
    .map(([name, hash]) => [fileURLToPath(new URL(name, import.meta.url)), hash]));
  globalThis.fetch = async input => {
    const url = new URL(input); url.search = '';
    assert.equal(url.protocol, 'file:');
    const path = fileURLToPath(url); assert(allowedAssets.has(path), `Unpinned asset ${path}`);
    const bytes = await readFile(url); assert.equal(sha(bytes), allowedAssets.get(path));
    return new Response(bytes, { status: 200 });
  };
  let engine;
  if (fixture.state) {
    const state = fixture.state;
    engine = new GameEngine({ ...state, deferTerritoryUpdates: true });
    restoreState(engine, { ...state, grid: new Map(state.gridEntries),
      edges: deserializeEngineEdges(state, engine.activePlayers), historyHashes: new Set(state.historyHashes),
      resignedPlayers: new Set(state.resignedPlayers), cachedTerritories: engine.cachedTerritories });
  } else {
    engine = new GameEngine({ ...fixture.settings, deferTerritoryUpdates: true });
    engine._isReplayingBatch = true;
    for (const point of fixture.actions) assert((point === null ? engine.skipTurn() : engine.playMove(point)).success);
  }
  engine._isReplayingBatch = true;
  assert(!engine.gameOver);
  const oldAdapter = await import('./MultiplayerHardDeferredRootRuntime.generated.mjs');
  const runtime = await (variant === 'baseline-hard' ? oldAdapter : adapter).loadHardExperimentRuntime('candidate-hard', engine);
  const before = saveState(engine), beforeSerialized = serializeEngineState(engine);
  const beforeOwn = Object.entries(engine), beforeValues = structuredClone(Object.fromEntries(beforeOwn.filter(([, value]) => typeof value !== 'function')));
  parentPort.postMessage({ kind: 'READY', playerCount: engine.playerCount, gridSize: engine.gridSize,
    turnCount: engine.turnCount, sourceStateSha256: sha(encode(beforeSerialized)), modelInfo: runtime.modelInfo });
  const start = performance.now();
  const moves = runtime.ai.getTopMoves(engine, engine.currentPlayer, 5);
  const elapsedMs = performance.now() - start;
  const stats = structuredClone(runtime.ai.lastSearch);
  parentPort.postMessage({ kind: 'DECIDED', elapsedMs, moveCount: Array.isArray(moves) ? moves.length : null });
  assert.deepEqual(saveState(engine), before); assert.deepEqual(serializeEngineState(engine), beforeSerialized);
  assert.deepEqual(Object.keys(engine), beforeOwn.map(([name]) => name));
  for (const [name, value] of beforeOwn) assert.equal(engine[name], value, `Caller reference changed: ${name}`);
  assert.deepEqual(Object.fromEntries(Object.entries(engine).filter(([, value]) => typeof value !== 'function')), beforeValues);
  assert(Array.isArray(moves) && moves.length > 0 && moves.length <= 5, 'Missing bounded legal result');
  const validation = new GameEngine({ ...beforeSerialized, deferTerritoryUpdates: true });
  restoreState(validation, saveState(engine)); validation._isReplayingBatch = true;
  const seen = new Set();
  for (const move of moves) {
    assert(!seen.has(key(move.point)), 'Duplicate candidate'); seen.add(key(move.point));
    if (move.point === null) {
      assert.equal(move.type, 'pass');
      const copy = new GameEngine({ ...beforeSerialized, deferTerritoryUpdates: true });
      restoreState(copy, { ...before, grid: new Map(before.grid),
        edges: Object.fromEntries(Object.entries(before.edges).map(([p, edges]) => [p, new Set(edges)])),
        historyHashes: new Set(before.historyHashes), resignedPlayers: new Set(before.resignedPlayers) });
      copy._isReplayingBatch = true; assert(copy.skipTurn().success, 'Illegal PASS');
    } else {
      assert(Array.isArray(move.point) && move.point.length === 2 && move.point.every(Number.isInteger));
      assert(validation._evaluateMove(move.point, validation.currentPlayer).legal, 'Illegal returned placement');
    }
    assert(Number.isFinite(move.score), 'Nonfinite returned score');
  }
  assert.deepEqual(saveState(engine), before); assert.deepEqual(serializeEngineState(engine), beforeSerialized);
  assert.deepEqual(Object.keys(engine), beforeOwn.map(([name]) => name));
  for (const [name, value] of beforeOwn) assert.equal(engine[name], value, `Caller reference changed: ${name}`);
  assert.deepEqual(Object.fromEntries(Object.entries(engine).filter(([, value]) => typeof value !== 'function')), beforeValues);
  assert.deepEqual(await snapshot(manifest), sourceHashes);
  parentPort.postMessage({ kind: 'COMPLETE', elapsedMs, moves: JSON.parse(encode(moves)), stats: JSON.parse(encode(stats)),
    legal: true, callerUnchanged: true, belowSecond: elapsedMs < 1000 });
}

if (!isMainThread) {
  try { await workerRun(); }
  catch (error) { parentPort.postMessage({ kind: 'FAILURE', error: { name: error.name, message: error.message, stack: error.stack } }); }
} else {
  const [group, outputArg] = process.argv.slice(2);
  assert(Object.hasOwn(fixtureNames, group) && outputArg, 'Usage: node benchmark-hard-edge-geometry-v1.mjs <large|v4> <new-receipt.json>');
  const output = resolve(outputArg), partial = output + '.partial.json';
  assert(!existsSync(output) && !existsSync(partial), 'Preserve previous evidence; use a fresh output');
  const manifestBytes = await readFile(manifestURL), manifest = JSON.parse(manifestBytes), sourceHashes = await snapshot(manifest);
  assert.deepEqual(sourceHashes, manifest.sourceHashes, 'Prepared experiment source drift');
  const fixtureBytes = await readFile(new URL(fixtureNames[group], repo)), fixtures = JSON.parse(fixtureBytes);
  assert.equal(sha(fixtureBytes), fixtureHashes[group], 'Frozen diagnostic fixture bytes changed');
  assert.equal(fixtures.length, group === 'large' ? 12 : 6, 'Original diagnostic pool changed');
  const inputs = { [fixtureNames[group]]: sha(fixtureBytes) }, rows = [];
  const started = performance.now(), deadline = started + 45000;
  let serial = 0;
  const report = { schema: 'lifeline-hard-edge-geometry-bounded-latency-v1',
    predecessorHarnessSha256: '00cc9f5e5be1c939bcd4632e9f03bd5f924442c7cd8edc3b69a6ebf33392ac77', comparison: 'frozen deferred-root Hard versus exact edge geometry and live connectivity candidate', status: 'RUNNING', group,
    command: [process.execPath, ...process.argv.slice(1)], sourceHashes, inputs, manifestSha256: sha(manifestBytes),
    harnessSha256: sha(await readFile(new URL(import.meta.url))), node: process.version, startedAt: new Date().toISOString(),
    settings: { topN: 5, decisionTargetMs: 1000, outerRunMs: 45000, preparationStopMs: 5000, decisionStopMs: 2000, validationStopMs: 2000,
      order: 'one alternating pair per existing diagnostic position', setupIncludedInDecision: false }, rows,
    limits: ['Isolated algorithm candidate; no strength or promotion claim.',
      'Single native decision per variant/position; diagnostic timings, not a statistical speedup claim.',
      'Excludes browser, resource loading, UI scheduling and device variation; not an all-state one-second guarantee.',
      'Requires coordinator-granted exclusive CPU window. Partial units remain explicit.'] };
  const persist = async () => {
    const temp = `${partial}.${process.pid}.${serial++}.tmp`;
    await writeFile(temp, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); await rename(temp, partial);
  };
  await persist();
  for (const [index, fixture] of fixtures.entries()) {
    for (const variant of index % 2 ? ['candidate-hard', 'baseline-hard'] : ['baseline-hard', 'candidate-hard']) {
      if (performance.now() >= deadline) break;
      const row = { index, fixture: fixture.id ?? `p${fixture.state.playerCount}-s${fixture.state.gridSize}-t${fixture.state.turnCount}`,
        variant, status: 'PREPARING' };
      rows.push(row); await persist();
      const worker = new Worker(new URL(import.meta.url), { workerData: { fixture, variant, sourceHashes, manifest, inputs } });
      let timer;
      try {
        await new Promise(resolveDone => {
          let done = false;
          const finish = (status, details = {}) => {
            if (done) return; done = true; clearTimeout(timer); Object.assign(row, details, { status }); resolveDone();
          };
          const arm = (ms, status) => {
            clearTimeout(timer);
            timer = setTimeout(() => finish(status), Math.max(1, Math.min(ms, deadline - performance.now())));
          };
          arm(5000, 'PREPARATION_OR_RUN_BUDGET_TIMEOUT');
          worker.on('message', message => {
            if (message.kind === 'READY') { row.ready = message; arm(2000, 'DECISION_OR_RUN_BUDGET_TIMEOUT'); }
            else if (message.kind === 'DECIDED') { row.pendingDecision = message; arm(2000, 'VALIDATION_OR_RUN_BUDGET_TIMEOUT'); }
            else if (message.kind === 'COMPLETE') finish('COMPLETE', { result: message });
            else if (message.kind === 'FAILURE') finish('FAILURE', { failure: message.error });
          });
          worker.on('error', error => finish('FAILURE', { failure: { name: error.name, message: error.message } }));
          worker.on('exit', code => finish('EARLY_EXIT', { workerExitCode: code }));
        });
      } finally { clearTimeout(timer); await worker.terminate(); row.workerTerminated = true; }
      await persist();
      console.log(JSON.stringify({ fixture: row.fixture, variant, status: row.status, elapsedMs: row.result?.elapsedMs }));
    }
    if (performance.now() >= deadline) break;
  }
  report.endSourceHashes = await snapshot(manifest);
  report.sourcesUnchanged = encode(report.endSourceHashes) === encode(sourceHashes)
    && sha(await readFile(manifestURL)) === report.manifestSha256
    && sha(await readFile(new URL(import.meta.url))) === report.harnessSha256
    && sha(await readFile(new URL(fixtureNames[group], repo))) === inputs[fixtureNames[group]];
  report.finishedAt = new Date().toISOString(); report.elapsedMs = performance.now() - started;
  const summarize = variant => {
    const selected = rows.filter(row => row.variant === variant), complete = selected.filter(row => row.status === 'COMPLETE');
    return { requested: selected.length, complete: complete.length, belowSecond: complete.filter(row => row.result.belowSecond).length,
      candidateCount: complete.reduce((sum, row) => sum + row.result.moves.length, 0),
      maxMs: complete.length ? Math.max(...complete.map(row => row.result.elapsedMs)) : null,
      fallbackOnly: complete.filter(row => row.result.stats?.selectedEvaluation === 'fallback-only').length,
      completedComparisons: complete.reduce((sum, row) => sum + (row.result.stats?.completedRootComparisons ?? 0), 0) };
  };
  report.summary = Object.fromEntries(['baseline-hard', 'candidate-hard'].map(variant => [variant, summarize(variant)]));
  report.status = !report.sourcesUnchanged ? 'FAIL_SOURCE_DRIFT' : rows.length !== fixtures.length * 2 ? 'INCOMPLETE_RUN_BUDGET'
    : rows.some(row => row.status === 'FAILURE' || row.status === 'EARLY_EXIT') ? 'FAIL_NATIVE_OUTPUT_CHECK'
    : rows.some(row => row.status !== 'COMPLETE') ? 'COMPLETE_WITH_TIMEOUTS' : 'COMPLETE_NATIVE_LEGAL_TIMING';
  report.candidateUnderSecondOnThisPool = report.sourcesUnchanged
    && report.summary['candidate-hard'].complete === fixtures.length
    && report.summary['candidate-hard'].belowSecond === fixtures.length;
  await persist(); await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, summary: report.summary, candidateUnderSecondOnThisPool: report.candidateUnderSecondOnThisPool }));
  if (!report.candidateUnderSecondOnThisPool || report.status.startsWith('FAIL') || report.status.startsWith('INCOMPLETE')) process.exitCode = 1;
}
