import Current from "../GameEngine.js?v=20261021-frame-latency2";
import Reference from "./.test-tmp/frame-latency/GameEngine.mjs";
import { makeFrameFixture } from "./frame-latency-fixtures.mjs";

self.onmessage = ({ data: spec }) => {
  try {
    const fixture = makeFrameFixture(Current, spec);
    const engine = new Reference({ ...spec, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
    engine._restoreReplayState(fixture._captureReplayState());
    engine._updateTerritories();
    const state = engine._captureReplayState(), steps = [];
    for (let i = 0; i < 4 && !engine.gameOver; i++) {
      const legal = engine.getLegalMoves();
      const point = legal[(i * 13 + 7) % legal.length].point;
      const result = engine.playMove(point);
      if (!result.success) throw new Error("Fixture move failed");
      const pending = result.snapshot;
      engine._updateTerritories();
      steps.push({ point, pending, settled: engine.getSnapshot() });
    }
    self.postMessage({ state, steps });
  } catch (error) { self.postMessage({ error: error.stack ?? String(error) }); }
};
