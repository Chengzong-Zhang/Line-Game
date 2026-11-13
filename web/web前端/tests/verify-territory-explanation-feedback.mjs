import assert from 'node:assert/strict';
import { topologyTerritoryExplanation } from '../TopologyTerritoryExplanation.js';

const snapshot = {
  isTopologyBoard: true,
  players: ['BLACK'],
  topology: { realBoundarySampleIds: [] },
  territories: { BLACK: { area: 61, ownedArea: 21, nodeCount: 3, linePointCount: 18,
    components: [{ counted: true, weight: 3 }, { counted: true, weight: 37 },
      { counted: false, weight: 3, containsEnemy: true }] } },
};
const before = JSON.stringify(snapshot);
assert.match(topologyTerritoryExplanation(snapshot, { playerName: () => '蓝方' }).join('\n'),
  /蓝方 点线面积 21（3 节点、18 线点） \+ 空区域 3 \+ 37 = 61/);
assert.match(topologyTerritoryExplanation(snapshot).join('\n'), /含敌方元素的区域面积 3，整块排除/);
assert.match(topologyTerritoryExplanation(snapshot, { language: 'en' }).join('\n'), /21 .* \+ empty regions 3 \+ 37 = 61/);
assert.equal(JSON.stringify(snapshot), before);
assert.deepEqual(topologyTerritoryExplanation({ ...snapshot, territoryPending: true }), []);
assert.deepEqual(topologyTerritoryExplanation({ isTopologyBoard: false }), []);
assert.deepEqual(topologyTerritoryExplanation({ ...snapshot,
  boardDefinition: { topology: { preset: 'klein-bottle' } } }), topologyTerritoryExplanation(snapshot),
  'An editable preset name cannot establish the actual seam gluing map');
console.log('PASS topology scoring explanation, component equation, localization and pending-state isolation');
