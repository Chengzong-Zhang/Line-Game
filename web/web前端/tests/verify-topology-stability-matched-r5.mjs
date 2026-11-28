import assert from "node:assert/strict";
import "../TopologyGameEngine.js";
import { GameEngine } from "../GameEngine.js";
import { createSurfacePreset } from "../BoardPresets.js";
import { searchTopologyMoves } from "../TopologySearchAI.js";

// Paired, bounded control: the same current search and depth on both sides;
// one side disables only the new stability term. This is not an old-build
// benchmark and cannot establish strength from two small games.
const rows = [];
for (const preset of ["cone", "sphere"]) {
  const game = new GameEngine({ boardDefinition: createSurfacePreset(preset, { gridSize: 5 }) });
  const stablePlayer = preset === "cone" ? "BLACK" : "WHITE";
  let steps = 0, maxElapsedMs = 0, completed = 0, fallback = 0;
  while (!game.gameOver && steps < 50) {
    const actor = game.currentPlayer;
    const result = searchTopologyMoves(game, { aiPlayer: actor, maxDepth: 1, timeLimitMs: 3000,
      stabilityWeight: actor === stablePlayer ? 100 : 0 });
    maxElapsedMs = Math.max(maxElapsedMs, result.searchInfo.elapsedMs);
    completed += Number(result.searchInfo.completedDepth === 1 || result.searchInfo.terminalPassWin);
    fallback += Number(result.searchInfo.fallback);
    const move = result.moves[0]; assert.ok(move, `${preset} requires an action`);
    const transition = move.type === "pass" ? game.skipTurn() : game.playMove(move.vertexId);
    assert.equal(transition.success, true, `${preset}/${steps}: ${transition.reason}`);
    steps++;
  }
  assert.equal(game.gameOver, true, `${preset} match finishes within the bounded move count`);
  rows.push({ preset, stablePlayer, steps, winner: game.getWinner(),
    area: Object.fromEntries(game.activePlayers.map(p => [p, game.getScoreboard()[p].area])),
    completed, fallback, maxElapsedMs });
}
console.log(JSON.stringify({ status: "PASS", budgetMs: 3000, depth: 1, rows,
  scope: "two small games; control disables only stability term; not strength validation" }));
