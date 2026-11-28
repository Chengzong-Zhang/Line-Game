import assert from "node:assert/strict";
import { GameEngine } from "../GameEngine.js";
import { computeEncirclementFeatures } from "../EncirclementFeatures.js";

// Synthetic wall geometry isolates the feature and area contract. It is not
// a replayed tactical position or a claim that this wall is reachable.
const game = new GameEngine({ gridSize: 9, playerCount: 2, rulesVersion: "territory-v3" });
const center = [3, 2], wall = game.getAdjacentPositions(center);
const blackLine = game._getPlayerStates("BLACK").line;
const whiteNode = game._getPlayerStates("WHITE").node;
game._setState(center, whiteNode);
for (const point of wall) game._setState(point, blackLine);
game.currentPlayer = "WHITE";
const before = game._captureReplayState();
const surrounded = computeEncirclementFeatures(game, "BLACK");
assert.ok(surrounded.pressure > 0);
assert.equal(surrounded.enemyNodes, 1);
assert.equal(surrounded.components, 1);
assert.ok(surrounded.insideMoves <= surrounded.legalMoves);
assert.equal(game._computeOwnedWallTerritory(wall, [center]).area, wall.length,
  "an enemy-occupied component never contributes to official area");
assert.deepEqual(game._captureReplayState(), before);
game._setState(wall[0], 0);
assert.equal(computeEncirclementFeatures(game, "BLACK").pressure, 0, "opening the wall removes this component");
assert.throws(() => computeEncirclementFeatures(game, "BLACK", () => { throw Error("deadline"); }), /deadline/);
console.log(JSON.stringify({ status: "PASS", surrounded, scope: "synthetic wall, actual legal probes; no reachability or strength claim" }));
