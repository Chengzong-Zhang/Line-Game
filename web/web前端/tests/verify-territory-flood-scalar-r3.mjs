import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

Error.stackTraceLimit = 0;
const root = new URL('../../../', import.meta.url);
const sha = value => createHash('sha256').update(value).digest('hex');
const option = (name, fallback) => { const i = process.argv.indexOf(name); return i < 0 ? fallback : process.argv[i + 1]; };
const label = option('--label', 'flood-scalar');
assert.match(label, /^[a-z0-9-]+$/);
const candidateUrl = pathToFileURL(resolve(option('--candidate', 'local_artifacts/territory-performance-20261022-r3/candidates/flood-scalar/GameEngine.js')));
const load = async url => {
  const source = await readFile(url, 'utf8');
  const { default: Engine } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  return { Engine, sha256: sha(source) };
};
const baseline = await load(new URL('local_artifacts/territory-performance-20261022-r3/baseline/web/GameEngine.js', root));
const candidate = await load(candidateUrl);
assert.equal(baseline.sha256, 'b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0');
const suiteUrl = new URL('./verify-territory-flood-r3.mjs', import.meta.url);
let suite = await readFile(suiteUrl, 'utf8');
const suiteSha256 = sha(suite);
assert.equal(suiteSha256, '341f66aa0ecf841190ac3fe0d0d87c69308a06680f6a9086268d52915b2e82d1');
// Reuse the frozen first candidate's complete suite without editing it or its
// accepted evidence. Only source/output routing changes in this in-memory copy.
suite = suite.replace("new URL('../../../', import.meta.url)", `new URL(${JSON.stringify(root.href)})`)
  .replace("new URL('local_artifacts/territory-performance-20261022-r3/candidates/flood/GameEngine.js', root)", `new URL(${JSON.stringify(candidateUrl.href)})`)
  .replace('readFile(new URL(import.meta.url))', `readFile(new URL(${JSON.stringify(suiteUrl.href)}))`)
  .replace("'docs/verification/territory-performance-20261022-r3/flood/'", JSON.stringify(`docs/verification/territory-performance-20261022-r3/${label}/boolean-suite/`));
await import(`data:text/javascript;base64,${Buffer.from(suite).toString('base64')}`);

const options = count => ({ gridSize: 9, playerCount: count, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
const expectedArea = (engine, polygon, friendly, enemy) => {
  const covered = engine._getCoveredPoints(polygon);
  if (![...friendly].every(key => covered.has(key))) return null;
  if ([...enemy].some(key => covered.has(key))) return null;
  return covered.size;
};
const ring = [[3, 2], [3, 1], [2, 1], [1, 2], [1, 3], [2, 3]];
const contours = [[], [ring[0]], ring, [...ring, ring[0]], [...ring, ...ring],
  [...ring.slice(0, 3), [2, 2], ring[2], ...ring.slice(3)],
  [[4, 2], [4, 1], [4, 0], [3, 1], [2, 1], [2, 0], [1, 1], [0, 2], [0, 3], [0, 4], [1, 4], [2, 4], [3, 3]]];
let scalarComparisons = 0, snapshotsRetained = 0;
for (const count of [2, 3, 4, 6]) {
  const a = new candidate.Engine(options(count)), b = new baseline.Engine(options(count));
  const shift = point => point.map(coordinate => coordinate + (count >= 4 ? 6 : 0));
  const keys = points => new Set(points.map(point => shift(point).join(',')));
  const groups = [[], [[2, 2]], [[0, 0]], [ring[0]], ring, [[999, 999]], [[2, 2], [0, 0]]].map(keys);
  for (const unshifted of contours) {
    const polygon = unshifted.map(shift);
    const snapshot = a._getCoveredPoints(polygon);
    const saved = a.validPositions.map(point => snapshot.has(point.join(',')));
    for (const friendly of groups) for (const enemy of groups) {
      assert.equal(a._getValidatedTerritoryArea(polygon, friendly, enemy), expectedArea(b, polygon, friendly, enemy));
      scalarComparisons++;
    }
    assert.deepEqual(a.validPositions.map(point => snapshot.has(point.join(','))), saved);
    snapshotsRetained++;
  }
  a._bfsRequired.fill(1); a._bfsEpoch = 0x7ffffffe;
  assert.equal(a._getValidatedTerritoryArea(ring.map(shift), keys([[2, 2]]), new Set()), expectedArea(b, ring.map(shift), keys([[2, 2]]), new Set()));
  assert.equal(a._bfsEpoch, 1);
}

let exceptionalInputs = 0;
const overrides = [];
const outcome = fn => { try { return { value: fn() }; } catch (error) { return { name: error.name, message: error.message }; } };
{
  const a = new candidate.Engine(options(2)), b = new baseline.Engine(options(2));
  const friendly = new Set(['2,2']), enemy = new Set(['0,0']);
  for (const polygon of [null, [null], { *[Symbol.iterator]() { yield [0, 0]; throw Error('SCALAR_POLYGON_FAILURE'); } }]) {
    assert.deepEqual(outcome(() => a._getValidatedTerritoryArea(polygon, friendly, enemy)), outcome(() => expectedArea(b, polygon, friendly, enemy)));
    assert.equal(a._getValidatedTerritoryArea(ring, friendly, enemy), expectedArea(b, ring, friendly, enemy));
    exceptionalInputs++;
  }
}
for (const name of ['_getCoveredPoints', '_pointToIndex']) for (const target of ['instance', 'prototype']) {
  const a = new candidate.Engine(options(2)), b = new baseline.Engine(options(2));
  const objectA = target === 'prototype' ? candidate.Engine.prototype : a;
  const objectB = target === 'prototype' ? baseline.Engine.prototype : b;
  const originalA = objectA[name], originalB = objectB[name];
  let callsA = 0, callsB = 0;
  try {
    objectA[name] = function (...args) { callsA++; return originalA.apply(this, args); };
    objectB[name] = function (...args) { callsB++; return originalB.apply(this, args); };
    assert.equal(a._getValidatedTerritoryArea(ring, new Set(['2,2']), new Set()), expectedArea(b, ring, new Set(['2,2']), new Set()));
    assert.equal(callsA, callsB);
    const args = [[[2, 2]], [], [], { requireClosedRegion: true, initialContour: [...ring, ...ring] }];
    assert.deepEqual(a._computeRawTerritory(...args), b._computeRawTerritory(...args));
    assert.equal(callsA, callsB);
    overrides.push({ name, target, calls: callsA });
    objectA[name] = objectB[name] = function () { throw Error('SCALAR_ORACLE_FAILURE'); };
    assert.throws(() => a._getValidatedTerritoryArea(ring, new Set(), new Set()), /SCALAR_ORACLE_FAILURE/);
    assert.throws(() => expectedArea(b, ring, new Set(), new Set()), /SCALAR_ORACLE_FAILURE/);
  } finally { objectA[name] = originalA; objectB[name] = originalB; }
  assert.equal(a._getValidatedTerritoryArea(ring, new Set(['2,2']), new Set()), expectedArea(b, ring, new Set(['2,2']), new Set()));
}
const report = { status: 'PASS', scope: 'Exact scalar validation differential; no formal performance claim',
  hashes: { baseline: baseline.sha256, candidate: candidate.sha256, reusedSuite: suiteSha256, verifier: sha(await readFile(new URL(import.meta.url))) },
  scalarComparisons, snapshotsRetained, exceptionalInputs, scalarEpochRollover: true, overrides,
  reusedBooleanSuite: 'boolean-suite/verification.json' };
const evidence = new URL(`docs/verification/territory-performance-20261022-r3/${label}/`, root);
await mkdir(evidence, { recursive: true });
await writeFile(new URL('verification.json', evidence), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
