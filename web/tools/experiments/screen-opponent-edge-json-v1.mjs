// Unique finite r1 screen; no product writes, retries, trajectory generation or long-job supervisor.
import assert from 'node:assert/strict';
import { readFile, writeFile, open, mkdir, lstat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, dirname, join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { ORIGINALS, deriveModules } from './opponent-edge-json-v1-patch.mjs';
const [outputArg, rawArg, ...extra] = process.argv.slice(2);
assert(outputArg && rawArg && !extra.length, 'Expected fresh summary.json and cases.ndjson');
const output = resolve(outputArg), rawOutput = resolve(rawArg), moduleRoot = join(dirname(rawOutput), 'modules'); assert.notEqual(output, rawOutput);
const ROOT = new URL('../../../', import.meta.url), started = performance.now(), maximumMs = 20000;
const sha = value => createHash('sha256').update(value).digest('hex');
const stable = value => JSON.stringify(value, (_, v) => v instanceof Map ? [...v] : v instanceof Set ? [...v] : v);
const protocolPath = 'docs/verification/multiplayer-20261022/opponent-edge-json-v1-protocol.md';
const receiptPath = 'docs/verification/multiplayer-20261022/metrics-loop-v3-fixtures-v2-r1.json';
const oldPath = 'local_artifacts/multiplayer-20261022/latency/fixtures.json';
const diagnosticPath = 'docs/verification/multiplayer-20261022/multiplayer-hash-v3-v1-r1.json';
const fixturePath = p => `local_artifacts/multiplayer-20261023/metrics-loop-v3-fixtures-v2-r1/p${p}-native-v3-complete-prefix-replay.json`;
const expected = { [protocolPath]: 'ed0e1c095de83e207cbc6bc808186a95564fa122daf226fd40826f7c5cebe920',
  [receiptPath]: '759cae5fd80ec0fba3224b5924aa586d77c4c44c4fc7fe98942733b7d8703d53',
  [oldPath]: '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e',
  [diagnosticPath]: 'c2ef08d58a20b4674e617774b54142afdce5fccb993b5d91dec00e1bcdbee13e',
  [fixturePath(3)]: '52ebd089b408ffd27c45353bbe9665c2d63d3a67dcb6beef293b54165c806bf4',
  [fixturePath(4)]: '8d5a69592cf261dbf1de04fde7b5c4bf32cad9019d3edd5fd4f104b6b0de86dc',
  [fixturePath(5)]: '4af0ce25e542611345a10cb2b4bcd2e978608c763c818af25fae0cbd08bce210',
  [fixturePath(6)]: '9b459bd7c0cecbbdd5089cd9e40c2a5264e2ce61fbd49bb6dad94cd207cf5b7f',
  ...Object.fromEntries(Object.entries(ORIGINALS).map(([name, hash]) => ['web/web前端/' + name, hash])) };
const extraPaths = ['web/tools/experiments/opponent-edge-json-v1-patch.mjs', 'web/tools/experiments/screen-opponent-edge-json-v1.mjs'];
const inputHashes = async () => Object.fromEntries(await Promise.all([...Object.keys(expected), ...extraPaths].map(async path =>
  [path, sha(await readFile(new URL(path, ROOT)))])));
const check = () => assert(performance.now() - started < maximumMs, '20-second screen boundary');
for (const path of [output, rawOutput, moduleRoot]) { try { await lstat(path); assert.fail('Refusing existing output: ' + path); }
  catch (error) { if (error.code !== 'ENOENT') throw error; } }
const journal = await open(rawOutput, 'wx'), units = [], pairs = [], generatedHashes = {}, guards = new Set(), cacheEvents = new Set();
let beforeHashes = null, afterHashes = null, failure = null, activeUnit = 'preflight', correctnessPassed = false, B, C;
const persist = async row => { await journal.writeFile(JSON.stringify(row) + '\n'); await journal.sync(); };
const unit = async (name, body) => { check(); activeUnit = name; const row = { name, ...body(), status: 'PASS' }; await persist(row);
  const { baseline, candidate, variants, ...compact } = row; units.push(compact); check(); };
function collect(trace) { for (const value of trace.guards ?? []) guards.add(value); for (const value of trace.cacheEvents ?? []) cacheEvents.add(value); }
const median = values => { const a = [...values].sort((x, y) => x - y); assert(a.length); return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2; };
try {
  beforeHashes = await inputHashes(); for (const [path, hash] of Object.entries(expected)) assert.equal(beforeHashes[path], hash, path);
  assert.equal(Object.keys(ORIGINALS).length, 5); const input = {};
  for (const name of Object.keys(ORIGINALS)) input[name] = await readFile(new URL('web/web前端/' + name, ROOT));
  const derived = deriveModules(input); await mkdir(moduleRoot);
  for (const side of ['baseline', 'candidate']) { await mkdir(join(moduleRoot, side));
    assert.deepEqual(Object.keys(derived[side]).sort(), ['AIEngine.mjs', 'AIStateProtocol.mjs', 'GameEngine.mjs', 'MultiplayerNativeGeometry.mjs', 'MultiplayerSearch.mjs']);
    for (const [name, source] of Object.entries(derived[side])) { const path = join(moduleRoot, side, name);
      await writeFile(path, source, { flag: 'wx' }); generatedHashes[path] = sha(await readFile(path)); } }
  async function runtime(side) {
    const base = pathToFileURL(join(moduleRoot, side) + '/');
    const [engine, ai, protocol, search] = await Promise.all(['GameEngine.mjs', 'AIEngine.mjs', 'AIStateProtocol.mjs', 'MultiplayerSearch.mjs'].map(name => import(new URL(name, base).href)));
    return { ...engine, ...ai, protocol, search, side };
  }
  B = await runtime('baseline'); C = await runtime('candidate');
  function restore(rt, state) {
    const source = new rt.GameEngine({ ...state, deferTerritoryUpdates: true });
    rt.restoreState(source, { ...state, grid: new Map(state.gridEntries), edges: rt.protocol.deserializeEngineEdges(state, source.activePlayers),
      historyHashes: new Set(state.historyHashes), resignedPlayers: new Set(state.resignedPlayers),
      territoryStateRevision: state.positionRevision, territoryCacheRevision: -1, cachedTerritories: source.cachedTerritories });
    source._isReplayingBatch = true; assert(source.hasPendingTerritoryUpdate()); assert.deepEqual(rt.protocol.serializeEngineState(source), state); return source;
  }
  const freshState = rulesVersion => B.protocol.serializeEngineState(new B.GameEngine({ gridSize: 5, playerCount: 4, rulesVersion, deferTerritoryUpdates: true }));
  function checked(rt, state, setup = () => ({})) {
    const source = restore(rt, state), sourceBefore = rt.saveState(source), sourceOwn = Object.getOwnPropertyDescriptors(source), sourceDeep = structuredClone({ ...source });
    const engine = rt.search.isolatedSearchEngine(source), custom = setup(engine, rt), before = rt.saveState(engine);
    const oldDescriptor = Object.getOwnPropertyDescriptor(engine, '_computeStateHash'), oldHash = engine._computeStateHash;
    const hashes = [], trace = {}, candidates = [], diagnostics = {}; let error = null;
    if (rt === B) Object.defineProperty(engine, '_computeStateHash', { configurable: true, writable: true, enumerable: oldDescriptor?.enumerable ?? true,
      value: function(...args) { const identity = oldHash.apply(this, args); hashes.push(identity); return identity; } });
    const installedDescriptor = Object.getOwnPropertyDescriptor(engine, '_computeStateHash');
    try { rt.search.visitPolicyCandidates(engine, engine.currentPlayer, row => { candidates.push(row); custom.visit?.(row); },
      { diagnostics, ...custom.options, ...(rt === C ? { edgeJSONTrace: trace } : {}) }); }
    catch (caught) { if (custom.marker) assert.equal(caught, custom.marker); error = { name: caught.name, message: caught.message }; }
    finally { assert.deepEqual(Object.getOwnPropertyDescriptor(engine, '_computeStateHash'), installedDescriptor, 'Visitor descriptor restore');
      if (oldDescriptor) Object.defineProperty(engine, '_computeStateHash', oldDescriptor); else delete engine._computeStateHash;
      assert.equal(engine._computeStateHash, oldHash); assert.deepEqual(rt.saveState(source), sourceBefore); assert.deepEqual({ ...source }, sourceDeep);
      assert.deepEqual(Object.getOwnPropertyDescriptors(source), sourceOwn); for (const [key, d] of Object.entries(sourceOwn)) assert(Object.is(source[key], d.value)); }
    const after = rt.saveState(engine); if (!custom.mutable) assert.deepEqual(after, before);
    if (custom.expectedError) assert(error?.message.includes(custom.expectedError)); else assert.equal(error, null);
    if (rt === C) collect(trace);
    return { candidates, hashes: rt === B ? hashes : trace.hashes, diagnostics, trace, error, after, before,
      sideEffects: custom.effects ?? null, sourceUnchanged: true, descriptorRestored: true };
  }
  function compare(state, setup) {
    const baseline = checked(B, state, setup), candidate = checked(C, state, setup);
    for (const key of ['candidates', 'hashes', 'diagnostics', 'error', 'after', 'before', 'sideEffects']) assert.deepEqual(candidate[key], baseline[key], key);
    const compact = result => ({ ...result, hashes: result.hashes.map(sha), before: sha(stable(result.before)), after: sha(stable(result.after)),
      trace: { ...result.trace, hashes: result.trace.hashes?.map(sha) } });
    return { baseline, candidate, raw: { baseline: compact(baseline), candidate: compact(candidate) } };
  }
  const receipt = JSON.parse(await readFile(new URL(receiptPath, ROOT))), originals = JSON.parse(await readFile(new URL(oldPath, ROOT))), fixtures = [];
  assert.equal(receipt.status, 'PASS_NATIVE_V3_FIXTURES'); assert.equal(receipt.sourcesUnchanged, true); assert.equal(receipt.workerSummary.actionsReplayed, 512);
  for (const players of [3, 4, 5, 6]) {
    const path = fixturePath(players), ref = receipt.rows.find(row => row.players === players)?.rawRef; assert(ref);
    assert.equal(resolve(ref.path), fileURLToPath(new URL(path, ROOT))); assert.equal(ref.sha256, expected[path]);
    const saved = JSON.parse(await readFile(new URL(path, ROOT))); assert.deepEqual(saved.map(row => row.state.turnCount), [32, 96, 128]);
    for (const turn of [96, 128]) { const row = saved.find(row => row.state.turnCount === turn), original = originals.find(row => row.state.playerCount === players && row.state.turnCount === turn); assert(original);
      assert.equal(row.provenance, 'native-v3-replay-of-frozen-v2-actions'); assert.equal(row.sourceFixtureSha256, expected[oldPath]);
      assert.equal(sha(JSON.stringify(row.actions)), row.actionsSha256); assert.equal(sha(JSON.stringify(original.state)), row.sourceStateSha256);
      assert.deepEqual(row.actions, original.actions); assert.deepEqual(row.state, { ...original.state, rulesVersion: 'territory-v3' });
      assert.equal(row.state.gameOver, false); fixtures.push({ id: `p${players}-s15-t${turn}`, state: row.state, actionsSha256: row.actionsSha256, path }); }
  }
  for (const fixture of fixtures) await unit('native-' + fixture.id, () => {
    const result = compare(fixture.state); return { kind: 'native-fixture', stateSha256: sha(JSON.stringify(fixture.state)), actionsSha256: fixture.actionsSha256,
      candidateCount: result.candidate.candidates.length, hashCount: result.candidate.hashes.length, hits: result.candidate.trace.hits, ...result.raw }; });
  await unit('native-hash-format-variants', () => {
    const variants = [];
    for (const rules of ['territory-v2', 'territory-v3']) for (const next of [undefined, 'BLACK']) for (const reverse of [false, true]) for (const resign of [false, true]) {
      const engines = [B, C].map(rt => restore(rt, freshState(rules)));
      for (const e of engines) { if (reverse) e.activePlayers.reverse(); if (resign) e.resignedPlayers.add('WHITE'); }
      const [b, c] = engines, before = engines.map((e, i) => [B, C][i].saveState(e));
      const bo = reverse ? b._getStateHashOrder().reverse() : undefined, co = reverse ? c._getStateHashOrder().reverse() : undefined;
      const baseline = b._computeStateHash(next, bo), candidate = c._computeStateHash(next, co);
      const edgeJSON = JSON.stringify(c.activePlayers.map(p => [...c._getEdges(p)].sort()));
      assert.equal(candidate, baseline); assert.equal(c._computeStateHash(next, co, edgeJSON), baseline);
      engines.forEach((e, i) => assert.deepEqual([B, C][i].saveState(e), before[i]));
      variants.push({ rules, next: next ?? '<undefined>', reverse, resign, baseline, candidate });
    } return { kind: 'synthetic-hash-format', variants, variantCount: variants.length }; });
  const syntheticKinds = ['same-size-visit', 'different-size-before', 'order-change', 'set-replacement', 'custom-evaluate',
    'custom-hash', 'custom-get-edges', 'nested-feature-hash', 'before-candidate-hash', 'wrong-receiver', 'wrong-order', 'double-hash', 'feature-throws', 'visit-throws', 'own-native-descriptor'];
  for (const kind of syntheticKinds) await unit('synthetic-' + kind, () => {
    const setup = (engine, rt) => {
      const actor = engine.currentPlayer, other = engine.activePlayers.find(p => p !== actor), first = '0,0|0,0', second = '1,0|1,0';
      engine.edges[other] = new Set([first]); const effects = { evaluated: 0, visited: 0, customCalls: 0, mutations: 0, nested: [] }, marker = new Error('synthetic ' + kind);
      const mutable = ['same-size-visit', 'different-size-before', 'order-change', 'set-replacement', 'custom-evaluate'].includes(kind);
      const mutate = () => { effects.mutations++; if (kind === 'order-change') engine.activePlayers.reverse();
        else if (kind === 'different-size-before') engine.edges[other].add(second);
        else if (kind === 'set-replacement') engine.edges[other] = new Set(engine.edges[other]);
        else { engine.edges[other].delete(first); engine.edges[other].add(second); } };
      const nativeHash = engine._computeStateHash, nativeEdges = engine._getEdges;
      if (kind === 'custom-hash') engine._computeStateHash = function(...args) { assert.equal(args.length, 2); effects.customCalls++; return nativeHash.apply(this, args) + '|custom'; };
      if (kind === 'custom-get-edges') engine._getEdges = function(p) { effects.customCalls++; return nativeEdges.call(this, p); };
      if (kind === 'own-native-descriptor') Object.defineProperty(engine, '_computeStateHash', { value: nativeHash, configurable: true, writable: true, enumerable: false });
      const wrongReceiver = kind === 'wrong-receiver' ? new rt.GameEngine({ gridSize: 5, playerCount: 4, rulesVersion: 'territory-v3' }) : null;
      engine._evaluateMove = function(point, player, nodes, order) {
        effects.evaluated++; if (kind === 'custom-evaluate' && effects.evaluated === 3) mutate();
        this._computeStateHash.call(wrongReceiver ?? this, this._getNextPlayer(player), kind === 'wrong-order' ? [...order] : order);
        if (kind === 'double-hash') this._computeStateHash(this._getNextPlayer(player), order);
        return { legal: true, isAttack: false, state: this._getState(point), reason: null };
      };
      return { effects, mutable, ...(kind.endsWith('throws') ? { marker } : {}),
        expectedError: ['wrong-receiver', 'wrong-order', 'double-hash'].includes(kind) ? 'Native move-probe hash contract changed' : kind.endsWith('throws') ? marker.message : null,
        options: { beforeCandidate() { if (kind === 'before-candidate-hash' && effects.evaluated === 0) effects.nested.push(engine._computeStateHash(undefined, undefined));
          if (kind === 'different-size-before' && effects.visited === 2) mutate(); },
        featureReader(e) { if (kind === 'nested-feature-hash') effects.nested.push(e._computeStateHash(undefined, undefined)); if (kind === 'feature-throws') throw marker; return Array(16).fill(0); } },
        visit() { effects.visited++; if (kind === 'visit-throws') throw marker;
          if (effects.visited === 2 && ['same-size-visit', 'order-change', 'set-replacement'].includes(kind)) mutate();
          if (effects.visited === 3 && ['same-size-visit', 'different-size-before', 'order-change'].includes(kind)) {
            if (kind === 'order-change') engine.activePlayers.reverse(); else engine.edges[other] = new Set([first]); } } };
    };
    const result = compare(freshState('territory-v3'), setup), trace = result.candidate.trace;
    if (['same-size-visit', 'different-size-before', 'order-change', 'custom-evaluate'].includes(kind)) {
      assert(trace.hits >= 1); assert.equal(trace.invalidations, 1); assert.notEqual(result.baseline.hashes[2], result.baseline.hashes[0]);
      const disabledAt = trace.guards.indexOf('original'); assert(disabledAt >= 2); assert.equal(trace.builds, 1);
      assert(trace.guards.slice(disabledAt).every(guard => guard === 'original'), 'Reuse resumed after permanent invalidation');
      assert(trace.cacheEvents.includes(kind === 'order-change' ? 'disabled-player-order' : 'disabled-content-mismatch')); }
    if (kind === 'set-replacement') { assert(trace.hits >= 2); assert.equal(trace.invalidations, 0); }
    if (kind === 'nested-feature-hash') assert(result.candidate.sideEffects.nested.length > 0);
    return { kind: 'synthetic-contract', contract: kind, hashesCompared: result.candidate.hashes.length, ...result.raw };
  });
  for (const kind of ['iterator', 'has', 'size', 'nonstring']) await unit('custom-set-' + kind, () => {
    const results = [B, C].map(rt => {
      const e = restore(rt, freshState('territory-v3')), other = e.activePlayers[1]; let calls = 0;
      e.edges[other] = new Set(['0,0|0,0']); const set = e.edges[other];
      if (kind === 'iterator') Object.defineProperty(set, Symbol.iterator, { configurable: true, get() { calls++; return Set.prototype[Symbol.iterator]; } });
      if (kind === 'has') Object.defineProperty(set, 'has', { configurable: true, get() { calls++; return Set.prototype.has; } });
      if (kind === 'size') Object.defineProperty(set, 'size', { configurable: true, get() { calls++; return 1; } });
      if (kind === 'nonstring') set.add(17);
      const trace = {}; if (rt === C) { const get = rt.search.createOpponentEdgeJSONV1(e, e.currentPlayer, e._computeStateHash, trace);
        assert.equal(get(), undefined); collect(trace); assert(trace.cacheEvents.includes(kind === 'nonstring' ? 'disabled-nonstring-edge' : 'disabled-custom-set')); }
      return { hash: e._computeStateHash(undefined, undefined), calls, trace };
    }); assert.equal(results[0].hash, results[1].hash); assert.equal(results[0].calls, results[1].calls);
    return { kind: 'synthetic-custom-set', contract: kind, baseline: results[0], candidate: results[1] }; });
  await unit('native-superko-rejection', () => {
    const state = freshState('territory-v3'), source = restore(B, state), probe = B.search.isolatedSearchEngine(source); let identity;
    const point = probe.getLegalMoves()[0].point, original = probe._computeStateHash;
    probe._computeStateHash = function(...args) { identity = original.apply(this, args); return identity; };
    assert.equal(probe._evaluateMove(point).legal, true); assert(identity); source.historyHashes.add(identity);
    const result = compare(B.protocol.serializeEngineState(source)); assert(result.candidate.diagnostics.superkoRejected > 0);
    assert(!result.candidate.candidates.some(row => stable(row.point) === stable(point)));
    return { kind: 'synthetic-history-native-probe', rejectedPoint: point, fullHistoryEntries: source.historyHashes.size, ...result.raw }; });
  for (const guard of ['reuse', 'original', 'attack', 'nested', 'no-pending', 'wrong-receiver', 'wrong-order']) assert(guards.has(guard), 'Unreached guard: ' + guard);
  for (const event of ['cache-built', 'cache-hit', 'disabled-content-mismatch', 'disabled-player-order', 'disabled-custom-hash', 'disabled-custom-get-edges', 'disabled-custom-set', 'disabled-nonstring-edge']) assert(cacheEvents.has(event), 'Unreached cache branch: ' + event);
  assert.equal(units.length, 29); correctnessPassed = true; await persist({ phase: 'correctness-complete', units: units.length, guards: [...guards], cacheEvents: [...cacheEvents] });
  function timed(rt, source) {
    const engine = rt.search.isolatedSearchEngine(source), before = rt.saveState(engine), descriptor = Object.getOwnPropertyDescriptor(engine, '_computeStateHash'), candidates = [];
    const begin = performance.now(); const diagnostics = rt.search.visitPolicyCandidates(engine, engine.currentPlayer, row => candidates.push(row)); const elapsedMs = performance.now() - begin;
    assert.deepEqual(rt.saveState(engine), before); assert.deepEqual(Object.getOwnPropertyDescriptor(engine, '_computeStateHash'), descriptor); assert(elapsedMs > 0); return { elapsedMs, diagnostics, candidates };
  }
  let pairIndex = 0;
  for (const fixture of fixtures) for (let repeat = 0; repeat < 3; repeat++) {
    check(); activeUnit = `pair-${pairIndex}-${fixture.id}`; const order = pairIndex % 2 === 0 ? ['baseline', 'candidate'] : ['candidate', 'baseline'];
    const sources = { baseline: restore(B, fixture.state), candidate: restore(C, fixture.state) }, saved = { baseline: B.saveState(sources.baseline), candidate: C.saveState(sources.candidate) }, result = {};
    for (const side of order) { check(); result[side] = timed(side === 'baseline' ? B : C, sources[side]); }
    assert.deepEqual(result.candidate.candidates, result.baseline.candidates); assert.deepEqual(result.candidate.diagnostics, result.baseline.diagnostics);
    assert.deepEqual(B.saveState(sources.baseline), saved.baseline); assert.deepEqual(C.saveState(sources.candidate), saved.candidate);
    const pair = { pairIndex, id: fixture.id, players: fixture.state.playerCount, turn: fixture.state.turnCount, repeat, order,
      baselineMs: result.baseline.elapsedMs, candidateMs: result.candidate.elapsedMs, ratio: result.baseline.elapsedMs / result.candidate.elapsedMs,
      savedMs: result.baseline.elapsedMs - result.candidate.elapsedMs, candidateCount: result.baseline.candidates.length };
    await persist({ phase: 'timing', ...pair, baseline: result.baseline, candidate: result.candidate }); pairs.push(pair); pairIndex++; check();
  }
  assert.equal(pairs.length, 24); assert.equal(pairs.filter(p => p.order[0] === 'baseline').length, 12);
  afterHashes = await inputHashes(); assert.deepEqual(afterHashes, beforeHashes);
  for (const [path, hash] of Object.entries(generatedHashes)) assert.equal(sha(await readFile(path)), hash, path); check();
} catch (error) {
  failure = { unit: activeUnit, name: error.name, message: error.message, stack: error.stack }; await persist({ status: 'FAIL', ...failure });
  try { afterHashes = await inputHashes(); } catch (error) { failure.hashReadError = error.message; }
} finally { await journal.sync(); await journal.close(); }
if (!failure && performance.now() - started >= maximumMs) failure = { unit: activeUnit, message: '20-second final boundary' };
const group = list => ({ count: list.length, medianRatio: median(list.map(row => row.ratio)), medianSavedMs: median(list.map(row => row.savedMs)),
  medianBaselineMs: median(list.map(row => row.baselineMs)), medianCandidateMs: median(list.map(row => row.candidateMs)), orders: list.map(row => row.order.join('/')) });
const overall = pairs.length === 24 ? group(pairs) : null;
const byPlayer = Object.fromEntries([3, 4, 5, 6].map(p => { const list = pairs.filter(row => row.players === p); return [p, list.length ? group(list) : null]; }));
const cells = Object.fromEntries([3, 4, 5, 6].flatMap(p => [96, 128].map(t => { const list = pairs.filter(row => row.players === p && row.turn === t); return [`p${p}-s15-t${t}`, list.length ? group(list) : null]; })));
const gatePassed = !failure && correctnessPassed && overall?.medianRatio >= 1.05 && Object.values(byPlayer).every(row => row?.medianRatio >= 1);
const report = { schema: 'lifeline-opponent-edge-json-v1-screen', identity: 'opponent-edge-json-v1-r1', status: failure ? 'FAIL_CLOSED' : gatePassed ? 'PASS_FINITE_SCREEN' : 'REJECTED_BENEFIT_GATE_CLOSED',
  command: process.argv, maximumMs, expectedPairs: 24, completedPairs: pairs.length, expectedCorrectnessUnits: 29, correctnessPassed, correctnessUnits: units,
  coverage: { guards: [...guards], cacheEvents: [...cacheEvents] }, gate: { overallMedianRatioAtLeast: 1.05, eachPlayerPooledMedianAtLeast: 1, gatePassed },
  overall, byPlayer, cells, pairs, rawOutput, sourceHashesBefore: beforeHashes, sourceHashesAfter: afterHashes, generatedHashes, failure,
  sourceAndEvidenceHashesUnchanged: JSON.stringify(beforeHashes) === JSON.stringify(afterHashes), elapsedMs: performance.now() - started,
  productionAdmitted: false, fullHardVerified: false, strengthVerified: false,
  limits: ['Eight existing native V3 states plus fixed size5 synthetic contracts; no new trajectories or strength evidence.',
    'Correctness compares full hash strings in memory; raw rows retain separate full candidates/features and per-hash SHA256 for each side.',
    'Synthetic evaluation and callback changes test hash/cache contracts; mutated logical states are compared with the baseline outcome.',
    'Three globally alternating AB/BA pairs per state; no external warmup, retry, extra pair or favorable subset.',
    'Engine construction/assertions are outside timing; complete default enumeration includes metrics/cache setup/all probes/features/collection.',
    'No correctness trace or hash wrapper runs in timing. These paired data are a finite screen, not application latency qualification.',
    'Internal cooperative boundary 20 seconds; parent owns 23-second execution cutoff and 25-second total acceptance/cleanup.',
    'A pass permits separate full-Hard validation only. Product, search budgets and frozen prior evidence remain unchanged.'] };
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, correctnessUnits: units.length, pairs: pairs.length, elapsedMs: report.elapsedMs, output }));
if (failure || !gatePassed) process.exitCode = 1;
