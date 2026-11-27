import assert from "node:assert/strict";
import { writeFile, mkdir } from "node:fs/promises";
import Current from "../GameEngine.js";
import Reference from "./.test-tmp/frame-latency/GameEngine.mjs";
import { FRAME_CASES, makeFrameFixture, applyFrameMethod, median } from "./frame-latency-fixtures.mjs";

const report = { scope: "Node engine cost, not browser paint latency", samples: 3, cases: [] };
const specs = process.argv.includes("--quick") ? FRAME_CASES.slice(-1) : FRAME_CASES;
for (const spec of specs) {
  const fixture = makeFrameFixture(Current, spec);
  const state = fixture._captureReplayState();
  const expected = new Reference({ ...spec, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
  expected._restoreReplayState(state);
  const snapshot = expected.getSnapshot();
  const row = { name: spec.name, turn: state.turnCount, points: fixture.validPositions.length, methods: {} };
  for (const method of ["baseline", "snapshot-cache", "local-neighbors", "probe-undo", "scan-reuse", "geometry-reuse", "combined"]) {
    const engine = applyFrameMethod(new (method === "combined" ? Current : Reference)({ ...spec,
      rulesVersion: "territory-v2", deferTerritoryUpdates: true }), Current, method);
    engine._restoreReplayState(state);
    assert.deepEqual(engine.getSnapshot(), snapshot, `${spec.name}/${method} snapshot`);
    const fresh = [], repeat = [], move = [];
    for (let i = 0; i < report.samples; i++) {
      engine._restoreReplayState(state);
      engine._snapshotLegalCache = null;
      let t = performance.now(); engine.getSnapshot(); fresh.push(performance.now() - t);
      t = performance.now(); engine.getSnapshot(); repeat.push(performance.now() - t);
      t = performance.now();
      const result = engine.playMove(snapshot.legalMoves[0].point);
      move.push(performance.now() - t);
      assert.equal(result.success, true);
    }
    row.methods[method] = { freshSnapshotMs: median(fresh), repeatSnapshotMs: median(repeat), moveMs: median(move) };
  }
  report.cases.push(row); console.log(JSON.stringify(row));
}
const out = new URL("../../../docs/verification/frame-latency-20261021/", import.meta.url);
await mkdir(out, { recursive: true });
await writeFile(new URL("engine-methods.json", out), JSON.stringify(report, null, 2) + "\n");
