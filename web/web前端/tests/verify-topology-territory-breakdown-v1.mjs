import assert from 'node:assert/strict';
import '../TopologyGameEngine.js';
import { GameEngine } from '../GameEngine.js';
import { createSurfacePreset } from '../BoardPresets.js';

const definition = createSurfacePreset('torus', { width: 8, height: 8 });
definition.startingVertices = { BLACK: 'v:1,1', WHITE: 'v:2,2' };
const game = new GameEngine({ boardDefinition: definition });
assert.equal(game.playMove('v:5,1').success, true);
assert.equal(game.skipTurn().success, true);
const before = game.getScoreboard().BLACK.area;
assert.equal(game.playMove('v:1,5').success, true);
const snapshot = game.getSnapshot(), territory = snapshot.territories.BLACK;
assert.equal(before, 8);
assert.equal(territory.area, 61);
assert.equal(territory.ownedArea, 21);
assert.equal(territory.nodeCount, 3);
assert.equal(territory.linePointCount, 18);
assert.equal(new Set(territory.ownedSampleIds).size, territory.ownedSampleIds.length);
assert.equal(territory.ownedSampleIds.length, 21);
assert.deepEqual(territory.components.filter(component => component.counted)
  .map(component => component.weight).sort((a, b) => a - b), [3, 37]);
assert.deepEqual(territory.components.filter(component => component.containsEnemy)
  .map(component => component.weight), [3]);
assert.equal(snapshot.topology.realBoundarySampleIds.length, 0);
assert.equal(snapshot.rulesVersion, 'surface-v1');
assert.equal(snapshot.boardDefinition.topology.territoryStrategy, 'surface-discrete-v1');
for (const score of Object.values(snapshot.territories)) {
  assert.equal(score.ownedArea + score.components.filter(component => component.counted)
    .reduce((sum, component) => sum + component.weight, 0), score.area);
}
territory.ownedSampleIds.length = 0;
assert.equal(game.getScoreboard().BLACK.ownedSampleIds.length, 21,
  'snapshot consumers cannot mutate cached coverage');

// Older caches contain the existing area, render points and components only.
// Rebuild the explanatory summary from the canonical position without a flood.
const cache = game.getScoreboard();
for (const value of Object.values(cache)) {
  delete value.ownedSampleIds;
  delete value.ownedArea;
  delete value.nodeCount;
  delete value.linePointCount;
}
assert.equal(game.applyTerritoryCache(cache), true);
assert.equal(game.getScoreboard().BLACK.ownedArea, 21);
const invalid = structuredClone(cache);
invalid.BLACK.area += 1;
const stable = game.getScoreboard();
assert.equal(game.applyTerritoryCache(invalid), false);
assert.deepEqual(game.getScoreboard(), stable);

const weightedDefinition = createSurfacePreset('cylinder', { width: 4, height: 4 });
weightedDefinition.seamPairs = [];
weightedDefinition.scoring.weights = { 'v:0,0': 2 };
const weighted = new GameEngine({ boardDefinition: weightedDefinition });
assert.equal(weighted.getScoreboard().BLACK.ownedArea, 2);
assert.equal(weighted.getScoreboard().BLACK.nodeCount, 1);

console.log('PASS cached territory breakdown sums to official weighted area, excludes enemy components, and deduplicates atlas copies');
