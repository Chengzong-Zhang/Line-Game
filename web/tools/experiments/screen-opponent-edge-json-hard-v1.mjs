// One finite current-Hard screen. Preparation must not execute this file.
// The parent owns the only execution, process handle, and outer cutoff.
import assert from 'node:assert/strict';
import { readFile, writeFile, open, mkdir, lstat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const started = performance.now(), ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const [manifestArg, outputArg, journalArg, ...extra] = process.argv.slice(2);
assert(manifestArg && outputArg && journalArg && !extra.length, 'Expected manifest, fresh summary and fresh journal');
const manifestPath = resolve(manifestArg), output = resolve(outputArg), rawOutput = resolve(journalArg);
const runDir = dirname(rawOutput), moduleRoot = join(runDir, 'modules');
const identity = 'opponent-edge-json-hard-v1-r1', maximumMs = 45000;
const selfPath = relative(ROOT, fileURLToPath(import.meta.url)).replaceAll('\\', '/');
assert.equal(manifestPath, resolve(ROOT, 'docs/verification/multiplayer-20261022/opponent-edge-json-hard-v1-manifest.json'));
assert.equal(output, resolve(ROOT, `docs/verification/multiplayer-20261022/${identity}.json`));
assert.equal(rawOutput, resolve(ROOT, `local_artifacts/multiplayer-20261023/${identity}/requests.ndjson`));
assert.notEqual(output, rawOutput);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const stable = value => JSON.stringify(value, (_, v) => v instanceof Map ? [...v] : v instanceof Set ? [...v] : v);
const encode = value => JSON.stringify(value, (_, v) => {
  if (typeof v === 'number' && !Number.isFinite(v)) {
    assert(!Number.isNaN(v), 'NaN is never evidence');
    return { numberSentinel: String(v) };
  }
  return v;
});
const errorInfo = error => ({ name: error.name, message: error.message, stack: error.stack });
const median = values => { assert(values.length); const a = [...values].sort((a, b) => a - b); return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2; };
function check() {
  assert(performance.now() - started < maximumMs, '45-second complete-screen boundary');
  for (const marker of ['STOP', 'PAUSE']) assert(!existsSync(join(runDir, marker)), marker + ' requested; this finite screen cannot resume');
}
function local(path) {
  assert(typeof path === 'string' && path.length && !path.includes('\\'), 'Canonical repository-relative source path');
  if (path === manifest.nodePath || path === manifest.powershellPath) {
    assert(/^[A-Za-z]:\/.+\.exe$/.test(path), 'Explicit pinned runtime executable'); return resolve(path);
  }
  const absolute = resolve(ROOT, path), rel = relative(ROOT, absolute);
  assert(!rel.startsWith('..') && rel !== '' && !rel.includes(':'), 'Source escapes repository');
  return absolute;
}
const manifestBytes = await readFile(manifestPath), manifestHash = sha(manifestBytes), manifest = JSON.parse(manifestBytes);
assert.equal(manifest.schema, 'lifeline-opponent-edge-json-hard-screen-v1'); assert.equal(manifest.runId, identity);
assert.equal(resolve(process.execPath).toLowerCase(), resolve(manifest.nodePath).toLowerCase(), 'Use the pinned Node executable');
assert.deepEqual(manifest.budgets, { requestMs: 650, innerMs: 45000, outerExecutionMs: 48000, outerReapMs: 49500, outerMaximumMs: 50000 });
assert.deepEqual(manifest.options, { rolloutPlies: [12, 24], minimumImprovement: .02, candidateCap: null, allowPass: true, rootPriors: null, topN: 5 });
const fixedGates = { minimumTotalComparisonRatio: 1.05, requirePositiveBaseline: true, requireStrictTotalGain: true,
  perPlayerNonRegression: true, zeroComparisonNonRegression: true, maximumRequestMs: 1000, latencyMedianRatio: 1.05, latencyMedianFloorMs: 650 };
assert.deepEqual(manifest.gates, fixedGates);
const moduleNames = ['MultiplayerHardRuntime.js', 'MultiplayerHardRollout.js', 'MultiplayerHardFallback.js', 'MultiplayerHardValue.js',
  'MultiplayerSearch.js', 'MultiplayerNativeGeometry.js', 'GameEngine.js', 'AIEngine.js', 'ThreePlayerSearchAI.js', 'ThreePlayerAI.js', 'AIStateProtocol.js'];
assert.deepEqual([...manifest.modulePaths].sort(), moduleNames.map(n => 'web/web前端/' + n).sort());
assert(Array.isArray(manifest.sources) && manifest.sources.length > 11);
assert.equal(new Set(manifest.sources.map(row => row.path)).size, manifest.sources.length);
const expected = new Map(manifest.sources.map(row => {
  local(row.path); assert(/^[a-f0-9]{64}$/.test(row.sha256)); assert(Number.isInteger(row.bytes) && row.bytes > 0);
  assert(Array.isArray(row.roles) && row.roles.length); return [row.path, row];
}));
const bundlePath = 'web/web前端/MultiplayerHardAIWorker.bundle.mjs';
assert.equal(manifest.productBuildManifestPath, 'web/web前端/MultiplayerHardAIWorker.bundle.manifest.json');
for (const path of [selfPath, manifest.patchPath, manifest.protocolPath, manifest.fixtureReceiptPath, manifest.originalFixturesPath,
  manifest.productBuildManifestPath, bundlePath, manifest.nodePath, manifest.powershellPath,
  ...manifest.modulePaths, ...Object.values(manifest.policies), ...manifest.fixtures.map(row => row.path)]) assert(expected.has(path), 'Unbound input: ' + path);
assert.equal(manifest.patchPath, 'web/tools/experiments/opponent-edge-json-v1-patch.mjs');
assert.equal(manifest.protocolPath, 'docs/verification/multiplayer-20261022/opponent-edge-json-hard-v1-protocol.md');
assert.deepEqual(manifest.fixtures.map(({ players, turns }) => ({ players, turns })), [3, 4, 5, 6].map(players => ({ players, turns: [96, 128] })));
for (const path of [output, rawOutput, moduleRoot]) {
  assert(![...expected.keys()].some(source => local(source) === path));
  try { await lstat(path); assert.fail('Refusing existing output: ' + path); } catch (error) { if (error.code !== 'ENOENT') throw error; }
}
const journal = await open(rawOutput, 'wx'), requests = [], pairs = [], generatedHashes = {}, transformations = [];
let sourceHashesBefore = null, sourceHashesAfter = null, failure = null, activeStage = 'source-preflight';
let sourcesUnchanged = false, productBuildBinding = null, B, C;
const persist = async row => { await journal.writeFile(encode(row) + '\n'); await journal.sync(); };
async function snapshot() {
  const rows = await Promise.all(manifest.sources.map(async entry => {
    const bytes = await readFile(local(entry.path)); assert.equal(bytes.length, entry.bytes, entry.path + ' bytes');
    const hash = sha(bytes); assert.equal(hash, entry.sha256, entry.path + ' SHA256'); return [entry.path, hash];
  }));
  assert.equal(sha(await readFile(manifestPath)), manifestHash, 'Manifest changed'); return Object.fromEntries(rows);
}
const inputs = new Map();
async function input(path) {
  assert(expected.has(path), 'Unbound input');
  if (!inputs.has(path)) {
    const bytes = await readFile(local(path)), entry = expected.get(path);
    assert.equal(bytes.length, entry.bytes); assert.equal(sha(bytes), entry.sha256); inputs.set(path, bytes);
  }
  return inputs.get(path);
}
const jsonInput = async path => JSON.parse(await input(path));
function canonicalize(text, name) {
  assert(!/\bimport\s*\(/.test(text), name + ': no dynamic module imports');
  assert(!/^\s*import\s*["']/m.test(text), name + ': no side-effect imports');
  const mappings = [];
  const source = text.replace(/\bfrom(\s+)(["'])([^"']+)\2/g, (whole, space, quote, specifier) => {
    assert(/^\.\/[^/?#]+\.m?js(?:\?[^#]*)?$/.test(specifier), name + ': external import ' + specifier);
    const plain = specifier.slice(2).split('?')[0], originalName = plain.replace(/\.mjs$/, '.js');
    assert(moduleNames.includes(originalName), name + ': non-allowlisted import ' + specifier);
    const replacement = './' + originalName.replace(/\.js$/, '.mjs'); mappings.push({ originalSpecifier: specifier, replacement });
    return 'from' + space + quote + replacement + quote;
  });
  assert.equal((text.match(/^\s*import\b/gm) ?? []).length, mappings.length, name + ': every static import accounted');
  return { source, mappings };
}
function restore(rt, state) {
  const source = new rt.GameEngine({ ...state, deferTerritoryUpdates: true });
  rt.restoreState(source, { ...state, grid: new Map(state.gridEntries),
    edges: rt.protocol.deserializeEngineEdges(state, source.activePlayers), historyHashes: new Set(state.historyHashes),
    resignedPlayers: new Set(state.resignedPlayers), territoryStateRevision: state.positionRevision,
    territoryCacheRevision: -1, cachedTerritories: source.cachedTerritories });
  assert.equal(source._isReplayingBatch, false); assert.equal(source.hasPendingTerritoryUpdate(), true);
  assert.equal(Object.getPrototypeOf(source), rt.GameEngine.prototype);
  for (const method of ['_computeStateHash', '_evaluateMove', '_getEdges', '_hasValidMoves', 'getLegalMoves', 'playMove', 'skipTurn', '_updateTerritories']) {
    assert.equal(Object.hasOwn(source, method), false, 'Native caller method: ' + method);
    assert.equal(source[method], rt.GameEngine.prototype[method]);
  }
  assert.deepEqual(rt.protocol.serializeEngineState(source), state); return source;
}
function capture(rt, source) {
  const keys = Reflect.ownKeys(source); assert(keys.every(key => typeof key === 'string'));
  return { keys, descriptors: Object.getOwnPropertyDescriptors(source), prototype: Object.getPrototypeOf(source),
    deep: structuredClone({ ...source }), saved: rt.saveState(source), serialized: rt.protocol.serializeEngineState(source) };
}
function unchanged(rt, source, before) {
  assert.deepEqual(Reflect.ownKeys(source), before.keys); assert.equal(Object.getPrototypeOf(source), before.prototype);
  for (const key of before.keys) {
    const now = Object.getOwnPropertyDescriptor(source, key), old = before.descriptors[key]; assert(now);
    for (const flag of ['enumerable', 'configurable', 'writable', 'get', 'set']) assert.equal(now[flag], old[flag], key + '/' + flag);
    assert.equal(now.value, old.value, key + ' reference');
  }
  assert.deepEqual({ ...source }, before.deep); assert.deepEqual(rt.saveState(source), before.saved);
  assert.deepEqual(rt.protocol.serializeEngineState(source), before.serialized);
}
function progress(stats, moves) {
  const phases = stats.anytimePhases ?? [], completedRootComparisons = stats.completedRootComparisons ?? 0;
  assert(Number.isInteger(completedRootComparisons) && completedRootComparisons >= 0);
  const shaped = phases.map(phase => {
    assert([12, 24].includes(phase.rolloutPlies)); assert.equal(phase.responsePolicies, 1);
    assert(Number.isInteger(phase.roots) && phase.roots >= 1);
    assert(Number.isInteger(phase.evaluatedRoots) && phase.evaluatedRoots >= 0 && phase.evaluatedRoots <= phase.roots);
    const anchorComplete = phase.entryIncumbentScore !== null && phase.entryIncumbentScore !== undefined;
    assert.equal(anchorComplete, phase.evaluatedRoots > 0); if (anchorComplete) assert(Number.isFinite(phase.entryIncumbentScore));
    assert.equal(typeof phase.completed, 'boolean'); if (phase.completed) assert.equal(phase.evaluatedRoots, phase.roots);
    return { horizon: phase.rolloutPlies, responsePolicies: phase.responsePolicies, roots: phase.roots,
      evaluatedRoots: phase.evaluatedRoots, completed: phase.completed, anchorComplete };
  });
  assert.equal(completedRootComparisons, shaped.reduce((sum, phase) => sum + Math.max(0, phase.evaluatedRoots - 1), 0));
  assert.deepEqual((stats.completedPhases ?? []).map(({ rolloutPlies, responsePolicies, roots }) => ({ rolloutPlies, responsePolicies, roots })),
    shaped.filter(phase => phase.completed).map(phase => ({ rolloutPlies: phase.horizon, responsePolicies: phase.responsePolicies, roots: phase.roots })),
    'Native completed-phase records must match complete anytime phases');
  const published = shaped.filter(phase => phase.anchorComplete).at(-1) ?? null, active = shaped.at(-1) ?? null;
  const fallbackOnly = stats.selectedEvaluation === 'fallback-only'; assert.equal(fallbackOnly, published === null);
  if (published) assert.equal(moves.length, Math.min(manifest.options.topN, published.evaluatedRoots));
  const fallback = stats.fallbackSearch; assert(fallback); assert.equal(typeof fallback.baselineComplete, 'boolean');
  assert(Number.isInteger(fallback.baselineCandidatesCompleted) && fallback.baselineCandidatesCompleted >= 0);
  const fingerprint = { fallback: { baselineComplete: fallback.baselineComplete, completed: fallback.completed,
    baselineCandidatesCompleted: fallback.baselineCandidatesCompleted }, legalRoots: stats.legalRoots ?? null, phases: shaped };
  return { completedRootComparisons, anchors: shaped.filter(phase => phase.anchorComplete).length,
    completedPhases: shaped.filter(phase => phase.completed).length, activePhase: active, latestPublishedPhase: published,
    activeHorizon: active?.horizon ?? null, publishedHorizon: published?.horizon ?? null,
    publishedEvaluatedRoots: published?.evaluatedRoots ?? 0, anchorOnly: Boolean(published && published.evaluatedRoots === 1),
    baselineComplete: fallback.baselineComplete, fallbackOnly, legalRoots: stats.legalRoots ?? null,
    zeroComparisons: completedRootComparisons === 0, simulatedActions: stats.simulatedActions ?? 0,
    policyCandidates: stats.policyCandidates ?? 0, fallbackSimulatedActions: fallback.simulatedActions ?? 0, fingerprint };
}
function validate(state, moves) {
  assert(Array.isArray(moves) && moves.length >= 1 && moves.length <= manifest.options.topN);
  const engine = restore(B, state), before = B.protocol.serializeEngineState(engine), seen = new Set(); let placements = 0, passes = 0;
  for (const move of moves) {
    assert(Number.isFinite(move.score), 'Returned score must be finite');
    const key = move.point === null ? 'PASS' : JSON.stringify(move.point); assert(!seen.has(key), 'Duplicate return'); seen.add(key);
    if (move.point === null) {
      assert.equal(move.type, 'pass'); assert.equal(engine.gameOver, false); passes++;
    } else {
      assert(Array.isArray(move.point) && move.point.length === 2 && move.point.every(Number.isInteger));
      assert.equal(B.GameEngine.prototype._evaluateMove.call(engine, move.point, engine.currentPlayer).legal, true, 'Native placement incl. Superko'); placements++;
    }
  }
  assert.deepEqual(B.protocol.serializeEngineState(engine), before);
  return { legal: true, placements, passes, placementMethod: 'baseline-native-_evaluateMove',
    passMethod: 'source-bound-native-skipTurn-live-state-contract', passExecuted: false };
}
try {
  check(); sourceHashesBefore = await snapshot(); check();
  const productBuild = await jsonInput(manifest.productBuildManifestPath);
  assert.equal(productBuild.schema, 'lifeline-application-hard-worker-bundle-v1');
  for (const name of moduleNames) assert.equal(productBuild.sourceHashes[name], expected.get('web/web前端/' + name).sha256, 'Current public bundle closure: ' + name);
  assert.equal(productBuild.bundleSha256, expected.get(bundlePath).sha256); assert.equal(productBuild.bundleBytes, expected.get(bundlePath).bytes);
  productBuildBinding = { manifestPath: manifest.productBuildManifestPath, manifestSha256: expected.get(manifest.productBuildManifestPath).sha256,
    bundlePath, bundleSha256: productBuild.bundleSha256, bundleBytes: productBuild.bundleBytes,
    moduleHashesMatched: Object.fromEntries(moduleNames.map(name => [name, productBuild.sourceHashes[name]])),
    purpose: 'Current source/bundle identity only; no release or prior qualification is inferred.' };
  const { ORIGINALS, deriveModules } = await import(pathToFileURL(local(manifest.patchPath)).href);
  assert.equal(Object.keys(ORIGINALS).length, 5);
  const bytesByName = Object.fromEntries(await Promise.all(moduleNames.map(async name => [name, await input('web/web前端/' + name)])));
  for (const [name, expectedHash] of Object.entries(ORIGINALS)) assert.equal(sha(bytesByName[name]), expectedHash);
  const derived = deriveModules(Object.fromEntries(Object.keys(ORIGINALS).map(name => [name, bytesByName[name]])));
  const modules = { baseline: {}, candidate: {} };
  for (const name of moduleNames) {
    const outputName = name.replace(/\.js$/, '.mjs'), original = canonicalize(bytesByName[name].toString('utf8'), name);
    for (const side of ['baseline', 'candidate']) {
      const raw = derived[side][outputName] ?? bytesByName[name].toString('utf8'), converted = canonicalize(raw, name);
      if (side === 'baseline' || !['GameEngine.js', 'MultiplayerSearch.js'].includes(name)) assert.equal(converted.source, original.source, side + '/' + name + ' import-only');
      modules[side][outputName] = converted.source;
      transformations.push({ side, input: 'web/web前端/' + name, output: side + '/' + outputName,
        inputSha256: sha(bytesByName[name]), intermediateSha256: sha(raw), outputSha256: sha(converted.source),
        originalImports: original.mappings, canonicalizedImports: converted.mappings });
    }
    assert.equal(modules.baseline[outputName] === modules.candidate[outputName], !['GameEngine.js', 'MultiplayerSearch.js'].includes(name));
  }
  // A PASS can fail only in the native live-state guard; never execute it here.
  const nativeSkip = bytesByName['GameEngine.js'].toString('utf8').split('  skipTurn() {')[1]?.split('  resignPlayer(')[0]; assert(nativeSkip);
  assert.equal((nativeSkip.match(/_createActionResult\(false/g) ?? []).length, 1);
  assert(/if \(this\.gameOver\)\s*\{\s*return this\._createActionResult\(false, "GAME_OVER"\);\s*\}/.test(nativeSkip));
  assert.equal((nativeSkip.match(/return /g) ?? []).length, 2); assert(nativeSkip.includes('return this._createActionResult(true, null);'));
  activeStage = 'generate-isolated-modules'; await mkdir(moduleRoot);
  for (const side of ['baseline', 'candidate']) {
    await mkdir(join(moduleRoot, side));
    for (const [name, source] of Object.entries(modules[side])) {
      const path = join(moduleRoot, side, name); await writeFile(path, source, { flag: 'wx' }); generatedHashes[path] = sha(await readFile(path));
      assert.equal(generatedHashes[path], sha(source));
    }
  }
  assert.equal(Object.keys(generatedHashes).length, 22); check();
  async function load(side) {
    const base = pathToFileURL(join(moduleRoot, side) + '/');
    const [engine, ai, protocol, hard] = await Promise.all(['GameEngine.mjs', 'AIEngine.mjs', 'AIStateProtocol.mjs', 'MultiplayerHardRuntime.mjs'].map(name => import(new URL(name, base).href)));
    assert.deepEqual(hard.HARD_EXPERIMENT_OPTIONS, { timeMs: 650, rolloutPlies: [12, 24], minimumImprovement: .02, candidateCap: null, allowPass: true, rootPriors: null });
    return { ...engine, ...ai, protocol, hard, side };
  }
  activeStage = 'load-isolated-modules'; B = await load('baseline'); C = await load('candidate'); check();
  const policies = { triangle: await jsonInput(manifest.policies.triangle), hexagon: await jsonInput(manifest.policies.hexagon) };
  assert.equal(policies.triangle.id, 'three-player-policy-v1'); assert.equal(policies.hexagon.id, 'hex-player-policy-v1');
  for (const policy of Object.values(policies)) { assert.equal(policy.weights.length, 16); assert(policy.weights.every(Number.isFinite)); }
  const receipt = await jsonInput(manifest.fixtureReceiptPath), originals = await jsonInput(manifest.originalFixturesPath), fixtures = [];
  assert.equal(receipt.status, 'PASS_NATIVE_V3_FIXTURES'); assert.equal(receipt.sourcesUnchanged, true); assert.equal(receipt.workerSummary.actionsReplayed, 512);
  for (const spec of manifest.fixtures) {
    const saved = await jsonInput(spec.path), ref = receipt.rows.find(row => row.players === spec.players)?.rawRef; assert(ref);
    assert.equal(resolve(ref.path), local(spec.path)); assert.equal(ref.sha256, expected.get(spec.path).sha256);
    assert.deepEqual(saved.map(row => row.state.turnCount), [32, 96, 128]);
    for (const turn of spec.turns) {
      const row = saved.find(row => row.state.turnCount === turn), original = originals.find(row => row.state.playerCount === spec.players && row.state.turnCount === turn); assert(row && original);
      assert.equal(row.provenance, 'native-v3-replay-of-frozen-v2-actions'); assert.equal(row.sourceFixtureSha256, expected.get(manifest.originalFixturesPath).sha256);
      assert.equal(sha(JSON.stringify(row.actions)), row.actionsSha256); assert.equal(sha(JSON.stringify(original.state)), row.sourceStateSha256);
      assert.deepEqual(row.actions, original.actions); assert.deepEqual(row.state, { ...original.state, rulesVersion: 'territory-v3' });
      assert.equal(row.state.playerCount, spec.players); assert.equal(row.state.gridSize, 15); assert.equal(row.state.gameOver, false);
      fixtures.push({ id: `p${spec.players}-s15-t${turn}`, players: spec.players, turn, state: row.state,
        stateSha256: sha(JSON.stringify(row.state)), actionsSha256: row.actionsSha256, sourcePath: spec.path });
    }
  }
  assert.equal(fixtures.length, 8); check();
  async function request(rt, fixture, context) {
    check(); activeStage = `request-${requests.length}-${rt.side}-${fixture.id}`;
    const row = { phase: 'request', requestIndex: requests.length, ...context, id: fixture.id, players: fixture.players, turn: fixture.turn,
      side: rt.side, status: 'STARTED', input: { sourcePath: fixture.sourcePath, stateSha256: fixture.stateSha256,
        actionsSha256: fixture.actionsSha256, policyPath: manifest.policies[fixture.state.boardShape] } };
    try {
      const preparationStarted = performance.now(), source = restore(rt, fixture.state);
      const policySpec = structuredClone(policies[fixture.state.boardShape]), runtime = rt.hard.createHardRuntimeV2(source, { policySpec, modelInfo: { id: policySpec.id } });
      row.preparationMs = performance.now() - preparationStarted;
      assert.deepEqual(Object.fromEntries(['timeMs', 'rolloutPlies', 'minimumImprovement', 'candidateCap', 'allowPass', 'rootPriors'].map(key => [key, runtime.ai[key]])),
        { timeMs: 650, rolloutPlies: [12, 24], minimumImprovement: .02, candidateCap: null, allowPass: true, rootPriors: null });
      assert.equal(runtime.ai.fallbackPolicy.searchV4, false);
      const captureStarted = performance.now(), before = capture(rt, source); row.sourceBeforeSha256 = sha(stable(before.deep));
      row.captureMs = performance.now() - captureStarted;
      const callStarted = performance.now();
      try { row.moves = runtime.ai.getTopMoves(source, source.currentPlayer, 5); }
      finally { row.elapsedMs = performance.now() - callStarted; row.stats = structuredClone(runtime.ai.lastSearch); row.fullRanking = structuredClone(runtime.ai.fallbackPolicy.fullRanking); }
      const validationStarted = performance.now(); unchanged(rt, source, before); row.sourceAfterSha256 = sha(stable({ ...source }));
      assert.equal(row.sourceAfterSha256, row.sourceBeforeSha256); row.sourceUnchanged = true; row.sourceReferencesAndDescriptorsUnchanged = true;
      row.validation = validate(fixture.state, row.moves); row.progress = progress(row.stats, row.moves);
      if (row.progress.baselineComplete) { assert(Array.isArray(row.fullRanking)); assert.equal(row.fullRanking.length, row.stats.fallbackSearch.baselineCandidatesCompleted); }
      else assert.equal(row.fullRanking, null);
      row.validationMs = performance.now() - validationStarted; row.status = 'COMPLETE';
      encode(row); await persist(row); requests.push(row); check(); return row;
    } catch (error) {
      if (row.status !== 'COMPLETE') { row.status = 'FAIL'; row.error = errorInfo(error); await persist(row); }
      throw error;
    }
  }
  for (let round = 0; round < 2; round++) for (const [fixtureIndex, fixture] of fixtures.entries()) {
    const pairIndex = pairs.length, order = (fixtureIndex + round) % 2 ? ['candidate', 'baseline'] : ['baseline', 'candidate'];
    const members = {};
    for (const [orderIndex, side] of order.entries()) members[side] = await request(side === 'baseline' ? B : C, fixture, { pairIndex, round, fixtureIndex, orderIndex, order });
    activeStage = `pair-${pairIndex}-parity`; check();
    const baseline = members.baseline, candidate = members.candidate;
    const fullRankingCompared = baseline.progress.baselineComplete && candidate.progress.baselineComplete;
    if (fullRankingCompared) assert.deepEqual(candidate.fullRanking, baseline.fullRanking, 'Complete fallback ranking parity');
    const matchingProgress = stable(baseline.progress.fingerprint) === stable(candidate.progress.fingerprint);
    if (matchingProgress) assert.deepEqual(candidate.moves, baseline.moves, 'Equal progress must return equal complete moves');
    const pair = { phase: 'pair', pairIndex, round, fixtureIndex, id: fixture.id, players: fixture.players, turn: fixture.turn, order,
      requestIndices: order.map(side => members[side].requestIndex), fullRankingCompared, matchingProgress, movesCompared: matchingProgress,
      baselineMs: baseline.elapsedMs, candidateMs: candidate.elapsedMs, savedMs: baseline.elapsedMs - candidate.elapsedMs,
      baselineComparisons: baseline.progress.completedRootComparisons, candidateComparisons: candidate.progress.completedRootComparisons,
      comparisonDelta: candidate.progress.completedRootComparisons - baseline.progress.completedRootComparisons,
      baselinePositiveCandidateZero: baseline.progress.completedRootComparisons > 0 && candidate.progress.completedRootComparisons === 0,
      baselineProgress: baseline.progress, candidateProgress: candidate.progress };
    await persist(pair); pairs.push(pair); check();
  }
  assert.equal(requests.length, 32); assert.equal(pairs.length, 16);
} catch (error) {
  failure = { stage: activeStage, ...errorInfo(error) }; await persist({ phase: 'failure', ...failure });
}
try {
  activeStage = 'final-source-check'; check(); sourceHashesAfter = await snapshot();
  assert.deepEqual(sourceHashesAfter, sourceHashesBefore); sourcesUnchanged = true;
  for (const [path, hash] of Object.entries(generatedHashes)) assert.equal(sha(await readFile(path)), hash, 'Generated module changed');
  check();
} catch (error) {
  failure ??= { stage: activeStage, ...errorInfo(error) }; await persist({ phase: 'final-check-failure', ...errorInfo(error) });
}
await journal.sync(); await journal.close();
function sideSummary(rows) {
  if (!rows.length) return null;
  return { requests: rows.length, totalComparisons: rows.reduce((sum, row) => sum + row.progress.completedRootComparisons, 0),
    zeroComparisonRequests: rows.filter(row => row.progress.zeroComparisons).length, anchors: rows.reduce((sum, row) => sum + row.progress.anchors, 0),
    completedPhases: rows.reduce((sum, row) => sum + row.progress.completedPhases, 0),
    baselineComplete: rows.filter(row => row.progress.baselineComplete).length, fallbackOnly: rows.filter(row => row.progress.fallbackOnly).length,
    anchorOnly: rows.filter(row => row.progress.anchorOnly).length,
    simulatedActions: rows.reduce((sum, row) => sum + row.progress.simulatedActions, 0), policyCandidates: rows.reduce((sum, row) => sum + row.progress.policyCandidates, 0),
    medianMs: median(rows.map(row => row.elapsedMs)), maximumMs: Math.max(...rows.map(row => row.elapsedMs)),
    over1000Ms: rows.filter(row => row.elapsedMs > 1000).length };
}
function group(rows) {
  const baseline = sideSummary(rows.filter(row => row.side === 'baseline')), candidate = sideSummary(rows.filter(row => row.side === 'candidate'));
  return { baseline, candidate, comparisonRatio: baseline?.totalComparisons > 0 && candidate ? candidate.totalComparisons / baseline.totalComparisons : null,
    comparisonDelta: baseline && candidate ? candidate.totalComparisons - baseline.totalComparisons : null,
    comparisonNonRegression: Boolean(baseline && candidate && candidate.totalComparisons >= baseline.totalComparisons),
    zeroComparisonNonRegression: Boolean(baseline && candidate && candidate.zeroComparisonRequests <= baseline.zeroComparisonRequests),
    responseEnvelope: Boolean(baseline && candidate && baseline.maximumMs <= 1000 && candidate.maximumMs <= 1000
      && candidate.medianMs <= 1.05 * Math.max(650, baseline.medianMs)) };
}
const overall = group(requests), byPlayer = Object.fromEntries([3, 4, 5, 6].map(players => [players, group(requests.filter(row => row.players === players))]));
const cellIds = [3, 4, 5, 6].flatMap(players => [96, 128].map(turn => `p${players}-s15-t${turn}`));
const cells = Object.fromEntries(cellIds.map(id => [id, group(requests.filter(row => row.id === id))]));
const byOrder = Object.fromEntries(['baseline', 'candidate'].map(first => [first + 'First', group(requests.filter(row => row.order[0] === first))]));
const complete = !failure && sourcesUnchanged && requests.length === 32 && pairs.length === 16;
const usefulWorkPassed = Boolean(complete && overall.baseline.totalComparisons > 0
  && overall.candidate.totalComparisons > overall.baseline.totalComparisons && overall.comparisonRatio >= 1.05
  && Object.values(byPlayer).every(row => row.comparisonNonRegression));
const zeroComparisonPassed = Boolean(complete && overall.zeroComparisonNonRegression && Object.values(byPlayer).every(row => row.zeroComparisonNonRegression));
const latencyEnvelopePassed = Boolean(complete && overall.responseEnvelope && Object.values(byPlayer).every(row => row.responseEnvelope));
const gatePassed = complete && usefulWorkPassed && zeroComparisonPassed && latencyEnvelopePassed;
const report = { schema: 'lifeline-opponent-edge-json-hard-screen-v1', identity, status: !complete ? 'FAIL_CLOSED'
  : gatePassed ? 'PASS_FINITE_USEFUL_WORK_SCREEN' : 'NO_GAIN_GATE_CLOSED', failure,
  command: [process.execPath, ...process.argv.slice(1)], node: process.version, manifestPath, manifestSha256: manifestHash,
  expectedRequests: 32, completedRequests: requests.length, expectedPairs: 16, completedPairs: pairs.length, maximumMs,
  summaryPreparedMs: performance.now() - started, completionRequiresOuterExit0: true, completionRequiresOuterClose: true,
  sourceHashesBefore, sourceHashesAfter, sourcesUnchanged, productBuildBinding, generatedHashes, transformations,
  options: { ...manifest.options, timeMs: 650 }, gates: { ...fixedGates, complete, usefulWorkPassed, zeroComparisonPassed, latencyEnvelopePassed, gatePassed,
    scope: 'Request correctness, identity, useful-work and response-envelope gates only; full completion additionally requires child exit 0 and successful outer closure.' },
  overall, byPlayer, cells, byOrder, baselinePositiveCandidateZero: pairs.filter(pair => pair.baselinePositiveCandidateZero).map(pair => pair.pairIndex), pairs,
  requests: requests.map(({ moves, stats, fullRanking, ...row }) => ({ ...row, moveCount: moves.length,
    movesSha256: sha(encode(moves)), statsSha256: sha(encode(stats)), fullRankingSha256: sha(encode(fullRanking)) })),
  rawPath: rawOutput, productionAdmitted: false, strengthVerified: false, browserLatencyVerified: false,
  limits: ['One finite 8-fixture/32-request native Node screen; no warmup or extra game, and normal JIT/GC/order effects remain.',
    'summaryPreparedMs is measured before writing this summary. A PASS here requires child exit 0, the after-report boundary check and successful parent closure; it is not a self-contained completion receipt.',
    'Completed comparisons include prior horizons; current published horizon/coverage and anchor-only publication are reported separately.',
    'Equal-progress output parity is conditional on the recorded progress fingerprint, not on selected actions or scores.',
    'PASS validity uses the source-bound live-state contract; PASS was not executed during independent validation.',
    'Request timing excludes construction, validation, browser/Worker/resource loading and UI; all work counts against the suite boundary.',
    'This does not establish win rate, general subsecond latency, custom-hook equivalence, or resolve the historical 18/24 zero-comparison requests.',
    'No product write, integration, training or long-running recovery admission follows automatically from a passing finite gate.'] };
await writeFile(output, encode(report) + '\n', { flag: 'wx' });
const afterReportMs = performance.now() - started, afterReportBoundaryPassed = afterReportMs < maximumMs;
const finalGatePassed = gatePassed && afterReportBoundaryPassed;
process.exitCode = finalGatePassed ? 0 : 1;
console.log(JSON.stringify({ status: afterReportBoundaryPassed ? report.status : 'FAIL_AFTER_REPORT_BOUNDARY', reportStatus: report.status,
  output, requests: requests.length, pairs: pairs.length, afterReportMs, afterReportBoundaryPassed,
  gatePassed: finalGatePassed, completionRequiresOuterExit0: true, completionRequiresOuterClose: true, overall, byPlayer }));
