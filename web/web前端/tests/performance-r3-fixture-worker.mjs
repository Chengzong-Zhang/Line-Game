import Baseline from "./.test-tmp/performance-r3/baseline/GameEngine.js";
import { makeFrameFixture } from "./frame-latency-fixtures.mjs";

self.onmessage = ({ data: spec }) => {
  try {
    const engine = makeFrameFixture(Baseline, spec);
    engine._updateTerritories();
    const state = engine._captureReplayState(), steps = [];
    for (let i = 0; i < 4 && !engine.gameOver; i++) {
      const home = engine.initialPositions[engine.currentPlayer];
      const distance = p => Math.max(Math.abs(p[0] - home[0]), Math.abs(p[1] - home[1]), Math.abs(p[0] + p[1] - home[0] - home[1]));
      const legal = engine.getLegalMoves().sort((a, b) => distance(a.point) - distance(b.point));
      if (!legal.length) break;
      const point = legal[(i * 3 + 1) % Math.min(8, legal.length)].point;
      const result = engine.playMove(point);
      if (!result.success) throw Error("Invalid fixture continuation");
      const pending = result.snapshot;
      engine._updateTerritories();
      steps.push({ point, pending, settled: engine.getSnapshot() });
    }
    if (!steps.length) throw Error("Fixture has no playable continuation");
    self.postMessage({ state, steps });
  } catch (error) { self.postMessage({ error: error.stack || String(error) }); }
};
