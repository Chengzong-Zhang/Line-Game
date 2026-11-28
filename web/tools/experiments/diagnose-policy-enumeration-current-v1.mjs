// One bounded attribution pass on the currently accepted EdgeGeometry path.
// Instrumented costs are not benchmark, speedup or playing-strength evidence.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const FIXTURE = 'local_artifacts/multiplayer-20261022/latency/fixtures.json';
const FIXTURE_SHA = '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e';
const MAXIMUM_WALL_MS = 30000;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function sourceHashes() {
  const pending = ['web/tools/experiments/diagnose-policy-enumeration-current-v1.mjs',
    'web/web前端/MultiplayerSearch.js', 'web/web前端/AIEngine.js', 'web/web前端/AIStateProtocol.js'];
  const result = {}, pattern = /(?:\bfrom\s*|\bimport\s*\()\s*['"](\.[^'"]+)['"]/g;
  while (pending.length) {
    const name = resolve(ROOT, pending.pop()); if (result[name]) continue;
    const bytes = await readFile(name); result[name] = sha(bytes);
    for (const match of bytes.toString('utf8').matchAll(pattern)) {
      const dependency = resolve(dirname(name), match[1].split('?')[0]);
      if (/\.(?:mjs|js)$/.test(dependency)) pending.push(dependency);
    }
  }
  return result;
}

function profiler() {
  const stack = [], totals = new Map(), paths = new Map();
  const add = (map, key, inclusiveMs, exclusiveMs) => {
    const total = map.get(key) ?? { calls: 0, inclusiveMs: 0, exclusiveMs: 0, maximumInclusiveMs: 0 };
    total.calls++; total.inclusiveMs += inclusiveMs; total.exclusiveMs += exclusiveMs;
    total.maximumInclusiveMs = Math.max(total.maximumInclusiveMs, inclusiveMs); map.set(key, total);
  };
  const measure = (name, operation) => {
    const parent = stack.at(-1), frame = { name, childMs: 0, path: parent ? `${parent.path}>${name}` : name };
    const started = performance.now(); stack.push(frame);
    try { return operation(); }
    finally {
      const inclusiveMs = performance.now() - started, exclusiveMs = inclusiveMs - frame.childMs;
      assert.equal(stack.pop(), frame); assert(exclusiveMs >= -1e-6, 'Negative exclusive interval');
      if (parent) parent.childMs += inclusiveMs;
      add(totals, name, inclusiveMs, exclusiveMs); add(paths, frame.path, inclusiveMs, exclusiveMs);
    }
  };
  return { measure, finish() {
    assert.equal(stack.length, 0); const total = totals.get('enumeration'); assert.equal(total.calls, 1);
    const exclusiveSumMs = [...totals.values()].reduce((sum, row) => sum + row.exclusiveMs, 0);
    assert(Math.abs(exclusiveSumMs - total.inclusiveMs) < 1e-6, 'Exclusive accounting does not partition enumeration');
    return { totals: Object.fromEntries(totals), callPaths: Object.fromEntries(paths),
      enumerationInclusiveMs: total.inclusiveMs, exclusiveSumMs,
      exclusiveAccountingResidualMs: total.inclusiveMs - exclusiveSumMs,
      largestExclusive: [...totals].map(([name, row]) => ({ name, ...row, share: row.exclusiveMs / total.inclusiveMs }))
        .sort((a, b) => b.exclusiveMs - a.exclusiveMs) };
  } };
}

async function observe() {
  const [{ GameEngine }, { restoreState }, protocol, search] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'),
    import('../../web前端/AIStateProtocol.js'), import('../../web前端/MultiplayerSearch.js')]);
  const serialize = engine => JSON.stringify(protocol.serializeEngineState(engine));
  const guardedNames = ['_getState', 'getLinePoints', 'canConnect', 'isValidPosition'];
  const methods = {
    _evaluateMove: 'native.probe', _addNode: 'native.addNode', _handleBlockingAttack: 'native.attack',
    _getOpponentConnectedPieces: 'edgeGeometry.connectivity', _cleanupBrokenEdges: 'edgeGeometry.cleanup',
    _restoreEdges: 'native.restoreEdges', _connectAllCrawl: 'native.crawl', _computeStateHash: 'native.hash',
    _getPlayerNodes: 'native.nodes', _getStateHashOrder: 'native.hashOrder',
    canConnectWithBlocking: 'native.canConnectWithBlocking', _getCrawlRays: 'native.crawlRays',
    _checkThreePointLimitation: 'native.threePointLimit', _isInProtectionZone: 'native.protection'
  };
  for (const row of workerData.fixtures) {
    const rowStarted = performance.now(), state = row.state;
    const source = new GameEngine({ ...state, deferTerritoryUpdates: true });
    restoreState(source, { ...state, grid: new Map(state.gridEntries),
      edges: protocol.deserializeEngineEdges(state, source.activePlayers),
      historyHashes: new Set(state.historyHashes), resignedPlayers: new Set(state.resignedPlayers ?? []),
      cachedTerritories: source.cachedTerritories });
    source._isReplayingBatch = true;
    assert.equal(source.gridSize, 15); assert.equal(source.turnCount, 128);
    assert.equal(source.boardShape, source.playerCount === 3 ? 'triangle' : 'hexagon');
    const sourceBefore = serialize(source), baseline = search.isolatedSearchEngine(source), engine = search.isolatedSearchEngine(source);
    const baselineBefore = serialize(baseline), engineBefore = serialize(engine), expected = [], actual = [];
    const baselineDiagnostics = {}, observedDiagnostics = {};
    const baselineStarted = performance.now();
    search.visitPolicyCandidates(baseline, baseline.currentPlayer, item => expected.push(item), { diagnostics: baselineDiagnostics });
    const referenceEnumerationMs = performance.now() - baselineStarted;
    assert.equal(serialize(baseline), baselineBefore);
    for (const name of guardedNames) assert.equal(engine[name], GameEngine.prototype[name]);
    const p = profiler(), originals = new Map();
    for (const [name, label] of Object.entries(methods)) {
      const original = engine[name], descriptor = Object.getOwnPropertyDescriptor(engine, name);
      originals.set(name, { original, descriptor });
      engine[name] = function(...args) { return p.measure(label, () => original.apply(this, args)); };
    }
    const measuredStarted = performance.now(); let measuredWallMs;
    try {
      p.measure('enumeration', () => {
        const before = p.measure('metrics.before', () => search.multiplayerMetrics(engine));
        search.visitPolicyCandidates(engine, engine.currentPlayer, item => actual.push(item), {
          before, diagnostics: observedDiagnostics,
          featureReader: (owned, player, point, originalMetrics, previous) => p.measure('featureReader', () => {
            const after = p.measure('metrics.after', () => search.multiplayerMetrics(owned));
            return p.measure('features.vector', () => search.multiplayerMoveFeatures(owned, player, point, originalMetrics, after, previous));
          })
        });
      });
    } finally {
      measuredWallMs = performance.now() - measuredStarted;
      for (const [name, { descriptor }] of originals) {
        if (descriptor) Object.defineProperty(engine, name, descriptor); else delete engine[name];
      }
    }
    for (const [name, { original }] of originals) assert.equal(engine[name], original, `Method not restored: ${name}`);
    for (const name of guardedNames) assert.equal(engine[name], GameEngine.prototype[name], `Guarded method changed: ${name}`);
    assert.equal(serialize(engine), engineBefore, 'Instrumented engine state changed');
    assert.equal(serialize(source), sourceBefore, 'Source state changed');
    assert.deepEqual(actual, expected, 'Complete ordered candidates/16 features changed');
    assert.deepEqual(observedDiagnostics, baselineDiagnostics, 'Native legal/hash outcomes changed');
    assert(expected.every(item => item.features.length === 16 && item.features.every(Number.isFinite)));
    const attribution = p.finish();
    assert.equal(attribution.totals['metrics.before'].calls, 1);
    assert.equal(attribution.totals['metrics.after'].calls, expected.length);
    assert.equal(attribution.totals['native.probe'].calls, observedDiagnostics.potentialCandidates);
    parentPort.postMessage({ kind: 'ROW', row: {
      players: source.playerCount, gridSize: 15, turnCount: 128, boardShape: source.boardShape,
      fixtureStateSha256: sha(JSON.stringify(state)), legalCandidates: expected.length,
      referenceEnumerationMs, instrumentedWallMs: measuredWallMs, ...attribution,
      baselineDiagnostics, observedDiagnostics, allCandidatesAnd16FeaturesUnchanged: true,
      completeRuleStatesUnchanged: true, originalMethodsRestored: true, geometryGuardMethodsUntouched: true,
      elapsedMs: performance.now() - rowStarted, raw: { expected, actual }
    } });
  }
  parentPort.postMessage({ kind: 'DONE' });
}

if (!isMainThread) {
  try { await observe(); }
  catch (error) { parentPort.postMessage({ kind: 'FAIL', error: { message: error.message, stack: error.stack } }); }
} else {
  const started = performance.now(), deadline = started + MAXIMUM_WALL_MS;
  const option = name => { const i = process.argv.indexOf(name); assert(i >= 0 && process.argv[i + 1]); return resolve(process.argv[i + 1]); };
  const output = option('--output'), rawDir = option('--raw-dir'); assert(!existsSync(output) && !existsSync(rawDir));
  await mkdir(rawDir, { recursive: true });
  const hashesBefore = await sourceHashes(), fixtureBytes = await readFile(resolve(ROOT, FIXTURE));
  assert.equal(sha(fixtureBytes), FIXTURE_SHA);
  const fixtures = JSON.parse(fixtureBytes).filter(row => row.state.turnCount === 128 && [3,4,5,6].includes(row.state.playerCount));
  assert.deepEqual(fixtures.map(row => row.state.playerCount).sort(), [3,4,5,6]);
  const report = { schema: 'lifeline-current-policy-enumeration-attribution-v1', status: 'RUNNING',
    sourceHashes: hashesBefore, fixtureRef: { path: FIXTURE, sha256: FIXTURE_SHA },
    command: [process.execPath, ...process.argv.slice(1)], node: process.version, maximumWallMs: MAXIMUM_WALL_MS,
    implementation: 'current-accepted-EdgeGeometry-policy-enumeration', rows: [],
    teacherQualified: false, strengthVerified: false, productionPromoted: false, candidateOnly: true,
    limits: ['One reference then one instrumented enumeration per fixed state; no benchmark or throughput comparison.',
      'Inclusive times overlap. Only exclusive times form a partition of the measured enumeration.',
      'Exclusive times subtract immediately nested measured intervals, but retain uninstrumented work and wrapper/bookkeeping overhead.',
      'native.probe inclusive contains the featureReader callback triggered by the native hash interception; native.hash excludes that callback.',
      'metrics.before is measured once; metrics.after is the exact default per-legal-candidate multiplayerMetrics call.',
      'Geometry-guard native methods are unchanged; accepted cleanup/connectivity implementations are called in full.',
      'Only four existing size15 turn128 states, with three-player triangle reported separately; no strength or universal-latency claim.'] };
  const worker = new Worker(new URL(import.meta.url), { workerData: { fixtures } });
  let writes = Promise.resolve(); const writeErrors = [];
  await new Promise(done => {
    let settled = false;
    const finish = async (status, error) => {
      if (settled) return; settled = true; clearTimeout(timer); report.status = status; if (error) report.error = error;
      report.workerTerminationExitCode = await worker.terminate(); report.workerTerminated = true; done();
    };
    const timer = setTimeout(() => finish('TIMEOUT_CURRENT_ATTRIBUTION'), Math.max(1, deadline - performance.now() - 2000));
    worker.on('message', message => {
      if (settled) return;
      if (message.kind === 'ROW') {
        const { raw, ...row } = message.row, path = resolve(rawDir, `p${row.players}-s15-t128-candidates.json`);
        const bytes = JSON.stringify(raw) + '\n'; row.rawRef = { path, sha256: sha(bytes) }; report.rows.push(row);
        writes = writes.then(() => writeFile(path, bytes, { flag: 'wx' })).catch(error => writeErrors.push({ path, message: error.message }));
      } else if (message.kind === 'DONE') finish('PASS_CURRENT_POLICY_ATTRIBUTION');
      else if (message.kind === 'FAIL') finish('FAIL_CURRENT_ATTRIBUTION', message.error);
    });
    worker.on('error', error => finish('FAIL_CURRENT_ATTRIBUTION', { message: error.message }));
    worker.on('exit', code => { if (!settled) finish('EARLY_EXIT_CURRENT_ATTRIBUTION', { code }); });
  });
  await writes;
  if (writeErrors.length) { report.status = 'FAIL_RAW_EVIDENCE_WRITE'; report.error = { writes: writeErrors }; }
  report.sourcesUnchanged = JSON.stringify(await sourceHashes()) === JSON.stringify(hashesBefore)
    && sha(await readFile(resolve(ROOT, FIXTURE))) === FIXTURE_SHA;
  report.elapsedMs = performance.now() - started;
  if (!report.sourcesUnchanged || report.elapsedMs >= MAXIMUM_WALL_MS) report.status = 'FAIL_SOURCE_OR_OUTER_BOUNDARY';
  if (report.status.startsWith('PASS_') && JSON.stringify(report.rows.map(row => row.players).sort()) !== '[3,4,5,6]')
    report.status = 'FAIL_INCOMPLETE_FIXED_POOL';
  const aggregate = rows => {
    const totals = {}, enumerationInclusiveMs = rows.reduce((sum, row) => sum + row.enumerationInclusiveMs, 0);
    for (const row of rows) for (const [name, value] of Object.entries(row.totals)) {
      totals[name] ??= { calls: 0, inclusiveMs: 0, exclusiveMs: 0 };
      for (const field of ['calls', 'inclusiveMs', 'exclusiveMs']) totals[name][field] += value[field];
    }
    return { players: rows.map(row => row.players), enumerationInclusiveMs,
      legalCandidates: rows.reduce((sum, row) => sum + row.legalCandidates, 0),
      largestExclusive: Object.entries(totals).map(([name, total]) => ({ name, ...total,
        share: enumerationInclusiveMs > 0 ? total.exclusiveMs / enumerationInclusiveMs : null })).sort((a,b) => b.exclusiveMs - a.exclusiveMs) };
  };
  report.summary = { hex: aggregate(report.rows.filter(row => row.players >= 4)), triangle: aggregate(report.rows.filter(row => row.players === 3)) };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, elapsedMs: report.elapsedMs, summary: report.summary, error: report.error }));
  if (report.status !== 'PASS_CURRENT_POLICY_ATTRIBUTION') process.exitCode = 1;
}
