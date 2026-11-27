import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import Current from "../GameEngine.js";
import Reference from "./.test-tmp/frame-latency/GameEngine.mjs";
import { createLocalUndoTimeline } from "../LocalUndo.js";
import { FRAME_CASES, makeFrameFixture, median } from "./frame-latency-fixtures.mjs";

// Frozen behavior from LocalUndo.js before incremental recording. Including
// replayBatch's final territory/snapshot work is intentional for this baseline.
function referenceTimeline(settings, actions) {
  const engine = new Reference({ ...settings, deferTerritoryUpdates: true });
  const timeline = [];
  const result = engine.replayBatch(candidate => {
    for (const action of actions) {
      const player = action.type === "player_resign" ? action.color : candidate.currentPlayer;
      const result = action.type === "player_move" ? candidate.playMove(action.point)
        : action.type === "player_skip" ? candidate.skipTurn()
          : action.type === "player_resign" ? candidate.resignPlayer(action.color) : null;
      if (!result?.success) return { success: false };
      timeline.push({ player, type: action.type });
    }
    return { success: true };
  });
  return result.success ? timeline : null;
}

const report = { status: "RUNNING", scope: "Undo eligibility computation, Node (not browser paint)", samples: 3, cases: [] };
for (const spec of FRAME_CASES) {
  const settings = { ...spec, rulesVersion: "territory-v2" };
  const actions = [];
  const engine = makeFrameFixture(Current, spec, actions);
  const getTimeline = createLocalUndoTimeline();
  const before = referenceTimeline(settings, actions);
  assert.deepEqual(getTimeline(settings, actions), before);
  const point = engine.getLegalMoves()[0].point;
  const next = [...actions, { type: "player_move", point }];
  const expected = referenceTimeline(settings, next);
  const original = [], optimized = [], unchanged = [];
  for (let i = 0; i < 3; i++) {
    const incremental = createLocalUndoTimeline();
    incremental(settings, actions);
    let t = performance.now(); const actual = incremental(settings, next); optimized.push(performance.now() - t);
    assert.deepEqual(actual, expected);
    t = performance.now(); incremental(settings, next); unchanged.push(performance.now() - t);
    t = performance.now(); referenceTimeline(settings, next); original.push(performance.now() - t);
  }
  assert.deepEqual(getTimeline(settings, next), expected, "append");
  assert.deepEqual(getTimeline(settings, actions), before, "rewind");
  const poisoned = getTimeline(settings, actions); poisoned[0].player = "CYAN"; poisoned.length = 0;
  assert.deepEqual(getTimeline(settings, actions), before, "returned history is detached");
  const invalid = [...actions, { type: "player_move", point: [99, 99] }];
  assert.equal(getTimeline(settings, invalid), null);
  assert.deepEqual(getTimeline(settings, next), expected, "recovery after invalid append");
  const edited = structuredClone(next); edited[0].point = [99, 99];
  assert.equal(getTimeline(settings, edited), null, "edited prefix must be revalidated");
  assert.deepEqual(getTimeline(settings, actions), before);
  const branch = [...actions, { type: "player_skip" }];
  assert.deepEqual(getTimeline(settings, branch), referenceTimeline(settings, branch), "changed action at same length");
  const resigned = [...actions, { type: "player_resign", color: engine.currentPlayer }];
  assert.deepEqual(getTimeline(settings, resigned), referenceTimeline(settings, resigned), "resignation");
  const other = { ...settings, startPlayer: "WHITE" };
  assert.deepEqual(getTimeline(other, []), [], "changed settings reset the recorder");
  assert.deepEqual(getTimeline(settings, actions), before, "return to old settings");
  const row = { name: spec.name, historyLength: actions.length, originalMs: median(original),
    incrementalMs: median(optimized), unchangedMs: median(unchanged), exact: true };
  report.cases.push(row); console.log(JSON.stringify(row));
}
report.status = "PASS";
const directory = new URL("../../../docs/verification/frame-latency-20261021/", import.meta.url);
await mkdir(directory, { recursive: true });
await writeFile(new URL("undo-timeline.json", directory), JSON.stringify(report, null, 2) + "\n");
