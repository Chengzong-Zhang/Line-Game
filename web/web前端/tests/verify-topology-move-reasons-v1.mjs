import assert from 'node:assert/strict';
import '../TopologyGameEngine.js';
import { GameEngine } from '../GameEngine.js';
import { createSurfacePreset } from '../BoardPresets.js';

function makeGame() {
  const definition = createSurfacePreset('cylinder', { width: 8, height: 8 });
  definition.seamPairs = [];
  definition.startingVertices = { BLACK: 'v:0,0', WHITE: 'v:8,8' };
  return new GameEngine({ boardDefinition: definition });
}

function assertRejected(game, point, detailReason) {
  const before = game.encodeTopologyState();
  const verdict = game._evaluateMove(point);
  assert.equal(verdict.legal, false);
  assert.equal(verdict.reason, 'INVALID_MOVE');
  assert.equal(verdict.detailReason, detailReason);
  const id = game._canonicalId(point);
  assert.ok(!game.getLegalMoves().some(move => move.vertexId === id));
  const action = game.playMove(point);
  assert.equal(action.success, false);
  assert.equal(action.reason, 'INVALID_MOVE');
  assert.equal(action.detailReason, detailReason);
  assert.deepEqual(game.encodeTopologyState(), before, 'a rejected placement preserves the complete state');
}

const game = makeGame();
const updateTerritories = game._updateTerritories;
let rejectedTerritoryUpdates = 0;
game._updateTerritories = function (...args) {
  rejectedTerritoryUpdates++;
  return updateTerritories.apply(this, args);
};
assertRejected(game, 'v:0,0', 'OCCUPIED');
assertRejected(game, 'v:7,8', 'PROTECTION_ZONE');
assertRejected(game, 'v:3,1', 'NO_CONNECTION');
assertRejected(game, 'v:99,99', 'UNKNOWN_VERTEX');
assert.equal(rejectedTerritoryUpdates, 0, 'ordinary placement rejection reuses the existing exact score');
game._updateTerritories = updateTerritories;
assert.equal(game.playMove('v:1,0').success, true);
assert.equal(game.skipTurn().success, true);
assertRejected(game, 'v:2,0', 'THREE_POINT_LIMIT');

const ko = makeGame();
const state = ko._captureTopologyState();
assert.equal(ko._addNode('v:3,0', 'BLACK'), true);
const hash = ko._computeStateHash(ko._getNextPlayer());
ko._restoreTopologyState(state);
ko.historyHashes.add(hash);
const beforeKo = ko.encodeTopologyState();
assert.equal(ko._evaluateMove('v:3,0').reason, 'SUPERKO_VIOLATION');
assert.equal(ko.playMove('v:3,0').reason, 'SUPERKO_VIOLATION');
assert.deepEqual(ko.encodeTopologyState(), beforeKo);

console.log('PASS topology move details use actual placement checks, agree with legal moves, and preserve state');
