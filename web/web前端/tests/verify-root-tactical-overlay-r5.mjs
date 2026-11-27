import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GameEngine } from "../GameEngine.js";
import { computeRootStability } from "../RootStability.js";
import { applyRootTacticalOverlay } from "../RootTacticalOverlay.js";

let completed = 0, witness = false;
for (const [shape, counts] of [["triangle", [2, 3]], ["hexagon", [2, 3, 4, 5, 6]]]) {
  for (const count of counts) {
    const game = new GameEngine({ boardShape: shape, gridSize: 5, playerCount: count, rulesVersion: "territory-v3" });
    const before = game._captureReplayState(), player = game.currentPlayer;
    const ranked = game.getLegalMoves().slice(0, 2).map(({ point }) => ({ point, score: 1 }));
    assert.equal(ranked.length, 2);
    const result = applyRootTacticalOverlay(game, player, ranked, { deadline: performance.now() + 5000 });
    assert.equal(result.receipt.complete, true, `${shape}/${count}: ${JSON.stringify(result.receipt)}`);
    assert.equal(result.receipt.first.replies >= 1, true, "PASS is evaluated");
    assert.deepEqual(game._captureReplayState(), before);
    assert.equal(game._evaluateMove(result.moves[0].point).legal, true);
    completed++;

    // Find a legal pair with equal one-reply survival but different sufficient
    // root certificates, then verify the narrow correction can activate.
    if (!witness && count === 2 && shape === "triangle") {
      const candidates = [];
      for (const { point } of game.getLegalMoves()) {
        game._restoreReplayState(before); game._isReplayingBatch = true;
        assert.equal(game.playMove(point).success, true);
        candidates.push({ point, stable: computeRootStability(game, player).nodeCount });
      }
      game._restoreReplayState(before); game._isReplayingBatch = false;
      const low = candidates.find(c => c.stable === Math.min(...candidates.map(v => v.stable)));
      const high = candidates.find(c => c.stable > low.stable);
      if (high) {
        const compared = applyRootTacticalOverlay(game, player, [low, high], { deadline: performance.now() + 5000 });
        assert.equal(compared.receipt.complete, true);
        if (compared.receipt.status === "selected-verified-improvement") {
          assert.deepEqual(compared.moves[0].point, high.point); witness = true;
        }
      }
      assert.deepEqual(game._captureReplayState(), before);
    }
    const expired = applyRootTacticalOverlay(game, player, ranked, { deadline: performance.now() - 1 });
    assert.deepEqual(expired.moves, ranked);
    assert.equal(expired.receipt.complete, false);
    assert.deepEqual(game._captureReplayState(), before);
  }
}
assert.equal(witness, true, "a real position exercises the stable-root correction");
const fixtures = JSON.parse(await readFile(new URL("./fixtures/minimax-defense.json", import.meta.url))).fixtures;
const tactical = [];
for (const fixture of fixtures) {
  const game = new GameEngine({ gridSize: fixture.gridSize, playerCount: 2,
    rulesVersion: "territory-v3", deferTerritoryUpdates: true });
  game._isReplayingBatch = true;
  for (const point of fixture.moves) assert.equal(game.playMove(point).success, true, fixture.id);
  game._isReplayingBatch = false;
  const before = game._captureReplayState();
  const ranked = [fixture.legacyMove, fixture.defensiveWitness].map(point => ({ point, score: 1 }));
  const result = applyRootTacticalOverlay(game, game.currentPlayer, ranked, { deadline: performance.now() + 5000 });
  assert.equal(result.receipt.complete, true, `${fixture.id}: ${JSON.stringify(result.receipt)}`);
  assert.deepEqual(game._captureReplayState(), before);
  tactical.push({ id: fixture.id, status: result.receipt.status,
    firstWorstNodes: result.receipt.first.worstNodes, secondWorstNodes: result.receipt.second.worstNodes });
}
console.log(JSON.stringify({ status: "PASS", completed, witness, tactical,
  scope: "openings plus replayed tactical fixtures; one opponent action, not multi-turn strength" }));
