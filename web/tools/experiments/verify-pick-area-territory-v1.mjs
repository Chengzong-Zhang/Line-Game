import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { pickAreaEngineSource, validPickGeometry } from './PickAreaTerritory.mjs';

const [sourceArg, outputArg] = process.argv.slice(2); assert(sourceArg && outputArg);
const sourcePath = resolve(sourceArg), source = await readFile(sourcePath, 'utf8');
const sha = value => createHash('sha256').update(value).digest('hex');
const files = [sourcePath, new URL('./PickAreaTerritory.mjs', import.meta.url), new URL(import.meta.url)];
const sourceHashes = Object.fromEntries(await Promise.all(files.map(async path => [String(path), sha(await readFile(path))])));
const asModule = source => import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const Native = (await asModule(source)).GameEngine;
const candidateSource = pickAreaEngineSource(source), Candidate = (await asModule(candidateSource)).GameEngine;
const statistics = {}, scenarioRows = []; let cases = 0, retained = 0, excluded = 0, rawCases = 0;
const started = performance.now();
for (const spec of [{ name: 'triangle', players: 3, size: 15, s: 2, blocked: [] },
  { name: 'triangle-obstacle', players: 3, size: 15, s: 2, blocked: [[3, 3], [4, 4]] },
  { name: 'hexagon', players: 6, size: 9, s: 6, blocked: [] }]) {
  const options = { gridSize: spec.size, playerCount: spec.players, rulesVersion: 'territory-v2', deferTerritoryUpdates: true };
  const native = new Native(options), candidate = new Candidate(options); assert(validPickGeometry(native)); assert(validPickGeometry(candidate));
  const s = spec.s, t = s + 4, fromPoint = [s, s], toPoint = [t, t];
  const from = native._pointToIndex(fromPoint), to = native._pointToIndex(toPoint);
  const blocked = new Set(spec.blocked.map(point => native._pointToIndex(point)));
  const bfs = native._bfsFromSource(from, blocked), otherBfs = candidate._bfsFromSource(from, blocked);
  const paths = [...native._iterateTerritoryPaths(bfs, from, to)]; assert(paths.length);
  const pathIndex = new Map(paths.map((path, i) => [JSON.stringify(path), i]));
  const upper = [[t, t], [t + 1, t - 1], [t + 2, t - 2]];
  for (let y = t - 3; y >= s - 2; y--) upper.push([t + 2, y]);
  for (let x = t + 1; x >= s; x--) upper.push([x, s - 2]);
  for (let y = s - 1; y <= s; y++) upper.push([s, y]);
  const lower = [[t, t], [t, t + 1], [t, t + 2]];
  for (let x = t - 1; x >= s - 2; x--) lower.push([x, t + 2]);
  for (let y = t + 1; y >= s; y--) lower.push([s - 2, y]);
  for (let x = s - 1; x <= s; x++) lower.push([x, s]);
  assert([...upper, ...lower].every(point => native._pointToIndex(point) >= 0));
  const repeated = [...upper.slice(0, 3), upper[1], ...upper.slice(2)];
  const arcs = [upper, lower, [...paths[0]].reverse(), repeated];
  for (let ai = 0; ai < arcs.length; ai++) {
    const arcA = arcs[ai], arcB = [...arcs[(ai + 1) % arcs.length]].reverse();
    const fixedA = arcA.slice(1, -1), fixedB = arcB;
    for (const friends of [[fromPoint, toPoint], [[s + 2, s + 2]], [native.validPositions.at(-1)]]) {
      const keys = new Set(friends.map(point => point.join(',')));
      const exact = paths.map(path => [fixedA, fixedB].map(fixed => {
        const cover = native._getCoveredPoints([...fixed, ...path]);
        return { valid: [...keys].every(key => cover.has(key)), area: cover.size };
      }));
      for (const limits of [[Infinity, Infinity], [0, 0], [20, 20], [30, 50], [40, 40], [50, 30], [60, 60], [70, 70], [100, 100]]) {
        const expected = [], actual = [], emitted = new Map(), context = { counts: new Map([[from, 1]]) };
        for (let pi = 0; pi < paths.length; pi++) for (let side = 0; side < 2; side++)
          if (exact[pi][side].valid && exact[pi][side].area < limits[side]) expected.push([pi, side]);
        for (const path of candidate._iterateCoveredTerritoryPaths(otherBfs, from, to, fixedA, fixedB, keys, () => 3,
          context, bit => limits[bit === 1 ? 0 : 1], { arcA, arcB, statistics })) {
          const pi = pathIndex.get(JSON.stringify(path)); assert.notEqual(pi, undefined); assert(!emitted.has(pi));
          emitted.set(pi, context.emittedSides);
          for (let side = 0; side < 2; side++) if ((context.emittedSides & (1 << side)) && exact[pi][side].valid && exact[pi][side].area < limits[side]) actual.push([pi, side]);
        }
        assert.deepEqual(actual, expected, `${spec.name}: Pick pruned an improving path or changed order`);
        for (let pi = 0; pi < paths.length; pi++) for (let side = 0; side < 2; side++) if (!((emitted.get(pi) ?? 0) & (1 << side))) {
          assert(!exact[pi][side].valid || exact[pi][side].area >= limits[side], 'Invalid Pick exclusion'); excluded++;
        }
        retained += actual.length; cases++;
      }
    }
  }
  // Dynamic limits after suspension must be observed, without restarting or
  // reordering the generator. A zero bound cannot retain any future side.
  const dynamicContext = { counts: new Map([[from, 1]]) }, limits = [Infinity, Infinity];
  const dynamic = candidate._iterateCoveredTerritoryPaths(otherBfs, from, to, upper.slice(1, -1), [...lower].reverse(),
    new Set([fromPoint.join(','), toPoint.join(',')]), () => 3, dynamicContext, bit => limits[bit === 1 ? 0 : 1],
    { arcA: upper, arcB: [...lower].reverse(), statistics });
  assert.equal(dynamic.next().done, false); limits[0] = 0;
  assert.equal(dynamic.next().done, false); assert.equal(dynamicContext.emittedSides, 2);
  limits[1] = 0; assert.equal(dynamic.next().done, true);
  const ring = [[s + 3, s + 2], [s + 3, s + 1], [s + 2, s + 1], [s + 1, s + 2], [s + 1, s + 3], [s + 2, s + 3]];
  for (const friends of [[[s + 2, s + 2]], [ring[0], ring[3]]]) for (const enemies of [[], [native.validPositions.at(-1)]]) {
    assert.deepEqual(candidate._computeRawTerritory(friends, ring, enemies, { requireClosedRegion: true, initialContour: ring }),
      native._computeRawTerritory(friends, ring, enemies, { requireClosedRegion: true, initialContour: ring })); rawCases++;
  }
  scenarioRows.push({ name: spec.name, completePaths: paths.length });
}
assert(retained > 0 && excluded > 0 && statistics.eligibleSides > 0 && statistics.prunedSides > 0,
  `Independent oracle did not exercise retention and Pick exclusions: ${JSON.stringify(statistics)}`);
for (const path of files) assert.equal(sha(await readFile(path)), sourceHashes[String(path)]);
const report = { status: 'PASS_PICK_AREA_NATIVE_PATH_ORACLE', command: process.argv, sourceHashes, candidateSourceSha256: sha(candidateSource),
  elapsedMs: performance.now() - started, cases, retainedPairs: retained, excludedPairs: excluded, rawCases, statistics, scenarios: scenarioRows,
  scope: 'Exact complete native paths/full flood oracle, including invalid simple-arc proofs, both orientations, native integration and dynamic incumbents. No production, strength or latency claim.' };
await writeFile(resolve(outputArg), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); console.log(JSON.stringify(report));
