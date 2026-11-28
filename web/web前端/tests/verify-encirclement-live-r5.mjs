import assert from "node:assert/strict";
import "../TopologyGameEngine.js";
import { GameEngine } from "../GameEngine.js";
import { computeEncirclementFeatures } from "../EncirclementFeatures.js";
import { makeTriangularPatchDefinition } from "./fixtures/board-topology-v1-fixtures.mjs";

// A fully legal replay, including Superko and actual PASS transitions. White
// cooperates by passing; this demonstrates reachability, not forced capture.
const definition = makeTriangularPatchDefinition({ width: 7, height: 7,
  startingVertices: { BLACK: "v:0,0", WHITE: "v:3,3" } });
const game = new GameEngine({ boardDefinition: definition, playerCount: 2, deferTerritoryUpdates: true });
game._isReplayingBatch = true;
const actions = ["cv:8", "PASS", "cv:14", "PASS", "cv:56"];
let beforeClosing;
for (const [index, action] of actions.entries()) {
  assert.equal(game.currentPlayer, index % 2 === 0 ? "BLACK" : "WHITE");
  if (action !== "PASS") assert.equal(game._evaluateMove(action, game.currentPlayer).legal, true);
  const result = action === "PASS" ? game.skipTurn() : game.playMove(action);
  assert.equal(result.success, true, `replay action ${index + 1}: ${result.reason}`);
  if (index === 2) beforeClosing = computeEncirclementFeatures(game, "BLACK");
}
assert.equal(beforeClosing.pressure, 0);
assert.equal(game.currentPlayer, "WHITE");
assert.equal(game.gameOver, false);
assert.equal(game.passHistory.length, 2);
assert.equal(game.historyHashes.size, 4, "initial state and three legal placements retain history");
game._updateTerritories();
const before = game._captureTopologyState();
const feature = computeEncirclementFeatures(game, "BLACK");
assert.deepEqual(game._captureTopologyState(), before, "feature analysis must preserve the full state");
assert.ok(feature.pressure > 0);
assert.equal(feature.components, 1);
assert.equal(feature.enemyNodes, 1);

const score = game.getScoreboard().BLACK;
const whiteRoot = game._canonicalId([3, 3]);
const occupied = score.components.find(component => component.sampleIds.includes(whiteRoot));
assert.ok(occupied && occupied.containsEnemy && !occupied.touchesRealBoundary);
assert.equal(occupied.counted, false);
assert.equal(occupied.sampleIds.length, 10);
assert.ok(occupied.sampleIds.every(id => !score.renderPoints.includes(id)),
  "none of the enemy-occupied component is included in formal territory");
const owned = new Set(game._coverageByPlayer().BLACK);
const expected = new Set([...owned, ...score.components.filter(component => component.counted)
  .flatMap(component => component.sampleIds)]);
assert.deepEqual(new Set(score.renderPoints), expected);
assert.equal(score.area, expected.size);
assert.equal(score.area, 19);

const inside = new Set(occupied.sampleIds);
const legal = game.getLegalMoves("WHITE");
assert.equal(feature.legalMoves, legal.length);
assert.equal(feature.insideMoves, legal.filter(move => inside.has(move.vertexId)).length);
assert.equal(feature.legalMoves, 12);
assert.equal(feature.insideMoves, 6);
const encoded = game.encodeTopologyState();
const restored = new GameEngine({ boardDefinition: definition, playerCount: 2 });
assert.equal(restored.restoreTopologyState(encoded), true);
assert.deepEqual(restored.getTopologyRuleState(), game.getTopologyRuleState());
assert.deepEqual(computeEncirclementFeatures(restored, "BLACK"), feature);
console.log(JSON.stringify({ status: "PASS", actions, feature, area: score.area,
  occupiedComponentSize: occupied.sampleIds.length,
  scope: "reachable cooperative-pass topology position; no forced-capture or playing-strength claim" }));
