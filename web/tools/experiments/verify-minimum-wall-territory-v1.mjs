// Complete native path/flood oracle. No training labels or production edits.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { minimumWallEngineSource } from './MinimumWallTerritory.mjs';
import { createRowTerritoryFlood } from './RowTerritoryFlood.mjs';

const [sourceArg, outputArg] = process.argv.slice(2);
assert(sourceArg && outputArg, 'Usage: node verify-minimum-wall-territory-v1.mjs <frozen-GameEngine.js> <new-output.json>');
const sourcePath = resolve(sourceArg), source = await readFile(sourcePath, 'utf8');
const files = [sourcePath, new URL('./MinimumWallTerritory.mjs', import.meta.url), new URL('./RowTerritoryFlood.mjs', import.meta.url), new URL(import.meta.url)];
const sha = value => createHash('sha256').update(value).digest('hex');
const sourceHashes = Object.fromEntries(await Promise.all(files.map(async path => [String(path), sha(await readFile(path))])));
const importSource = text => import(`data:text/javascript;base64,${Buffer.from(text).toString('base64')}`);
const Native = (await importSource(source)).GameEngine;
const candidateSource = minimumWallEngineSource(source);
const Candidate = (await importSource(candidateSource)).GameEngine;
const started = performance.now(), statistics = {};
let cases = 0, retainedPairs = 0, excludedPairs = 0, rawCases = 0;
const scenarioRows = [];
for (const scenario of [
  { name: 'triangle', size: 9, players: 3, from: [0, 0], to: [4, 4], obstacles: [] },
  { name: 'triangle-obstacle', size: 9, players: 3, from: [0, 0], to: [4, 4], obstacles: [[1, 1], [2, 2]] },
  { name: 'hexagon', size: 5, players: 6, from: [4, 0], to: [8, 4], obstacles: [] },
  { name: 'few-paths', size: 9, players: 3, from: [1, 1], to: [2, 2], obstacles: [] },
  { name: 'source-target', size: 9, players: 3, from: [2, 2], to: [2, 2], obstacles: [] },
]) {
  const options = { gridSize: scenario.size, playerCount: scenario.players, rulesVersion: 'territory-v2', deferTerritoryUpdates: true };
  const native = new Native(options), candidate = new Candidate(options);
  const rowArea = createRowTerritoryFlood(candidate); assert(rowArea);
  const from = native._pointToIndex(scenario.from), to = native._pointToIndex(scenario.to);
  const obstacles = new Set(scenario.obstacles.map(point => native._pointToIndex(point)));
  const bfs = native._bfsFromSource(from, obstacles), candidateBfs = candidate._bfsFromSource(from, obstacles);
  const paths = [...native._iterateTerritoryPaths(bfs, from, to)]; assert(paths.length);
  const pathKeys = new Map(paths.map((path, index) => [JSON.stringify(path), index]));
  const ring = scenario.players === 6
    ? [[4, 2], [5, 2], [5, 3], [4, 4], [3, 4], [3, 3]]
    : [[3, 2], [3, 1], [2, 1], [1, 2], [1, 3], [2, 3]];
  const center = scenario.players === 6 ? [4, 3] : [2, 2];
  const largeRing = [];
  let cursor = [center[0] + 2, center[1]];
  for (const [dx, dy] of [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]])
    for (let step = 0; step < 2; step++) { largeRing.push([...cursor]); cursor = [cursor[0] + dx, cursor[1] + dy]; }
  assert(largeRing.every(point => native._pointToIndex(point) >= 0));
  const walls = [[], [scenario.from, scenario.to], ring, [...ring, ring[0]], largeRing];
  const friendSets = [[scenario.from, scenario.to], [center], [native.validPositions.at(-1)]];
  const enemySets = [[], [center], [native.validPositions.at(-1)]];
  let scenarioCases = 0;
  for (let wi = 0; wi < walls.length; wi++) {
    const fixedA = walls[wi], fixedB = walls[(wi + 1) % walls.length];
    for (const friends of friendSets) for (const enemies of enemySets) {
      const friendlyKeys = new Set(friends.map(point => point.join(','))), enemyKeys = new Set(enemies.map(point => point.join(',')));
      const coverage = paths.map(path => [fixedA, fixedB].map(fixed => {
        const cover = native._getCoveredPoints([...fixed, ...path]);
        return { valid: [...friendlyKeys].every(key => cover.has(key)) && ![...enemyKeys].some(key => cover.has(key)), area: cover.size };
      }));
      for (const limits of [[Infinity, Infinity], [0, 0], [9, 12], [12, 9], [16, 16], [18, 18], [20, 20], [Infinity, 9]]) {
        const expected = [], actual = [], emitted = new Map(), context = { counts: new Map([[from, 1]]) };
        for (let pi = 0; pi < paths.length; pi++) for (let side = 0; side < 2; side++)
          if (coverage[pi][side].valid && coverage[pi][side].area < limits[side]) expected.push([pi, side]);
        for (const path of candidate._iterateCoveredTerritoryPaths(candidateBfs, from, to, fixedA, fixedB, friendlyKeys,
          () => 3, context, bit => limits[bit === 1 ? 0 : 1], { enemies: enemyKeys, rowArea, statistics })) {
          const pi = pathKeys.get(JSON.stringify(path)); assert.notEqual(pi, undefined); assert(!emitted.has(pi));
          emitted.set(pi, context.emittedSides);
          for (let side = 0; side < 2; side++) if ((context.emittedSides & (1 << side)) && coverage[pi][side].valid && coverage[pi][side].area < limits[side]) actual.push([pi, side]);
        }
        assert.deepEqual(actual, expected, `${scenario.name}: complete native improving path/side order changed`);
        for (let pi = 0; pi < paths.length; pi++) for (let side = 0; side < 2; side++) if (!((emitted.get(pi) ?? 0) & (1 << side))) {
          assert(!coverage[pi][side].valid || coverage[pi][side].area >= limits[side], 'Unsound subtree exclusion'); excludedPairs++;
        }
        retainedPairs += actual.length; cases++; scenarioCases++;
      }
    }
  }
  // Compare complete ordered raw outputs, including the native guards and the
  // appended optional argument at the integration call site.
  for (const friends of [[center], [ring[0], ring[3]]]) for (const enemies of [[], [native.validPositions.at(-1)]]) {
    const opts = { requireClosedRegion: true, initialContour: ring };
    assert.deepEqual(candidate._computeRawTerritory(friends, ring, enemies, opts), native._computeRawTerritory(friends, ring, enemies, opts)); rawCases++;
  }
  scenarioRows.push({ name: scenario.name, completePaths: paths.length, cases: scenarioCases });
}
assert(retainedPairs > 0 && excludedPairs > 0 && statistics.enemyExcludedSides > 0 && statistics.areaExcludedSides > 0,
  `Oracle did not exercise both retention and both new exclusion reasons: ${JSON.stringify({ retainedPairs, excludedPairs, statistics })}`);
for (const path of files) assert.equal(sha(await readFile(path)), sourceHashes[String(path)], 'Source drift');
const report = { status: 'PASS_MINIMUM_WALL_NATIVE_PATH_ORACLE', command: process.argv, sourceHashes,
  candidateSourceSha256: sha(candidateSource), elapsedMs: performance.now() - started, cases, retainedPairs, excludedPairs, rawCases,
  statistics, scenarios: scenarioRows,
  scope: 'Complete shortest paths and native full flood oracle; exact ordered improving candidates and raw contour output. No production integration, label, latency or strength claim.' };
await writeFile(resolve(outputArg), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(report));
