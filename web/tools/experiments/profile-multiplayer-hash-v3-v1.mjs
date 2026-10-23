// Finite read-only diagnostic. Root executes once with a separate 25-second limit.
import assert from 'node:assert/strict';
import { readFile, writeFile, open, lstat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const [summaryArg, rawArg, ...extra] = process.argv.slice(2);
assert(summaryArg && rawArg && !extra.length, 'Expected fresh summary.json and raw.ndjson paths');
const output = resolve(summaryArg), rawOutput = resolve(rawArg); assert.notEqual(output, rawOutput);
const ROOT = new URL('../../../', import.meta.url), started = performance.now(), maximumMs = 20000;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const receiptPath = 'docs/verification/multiplayer-20261022/metrics-loop-v3-fixtures-v2-r1.json';
const oldPath = 'local_artifacts/multiplayer-20261022/latency/fixtures.json';
const rawPath = p => `local_artifacts/multiplayer-20261023/metrics-loop-v3-fixtures-v2-r1/p${p}-native-v3-complete-prefix-replay.json`;
const sourceClosure = {
  'web/web前端/GameEngine.js': '3351258b794ec9af4c09579eeb8be127900e7a7da07ed030c15aac19e4e46627',
  'web/web前端/AIEngine.js': 'e4305b1fa918482863995cd7c235daf610faa25dfc23e073746ffb27fc508380',
  'web/web前端/AIStateProtocol.js': 'bd82e144304f429b354d7d7a722f1a691b7902a6e6e418f3739342191b5291a2',
  'web/web前端/MultiplayerSearch.js': 'de2b68377c3297e046d97417c94d4d0df9b5c72d75c32762fc08f9bd6a88108f',
  'web/web前端/MultiplayerNativeGeometry.js': 'fc0a65a9c935d6922731e5f5ca983520cf8290de0d9b831b9ca05cffa65b13fe',
};
const evidenceHashes = { [receiptPath]: '759cae5fd80ec0fba3224b5924aa586d77c4c44c4fc7fe98942733b7d8703d53',
  [oldPath]: '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e',
  [rawPath(3)]: '52ebd089b408ffd27c45353bbe9665c2d63d3a67dcb6beef293b54165c806bf4',
  [rawPath(4)]: '8d5a69592cf261dbf1de04fde7b5c4bf32cad9019d3edd5fd4f104b6b0de86dc',
  [rawPath(5)]: '4af0ce25e542611345a10cb2b4bcd2e978608c763c818af25fae0cbd08bce210',
  [rawPath(6)]: '9b459bd7c0cecbbdd5089cd9e40c2a5264e2ce61fbd49bb6dad94cd207cf5b7f' };
const bindings = { ...sourceClosure, ...evidenceHashes };
const hashes = async () => ({ ...Object.fromEntries(await Promise.all(Object.keys(bindings).map(async path =>
  [path, sha(await readFile(new URL(path, ROOT)))]))), harness: sha(await readFile(new URL(import.meta.url))) });
const check = () => assert(performance.now() - started < maximumMs, '20-second internal diagnostic boundary');
for (const path of [output, rawOutput]) { try { await lstat(path); assert.fail('Evidence already exists: ' + path); }
  catch (error) { if (error.code !== 'ENOENT') throw error; } }
const journal = await open(rawOutput, 'wx'), rows = []; let beforeHashes = null, afterHashes = null, failure = null, activeCase = 'preflight';
const persist = async row => { await journal.writeFile(JSON.stringify(row) + '\n'); await journal.sync(); };
try {
  beforeHashes = await hashes(); for (const [path, expected] of Object.entries(bindings)) assert.equal(beforeHashes[path], expected, path);
  const receipt = JSON.parse(await readFile(new URL(receiptPath, ROOT))), originals = JSON.parse(await readFile(new URL(oldPath, ROOT)));
  assert.equal(receipt.status, 'PASS_NATIVE_V3_FIXTURES'); assert.equal(receipt.sourcesUnchanged, true);
  assert.equal(receipt.workerSummary.actionsReplayed, 512); assert.equal(receipt.workerSummary.snapshots, 12);
  const [{ GameEngine }, { saveState, restoreState }, protocol, search] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'),
    import('../../web前端/AIStateProtocol.js'), import('../../web前端/MultiplayerSearch.js')]);
  function restore(state) {
    const source = new GameEngine({ ...state, deferTerritoryUpdates: true });
    restoreState(source, { ...state, grid: new Map(state.gridEntries), edges: protocol.deserializeEngineEdges(state, source.activePlayers),
      historyHashes: new Set(state.historyHashes), resignedPlayers: new Set(state.resignedPlayers),
      territoryStateRevision: state.positionRevision, territoryCacheRevision: -1, cachedTerritories: source.cachedTerritories });
    source._isReplayingBatch = true; assert(source.hasPendingTerritoryUpdate());
    assert.deepEqual(protocol.serializeEngineState(source), state); return source;
  }
  const emptyBucket = () => ({ probes: 0, legal: 0, evaluateInclusiveMs: 0, hashCalls: 0, nativeHashMs: 0,
    edgeReads: { actor: { calls: 0, sizeTotal: 0 }, other: { calls: 0, sizeTotal: 0 } }, byPlayer: {} });
  function enumerate(source, instrumented) {
    check(); const engine = search.isolatedSearchEngine(source), before = saveState(engine), actor = engine.currentPlayer;
    const methods = ['_evaluateMove', '_computeStateHash', '_getEdges'];
    const descriptors = Object.fromEntries(methods.map(name => [name, Object.getOwnPropertyDescriptor(engine, name)]));
    const native = Object.fromEntries(methods.map(name => [name, engine[name]]));
    assert.equal(native._computeStateHash, GameEngine.prototype._computeStateHash);
    const totals = { attack: emptyBucket(), nonAttack: emptyBucket() }, probes = [], candidates = [], diagnostics = {};
    let currentProbe = null, hashProbe = null;
    if (instrumented) {
      engine._getEdges = function(player) {
        const edges = native._getEdges.call(this, player);
        if (hashProbe) { const bucket = totals[hashProbe.kind], role = player === hashProbe.actor ? 'actor' : 'other';
          const perPlayer = bucket.byPlayer[player] ??= { role, calls: 0, sizeTotal: 0 };
          for (const counter of [bucket.edgeReads[role], perPlayer]) { counter.calls++; counter.sizeTotal += edges.size; }
        } return edges;
      };
      engine._computeStateHash = function(...args) {
        assert(currentProbe, 'Unexpected hash outside a native move probe');
        const previous = hashProbe, bucket = totals[currentProbe.kind]; hashProbe = currentProbe;
        const begin = performance.now();
        try { return native._computeStateHash.apply(this, args); }
        finally { bucket.nativeHashMs += performance.now() - begin; bucket.hashCalls++; hashProbe = previous; }
      };
      engine._evaluateMove = function(point, player = this.currentPlayer, ...rest) {
        assert.equal(player, actor); const originalState = this._getState(point);
        const attack = this._getOpponents(player).some(p => this._getPlayerStates(p).line === originalState);
        const probe = { point: [...point], actor: player, kind: attack ? 'attack' : 'nonAttack' };
        const previous = currentProbe, bucket = totals[probe.kind]; currentProbe = probe; bucket.probes++;
        const begin = performance.now();
        try { const result = native._evaluateMove.call(this, point, player, ...rest);
          assert.equal(result.isAttack, attack); probe.legal = result.legal; probe.reason = result.reason; bucket.legal += Number(result.legal); return result;
        } finally { probe.evaluateInclusiveMs = performance.now() - begin; bucket.evaluateInclusiveMs += probe.evaluateInclusiveMs;
          currentProbe = previous; probes.push(probe); }
      };
    }
    const begin = performance.now(); let elapsedMs;
    try { search.visitPolicyCandidates(engine, actor, candidate => candidates.push(candidate), { diagnostics }); elapsedMs = performance.now() - begin; }
    finally { for (const name of methods) { const descriptor = descriptors[name];
      if (descriptor) Object.defineProperty(engine, name, descriptor); else delete engine[name]; }
      assert.deepEqual(saveState(engine), before); for (const name of methods) assert.equal(engine[name], native[name]); }
    check(); return { candidates, diagnostics, totals, probes, elapsedMs, privateStateRestored: true };
  }
  for (const players of [3, 4, 5, 6]) {
    const path = rawPath(players), ref = receipt.rows.find(row => row.players === players)?.rawRef; assert(ref);
    assert.equal(resolve(ref.path), fileURLToPath(new URL(path, ROOT))); assert.equal(ref.sha256, evidenceHashes[path]);
    const fixtures = JSON.parse(await readFile(new URL(path, ROOT))); assert.equal(fixtures.length, 3);
    for (const turn of [96, 128]) {
      activeCase = `p${players}-s15-t${turn}`; check(); const fixture = fixtures.find(row => row.state.turnCount === turn); assert(fixture);
      const state = fixture.state, original = originals.find(row => row.state.playerCount === players && row.state.turnCount === turn); assert(original);
      assert.equal(state.rulesVersion, 'territory-v3'); assert.equal(state.playerCount, players); assert.equal(state.gridSize, 15); assert.equal(state.gameOver, false);
      assert.equal(fixture.provenance, 'native-v3-replay-of-frozen-v2-actions'); assert.equal(fixture.sourceFixtureSha256, evidenceHashes[oldPath]);
      assert.equal(sha(JSON.stringify(fixture.actions)), fixture.actionsSha256); assert.equal(fixture.actions.length, turn);
      assert.equal(sha(JSON.stringify(original.state)), fixture.sourceStateSha256); assert.deepEqual(fixture.actions, original.actions);
      assert.deepEqual(state, { ...original.state, rulesVersion: 'territory-v3' });
      const source = restore(state), saved = saveState(source), own = Object.getOwnPropertyDescriptors(source), deep = structuredClone({ ...source });
      let plain, instrumented;
      try { plain = enumerate(source, false); instrumented = enumerate(source, true); }
      finally { assert.deepEqual(saveState(source), saved); assert.deepEqual(protocol.serializeEngineState(source), state); assert.deepEqual({ ...source }, deep);
        assert.deepEqual(Object.getOwnPropertyDescriptors(source), own); for (const [key, descriptor] of Object.entries(own)) assert(Object.is(source[key], descriptor.value)); }
      assert.deepEqual(instrumented.candidates, plain.candidates); assert.deepEqual(instrumented.diagnostics, plain.diagnostics);
      assert.equal(instrumented.totals.attack.hashCalls + instrumented.totals.nonAttack.hashCalls, instrumented.diagnostics.hashProbes);
      const raw = { id: activeCase, stateSha256: sha(JSON.stringify(state)), actionsSha256: fixture.actionsSha256,
        fixturePath: path, fixtureSha256: evidenceHashes[path], exactCandidatesAndFeatures: true, sourceAndPrivateStateRestored: true, plain, instrumented };
      await persist(raw);
      rows.push({ id: activeCase, players, turn, stateSha256: raw.stateSha256, actionsSha256: raw.actionsSha256,
        candidateCount: plain.candidates.length, diagnostics: instrumented.diagnostics, totals: instrumented.totals,
        unmodifiedEnumerationMs: plain.elapsedMs, instrumentedEnumerationMs: instrumented.elapsedMs,
        potentialRepeatedNonAttackOtherEdgeReads: instrumented.totals.nonAttack.edgeReads.other.calls,
        potentialRepeatedNonAttackOtherEdgeEntries: instrumented.totals.nonAttack.edgeReads.other.sizeTotal,
        exactCandidatesAndFeatures: true, sourceAndPrivateStateRestored: true }); check();
    }
  }
  assert.equal(rows.length, 8); afterHashes = await hashes(); assert.deepEqual(afterHashes, beforeHashes); check();
} catch (error) {
  failure = { case: activeCase, name: error.name, message: error.message, stack: error.stack };
  await persist({ status: 'FAIL', ...failure });
  try { afterHashes = await hashes(); } catch (error) { failure.hashReadError = error.message; }
} finally { await journal.sync(); await journal.close(); }
if (!failure && performance.now() - started >= maximumMs) failure = { case: activeCase, message: '20-second final diagnostic boundary' };
const report = { schema: 'lifeline-multiplayer-hash-v3-diagnostic-v1', status: failure ? 'FAIL_BOUNDED_DIAGNOSTIC' : 'PASS_BOUNDED_DIAGNOSTIC',
  command: process.argv, maximumMs, expectedCases: 8, completedCases: rows.length, enumerationCallsPerCase: 2,
  sourceClosure, evidenceHashes, sourceHashesBefore: beforeHashes, sourceHashesAfter: afterHashes,
  sourceAndEvidenceHashesUnchanged: JSON.stringify(beforeHashes) === JSON.stringify(afterHashes), rows, failure, rawOutput,
  elapsedMs: performance.now() - started, productionAdmitted: false, strengthVerified: false,
  limits: ['Eight frozen native-V3 size15 states; 16 enumerations, no new trajectories, AI games or training.',
    'Native hash timing ends before visitPolicyCandidates runs its featureReader; it includes _getEdges counting overhead.',
    '_evaluateMove timing includes nested hash, feature work and instrumentation; inclusive times must not be summed.',
    'Attack classification uses the original target line state; actor/other edge reads are measured only inside the native hash.',
    'Potential repeated other-edge reads are diagnostic counts, not proven removable work or measured speedup.',
    'One original and one instrumented enumeration per state; instrumentation overhead is not independently controlled latency evidence.',
    'Internal 20-second checks are between synchronous operations; root must enforce one external 25-second limit without retry.',
    'Saved fixtures omit territory caches; restore marks them stale. Complete serialized rules/history/state are preserved.',
    'The old fixture receipt/source hashes remain historical; this run separately fixes and verifies the current five-file source closure.'] };
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, completedCases: rows.length, elapsedMs: report.elapsedMs, output, rawOutput }));
if (failure) process.exitCode = 1;
