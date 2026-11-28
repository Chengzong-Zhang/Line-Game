// Small isolated geometry gate check. Does not run any complete large-board leaf.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { hasNativeRowTerritoryGeometry, createRowTerritoryFlood } from './RowTerritoryFloodV2.mjs';
const [sourceArg, outputArg] = process.argv.slice(2); assert(sourceArg && outputArg);
const sourcePath = resolve(sourceArg), sourceBytes = await readFile(sourcePath);
const { GameEngine } = await import(pathToFileURL(sourcePath).href);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const files = [sourcePath, new URL('./RowTerritoryFloodV2.mjs', import.meta.url), new URL(import.meta.url)];
const sourceHashes = Object.fromEntries(await Promise.all(files.map(async file => [String(file), sha(await readFile(file))])));
const checks = [], make = (boardShape = 'hexagon', gridSize = 5) => new GameEngine({ playerCount: 4, gridSize, boardShape, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
for (const shape of ['triangle', 'hexagon']) for (const size of [5, 9, 15]) {
  const engine = make(shape, size); assert.equal(hasNativeRowTerritoryGeometry(engine), true); assert(createRowTerritoryFlood(engine));
  checks.push(`native-${shape}-${size}-accepted`);
}
const reject = (name, mutate) => {
  const engine = make(); mutate(engine);
  assert.equal(hasNativeRowTerritoryGeometry(engine), false, name); assert.equal(createRowTerritoryFlood(engine), null, name);
  checks.push(name);
};
reject('changed-row-offset-rejected', engine => engine._rowIndexOffsets[1]++);
reject('stale-grid-metadata-rejected', engine => engine._rowIndexGridSize++);
reject('stale-shape-metadata-rejected', engine => engine._rowIndexBoardShape = 'triangle');
reject('duplicate-point-rejected', engine => engine.validPositions[1] = [...engine.validPositions[0]]);
reject('missing-point-rejected', engine => engine.validPositions.pop());
reject('non-native-coordinate-set-rejected', engine => engine.validPositions[0] = [0, 0]);
reject('reordered-points-rejected', engine => [engine.validPositions[0], engine.validPositions[1]] = [engine.validPositions[1], engine.validPositions[0]]);
reject('map-wrong-index-rejected', engine => engine._keyToIdx.set(engine.validPositions[0].join(','), 1));
reject('map-extra-alias-rejected', engine => engine._keyToIdx.set('999,999', 0));
reject('map-missing-key-rejected', engine => engine._keyToIdx.delete(engine.validPositions[0].join(',')));
reject('position-set-extra-alias-rejected', engine => engine.positionKeys.add('999,999'));
reject('point-index-mismatch-rejected', engine => engine._pointToIndex = () => 0);
reject('invalid-coordinate-index-mismatch-rejected', engine => {
  const native = engine._pointToIndex; engine._pointToIndex = point => point[0] === -1 ? 0 : native.call(engine, point);
});
reject('modified-adjacency-rejected', engine => engine._adjIdxList[0] = []);
reject('modified-boundary-rejected', engine => engine._boundaryIdxs.pop());
reject('wrong-wall-word-count-rejected', engine => engine._wallKeyWordCount++);
reject('wrong-native-scratch-size-rejected', engine => engine._bfsRequired = new Int32Array(1));
reject('invalid-native-scratch-epoch-rejected', engine => engine._bfsEpoch = NaN);
reject('malformed-accessor-point-rejected', engine => Object.defineProperty(engine.validPositions, '0', { get() { throw new Error('custom getter'); } }));
const unsupported = new GameEngine({ playerCount: 4, gridSize: 5, rulesVersion: 'territory-v1', deferTerritoryUpdates: true });
assert.equal(hasNativeRowTerritoryGeometry(unsupported), false); assert.equal(createRowTerritoryFlood(unsupported), null);
checks.push('unsupported-rule-rejected');
// Coordinate lookup instrumentation may wrap Map.get without changing geometry.
const instrumented = make(), nativeGet = instrumented._keyToIdx.get;
instrumented._keyToIdx.get = function(key) { return nativeGet.call(this, key); };
assert.equal(hasNativeRowTerritoryGeometry(instrumented), true); checks.push('equivalent-budget-lookup-wrapper-accepted');
const preparationDeadline = Symbol('preparation deadline'), timedPreparation = make();
timedPreparation._keyToIdx.get = () => { throw preparationDeadline; };
assert.throws(() => hasNativeRowTerritoryGeometry(timedPreparation), error => error === preparationDeadline);
assert.throws(() => createRowTerritoryFlood(timedPreparation), error => error === preparationDeadline);
checks.push('geometry-deadline-propagates-without-fallback');
const pointDeadline = Symbol('point-index deadline'), timedPoint = make();
timedPoint._pointToIndex = () => { throw pointDeadline; };
assert.throws(() => hasNativeRowTerritoryGeometry(timedPoint), error => error === pointDeadline);
checks.push('point-index-deadline-propagates-without-fallback');
const timedArea = make('hexagon', 15), boundedArea = createRowTerritoryFlood(timedArea), areaDeadline = Symbol('area deadline');
const rawGet = timedArea._keyToIdx.get; let areaLookups = 0;
timedArea._keyToIdx.get = function(key) { if (++areaLookups === 64) throw areaDeadline; return rawGet.call(this, key); };
assert.throws(() => boundedArea(timedArea.validPositions, new Set(), new Set()), error => error === areaDeadline);
assert.equal(areaLookups, 64); checks.push('area-preserves-every-64-live-lookup-deadline');
let floodLookups = 0;
timedArea._keyToIdx.get = function(key) { if (++floodLookups === 3) throw areaDeadline; return rawGet.call(this, key); };
assert.throws(() => boundedArea([], new Set(), new Set()), error => error === areaDeadline);
assert.equal(floodLookups, 3); checks.push('row-propagation-also-polls-live-deadline');
const engine = make(), fast = createRowTerritoryFlood(engine), fullWall = engine.validPositions.map(point => [...point]);
for (const [polygon, friendly, enemy] of [
  [[], new Set(), new Set()], [fullWall, new Set(), new Set()], [fullWall, new Set(['999,999']), new Set()],
  [fullWall, new Set(), new Set([engine.validPositions[0].join(',')])],
  [engine.validPositions.filter((_, i) => i % 3), new Set(), new Set()],
]) assert.equal(fast(polygon, friendly, enemy), engine._getValidatedTerritoryArea(polygon, friendly, enemy));
checks.push('native-scalar-parity-after-early-returns');
engine._keyToIdx.clear(); engine.validPositions[0][0] = 99;
assert.throws(() => fast(fullWall, new Set(), new Set()), /coordinate index changed/); assert.equal(createRowTerritoryFlood(engine), null);
checks.push('helper-reuse-rejects-live-index-mutation');
assert.equal(sha(await readFile(sourcePath)), sha(sourceBytes));
for (const file of files) assert.equal(sha(await readFile(file)), sourceHashes[String(file)]);
const report = { status: 'PASS_ROW_GEOMETRY_V2_SMALL_GUARD_CHECK', checks, sourceHashes, command: process.argv,
  scope: 'Strict geometry eligibility plus five scalar cases only; no complete size15 leaf, performance, label or production acceptance.' };
await writeFile(resolve(outputArg), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); console.log(JSON.stringify(report));
