import assert from 'node:assert/strict';
import '../TopologyGameEngine.js';
import { GameEngine } from '../GameEngine.js';
import { createSurfacePreset } from '../BoardPresets.js';
import { compileBoardOrThrow } from '../BoardCompiler.js';
import { enumerateConnections } from '../BoardPaths.js';
import { prepareTopologyNewMatchSettings } from '../TopologyStartingPoints.js';
import { makeTriangularPatchDefinition } from './fixtures/board-topology-v1-fixtures.mjs';

function opening(version) {
  const definition = createSurfacePreset('torus', { width: 8, height: 8 });
  definition.topology.movementStrategy = version;
  definition.startingVertices = { BLACK: 'v:7,1', WHITE: 'v:6,2' };
  const engine = new GameEngine({ boardDefinition: definition, playerCount: 2 });
  for (const point of [[0, 1], [0, 2], [7, 3], [1, 1], [2, 1]]) {
    assert.equal(engine.playMove(point).success, true, `${version} opening ${point}`);
  }
  assert.equal(engine.currentPlayer, 'WHITE');
  return engine;
}

const ordinary = new GameEngine({ gridSize: 9, playerCount: 2, rulesVersion: 'territory-v3',
  initialPositions: { BLACK: [0, 0], WHITE: [0, 8] } });
assert.equal(ordinary.playMove([6, 0]).success, true);
assert.equal(ordinary.skipTurn().success, true);
assert.equal(ordinary.playMove([3, 0]).success, true,
  'ordinary rules allow insertion in the middle of a long friendly line');

const oldBoards = [];
for (const version of ['simple-rays-v3', 'simple-rays-v4']) {
  const engine = opening(version);
  const saved = engine.encodeTopologyState();
  assert.equal(engine._evaluateMove([3, 2]).legal, false, `${version} historical rejection stays versioned`);
  assert.equal(engine._evaluateMove([3, 2]).detailReason, 'NO_CONNECTION');
  assert.deepEqual(engine.encodeTopologyState(), saved);
  const restored = new GameEngine({ boardDefinition: engine.boardDefinition, playerCount: 2 });
  assert.equal(restored.restoreTopologyState(saved), true);
  assert.deepEqual(restored.encodeTopologyState(), saved);
  oldBoards.push(saved);
}

const current = opening('simple-rays-v5');
const saved = current.encodeTopologyState();
const expected = new Map([[0, 'OCCUPIED'], [1, 'THREE_POINT_LIMIT'], [6, 'OCCUPIED'], [7, 'PROTECTION_ZONE'], [8, 'OCCUPIED']]);
for (let x = 0; x <= 8; x++) {
  const engine = new GameEngine({ boardDefinition: current.boardDefinition, playerCount: 2 });
  engine.restoreTopologyState(saved);
  const before = engine.encodeTopologyState();
  const vertexId = engine._canonicalId([x, 2]);
  const legal = x >= 2 && x <= 5;
  const evaluation = engine._evaluateMove(vertexId);
  assert.equal(evaluation.legal, legal, `v5 midpoint ${x},2`);
  assert.equal(engine.getLegalMoves().some(move => move.vertexId === vertexId), legal,
    `v5 highlighting agrees at ${x},2`);
  assert.deepEqual(engine.encodeTopologyState(), before, 'legality probes preserve complete state');
  const result = engine.playMove(vertexId);
  assert.equal(result.success, legal, `v5 actual placement agrees at ${x},2`);
  if (legal) {
    assert.equal(engine._getPlayerNodes('WHITE').length, current._getPlayerNodes('WHITE').length + 1);
    assert.equal(engine.getScoreboard().WHITE.area, current.getScoreboard().WHITE.area);
    const roundTrip = new GameEngine({ boardDefinition: engine.boardDefinition, playerCount: 2 });
    assert.equal(roundTrip.restoreTopologyState(engine.encodeTopologyState()), true);
    assert.deepEqual(roundTrip.encodeTopologyState(), engine.encodeTopologyState());
  } else {
    assert.equal(result.detailReason, expected.get(x));
    assert.deepEqual(engine.encodeTopologyState(), before);
  }
}

// Crossing a friendly line at an angle is distinct from subdividing the
// physical route which already contains the placement.
const patch = makeTriangularPatchDefinition({ width: 7, height: 7,
  startingVertices: { BLACK: 'v:0,3', WHITE: 'v:6,6' } });
patch.topology.movementStrategy = 'simple-rays-v5';
const crossing = new GameEngine({ boardDefinition: patch, playerCount: 2 });
const id = (x, y) => crossing._canonicalId([x, y]);
const blackNode = crossing._getPlayerStates('BLACK').node;
for (const target of [[6, 3], [3, 0]]) {
  crossing._setState(id(...target), blackNode);
  const connection = enumerateConnections(crossing.compiledBoard,
    { coverageByPlayer: { BLACK: [id(0, 3)] } }, id(...target), 'BLACK', { geometryOnly: true })
    .find(route => route.vertices.length === (target[0] === 6 ? 7 : 4));
  assert.ok(connection);
  crossing.topologyPaths.BLACK.set(connection.pathId, connection);
}
crossing._rebuildTopology();
const across = crossing._connectionsForPlacement(id(3, 5), 'BLACK', crossing.getStateAt(id(3, 5)));
assert.equal(across.some(connection => connection.endVertexId === id(3, 0)), false,
  'v5 still rejects a new perpendicular crossing of an intact friendly line');

const forgedCrossing = structuredClone(crossing.encodeTopologyState());
const vertical = enumerateConnections(crossing.compiledBoard,
  { coverageByPlayer: { BLACK: [id(3, 0)] } }, id(3, 5), 'BLACK', { geometryOnly: true })
  .find(route => route.vertices.length === 6);
assert.ok(vertical);
forgedCrossing.ruleState.vertexStateById[id(3, 5)] = structuredClone(
  forgedCrossing.ruleState.vertexStateById[id(0, 3)],
);
forgedCrossing.ruleState.logicPaths.push({ owner: 'BLACK', ...vertical });
const rejectedRestore = new GameEngine({ boardDefinition: patch, playerCount: 2 });
assert.throws(() => rejectedRestore.restoreTopologyState(forgedCrossing), /Crossing path interiors/,
  'v5 complete-state restore rejects a forged perpendicular crossing');

crossing._setState(id(2, 3), blackNode);
const splitRoute = enumerateConnections(crossing.compiledBoard,
  { coverageByPlayer: { BLACK: [id(0, 3)] } }, id(2, 3), 'BLACK', { geometryOnly: true })[0];
crossing.topologyPaths.BLACK.set(splitRoute.pathId, splitRoute);
crossing._rebuildTopology();
const nearest = crossing._connectionsForPlacement(id(4, 3), 'BLACK', crossing.getStateAt(id(4, 3)));
assert.equal(nearest.some(connection => connection.endVertexId === id(0, 3)), false,
  'a collinear insertion cannot pass through an intermediate friendly node');
assert.equal(nearest.some(connection => connection.endVertexId === id(2, 3)), true,
  'the nearer friendly node remains a valid insertion endpoint');

for (const old of oldBoards) {
  const original = structuredClone(old);
  const fresh = prepareTopologyNewMatchSettings({ boardDefinition: old.boardDefinition, boardHash: old.boardHash });
  assert.equal(fresh.boardDefinition.topology.movementStrategy, 'simple-rays-v5');
  assert.notEqual(fresh.boardHash, old.boardHash);
  assert.deepEqual(old, original, 'fresh-match upgrade preserves the old saved state');
  compileBoardOrThrow(fresh.boardDefinition);
}
assert.equal(createSurfacePreset('torus', { gridSize: 5 }).topology.movementStrategy, 'simple-rays-v5');
console.log('PASS v5 own-line insertion, exact legality/highlighting/commit, v3/v4 compatibility and crossing guards');
