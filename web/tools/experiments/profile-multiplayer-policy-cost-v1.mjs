// Bounded diagnostic only: inclusive instrumentation cost, not latency evidence.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const root = new URL('../../../', import.meta.url);
const names = ['web/web前端/GameEngine.js', 'web/web前端/AIEngine.js',
  'web/web前端/MultiplayerSearch.js', 'web/web前端/AIStateProtocol.js',
  'local_artifacts/multiplayer-20261022/latency/fixtures.json'];
async function hashes() {
  return Object.fromEntries(await Promise.all(names.map(async name => [name, sha(await readFile(new URL(name, root)))])));
}
async function run() {
  const { fixture, inputs } = workerData;
  assert.deepEqual(await hashes(), inputs);
  const [{ GameEngine }, { restoreState, saveState }, protocol, search] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'),
    import('../../web前端/AIStateProtocol.js'), import('../../web前端/MultiplayerSearch.js'),
  ]);
  let source;
  if (fixture.state) {
    const s = fixture.state;
    source = new GameEngine({ ...s, deferTerritoryUpdates: true });
    restoreState(source, { ...s, grid: new Map(s.gridEntries), edges: protocol.deserializeEngineEdges(s, source.activePlayers),
      historyHashes: new Set(s.historyHashes), resignedPlayers: new Set(s.resignedPlayers), cachedTerritories: source.cachedTerritories });
  } else {
    source = new GameEngine({ ...fixture.settings, deferTerritoryUpdates: true }); source._isReplayingBatch = true;
    for (const p of fixture.actions) assert((p === null ? source.skipTurn() : source.playMove(p)).success);
  }
  const beforeSource = saveState(source), engine = search.isolatedSearchEngine(source), actor = engine.currentPlayer;
  const methods = ['_evaluateMove', '_addNode', '_connectAllCrawl', '_handleBlockingAttack',
    '_computeStateHash', '_checkThreePointLimitation', 'canConnectWithBlocking'];
  const totals = {};
  for (const name of methods) {
    const original = engine[name], total = totals[name] = { calls: 0, inclusiveMs: 0 };
    engine[name] = function(...args) {
      const start = performance.now(); total.calls++;
      try { return original.apply(this, args); } finally { total.inclusiveMs += performance.now() - start; }
    };
  }
  const metrics = totals.metrics = { calls: 0, inclusiveMs: 0 };
  const measureMetrics = e => {
    const start = performance.now(); metrics.calls++;
    try { return search.multiplayerMetrics(e); } finally { metrics.inclusiveMs += performance.now() - start; }
  };
  const candidates = [], started = performance.now();
  const diagnostics = search.visitPolicyCandidates(engine, actor, c => candidates.push(c), {
    before: measureMetrics(engine), featureReader: (e, p, point, before, previous) =>
      search.multiplayerMoveFeatures(e, p, point, before, measureMetrics(e), previous),
  });
  const elapsedMs = performance.now() - started;
  // Also require exact candidates/features against the normal native path.
  assert.deepEqual(candidates, search.fastPolicyCandidates(source));
  assert.deepEqual(saveState(source), beforeSource);
  assert.deepEqual(await hashes(), inputs);
  return { fixture: fixture.name ?? fixture.id, players: source.playerCount, size: source.gridSize,
    turn: source.turnCount, elapsedMs, totals, diagnostics, candidateCount: candidates.length,
    exactFeatures: true, callerUnchanged: true };
}
if (!isMainThread) {
  try { parentPort.postMessage({ result: await run() }); }
  catch (e) { parentPort.postMessage({ error: { name: e.name, message: e.message, stack: e.stack } }); }
} else {
  const output = resolve(process.argv[2] ?? '');
  assert(process.argv[2] && !existsSync(output), 'Provide a fresh output path');
  const inputs = await hashes();
  assert.equal(inputs[names.at(-1)], '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e');
  const fixtures = JSON.parse(await readFile(new URL(names.at(-1), root))).filter(f =>
    (f.state?.turnCount ?? f.actions?.length) === 128);
  assert.equal(fixtures.length, 4);
  const rows = [], started = performance.now();
  for (const fixture of fixtures) {
    assert(performance.now() - started < 40000, 'Overall diagnostic budget');
    const w = new Worker(new URL(import.meta.url), { workerData: { fixture, inputs } });
    try {
      rows.push(await new Promise((yes, no) => {
        const timer = setTimeout(() => no(new Error('10-second unit budget')), 10000);
        w.once('message', value => { clearTimeout(timer); value.error ? no(new Error(JSON.stringify(value.error))) : yes(value.result); });
        w.once('error', e => { clearTimeout(timer); no(e); });
        w.once('exit', code => { clearTimeout(timer); if (code) no(new Error(`Worker exited ${code}`)); });
      }));
    } finally { await w.terminate(); }
  }
  assert.deepEqual(await hashes(), inputs);
  const report = { schema: 'lifeline-policy-cost-diagnostic-v1', status: 'PASS_BOUNDED_DIAGNOSTIC',
    command: [process.execPath, ...process.argv.slice(1)], node: process.version, inputs,
    harnessSha256: sha(await readFile(new URL(import.meta.url))), elapsedMs: performance.now() - started, rows,
    limits: ['Inclusive method times overlap and contain instrumentation overhead.',
      'Four fixed existing diagnostic positions only; not a latency benchmark or strength result.'] };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, elapsedMs: report.elapsedMs, rows }));
}
