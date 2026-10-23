// One finite, non-resumable suite. SOURCE PREPARATION MUST NOT EXECUTE IT.
// Its parent owns execution admission, the exact child handle and 48/49.5/50s
// closure. This child has an additional 45s boundary, not a fresh outer budget.
import assert from 'node:assert/strict';
import { readFile, writeFile, open, mkdir, lstat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const started = performance.now(), ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const identity = 'hard-early-comparison-v1-r1', maximumMs = 45000;
const manifestRelative = 'docs/verification/multiplayer-20261022/hard-early-comparison-v1-suite-manifest.json';
const outputRelative = 'local_artifacts/multiplayer-20261024/' + identity;
const selfPath = relative(ROOT, fileURLToPath(import.meta.url)).replaceAll('\\', '/');
const argv = process.argv.slice(2);
assert.deepEqual(argv.filter((_, index) => index % 2 === 0), ['--manifest', '--output', '--run-id']);
assert.equal(argv.length, 6); assert.equal(argv[5], identity);
const manifestPath = resolve(argv[1]), runDir = resolve(argv[3]);
assert.equal(manifestPath, resolve(ROOT, manifestRelative)); assert.equal(runDir, resolve(ROOT, outputRelative));
const output = join(runDir, 'summary.json'), unitPath = join(runDir, 'units.ndjson');
const requestPath = join(runDir, 'requests.ndjson'), moduleRoot = join(runDir, 'modules');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const errorInfo = error => ({ name: String(error?.name ?? 'Error'), message: String(error?.message ?? error),
  stack: typeof error?.stack === 'string' ? error.stack : null });
const stateDigest = value => sha(JSON.stringify(value, (_, child) => child instanceof Map ? [...child]
  : child instanceof Set ? [...child] : child));
const pointerPart = field => String(field).replaceAll('~', '~0').replaceAll('/', '~1');

// A receipt copy preserves every own data field. Only the known native PASS
// baseScore is nonfinite evidence; synthetic numeric inputs already carry the
// frozen adapters' explicit $number encodings. Never silently emit JSON null.
function evidenceCopy(value, path = '', encodings = [], parent = null, field = null) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (Number.isFinite(value)) return value;
    assert(value === -Infinity && field === 'baseScore' && parent?.point === null,
      `${path}: unapproved nonfinite evidence`);
    encodings.push({ jsonPointer: path, originalNumber: '-Infinity', encodedAs: 'string' }); return '-Infinity';
  }
  assert.equal(typeof value, 'object', `${path}: undefined/unsupported evidence`);
  const array = Array.isArray(value), fields = array ? [...Array(value.length).keys()].map(String) : Object.keys(value);
  assert.equal(Object.getPrototypeOf(value), array ? Array.prototype : Object.prototype, `${path}: plain JSON required`);
  assert.deepEqual(Reflect.ownKeys(value), array ? [...fields, 'length'] : fields, `${path}: hole/hidden/symbol/extra field`);
  const copy = array ? [] : {};
  for (const name of fields) {
    const descriptor = Object.getOwnPropertyDescriptor(value, name);
    assert(descriptor && Object.hasOwn(descriptor, 'value'), `${path}/${name}: accessor evidence`);
    copy[name] = evidenceCopy(descriptor.value, `${path}/${pointerPart(name)}`, encodings, value, name);
  }
  return copy;
}
function encode(value) {
  assert(!Object.hasOwn(value, 'suiteNumberEncodings'), 'Reserved receipt field');
  const encodings = [], copy = evidenceCopy(value, '', encodings);
  return JSON.stringify({ ...copy, suiteNumberEncodings: encodings });
}
function check() {
  assert(performance.now() - started < maximumMs, '45-second entire-suite boundary');
  for (const marker of ['STOP', 'PAUSE'])
    assert(!existsSync(join(runDir, marker)), `${marker}: close this finite run, NOT_RETRY`);
}
const manifestBytes = await readFile(manifestPath), manifestHash = sha(manifestBytes), manifest = JSON.parse(manifestBytes);
assert.equal(manifest.schema, 'lifeline-hard-early-comparison-suite-v1'); assert.equal(manifest.runId, identity);
assert.equal(manifest.executionAdmitted, true, 'Preparation manifest cannot execute');
assert.equal(manifest.retryPolicy, 'NOT_RETRY'); assert.equal(manifest.outputRoot, outputRelative);
assert.equal(manifest.runnerPath, selfPath);
assert.equal(manifest.outerPath, 'web/tools/experiments/run-hard-early-comparison-v1.ps1');
assert.equal(manifest.protocolPath, 'docs/verification/multiplayer-20261022/hard-early-comparison-v1-suite-protocol.md');
assert.equal(manifest.nodePath, 'C:/Program Files/nodejs/node.exe');
assert.equal(resolve(process.execPath).toLowerCase(), resolve(manifest.nodePath).toLowerCase());
assert.deepEqual(manifest.budgets, { requestMs: 650, innerMs: 45000, outerExecutionMs: 48000,
  outerReapMs: 49500, outerMaximumMs: 50000 });
assert.deepEqual(manifest.options, { baselineHorizons: [12, 24], candidateHorizons: [0, 12, 24],
  minimumImprovement: .02, candidateCap: null, allowPass: true, rootPriors: null, topN: 5 });
const expectedUnits = { rules: 14, publication: 46, numeric: 18, forcedCut: 5, greedyCustom: 7, screenRequests: 32, screenPairs: 16 };
assert.deepEqual(manifest.expectedUnits, expectedUnits);
const phaseOrder = ['rules', 'publication', 'numeric', 'forcedCut', 'greedyCustom', 'screen'];
assert.deepEqual(manifest.phaseOrder, phaseOrder);
const helperFiles = { candidate: 'candidate', baselineObserver: 'baseline-observer', publication: 'publication-adapter',
  numeric: 'numeric-adapter', rules: 'rule-checker', forcedCut: 'forced-cut-checker',
  greedyCustom: 'greedy-custom-checker', screenAnalysis: 'screen-analysis' };
assert.deepEqual(manifest.helpers, Object.fromEntries(Object.entries(helperFiles)
  .map(([name, suffix]) => [name, `web/tools/experiments/hard-early-comparison-v1-${suffix}.mjs`])));
const documentFiles = { rules: 'fixtures', publication: 'publication-cases', numeric: 'numeric-cases',
  forcedCut: 'tactical-forced-cut-draft', greedyCustom: 'tactical-greedy-custom-draft' };
assert.deepEqual(manifest.documents, Object.fromEntries(Object.entries(documentFiles)
  .map(([name, suffix]) => [name, `docs/verification/multiplayer-20261022/hard-early-comparison-v1-${suffix}.json`])));
const moduleNames = ['MultiplayerHardRuntime.js', 'MultiplayerHardRollout.js', 'MultiplayerHardFallback.js',
  'MultiplayerHardValue.js', 'MultiplayerSearch.js', 'MultiplayerNativeGeometry.js', 'GameEngine.js',
  'AIEngine.js', 'ThreePlayerSearchAI.js', 'ThreePlayerAI.js', 'AIStateProtocol.js'];
assert.deepEqual([...manifest.modulePaths].sort(), moduleNames.map(name => 'web/web前端/' + name).sort());
assert.deepEqual(manifest.policies, { triangle: 'web/web前端/assets/research-ai/three-player-policy-v1.json',
  hexagon: 'web/web前端/assets/research-ai/hex-player-policy-v1.json' });
assert.equal(manifest.productBuildManifestPath, 'web/web前端/MultiplayerHardAIWorker.bundle.manifest.json');
assert.equal(manifest.bundlePath, 'web/web前端/MultiplayerHardAIWorker.bundle.mjs');
function local(path) {
  assert(typeof path === 'string' && path.length && !path.includes('\\'), 'Canonical source path required');
  if (path === manifest.nodePath || path === manifest.powershellPath) {
    assert(/^[A-Za-z]:\/.+\.exe$/.test(path)); return resolve(path);
  }
  const absolute = resolve(ROOT, path), rel = relative(ROOT, absolute);
  assert(rel && !rel.startsWith('..') && !rel.includes(':'), 'Source escapes repository'); return absolute;
}
assert(Array.isArray(manifest.sources) && manifest.sources.length > 11);
assert.equal(new Set(manifest.sources.map(row => row.path)).size, manifest.sources.length);
const expected = new Map(manifest.sources.map(row => {
  local(row.path); assert(/^[a-f0-9]{64}$/.test(row.sha256)); assert(Number.isInteger(row.bytes) && row.bytes > 0);
  assert(Array.isArray(row.roles) && row.roles.length); return [row.path, row];
}));
for (const path of [selfPath, manifest.outerPath, manifest.protocolPath, manifest.nodePath, manifest.powershellPath,
  manifest.productBuildManifestPath, manifest.bundlePath, ...manifest.modulePaths,
  ...Object.values(manifest.helpers), ...Object.values(manifest.documents), ...Object.values(manifest.policies)])
  assert(expected.has(path), 'Unbound required input: ' + path);
assert.equal(expected.has(manifestRelative), false, 'Manifest self-hash is external, never cyclic');
const runStat = await lstat(runDir); assert(runStat.isDirectory() && !runStat.isSymbolicLink());
const parentClaimPath = join(runDir, 'parent.claim'), parentStat = await lstat(parentClaimPath);
assert(parentStat.isFile() && !parentStat.isSymbolicLink(), 'Only the admitted parent may create this directory');
const parentClaimBytes = await readFile(parentClaimPath);
const parentClaim = JSON.parse(parentClaimBytes);
assert.equal(parentClaim.schema, 'lifeline-hard-early-parent-claim-v1');
assert.equal(parentClaim.runId, identity); assert.equal(parentClaim.status, 'STARTED_NOT_RETRY');
assert.equal(parentClaim.manifestSha256, manifestHash); assert.equal(parentClaim.retryPolicy, 'NOT_RETRY');
assert.equal(parentClaim.outputRoot, outputRelative);
assert.equal(resolve(ROOT, parentClaim.outputRoot), runDir);
assert(Number.isInteger(parentClaim.parentPid) && parentClaim.parentPid > 0);
assert.equal(parentClaim.parentPid, process.ppid, 'Direct child of the claiming parent required');
assert(/^[0-9]+$/.test(String(parentClaim.parentCreationFileTimeUtc)));
for (const path of [join(runDir, 'child.claim'), output, unitPath, requestPath, moduleRoot]) {
  assert(![...expected.keys()].some(source => local(source) === path));
  try { await lstat(path); assert.fail('Existing run evidence: NOT_RETRY: ' + path); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}
const claim = await open(join(runDir, 'child.claim'), 'wx');
await claim.writeFile(JSON.stringify({ runId: identity, pid: process.pid, manifestSha256: manifestHash,
  retryPolicy: 'NOT_RETRY', startedUtc: new Date().toISOString(), parentClaimSha256: sha(parentClaimBytes) }) + '\n');
await claim.sync(); await claim.close();
const unitsJournal = await open(unitPath, 'wx'), requestsJournal = await open(requestPath, 'wx');
const units = [], requests = [], pairs = [], generated = [], transformations = [], phaseResults = {};
let activeStage = 'source-preflight', failure = null, sourceHashesBefore = null, sourceHashesAfter = null;
let sourcesUnchanged = false, generatedUnchanged = false, productBuildBinding = null, analysis = null;
const inputs = new Map(), rawRecords = [];
async function persist(handle, value, journalName) {
  const text = encode(value), recordSha256 = sha(text);
  await handle.writeFile(text + '\n'); await handle.sync();
  const ref = { journal: journalName, recordSha256, bytesWithoutNewline: Buffer.byteLength(text) };
  rawRecords.push(ref); return ref;
}
async function snapshot() {
  const rows = await Promise.all(manifest.sources.map(async entry => {
    const bytes = await readFile(local(entry.path)); assert.equal(bytes.length, entry.bytes, entry.path + ' bytes');
    const digest = sha(bytes); assert.equal(digest, entry.sha256, entry.path + ' SHA256'); return [entry.path, digest];
  }));
  assert.equal(sha(await readFile(manifestPath)), manifestHash, 'Manifest changed'); return Object.fromEntries(rows);
}
async function input(path) {
  assert(expected.has(path), 'Unbound input: ' + path);
  if (!inputs.has(path)) {
    const bytes = await readFile(local(path)), entry = expected.get(path);
    assert.equal(bytes.length, entry.bytes); assert.equal(sha(bytes), entry.sha256); inputs.set(path, bytes);
  }
  return inputs.get(path);
}
const jsonInput = async path => JSON.parse(await input(path));
const textInput = async path => (await input(path)).toString('utf8');
function ref(document, pointer) {
  assert(typeof pointer === 'string' && pointer.startsWith('/'));
  return pointer.slice(1).split('/').reduce((value, part) => {
    const field = part.replaceAll('~1', '/').replaceAll('~0', '~');
    assert(value && Object.hasOwn(value, field), 'Missing literal pointer: ' + pointer); return value[field];
  }, document);
}
function canonicalize(text, name) {
  assert(!/\bimport\s*\(/.test(text), name + ': dynamic import forbidden');
  assert(!/^\s*import\s*["']/m.test(text), name + ': side-effect import forbidden');
  const mappings = [];
  const source = text.replace(/\bfrom(\s+)(["'])([^"']+)\2/g, (whole, space, quote, specifier) => {
    assert(/^\.\/[^/?#]+\.m?js(?:\?[^#]*)?$/.test(specifier), name + ': external import ' + specifier);
    const originalName = specifier.slice(2).split('?')[0].replace(/\.mjs$/, '.js');
    assert(moduleNames.includes(originalName), name + ': outside 11-module closure: ' + specifier);
    const replacement = './' + originalName.replace(/\.js$/, '.mjs'); mappings.push({ originalSpecifier: specifier, replacement });
    return 'from' + space + quote + replacement + quote;
  });
  assert.equal((text.match(/^\s*import\b/gm) ?? []).length, mappings.length, name + ': unaccounted static import');
  return { source, mappings };
}
async function generatedFile(relativePath, source, derivation) {
  check(); const path = join(moduleRoot, relativePath), expectedHash = sha(source);
  await writeFile(path, source, { flag: 'wx' }); const bytes = await readFile(path);
  assert.equal(sha(bytes), expectedHash);
  generated.push({ path: relativePath, bytes: bytes.length, sha256: expectedHash, ...derivation });
}
async function generatedImport(relativePath) {
  const entry = generated.find(row => row.path === relativePath); assert(entry);
  const bytes = await readFile(join(moduleRoot, relativePath));
  assert.equal(bytes.length, entry.bytes); assert.equal(sha(bytes), entry.sha256);
  return import(pathToFileURL(join(moduleRoot, relativePath)).href);
}
async function verifyGenerated() {
  for (const entry of generated) {
    const bytes = await readFile(join(moduleRoot, entry.path)); assert.equal(bytes.length, entry.bytes);
    assert.equal(sha(bytes), entry.sha256, 'Generated module drift: ' + entry.path);
  }
}
function native(rt, source) {
  assert.equal(Object.getPrototypeOf(source), rt.GameEngine.prototype); assert.equal(source._isReplayingBatch, false);
  assert.equal(source.deferTerritoryUpdates, true);
  for (const name of Object.getOwnPropertyNames(rt.GameEngine.prototype)) {
    const descriptor = Object.getOwnPropertyDescriptor(rt.GameEngine.prototype, name);
    if (typeof descriptor.value === 'function') assert.equal(source[name], descriptor.value, 'Native caller ' + name);
  }
}
function restore(rt, state) {
  const source = new rt.GameEngine({ gridSize: state.gridSize, playerCount: state.playerCount, boardShape: state.boardShape,
    startPlayer: state.startPlayer, initialPositions: state.initialPositions, rulesVersion: state.rulesVersion, deferTerritoryUpdates: true });
  rt.restoreState(source, { grid: new Map(state.gridEntries),
    edges: rt.protocol.deserializeEngineEdges(state, source.activePlayers), historyHashes: new Set(state.historyHashes),
    resignedPlayers: new Set(state.resignedPlayers), currentPlayer: state.currentPlayer, gameOver: state.gameOver,
    consecutiveSkips: state.consecutiveSkips, positionRevision: state.positionRevision, turnCount: state.turnCount,
    territoryStateRevision: state.positionRevision, territoryCacheRevision: -1, cachedTerritories: source.cachedTerritories });
  native(rt, source); assert.equal(source.hasPendingTerritoryUpdate(), true);
  assert.deepEqual(rt.protocol.serializeEngineState(source), state); return source;
}
function capture(rt, source) {
  const keys = Reflect.ownKeys(source); assert(keys.every(name => typeof name === 'string'));
  return { keys, descriptors: Object.getOwnPropertyDescriptors(source), prototype: Object.getPrototypeOf(source),
    deep: structuredClone({ ...source }), saved: structuredClone(rt.saveState(source)),
    serialized: structuredClone(rt.protocol.serializeEngineState(source)) };
}
function unchanged(rt, source, before) {
  assert.deepEqual(Reflect.ownKeys(source), before.keys); assert.equal(Object.getPrototypeOf(source), before.prototype);
  for (const name of before.keys) {
    const now = Object.getOwnPropertyDescriptor(source, name), old = before.descriptors[name]; assert(now);
    for (const field of ['enumerable', 'configurable', 'writable', 'get', 'set', 'value'])
      assert.equal(now[field], old[field], name + '/' + field);
  }
  assert.deepEqual({ ...source }, before.deep); assert.deepEqual(rt.saveState(source), before.saved);
  assert.deepEqual(rt.protocol.serializeEngineState(source), before.serialized); native(rt, source);
}
function runtimeOptions(rt, source, policy) {
  const runtime = rt.createHardRuntimeV2(source, { policySpec: structuredClone(policy), modelInfo: { id: policy.id } });
  assert.equal(runtime.modelInfo.implementationId, rt.side === 'baseline'
    ? 'multiplayer-hard-heuristic-deadline-v2' : 'multiplayer-hard-early-comparison-v1');
  assert.equal(runtime.modelInfo.lineage, policy.id); assert.equal(runtime.modelInfo.absoluteDeadlineMs, 650);
  assert.deepEqual(Object.fromEntries(['timeMs', 'rolloutPlies', 'minimumImprovement', 'candidateCap', 'allowPass', 'rootPriors']
    .map(name => [name, runtime.ai[name]])), { timeMs: 650, rolloutPlies: rt.side === 'baseline' ? [12, 24] : [0, 12, 24],
    minimumImprovement: .02, candidateCap: null, allowPass: true, rootPriors: null });
  assert.equal(Object.getPrototypeOf(runtime.ai.fallbackPolicy), rt.HardDeadlineFallbackV2.prototype);
  assert.equal(runtime.ai.fallbackPolicy.getTopMoves, rt.HardDeadlineFallbackV2.prototype.getTopMoves);
  assert.equal(runtime.ai.fallbackPolicy.searchV4, false); assert.deepEqual(runtime.ai.fallbackPolicy.spec, policy);
  assert.equal(runtime.ai.fallbackPolicy.fullRanking, null); assert.equal(runtime.ai.fallbackPolicy.lastSearch, null); return runtime;
}
function validateMoves(rt, state, moves) {
  assert(Array.isArray(moves) && moves.length > 0 && moves.length <= 5);
  const engine = restore(rt, state), before = rt.protocol.serializeEngineState(engine), seen = new Set();
  let placements = 0, passes = 0;
  for (const move of moves) {
    check(); assert(Number.isFinite(move.score)); const id = move.point === null ? 'PASS' : JSON.stringify(move.point);
    assert(!seen.has(id), 'Duplicate output action'); seen.add(id);
    if (move.point === null) {
      assert.equal(move.type, 'pass'); assert.equal(engine.gameOver, false); passes++;
    } else {
      assert(Array.isArray(move.point) && move.point.length === 2 && move.point.every(Number.isInteger));
      assert.equal(rt.GameEngine.prototype._evaluateMove.call(engine, move.point, engine.currentPlayer).legal, true);
      placements++;
    }
  }
  assert.deepEqual(rt.protocol.serializeEngineState(engine), before); native(rt, engine);
  return { legal: true, placements, passes, placementMethod: 'independent-baseline-native-evaluateMove-including-Superko',
    passMethod: 'source-bound-native-live-state-skipTurn-contract', passExecuted: false };
}
async function unit(phase, receipt) {
  check(); const id = receipt.id ?? receipt.caseId; assert.equal(typeof id, 'string');
  assert(!units.some(row => row.phase === phase && row.id === id), 'Duplicate completed correctness unit');
  const row = { phase, id, unitIndex: units.length, completedMs: performance.now() - started, receipt };
  const raw = await persist(unitsJournal, row, 'units.ndjson'); units.push({ phase, id, unitIndex: row.unitIndex, raw }); check();
}
function completePhase(phase, result, expectedStatus) {
  assert.equal(result.status, expectedStatus); assert.equal(result.units, expectedUnits[phase]);
  assert.equal(units.filter(row => row.phase === phase).length, expectedUnits[phase]);
  phaseResults[phase] = { status: result.status, units: result.units }; check();
}

try {
  check(); sourceHashesBefore = await snapshot(); check();
  const build = await jsonInput(manifest.productBuildManifestPath);
  assert.equal(build.schema, 'lifeline-application-hard-worker-bundle-v1');
  for (const name of moduleNames) assert.equal(build.sourceHashes[name], expected.get('web/web前端/' + name).sha256);
  assert.equal(build.bundleSha256, expected.get(manifest.bundlePath).sha256);
  assert.equal(build.bundleBytes, expected.get(manifest.bundlePath).bytes);
  productBuildBinding = { manifestPath: manifest.productBuildManifestPath, manifestSha256: expected.get(manifest.productBuildManifestPath).sha256,
    bundlePath: manifest.bundlePath, bundleSha256: build.bundleSha256, bundleBytes: build.bundleBytes,
    purpose: 'Current file identity only; no product execution or inherited qualification' };
  const helpers = {};
  for (const [name, path] of Object.entries(manifest.helpers)) {
    await input(path); helpers[name] = await import(pathToFileURL(local(path)).href); check();
  }
  const documents = {};
  for (const [name, path] of Object.entries(manifest.documents)) documents[name] = await jsonInput(path);
  const policies = { triangle: await jsonInput(manifest.policies.triangle), hexagon: await jsonInput(manifest.policies.hexagon) };
  assert.equal(policies.triangle.id, 'three-player-policy-v1'); assert.equal(policies.hexagon.id, 'hex-player-policy-v1');
  for (const policy of Object.values(policies)) {
    assert.equal(policy.weights.length, 16); assert(policy.weights.every(Number.isFinite)); assert.equal(policy.temperature, 1);
  }
  const sources = Object.fromEntries(await Promise.all(moduleNames.map(async name => [name, await textInput('web/web前端/' + name)])));
  const transformInput = { runtimeSource: sources['MultiplayerHardRuntime.js'], rolloutSource: sources['MultiplayerHardRollout.js'] };
  activeStage = 'derive-bound-sources';
  const candidate = helpers.candidate.buildHardEarlyComparisonV1Sources(transformInput);
  const baseline = helpers.baselineObserver.prepareHardEarlyBaselineObserver(transformInput.rolloutSource);
  const publication = helpers.publication.prepareHardEarlyPublicationAdapter({ ...transformInput,
    candidateTransformSource: await textInput(manifest.helpers.candidate), casesSource: await textInput(manifest.documents.publication) });
  const numeric = helpers.numeric.prepareHardEarlyNumericAdapter({ ...transformInput,
    candidateTransformSource: await textInput(manifest.helpers.candidate), publicationAdapterSource: await textInput(manifest.helpers.publication),
    publicationCasesSource: await textInput(manifest.documents.publication), numericCasesSource: await textInput(manifest.documents.numeric) });
  assert.deepEqual(publication.instrumentation.candidateOutputSha256, candidate.transformation.outputSha256);
  assert.equal(sha(candidate.runtimeSource), candidate.transformation.outputSha256.runtime);
  assert.equal(sha(candidate.rolloutSource), candidate.transformation.outputSha256.rollout);
  assert.equal(sha(baseline.source), baseline.instrumentation.outputSha256);
  assert.equal(sha(publication.nativeRootModuleSource), publication.instrumentation.nativeRootSha256);
  assert.equal(numeric.instrumentation.originalSyntheticSourceSha256, publication.instrumentation.syntheticSha256);
  assert.equal(baseline.instrumentation.scoringOrderingAndPublicationRulesChanged, false);
  assert.equal(baseline.instrumentation.observationOverheadIncludedInReferenceRequestTime, true);
  transformations.push({ kind: 'candidate', ...candidate.transformation }, { kind: 'baseline-observer', ...baseline.instrumentation },
    { kind: 'publication-adapter', ...publication.instrumentation }, { kind: 'numeric-adapter', ...numeric.instrumentation });
  const skipBody = sources['GameEngine.js'].split('  skipTurn() {')[1]?.split('  resignPlayer(')[0]; assert(skipBody);
  assert.equal((skipBody.match(/_createActionResult\(false/g) ?? []).length, 1);
  assert(/if \(this\.gameOver\)\s*\{\s*return this\._createActionResult\(false, "GAME_OVER"\);\s*\}/.test(skipBody));
  assert.equal((skipBody.match(/return /g) ?? []).length, 2); assert(skipBody.includes('return this._createActionResult(true, null);'));
  activeStage = 'write-isolated-modules'; await mkdir(moduleRoot);
  for (const side of ['baseline', 'candidate', 'synthetic']) await mkdir(join(moduleRoot, side));
  const converted = { baseline: {}, candidate: {} };
  for (const name of moduleNames) {
    const original = canonicalize(sources[name], name), outputName = name.replace(/\.js$/, '.mjs');
    for (const side of ['baseline', 'candidate']) {
      const raw = name === 'MultiplayerHardRollout.js' ? (side === 'baseline' ? baseline.source : candidate.rolloutSource)
        : name === 'MultiplayerHardRuntime.js' && side === 'candidate' ? candidate.runtimeSource : sources[name];
      const result = canonicalize(raw, side + '/' + name); converted[side][name] = result.source;
      if (!['MultiplayerHardRuntime.js', 'MultiplayerHardRollout.js'].includes(name)
        || side === 'baseline' && name === 'MultiplayerHardRuntime.js') assert.equal(result.source, original.source);
      await generatedFile(side + '/' + outputName, result.source, { kind: 'same-side-native-closure', side,
        inputPath: 'web/web前端/' + name, inputSha256: sha(sources[name]), intermediateSha256: sha(raw), imports: result.mappings });
    }
    if (!['MultiplayerHardRuntime.js', 'MultiplayerHardRollout.js'].includes(name))
      assert.equal(converted.baseline[name], converted.candidate[name], 'Nine unchanged dependencies');
  }
  const nativeRoot = canonicalize(publication.nativeRootModuleSource, 'native-root');
  await generatedFile('candidate/MultiplayerHardRolloutNative.mjs', nativeRoot.source,
    { kind: 'native-single-root-adapter', side: 'candidate', intermediateSha256: publication.instrumentation.nativeRootSha256, imports: nativeRoot.mappings });
  for (const [name, text, expectedHash] of [['publication', publication.syntheticModuleSource, publication.instrumentation.syntheticSha256],
    ['numeric', numeric.moduleSource, numeric.instrumentation.numericModuleSha256]]) {
    const result = canonicalize(text, name); assert.equal(result.mappings.length, 0); assert.equal(result.source, text); assert.equal(sha(text), expectedHash);
    await generatedFile('synthetic/' + name + '.mjs', text, { kind: 'controlled-synthetic-adapter', side: 'synthetic', intermediateSha256: expectedHash, imports: [] });
  }
  assert.equal(generated.length, 25); assert.equal(new Set(generated.map(row => row.path)).size, 25);
  async function load(side) {
    const names = ['GameEngine', 'AIEngine', 'AIStateProtocol', 'MultiplayerSearch', 'MultiplayerHardFallback', 'MultiplayerHardRuntime'];
    const [engine, ai, protocol, search, fallback, hard] = await Promise.all(names.map(name => generatedImport(side + '/' + name + '.mjs')));
    assert.deepEqual(hard.HARD_EXPERIMENT_OPTIONS, { timeMs: 650, rolloutPlies: side === 'baseline' ? [12, 24] : [0, 12, 24],
      minimumImprovement: .02, candidateCap: null, allowPass: true, rootPriors: null });
    return { GameEngine: engine.GameEngine, saveState: ai.saveState, restoreState: ai.restoreState,
      multiplayerMetrics: search.multiplayerMetrics, multiplayerMoveFeatures: search.multiplayerMoveFeatures,
      HardDeadlineFallbackV2: fallback.HardDeadlineFallbackV2, createHardRuntimeV2: hard.createHardRuntimeV2, protocol, side };
  }
  activeStage = 'load-isolated-modules'; await verifyGenerated(); check();
  const B = await load('baseline'), C = await load('candidate');
  const nativeModule = await generatedImport('candidate/MultiplayerHardRolloutNative.mjs');
  const publicationModule = await generatedImport('synthetic/publication.mjs'), numericModule = await generatedImport('synthetic/numeric.mjs'); check();
  activeStage = 'rules';
  const nativeChecker = helpers.publication.createNativeRootChecker({ MultiplayerRolloutAI: nativeModule.MultiplayerRolloutAI, basePolicy: policies.triangle });
  const checkNativeRoot = args => {
    check(); const before = capture(C, args.engine); let result;
    try { result = nativeChecker(args); } finally { unchanged(C, args.engine, before); }
    check(); return result;
  };
  completePhase('rules', await helpers.rules.checkHardEarlyComparisonRules({ rt: C, document: documents.rules,
    checkNativeRoot, checkBudget: check, record: receipt => unit('rules', receipt) }), 'PASS_NATIVE_RULE_UNITS');
  activeStage = 'publication'; assert.equal(publication.cases.length, 46);
  for (const testCase of publication.cases) {
    check(); const receipt = helpers.publication.runHardEarlyPublicationCase({ createSyntheticRolloutClass: publicationModule.createSyntheticRolloutClass,
      document: publication.document, testCase }); await unit('publication', receipt);
  }
  completePhase('publication', { status: 'PASS_PUBLICATION_UNITS', units: publication.cases.length }, 'PASS_PUBLICATION_UNITS');
  activeStage = 'numeric'; assert.equal(numeric.cases.length, 18);
  for (const testCase of numeric.cases) {
    check(); const receipt = helpers.numeric.runHardEarlyNumericCase({ createSyntheticRolloutClass: numericModule.createSyntheticRolloutClass,
      document: numeric.document, testCase }); await unit('numeric', receipt);
  }
  completePhase('numeric', { status: 'PASS_NUMERIC_UNITS', units: numeric.cases.length }, 'PASS_NUMERIC_UNITS');
  activeStage = 'forcedCut';
  completePhase('forcedCut', await helpers.forcedCut.checkHardEarlyForcedCut({ baselineRt: B, candidateRt: C,
    document: documents.forcedCut, mediumPolicy: policies.triangle, checkBudget: check, record: receipt => unit('forcedCut', receipt) }), 'PASS_FORCED_CUT_UNITS');
  activeStage = 'greedyCustom';
  completePhase('greedyCustom', await helpers.greedyCustom.checkHardEarlyGreedyCustom({ baselineRt: B, candidateRt: C,
    document: documents.greedyCustom, mediumPolicy: policies.triangle, checkBudget: check, record: receipt => unit('greedyCustom', receipt) }), 'PASS_GREEDY_CUSTOM_ORACLE_UNITS');
  assert.equal(units.length, 90); assert.deepEqual(Object.keys(phaseResults), phaseOrder.slice(0, -1));
  activeStage = 'screen-fixtures';
  const doc = documents.rules, sourceDefaults = doc.historicalPhysicalSourceDefaults;
  assert.equal(sourceDefaults.historicalReplayGameEngineSha256, '3351258b794ec9af4c09579eeb8be127900e7a7da07ed030c15aac19e4e46627');
  for (const entry of [doc.historicalSnapshotReceipt, doc.originalV2Fixture, ...Object.values(doc.historicalPhysicalSourceFiles)]) {
    assert.equal(expected.get(entry.path)?.sha256, entry.sha256); assert.equal(expected.get(entry.path)?.bytes, entry.bytes);
  }
  const historicalReceipt = await jsonInput(doc.historicalSnapshotReceipt.path), originals = await jsonInput(doc.originalV2Fixture.path);
  assert.equal(historicalReceipt.inputFixtureSha256, doc.originalV2Fixture.sha256);
  const snapshots = doc.historicalPhysicalSnapshots;
  assert.deepEqual(snapshots.map(row => row.id), [3, 4, 5, 6].flatMap(p => [96, 128].map(t => `p${p}t${t}`)));
  const fixtures = [];
  for (const spec of snapshots) {
    check(); const sourceFile = ref(doc, spec.fileRef), defaults = ref(doc, spec.defaultsRef);
    assert.deepEqual(defaults, sourceDefaults);
    const saved = await jsonInput(sourceFile.path), row = ref(saved, spec.rowPointer), state = ref(saved, spec.jsonPointer);
    assert.equal(row.state, state); assert.equal(sha(JSON.stringify(state)), spec.stateSha256);
    const metadata = spec.expectedRestoredMetadata, original = originals.find(item => item.state.playerCount === metadata.playerCount && item.state.turnCount === metadata.turnCount);
    assert(original); assert.equal(sha(JSON.stringify(original.state)), spec.sourceV2StateSha256);
    assert.equal(row.sourceStateSha256, spec.sourceV2StateSha256); assert.equal(row.provenance, defaults.provenance);
    assert.equal(row.sourceFixtureSha256, doc.originalV2Fixture.sha256);
    assert.equal(sha(JSON.stringify(row.actions)), spec.actionsSha256); assert.equal(row.actionsSha256, spec.actionsSha256);
    assert.equal(row.actions.length, spec.actionsLength); assert.deepEqual(row.actions, original.actions);
    assert.deepEqual(state, { ...original.state, rulesVersion: 'territory-v3' });
    for (const [name, value] of Object.entries(metadata)) assert.deepEqual(name === 'historyLength' ? state.historyHashes.length : state[name], value);
    const provenance = historicalReceipt.rows.find(item => item.players === state.playerCount)?.rawRef; assert(provenance);
    assert.equal(resolve(provenance.path), local(sourceFile.path)); assert.equal(provenance.sha256, sourceFile.sha256);
    fixtures.push({ id: spec.id, players: state.playerCount, turn: state.turnCount, state,
      stateSha256: spec.stateSha256, actionsSha256: spec.actionsSha256, sourcePath: sourceFile.path });
  }
  assert.equal(fixtures.length, 8);
  async function request(rt, fixture, context) {
    check(); activeStage = `screen-request-${requests.length}-${rt.side}-${fixture.id}`;
    const row = { phase: 'request', requestIndex: requests.length, ...context, id: fixture.id, players: fixture.players,
      turn: fixture.turn, side: rt.side, status: 'STARTED', moves: null, stats: null, fullRanking: null,
      input: { sourcePath: fixture.sourcePath, stateSha256: fixture.stateSha256, actionsSha256: fixture.actionsSha256,
        policyPath: manifest.policies[fixture.state.boardShape] } };
    await persist(requestsJournal, { ...row, phase: 'request-start' }, 'requests.ndjson'); check();
    try {
      const preparationStarted = performance.now(), source = restore(rt, fixture.state), before = capture(rt, source);
      row.sourceBeforeSha256 = stateDigest(before.deep); let runtime, callStarted = null;
      try {
        runtime = runtimeOptions(rt, source, policies[fixture.state.boardShape]);
        row.preparationMs = performance.now() - preparationStarted; check(); callStarted = performance.now();
        row.moves = runtime.ai.getTopMoves(source, source.currentPlayer, 5);
      } finally {
        if (callStarted !== null) row.elapsedMs = performance.now() - callStarted;
        try {
          // Immediately after request/factory, BEFORE independent legality probes.
          unchanged(rt, source, before); row.sourceAfterSha256 = stateDigest({ ...source });
          assert.equal(row.sourceAfterSha256, row.sourceBeforeSha256);
          row.sourceUnchanged = true; row.sourceReferencesAndDescriptorsUnchanged = true;
        } finally {
          if (runtime) { row.stats = structuredClone(runtime.ai.lastSearch); row.fullRanking = structuredClone(runtime.ai.fallbackPolicy.fullRanking); }
        }
      }
      check(); const validationStarted = performance.now();
      row.validation = validateMoves(B, fixture.state, row.moves);
      row.progress = helpers.screenAnalysis.inspectHardEarlyProgress(rt.side, row.stats, row.moves, 5);
      if (row.progress.baselineComplete) {
        assert(Array.isArray(row.fullRanking)); assert.equal(row.fullRanking.length, row.stats.fallbackSearch.baselineCandidatesCompleted);
        assert.equal(new Set(row.fullRanking.map(move => JSON.stringify(move.point))).size, row.fullRanking.length);
        for (const move of row.fullRanking) assert(Array.isArray(move.point) && Number.isFinite(move.score) && Number.isFinite(move.prior));
      } else assert.equal(row.fullRanking, null);
      row.validationMs = performance.now() - validationStarted; row.status = 'COMPLETE';
      row.raw = await persist(requestsJournal, row, 'requests.ndjson'); requests.push(row); check(); return row;
    } catch (error) {
      if (row.status !== 'COMPLETE') { row.status = 'FAIL'; row.error = errorInfo(error); await persist(requestsJournal, row, 'requests.ndjson'); }
      throw error;
    }
  }
  for (const [fixtureIndex, fixture] of fixtures.entries()) for (const [round, order] of [
    ['baseline', 'candidate'], ['candidate', 'baseline']].entries()) {
    const pairIndex = pairs.length, members = {};
    for (const [orderIndex, side] of order.entries()) members[side] = await request(side === 'baseline' ? B : C,
      fixture, { pairIndex, fixtureIndex, round, orderIndex, order });
    const fallbackCompared = members.baseline.progress.baselineComplete && members.candidate.progress.baselineComplete;
    if (fallbackCompared) assert.deepEqual(members.baseline.fullRanking, members.candidate.fullRanking, 'Complete fallback ranking parity');
    const pair = { phase: 'pair', pairIndex, id: fixture.id, order, fallbackCompared,
      requestIndices: order.map(side => members[side].requestIndex) };
    pair.raw = await persist(requestsJournal, pair, 'requests.ndjson'); pairs.push(pair); check();
  }
  assert.equal(requests.length, 32); assert.equal(pairs.length, 16);
  // Inspect ORIGINAL numeric objects before any receipt encoding. No action,
  // score, timing or equality filter changes the fixed 32-request population.
  analysis = helpers.screenAnalysis.analyzeHardEarlyRequests(requests);
  assert.equal(analysis.status, 'REQUEST_RECORD_ANALYSIS_ONLY');
  phaseResults.screen = { status: analysis.finiteWorkGatesPassed ? 'PASS_FINITE_WORK_GATES' : 'NO_GAIN', requests: 32, pairs: 16 };
  assert.deepEqual(Object.keys(phaseResults), phaseOrder); check();
} catch (error) {
  failure = { stage: activeStage, ...errorInfo(error) };
  await persist(unitsJournal, { phase: 'failure', ...failure }, 'units.ndjson');
}
try {
  activeStage = 'final-identity-check'; check(); sourceHashesAfter = await snapshot();
  assert.deepEqual(sourceHashesAfter, sourceHashesBefore); sourcesUnchanged = true;
  assert.equal(sha(await readFile(parentClaimPath)), sha(parentClaimBytes), 'Parent claim changed');
  await verifyGenerated();
  assert.equal(generated.length, 25); generatedUnchanged = true; check();
} catch (error) {
  failure ??= { stage: activeStage, ...errorInfo(error) };
  await persist(unitsJournal, { phase: 'final-check-failure', ...errorInfo(error) }, 'units.ndjson');
}
await unitsJournal.sync(); await requestsJournal.sync(); await unitsJournal.close(); await requestsJournal.close();
const complete = !failure && sourcesUnchanged && generatedUnchanged && units.length === 90 && requests.length === 32 && pairs.length === 16;
const gatePassed = Boolean(complete && analysis?.finiteWorkGatesPassed);
const report = { schema: 'lifeline-hard-early-comparison-suite-result-v1', runId: identity,
  status: !complete ? 'FAIL_CLOSED' : gatePassed ? 'PASS_FINITE_SUITE_AND_WORK_GATES' : 'NO_GAIN_GATE_CLOSED',
  failure, retryPolicy: 'NOT_RETRY', command: [process.execPath, ...process.argv.slice(1)], node: process.version,
  manifestPath, manifestSha256: manifestHash, parentClaimSha256: sha(parentClaimBytes),
  budgets: manifest.budgets, options: manifest.options, expectedUnits, completedCorrectnessUnits: units.length,
  completedRequests: requests.length, completedPairs: pairs.length, phaseOrder, phaseResults,
  sourceHashesBefore, sourceHashesAfter, sourcesUnchanged, generatedUnchanged, productBuildBinding,
  generated, transformations, units, pairs,
  requests: requests.map(({ moves, stats, fullRanking, ...row }) => ({ ...row, moveCount: moves.length,
    rawMovesSha256: sha(encode({ moves })), rawStatsSha256: sha(encode({ stats })), rawFullRankingSha256: sha(encode({ fullRanking })) })),
  analysis, rawRecords, rawPaths: { units: unitPath, requests: requestPath },
  summaryPreparedMs: performance.now() - started, gatePassed,
  completionRequiresChildExit0: true, completionRequiresOuterClose: true,
  productionAdmitted: false, strengthVerified: false, browserLatencyVerified: false,
  limits: ['One fixed finite suite; no warmup, pilot, replayed historical action, retry, resumed unit or selected sample.',
    'Reference includes the frozen publication observer. Its overhead is measured and may change deadline work; no uninstrumented-product speed comparison.',
    'Rule native single-root evidence, synthetic publication/numeric guards, synthetic tactical states and fixed size15 screen are distinct evidence classes.',
    'Custom size8 tactical coverage does not replace fixed size15 screening or default-start teacher qualification.',
    'Request times exclude restore/validation/loading; the entire suite, writing and verification count against child45 and parent48/49.5/50.',
    'PASS output validity uses the source-bound live-state contract; independent screen validation executes no PASS.',
    'A summary PASS is provisional until child exit0, its after-write boundary and the exact parent handle closure are verified.',
    'No product, training, long-task, general win-rate or general subsecond-response admission follows.'] };
await writeFile(output, encode(report) + '\n', { flag: 'wx' });
const afterReportMs = performance.now() - started;
let afterReportBoundaryPassed = true;
try { check(); } catch { afterReportBoundaryPassed = false; }
const finalGatePassed = gatePassed && afterReportBoundaryPassed;
process.exitCode = finalGatePassed ? 0 : 1;
console.log(JSON.stringify({ runId: identity, status: afterReportBoundaryPassed ? report.status : 'FAIL_AFTER_REPORT_BOUNDARY',
  reportStatus: report.status, output, completedCorrectnessUnits: units.length, completedRequests: requests.length,
  completedPairs: pairs.length, afterReportMs, afterReportBoundaryPassed, gatePassed: finalGatePassed,
  completionRequiresChildExit0: true, completionRequiresOuterClose: true, retryPolicy: 'NOT_RETRY' }));
