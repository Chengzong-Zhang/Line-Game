import { readFile } from "node:fs/promises";
import BaselineRenderer from "./.test-tmp/web-render-cache/Renderer.mjs";
import Renderer from "../Renderer.js";

// Deliberately measures CPU preparation only. It cannot measure Canvas raster
// or a user's frame latency; use web-render-cache-browser.html for those.
const fixtures = JSON.parse(await readFile(new URL(".test-tmp/web-render-cache/snapshots.json", import.meta.url), "utf8"));
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const round = value => Math.round(value * 10000) / 10000;
function prepare(r, snapshot) {
  const layout = r._computeLayout(snapshot);
  const board = r._collectBoardData(snapshot);
  for (const player of Object.keys(snapshot.edges)) r._getSnapshotSegments(snapshot, player);
  r._getBoardFingerprint(snapshot);
  r._getStaticLayerKey(snapshot, layout);
  return board;
}
const results = [];
for (const fixture of fixtures) {
  const make = Type => Object.assign(Object.create(Type.prototype), {
    _lastMeasuredWidth: 960, _lastMeasuredHeight: 720, _lastMeasuredDpr: 2,
    paddingRatio: .025, topInset: 0, theme: { background: "#f6f1e8" },
  });
  const baseline = make(BaselineRenderer), optimized = make(Renderer);
  const values = { baseline: [], optimized: [] };
  for (let i = 0; i < 220; i++) {
    const snapshot = structuredClone(fixture.snapshot);
    const order = i % 2 ? [["optimized", optimized], ["baseline", baseline]] : [["baseline", baseline], ["optimized", optimized]];
    for (const [name, renderer] of order) {
      const start = performance.now();
      prepare(renderer, snapshot);
      if (i >= 20) values[name].push(performance.now() - start);
    }
  }
  const before = median(values.baseline), after = median(values.optimized);
  results.push({ name: fixture.name, samples: 200, preparationP50Ms: { baseline: round(before), optimized: round(after) }, speedup: round(before / after) });
}
console.log(JSON.stringify({ status: "PASS", scope: "Node CPU preparation: layout + board grouping + edge parsing + exact display keys; no raster timing", node: process.version, results }, null, 2));
