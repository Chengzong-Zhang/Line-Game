import assert from "node:assert/strict";
import "../TopologyGameEngine.js";
import GameEngine from "../GameEngine.js";
import { createSurfacePreset } from "../BoardPresets.js";

const rows = [];
for (const preset of ["sphere", "torus", "klein-bottle", "cylinder"]) {
  for (const stage of ["_addNode", "_updateTerritories", "getSnapshot"]) {
    const engine = new GameEngine({ boardDefinition: createSurfacePreset(preset, { gridSize: 7 }),
      playerCount: 2, rulesVersion: "surface-v1", deferTerritoryUpdates: false });
    const move = engine.getLegalMoves()[0]?.vertexId;
    assert.equal(typeof move, "string");
    const before = engine._captureTopologyState();
    const snapshotBefore = engine.getSnapshot();
    const original = engine[stage];
    engine[stage] = function (...args) {
      original.apply(this, args);
      throw new Error(`CONTROLLED_${stage}`);
    };
    try { assert.throws(() => engine.playMove(move), new RegExp(`CONTROLLED_${stage}`)); }
    finally { engine[stage] = original; }
    assert.deepEqual(engine._captureTopologyState(), before,
      `${preset}/${stage}: interrupted placement must restore full rule and territory state`);
    assert.deepEqual(engine.getSnapshot(), snapshotBefore,
      `${preset}/${stage}: legal highlights and published state must return to the same position`);
    assert.equal(engine.playMove(move).success, true,
      `${preset}/${stage}: retry must remain legal after the injected failure is removed`);
    rows.push({ preset, stage, rollback: true, retry: true });
  }
}
console.log(JSON.stringify({ status: "PASS_TOPOLOGY_MOVE_ATOMICITY", cases: rows.length, rows }));
