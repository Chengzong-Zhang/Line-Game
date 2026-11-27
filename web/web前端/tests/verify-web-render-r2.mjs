import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import BaselineRenderer from "./.test-tmp/web-render-r2/Renderer.mjs";
import Renderer from "../Renderer.js";
import { renderScenarios } from "./web-render-r2-scenarios.mjs";

class Path {
  constructor() { this.commands = []; }
}
for (const name of ["moveTo", "lineTo", "closePath", "arc", "rect"]) Path.prototype[name] = function (...args) {
  this.commands.push([name, ...args]);
};
const styles = ["fillStyle", "strokeStyle", "lineWidth", "globalAlpha", "lineCap", "lineJoin", "lineDashOffset", "transform", "dash"];
class Context extends Path {
  constructor() {
    super(); this.draws = []; this.stack = [];
    Object.assign(this, { fillStyle: "#000", strokeStyle: "#000", lineWidth: 1, globalAlpha: 1,
      lineCap: "butt", lineJoin: "miter", lineDashOffset: 0, transform: [1, 0, 0, 1, 0, 0], dash: [] });
  }
  beginPath() { this.commands = []; }
  state() { return Object.fromEntries(styles.map(name => [name, structuredClone(this[name])])); }
  save() { this.stack.push(this.state()); }
  restore() { Object.assign(this, this.stack.pop()); }
  setTransform(...args) { this.transform = args; }
  setLineDash(value) { this.dash = [...value]; }
  fill(path) { this.draws.push(["fill", structuredClone((path instanceof Path ? path : this).commands), this.state()]); }
  stroke(path) { this.draws.push(["stroke", structuredClone((path instanceof Path ? path : this).commands), this.state()]); }
  clearRect(...args) { this.draws.push(["clearRect", args, this.state()]); }
  fillRect(...args) { this.draws.push(["fillRect", args, this.state()]); }
}
class Canvas {
  constructor() { this.style = {}; this.width = 300; this.height = 150; this.context = new Context(); }
  getContext() { return this.context; }
  getBoundingClientRect() { return { width: this.parentElement?.clientWidth ?? 390, height: this.parentElement?.clientHeight ?? 340 }; }
  setAttribute() {}
  remove() { const at = this.parentElement.children.indexOf(this); if (at >= 0) this.parentElement.children.splice(at, 1); }
}
globalThis.HTMLCanvasElement = Canvas;
globalThis.Path2D = Path;
globalThis.window = { innerWidth: 960, devicePixelRatio: 2 };
globalThis.document = { createElement: () => new Canvas() };
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
function create(Type, width, height, dpr) {
  const canvas = new Canvas();
  const parent = { clientWidth: width, clientHeight: height, children: [canvas], insertBefore(child, before) {
    child.parentElement = this;
    const at = this.children.indexOf(before);
    this.children.splice(at < 0 ? this.children.length : at, 0, child);
  } };
  canvas.parentElement = parent; window.devicePixelRatio = dpr;
  return new Type(canvas);
}
function draws(r) { return [r.ctx, r._staticCtx, r._hintCtx].map(ctx => ctx.draws.splice(0)); }
const fixtures = JSON.parse(await readFile(new URL(".test-tmp/web-render-r2/snapshots.json", import.meta.url), "utf8"));
let comparisons = 0, cachedPaths = 0;
for (const fixture of fixtures) {
  for (const [width, height, dpr] of [[390, 340, 1], [390, 340, 2], [960, 720, 1], [960, 720, 1.5], [960, 720, 2]]) {
    const a = create(BaselineRenderer, width, height, dpr);
    const b = create(Renderer, width, height, dpr);
    draws(a); draws(b);
    for (const step of renderScenarios(fixture.snapshot)) {
      a._doRender(step.snapshot, { force: true, skipResize: true });
      b._doRender(step.snapshot, { force: true, skipResize: true });
      assert.deepEqual(draws(b), draws(a), `${fixture.name}/${dpr}/${step.name}: resolved drawing operations differ`);
      assert.deepEqual(b.ctx.commands, a.ctx.commands, `${fixture.name}/${step.name}: final currentPath changed`);
      assert.ok(b._boardPaths.size <= 13);
      cachedPaths = Math.max(cachedPaths, b._boardPaths.size);
      comparisons++;
    }
    for (const cacheBoardPaths of [true, false, true]) {
      b.cacheBoardPaths = cacheBoardPaths;
      a._doRender(fixture.snapshot, { force: true, skipResize: true });
      b._doRender(fixture.snapshot, { force: true, skipResize: true });
      assert.deepEqual(draws(b), draws(a));
      assert.deepEqual(b.ctx.commands, a.ctx.commands);
      comparisons++;
    }
    assert.ok(b._boardPaths.size > 0, "Path2D acceleration was exercised");
    b.invalidate(); assert.equal(b._boardPaths.size, 0);
    a.destroy(); b.destroy();
    assert.equal(b._boardPaths.size, 0);
  }
}
console.log(JSON.stringify({ status: "PASS", scope: "Resolved fill/stroke paths, paint state, order and final currentPath; browser pixels verified separately", comparisons, maxObservedBoardPaths: cachedPaths }));
