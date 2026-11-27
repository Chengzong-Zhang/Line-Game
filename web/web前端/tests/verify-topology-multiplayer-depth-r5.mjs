import assert from "node:assert/strict";
import "../TopologyGameEngine.js";
import { GameEngine } from "../GameEngine.js";
import { searchTopologyMoves } from "../TopologySearchAI.js";
import { makeTriangularPatchDefinition } from "./fixtures/board-topology-v1-fixtures.mjs";

const boardDefinition = makeTriangularPatchDefinition({ width: 3, height: 2,
  startingVertices: { BLACK: "v:0,0", WHITE: "v:3,0", PURPLE: "v:0,2" } });
const game = new GameEngine({ boardDefinition, playerCount: 3 });
const before = game._captureTopologyState();
const result = searchTopologyMoves(game, { maxDepth: 6, timeLimitMs: 5000, maxNodes: 50000 });
assert.equal(result.searchInfo.completedDepth, 6, JSON.stringify(result.searchInfo));
assert.equal(result.searchInfo.legalEnumerationComplete, true);
assert.equal(result.searchInfo.maxOpponentRoundsOnVisitedPath, 2,
  "at least one visited branch contains two actual actions by each opponent");
assert.equal(result.searchInfo.budgetExceeded, false);
assert.deepEqual(game._captureTopologyState(), before);
assert.equal(game._evaluateMove(result.moves[0].vertexId).legal, true);
console.log(JSON.stringify({ status: "PASS", searchInfo: result.searchInfo,
  scope: "small three-player board; path counter includes visited branches, not a per-branch promise" }));
