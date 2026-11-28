// Fixed-work, paired throughput check. Run only in an exclusive CPU window.
// This is not a browser latency test or an arena/strength test.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
const sha = x => createHash('sha256').update(x).digest('hex');
const manifestURL = new URL('./hard-settled-crawl-v1.manifest.json', import.meta.url);
const fixtureURL = new URL('../../../local_artifacts/multiplayer-20261022/latency/fixtures.json', import.meta.url);
const fixtureHash = '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e';
const hashes = async m => Object.fromEntries(await Promise.all(Object.keys(m.sourceHashes)
  .map(async n => [n, sha(await readFile(new URL(n, import.meta.url)))])));
const median = values => [...values].sort((a,b) => a-b)[Math.floor(values.length / 2)];
async function run() {
  const [{ GameEngine }, { saveState }, native, candidate] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'),
    import('./MultiplayerEdgeGeometrySearch.generated.mjs'), import('./MultiplayerSettledCrawlSearchV1.mjs')
  ]);
  const bytes = await readFile(fixtureURL); assert.equal(sha(bytes), fixtureHash);
  const fixtures = JSON.parse(bytes).filter(f => f.actions?.length === 128); assert.equal(fixtures.length, 4);
  for (const f of fixtures) {
    const source = new GameEngine({ ...(f.settings ?? f.state), deferTerritoryUpdates: true }); source._isReplayingBatch = true;
    for (const point of f.actions) assert((point === null ? source.skipTurn() : source.playMove(point)).success);
    const engines = { baseline: native.isolatedSearchEngine(source), candidate: candidate.isolatedSearchEngine(source) };
    const modules = { baseline: native, candidate }, originals = Object.fromEntries(Object.entries(engines).map(([k,e]) => [k, saveState(e)]));
    let expected;
    const measure = variant => {
      const engine = engines[variant], values = [], start = performance.now();
      modules[variant].visitPolicyCandidates(engine, engine.currentPlayer, value => values.push(value));
      const elapsedMs = performance.now() - start;
      if (!expected) expected = values; else assert.deepEqual(values, expected);
      assert.deepEqual(saveState(engine), originals[variant]);
      return elapsedMs;
    };
    // The same one warmup enumeration is performed for each variant. Cache
    // construction belongs to its first/cold observation, recorded separately.
    const firstOrder = source.playerCount % 2 ? ['baseline','candidate'] : ['candidate','baseline'];
    const cold = Object.fromEntries(firstOrder.map(variant => [variant, measure(variant)]));
    const pairs = [];
    for (let repeat = 0; repeat < 7; repeat++) {
      const order = (repeat + source.playerCount) % 2 ? ['candidate','baseline'] : ['baseline','candidate'];
      pairs.push({ repeat, order, ...Object.fromEntries(order.map(variant => [variant, measure(variant)])) });
    }
    const baselineMedianMs = median(pairs.map(p => p.baseline)), candidateMedianMs = median(pairs.map(p => p.candidate));
    const pairedMedianRatio = median(pairs.map(p => p.baseline / p.candidate)), candidateWins = pairs.filter(p => p.candidate < p.baseline).length;
    const improved = pairedMedianRatio >= 1.10 && candidateWins >= 6;
    const noMaterialRegression = candidateMedianMs <= baselineMedianMs * 1.05;
    parentPort.postMessage({ kind: 'ROW', row: { playerCount: source.playerCount, gridSize: source.gridSize,
      turnCount: source.turnCount, candidates: expected.length, cold, pairs, baselineMedianMs, candidateMedianMs,
      pairedMedianRatio, candidateWins, improved, noMaterialRegression, exactCandidatesAndFeatures: true, stateUnchanged: true } });
  }
}
if (!isMainThread) {
  try { await run(); parentPort.postMessage({ kind: 'COMPLETE' }); }
  catch (error) { parentPort.postMessage({ kind: 'FAILURE', error: { message: error.message, stack: error.stack } }); }
} else {
  const output = resolve(process.argv[2] ?? ''); assert(process.argv[2] && !existsSync(output), 'Fresh receipt path required');
  const bytes = await readFile(manifestURL), manifest = JSON.parse(bytes), inputs = await hashes(manifest);
  assert.deepEqual(inputs, manifest.sourceHashes);
  const rows = [], started = performance.now(), worker = new Worker(new URL(import.meta.url)); let error = null;
  try {
    await new Promise((yes, no) => {
      const timer = setTimeout(() => no(new Error('45-second benchmark budget')), 45000);
      worker.on('message', value => {
        if (value.kind === 'ROW') rows.push(value.row);
        else { clearTimeout(timer); value.kind === 'COMPLETE' ? yes() : no(new Error(JSON.stringify(value.error))); }
      });
      worker.once('error', e => { clearTimeout(timer); no(e); });
      worker.once('exit', code => { if (code) { clearTimeout(timer); no(new Error(`Worker exited ${code}`)); } });
    });
  } catch (e) { error = e.message; } finally { await worker.terminate(); }
  const unchanged = JSON.stringify(await hashes(manifest)) === JSON.stringify(inputs);
  const passed = !error && unchanged && rows.length === 4 && rows.every(r => r.noMaterialRegression)
    && rows.filter(r => r.playerCount >= 4).every(r => r.improved);
  const report = { schema: 'lifeline-hard-settled-crawl-throughput-v1', status: passed ? 'PASS_FIXED_WORK_THROUGHPUT' : 'FAIL_FIXED_WORK_THROUGHPUT',
    command: [process.execPath, ...process.argv.slice(1)], manifestSha256: sha(bytes), sourceHashes: inputs,
    sourceHashesUnchanged: unchanged, harnessSha256: sha(await readFile(new URL(import.meta.url))), fixtureSha256: fixtureHash,
    protocol: { repetitions: 7, warmupsPerVariant: 1, pairedOrder: 'alternate by player count and repeat',
      minimumPairedRatio: 1.10, minimumWinsOfSeven: 6, maximumMedianRegressionRatio: 1.05, outerBudgetMs: 45000 },
    rows, error, workerTerminated: true, elapsedMs: performance.now() - started,
    limits: ['Four preexisting diagnostic positions only; same full policy work, not a strength or all-state claim.',
      'Timing excludes construction, browser/resource loading, message transfer and UI work.',
      'Requires exclusive CPU timing; no score/root/depth/candidate change.'] };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, rows: rows.map(r => ({ players: r.playerCount, baseline: r.baselineMedianMs,
    candidate: r.candidateMedianMs, ratio: r.pairedMedianRatio, wins: r.candidateWins })), error }));
  if (!passed) process.exitCode = 1;
}
