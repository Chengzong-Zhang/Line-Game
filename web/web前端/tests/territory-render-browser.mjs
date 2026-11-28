import { serializeEngineState } from "../AIStateProtocol.js?v=20261021-boardshapes1";
import { OneShotTerritoryWorker } from "../TerritoryWorkerSession.js?v=20261020-three1";
import TerritoryWorkerPool from "../TerritoryWorkerPool.js?v=20261021-territory-latency1";
import Renderer from "../Renderer.js?v=20261021-territory-latency1";
import GameController from "../GameController.js?v=20261021-territory-latency1";
import GameEngine from "../GameEngine.js?v=20261021-frame-latency2";
import DirtyTerritoryRenderer from "./territory-dirty-experiment.mjs";
import { RENDER_CASES, makeRenderFixture } from "./territory-render-fixtures.mjs";

const ui = Object.fromEntries(["run", "status", "canvas", "scratch", "rows", "report"].map(id => [id, document.getElementById(id)]));
const renderer = new Renderer(ui.canvas);
const workerURL = new URL("../TerritoryWorker.js?v=20261021-territory-latency1", import.meta.url);
const newWorker = () => new Worker(workerURL, { type: "module" });
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (condition, message) => { if (!condition) throw new Error(message); };
const canonical = (territories, players) => JSON.stringify(players.map(p => territories[p]));
const rounded = n => Math.round(n * 100) / 100;
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const report = { status: "RUNNING", scope: "local browser / actual Canvas and module Workers", cases: [], pixelChecks: 0 };
function publish(detail) { ui.status.textContent = detail; ui.report.textContent = JSON.stringify(report, null, 2); }

async function measure(session, engine) {
  const snapshot = engine.getSnapshot();
  renderer.invalidate();
  renderer.render({ ...snapshot, territoryPending: true, renderTerritories: null }, { force: true });
  await frame();
  return new Promise((resolve, reject) => {
    const start = performance.now();
    let firstPaintMs = null;
    const timeout = setTimeout(() => { session.cancel(); reject(new Error("benchmark exceeded 60 seconds")); }, 60000);
    const paint = response => {
      renderer.render({ ...snapshot, territoryPending: true, renderTerritories: response.territories }, { force: true });
      if (firstPaintMs === null && Object.values(response.territories).some(t => t.polygon?.length)) {
        requestAnimationFrame(() => { firstPaintMs ??= performance.now() - start; });
      }
    };
    session.start({ engine, message: { type: "COMPUTE_TERRITORIES", serializedState: serializeEngineState(engine) },
      onProgress: paint,
      onError: error => { clearTimeout(timeout); reject(error); },
      onResult: response => {
        const completeMs = performance.now() - start;
        paint(response);
        requestAnimationFrame(() => {
          clearTimeout(timeout);
          resolve({ territories: response.territories, completeMs, paintMs: performance.now() - start,
            firstPaintMs: firstPaintMs ?? performance.now() - start });
        });
      },
    });
  });
}

function testRenderer(width, height, dpr, options) {
  const wrapper = document.createElement("div");
  Object.assign(wrapper.style, { position: "relative", width: `${width}px`, height: `${height}px` });
  const canvas = document.createElement("canvas"); wrapper.append(canvas); ui.scratch.append(wrapper);
  // Fix the raster backend for byte-exact comparisons; repeated readback can
  // otherwise make Chromium switch individual canvases from GPU to CPU.
  canvas.getContext("2d", { willReadFrequently: true });
  const r = new (options.dirtyExperiment ? DirtyTerritoryRenderer : Renderer)(canvas, options);
  r.resize();
  r._lastMeasuredDpr = dpr;
  for (const [c, context] of [[canvas, r.ctx], [r._staticDomCanvas, r._staticCtx], [r._hintDomCanvas, r._hintCtx]]) {
    c.width = width * dpr; c.height = height * dpr;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  return { r, wrapper };
}

function pixelsEqual(a, b, label, experimental = false) {
  const left = a.ctx.getImageData(0, 0, a.canvas.width, a.canvas.height).data;
  const right = b.ctx.getImageData(0, 0, b.canvas.width, b.canvas.height).data;
  let differences = 0, max = 0;
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) { differences++; max = Math.max(max, Math.abs(left[i] - right[i])); }
  if (experimental) {
    report.dirtyRectangleExperiment ??= { adopted: false, comparisons: 0, mismatches: 0, maximumChannelDifference: 0 };
    report.dirtyRectangleExperiment.comparisons++;
    if (differences) report.dirtyRectangleExperiment.mismatches++;
    report.dirtyRectangleExperiment.maximumChannelDifference = Math.max(report.dirtyRectangleExperiment.maximumChannelDifference, max);
    return;
  }
  check(differences === 0, `${label}: ${differences} pixel channels differ, maximum ${max}`);
  report.pixelChecks++;
}

function verifyV3DiscretePixels() {
  const view = testRenderer(390, 340, 1, {});
  const engine = new GameEngine({ gridSize: 9, playerCount: 2, rulesVersion: "territory-v3" });
  const snapshot = engine.getSnapshot();
  view.r.layout = view.r._computeLayout(snapshot);
  const draw = territory => {
    view.r.ctx.clearRect(0, 0, view.r.canvas.width, view.r.canvas.height);
    view.r._drawTerritories({
      rulesVersion: "territory-v3",
      territoryPending: false,
      territories: { BLACK: { polygon: null, displayArea: territory.area, ...territory } },
    }, view.r.layout);
  };
  const alphaAt = point => {
    const [x, y] = view.r._gridToPixel(point[0], point[1], view.r.layout);
    return view.r.ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data[3];
  };

  try {
    const hole = [3, 2];
    const ring = engine.getAdjacentPositions(hole);
    const safeDonut = engine._computeRawTerritory(ring, [], [], { requireClosedRegion: true });
    draw(safeDonut);
    check(alphaAt(hole) > 0, "native safe donut is not filled");

    const occupiedDonut = engine._computeRawTerritory(ring, [], [hole], { requireClosedRegion: true });
    draw(occupiedDonut);
    check(alphaAt(hole) === 0, "enemy-occupied donut is colored");

    const openChain = [[2, 2], [3, 2], [4, 2]];
    const openTerritory = engine._computeRawTerritory(openChain, [], [], { requireClosedRegion: true });
    draw(openTerritory);
    check(openChain.every(point => alphaAt(point) === 0), "open chain has a colored area");

    report.pixelChecks += 3;
    return { actualCanvas: true, safeDonutCenterFilled: true, enemyDonutCenterExcluded: true, openChainUnfilled: true };
  } finally {
    view.r.destroy();
    view.wrapper.remove();
  }
}

function verifyPixels(engine, territories) {
  for (const [width, height, dpr] of [[390, 340, 1], [390, 340, 2], [960, 720, 1], [960, 720, 2]]) {
    const a = testRenderer(width, height, dpr, { cacheTerritoryPaths: false });
    const b = testRenderer(width, height, dpr, {});
    const c = testRenderer(width, height, dpr, { dirtyExperiment: true });
    const snapshot = { ...engine.getSnapshot(), territoryPending: true, renderTerritories: {} };
    const draw = label => {
      a.r._doRender(snapshot, { force: true, skipResize: true });
      b.r._doRender(snapshot, { force: true, skipResize: true });
      c.r._doRender(snapshot, { force: true, skipResize: true });
      pixelsEqual(a.r, b.r, `${label} cached paths`);
      pixelsEqual(a.r, c.r, `${label} dirty rectangle`, true);
    };
    draw("empty");
    for (const player of engine.activePlayers) { snapshot.renderTerritories = { ...snapshot.renderTerritories, [player]: territories[player] }; draw(`add ${player}`); }
    snapshot.territories = territories; snapshot.territoryPending = false; draw("all settled");
    snapshot.territoryPending = true;
    for (const player of engine.activePlayers) { const next = { ...snapshot.renderTerritories }; delete next[player]; snapshot.renderTerritories = next; draw(`remove ${player}`); }
    a.r.destroy(); b.r.destroy(); a.wrapper.remove(); b.wrapper.remove();
    c.r.destroy(); c.wrapper.remove();
  }
}

function benchmarkPaint(engine, territories) {
  const a = testRenderer(960, 720, 2, { cacheTerritoryPaths: false });
  const b = testRenderer(960, 720, 2, {});
  const snapshot = { ...engine.getSnapshot(), territoryPending: true };
  const run = r => {
    const times = [];
    for (let i = 0; i < 40; i++) {
      snapshot.renderTerritories = Object.fromEntries(engine.activePlayers.slice(0, i % (engine.playerCount + 1)).map(p => [p, territories[p]]));
      const start = performance.now();
      r._doRender(snapshot, { force: true, skipResize: true });
      // Include rasterization, not just queued Canvas command submission.
      r.ctx.getImageData(0, 0, 1, 1);
      if (i >= 10) times.push(performance.now() - start);
    }
    return rounded(median(times));
  };
  const result = { fullPaintP50Ms: run(a.r), cachedPathPaintP50Ms: run(b.r), samples: 30 };
  a.r.destroy(); b.r.destroy(); a.wrapper.remove(); b.wrapper.remove();
  return result;
}

async function controllerCheck(engine, expected) {
  const wrapper = document.createElement("div");
  Object.assign(wrapper.style, { position: "relative", width: "390px", height: "340px" });
  const canvas = document.createElement("canvas"); wrapper.append(canvas); ui.scratch.append(wrapper);
  let creations = 0, completes = 0;
  const controller = new GameController(canvas, { createTerritoryWorker: () => { creations++; return newWorker(); } });
  controller.engine = engine;
  controller.init();
  const start = performance.now();
  let settledMs = null;
  controller.setStateChangeListener(state => {
    if (!state.territoryPending) { completes++; settledMs ??= performance.now() - start; }
  });
  const snapshot = engine.getSnapshot();
  for (let i = 0; i < 30; i++) { controller._syncSnapshot(engine.hasPendingTerritoryUpdate() ? snapshot : engine.getSnapshot()); await sleep(20); }
  while (engine.hasPendingTerritoryUpdate() && performance.now() - start < 60000) await sleep(20);
  check(!engine.hasPendingTerritoryUpdate(), "controller never settled");
  check(canonical(engine.cachedTerritories, engine.activePlayers) === expected, "controller scores differ");
  check(creations <= 3, "duplicate refreshes restarted workers");
  const result = { repeatedRefreshes: 30, workersCreated: creations, settledMs: rounded(settledMs), exactScores: true };
  const live = controller._territoryWorkerSession.slots.map(slot => slot.worker);
  controller.destroy(); wrapper.remove();
  check(controller._territoryWorkerSession.slots.length === 0, "destroy leaked workers");
  result.destroyedWorkers = live.length;
  return result;
}

ui.run.onclick = async () => {
  ui.run.disabled = true;
  try {
    report.userAgent = navigator.userAgent;
    report.hardwareConcurrency = navigator.hardwareConcurrency;
    publish("验证 v3 离散领土像素"); await frame();
    report.v3DiscreteTerritory = verifyV3DiscretePixels();
    const quick = new URL(location.href).searchParams.has("quick");
    for (const spec of quick ? RENDER_CASES.slice(0, 1) : RENDER_CASES) {
      publish(`构造 ${spec.name}`); await frame();
      const { engine, actions } = makeRenderFixture(spec);
      const reference = new OneShotTerritoryWorker(newWorker);
      const serial = new TerritoryWorkerPool(newWorker, { size: 1 });
      const parallel = new TerritoryWorkerPool(newWorker, { size: 3 });
      const samples = { original: [], serial: [], parallel: [] };
      let expected, exactTerritories;
      try {
        for (const [name, session] of [["original", reference], ["serial", serial], ["parallel", parallel]]) {
          publish(`${spec.name} · ${name}`);
          for (let i = 0; i < (quick ? 2 : 4); i++) {
            const measured = await measure(session, engine);
            expected ??= canonical(measured.territories, engine.activePlayers);
            check(canonical(measured.territories, engine.activePlayers) === expected, `${spec.name}: ${name} polygon/area drift`);
            exactTerritories = measured.territories;
            if (i > 0) samples[name].push(measured);
          }
        }
      } finally { reference.cancel(); serial.cancel(); parallel.cancel(); }
      const summarize = entries => Object.fromEntries(["completeMs", "paintMs", "firstPaintMs"].map(key => [key, rounded(median(entries.map(row => row[key])))]));
      const row = { name: spec.name, gridSize: engine.gridSize, playerCount: engine.playerCount, plies: actions.length,
        samples: quick ? 1 : 3, original: summarize(samples.original), serial: summarize(samples.serial), parallel: summarize(samples.parallel),
        selected: "parallel",
        exactPolygonAndArea: true, areas: Object.fromEntries(engine.activePlayers.map(p => [p, exactTerritories[p].area])) };
      report.cases.push(row);
      publish(`${spec.name} · 逐像素比较`); await frame();
      verifyPixels(engine, exactTerritories);
      row.paint = benchmarkPaint(engine, exactTerritories);
      if (spec.name === "triangle-15-two") report.controller = await controllerCheck(engine, expected);
      const tr = document.createElement("tr");
      for (const text of [spec.name, row.original.paintMs, row.serial.paintMs, row.parallel.firstPaintMs, row.parallel.paintMs]) {
        const td = document.createElement("td"); td.textContent = typeof text === "number" ? `${text} ms` : text; tr.append(td);
      }
      ui.rows.append(tr); publish(`${spec.name} 通过`); await frame();
    }
    report.status = "PASS";
    publish("通过：真实 Worker、精确多边形／计分、逐像素一致、取消与清理");
  } catch (error) {
    report.status = "FAIL"; report.error = error.stack ?? String(error); publish(`失败：${error.message}`);
    ui.run.disabled = false;
  }
};
