import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";
import os from "node:os";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { FRAME_CASES, makeFrameFixture, median } from "./frame-latency-fixtures.mjs";

const root = new URL("../../../", import.meta.url);
const baselineUrl = new URL("local_artifacts/territory-performance-20261022-r3/baseline/web/GameEngine.js", root);
const sha = value => createHash("sha256").update(value).digest("hex");
const option = (name, fallback) => { const i = process.argv.indexOf(name); return i < 0 ? fallback : process.argv[i + 1]; };
const candidateUrl = pathToFileURL(path.resolve(option("--candidate", "web/web前端/GameEngine.js")));
const label = option("--label", "integrated");
assert.match(label, /^[a-z0-9-]+$/);
const evidenceUrl = new URL(`docs/verification/territory-performance-20261022-r3/${label}/`, root);
const rawUrl = new URL(`local_artifacts/territory-performance-20261022-r3/${label}/`, root);
const load = async url => {
  const source = await readFile(new URL(url), "utf8");
  const module = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
  return { Engine: module.default, sha256: sha(source) };
};

if (!isMainThread) {
  const { Engine } = await load(workerData.url);
  parentPort.on("message", data => {
   try {
    const engine = new Engine(data.settings);
    engine._restoreReplayState(data.state);
    // Each cold sample owns a fresh engine, so dependency-result reuse cannot
    // masquerade as faster cold exact calculation.
    const start = performance.now();
    const territories = engine.activePlayers.map(player => engine._computeTerritory(player));
    const coldMs = performance.now() - start;
    let repeatMs = null;
    if (data.repeat) {
      const repeatStart = performance.now();
      const repeated = engine.activePlayers.map(player => engine._computeTerritory(player));
      repeatMs = performance.now() - repeatStart;
      assert.deepEqual(repeated, territories);
    }
    parentPort.postMessage({ status: "PASS", territories, coldMs, repeatMs,
      stateHash: engine._computeStateHash(engine.currentPlayer) });
   } catch (error) { parentPort.postMessage({ status: "FAIL", error: error.stack || String(error) }); }
  });
} else {
  await mkdir(evidenceUrl, { recursive: true }); await mkdir(rawUrl, { recursive: true });
  const baseline = await load(baselineUrl), current = await load(candidateUrl);
  assert.equal(baseline.sha256, "b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0");
  if (process.argv.includes("--verify")) {
    const oldUrl = new URL("./engine-perf-20261022.mjs", import.meta.url);
    let source = await readFile(oldUrl, "utf8");
    assert.equal(sha(source), "2e0c61c4013193bd8b5d21724e7c6563d9324924c36b3ec3f00b74683c48923f");
    source = source.replace('"../GameEngine.js"', JSON.stringify(candidateUrl.href))
      .replace('"./frame-latency-fixtures.mjs"', JSON.stringify(new URL("./frame-latency-fixtures.mjs", import.meta.url).href))
      .replace('new URL("../../../local_artifacts/parallel-performance-20261022/baseline/web/GameEngine.js", import.meta.url)', `new URL(${JSON.stringify(baselineUrl.href)})`)
      .replace('new URL("../GameEngine.js", import.meta.url)', `new URL(${JSON.stringify(candidateUrl.href)})`)
      .replace('new URL("../../../docs/verification/parallel-performance-20261022/engine/", import.meta.url)', `new URL(${JSON.stringify(evidenceUrl.href)})`);
    await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
  } else {
    assert.ok(process.argv.includes("--benchmark") || process.argv.includes("--complex"), "Choose --verify, --benchmark or --complex");
    const complex = process.argv.includes("--complex");
    const samples = Number(option("--samples", complex ? "1" : "5"));
    const warmups = Number(option("--warmups", complex ? "0" : "2"));
    assert.ok(Number.isInteger(samples) && samples >= 1 && samples <= 20);
    assert.ok(Number.isInteger(warmups) && warmups >= 0 && warmups <= 3);
    const specs = (complex ? [{ name: "dispersed-hexagon-15-six", gridSize: 15, playerCount: 6, plies: 72 }] : FRAME_CASES)
      .filter(spec => !option("--case", null) || spec.name === option("--case", null));
    assert.ok(specs.length, "No matching case");
    const report = { status: "RUNNING", scope: "Exact Node computation; cold fresh engines separate from optional identical-repeat query. No browser/device display claim.",
      hashes: { baseline: baseline.sha256, current: current.sha256 }, samples, warmups,
      environment: { node: process.version, platform: process.platform, arch: process.arch, cpu: os.cpus()[0]?.model },
      runtimeWarmup: "One long-lived Node Worker per variant; sequential alternating samples; every sample constructs a new Engine and restores the same state, retaining no previous per-engine dependency cache.", cases: [] };
    const createRunner = url => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { url } });
      let pending = null;
      const finish = (error, result) => { if (!pending) return; const p = pending; pending = null; clearTimeout(p.timer); error ? p.reject(error) : p.resolve(result); };
      worker.on("message", result => finish(result.status === "PASS" ? null : Error(result.error), result));
      worker.on("error", error => finish(error));
      worker.on("exit", code => finish(Error(`Worker exited before responding: ${code}`)));
      return {
        run: data => new Promise((resolve, reject) => {
          assert.equal(pending, null);
          const timer = setTimeout(() => { finish(Error("Sample exceeded 60 seconds")); worker.terminate(); }, 60000);
          pending = { resolve, reject, timer }; worker.postMessage(data);
        }),
        close: () => worker.terminate(),
      };
    };
    const runners = { baseline: createRunner(baselineUrl.href), current: createRunner(candidateUrl.href) };
    try {
    for (const spec of specs) {
      const settings = { ...spec, rulesVersion: "territory-v2", deferTerritoryUpdates: true };
      let fixture;
      if (!complex) fixture = makeFrameFixture(baseline.Engine, spec);
      else {
        fixture = new baseline.Engine(settings); fixture._isReplayingBatch = true;
        for (let turn = 0; turn < spec.plies && !fixture.gameOver; turn++) {
          const legal = fixture.getLegalMoves();
          const point = legal.length ? legal[(turn * 13 + spec.gridSize + spec.playerCount) % legal.length].point : null;
          assert.equal((point ? fixture.playMove(point) : fixture.skipTurn()).success, true);
        }
        fixture._isReplayingBatch = false;
      }
      const state = fixture._captureReplayState(), times = { baseline: [], current: [] };
      const expectedStateHash = fixture._computeStateHash(fixture.currentPlayer);
      let expected;
      for (let round = -warmups; round < samples; round++) {
        for (const variant of (round + warmups) % 2 ? ["current", "baseline"] : ["baseline", "current"]) {
          const result = await runners[variant].run({ settings, state, repeat: process.argv.includes("--repeat") });
          if (!expected) expected = result.territories;
          assert.deepEqual(result.territories, expected, `${spec.name}/${variant}/round ${round}: complete ordered territory mismatch`);
          assert.equal(result.stateHash, expectedStateHash);
          if (round >= 0) times[variant].push({ coldMs: result.coldMs, repeatMs: result.repeatMs });
          console.log(JSON.stringify({ case: spec.name, variant, warmup: round < 0, round: round + 1, coldMs: result.coldMs, repeatMs: result.repeatMs, exact: true }));
        }
      }
      const row = { name: spec.name, exact: true, resultSha256: sha(JSON.stringify(expected)), times,
        baselineMedianMs: median(times.baseline.map(t => t.coldMs)), currentMedianMs: median(times.current.map(t => t.coldMs)) };
      report.cases.push(row);
      await writeFile(new URL(`${spec.name}-territories.json`, rawUrl), JSON.stringify(expected) + "\n");
      await writeFile(new URL(complex ? "complex.json" : "benchmark.json", evidenceUrl), JSON.stringify(report, null, 2) + "\n");
    }
    report.status = "PASS";
    await writeFile(new URL(complex ? "complex.json" : "benchmark.json", evidenceUrl), JSON.stringify(report, null, 2) + "\n");
    } finally { await Promise.all(Object.values(runners).map(r => r.close())); }
  }
}
