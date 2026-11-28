import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

Error.stackTraceLimit = 0;
const root = new URL('../../../', import.meta.url);
const baselineUrl = new URL('local_artifacts/territory-performance-20261022-r3/baseline/web/GameEngine.js', root);
const candidateIndex = process.argv.indexOf('--candidate');
const candidateUrl = candidateIndex < 0
  ? new URL('local_artifacts/territory-performance-20261022-r3/candidates/flood/GameEngine.js', root)
  : pathToFileURL(resolve(process.argv[candidateIndex + 1]));
const sha = value => createHash('sha256').update(value).digest('hex');
async function load(url) {
  const source = await readFile(url, 'utf8');
  const { default: Engine } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  return { Engine, sha256: sha(source) };
}
const baseline = await load(baselineUrl), candidate = await load(candidateUrl);
assert.equal(baseline.sha256, 'b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0');
const options = count => ({ gridSize: 9, playerCount: count, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
const expectedCover = (engine, polygon, keys) => {
  const covered = engine._getCoveredPoints(polygon);
  return [...keys].every(key => covered.has(key));
};
const pointKey = point => point.join(',');
const ring = [[3, 2], [3, 1], [2, 1], [1, 2], [1, 3], [2, 3]];
const shapeCases = [
  ['empty', []],
  ['single', [ring[0]]],
  ['open-line', [[1, 1], [2, 1], [3, 1]]],
  ['ring', ring],
  ['closed-ring', [...ring, ring[0]]],
  ['adjacent-duplicate', [...ring.slice(0, 2), ring[1], ...ring.slice(2)]],
  ['double-trace', [...ring, ...ring]],
  ['inward-excursion', [...ring.slice(0, 3), [2, 2], ring[2], ...ring.slice(3)]],
  ['outward-excursion', [...ring.slice(0, 3), [2, 0], ring[2], ...ring.slice(3)]],
  ['concave-open-mouth', ring.slice(0, 5)],
  ['concave-closed-notch', [[4, 2], [4, 1], [4, 0], [3, 1], [2, 1], [2, 0],
    [1, 1], [0, 2], [0, 3], [0, 4], [1, 4], [2, 4], [3, 3]]],
  ['invalid-vertex', [...ring, [99, 99]]],
];
let coverageComparisons = 0, rawComparisons = 0, snapshotsRetained = 0;
for (const count of [2, 3, 4, 6]) {
  const actual = new candidate.Engine(options(count)), reference = new baseline.Engine(options(count));
  const offset = count >= 4 ? 6 : 0;
  const shift = point => point.map(coordinate => coordinate + offset);
  for (const [name, unshifted] of shapeCases) {
    const polygon = unshifted.map(shift);
    const queries = [[], [shift([2, 2])], [shift([0, 0])], [polygon[0]].filter(Boolean),
      [...polygon], [shift([2, 2]), shift([0, 0])], [[999, 999]], actual.getValidPositions()];
    for (const points of queries) {
      const keys = new Set(points.map(pointKey));
      assert.equal(actual._coversFriendlyNodes(polygon, keys), expectedCover(reference, polygon, keys), `${count}/${name}/${JSON.stringify(points)}`);
      coverageComparisons++;
      // A prior public result must survive both early exit and a complete flood.
      const saved = actual._getCoveredPoints(polygon);
      const savedBits = actual.validPositions.map(point => saved.has(pointKey(point)));
      actual._coversFriendlyNodes([], new Set([pointKey(actual.validPositions[0])]));
      actual._coversFriendlyNodes(polygon, new Set([pointKey(shift([2, 2]))]));
      assert.deepEqual(actual.validPositions.map(point => saved.has(pointKey(point))), savedBits);
      snapshotsRetained++;
    }
  }
  // Interleave true/false results and forced epoch rollover. Required markers
  // from a previous epoch must not turn an unrelated dry node into a target.
  const polygon = ring.map(shift), dry = new Set([pointKey(shift([2, 2]))]);
  actual._bfsRequired.fill(1);
  actual._bfsEpoch = 0x7ffffffe;
  actual._getCoveredPoints([]); // Rollover in the public snapshot method.
  assert.equal(actual._bfsRequired.every(value => value === 0), true);
  assert.equal(actual._coversFriendlyNodes(polygon, dry), expectedCover(reference, polygon, dry));
  actual._bfsRequired.fill(1);
  actual._bfsEpoch = 0x7ffffffe;
  assert.equal(actual._coversFriendlyNodes(polygon, dry), expectedCover(reference, polygon, dry));
  assert.equal(actual._bfsEpoch, 1);
  for (let i = 0; i < 30; i++) {
    const wall = i % 2 ? polygon : [];
    assert.equal(actual._coversFriendlyNodes(wall, dry), expectedCover(reference, wall, dry));
    coverageComparisons++;
  }

  // Raw scorer comparisons retain polygon order, discrete/geometric areas,
  // v1's inward/wedge behavior and v2's exact candidate checks.
  for (const [name, contour] of shapeCases.filter(([name]) => !['empty', 'single', 'invalid-vertex'].includes(name))) {
    for (const friendly of [[], [shift([2, 2])], [shift(ring[0]), shift(ring[3])]]) {
      for (const enemies of [[], [shift([2, 2])]]) {
        for (const requireClosedRegion of [false, true]) {
          const args = [friendly, [], enemies, { requireClosedRegion, initialContour: contour.map(shift) }];
          assert.deepEqual(actual._computeRawTerritory(...args), reference._computeRawTerritory(...args), `raw/${count}/${name}/${requireClosedRegion}`);
          rawComparisons++;
        }
      }
    }
  }
}

// Boundary friends are dry iff marked as walls; an exposed boundary target
// rejects before scanning any interior adjacency list.
let earlyExitAdjacencyReads = 0, referenceAdjacencyReads = 0;
{
  const a = new candidate.Engine(options(6)), b = new baseline.Engine(options(6));
  const boundary = a.validPositions[a._boundaryIdxs[0]], keys = new Set([pointKey(boundary)]);
  const countReads = (engine, record) => {
    engine._adjIdxList = new Proxy(engine._adjIdxList, { get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/.test(key)) record();
      return Reflect.get(target, key, receiver);
    } });
  };
  countReads(a, () => earlyExitAdjacencyReads++); countReads(b, () => referenceAdjacencyReads++);
  assert.equal(a._coversFriendlyNodes([], keys), expectedCover(b, [], keys));
  assert.equal(earlyExitAdjacencyReads, 0);
  assert.ok(referenceAdjacencyReads > 0);
  assert.equal(a._coversFriendlyNodes([boundary], keys), true);
}

// Bad polygon data or an iterator exception cannot poison later buffer use.
let exceptionalInputs = 0;
{
  const a = new candidate.Engine(options(2)), b = new baseline.Engine(options(2));
  const keys = new Set(['2,2']);
  const faults = [null, [null], { *[Symbol.iterator]() { yield [0, 0]; throw Error('INJECTED_POLYGON_FAILURE'); } }];
  const outcome = fn => { try { return { result: fn() }; } catch (error) { return { name: error.name, message: error.message }; } };
  for (const polygon of faults) {
    assert.deepEqual(outcome(() => a._coversFriendlyNodes(polygon, keys)), outcome(() => expectedCover(b, polygon, keys)));
    assert.equal(a._coversFriendlyNodes(ring, keys), expectedCover(b, ring, keys));
    exceptionalInputs++;
  }
}

// Instance and prototype rewrites must retain the old oracle, its calls and
// thrown errors. The complete scorer must not bypass native-method guards.
const overrides = [];
for (const name of ['_getCoveredPoints', '_pointToIndex']) {
  for (const target of ['instance', 'prototype']) {
    const a = new candidate.Engine(options(2)), b = new baseline.Engine(options(2));
    const objectA = target === 'prototype' ? candidate.Engine.prototype : a;
    const objectB = target === 'prototype' ? baseline.Engine.prototype : b;
    const originalA = objectA[name], originalB = objectB[name];
    let callsA = 0, callsB = 0;
    try {
      objectA[name] = function (...args) { callsA++; return originalA.apply(this, args); };
      objectB[name] = function (...args) { callsB++; return originalB.apply(this, args); };
      assert.equal(a._coversFriendlyNodes(ring, new Set(['2,2'])), expectedCover(b, ring, new Set(['2,2'])));
      assert.equal(callsA, callsB);
      const args = [[[2, 2]], [], [], { requireClosedRegion: true, initialContour: [...ring, ...ring] }];
      assert.deepEqual(a._computeRawTerritory(...args), b._computeRawTerritory(...args));
      assert.equal(callsA, callsB);
      assert.ok(callsA > 0);
      overrides.push({ name, target, calls: callsA });
      objectA[name] = objectB[name] = function () { throw Error('INJECTED_ORACLE_FAILURE'); };
      assert.throws(() => a._coversFriendlyNodes(ring, new Set()), /INJECTED_ORACLE_FAILURE/);
      assert.throws(() => expectedCover(b, ring, new Set()), /INJECTED_ORACLE_FAILURE/);
    } finally { objectA[name] = originalA; objectB[name] = originalB; }
    assert.equal(a._coversFriendlyNodes(ring, new Set(['2,2'])), expectedCover(b, ring, new Set(['2,2'])));
  }
}

const report = {
  status: 'PASS', scope: 'Exact boolean flood query and ordered raw scorer differential; no browser or formal performance claim',
  hashes: { baseline: baseline.sha256, candidate: candidate.sha256, verifier: sha(await readFile(new URL(import.meta.url))) },
  coverageComparisons, rawComparisons, snapshotsRetained, exceptionalInputs,
  earlyExit: { candidateAdjacencyReads: earlyExitAdjacencyReads, referenceAdjacencyReads },
  bothEpochRolloverPaths: true, overrides,
};
const evidence = new URL('docs/verification/territory-performance-20261022-r3/flood/', root);
await mkdir(evidence, { recursive: true });
await writeFile(new URL('verification.json', evidence), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
