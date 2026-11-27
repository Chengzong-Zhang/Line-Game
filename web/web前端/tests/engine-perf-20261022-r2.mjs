import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { pathToFileURL, fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { FRAME_CASES, makeFrameFixture, median } from "./frame-latency-fixtures.mjs";

const repo = new URL("../../../", import.meta.url);
const baselineUrl = new URL("local_artifacts/parallel-performance-20261022-r2/baseline/web/GameEngine.js", repo);
const currentUrl = new URL("../GameEngine.js", import.meta.url);
const evidenceUrl = new URL("docs/verification/parallel-performance-20261022-r2/engine/", repo);
const rawUrl = new URL("local_artifacts/parallel-performance-20261022-r2/engine/", repo);
const sha = value => createHash("sha256").update(value).digest("hex");
const load = async url => {
  const source = await readFile(url, "utf8");
  const module = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
  return { Engine: module.default, sha256: sha(source), source };
};

if (!isMainThread) {
  const { Engine } = await load(workerData.variant === "baseline" ? baselineUrl : currentUrl);
  const { gridSize, playerCount, plies } = workerData.spec;
  const engine = new Engine({ gridSize, playerCount, startPlayer: "BLACK", rulesVersion: "territory-v2", deferTerritoryUpdates: true });
  const actions = [];
  engine._isReplayingBatch = true;
  for (let turn = 0; turn < plies && !engine.gameOver; turn++) {
    parentPort.postMessage({ stage: "legal", turn, actions });
    const legal = engine.getLegalMoves();
    const point = legal.length ? legal[(turn * 13 + gridSize + playerCount) % legal.length].point : null;
    const result = point ? engine.playMove(point) : engine.skipTurn();
    assert.equal(result.success, true);
    actions.push(point ? [...point] : null);
    parentPort.postMessage({ stage: "applied", turn: engine.turnCount, actions });
  }
  engine._isReplayingBatch = false;
  parentPort.postMessage({ stage: "territory", turn: engine.turnCount, actions });
  const start = performance.now();
  const territories = {};
  for (const player of engine.activePlayers) {
    parentPort.postMessage({ stage: "player", player, turn: engine.turnCount, actions });
    territories[player] = engine._computeTerritory(player);
  }
  const territoryMs = performance.now() - start;
  parentPort.postMessage({ stage: "complete", turn: engine.turnCount, actions, territories, territoryMs, stateHash: engine._computeStateHash(engine.currentPlayer) });
} else {
  await mkdir(evidenceUrl, { recursive: true });
  await mkdir(rawUrl, { recursive: true });
  const baseline = await load(baselineUrl), current = await load(currentUrl);
  assert.equal(baseline.sha256, "1545a4678e488057d70b5b3f038a42c9393b17b125afb2e45f769acd45d85b5c");
  const report = { scope: "Exact engine computation only", hashes: { baseline: baseline.sha256, current: current.sha256 }, cases: [] };
  if (process.argv.includes("--verify")) {
    // Adapt the frozen round-one differential; its original evidence and
    // implementation are left untouched.
    const oldUrl = new URL("./engine-perf-20261022.mjs", import.meta.url);
    let source = await readFile(oldUrl, "utf8");
    assert.equal(sha(source), "2e0c61c4013193bd8b5d21724e7c6563d9324924c36b3ec3f00b74683c48923f");
    source = source.replace('"../GameEngine.js"', JSON.stringify(currentUrl.href))
      .replace('"./frame-latency-fixtures.mjs"', JSON.stringify(new URL("./frame-latency-fixtures.mjs", import.meta.url).href))
      .replace('new URL("../../../local_artifacts/parallel-performance-20261022/baseline/web/GameEngine.js", import.meta.url)', `new URL(${JSON.stringify(baselineUrl.href)})`)
      .replace('new URL("../GameEngine.js", import.meta.url)', `new URL(${JSON.stringify(currentUrl.href)})`)
      .replace('new URL("../../../docs/verification/parallel-performance-20261022/engine/", import.meta.url)', `new URL(${JSON.stringify(evidenceUrl.href)})`);
    await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
  } else if (process.argv.includes("--complex")) {
    const recipes = process.argv.includes("--largest-only") ? [[15, 6, 72]] : [[7, 2, 20], [15, 3, 36], [9, 6, 48], [15, 6, 72]];
    const limitMs = 20000;
    for (const [gridSize, playerCount, plies] of recipes) {
      const spec = { gridSize, playerCount, plies, name: `${playerCount >= 4 ? "hexagon" : "triangle"}-${gridSize}-${playerCount}-${plies}` };
      const row = { spec, limitMs, variants: {} };
      for (const variant of (process.argv.includes("--current-only") ? ["current"] : ["baseline", "current"])) {
        const state = await new Promise((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url), { workerData: { spec, variant } });
          let last = { stage: "startup", turn: 0 }, finished = false, timingOut = false;
          const finish = result => { if (!finished) { finished = true; clearTimeout(timer); resolve(result); } };
          const timer = setTimeout(async () => { timingOut = true; await worker.terminate(); finish({ ...last, status: "TIMEOUT" }); }, limitMs);
          worker.on("message", message => {
            last = message;
            if (message.stage === "complete") finish({ ...message, status: "PASS" });
          });
          worker.on("error", error => { clearTimeout(timer); reject(error); });
          worker.on("exit", code => { if (code && !finished && !timingOut) { clearTimeout(timer); reject(new Error(`Worker exited ${code}`)); } });
        });
        await writeFile(new URL(`${spec.name}-${variant}.json`, rawUrl), JSON.stringify(state, null, 2) + "\n");
        row.variants[variant] = { status: state.status, stage: state.stage, player: state.player, turn: state.turn,
          territoryMs: state.territoryMs, actionsSha256: sha(JSON.stringify(state.actions)), resultSha256: state.territories ? sha(JSON.stringify(state.territories)) : null };
        if (variant === "baseline") row.reference = state;
        else if (row.reference?.stage === "complete" && state.stage === "complete") {
          assert.deepEqual(state.actions, row.reference.actions);
          assert.deepEqual(state.territories, row.reference.territories);
          assert.equal(state.stateHash, row.reference.stateHash);
          row.exactResultMatched = true;
        }
        console.log(JSON.stringify({ case: spec.name, variant, ...row.variants[variant] }));
      }
      delete row.reference;
      report.cases.push(row);
      const labelIndex = process.argv.indexOf("--label");
      const label = labelIndex >= 0 ? process.argv[labelIndex + 1] : "initial";
      assert.match(label, /^[a-z0-9-]+$/);
      await writeFile(new URL(`complex-${label}.json`, evidenceUrl), JSON.stringify(report, null, 2) + "\n");
    }
  } else if (process.argv.includes("--benchmark")) {
    for (const spec of FRAME_CASES) {
      const reference = makeFrameFixture(baseline.Engine, spec);
      const candidate = new current.Engine({ ...spec, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
      candidate._restoreReplayState(reference._captureReplayState());
      const expected = reference.activePlayers.map(p => reference._computeTerritory(p));
      const times = { baseline: [], current: [] };
      for (let round = 0; round < 11; round++) {
        for (const variant of (round % 2 ? ["current", "baseline"] : ["baseline", "current"])) {
          const engine = variant === "baseline" ? reference : candidate;
          const start = performance.now();
          const territories = engine.activePlayers.map(p => engine._computeTerritory(p));
          const ms = performance.now() - start;
          assert.deepEqual(territories, expected);
          if (round >= 2) times[variant].push(ms);
        }
      }
      const row = { name: spec.name, baselineMedianMs: median(times.baseline), currentMedianMs: median(times.current), times };
      report.cases.push(row); console.log(JSON.stringify(row));
    }
    await writeFile(new URL("benchmark.json", evidenceUrl), JSON.stringify(report, null, 2) + "\n");
  } else throw new Error("Choose --verify, --complex or --benchmark");
}
