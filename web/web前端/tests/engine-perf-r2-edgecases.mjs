import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import Current from '../GameEngine.js';

const root = new URL('../../../', import.meta.url);
const baseSource = await readFile(new URL('local_artifacts/parallel-performance-20261022-r2/baseline/web/GameEngine.js', root), 'utf8');
const { default: Reference } = await import(`data:text/javascript;base64,${Buffer.from(baseSource).toString('base64')}`);
const sha = source => createHash('sha256').update(source).digest('hex');
assert.equal(sha(baseSource), '1545a4678e488057d70b5b3f038a42c9393b17b125afb2e45f769acd45d85b5c');
const hashes = { baseline: sha(baseSource), current: sha(await readFile(new URL('../GameEngine.js', import.meta.url), 'utf8')) };
const options = { gridSize: 9, playerCount: 2, rulesVersion: 'territory-v2', deferTerritoryUpdates: true };
const a = new Current(options), b = new Reference(options);
const ring = [[3, 2], [3, 1], [2, 1], [1, 2], [1, 3], [2, 3]];
const contours = [
  ['simple', ring],
  ['repeated-first-at-end', [...ring, ring[0]]],
  ['adjacent-duplicate', [...ring.slice(0, 2), ring[1], ...ring.slice(2)]],
  ['double-trace', [...ring, ...ring]],
  ['closed-double-trace', [...ring, ...ring, ring[0]]],
  ['interior-excursion', [...ring.slice(0, 3), [2, 2], ring[2], ...ring.slice(3)]],
  ['external-excursion', [...ring.slice(0, 3), [2, 0], ring[2], ...ring.slice(3)]],
];
let rawComparisons = 0;
const rawCases = [];
for (const [name, contour] of contours) {
  for (const friendly of [[[2, 2]], [ring[0], ring[3]], [...ring]]) {
    for (const enemies of [[], [[0, 0]], [[2, 2]], [[2, 3]]]) {
      for (const requireClosedRegion of [false, true]) {
        const actual = a._computeRawTerritory(friendly, [], enemies, { requireClosedRegion, initialContour: contour });
        const expected = b._computeRawTerritory(friendly, [], enemies, { requireClosedRegion, initialContour: contour });
        assert.deepEqual(actual, expected, `${name}/${JSON.stringify(friendly)}/${JSON.stringify(enemies)}/${requireClosedRegion}`);
        rawComparisons++;
      }
    }
  }
  rawCases.push(name);
}

// Enumerate all reference paths on small DAGs, then compare the exact ordered
// subsequence that can cover the required friendly nodes. Impossible branches
// may disappear, but eligible paths and their tie-breaking order may not.
let pathComparisons = 0, referencePaths = 0, retainedPaths = 0, prunedPaths = 0;
const pathsA = new Current(options), pathsB = new Reference(options);
for (const [source, target] of [[[0, 0], [4, 4]], [[4, 0], [0, 4]], [[2, 2], [2, 2]]]) {
  for (const enemies of [[], [[1, 1]], [[2, 1], [1, 2]]]) {
    const enemyIndices = new Set(enemies.map(point => pathsA._pointToIndex(point)));
    const src = pathsA._pointToIndex(source), dst = pathsA._pointToIndex(target);
    const bfsA = pathsA._bfsFromSource(src, enemyIndices), bfsB = pathsB._bfsFromSource(src, enemyIndices);
    const all = [...pathsB._iterateTerritoryPaths(bfsB, src, dst)];
    for (const fixedA of [[], ring, [[0, 0], [0, 1], [1, 0]]]) {
      const fixedB = ring.slice(0, 3);
      for (const friends of [[[2, 2]], [[0, 8]], [source, target]]) {
        for (const sides of [1, 2, 3]) {
          const keys = new Set(friends.map(point => point.join(',')));
          const eligible = path => [fixedA, fixedB].some((fixed, i) => (sides & (1 << i)) && [...keys].every(key => pathsB._getCoveredPoints([...fixed, ...path]).has(key)));
          const selected = [...pathsA._iterateCoveredTerritoryPaths(bfsA, src, dst, fixedA, fixedB, keys, () => sides)];
          assert.deepEqual(selected.filter(eligible), all.filter(eligible), 'pruning removed or reordered an eligible path');
          referencePaths += all.length;
          retainedPaths += selected.length;
          prunedPaths += all.length - selected.length;
          pathComparisons++;
        }
      }
    }
  }
}
assert.ok(prunedPaths > 0, 'DAG subtree pruning was not exercised');

// The incumbent can shrink while a generator is suspended at a yielded path.
// It must stop only when both perimeter bounds become strictly too large.
const bfs = pathsA._bfsFromSource(pathsA._pointToIndex([0, 0]), new Set());
let allowed = 3;
const live = pathsA._iterateCoveredTerritoryPaths(bfs, pathsA._pointToIndex([0, 0]), pathsA._pointToIndex([4, 4]), ring, ring, new Set(['2,2']), () => allowed);
assert.equal(live.next().done, false);
allowed = 0;
assert.equal(live.next().done, true);

// Wrapping native methods must retain diagnostic/subclass observability.
const overrides = [];
for (const name of ['_bfsFromSource', '_reconstructPaths', '_iterateReconstructedPaths', '_iterateTerritoryPaths', '_getCoveredPoints']) {
  const ca = new Current(options), cb = new Reference(options);
  const originalA = ca[name], originalB = cb[name];
  let callsA = 0, callsB = 0;
  ca[name] = function (...args) { callsA++; return originalA.apply(this, args); };
  cb[name] = function (...args) { callsB++; return originalB.apply(this, args); };
  const rawOptions = { requireClosedRegion: true, initialContour: [...ring, ...ring] };
  assert.deepEqual(ca._computeRawTerritory([[2, 2]], [], [], rawOptions), cb._computeRawTerritory([[2, 2]], [], [], rawOptions), `${name}: instance override`);
  assert.equal(callsA, callsB, `${name}: override call order/count changed`);
  assert.ok(callsA > 0, `${name}: override was bypassed`);
  overrides.push({ name, calls: callsA });
}
const originalA = Current.prototype._iterateTerritoryPaths, originalB = Reference.prototype._iterateTerritoryPaths;
let callsA = 0, callsB = 0;
try {
  Current.prototype._iterateTerritoryPaths = function (...args) { callsA++; return originalA.apply(this, args); };
  Reference.prototype._iterateTerritoryPaths = function (...args) { callsB++; return originalB.apply(this, args); };
  const rawOptions = { requireClosedRegion: true, initialContour: [...ring, ...ring] };
  assert.deepEqual(a._computeRawTerritory([[2, 2]], [], [], rawOptions), b._computeRawTerritory([[2, 2]], [], [], rawOptions));
  assert.equal(callsA, callsB);
  assert.ok(callsA > 0);
} finally {
  Current.prototype._iterateTerritoryPaths = originalA;
  Reference.prototype._iterateTerritoryPaths = originalB;
}

const report = { status: 'PASS', scope: 'Exact engine boundary and ordered path differential; no browser/device or performance claim', hashes, rawCases, rawComparisons, pathComparisons, referencePaths, retainedPaths, prunedPaths, liveIncumbentCancellation: true, overrides, prototypeOverrideCalls: callsA };
await writeFile(new URL('docs/verification/parallel-performance-20261022-r2/engine/edgecases.json', root), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
