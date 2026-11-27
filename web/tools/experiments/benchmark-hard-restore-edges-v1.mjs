// Fixed predeclared work and gates. Run once in an exclusive CPU window.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const fixture = new URL('../../../local_artifacts/multiplayer-20261022/latency/fixtures.json', import.meta.url);
const fixtureSha256 = '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e';
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const hashes = async inputs => Object.fromEntries(await Promise.all(Object.keys(inputs).map(async name =>
  [name, sha(await readFile(new URL(name, import.meta.url)))])));
async function run() {
  const [{ GameEngine }, { saveState }, baseline, candidate] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'),
    import('./MultiplayerEdgeGeometrySearch.generated.mjs'), import('./MultiplayerRestoreEdgesSearchV1.generated.mjs')
  ]);
  const bytes = await readFile(fixture); assert.equal(sha(bytes), fixtureSha256);
  const fixtures = JSON.parse(bytes).filter(row => row.actions?.length === 128); assert.equal(fixtures.length, 4);
  assert.deepEqual(fixtures.map(row => (row.settings ?? row.state).playerCount).sort(), [3, 4, 5, 6]);
  for (const row of fixtures) {
    const source = new GameEngine({ ...(row.settings ?? row.state), deferTerritoryUpdates: true }); source._isReplayingBatch = true;
    for (const point of row.actions) assert((point === null ? source.skipTurn() : source.playMove(point)).success);
    const engines = { baseline: baseline.isolatedSearchEngine(source), candidate: candidate.isolatedSearchEngine(source) };
    const modules = { baseline, candidate }, snapshots = Object.fromEntries(Object.entries(engines).map(([name, engine]) => [name, saveState(engine)]));
    let expected;
    const measure = name => {
      const values = [], engine = engines[name], start = performance.now();
      modules[name].visitPolicyCandidates(engine, engine.currentPlayer, value => values.push(value));
      const ms = performance.now() - start;
      if (expected) assert.deepEqual(values, expected); else expected = values;
      assert.deepEqual(saveState(engine), snapshots[name]); return ms;
    };
    const firstOrder = source.playerCount % 2 ? ['baseline', 'candidate'] : ['candidate', 'baseline'];
    const cold = Object.fromEntries(firstOrder.map(name => [name, measure(name)])), pairs = [];
    for (let i = 0; i < 7; i++) {
      const order = (i + source.playerCount) % 2 ? ['candidate', 'baseline'] : ['baseline', 'candidate'];
      pairs.push({ repeat: i, order, ...Object.fromEntries(order.map(name => [name, measure(name)])) });
    }
    const baselineMs = median(pairs.map(pair => pair.baseline)), candidateMs = median(pairs.map(pair => pair.candidate));
    const ratio = median(pairs.map(pair => pair.baseline / pair.candidate));
    const wins = pairs.filter(pair => pair.candidate < pair.baseline).length;
    parentPort.postMessage({ kind: 'ROW', row: { players: source.playerCount, size: source.gridSize, turn: source.turnCount,
      candidates: expected.length, cold, pairs, baselineMs, candidateMs, ratio, wins,
      improved: ratio >= 1.10 && wins >= 6, noMaterialRegression: candidateMs <= baselineMs * 1.05 } });
  }
}
if (!isMainThread) {
  try { await run(); parentPort.postMessage({ kind: 'COMPLETE' }); }
  catch (error) { parentPort.postMessage({ kind: 'FAILURE', message: error.message, stack: error.stack }); }
} else {
  assert(process.argv[2] && process.argv[3], 'Correctness receipt and fresh output path required');
  const correctnessPath = resolve(process.argv[2]), output = resolve(process.argv[3]); assert(!existsSync(output));
  const proofBytes = await readFile(correctnessPath), proof = JSON.parse(proofBytes);
  assert.equal(proof.schema, 'lifeline-hard-restore-edge-correctness-v1'); assert.equal(proof.status, 'PASS');
  const inputs = await hashes(proof.sourceHashes); assert.deepEqual(inputs, proof.sourceHashes);
  const harnessSha256 = sha(await readFile(new URL(import.meta.url)));
  const rows = [], start = performance.now(), worker = new Worker(new URL(import.meta.url)); let error = null;
  try {
    await new Promise((yes, no) => {
      const timer = setTimeout(() => no(new Error('45-second benchmark limit')), 45000);
      worker.on('message', value => {
        if (value.kind === 'ROW') rows.push(value.row);
        else { clearTimeout(timer); value.kind === 'COMPLETE' ? yes() : no(new Error(value.stack ?? value.message)); }
      });
      worker.once('error', value => { clearTimeout(timer); no(value); });
      worker.once('exit', code => { if (code) { clearTimeout(timer); no(new Error(`Exit ${code}`)); } });
    });
  } catch (value) { error = value.message; } finally { await worker.terminate(); }
  const unchanged = JSON.stringify(await hashes(inputs)) === JSON.stringify(inputs)
    && sha(await readFile(new URL(import.meta.url))) === harnessSha256;
  const passed = !error && unchanged && JSON.stringify(rows.map(row => row.players).sort()) === '[3,4,5,6]'
    && rows.every(row => row.noMaterialRegression)
    && rows.filter(row => row.players >= 4).every(row => row.improved);
  const report = { schema: 'lifeline-hard-restore-edge-throughput-v1', status: passed ? 'PASS' : 'FAIL',
    command: [process.execPath, ...process.argv.slice(1)], correctnessRef: { path: correctnessPath, sha256: sha(proofBytes) },
    sourceHashes: inputs, sourceHashesUnchanged: unchanged, harnessSha256,
    fixtureSha256, protocol: { repetitions: 7, warmups: 1, minimumRatio: 1.10, minimumWins: 6, maximumMedianRegression: 1.05,
      budgetMs: 45000, completeUnchangedCandidatesAndFeatures: true, baseline: 'accepted EdgeGeometry' },
    rows, error, elapsedMs: performance.now() - start, workerTerminated: true,
    boundary: 'Four existing large late diagnostic positions; enumeration only. No construction, Worker/UI, full-game or playing-strength claim.' };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, rows: rows.map(({ players, ratio, wins }) => ({ players, ratio, wins })), error }));
  if (!passed) process.exitCode = 1;
}
