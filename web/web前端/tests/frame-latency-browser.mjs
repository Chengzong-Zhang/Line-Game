import Current from "../GameEngine.js?v=20261021-frame-latency2";
import Reference from "./.test-tmp/frame-latency/GameEngine.mjs";
import GameController from "../GameController.js?v=20261021-frame-latency2";
import { FRAME_CASES, median } from "./frame-latency-fixtures.mjs";

const ui = Object.fromEntries(["run", "status", "canvas", "report", "rows"].map(id => [id, document.getElementById(id)]));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (value, message) => { if (!value) throw new Error(message); };
const equal = (actual, expected, label) => check(JSON.stringify(actual) === JSON.stringify(expected), label);
const frame = () => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
const report = { status: "RUNNING", scope: "click handler to Canvas and exact territory, real module Workers",
  userAgent: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency, cases: [] };
function publish(message) { ui.status.textContent = message; ui.report.textContent = JSON.stringify(report, null, 2); }
function fixture(spec) {
  const worker = new Worker(new URL("./frame-latency-fixture-worker.mjs", import.meta.url), { type: "module" });
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { worker.terminate(); reject(new Error("fixture timeout")); }, 60000);
    worker.onmessage = ({ data }) => { clearTimeout(timeout); worker.terminate(); data.error ? reject(new Error(data.error)) : resolve(data); };
    worker.onerror = event => { clearTimeout(timeout); worker.terminate(); reject(new Error(event.message)); };
    worker.postMessage(spec);
  });
}

ui.run.onclick = async () => {
  ui.run.disabled = true;
  let controller;
  try {
    const specs = new URLSearchParams(location.search).has("quick") ? FRAME_CASES.slice(-1) : FRAME_CASES;
    for (const spec of specs) {
      publish(`准备 ${spec.name} 的相同局面（后台线程）`);
      const prepared = await fixture(spec);
      const row = { name: spec.name, fromTurn: prepared.state.turnCount, methods: {} };
      for (const [name, Engine] of [["baseline", Reference], ["optimized", Current]]) {
        publish(`${spec.name} / ${name}：实际点击 ${prepared.steps.length} 步`);
        let received = null, probe = null, workersCreated = 0, stalePaints = 0;
        controller = new GameController(ui.canvas, { engine: { ...spec, rulesVersion: "territory-v2" },
          onStateChange: state => { received = state; },
          createTerritoryWorker: () => { workersCreated++; return new Worker(new URL("../TerritoryWorker.js?v=20261021-frame-latency2", import.meta.url), { type: "module" }); } });
        controller.engine = new Engine({ ...spec, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
        controller.engine._restoreReplayState(prepared.state);
        const draw = controller.renderer._doRender.bind(controller.renderer);
        controller.renderer._doRender = (snapshot, options) => {
          if (snapshot.positionRevision !== controller.engine.positionRevision) stalePaints++;
          const start = performance.now(); draw(snapshot, options);
          if (!probe || snapshot.positionRevision !== probe.revision) return;
          probe.paintMs += performance.now() - start;
          probe.boardDrawMs ??= performance.now() - probe.start;
          const visible = snapshot.territoryPending ? snapshot.renderTerritories : snapshot.territories;
          if (Object.values(visible ?? {}).some(t => t.polygon?.length)) probe.firstTerritoryMs ??= performance.now() - probe.start;
          if (!snapshot.territoryPending) probe.fullTerritoryMs ??= performance.now() - probe.start;
        };
        controller.init(); await frame();
        const engine = controller.engine;
        const instrumentation = {};
        for (const key of ["getSnapshot", "getLegalMoves", "playMove"]) {
          const original = engine[key]; instrumentation[key] = { count: 0, ms: 0 };
          engine[key] = function (...args) {
            const start = performance.now();
            try { return original.apply(this, args); }
            finally { instrumentation[key].count++; instrumentation[key].ms += performance.now() - start; }
          };
        }
        const samples = [];
        for (const step of prepared.steps) {
          for (const item of Object.values(instrumentation)) { item.count = 0; item.ms = 0; }
          const point = controller.renderer.getPointPixelCoordinates(step.point);
          const rect = ui.canvas.getBoundingClientRect(), layout = controller.renderer.layout;
          probe = { revision: engine.positionRevision + 1, start: performance.now(), paintMs: 0 };
          ui.canvas.dispatchEvent(new MouseEvent("click", { bubbles: true,
            clientX: rect.left + point.x * rect.width / layout.cssWidth,
            clientY: rect.top + point.y * rect.height / layout.cssHeight }));
          probe.inputMainMs = performance.now() - probe.start;
          check(engine.positionRevision === probe.revision, "click did not apply exactly one move");
          equal(received.snapshot, step.pending, "pending snapshot differs from frozen rule engine");
          await frame(); probe.nextFrameMs = performance.now() - probe.start;
          while (engine.hasPendingTerritoryUpdate() && performance.now() - probe.start < 60000) await sleep(10);
          check(!engine.hasPendingTerritoryUpdate(), "territory did not settle"); await frame();
          equal(received.snapshot, step.settled, "final snapshot/score/legal moves differ");
          check(probe.fullTerritoryMs !== undefined, "exact territory did not paint");
          const { start, ...sample } = probe;
          samples.push({ ...sample, calls: structuredClone(instrumentation) });
          probe = null;
          await sleep(25);
        }
        check(stalePaints === 0, "painted stale state");
        row.methods[name] = { samples, median: Object.fromEntries([
          "inputMainMs", "nextFrameMs", "boardDrawMs", "firstTerritoryMs", "fullTerritoryMs", "paintMs",
        ].map(key => [key, median(samples.map(s => s[key] ?? 0))])), workersCreated, stalePaints, exactSnapshots: true };
        const values = row.methods[name].median;
        const tr = document.createElement("tr");
        for (const text of [spec.name, name, values.inputMainMs.toFixed(1), values.nextFrameMs.toFixed(1), values.fullTerritoryMs.toFixed(1)]) {
          const td = document.createElement("td"); td.textContent = text; tr.append(td);
        }
        ui.rows.append(tr);
        controller.destroy(); controller = null;
      }
      report.cases.push(row); publish(`${spec.name} 已通过`);
    }
    report.status = "PASS"; publish("通过：点击、显示、合法落点、领土、比分与原版一致");
  } catch (error) {
    controller?.destroy(); report.status = "FAIL"; report.error = error.stack ?? String(error);
    publish(`失败：${error.message}`); ui.run.disabled = false;
  }
};
