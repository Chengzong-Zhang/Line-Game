import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

Error.stackTraceLimit = 0;
const root = new URL('../../../', import.meta.url);
const option = (name, fallback) => { const i = process.argv.indexOf(name); return i < 0 ? fallback : process.argv[i + 1]; };
const label = option('--label', 'integrated-guards');
assert.match(label, /^[a-z0-9-]+$/);
const sha = value => createHash('sha256').update(value).digest('hex');
const load = async url => {
  const source = await readFile(url, 'utf8');
  const { default: Engine } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  return { Engine, sha256: sha(source) };
};
const baseline = await load(new URL('local_artifacts/territory-performance-20261022-r3/baseline/web/GameEngine.js', root));
const candidate = await load(pathToFileURL(resolve(option('--candidate', 'local_artifacts/territory-performance-20261022-r3/candidates/integrated/GameEngine.js'))));
assert.equal(baseline.sha256, 'b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0');
const settings = { gridSize: 9, playerCount: 2, rulesVersion: 'territory-v2', deferTerritoryUpdates: true };
const ring = [[3, 2], [3, 1], [2, 1], [1, 2], [1, 3], [2, 3]];
const rawArgs = [[[2, 2]], [], [], { requireClosedRegion: true, initialContour: [...ring, ...ring] }];
const failures = [];
const checkEqual = (actual, expected, name) => {
  try { assert.deepEqual(actual, expected); } catch (_) { failures.push({ name, actual, expected }); }
};
const outcome = fn => { try { return { result: fn() }; } catch (error) { return { error: error.message, type: error.name }; } };
const transparent = [], stateful = [];
for (const name of ['_pointToIndex', '_getWallSetKey', '_hasBoundaryCycle', '_getOuterContourFromPoints']) {
  for (const target of ['instance', 'prototype']) {
    const run = (Engine, throwAt = null) => {
      const engine = new Engine(settings), owner = target === 'instance' ? engine : Engine.prototype;
      const original = owner[name], calls = [];
      owner[name] = function (...args) {
        calls.push(args);
        if (calls.length === throwAt) throw Error(`STATEFUL_${name}_${throwAt}`);
        return original.apply(this, args);
      };
      const args = name === '_getOuterContourFromPoints'
        ? [[[2, 2]], ring, [], { requireClosedRegion: true }]
        : rawArgs;
      try { return { ...outcome(() => engine._computeRawTerritory(...args)), count: calls.length, traceSha256: sha(JSON.stringify(calls)) }; }
      finally { if (target === 'instance') delete owner[name]; else owner[name] = original; }
    };
    const expected = run(baseline.Engine), actual = run(candidate.Engine);
    checkEqual(actual, expected, `transparent/${target}/${name}`);
    transparent.push({ name, target, baseline: expected, candidate: actual });
    // At this ordinal the frozen implementation must still invoke the oracle.
    // A result returned earlier by the candidate is an observable error change.
    const throwAt = Math.max(1, expected.count - 1);
    const expectedFailure = run(baseline.Engine, throwAt), actualFailure = run(candidate.Engine, throwAt);
    checkEqual(actualFailure, expectedFailure, `stateful/${target}/${name}`);
    stateful.push({ name, target, throwAt, baseline: expectedFailure, candidate: actualFailure });
  }
}

// A warm raw/BFS memo must not bypass a subsequently rewritten helper. A
// rewritten new helper disables its optimization; the legacy full query is
// then evaluated and compared against the frozen baseline's result.
const warmOverrideChecks = [];
for (const name of ['_coversFriendlyNodes', '_getValidatedTerritoryArea', '_getCoveredPoints']) {
  for (const target of ['instance', 'prototype']) {
    const a = new candidate.Engine(settings), b = new baseline.Engine(settings);
    const expected = b._computeRawTerritory(...rawArgs);
    checkEqual(a._computeRawTerritory(...rawArgs), expected, `warm-setup/${name}/${target}`);
    checkEqual(a._computeRawTerritory(...rawArgs), expected, `warm-hit/${name}/${target}`);
    const before = a._getTerritoryDependencyStats();
    assert.ok(before.rawHits > 0, 'the raw memo must be warm before rewriting a helper');
    const owner = target === 'instance' ? a : candidate.Engine.prototype, original = owner[name];
    let calls = 0;
    owner[name] = function (...args) { calls++; return original.apply(this, args); };
    try {
      checkEqual(a._computeRawTerritory(...rawArgs), expected, `warm-override/${name}/${target}`);
      const after = a._getTerritoryDependencyStats();
      checkEqual(after.rawHits, before.rawHits, `raw-cache-bypass/${name}/${target}`);
      checkEqual(after.bfsExactHits, before.bfsExactHits, `bfs-exact-cache-bypass/${name}/${target}`);
      checkEqual(after.bfsDependencyHits, before.bfsDependencyHits, `bfs-dependency-cache-bypass/${name}/${target}`);
      warmOverrideChecks.push({ name, target, calls, cacheHitsUnchanged: after.rawHits === before.rawHits
        && after.bfsExactHits === before.bfsExactHits && after.bfsDependencyHits === before.bfsDependencyHits });
    } finally { if (target === 'instance') delete owner[name]; else owner[name] = original; }
    checkEqual(a._computeRawTerritory(...rawArgs), expected, `after-restore/${name}/${target}`);
  }
}

const report = { status: failures.length ? 'FAIL' : 'PASS',
  scope: 'Frozen-oracle call order, stateful exceptions and warm-cache native-guard compatibility; no timing claim',
  hashes: { baseline: baseline.sha256, candidate: candidate.sha256, verifier: sha(await readFile(new URL(import.meta.url))) },
  transparent, stateful, warmOverrideChecks, failures };
const evidence = new URL(`docs/verification/territory-performance-20261022-r3/${label}/`, root);
await mkdir(evidence, { recursive: true });
await writeFile(new URL('verification.json', evidence), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ status: report.status, hashes: report.hashes, failures: failures.map(failure => failure.name), warmOverrideChecks }));
assert.equal(failures.length, 0, 'Native-guard compatibility failures are preserved in verification.json');
