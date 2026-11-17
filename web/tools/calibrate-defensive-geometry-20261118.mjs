// Local, bounded diagnostic. Never persist or export the derived teacher's labels.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, mkdtemp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine, RootMode } from '../web前端/GameEngine.js?v=20261029-unified-r1';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { assertCompletedTrainingLabel, defensiveTrainingLabel } from '../web前端/DefensiveTrainingTeacher.js';
import { nativeReplySearchEngine } from '../web前端/DefensiveReplyCoverage.js';
import { installNativeEdgeGeometry } from '../web前端/MultiplayerNativeGeometry.js';
import { engineFromTrainingState, SOURCES } from './defensive-training-data-v1.mjs';
import { unseal } from './neural-posttraining-data-v2.mjs';

assert.ok(process.argv.length === 2 || process.argv.length === 3 && process.argv[2] === '--full-g11',
  'Only the bounded --full-g11 mode is accepted');
const fullG11 = process.argv[2] === '--full-g11';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const root = resolve('.');
const inputPath = resolve(root, 'working/tmp/high-level-ai-20261117/product-teacher-pilot-ae7914ce06104d518abe2fd92910fcc4/input.json');
const bytes = await readFile(inputPath);
assert.equal(sha(bytes), '4c051d5b7a7a15ced937bef2126c71e70a9dbf7168a5ceace5a706f0fa607830');
const inputs = JSON.parse(bytes);
assert.equal(inputs.length, 8);
let reference = null;
if (fullG11) {
  const id = 'opening-b-black-5-white-3-p20';
  assert.equal(inputs[7].id, id);
  assert.equal(inputs[7].split, 'validation');
  const base = resolve(root, 'working/tmp/high-level-ai-20261117/product-teacher-pilot-ae7914ce06104d518abe2fd92910fcc4');
  const receiptBytes = await readFile(resolve(base, 'receipts/000007.json'));
  const manifestBytes = await readFile(resolve(base, 'shards/000007/manifest.json'));
  const sampleBytes = await readFile(resolve(base, `shards/000007/samples/${id}.json`));
  assert.equal(sha(receiptBytes), '4426613e3aa606c96cbbfd56d8a53b308b7d7cb7fc8f39c8649abcf3297034d0');
  assert.equal(sha(manifestBytes), 'a4cd07ac80359c01ac4935dd6ab3eaea1d7e908554965297098b89c4a9fce2fc');
  assert.equal(sha(sampleBytes), 'c9ddc6a928a7531a0ca1f4b945e7ef20675a7eae747d799395f0a06ca3baf081');
  const receipt = unseal(JSON.parse(receiptBytes)), manifest = JSON.parse(manifestBytes);
  const sample = unseal(JSON.parse(sampleBytes));
  assert.equal(receipt.kind, 'QUALIFIED');
  assert.equal(receipt.qualification.method, 'frozen_producer_completed_source_bound_check');
  assert.equal(receipt.qualification.producer_progress, 'COMPLETE');
  assert.equal(receipt.qualification.manifest_sha256, sha(manifestBytes));
  assert.equal(receipt.sample_sha256, sha(sampleBytes));
  assert.equal(receipt.id, id); assert.equal(receipt.index, 7); assert.equal(receipt.split, 'validation');
  assert.equal(receipt.shard_identity, manifest.identity);
  assert.equal(manifest.status, 'COMPLETE_DATA_NOT_TRAINED');
  assert.equal(manifest.input_sha256, receipt.shard_input_sha256);
  assert.equal(manifest.samples.length, 1);
  assert.deepEqual(manifest.samples[0], { id, split: 'validation', path: `samples/${id}.json`, sha256: sha(sampleBytes) });
  assert.equal(sample.identity, manifest.identity);
  assert.equal(sample.id, id); assert.equal(sample.split, 'validation');
  assert.equal(sample.sourceStateHash, receipt.source_sha256);
  assert.equal(sample.sourceStateHash, digest(sample.sourceState));
  assert.deepEqual(sample.sourceState, inputs[7].state);
  assertCompletedTrainingLabel(sample.label);
  assert.deepEqual(Object.keys(manifest.source_hashes).sort(), [...SOURCES].sort());
  for (const path of SOURCES) assert.equal(sha(await readFile(resolve(root, path))), manifest.source_hashes[path], `Source changed: ${path}`);
  reference = { sample, receiptSha256: sha(receiptBytes), manifestSha256: sha(manifestBytes), sampleSha256: sha(sampleBytes) };
}

// Check both sides: a clone that lost a root must never make the source eligible.
function singleClassic(engine) {
  return !!engine && !engine.isTopologyBoard && (engine.rootMode ?? 'classic') === 'classic'
    && (engine.rootRulesVersion ?? 'root-v1') === 'root-v1'
    && Array.isArray(engine.activePlayers) && engine.activePlayers.length > 0
    && engine.activePlayers.every(player => {
      const roots = engine._getRoots(player), initial = engine._getInitialPosition(player);
      return roots.length === 1 && Array.isArray(initial) && initial.length === 2
        && roots[0][0] === initial[0] && roots[0][1] === initial[1];
    });
}
function installIfSafe(source, clone) {
  if (!singleClassic(source) || !singleClassic(clone)
      || JSON.stringify(source.activePlayers) !== JSON.stringify(clone.activePlayers)
      || source.activePlayers.some(p => JSON.stringify(source._getRoots(p)) !== JSON.stringify(clone._getRoots(p)))) return null;
  return installNativeEdgeGeometry(clone);
}

// Only the in-memory construction call differs; the teacher file remains untouched.
const teacherPath = resolve(root, 'web/web前端/DefensiveTrainingTeacher.js');
const original = await readFile(teacherPath, 'utf8');
let derived = original;
for (const name of ['GameEngine.js?v=20261029-unified-r1', 'AIEngine.js?v=20261029-unified-r1', 'DefensiveReplyCoverage.js']) {
  const specifier = `"./${name}"`;
  assert.equal(derived.split(specifier).length, 2);
  const [file, query] = name.split('?');
  const url = pathToFileURL(resolve(root, 'web/web前端', file)).href + (query ? `?${query}` : '');
  derived = derived.replace(specifier, JSON.stringify(url));
}
const construct = 'const engine = nativeReplySearchEngine(source), actor = source.currentPlayer;';
assert.equal(derived.split(construct).length, 2);
derived = derived.replace(construct, 'const engine = globalThis[Symbol.for("lifeline.geometry.diagnostic.20261118")](source), actor = source.currentPlayer;');
const hook = Symbol.for('lifeline.geometry.diagnostic.20261118');
assert.equal(globalThis[hook], undefined);
let installed = null;
globalThis[hook] = source => {
  const clone = nativeReplySearchEngine(source);
  installed = installIfSafe(source, clone);
  return clone;
};
const candidate = (await import('data:text/javascript;base64,' + Buffer.from(derived).toString('base64'))).defensiveTrainingLabel;
const stable = search => { const copy = structuredClone(search); delete copy.elapsedMs; return copy; };
// Archived JSON cannot distinguish -0 from +0. Apply only to that comparison.
function normalizeSignedZero(value) {
  if (typeof value === 'number' && Object.is(value, -0)) return 0;
  if (Array.isArray(value)) return value.map(normalizeSignedZero);
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, normalizeSignedZero(item)]));
  return value;
}

let fixtureChecks = null;
if (!fullG11) {
// A real root-v2 position: leave native method intact and retain both roots.
const multi = new GameEngine({ gridSize: 9, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: RootMode.FIXED_DOUBLE, initialRoots: { BLACK: [[0, 0], [2, 2]], WHITE: [[8, 0], [5, 2]] } });
assert.equal(multi._getRoots('BLACK').length, 2);
for (const [a, b] of [[[0, 0], [0, 2]], [[2, 2], [4, 2]]]) {
  const states = multi._getPlayerStates('BLACK');
  for (const point of multi.getLinePoints(a, b)) {
    const endpoint = JSON.stringify(point) === JSON.stringify(a) || JSON.stringify(point) === JSON.stringify(b);
    multi._setState(point, endpoint ? states.node : states.line);
  }
  multi._getEdges('BLACK').add(multi._edgeKey(a, b));
}
const multiBefore = multi._captureReplayState(), nativeConnected = multi._getOpponentConnectedPieces;
assert.equal(installIfSafe(multi, multi), null);
assert.equal(multi._getOpponentConnectedPieces, nativeConnected);
const multiAlive = multi._getOpponentConnectedPieces('BLACK');
for (const point of ['0,0', '0,1', '0,2', '2,2', '3,2', '4,2']) assert.ok(multiAlive.has(point));
assert.deepEqual(multi._captureReplayState(), multiBefore);
assert.throws(() => defensiveTrainingLabel(multi), /classic root-v1/);

// Exercise reuse across a changed occupancy, a changed edge set, and restoration.
const edgeSource = engineFromTrainingState(inputs[0].state);
const plain = nativeReplySearchEngine(edgeSource), cached = nativeReplySearchEngine(edgeSource);
assert.equal(installIfSafe(multi, cached), null);
assert.equal(installIfSafe(edgeSource, multi), null);
const edgeSourceBefore = edgeSource._captureReplayState();
const geometry = installIfSafe(edgeSource, cached);
assert.ok(geometry);
const edge = [...plain._getEdges('BLACK')].find(value => {
  const [a, b] = value.split('|').map(x => x.split(',').map(Number));
  return plain.getLinePoints(a, b).length >= 3;
});
assert.ok(edge, 'The frozen fixture must include an edge with an interior point');
const [a, b] = edge.split('|').map(x => x.split(',').map(Number));
const interior = plain.getLinePoints(a, b)[1];
const plainSaved = plain._captureReplayState(), cacheSaved = cached._captureReplayState();
function compareGeometry() {
  assert.deepEqual([...plain._getOpponentConnectedPieces('BLACK')].sort(), [...cached._getOpponentConnectedPieces('BLACK')].sort());
  assert.deepEqual([...plain._getEdges('BLACK')].sort(), [...cached._getEdges('BLACK')].sort());
}
compareGeometry(); compareGeometry();
for (const engine of [plain, cached]) engine._setState(interior, 0);
compareGeometry();
plain._restoreReplayState(plainSaved); cached._restoreReplayState(cacheSaved);
compareGeometry();
for (const engine of [plain, cached]) engine._getEdges('BLACK').delete(edge);
compareGeometry();
plain._restoreReplayState(plainSaved); cached._restoreReplayState(cacheSaved);
compareGeometry();
assert.ok(geometry.stats.hits > 0, 'The geometry diagnostic must observe actual hits');
assert.deepEqual(plain._captureReplayState(), plainSaved);
assert.deepEqual(cached._captureReplayState(), cacheSaved);
assert.deepEqual(edgeSource._captureReplayState(), edgeSourceBefore);
fixtureChecks = { actualMultiRootNativeFallback: true, occupancyEdgeSetRestoreParity: true,
  geometryCache: { ...geometry.stats, size: geometry.size } };
}

let cases;
if (fullG11) {
  cases = [{ id: inputs[7].id, state: inputs[7].state, maxNodes: 50000 }];
} else {
const g5 = new GameEngine({ gridSize: 5, playerCount: 2, rulesVersion: 'territory-v3', deferTerritoryUpdates: true });
g5._isReplayingBatch = true;
for (const point of [[2, 0], [3, 1], [0, 1], [0, 4]]) assert.equal(g5.playMove(point).success, true);
cases = inputs.map(row => ({ id: row.id, state: row.state, maxNodes: 200 }))
  .concat([{ id: 'g5-complete', state: serializeEngineState(g5), maxNodes: 10000 }]);
}
const rows = [];
try {
  for (const item of cases) {
    const source = engineFromTrainingState(item.state), sourceState = serializeEngineState(source);
    assert.deepEqual(sourceState, item.state);
    const before = source._captureReplayState(), records = [];
    for (const kind of ['baseline', 'candidate', 'candidate', 'baseline']) {
      installed = null;
      const started = performance.now();
      const result = (kind === 'baseline' ? defensiveTrainingLabel : candidate)(source,
        { maxNodes: item.maxNodes, timeMs: 1, now: () => 0 });
      const wallMs = performance.now() - started;
      assert.deepEqual(serializeEngineState(source), sourceState);
      assert.deepEqual(source._captureReplayState(), before);
      if (kind === 'candidate') assert.ok(installed, 'Expected eligible isolated clone');
      if (result.status !== 'COMPLETE_LABEL') {
        assert.equal(result.label, null);
        assert.equal(result.search.incompleteReason, 'NODE_BUDGET');
      }
      records.push({ kind, wallMs, result, cache: installed ? { ...installed.stats, size: installed.size } : null });
    }
    const first = records[0].result;
    for (const { result } of records.slice(1)) {
      assert.equal(result.status, first.status);
      assert.deepEqual(stable(result.search), stable(first.search));
      if (first.status === 'COMPLETE_LABEL') {
        assert.ok(isDeepStrictEqual(result.label.moves, first.label.moves), 'Complete root values or targets differ');
        assert.deepEqual(result.label.legalActionKeys, first.label.legalActionKeys);
      } else assert.equal(result.label, null);
    }
    if (item.id === 'g5-complete' || fullG11) assert.equal(first.status, 'COMPLETE_LABEL');
    if (fullG11) {
      assert.deepEqual(normalizeSignedZero(stable(first.search)), normalizeSignedZero(stable(reference.sample.label.search)));
      assert.deepEqual(first.label.legalActionKeys, reference.sample.label.legalActionKeys);
      const withoutFeatures = moves => moves.map(({ point, value, target }) => ({ point, value, target }));
      assert.ok(isDeepStrictEqual(normalizeSignedZero(withoutFeatures(first.label.moves)),
        normalizeSignedZero(withoutFeatures(reference.sample.label.moves))),
        'Complete root values or targets differ from the qualified reference');
    }
    rows.push({ id: item.id, stateSha256: digest(sourceState), maxNodes: item.maxNodes,
      status: first.status, searchSha256: digest(stable(first.search)), nodes: first.search.nodes,
      cutoffs: first.search.cutoffs, completedDepth: first.search.completedDepth,
      rootActionsCompleted: first.search.rootActionsCompleted,
      completeRootValuesTargetsSha256: first.label ? digest(first.label.moves) : null,
      measurements: records.map(({ kind, wallMs, cache }) => ({ kind, wallMs, cache })) });
  }
} finally { delete globalThis[hook]; }
assert.ok(rows.some(row => row.measurements.some(m => m.cache?.hits > 0)));
const files = [...new Set([...SOURCES, 'web/web前端/MultiplayerNativeGeometry.js',
  'web/tools/calibrate-defensive-geometry-20261118.mjs'])];
const hashes = Object.fromEntries(await Promise.all(files.map(async p => [p, sha(await readFile(resolve(root, p)))])));
const outputBase = resolve(root, 'working/tmp/high-level-ai-20261117');
await mkdir(outputBase, { recursive: true });
const output = await mkdtemp(resolve(outputBase, fullG11 ? 'defensive-geometry-full-g11-' : 'defensive-geometry-'));
const report = { schema: fullG11 ? 'defensive-geometry-full-g11-diagnostic-20261118' : 'defensive-geometry-diagnostic-20261118',
  ...(fullG11 ? { mode: 'full-g11', reference: { receiptSha256: reference.receiptSha256,
    manifestSha256: reference.manifestSha256, sampleSha256: reference.sampleSha256,
    stableSearchAndCompleteRootValuesTargetsMatch: true,
    comparisonSemantics: 'Archived comparison normalizes signed zero because JSON serializes -0 as 0; no other numbers change; in-memory ABBA remains strict' } } : {}), observedUtc: new Date().toISOString(),
  scope: 'Bounded isolated diagnostic only; no labels, model fitting, strength, product admission or deployment',
  nodeVersion: process.version, inputPath, inputSha256: sha(bytes), hashes, derivedSha256: sha(derived),
  comparison: 'ABBA, same nodes/depth/actions; stable search receipt and complete root vectors compared in memory',
  ...(fixtureChecks ? { fixtureChecks } : {}), rows,
  limitations: ['No general equivalence proof; coverage is limited to these fixtures and visited search prefixes.',
    'Partial searches do not establish full root-value parity.', 'Wall time is diagnostic, not an uncontended benchmark.',
    'History and Superko behavior receive only the frozen fixtures and normal search traversal; no exhaustive history coverage.'] };
await writeFile(resolve(output, 'result.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ output, cases: rows.length, complete: rows.filter(r => r.status === 'COMPLETE_LABEL').length,
  cacheHits: rows.reduce((sum, r) => sum + r.measurements.reduce((n, m) => n + (m.cache?.hits ?? 0), 0), 0) }));
