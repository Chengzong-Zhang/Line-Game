// Bounded correctness only; never starts the separate one-shot benchmark.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fixtureURL = new URL('../../../local_artifacts/multiplayer-20261022/latency/fixtures.json', import.meta.url);
const fixtureSha256 = '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e';
const sources = ['./verify-hard-restore-edges-v1.mjs', './NativeRestoreEdgesV1.mjs', './MultiplayerRestoreEdgesSearchV1.generated.mjs',
  './MultiplayerEdgeGeometrySearch.generated.mjs', './NativeEdgeGeometryV1.mjs',
  '../../web前端/GameEngine.js', '../../web前端/AIEngine.js', '../../web前端/MultiplayerSearch.js'];
const sourceHashes = async () => Object.fromEntries(await Promise.all(sources.map(async path =>
  [path, hash(await readFile(new URL(path, import.meta.url)))])));

async function verify() {
  const [{ GameEngine, PointState }, { saveState, restoreState }, baseline, candidate, { installNativeRestoreEdges }] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'),
    import('./MultiplayerEdgeGeometrySearch.generated.mjs'), import('./MultiplayerRestoreEdgesSearchV1.generated.mjs'),
    import('./NativeRestoreEdgesV1.mjs')
  ]);
  const bytes = await readFile(fixtureURL); assert.equal(hash(bytes), fixtureSha256);
  const fixtures = JSON.parse(bytes).filter(row => row.actions?.length === 128);
  assert.equal(fixtures.length, 4);
  const counts = [];
  const cloneNative = source => {
    const copy = new GameEngine({ gridSize: source.gridSize, playerCount: source.playerCount,
      boardShape: source.boardShape, initialPositions: source.initialPositions,
      startPlayer: source.startPlayer, rulesVersion: source.rulesVersion, deferTerritoryUpdates: true });
    restoreState(copy, saveState(source)); return copy;
  };
  const refs = engine => ({ grid: engine.grid, undo: engine._moveProbeUndo,
    hash: Object.getOwnPropertyDescriptor(engine, '_computeStateHash'),
    restore: Object.getOwnPropertyDescriptor(engine, '_restoreEdges') });
  const restored = (engine, state, references) => {
    assert.deepEqual(saveState(engine), state); assert.equal(engine.grid, references.grid);
    assert.equal(engine._moveProbeUndo, references.undo);
    assert.deepEqual(Object.getOwnPropertyDescriptor(engine, '_computeStateHash'), references.hash);
    assert.deepEqual(Object.getOwnPropertyDescriptor(engine, '_restoreEdges'), references.restore);
  };
  const check = (source, label, expectRestore = false) => {
    const original = saveState(source), engine = candidate.isolatedSearchEngine(source);
    const state = saveState(engine), reference = refs(engine), expected = baseline.fastPolicyCandidates(source), actual = [];
    const originalRestore = engine._restoreEdges;
    let restoreCalls = 0;
    engine._restoreEdges = function(...args) { restoreCalls++; return originalRestore.apply(this, args); };
    try { candidate.visitPolicyCandidates(engine, engine.currentPlayer, value => actual.push(value)); }
    finally { Object.defineProperty(engine, '_restoreEdges', reference.restore); }
    assert.deepEqual(actual, expected); assert.deepEqual(saveState(source), original);
    restored(engine, state, reference);
    if (expectRestore) assert(restoreCalls > 0, 'Late fixture must exercise restoration');
    parentPort.postMessage({ kind: 'CASE', label, candidates: actual.length, restoreCalls });
  };
  const focus = (source, kind) => {
    const expected = cloneNative(source), actual = cloneNative(source);
    const cache = installNativeRestoreEdges(actual, { maximumEntries: 1 });
    const available = source.activePlayers.flatMap(player => [...source.edges[player]].map(edge => {
      const endpoints = edge.split('|').map(key => key.split(',').map(Number));
      return { player, edge, endpoints, points: source.getLinePoints(...endpoints) };
    })).filter(row => row.points.length >= 4);
    assert(available.length, 'Focused cases need a long native edge');
    let { player, edge, endpoints, points } = available[0];
    let snapshot = [edge];
    if (kind === 'non-collinear') {
      endpoints = [source.validPositions[0], source.validPositions.find(point => !source.canConnect(source.validPositions[0], point))];
      assert(endpoints[1]); edge = source._edgeKey(...endpoints); snapshot = [edge]; points = [];
    }
    if (kind === 'snapshot-order') {
      const owner = source.activePlayers.find(value => [...source.edges[value]].length >= 3); assert(owner);
      player = owner; snapshot = [...source.edges[owner]].slice(0, 3).reverse();
    }
    for (const engine of [expected, actual]) {
      const own = engine._getPlayerStates(player), enemy = engine._getPlayerStates(engine._getOpponents(player)[0]);
      for (const value of snapshot) engine._getEdges(player).delete(value);
      if (kind === 'snapshot-order') {
        for (const value of snapshot) {
          const ends = value.split('|').map(key => key.split(',').map(Number));
          for (const point of engine.getLinePoints(...ends)) {
            if (engine._getState(point) === own.line) engine._setState(point, PointState.EMPTY);
          }
        }
      } else {
        for (const point of points.slice(1, -1)) engine._setState(point, PointState.EMPTY);
        for (const point of endpoints) engine._setState(point, own.node);
        if (kind === 'friendly-interior') engine._setState(points[1], own.node);
        if (kind === 'late-line-blocker') engine._setState(points.at(-2), enemy.line);
        if (kind === 'late-node-blocker') engine._setState(points.at(-2), enemy.node);
        if (kind === 'missing-endpoint') engine._setState(endpoints[0], PointState.EMPTY);
        if (kind === 'already-present') engine._getEdges(player).add(edge);
      }
      engine._moveProbeUndo = new Map();
    }
    expected._restoreEdges(player, new Set(snapshot));
    actual._restoreEdges(player, new Set(snapshot));
    assert.deepEqual(saveState(actual), saveState(expected));
    // Map equality ignores insertion order; compare entries to retain exact
    // original endpoint/empty writes and first-write undo ordering.
    assert.deepEqual([...actual._moveProbeUndo], [...expected._moveProbeUndo]);
    const writes = expected._moveProbeUndo.size;
    if (['empty-gap', 'friendly-interior', 'snapshot-order'].includes(kind)) assert(writes > 0);
    else assert.equal(writes, 0, 'Rejected/already present restoration must not write');
    if (kind === 'empty-gap') assert.equal(writes, points.length, 'Both endpoint writes must remain');
    if (kind === 'friendly-interior') assert.equal(writes, points.length - 1, 'Existing own interior node stays untouched');
    if (kind === 'snapshot-order') assert(cache.stats.evictions > 0 && cache.size === 1);
    parentPort.postMessage({ kind: 'CASE', label: `p${source.playerCount}-restore-${kind}`, writes, cache: { ...cache.stats, size: cache.size } });
  };
  for (const fixture of fixtures) {
    const source = new GameEngine({ ...(fixture.settings ?? fixture.state), deferTerritoryUpdates: true });
    counts.push(source.playerCount); source._isReplayingBatch = true;
    for (const [i, point] of fixture.actions.entries()) {
      assert((point === null ? source.skipTurn() : source.playMove(point)).success);
      if ([31, 63, 127].includes(i)) check(source, `p${source.playerCount}-ply${i + 1}`, i === 127);
    }
    const before = saveState(source), engine = candidate.isolatedSearchEngine(source), state = saveState(engine), reference = refs(engine);
    const injected = new Error('injected feature failure');
    assert.throws(() => candidate.visitPolicyCandidates(engine, engine.currentPlayer, () => {}, {
      featureReader: () => { throw injected; }
    }), error => error === injected);
    restored(engine, state, reference);
    parentPort.postMessage({ kind: 'CASE', label: `p${source.playerCount}-exception-restoration` });
    const first = baseline.fastPolicyCandidates(source)[0]?.point; assert(first);
    const played = baseline.isolatedSearchEngine(source), history = new Set(played.historyHashes);
    assert(played.playMove(first).success);
    const added = [...played.historyHashes].filter(value => !history.has(value)); assert.equal(added.length, 1);
    source.historyHashes.add(added[0]); assert.equal(source._evaluateMove(first).reason, 'SUPERKO_VIOLATION');
    check(source, `p${source.playerCount}-full-superko`, true);
    source.historyHashes.delete(added[0]); assert.deepEqual(saveState(source), before);
    const broken = cloneNative(source);
    const long = broken.activePlayers.flatMap(player => [...broken.edges[player]])
      .map(value => value.split('|').map(key => key.split(',').map(Number)))
      .find(ends => broken.getLinePoints(...ends).length > 2);
    assert(long); broken._setState(broken.getLinePoints(...long)[1], PointState.EMPTY);
    check(broken, `p${source.playerCount}-preexisting-broken-edge`);
    for (const kind of ['empty-gap', 'friendly-interior', 'late-line-blocker', 'late-node-blocker',
      'missing-endpoint', 'already-present', 'non-collinear', 'snapshot-order']) focus(source, kind);
  }
  assert.deepEqual(counts.sort(), [3, 4, 5, 6]);
  const guarded = new GameEngine({ playerCount: 3, gridSize: 5, rulesVersion: 'territory-v2' });
  const originalSet = guarded._setState;
  guarded._setState = function(...args) { return originalSet.apply(this, args); };
  assert.throws(() => installNativeRestoreEdges(guarded), /requires native _setState/);
  delete guarded._setState; installNativeRestoreEdges(guarded);
  guarded._setState = () => {};
  assert.throws(() => guarded._restoreEdges(guarded.currentPlayer, new Set()), /Native restoration methods changed/);
  parentPort.postMessage({ kind: 'CASE', label: 'native-install-and-runtime-guards' });
}
if (!isMainThread) {
  try { await verify(); parentPort.postMessage({ kind: 'COMPLETE' }); }
  catch (error) { parentPort.postMessage({ kind: 'FAILURE', message: error.message, stack: error.stack }); }
} else {
  assert(process.argv[2], 'Fresh receipt path required'); const output = resolve(process.argv[2]);
  assert(!existsSync(output)); const inputs = await sourceHashes(), rows = [], started = performance.now();
  assert.equal(inputs['./NativeEdgeGeometryV1.mjs'], 'ee1d98a1046ee1a5165a0db03db79bda91d4f810a58843fcd8403e51d0ceaccf');
  assert.equal(inputs['./MultiplayerEdgeGeometrySearch.generated.mjs'], 'b6fcc70b462a56ce48b60284abedf36dabf400a88fa27115e5c702f25e2483d3');
  const parentSearch = await readFile(new URL('./MultiplayerEdgeGeometrySearch.generated.mjs', import.meta.url), 'utf8');
  assert.equal(await readFile(new URL('./MultiplayerRestoreEdgesSearchV1.generated.mjs', import.meta.url), 'utf8'),
    parentSearch.replaceAll('installNativeEdgeGeometry', 'installNativeRestoreEdges')
      .replace('./NativeEdgeGeometryV1.mjs', './NativeRestoreEdgesV1.mjs'));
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
  const passed = !error && unchanged && rows.length === 57;
  const report = { schema: 'lifeline-hard-restore-edge-correctness-v1', status: passed ? 'PASS' : 'FAIL',
    command: [process.execPath, ...process.argv.slice(1)], sourceHashes: inputs, sourceHashesUnchanged: unchanged,
    fixtureSha256, rows, error, elapsedMs: performance.now() - started, workerTerminated: true,
    boundary: 'Private native engines only. Full candidate/feature equality and focused native restoration comparisons; no full-runtime, performance, strength or promotion claim.' };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, checks: rows.length, error, elapsedMs: report.elapsedMs }));
  if (!passed) process.exitCode = 1;
}
