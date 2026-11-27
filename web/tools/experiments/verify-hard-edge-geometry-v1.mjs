import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
const sha = x => createHash('sha256').update(x).digest('hex');
const manifestURL = new URL('./hard-edge-geometry-v1.manifest.json', import.meta.url);
const fixtureURL = new URL('../../../local_artifacts/multiplayer-20261022/latency/fixtures.json', import.meta.url);
const fixtureHash = '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e';
const hashes = async m => Object.fromEntries(await Promise.all(Object.keys(m.sourceHashes)
  .map(async n => [n, sha(await readFile(new URL(n, import.meta.url)))])));
const stable = x => JSON.stringify(x, (_, value) => value instanceof Map ? [...value]
  : value instanceof Set ? [...value] : typeof value === 'number' && !Number.isFinite(value) ? String(value) : value);

async function verify() {
  const [{ GameEngine }, { saveState, restoreState }, native, candidate, { installNativeEdgeGeometry },
    { MultiplayerRolloutAI: Original }, { MultiplayerRolloutAI: Cached }] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'), import('../../web前端/MultiplayerSearch.js'),
    import('./MultiplayerEdgeGeometrySearch.generated.mjs'), import('./NativeEdgeGeometryV1.mjs'),
    import('./MultiplayerHardDeferredRootRollout.generated.mjs'), import('./MultiplayerHardEdgeGeometryRollout.generated.mjs')
  ]);
  const record = (name, details = {}) => parentPort.postMessage({ kind: 'CASE', row: { name, pass: true, ...details } });
  const create = (players, size = 5) => {
    const e = new GameEngine({ playerCount: players, gridSize: size, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
    e._isReplayingBatch = true; return e;
  };
  const compareState = (a, b) => assert.equal(stable(saveState(a)), stable(saveState(b)));
  const fixturesBytes = await readFile(fixtureURL); assert.equal(sha(fixturesBytes), fixtureHash);
  const fixtures = JSON.parse(fixturesBytes).filter(f => (f.state?.turnCount ?? f.actions?.length) === 128);
  assert.equal(fixtures.length, 4);
  for (const f of fixtures) {
    assert(Array.isArray(f.actions));
    const a = new GameEngine({ ...(f.settings ?? f.state), deferTerritoryUpdates: true });
    const b = new GameEngine({ ...(f.settings ?? f.state), deferTerritoryUpdates: true });
    a._isReplayingBatch = b._isReplayingBatch = true;
    const cache = installNativeEdgeGeometry(b, { maximumEntries: 32 });
    let attacks = 0, probes = 0;
    for (const [index, point] of f.actions.entries()) {
      if (point !== null && a._getOpponents(a.currentPlayer).some(p => a._getState(point) === a._getPlayerStates(p).line)) attacks++;
      const first = point === null ? a.skipTurn() : a.playMove(point);
      const next = point === null ? b.skipTurn() : b.playMove(point);
      assert.deepEqual(next, first); assert(first.success); compareState(a, b);
      if ([31,63,127].includes(index)) {
        const before = stable(saveState(a)), refs = Object.entries(a);
        const expected = native.fastPolicyCandidates(a), actual = candidate.fastPolicyCandidates(a);
        assert.deepEqual(actual, expected); probes += actual.length;
        assert.equal(stable(saveState(a)), before); assert.deepEqual(Object.keys(a), refs.map(([k]) => k));
        for (const [k, value] of refs) assert.equal(a[k], value, `Caller reference ${k}`);
      }
    }
    assert(attacks > 0 && probes > 0 && cache.stats.hits > 0 && cache.stats.evictions > 0);
    assert(cache.size <= 32);
    record(`p${a.playerCount}-128-native-actions-ordered-state-and-all-features`, { attacks, probes, ...cache.stats });
    const source = candidate.isolatedSearchEngine(a), before = stable(saveState(source));
    const failure = new Error('injected feature read failure');
    assert.throws(() => candidate.visitPolicyCandidates(source, source.currentPlayer, () => {},
      { featureReader: () => { throw failure; } }), error => error === failure);
    assert.equal(stable(saveState(source)), before);
    const legal = native.fastPolicyCandidates(a), point = legal[0].point, after = native.isolatedSearchEngine(a);
    const old = new Set(after.historyHashes); assert(after.playMove(point).success);
    const appended = [...after.historyHashes].filter(hash => !old.has(hash)); assert.equal(appended.length, 1);
    a.historyHashes.add(appended[0]);
    assert.equal(candidate.isolatedSearchEngine(a)._evaluateMove(point).reason, 'SUPERKO_VIOLATION');
    assert.deepEqual(candidate.fastPolicyCandidates(a), native.fastPolicyCandidates(a));
    record(`p${a.playerCount}-exceptions-restored-and-complete-superko-preserved`);
    // Mutate occupancy after warming the cache; broken/disconnected edges must
    // be removed exactly as in the native implementation, including set order.
    for (const who of b.activePlayers) {
      const original = native.isolatedSearchEngine(b), cached = candidate.isolatedSearchEngine(b);
      cached._getOpponentConnectedPieces(who); restoreState(cached, saveState(original));
      const occupied = original.validPositions.find(p => original._getState(p) === original._getPlayerStates(who).line);
      if (occupied) { original._setState(occupied, 0); cached._setState(occupied, 0); }
      const expected = [...original._getOpponentConnectedPieces(who)], actual = [...cached._getOpponentConnectedPieces(who)];
      assert.deepEqual(actual, expected); compareState(original, cached);
      original._setState(original.initialPositions[who], 0); cached._setState(cached.initialPositions[who], 0);
      assert.deepEqual([...cached._getOpponentConnectedPieces(who)], [...original._getOpponentConnectedPieces(who)]);
      compareState(original, cached);
    }
    record(`p${a.playerCount}-live-occupancy-breakage-and-missing-root`);
  }
  const changed = create(4); installNativeEdgeGeometry(changed); changed.gridSize++;
  assert.throws(() => changed._cleanupBrokenEdges(changed.currentPlayer), /contract changed/);
  const custom = create(4); custom._getState = () => 0;
  assert.throws(() => installNativeEdgeGeometry(custom), /requires native/);
  const customLine = create(4); installNativeEdgeGeometry(customLine); customLine.getLinePoints = () => [];
  assert.throws(() => customLine._getOpponentConnectedPieces(customLine.currentPlayer), /contract changed/);
  record('changed-geometry-and-custom-methods-rejected');
  const work = stats => Object.fromEntries(['policyCandidates', 'simulatedActions', 'terminalLeaves', 'evaluatedLeaves',
    'completedPhases', 'legalRoots', 'completedRootComparisons', 'anytimePhases', 'decisionSource', 'selectedEvaluation',
    'usedFallback', 'acceptedPartialImprovements'].map(k => [k, stats[k]]));
  for (const players of [3,4,5,6]) {
    const source = create(players);
    for (let step = 0; step < 2; step++) assert(source.playMove(source.getLegalMoves()[0].point).success);
    const before = stable(saveState(source));
    const spec = JSON.parse(await readFile(new URL(players === 3 ? '../../web前端/assets/research-ai/three-player-policy-v1.json'
      : '../../web前端/assets/research-ai/hex-player-policy-v1.json', import.meta.url)));
    const options = { basePolicy: spec, responsePolicies: [spec], timeMs: Infinity, nodeBudget: 2000,
      rolloutPlies: [12,24], publishCompletedComparisons: true, traceComparisons: true };
    const a = new Original(options), b = new Cached(options);
    assert.equal(stable(b.getTopMoves(source, source.currentPlayer, 5)), stable(a.getTopMoves(source, source.currentPlayer, 5)));
    assert.equal(stable(work(b.lastSearch)), stable(work(a.lastSearch)));
    assert(b.lastSearch.completedRootComparisons > 0); assert.equal(stable(saveState(source)), before);
    const original = native.isolatedSearchEngine(source), cached = candidate.isolatedSearchEngine(source);
    for (let step = 0; step < players && !original.gameOver; step++) {
      assert(original.skipTurn().success); assert(cached.skipTurn().success); compareState(original, cached);
    }
    assert(original.gameOver); original._updateTerritories(); cached._updateTerritories();
    assert.deepEqual(cached.cachedTerritories, original.cachedTerritories);
    record(`p${players}-fixed-work-output-comparisons-and-terminal-area`, { comparisons: b.lastSearch.completedRootComparisons });
  }
}
if (!isMainThread) {
  try { await verify(); parentPort.postMessage({ kind: 'COMPLETE' }); }
  catch (error) { parentPort.postMessage({ kind: 'FAILURE', error: { message: error.message, stack: error.stack } }); }
} else {
  const output = resolve(process.argv[2] ?? ''); assert(process.argv[2] && !existsSync(output), 'Fresh receipt path required');
  const bytes = await readFile(manifestURL), manifest = JSON.parse(bytes), inputs = await hashes(manifest);
  assert.deepEqual(inputs, manifest.sourceHashes);
  const rows = [], started = performance.now(), worker = new Worker(new URL(import.meta.url)); let error = null;
  try {
    await new Promise((yes, no) => {
      const timer = setTimeout(() => no(new Error('45-second verifier budget')), 45000);
      worker.on('message', value => {
        if (value.kind === 'CASE') rows.push(value.row);
        else { clearTimeout(timer); value.kind === 'COMPLETE' ? yes() : no(new Error(JSON.stringify(value.error))); }
      });
      worker.once('error', e => { clearTimeout(timer); no(e); });
      worker.once('exit', code => { if (code) { clearTimeout(timer); no(new Error(`Worker exited ${code}`)); } });
    });
  } catch (e) { error = e.message; } finally { await worker.terminate(); }
  const unchanged = stable(await hashes(manifest)) === stable(inputs);
  const report = { schema: 'lifeline-hard-edge-geometry-correctness-v1', status: !error && unchanged ? 'PASS_ISOLATED_EDGE_GEOMETRY' : 'FAIL_ISOLATED_EDGE_GEOMETRY',
    command: [process.execPath, ...process.argv.slice(1)], manifestSha256: sha(bytes), sourceHashes: inputs, sourceHashesUnchanged: unchanged,
    fixtureSha256: fixtureHash, harnessSha256: sha(await readFile(new URL(import.meta.url))), workerTerminated: true,
    elapsedMs: performance.now() - started, rows, error,
    limits: ['Exact rule/feature/fixed-work checks only. No timing, strength, browser or integration claim.'] };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, checks: rows.length, elapsedMs: report.elapsedMs, error }));
  if (error || !unchanged) process.exitCode = 1;
}
