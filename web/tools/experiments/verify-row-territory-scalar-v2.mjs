// Bounded synthetic scalar oracle; does not enumerate any complete territory leaf.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { createRowTerritoryFlood } from './RowTerritoryFloodV2.mjs';
const [sourceArg, outputArg] = process.argv.slice(2); assert(sourceArg && outputArg);
const source = resolve(sourceArg), sha = bytes => createHash('sha256').update(bytes).digest('hex');
const files = [source, new URL('./RowTerritoryFloodV2.mjs', import.meta.url), new URL(import.meta.url)];
const sourceHashes = Object.fromEntries(await Promise.all(files.map(async path => [String(path), sha(await readFile(path))])));
const { GameEngine } = await import(pathToFileURL(source).href);
const started = performance.now(); let seed = 123456789, comparisons = 0, nullResults = 0;
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const configurations = [];
for (const players of [2, 3, 4, 5, 6]) for (const size of [5, 9, 15]) {
  const engine = new GameEngine({ gridSize: size, playerCount: players, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
  const fast = createRowTerritoryFlood(engine); assert(fast);
  const state = JSON.stringify([[...engine.grid], engine.edges, [...engine.historyHashes], engine.currentPlayer,
    engine.gameOver, engine.turnCount, engine.consecutiveSkips, engine.positionRevision]);
  for (let repeat = 0; repeat < 200; repeat++) {
    assert(performance.now() - started < 10000, 'Synthetic scalar check exceeded 10-second cap');
    const polygon = engine.validPositions.filter(() => random() < (repeat % 5) * .2);
    const friendly = new Set(engine.validPositions.filter(() => random() < .03).map(point => point.join(',')));
    const enemy = new Set(engine.validPositions.filter(() => random() < .03).map(point => point.join(',')));
    if (repeat % 21 === 0) friendly.add('999,999');
    if (repeat % 23 === 0) enemy.add('999,999');
    const expected = engine._getValidatedTerritoryArea(polygon, friendly, enemy);
    assert.equal(fast(polygon, friendly, enemy), expected); comparisons++; nullResults += Number(expected === null);
  }
  assert.equal(JSON.stringify([[...engine.grid], engine.edges, [...engine.historyHashes], engine.currentPlayer,
    engine.gameOver, engine.turnCount, engine.consecutiveSkips, engine.positionRevision]), state);
  configurations.push({ players, size, comparisons: 200 });
}
assert.equal(comparisons, 3000); assert(nullResults > 0 && nullResults < comparisons);
for (const file of files) assert.equal(sha(await readFile(file)), sourceHashes[String(file)]);
const report = { status: 'PASS_ROW_V2_DETERMINISTIC_SCALAR_PARITY', comparisons, nullResults,
  numericResults: comparisons - nullResults, configurations, sourceHashes, elapsedMs: performance.now() - started,
  command: process.argv, boundary: 'Seeded synthetic wall/friend/enemy sets only. No complete late leaf, latency, label, training or production acceptance.' };
await writeFile(resolve(outputArg), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); console.log(JSON.stringify(report));
