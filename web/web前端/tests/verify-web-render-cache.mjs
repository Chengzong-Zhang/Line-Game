import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import Renderer from "../Renderer.js";
import { renderScenarios } from "./web-render-cache-scenarios.mjs";

// This is an exact Canvas-command comparison, not a raster/browser test.
// Actual pixel validation lives in web-render-cache-browser.html.
class FakePath {
  constructor() { this.commands = []; }
  moveTo(...args) { this.commands.push(["moveTo", ...args]); }
  lineTo(...args) { this.commands.push(["lineTo", ...args]); }
  closePath(...args) { this.commands.push(["closePath", ...args]); }
}
const serial = value => value instanceof FakePath ? value.commands : value;
function context() {
  const trace = [];
  return new Proxy({ trace }, {
    get(target, key) {
      if (key in target) return target[key];
      return (...args) => trace.push([key, ...args.map(serial)]);
    },
    set(target, key, value) { trace.push(["set", key, value]); target[key] = value; return true; },
  });
}
class FakeCanvas {
  constructor() { this.style = {}; this.width = 300; this.height = 150; this.context = context(); }
  getContext() { return this.context; }
  getBoundingClientRect() { return { width: this.parentElement?.clientWidth ?? 390, height: this.parentElement?.clientHeight ?? 340 }; }
  setAttribute() {}
  remove() { const at = this.parentElement.children.indexOf(this); if (at !== -1) this.parentElement.children.splice(at, 1); }
}
globalThis.HTMLCanvasElement = FakeCanvas;
globalThis.Path2D = FakePath;
globalThis.window = { innerWidth: 960, devicePixelRatio: 2 };
globalThis.document = { createElement: () => new FakeCanvas() };
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
function create(Type, width, height, dpr) {
  const canvas = new FakeCanvas();
  const parent = { clientWidth: width, clientHeight: height, children: [canvas], insertBefore(child, before) {
    child.parentElement = this;
    const at = this.children.indexOf(before);
    this.children.splice(at < 0 ? this.children.length : at, 0, child);
  } };
  canvas.parentElement = parent;
  window.devicePixelRatio = dpr;
  return new Type(canvas);
}
function trace(r) { return [r.ctx, r._staticCtx, r._hintCtx].map(ctx => ctx.trace.splice(0)); }
// The oracle uses this same version of Renderer but discards its derived
// caches before every forced redraw. Static canvas and hint layers stay intact
// so both sides start each step with the same pixels and layer lifecycle.
function renderReference(r, snapshot) {
  r._renderCaches.clear();
  r._territoryPaths.clear();
  r._boardPaths.clear();
  r._doRender(snapshot, { force: true, skipResize: true });
}

const fixtures = JSON.parse(await readFile(new URL(".test-tmp/web-render-cache/snapshots.json", import.meta.url), "utf8"));
let comparisons = 0;
let skippedCollections = 0;
for (const fixture of fixtures) {
  for (const [width, height, dpr] of [[390, 340, 1], [390, 340, 2], [960, 720, 1], [960, 720, 2]]) {
    const a = create(Renderer, width, height, dpr);
    const b = create(Renderer, width, height, dpr);
    trace(a); trace(b);
    for (const step of renderScenarios(fixture.snapshot)) {
      renderReference(a, step.snapshot);
      b._doRender(step.snapshot, { force: true, skipResize: true });
      assert.deepEqual(trace(b), trace(a), `${fixture.name}/${width}/${dpr}/${step.name}: Canvas commands differ`);
      comparisons++;
      assert.ok(b._renderCaches.size <= 9);
      assert.ok(b._territoryPaths.size <= 6);
    }
    const snapshot = structuredClone(fixture.snapshot);
    renderReference(a, snapshot);
    b._doRender(snapshot, { force: true, skipResize: true });
    trace(a); trace(b);
    const oldCollect = b._collectBoardData;
    b._collectBoardData = () => { throw new Error("identical refresh must skip board scan"); };
    b._doRender(structuredClone(snapshot), { skipResize: true });
    assert.deepEqual(trace(b), [[], [], []]);
    b._collectBoardData = oldCollect;
    skippedCollections++;

    for (const change of ["board", "edge", "legal", "preview", "theme", "inset", "padding"]) {
      if (change === "board") snapshot.boardMatrix[0][1] = snapshot.boardMatrix[0][1] === 1 ? 2 : 1;
      if (change === "edge") snapshot.edges.BLACK = [...snapshot.edges.BLACK, "0,0|1,0"];
      if (change === "legal") snapshot.legalMoves = [[1, 0]];
      if (change === "preview") { snapshot.territoryPending = true; snapshot.renderTerritories = { BLACK: { polygon: [[0, 0], [3, 0], [0, 3]], area: 9, displayArea: 9 } }; }
      if (change === "theme") { a.theme.background = b.theme.background = "#fff"; a.invalidate(); }
      if (change === "inset") { a.topInset = b.topInset = 41; a.invalidate(); }
      if (change === "padding") { a.paddingRatio = b.paddingRatio = .09; a.invalidate(); }
      renderReference(a, snapshot);
      b._doRender(snapshot, { skipResize: true });
      assert.deepEqual(trace(b), trace(a), `${fixture.name}/${change}: same-revision invalidation differs`);
      comparisons++;
    }
    const points = b._getValidPoints(snapshot.gridSize, snapshot.playerCount, snapshot.boardShape);
    assert.equal(b._getValidPoints(snapshot.gridSize, snapshot.playerCount, snapshot.boardShape), points);
    const data = b._collectBoardData(snapshot);
    assert.equal(b._collectBoardData(structuredClone(snapshot)), data);
    const segments = b._getSnapshotSegments(snapshot, "BLACK");
    assert.equal(b._getSnapshotSegments(structuredClone(snapshot), "BLACK"), segments);
    b.invalidate();
    assert.equal(b._renderCaches.size, 0);
    assert.equal(b._territoryPaths.size, 0);
    a.destroy(); b.destroy();
    assert.equal(b.canvas.parentElement.children.length, 1);
    assert.equal(b._renderCaches.size, 0);
    assert.equal(b._territoryPaths.size, 0);
  }
}
console.log(JSON.stringify({ status: "PASS", scope: "forced cache-cleared versus cached Canvas command equivalence; pixel acceptance is a separate browser check", cases: fixtures.length, comparisons, skippedCollections, maxDerivedEntries: 9, maxTerritoryPaths: 6 }));
