// Bounded observation only. Every connectivity helper still runs in full.
// No cached result, new search, native-rule change or candidate removal.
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
  const pending = ['web/tools/experiments/diagnose-hex-connectivity-signatures-v1.mjs',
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

async function observe() {
  const [{ GameEngine }, { restoreState }, protocol, search] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'),
    import('../../web前端/AIStateProtocol.js'), import('../../web前端/MultiplayerSearch.js')]);
  const stateBytes = engine => JSON.stringify(protocol.serializeEngineState(engine));
  for (const row of workerData.fixtures) {
    const started = performance.now(), state = row.state;
    const source = new GameEngine({ ...state, deferTerritoryUpdates: true });
    restoreState(source, { ...state, grid: new Map(state.gridEntries),
      edges: protocol.deserializeEngineEdges(state, source.activePlayers),
      historyHashes: new Set(state.historyHashes), resignedPlayers: new Set(state.resignedPlayers ?? []),
      cachedTerritories: source.cachedTerritories });
    source._isReplayingBatch = true;
    assert.equal(source.boardShape, 'hexagon'); assert.equal(source.gridSize, 15);
    assert.equal(source.turnCount, 128); assert([4, 5, 6].includes(source.playerCount));
    const sourceBefore = stateBytes(source), baseline = search.isolatedSearchEngine(source);
    const observed = search.isolatedSearchEngine(source), baselineBefore = stateBytes(baseline), observedBefore = stateBytes(observed);
    const expected = [], actual = [], baselineDiagnostics = {}, observedDiagnostics = {};
    const baselineStarted = performance.now();
    search.visitPolicyCandidates(baseline, baseline.currentPlayer, item => expected.push(item), { diagnostics: baselineDiagnostics });
    const baselineEnumerationMs = performance.now() - baselineStarted;
    assert.equal(stateBytes(baseline), baselineBefore, 'Baseline enumeration changed complete rule state');

    // Use the accepted application helper installed by isolatedSearchEngine.
    // It runs native-equivalent cleanup/BFS with the existing geometry cache.
    // The observer never skips cleanup, substitutes alive, or touches a board.
    const original = observed._getOpponentConnectedPieces;
    const descriptor = Object.getOwnPropertyDescriptor(observed, '_getOpponentConnectedPieces');
    const calls = [], signatures = new Map(); let observerMs = 0;
    observed._getOpponentConnectedPieces = function(opponent) {
      assert.equal(this, observed);
      const observerStarted = performance.now();
      const root = this._getInitialPosition(opponent), rootKey = root.join(',');
      const rootPresent = this._getState(root) === this._getPlayerStates(opponent).node;
      const beforeEdges = rootPresent ? null : [...this._getEdges(opponent)];
      const helperStarted = performance.now();
      const alive = original.call(this, opponent);
      const helperEnded = performance.now(), helperInclusiveMs = helperEnded - helperStarted;
      const orderedEdges = [...this._getEdges(opponent)], orderedAlive = [...alive];
      if (!rootPresent) {
        assert.deepEqual(orderedAlive, [], 'Missing root did not return empty');
        assert.deepEqual(orderedEdges, beforeEdges, 'Missing root unexpectedly cleaned edges');
      }
      // Root presence is explicit because the native missing-root branch does
      // not clean the edges at all. Missing-root calls cannot yield BFS savings.
      const signature = JSON.stringify([opponent, rootKey, rootPresent, orderedEdges]);
      const prior = signatures.get(signature), repeated = prior !== undefined;
      if (repeated) assert.deepEqual(orderedAlive, prior.orderedAlive, 'Same full signature changed ordered alive');
      else signatures.set(signature, { firstCall: calls.length, orderedAlive });
      calls.push({ call: calls.length, opponent, root, rootPresent, orderedEdges, orderedAlive,
        signature, signatureSha256: sha(signature), repeated, firstCall: prior?.firstCall ?? calls.length,
        helperInclusiveMs });
      observerMs += performance.now() - observerStarted - helperInclusiveMs;
      return alive;
    };
    let observedEnumerationMs;
    const observedStarted = performance.now();
    try {
      search.visitPolicyCandidates(observed, observed.currentPlayer, item => actual.push(item), { diagnostics: observedDiagnostics });
    } finally {
      observedEnumerationMs = performance.now() - observedStarted;
      if (descriptor) Object.defineProperty(observed, '_getOpponentConnectedPieces', descriptor);
      else delete observed._getOpponentConnectedPieces;
    }
    assert.equal(observed._getOpponentConnectedPieces, original, 'Observer helper not restored');
    assert.equal(stateBytes(observed), observedBefore, 'Observed enumeration changed complete rule state');
    assert.equal(stateBytes(source), sourceBefore, 'Source changed');
    assert.deepEqual(actual, expected, 'Complete candidate order or 16 features changed');
    assert.deepEqual(observedDiagnostics, baselineDiagnostics, 'Native legality/hash probes changed');
    assert(expected.every(item => item.features.length === 16 && item.features.every(Number.isFinite)));
    const sumMs = rows => rows.reduce((sum, item) => sum + item.helperInclusiveMs, 0);
    const eligible = calls.filter(item => item.rootPresent), repeats = eligible.filter(item => item.repeated);
    const helperInclusiveMs = sumMs(calls), repeatHelperInclusiveMs = sumMs(repeats);
    const observedEnumerationMinusObserverMs = observedEnumerationMs - observerMs;
    assert(observedEnumerationMinusObserverMs > 0);
    const byOpponent = [...new Set(calls.map(item => item.opponent))].map(opponent => {
      const items = calls.filter(item => item.opponent === opponent);
      return { opponent, nativeCalls: items.length, uniqueSignatures: items.filter(item => !item.repeated).length,
        repeatSignatures: items.filter(item => item.repeated).length, missingRootCalls: items.filter(item => !item.rootPresent).length,
        helperInclusiveMs: sumMs(items), repeatHelperInclusiveMs: sumMs(items.filter(item => item.rootPresent && item.repeated)) };
    });
    parentPort.postMessage({ kind: 'ROW', row: {
      players: source.playerCount, gridSize: 15, turnCount: 128, fixtureStateSha256: sha(JSON.stringify(state)),
      legalCandidates: expected.length, nativeCalls: calls.length, uniqueSignatures: signatures.size,
      repeatSignatures: calls.length - signatures.size, missingRootCalls: calls.length - eligible.length,
      eligibleRepeatCalls: repeats.length, orderedAliveMatchesEveryRepeat: true,
      candidatesAndAll16FeaturesUnchanged: true, completeRuleStatesUnchanged: true, helperRestored: true,
      baselineDiagnostics, observedDiagnostics, baselineEnumerationMs, observedEnumerationMs, observerMs,
      observedEnumerationMinusObserverMs,
      helperInclusiveMs, repeatHelperInclusiveMs,
      helperInclusiveShareOfObservedEnumeration: helperInclusiveMs / observedEnumerationMs,
      repeatHelperInclusiveShareOfObservedEnumeration: repeatHelperInclusiveMs / observedEnumerationMs,
      helperInclusiveShareAfterObserverSubtraction: helperInclusiveMs / observedEnumerationMinusObserverMs,
      repeatHelperInclusiveShareAfterObserverSubtraction: repeatHelperInclusiveMs / observedEnumerationMinusObserverMs,
      byOpponent, elapsedMs: performance.now() - started, raw: { expected, actual, calls }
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
  const fixtures = JSON.parse(fixtureBytes).filter(row => row.state.turnCount === 128 && [4, 5, 6].includes(row.state.playerCount));
  assert.deepEqual(fixtures.map(row => row.state.playerCount).sort(), [4, 5, 6]);
  const report = { schema: 'lifeline-hex-connectivity-signature-potential-v1', status: 'RUNNING',
    sourceHashes: hashesBefore, fixtureRef: { path: FIXTURE, sha256: FIXTURE_SHA },
    command: [process.execPath, ...process.argv.slice(1)], maximumWallMs: MAXIMUM_WALL_MS, rows: [],
    helperImplementation: 'accepted-application-NativeEdgeGeometry-with-full-cleanup-and-BFS',
    teacherQualified: false, strengthVerified: false, productionPromoted: false, candidateOnly: true,
    limits: ['Observation only: every original helper executes; no cached answer or search variant is installed.',
      'Helper inclusive timing contains mandatory cleanup, adjacency, BFS and alive expansion; it is not pure removable cost.',
      'Repeat-helper inclusive share is only a generous potential indicator; cleanup must remain and real lookup/allocation costs are absent.',
      'Observer-subtracted shares remove measured recording overhead only; they remain instrumented estimates, not speedups.',
      'One observed enumeration after one reference enumeration per fixed position; no paired throughput or strength claim.',
      'Only the existing 4/5/6-player hex size-15 turn-128 positions; this does not establish a universal latency bound.',
      'Complete ordered edge signatures are scoped to one enumeration, include live root presence, and are never used as legality keys.'] };
  const worker = new Worker(new URL(import.meta.url), { workerData: { fixtures } });
  let writes = Promise.resolve(); const writeErrors = [];
  await new Promise(done => {
    let settled = false;
    const finish = async (status, error) => {
      if (settled) return; settled = true; clearTimeout(timer);
      report.status = status; if (error) report.error = error;
      report.workerTerminationExitCode = await worker.terminate(); report.workerTerminated = true; done();
    };
    const timer = setTimeout(() => finish('TIMEOUT_POTENTIAL_DIAGNOSTIC'), Math.max(1, deadline - performance.now() - 2000));
    worker.on('message', message => {
      if (settled) return;
      if (message.kind === 'ROW') {
        const { raw, ...row } = message.row, path = resolve(rawDir, `p${row.players}-s15-t128-connectivity-observations.json`);
        const bytes = JSON.stringify(raw) + '\n'; row.rawRef = { path, sha256: sha(bytes) }; report.rows.push(row);
        writes = writes.then(() => writeFile(path, bytes, { flag: 'wx' }))
          .catch(error => { writeErrors.push({ path, message: error.message }); });
      } else if (message.kind === 'DONE') finish('PASS_FIXED_POOL_CONNECTIVITY_SIGNATURE_POTENTIAL');
      else if (message.kind === 'FAIL') finish('FAIL_POTENTIAL_DIAGNOSTIC', message.error);
    });
    worker.on('error', error => finish('FAIL_POTENTIAL_DIAGNOSTIC', { message: error.message }));
    worker.on('exit', code => { if (!settled) finish('EARLY_EXIT_POTENTIAL_DIAGNOSTIC', { code }); });
  });
  await writes;
  if (writeErrors.length) { report.status = 'FAIL_RAW_EVIDENCE_WRITE'; report.error = { writes: writeErrors }; }
  report.sourcesUnchanged = JSON.stringify(await sourceHashes()) === JSON.stringify(hashesBefore)
    && sha(await readFile(resolve(ROOT, FIXTURE))) === FIXTURE_SHA;
  report.elapsedMs = performance.now() - started;
  if (!report.sourcesUnchanged || report.elapsedMs >= MAXIMUM_WALL_MS) report.status = 'FAIL_SOURCE_OR_OUTER_BOUNDARY';
  if (report.status.startsWith('PASS_') && JSON.stringify(report.rows.map(row => row.players).sort()) !== '[4,5,6]')
    report.status = 'FAIL_INCOMPLETE_FIXED_POOL';
  const sum = name => report.rows.reduce((total, row) => total + row[name], 0);
  const fraction = (numerator, denominator) => sum(denominator) > 0 ? sum(numerator) / sum(denominator) : null;
  report.summary = { rows: report.rows.length, legalCandidates: sum('legalCandidates'), nativeCalls: sum('nativeCalls'),
    uniqueSignatures: sum('uniqueSignatures'), repeatSignatures: sum('repeatSignatures'), missingRootCalls: sum('missingRootCalls'),
    eligibleRepeatCalls: sum('eligibleRepeatCalls'), helperInclusiveMs: sum('helperInclusiveMs'),
    repeatHelperInclusiveMs: sum('repeatHelperInclusiveMs'), observedEnumerationMs: sum('observedEnumerationMs'),
    observedEnumerationMinusObserverMs: sum('observedEnumerationMinusObserverMs'),
    helperInclusiveShareOfObservedEnumeration: fraction('helperInclusiveMs', 'observedEnumerationMs'),
    repeatHelperInclusiveShareOfObservedEnumeration: fraction('repeatHelperInclusiveMs', 'observedEnumerationMs'),
    helperInclusiveShareAfterObserverSubtraction: fraction('helperInclusiveMs', 'observedEnumerationMinusObserverMs'),
    repeatHelperInclusiveShareAfterObserverSubtraction: fraction('repeatHelperInclusiveMs', 'observedEnumerationMinusObserverMs') };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, elapsedMs: report.elapsedMs, summary: report.summary }));
  if (report.status !== 'PASS_FIXED_POOL_CONNECTIVITY_SIGNATURE_POTENTIAL') process.exitCode = 1;
}
