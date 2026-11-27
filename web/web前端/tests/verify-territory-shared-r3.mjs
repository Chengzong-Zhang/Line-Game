import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FRAME_CASES, makeFrameFixture } from './frame-latency-fixtures.mjs';

const root = new URL('../../../', import.meta.url);
const baselineUrl = new URL('local_artifacts/territory-performance-20261022-r3/baseline/web/GameEngine.js', root);
const option = name => {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  assert.ok(process.argv[index + 1] && !process.argv[index + 1].startsWith('--'), `${name} needs a value`);
  return process.argv[index + 1];
};
const candidatePath = option('--candidate');
const candidateUrl = candidatePath ? pathToFileURL(resolve(candidatePath))
  : new URL('local_artifacts/territory-performance-20261022-r3/candidates/shared/GameEngine.js', root);
const label = option('--label') ?? 'shared';
assert.match(label, /^[a-zA-Z0-9_-]+$/, 'label must be a single safe output directory name');
const outputRelative = `docs/verification/territory-performance-20261022-r3/${label}/`;
const output = new URL(outputRelative, root);
const hash = text => createHash('sha256').update(text).digest('hex');
const baselineSource = await readFile(baselineUrl, 'utf8');
const candidateSource = await readFile(candidateUrl, 'utf8');
assert.equal(hash(baselineSource), 'b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0');
await mkdir(output, { recursive: true });
const asModule = source => import(`data:text/javascript;base64,${Buffer.from(`${source}\n//# sourceURL=shared-r3-${hash(source).slice(0, 12)}.mjs`).toString('base64')}`);
const { default: Baseline } = await asModule(baselineSource);
const { default: Candidate } = await asModule(candidateSource);
const hashes = { baseline: hash(baselineSource), current: hash(candidateSource) };

// Reuse the existing edge assertions without editing their frozen source or
// output. This includes source==target, repeated contour vertices and native
// method/prototype overrides, as well as complete ordered raw-scoring output.
if (!process.argv.includes('--metrics')) {
  const edgeUrl = new URL('./engine-perf-r2-edgecases.mjs', import.meta.url);
  let edge = await readFile(edgeUrl, 'utf8');
  assert.equal(hash(edge), '4acb410d0a5cbf1a2d9a72ba8948a2176e13c7e1fd12614a08febf3ac4fcf530');
  edge = edge.replace("import Current from '../GameEngine.js';", `const {default: Current} = await import(${JSON.stringify(`data:text/javascript;base64,${Buffer.from(candidateSource).toString('base64')}`)});`)
    .replace("new URL('../../../', import.meta.url)", `new URL(${JSON.stringify(root.href)})`)
    .replace('local_artifacts/parallel-performance-20261022-r2/baseline/web/GameEngine.js', 'local_artifacts/territory-performance-20261022-r3/baseline/web/GameEngine.js')
    .replace('1545a4678e488057d70b5b3f038a42c9393b17b125afb2e45f769acd45d85b5c', hashes.baseline)
    .replace("new URL('../GameEngine.js', import.meta.url)", `new URL(${JSON.stringify(candidateUrl.href)})`)
    .replace('docs/verification/parallel-performance-20261022-r2/engine/edgecases.json', `${outputRelative}edgecases.json`);
  if (!process.argv.includes('--area-only')) await asModule(edge);

  const options = { gridSize: 9, playerCount: 2, rulesVersion: 'territory-v2', deferTerritoryUpdates: true };
  const reference = new Baseline(options), current = new Candidate(options);
  const src = current._pointToIndex([0, 0]), dst = current._pointToIndex([4, 4]);
  const bfsA = current._bfsFromSource(src, new Set()), bfsB = reference._bfsFromSource(src, new Set());
  const ring = [[3, 2], [3, 1], [2, 1], [1, 2], [1, 3], [2, 3]];
  const shared = { counts: new Map([[src, 1]]), ancestors: new Map() };
  let cases = 0, sidesExcluded = 0;
  for (const fixedA of [[], ring, ring.slice(0, 3)]) {
    for (const fixedB of [[], ring, [[0, 0], [0, 1], [1, 0]], [[0, 8]]]) {
      for (const friends of [[[2, 2]], [[0, 8]], [[0, 0], [4, 4]]]) {
        const keys = new Set(friends.map(point => point.join(',')));
        const expected = [...reference._iterateCoveredTerritoryPaths(bfsB, src, dst, fixedA, fixedB, keys, () => 3)];
        const actual = [];
        for (const path of current._iterateCoveredTerritoryPaths(bfsA, src, dst, fixedA, fixedB, keys, () => 3, shared)) {
          actual.push(path);
          assert.deepEqual(Object.keys(path), Array.from({ length: path.length }, (_, i) => String(i)), 'path array gained enumerable metadata');
          for (const [bit, fixed] of [[1, fixedA], [2, fixedB]]) {
            if (!(shared.emittedSides & bit)) {
              const cover = reference._getCoveredPoints([...fixed, ...path]);
              assert.ok([...keys].some(key => !cover.has(key)), 'excluded a potentially valid candidate side');
              sidesExcluded++;
            }
          }
        }
        assert.deepEqual(actual, expected, 'static-side ordered path arrays changed');
        cases++;
      }
    }
  }
  assert.ok(sidesExcluded > 0, 'inherited side exclusion was not exercised');
  const report = { status: 'PASS', hashes, sharedContextCases: cases, excludedSidesVerifiedByFullFlood: sidesExcluded, pathShapeAndOrderUnchanged: true, earlierEdgeHarnessStatus: process.argv.includes('--area-only') ? 'NOT-RUN' : 'PASS', earlierEdgeHarnessAdaptedSha256: hash(edge) };
  await writeFile(new URL('side-inheritance.json', output), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));

  // The oracle enumerates the complete native shortest-path list and runs the
  // frozen full flood on each side. It does not reproduce the DP recurrence.
  // Even with the weaker friendly-coverage validity test, every side capable
  // of improving its live area limit must survive in exactly its old order.
  const areaCases = [
    { name: 'triangle-many', options, from: [0, 0], to: [4, 4], blocked: [] },
    { name: 'triangle-obstacles', options, from: [0, 0], to: [4, 4], blocked: [[1, 1], [2, 2]] },
    { name: 'triangle-few', options, from: [1, 1], to: [2, 2], blocked: [] },
    { name: 'source-is-target', options, from: [2, 2], to: [2, 2], blocked: [] },
    { name: 'hexagon', options: { ...options, gridSize: 5, playerCount: 6 }, from: [4, 0], to: [8, 4], blocked: [[5, 1]] },
  ];
  const areaRows = [];
  let areaChecks = 0, excludedChecks = 0, acceptedChecks = 0;
  const limits = [[Infinity, Infinity], [0, 0], [4, 4], [9, 9], [12, 12], [20, 20], [9, 12], [12, 9], [0, Infinity], [Infinity, 0]];
  for (const spec of areaCases) {
    const oldEngine = new Baseline(spec.options), newEngine = new Candidate(spec.options);
    const source = oldEngine._pointToIndex(spec.from), target = oldEngine._pointToIndex(spec.to);
    const obstacles = new Set(spec.blocked.map(point => oldEngine._pointToIndex(point)));
    const oldBfs = oldEngine._bfsFromSource(source, obstacles);
    const newBfs = newEngine._bfsFromSource(source, obstacles);
    const completePaths = [...oldEngine._iterateTerritoryPaths(oldBfs, source, target)];
    assert.ok(completePaths.length > 0);
    const center = spec.name === 'hexagon' ? [5, 2] : [2, 2];
    const outside = oldEngine.validPositions.at(-1);
    const walls = [[], [spec.from, spec.to], [spec.from, spec.from, center, spec.to],
      spec.name === 'hexagon' ? [[4, 2], [5, 2], [5, 3], [4, 4], [3, 4], [3, 3]] : ring];
    const friendSets = [[spec.from, spec.to], [center], [outside], [center, outside, spec.from]];
    let excluded = 0, accepted = 0;
    const context = { counts: new Map([[source, 1]]) };
    for (let wallIndex = 0; wallIndex < walls.length; wallIndex++) {
      const fixedA = walls[wallIndex], fixedB = walls[(wallIndex + 1) % walls.length];
      for (const friends of friendSets) {
        const keys = new Set(friends.map(point => point.join(',')));
        const coverage = completePaths.map(path => [fixedA, fixedB].map(fixed => {
          const covered = oldEngine._getCoveredPoints([...fixed, ...path]);
          return { area: covered.size, valid: [...keys].every(key => covered.has(key)) };
        }));
        for (const sideLimits of limits) {
          const expectedPairs = [], actualPairs = [];
          const emitted = new Map();
          for (let pathIndex = 0; pathIndex < completePaths.length; pathIndex++) {
            for (let side = 0; side < 2; side++) {
              const result = coverage[pathIndex][side];
              if (result.valid && result.area < sideLimits[side]) expectedPairs.push([pathIndex, side]);
            }
          }
          for (const path of newEngine._iterateCoveredTerritoryPaths(newBfs, source, target,
            fixedA, fixedB, keys, () => 3, context, bit => sideLimits[bit === 1 ? 0 : 1])) {
            assert.deepEqual(Object.keys(path), Array.from({ length: path.length }, (_, index) => String(index)));
            const pathIndex = completePaths.findIndex(expected => JSON.stringify(expected) === JSON.stringify(path));
            assert.ok(pathIndex >= 0, 'emitted a path outside the complete native list');
            assert.ok(!emitted.has(pathIndex), 'emitted a duplicate path');
            emitted.set(pathIndex, context.emittedSides);
            for (let side = 0; side < 2; side++) {
              const result = coverage[pathIndex][side];
              if ((context.emittedSides & (1 << side)) && result.valid && result.area < sideLimits[side]) {
                actualPairs.push([pathIndex, side]);
              }
            }
          }
          assert.deepEqual(actualPairs, expectedPairs, `${spec.name}: improving side/path order changed`);
          for (let pathIndex = 0; pathIndex < completePaths.length; pathIndex++) {
            for (let side = 0; side < 2; side++) {
              if (!((emitted.get(pathIndex) ?? 0) & (1 << side))) {
                const result = coverage[pathIndex][side];
                assert.ok(!result.valid || result.area >= sideLimits[side], `${spec.name}: unsound lower-bound exclusion`);
                excluded++;
              }
            }
          }
          accepted += expectedPairs.length;
          areaChecks++;
        }
      }
    }
    areaRows.push({ name: spec.name, completePathCount: completePaths.length, excludedSidesVerifiedByFullFlood: excluded, improvingPairsRetainedInOrder: accepted });
    excludedChecks += excluded; acceptedChecks += accepted;
  }
  assert.ok(excludedChecks > 0 && acceptedChecks > 0, 'area test did not exercise exclusion and retention');

  // The incumbent can tighten while the generator is suspended at a yield.
  // Both later branches and sides must read the new limit, never a snapshot.
  const liveKeys = new Set(['0,0', '4,4']);
  const dynamicContext = { counts: new Map([[src, 1]]) };
  const liveLimits = [Infinity, Infinity];
  const dynamic = current._iterateCoveredTerritoryPaths(bfsA, src, dst, [], [], liveKeys,
    () => 3, dynamicContext, bit => liveLimits[bit === 1 ? 0 : 1]);
  assert.equal(dynamic.next().done, false);
  liveLimits[0] = 0;
  assert.equal(dynamic.next().done, false);
  assert.equal(dynamicContext.emittedSides, 2, 'A side did not observe tightened incumbent');
  liveLimits[1] = 0;
  assert.equal(dynamic.next().done, true, 'generator did not observe both tightened incumbents');
  const areaReport = { status: 'PASS', hashes, oracle: 'Complete native paths plus frozen full flood, no DP recurrence in oracle', areaCases: areaChecks, excludedSidesVerifiedByFullFlood: excludedChecks, improvingPairsRetainedInOrder: acceptedChecks, dynamicIncumbentTightening: true, cases: areaRows };
  await writeFile(new URL('area-bound.json', output), JSON.stringify(areaReport, null, 2) + '\n');
  console.log(JSON.stringify(areaReport));
} else {
  // Source instrumentation binds native references to instrumented methods at
  // module initialization, unlike monkey-patching (which correctly disables
  // native-only pruning). It changes counters only; timings are not evidence.
  const instrument = source => {
    const replacements = [
      ['const considerFullyValidatedCandidate = (rawCandidate) => {', 'const considerFullyValidatedCandidate = (rawCandidate) => { globalThis.__sharedMetrics.candidateSides++;'],
      ['  _getCoveredPoints(polygon) {', '  _getCoveredPoints(polygon) { globalThis.__sharedMetrics.floodCalls++;'],
      ['if (previousPerimeter !== undefined && previousPerimeter <= candidate.length) return;', 'if (previousPerimeter !== undefined && previousPerimeter <= candidate.length) { globalThis.__sharedMetrics.wallDuplicate++; return; }'],
      ['if (!this._hasBoundaryCycle(candidate)) return;', 'if (!this._hasBoundaryCycle(candidate)) { globalThis.__sharedMetrics.cycleRejected++; return; }'],
      ['if (candidate.length === bestCandPerim && area >= bestCandArea) return;', 'if (candidate.length === bestCandPerim && area >= bestCandArea) { globalThis.__sharedMetrics.areaRejected++; return; }'],
      ['if (![...friendlyNodeKeys].every((key) => covered.has(key))) return;', 'if (![...friendlyNodeKeys].every((key) => covered.has(key))) { globalThis.__sharedMetrics.friendlyRejected++; return; }'],
      ['if ([...enemyKeySet].some((key) => covered.has(key))) return;', 'if ([...enemyKeySet].some((key) => covered.has(key))) { globalThis.__sharedMetrics.enemyRejected++; return; }'],
    ];
    for (const [before, after] of replacements) {
      assert.equal(source.split(before).length, 2);
      source = source.replace(before, after);
    }
    return source;
  };
  const baseInstrumented = instrument(baselineSource), candidateInstrumented = instrument(candidateSource);
  const { default: BaseMetrics } = await asModule(baseInstrumented);
  const { default: CandidateMetrics } = await asModule(candidateInstrumented);
  const specs = process.argv.includes('--hard')
    ? [{ name: 'dispersed-hexagon-15-six', gridSize: 15, playerCount: 6, plies: 72 }]
    : FRAME_CASES;
  const rows = [];
  for (const spec of specs) {
    let fixture;
    if (process.argv.includes('--hard')) {
      fixture = new Baseline({ ...spec, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
      fixture._isReplayingBatch = true;
      for (let turn = 0; turn < spec.plies && !fixture.gameOver; turn++) {
        const legal = fixture.getLegalMoves();
        const point = legal.length ? legal[(turn * 13 + spec.gridSize + spec.playerCount) % legal.length].point : null;
        assert.equal((point ? fixture.playMove(point) : fixture.skipTurn()).success, true);
      }
      fixture._isReplayingBatch = false;
    } else fixture = makeFrameFixture(Baseline, spec);
    const state = fixture._captureReplayState(), row = { name: spec.name };
    let expected;
    for (const [variant, Engine] of [['baseline', BaseMetrics], ['candidate', CandidateMetrics]]) {
      globalThis.__sharedMetrics = { candidateSides: 0, floodCalls: 0, wallDuplicate: 0, cycleRejected: 0, areaRejected: 0, friendlyRejected: 0, enemyRejected: 0 };
      const engine = new Engine({ ...spec, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
      engine._restoreReplayState(state);
      const result = engine.activePlayers.map(player => engine._computeTerritory(player));
      if (!expected) expected = result;
      assert.deepEqual(result, expected);
      row[variant] = { ...globalThis.__sharedMetrics };
    }
    rows.push(row); console.log(JSON.stringify(row));
  }
  const report = { status: 'PASS', scope: 'Instrumented deterministic operation counts; no timing claim', hashes, instrumentedHashes: { baseline: hash(baseInstrumented), current: hash(candidateInstrumented) }, cases: rows };
  await writeFile(new URL(process.argv.includes('--hard') ? 'metrics-hard.json' : 'metrics.json', output), JSON.stringify(report, null, 2) + '\n');
}
