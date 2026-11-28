// Read-only, bounded call-count diagnostic. Instrumented timings are not latency evidence.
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
const hashes = async () => Object.fromEntries(await Promise.all(names.map(async name =>
  [name, sha(await readFile(new URL(name, root)))])));
async function run() {
  const { fixture, inputs } = workerData;
  assert.deepEqual(await hashes(), inputs);
  const [{ GameEngine }, { restoreState, saveState }, protocol, search] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'),
    import('../../web前端/AIStateProtocol.js'), import('../../web前端/MultiplayerSearch.js')]);
  const s = fixture.state, source = new GameEngine({ ...s, deferTerritoryUpdates: true });
  restoreState(source, { ...s, grid: new Map(s.gridEntries),
    edges: protocol.deserializeEngineEdges(s, source.activePlayers),
    historyHashes: new Set(s.historyHashes), resignedPlayers: new Set(s.resignedPlayers),
    cachedTerritories: source.cachedTerritories });
  const beforeSource = saveState(source), engine = search.isolatedSearchEngine(source);
  const beforeProbe = saveState(engine), totals = {};
  const methods = ['_evaluateMove', '_addNode', '_connectAllCrawl', '_handleBlockingAttack',
    '_getOpponentConnectedPieces', '_cleanupBrokenEdges', '_restoreEdges', '_getPlayerNodes',
    'getLinePoints', 'canConnectWithBlocking', '_computeStateHash'];
  for (const name of methods) {
    const original = engine[name], total = totals[name] = { calls: 0, inclusiveMs: 0 };
    engine[name] = function(...args) {
      const start = performance.now(); total.calls++;
      try { return original.apply(this, args); }
      finally { total.inclusiveMs += performance.now() - start; }
    };
  }
  const candidates = [], started = performance.now();
  const diagnostics = search.visitPolicyCandidates(engine, engine.currentPlayer, c => candidates.push(c));
  const elapsedMs = performance.now() - started;
  assert.deepEqual(candidates, search.fastPolicyCandidates(source));
  assert.deepEqual(saveState(engine), beforeProbe);
  assert.deepEqual(saveState(source), beforeSource);
  assert.deepEqual(await hashes(), inputs);
  return { players: source.playerCount, size: source.gridSize, turn: source.turnCount,
    candidateCount: candidates.length, totals, diagnostics, elapsedMs,
    exactCandidatesAndFeatures: true, sourceAndProbeStateUnchanged: true };
}
if (!isMainThread) {
  try { parentPort.postMessage({ result: await run() }); }
  catch (e) { parentPort.postMessage({ error: { message: e.message, stack: e.stack } }); }
} else {
  const output = resolve(process.argv[2] ?? '');
  assert(process.argv[2] && !existsSync(output), 'Fresh output required');
  const inputs = await hashes();
  assert.equal(inputs[names.at(-1)], '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e');
  const fixtures = JSON.parse(await readFile(new URL(names.at(-1), root))).filter(f => f.state.turnCount === 128);
  assert.equal(fixtures.length, 4);
  const rows = [], started = performance.now(); let error = null;
  for (const fixture of fixtures) {
    const remaining = 20000 - (performance.now() - started);
    if (remaining <= 0) { error = '20-second overall diagnostic budget'; break; }
    const worker = new Worker(new URL(import.meta.url), { workerData: { fixture, inputs } });
    try {
      rows.push(await new Promise((yes, no) => {
        const timer = setTimeout(() => no(new Error('Bounded diagnostic expired')), Math.min(5000, remaining));
        worker.once('message', value => { clearTimeout(timer); value.error ? no(new Error(JSON.stringify(value.error))) : yes(value.result); });
        worker.once('error', e => { clearTimeout(timer); no(e); });
        worker.once('exit', code => { if (code) { clearTimeout(timer); no(new Error(`Worker exited ${code}`)); } });
      }));
    } catch (e) { error = e.message; break; }
    finally { await worker.terminate(); }
  }
  const sourceHashesUnchanged = JSON.stringify(await hashes()) === JSON.stringify(inputs);
  const report = { schema: 'lifeline-policy-deep-diagnostic-v1',
    status: !error && sourceHashesUnchanged && rows.length === 4 ? 'PASS_BOUNDED_DIAGNOSTIC' : 'FAIL_BOUNDED_DIAGNOSTIC',
    command: [process.execPath, ...process.argv.slice(1)], node: process.version, inputs,
    harnessSha256: sha(await readFile(new URL(import.meta.url))), sourceHashesUnchanged,
    elapsedMs: performance.now() - started, rows, error, workersTerminated: true,
    limits: ['Instrumented inclusive costs overlap and include wrapper overhead; no exclusive timing claim.',
      'Four preexisting size15 turn128 diagnostic states only; no strength or universal-latency claim.'] };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, elapsedMs: report.elapsedMs, rows, error }));
  if (error || !sourceHashesUnchanged) process.exitCode = 1;
}
