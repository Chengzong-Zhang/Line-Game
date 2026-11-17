// Bounded value-search integration regression; no labels are persisted.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../GameEngine.js?v=20261029-unified-r1';
import { serializeEngineState } from '../AIStateProtocol.js';
import { defensiveTrainingLabel } from '../DefensiveTrainingTeacher.js';
import { auditDefensiveReplyCoverage, nativeReplySearchEngine } from '../DefensiveReplyCoverage.js';
import { engineFromTrainingState } from '../../tools/defensive-training-data-v1.mjs';

assert.ok(process.argv.length === 2 || process.argv.length === 3 && process.argv[2] === '--full-g11');

const options = { gridSize: 11, playerCount: 2, boardShape: 'triangle',
  rulesVersion: 'territory-v3', deferTerritoryUpdates: true };
const make = overrides => new GameEngine({ ...options, ...overrides });
const isOptimized = engine => engine._getOpponentConnectedPieces !== GameEngine.prototype._getOpponentConnectedPieces;
const source = make(); source._isReplayingBatch = true;
for (const point of [[1, 0], [9, 0], [0, 9], [2, 8]]) assert.equal(source.playMove(point).success, true);
const sourceBefore = source._captureReplayState();
assert.equal(isOptimized(nativeReplySearchEngine(source)), false, 'coverage/default remains native');
const plain = nativeReplySearchEngine(source), cached = nativeReplySearchEngine(source, { valueGeometry: true });
assert.equal(isOptimized(cached), true);
for (const overrides of [{ gridSize: 9 }, { rulesVersion: 'territory-v2' }, { boardShape: 'hexagon' }, { playerCount: 3 }]) {
  const other = make(overrides);
  assert.equal(isOptimized(nativeReplySearchEngine(other, { valueGeometry: true })), false);
}
for (const overrides of [
  { initialPositions: { BLACK: [0, 10], WHITE: [10, 0] } },
  { initialRoots: { BLACK: [[0, 10]], WHITE: [[10, 0]] } },
]) {
  const custom = make(overrides), customClone = nativeReplySearchEngine(custom, { valueGeometry: true });
  assert.equal(isOptimized(customClone), true);
  assert.deepEqual(serializeEngineState(customClone), serializeEngineState(custom));
}
const mismatched = make(); mismatched.roots.BLACK = [[1, 0]];
assert.equal(isOptimized(nativeReplySearchEngine(mismatched, { valueGeometry: true })), false);
const multi = make({ rootMode: 'fixed-double' });
assert.throws(() => defensiveTrainingLabel(multi, { maxNodes: 0, timeMs: 0 }), /classic root-v1/);
assert.throws(() => auditDefensiveReplyCoverage(multi, { depth: 4, maxNodes: 0, timeMs: 0 }), /classic root-v1/);

function compare() {
  for (const player of plain.activePlayers) {
    assert.deepEqual([...cached._getOpponentConnectedPieces(player)], [...plain._getOpponentConnectedPieces(player)]);
    assert.deepEqual([...cached._getEdges(player)], [...plain._getEdges(player)]);
  }
  assert.deepEqual(serializeEngineState(cached), serializeEngineState(plain));
}
compare(); compare();
const plainSaved = plain._captureReplayState(), cachedSaved = cached._captureReplayState();
// Root absent: neither implementation removes an otherwise broken edge.
for (const engine of [plain, cached]) {
  engine._setState(engine._getInitialPosition('BLACK'), 0);
  engine._setState([0, 1], 0);
}
compare();
assert.ok(plain._getEdges('BLACK').has('0,0|0,9'));
plain._restoreReplayState(plainSaved); cached._restoreReplayState(cachedSaved);
// Broken edge, then restored same coordinates and edge set.
for (const engine of [plain, cached]) engine._setState([0, 1], 0);
compare(); assert.equal(plain._getEdges('BLACK').has('0,0|0,9'), false);
plain._restoreReplayState(plainSaved); cached._restoreReplayState(cachedSaved);
compare(); compare();
// PASS updates turn and full Superko history identically; then restore twice.
assert.equal(plain.skipTurn().success, true); assert.equal(cached.skipTurn().success, true);
compare(); assert.deepEqual(plain.getLegalMoves(), cached.getLegalMoves());
plain._restoreReplayState(plainSaved); cached._restoreReplayState(cachedSaved);
compare();
plain._restoreReplayState(plainSaved); cached._restoreReplayState(cachedSaved);
compare();
assert.deepEqual(source._captureReplayState(), sourceBefore);

const drift = nativeReplySearchEngine(source, { valueGeometry: true });
drift.positionKeys.delete([...drift.positionKeys][0]);
assert.throws(() => drift._getOpponentConnectedPieces('BLACK'), /geometry contract changed/);
const rootDrift = nativeReplySearchEngine(source, { valueGeometry: true });
rootDrift.roots.BLACK = [[1, 0]];
assert.throws(() => rootDrift._getOpponentConnectedPieces('BLACK'), /geometry contract changed/);

// Load only a local baseline variant of the current teacher; all code except
// the opt-in is identical. This is a visited-prefix check, not a full label.
let text = await readFile(new URL('../DefensiveTrainingTeacher.js', import.meta.url), 'utf8');
for (const name of ['GameEngine.js?v=20261029-unified-r1', 'AIEngine.js?v=20261029-unified-r1', 'DefensiveReplyCoverage.js']) {
  const quoted = `"./${name}"`;
  assert.equal(text.split(quoted).length, 2);
  text = text.replace(quoted, JSON.stringify(new URL(`../${name}`, import.meta.url).href));
}
const optedIn = 'nativeReplySearchEngine(source, { valueGeometry: true })';
assert.equal(text.split(optedIn).length, 2);
text = text.replace(optedIn, 'nativeReplySearchEngine(source)');
const baseline = (await import(`data:text/javascript;base64,${Buffer.from(text).toString('base64')}`)).defensiveTrainingLabel;
const budget = { maxNodes: 200, timeMs: 1, now: () => 0 };
const a = baseline(source, budget), b = defensiveTrainingLabel(source, budget);
assert.equal(a.status, b.status);
assert.deepEqual(a.search, b.search);
assert.ok(isDeepStrictEqual(a.label, b.label), 'Baseline and candidate labels differ');
assert.deepEqual(source._captureReplayState(), sourceBefore);
let full = null;
if (process.argv[2] === '--full-g11') {
  const input = await readFile('working/tmp/high-level-ai-20261117/product-teacher-pilot-ae7914ce06104d518abe2fd92910fcc4/input.json');
  assert.equal(createHash('sha256').update(input).digest('hex'), '4c051d5b7a7a15ced937bef2126c71e70a9dbf7168a5ceace5a706f0fa607830');
  const row = JSON.parse(input)[7];
  assert.equal(row.id, 'opening-b-black-5-white-3-p20');
  const fixture = engineFromTrainingState(row.state), saved = fixture._captureReplayState();
  const fullBudget = { maxNodes: 50000, timeMs: 1, now: () => 0 };
  const reference = baseline(fixture, fullBudget), result = defensiveTrainingLabel(fixture, fullBudget);
  assert.equal(reference.status, 'COMPLETE_LABEL'); assert.equal(result.status, reference.status);
  assert.deepEqual(result.search, reference.search);
  assert.ok(isDeepStrictEqual(result.label, reference.label), 'Complete baseline and candidate labels differ');
  assert.deepEqual(fixture._captureReplayState(), saved);
  full = { nodes: result.search.nodes, rootActions: result.search.rootActionsCompleted,
    completedDepth: result.search.completedDepth, exactParity: true };
}
console.log(JSON.stringify({ status: 'PASS', scope: 'fixed-domain geometry, fallback, restoration, PASS/history, 200-node visited prefix', full }));
