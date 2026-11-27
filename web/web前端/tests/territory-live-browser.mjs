import GameController from "../GameController.js?v=20261021-territory-latency1";
import { serializeEngineState } from "../AIStateProtocol.js?v=20261021-boardshapes1";
import { OneShotTerritoryWorker } from "../TerritoryWorkerSession.js?v=20261020-three1";
import { makeRenderFixture } from "./territory-render-fixtures.mjs";

const ui = Object.fromEntries(["run", "status", "canvas", "report"].map(id => [id, document.getElementById(id)]));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (value, message) => { if (!value) throw new Error(message); };
const factory = () => new Worker(new URL("../TerritoryWorker.js?v=20261021-territory-latency1", import.meta.url), { type: "module" });
const canon = (territories, players) => JSON.stringify(players.map(p => territories[p]));
const settings = { gridSize: 9, playerCount: 6, boardShape: "hexagon", rulesVersion: "territory-v2" };
let controller;
const report = { status: "RUNNING", scope: "real GameController, Canvas and module Workers" };
function publish(text) { ui.status.textContent = text; ui.report.textContent = JSON.stringify(report, null, 2); }
async function exact(engine) {
  const session = new OneShotTerritoryWorker(factory);
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { session.cancel(); reject(new Error("reference timeout")); }, 60000);
    session.start({ engine, message: { type: "COMPUTE_TERRITORIES", serializedState: serializeEngineState(engine) },
      onError: e => { clearTimeout(timeout); reject(e); },
      onResult: r => { clearTimeout(timeout); resolve(canon(r.territories, engine.activePlayers)); } });
  });
}
ui.run.onclick = async () => {
  ui.run.disabled = true;
  try {
    publish("构造可重放的第 48–80 步局面"); await sleep(10);
    const prefix = makeRenderFixture({ ...settings, plies: 48 });
    const final = makeRenderFixture({ ...settings, plies: 80 });
    const prefixExpected = await exact(prefix.engine), finalExpected = await exact(final.engine);
    let creations = 0, paintCount = 0, stalePaints = 0;
    const paintedTerritoryTurns = new Set();
    controller = new GameController(ui.canvas, { engine: settings,
      createTerritoryWorker: () => { creations++; return factory(); } });
    controller.engine = prefix.engine;
    const draw = controller.renderer._doRender.bind(controller.renderer);
    controller.renderer._doRender = (snapshot, options) => {
      if (snapshot.positionRevision !== controller.engine.positionRevision) stalePaints++;
      if (Object.values(snapshot.territoryPending ? snapshot.renderTerritories ?? {} : snapshot.territories)
        .some(t => t.polygon?.length)) paintedTerritoryTurns.add(snapshot.turnCount);
      paintCount++; draw(snapshot, options);
    };
    controller.init(); controller._syncSnapshot(controller.engine.getSnapshot());
    for (const point of final.actions.slice(48)) {
      const result = point ? controller._applyMove(point) : controller.skipTurn();
      check(result.success, "stream action failed");
      publish(`连续落子：第 ${controller.engine.turnCount} 步`);
      await sleep(80);
    }
    const lastMoveAt = performance.now();
    while (controller.engine.hasPendingTerritoryUpdate() && performance.now() - lastMoveAt < 60000) await sleep(20);
    check(!controller.engine.hasPendingTerritoryUpdate(), "latest board did not settle");
    await sleep(30);
    check(canon(controller.engine.cachedTerritories, controller.engine.activePlayers) === finalExpected, "live final score or polygon differs");
    check(stalePaints === 0, "painted a stale position");
    check(paintedTerritoryTurns.size > 1, "territory was absent throughout the live stream");
    check(creations <= 3, "move stream recreated workers");
    report.stream = { moves: 32, fromTurn: 48, toTurn: 80, paintCount, stalePaints,
      turnsWithVisibleTerritory: paintedTerritoryTurns.size, workersCreated: creations,
      finalSettleMs: Math.round(performance.now() - lastMoveAt), exactFinal: true };
    publish("连续落子通过；检查计算中的重开与回退");
    const next = controller.engine.getLegalMoves()[0];
    check(next && controller._applyMove(next.point).success, "reset setup move");
    const oldEngine = controller.engine;
    controller.resetGame();
    await sleep(250);
    check(controller.engine !== oldEngine && controller.engine.turnCount === 0, "reset identity/turn drift");
    check(!controller.engine.hasPendingTerritoryUpdate(), "old job contaminated reset board");
    check(Object.values(controller.engine.cachedTerritories).every(t => !t.polygon && t.area === 0), "old territory after reset");
    report.resetDuringCalculation = true;
    const actions = final.actions.map(point => point ? { type: "player_move", point } : { type: "player_skip" });
    const rewind = controller.restoreMatchState({ settings, actions: actions.slice(0, 48) });
    check(rewind.success, `rewind failed: ${rewind.reason}`);
    check(canon(controller.engine.cachedTerritories, controller.engine.activePlayers) === prefixExpected, "rewind territory mismatch");
    report.rewindExact = true;
    const replay = controller.restoreMatchState({ settings, actions });
    check(replay.success, `replay failed: ${replay.reason}`);
    check(canon(controller.engine.cachedTerritories, controller.engine.activePlayers) === finalExpected, "replay territory mismatch");
    report.replayExact = true;
    await sleep(50);
    controller._cancelTerritoryRefresh();
    check(controller._territoryWorkerSession.slots.length === 0, "workers leaked after reset/replay");
    report.status = "PASS"; publish("通过：连续 32 步、精确领土、无过期覆盖、重开和回退");
  } catch (error) {
    report.status = "FAIL"; report.error = error.stack ?? String(error); publish(`失败：${error.message}`);
    controller?._cancelTerritoryRefresh(); ui.run.disabled = false;
  }
};
