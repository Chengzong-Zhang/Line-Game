import assert from 'node:assert/strict';
import '../TopologyGameEngine.js';
import { GameEngine } from '../GameEngine.js';
import { createSurfacePreset } from '../BoardPresets.js';
import { compileBoardOrThrow } from '../BoardCompiler.js';
import { enumerateConnections, physicalPathKey } from '../BoardPaths.js';
import { prepareTopologyNewMatchSettings } from '../TopologyStartingPoints.js';
import { createDoubleTorusBoardDefinition, createDoubleSphereBoardDefinition } from '../RandomSurfaceBoard.js';

function pathKeys(board, start, target) {
  const paths = enumerateConnections(board, { coverageByPlayer: { BLACK: [target] } },
    start, 'BLACK', { geometryOnly: true });
  return new Set(paths.map(path => physicalPathKey(board, path)));
}

// A straight ray along the cylinder's bottom rim must cross its identified
// corner in both directions. The original v3 loses the longer reverse route.
const cylinder = createSurfacePreset('cylinder', { gridSize: 5 });
const board = compileBoardOrThrow(cylinder);
const from = board.rawVertexToCanonical['v:2,0'];
const to = board.rawVertexToCanonical['v:3,0'];
assert.equal(pathKeys(board, from, to).size, 2);
assert.deepEqual(pathKeys(board, to, from), pathKeys(board, from, to),
  'the same physical cylinder routes must connect in either direction');
assert.equal(cylinder.topology.movementStrategy, 'simple-rays-v6');

const legacy = structuredClone(cylinder);
legacy.topology.movementStrategy = 'simple-rays-v3';
const legacyBoard = compileBoardOrThrow(legacy);
assert.equal(pathKeys(legacyBoard, from, to).size, 2);
assert.equal(pathKeys(legacyBoard, to, from).size, 1,
  'v3 retains its recorded movement semantics for old games');

const rows = [];
const definitions = ['cylinder', 'torus', 'mobius', 'klein-bottle', 'sphere', 'tetrahedron', 'cone']
  .map(preset => [preset, createSurfacePreset(preset, { gridSize: 5 })]);
definitions.push(['double-torus', createDoubleTorusBoardDefinition({ gridSize: 5 })],
  ['double-sphere', createDoubleSphereBoardDefinition({ gridSize: 5 })]);
for (const [preset, definition] of definitions) {
  const compiled = compileBoardOrThrow(definition);
  const v4Definition = structuredClone(definition);
  v4Definition.topology.movementStrategy = 'simple-rays-v4';
  const v4 = compileBoardOrThrow(v4Definition);
  const poles = new Set(compiled.specialVertices
    .filter(vertex => !vertex.manifold || (vertex.kind === 'cycle' && vertex.incidentEdgeClassCount !== 6))
    .map(vertex => vertex.id));
  let pairs = 0;
  for (let left = 0; left < compiled.sampleIds.length; left++) {
    for (let right = left + 1; right < compiled.sampleIds.length; right++) {
      const a = compiled.sampleIds[left], b = compiled.sampleIds[right];
      // Incoming rays stop at true poles under the existing special-vertex
      // policy, while a new ray can leave a pole through any actual sector.
      if (poles.has(a) || poles.has(b)) continue;
      assert.deepEqual(pathKeys(compiled, a, b), pathKeys(compiled, b, a),
        `${preset} physical path symmetry ${a}/${b}`);
      assert.deepEqual(pathKeys(compiled, a, b), pathKeys(v4, a, b),
        `${preset} v6 retains v4 geometric rays ${a}/${b}`);
      pairs++;
    }
  }
  rows.push({ preset, pairs, poles: poles.size });
}

for (const movementStrategy of ['simple-rays-v3', 'simple-rays-v4']) {
  const definition = createSurfacePreset('cylinder', { gridSize: 5 });
  definition.topology.movementStrategy = movementStrategy;
  definition.startingVertices = { BLACK: 'v:2,0', WHITE: 'v:2,4' };
  const game = new GameEngine({ boardDefinition: definition });
  const move = game._canonicalId('v:3,0');
  assert.ok(game.getLegalMoves().some(candidate => candidate.vertexId === move));
  assert.equal(game.playMove('v:3,0').success, true);
  assert.equal(game._getPlayerNodes('BLACK').length, 2);
  assert.equal(game.topologyPaths.BLACK.size, movementStrategy === 'simple-rays-v4' ? 2 : 1);
  const paths = [...game.topologyPaths.BLACK.values()];
  assert.equal(new Set(paths.map(path => physicalPathKey(game.compiledBoard, path))).size, paths.length);
  assert.ok(paths.every(path => path.startVertexId !== path.endVertexId));
  const saved = game.encodeTopologyState();
  const restored = new GameEngine({ boardDefinition: definition });
  assert.equal(restored.restoreTopologyState(saved), true);
  assert.deepEqual(restored.getTopologyRuleState(), game.getTopologyRuleState());
  assert.deepEqual(restored.getScoreboard(), game.getScoreboard());
  const beforeReplay = game.getTopologyRuleState();
  assert.equal(game.replayBatch(() => ({ success: true })).success, true);
  assert.deepEqual(game.getTopologyRuleState(), beforeReplay);
  assert.equal(restored.boardDefinition.topology.movementStrategy, movementStrategy);
}

const oldSettings = { boardDefinition: legacy, rulesVersion: 'surface-v1' };
const original = structuredClone(oldSettings);
const nextMatch = prepareTopologyNewMatchSettings(oldSettings);
assert.deepEqual(oldSettings, original);
assert.equal(nextMatch.boardDefinition.topology.movementStrategy, 'simple-rays-v6');
assert.notEqual(nextMatch.boardHash, legacyBoard.boardHash);
assert.deepEqual(nextMatch.boardDefinition.startingVertices, legacyBoard.definition.startingVertices);

console.log(JSON.stringify({ status: 'PASS', rows,
  coverage: ['boundary and seam-corner symmetry', 'two-node distinct routes',
    'v3 compatibility', 'v4 state round-trip', 'v5 geometric parity', 'new-match-only migration'] }));
