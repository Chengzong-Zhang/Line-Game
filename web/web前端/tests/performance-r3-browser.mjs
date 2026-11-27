import CurrentController from "../GameController.js?v=20261022-performance-r3";
import BaselineController from "./.test-tmp/performance-r3/baseline/GameController.js";
import { FRAME_CASES, median } from "./frame-latency-fixtures.mjs";

const ui = Object.fromEntries(["run", "status", "canvas", "report"].map(id => [id, document.getElementById(id)]));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const frame = () => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
const check = (value, message) => { if (!value) throw Error(message); };
const equal = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message);
const round = value => Math.round(value * 100) / 100;
let report;
function publish(message) { ui.status.textContent = message; ui.report.textContent = JSON.stringify(report, null, 2); }
function fixture(spec) {
  const worker = new Worker(new URL("./performance-r3-fixture-worker.mjs", import.meta.url), { type: "module" });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { worker.terminate(); reject(Error(`Baseline fixture preparation timeout: ${spec.name}`)); }, 30000);
    const done = () => { clearTimeout(timer); worker.terminate(); };
    worker.onmessage = ({ data }) => { done(); data.error ? reject(Error(data.error)) : resolve(data); };
    worker.onerror = event => { done(); reject(Error(event.message)); };
    worker.postMessage(spec);
  });
}
async function runVariant(spec, prepared, variant) {
  const Type = variant === "baseline" ? BaselineController : CurrentController;
  const workerURL = variant === "baseline" ? "./.test-tmp/performance-r3/baseline/TerritoryWorker.js" : "../TerritoryWorker.js?v=20261022-performance-r3";
  let controller, received, probe, stalePaints = 0, workersCreated = 0;
  try {
    controller = new Type(ui.canvas, { engine: { ...spec, rulesVersion: "territory-v2" },
      onStateChange: state => {
        received = state;
        if (probe && state.snapshot.positionRevision === probe.revision && !state.snapshot.territoryPending) {
          probe.exactReadyMs ??= performance.now() - probe.start;
        }
      },
      createTerritoryWorker: () => { workersCreated++; return new Worker(new URL(workerURL, import.meta.url), { type: "module" }); } });
    controller.engine._restoreReplayState(structuredClone(prepared.state));
    const draw = controller.renderer._doRender.bind(controller.renderer);
    controller.renderer._doRender = (snapshot, options) => {
      if (snapshot.positionRevision !== controller.engine.positionRevision) stalePaints++;
      const start = performance.now(); draw(snapshot, options);
      if (!probe || snapshot.positionRevision !== probe.revision) return;
      probe.drawMs += performance.now() - start;
      probe.boardDrawMs ??= performance.now() - probe.start;
      const territories = snapshot.territoryPending ? snapshot.renderTerritories : snapshot.territories;
      if (Object.values(territories || {}).some(t => t.polygon?.length)) probe.firstTerritoryMs ??= performance.now() - probe.start;
      if (!snapshot.territoryPending) probe.fullTerritoryMs ??= performance.now() - probe.start;
    };
    controller.init(); await frame();
    const samples = [];
    for (const step of prepared.steps) {
      const point = controller.renderer.getPointPixelCoordinates(step.point);
      const rect = ui.canvas.getBoundingClientRect(), layout = controller.renderer.layout;
      probe = { revision: controller.engine.positionRevision + 1, start: performance.now(), drawMs: 0 };
      ui.canvas.dispatchEvent(new MouseEvent("click", { bubbles: true,
        clientX: rect.left + point.x * rect.width / layout.cssWidth,
        clientY: rect.top + point.y * rect.height / layout.cssHeight }));
      probe.inputMainMs = performance.now() - probe.start;
      check(controller.engine.positionRevision === probe.revision, "Click must apply exactly one move");
      equal(received.snapshot, step.pending, "Pending board/legal/history-facing snapshot differs");
      await frame(); probe.nextFrameMs = performance.now() - probe.start;
      while (controller.engine.hasPendingTerritoryUpdate() && performance.now() - probe.start < 30000) await sleep(10);
      check(!controller.engine.hasPendingTerritoryUpdate(), "Exact territory did not settle within 30s");
      await frame(); equal(received.snapshot, step.settled, "Final territory/score/snapshot differs");
      check(probe.fullTerritoryMs !== undefined, "Full exact territory did not render");
      check(probe.exactReadyMs !== undefined, "Exact result readiness was not observed");
      const { start, ...sample } = probe;
      samples.push(Object.fromEntries(Object.entries(sample).map(([key, value]) => [key, round(value)])));
      probe = null;
    }
    check(stalePaints === 0, "An outdated board rendered");
    check(workersCreated <= 3, "Normal moves restarted warm Workers");
    const warm = samples.slice(1);
    return { variant, samples, workersCreated, stalePaints, exactSnapshots: true,
      coldFirst: samples[0], warmMedian: Object.fromEntries(["inputMainMs", "exactReadyMs", "nextFrameMs", "boardDrawMs", "firstTerritoryMs", "fullTerritoryMs", "drawMs"].map(key => [key, round(median(warm.map(s => s[key] || 0)))])) };
  } finally { controller?.destroy(); }
}
ui.run.onclick = async () => {
  ui.run.disabled = true;
  report = { status: "RUNNING", scope: "Programmatically dispatched Canvas DOM click events, default Canvas backend, real module Workers, complete frozen baseline versus current pipeline; diagnostic small sample, not physical touch input",
    userAgent: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency,
    visibilityAtStart: document.visibilityState,
    timingScope: "exactReadyMs measures the state callback before animation-frame drawing; it is not screen latency. Display timings require a foreground scheduling window.", cases: [] };
  try {
    const specs = new URL(location.href).searchParams.has("quick") ? FRAME_CASES.slice(-1) : FRAME_CASES;
    for (const spec of specs) {
      publish(`准备本轮前固定局面：${spec.name}`);
      const prepared = await fixture(spec), result = { name: spec.name, fromTurn: prepared.state.turnCount, rounds: [] };
      for (let index = 0; index < 2; index++) {
        const order = index ? ["optimized", "baseline"] : ["baseline", "optimized"];
        for (const variant of order) {
          publish(`${spec.name} / ${variant} / 第 ${index + 1} 轮`); await frame();
          result.rounds.push({ round: index + 1, ...await runVariant(spec, prepared, variant) });
        }
      }
      report.cases.push(result);
    }
    report.visibilityAtEnd = document.visibilityState;
    const samples = report.cases.flatMap(c => c.rounds.flatMap(r => r.samples));
    report.displayTimingEligible = report.visibilityAtStart === "visible" && report.visibilityAtEnd === "visible"
      && median(samples.map(s => s.nextFrameMs)) < 100;
    report.displayTimingQualification = report.displayTimingEligible
      ? "No coarse frame-delay signal detected; diagnostic small sample only."
      : "Frame scheduling is delayed in this environment. Use correctness and exact-result readiness only; do not interpret display timing as product performance.";
    report.status = "PASS"; publish("通过：Canvas 点击事件、精确领土与比分一致，无过期画面覆盖");
  } catch (error) { report.status = "FAIL"; report.error = error.stack || String(error); publish(error.message); ui.run.disabled = false; }
};
