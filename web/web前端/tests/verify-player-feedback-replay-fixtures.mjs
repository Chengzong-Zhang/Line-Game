import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import '../TopologyGameEngine.js';
import { GameEngine } from '../GameEngine.js';
import { decodeTopologyState } from '../TopologyStateCodec.js';
import { validateTopologyReplayDocument } from '../ReplayCodec.js';

const fixtures = [
  ['F03-cylinder-corner-simple-rays-v3.json', 1],
  ['F03-cylinder-corner-simple-rays-v4.json', 2],
  ['F06-torus-territory-61-v4.json', 6],
];
const initialCylinderStates = [];
for (const [name, paths] of fixtures) {
  const file = new URL(`../../../working/docs/verification/player-feedback-20261112/fixtures/${name}`, import.meta.url);
  const document = JSON.parse(await readFile(file, 'utf8'));
  assert.equal((await validateTopologyReplayDocument(document)).success, true);
  const decoded = decodeTopologyState(document.initialState.topologyState);
  if (name.startsWith('F03')) {
    assert.equal(decoded.ruleState.historyHashes.length, 1);
    initialCylinderStates.push({ definition: structuredClone(decoded.boardDefinition),
      state: structuredClone(decoded.ruleState) });
  }
  const engine = new GameEngine({ compiledBoard: decoded.board });
  assert.equal(engine.restoreTopologyState(document.initialState.topologyState), true);
  for (const event of document.actions) {
    const result = event.type === 'move' ? engine.playMove(event.vertexId) : engine.skipTurn();
    assert.equal(result.success, true);
  }
  assert.equal(engine.topologyPaths.BLACK.size, paths);
  if (name.startsWith('F06')) {
    const territory = engine.getScoreboard().BLACK;
    assert.equal(territory.area, 61);
    assert.equal(territory.ownedArea, 21);
    assert.deepEqual(territory.components.filter(component => component.counted)
      .map(component => component.weight).sort((a, b) => a - b), [3, 37]);
  }
}
for (const initial of initialCylinderStates) {
  delete initial.definition.topology.movementStrategy;
  // The initial Superko key includes the definition hash, which changes with
  // the explicit movement version. Roots, paths and all counters stay equal.
  delete initial.state.historyHashes;
}
assert.deepEqual(initialCylinderStates[0], initialCylinderStates[1]);
console.log('PASS three importable synthetic replays preserve v3/v4 path counts and the 61-point territory decomposition');
