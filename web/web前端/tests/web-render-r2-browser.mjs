import BaselineRenderer from "./.test-tmp/web-render-r2/Renderer.mjs";
import Renderer from "../Renderer.js";
import { renderScenarios } from "./web-render-r2-scenarios.mjs";

const ui = Object.fromEntries(["run", "status", "scratch", "boards", "report"].map(id => [id, document.getElementById(id)]));
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
const check = (value, message) => { if (!value) throw new Error(message); };
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const round = value => Math.round(value * 1000) / 1000;
let report;
const publish = text => { ui.status.textContent = text; ui.report.textContent = JSON.stringify(report, null, 2); };

function makeRenderer(Type, width, height, dpr, visible = false, readFrequently = true, options = {}) {
  const wrapper = document.createElement("div");
  wrapper.className = "frame";
  Object.assign(wrapper.style, { width: `${width}px`, height: `${height}px` });
  const canvas = document.createElement("canvas");
  canvas.getContext("2d", { willReadFrequently: readFrequently });
  wrapper.append(canvas); (visible ? ui.boards : ui.scratch).append(wrapper);
  const renderer = new Type(canvas, options);
  renderer._measureCanvas = () => ({ cssWidth: width, cssHeight: height, dpr });
  renderer.resize();
  return { renderer, wrapper, destroy() { renderer.destroy(); wrapper.remove(); } };
}

function pixelsEqual(left, right, label) {
  for (const [canvasName, contextName] of [["canvas", "ctx"], ["_staticDomCanvas", "_staticCtx"], ["_hintDomCanvas", "_hintCtx"]]) {
    const a = left[canvasName], b = right[canvasName];
    check(a.width === b.width && a.height === b.height, `${label}: backing dimensions differ`);
    const x = left[contextName].getImageData(0, 0, a.width, a.height).data;
    const y = right[contextName].getImageData(0, 0, b.width, b.height).data;
    let differences = 0, max = 0;
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) { differences++; max = Math.max(max, Math.abs(x[i] - y[i])); }
    check(!differences, `${label}/${canvasName}: ${differences} pixel channels differ (max ${max})`);
    report.layerPixelComparisons++;
  }
}

async function verifyCase(fixture, dimensions) {
  const a = makeRenderer(BaselineRenderer, ...dimensions);
  const b = makeRenderer(Renderer, ...dimensions);
  try {
    for (const step of renderScenarios(fixture.snapshot)) {
      a.renderer.lastSnapshot = step.snapshot; b.renderer.lastSnapshot = step.snapshot;
      a.renderer._doRender(step.snapshot, { force: true, skipResize: true });
      b.renderer._doRender(step.snapshot, { force: true, skipResize: true });
      pixelsEqual(a.renderer, b.renderer, `${fixture.name}/${dimensions}/${step.name}`);
      check(b.renderer._renderCaches.size <= 9, "unbounded derived geometry cache");
      check(b.renderer._territoryPaths.size <= 6, "unbounded territory path cache");
      check(b.renderer._boardPaths.size <= 13, "unbounded board path cache");
      report.frames++;
    }
    // Same-revision updates must repaint without callers knowing cache details.
    const snapshot = JSON.parse(JSON.stringify(fixture.snapshot));
    const paint = label => {
      a.renderer._doRender(snapshot, { force: true, skipResize: true });
      b.renderer._doRender(snapshot, { skipResize: true });
      pixelsEqual(a.renderer, b.renderer, `${fixture.name}/${label}`);
    };
    paint("before-mutation");
    snapshot.boardMatrix[0][1] = 1;
    snapshot.edges.BLACK = ["0,0|1,0"];
    snapshot.legalMoves = [[1, 0]];
    paint("same-object-mutated");
    snapshot.territoryPending = true;
    snapshot.renderTerritories = {};
    paint("pending-empty");
    snapshot.renderTerritories.BLACK = { area: 9, displayArea: 9, polygon: [[0, 0], [3, 0], [0, 3]] };
    paint("same-revision-preview");
    for (const change of ["inset", "padding", "theme", "resize", "dpr", "hint"]) {
      const apply = r => {
        if (change === "inset") r.topInset = 41;
        if (change === "padding") r.paddingRatio = .09;
        if (change === "theme") { r.theme.background = "#edf4fe"; r.theme.blueNode = "#104acd"; }
        if (change === "resize" || change === "dpr") {
          r._measureCanvas = () => ({ cssWidth: 481, cssHeight: 399, dpr: change === "dpr" ? 1.5 : dimensions[2] });
          r.resize();
        }
        if (change === "hint") { r.hintPoint = [1, 0]; r._hintPulsePhase = .25; }
      };
      apply(a.renderer); apply(b.renderer);
      // Old callers needed explicit invalidation for these settings changes.
      a.renderer.invalidate();
      if (change === "hint") b.renderer.invalidate();
      paint(change);
    }
  } finally {
    a.destroy(); b.destroy();
    check(b.renderer._renderCaches.size === 0 && b.renderer._territoryPaths.size === 0 && b.renderer._boardPaths.size === 0, "destroy retained geometry");
    check(!b.wrapper.children.length || b.wrapper.children.length === 1, "destroy leaked DOM layers");
  }
  await frame();
}

function benchmark(fixture) {
  const a = makeRenderer(BaselineRenderer, 960, 720, 2, false, false);
  const b = makeRenderer(Renderer, 960, 720, 2, false, false);
  const snapshots = renderScenarios(fixture.snapshot).filter(x => x.name.startsWith("preview-")).map(x => x.snapshot);
  const values = { baseline: [], optimized: [], submitBaseline: [], submitOptimized: [], unchangedBaseline: [], unchangedOptimized: [] };
  try {
    for (let i = 0; i < 56; i++) {
      const snapshot = snapshots[i % snapshots.length];
      const pairs = i % 2 ? [["optimized", b], ["baseline", a]] : [["baseline", a], ["optimized", b]];
      for (const [name, item] of pairs) {
        const start = performance.now();
        item.renderer._doRender(snapshot, { force: true, skipResize: true });
        const submitted = performance.now() - start;
        item.renderer.ctx.getImageData(0, 0, 1, 1);
        if (i >= 8) {
          values[name].push(performance.now() - start);
          values[name === "baseline" ? "submitBaseline" : "submitOptimized"].push(submitted);
        }
        const repeatStart = performance.now();
        for (let j = 0; j < 10; j++) item.renderer._doRender(snapshot, { skipResize: true });
        if (i >= 8) values[name === "baseline" ? "unchangedBaseline" : "unchangedOptimized"].push((performance.now() - repeatStart) / 10);
      }
    }
  } finally { a.destroy(); b.destroy(); }
  return { name: fixture.name, samples: 48, previewPaintIncludesRasterReadback: true,
    readFrequently: false,
    previewPaintP50Ms: { baseline: round(median(values.baseline)), optimized: round(median(values.optimized)) },
    commandSubmitP50Ms: { baseline: round(median(values.submitBaseline)), optimized: round(median(values.submitOptimized)) },
    unchangedRefreshP50Ms: { baseline: round(median(values.unchangedBaseline)), optimized: round(median(values.unchangedOptimized)) } };
}

function verifyTransitions(fixtures) {
  const a = makeRenderer(BaselineRenderer, 390, 340, 2);
  const b = makeRenderer(Renderer, 390, 340, 2);
  try {
    for (const fixture of [...fixtures, ...fixtures.toReversed()]) {
      a.renderer._doRender(fixture.snapshot, { force: true, skipResize: true });
      b.renderer._doRender(fixture.snapshot, { skipResize: true });
      pixelsEqual(a.renderer, b.renderer, `same-renderer-new-game/${fixture.name}`);
      check(b.renderer._renderCaches.size <= 9, "game switching grew the geometry cache");
    }
    report.gameSwitches = fixtures.length * 2;
  } finally { a.destroy(); b.destroy(); }
}

ui.run.onclick = async () => {
  ui.run.disabled = true;
  report = { status: "RUNNING", scope: "local browser Canvas; no game rules or Worker performance claim", userAgent: navigator.userAgent, frames: 0, layerPixelComparisons: 0, cases: [] };
  try {
    const fixtures = await (await fetch("./.test-tmp/web-render-r2/snapshots.json")).json();
    const quick = new URL(location.href).searchParams.has("quick");
    const chosen = quick ? fixtures.slice(-1) : fixtures;
    for (const fixture of chosen) {
      for (const dimensions of quick ? [[390, 340, 2]] : [[390, 340, 1], [390, 340, 2], [960, 720, 1], [960, 720, 2]]) {
        publish(`${fixture.name} · ${dimensions.join("×")} 逐像素比较`);
        await frame(); await verifyCase(fixture, dimensions);
      }
      publish(`${fixture.name} · 同条件交替计时`); await frame();
      report.cases.push(benchmark(fixture));
    }
    verifyTransitions(chosen);
    for (const Type of [BaselineRenderer, Renderer]) {
      const item = makeRenderer(Type, 390, 340, 2, true);
      item.renderer._doRender(chosen.at(-1).snapshot, { force: true, skipResize: true });
    }
    report.status = "PASS";
    publish("通过：各Canvas层逐像素一致、缓存失效与销毁检查完成");
  } catch (error) { report.status = "FAIL"; report.error = error.stack ?? String(error); publish(error.message); ui.run.disabled = false; }
};
