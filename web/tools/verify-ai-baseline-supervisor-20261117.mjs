import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile, readFile, readdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { spawn } from "node:child_process";
const root = process.cwd(),
  base = resolve("working/tmp/high-level-ai-20261117/arena");
await mkdir(base, { recursive: true });
const run = await mkdtemp(join(base, "arena-kill-"));
const cfg = resolve(run, "config.json"),
  jobPath = resolve(run, "job.json");
const config = {
  schema: "lifeline-baseline-arena-v1",
  settings: {
    gridSize: 11,
    playerCount: 2,
    boardShape: "triangle",
    rulesVersion: "territory-v3",
    rootMode: "classic",
    deferTerritoryUpdates: true,
  },
  fixture: true,
  fixtureDelayMs: 700,
  profiles: [
    { strategy: "greedy", timeLimitMs: 100 },
    { strategy: "minimax", depth: 2, timeLimitMs: 100 },
  ],
  timeoutMs: 100,
  maxPlies: 8,
};
await writeFile(cfg, JSON.stringify(config));
const supervisor = resolve("web/tools/supervise-ai-experiment-20261117.mjs"),
  arena = resolve("web/tools/run-ai-baseline-arena-20261117.mjs");
const { sources } = await import("./run-ai-baseline-arena-20261117.mjs");
const source = [supervisor, cfg, ...Object.keys(await sources())];
const job = {
  schema: "lifeline-supervised-job-v1",
  run_root: run,
  cwd: root,
  command: [
    process.execPath,
    arena,
    "--run-root",
    run,
    "--config",
    cfg,
    "--fixture",
  ],
  identity_files: source,
  max_wall_seconds: 18,
  worker_wall_seconds: 12,
  max_restarts: 3,
  max_no_progress_exits: 3,
  poll_ms: 50,
  stop_grace_seconds: 1,
};
await writeFile(jobPath, JSON.stringify(job));
await writeFile(resolve(run, "orphan.tmp"), "incomplete");
const child = spawn(process.execPath, [supervisor, "--job", jobPath], {
  cwd: root,
  windowsHide: true,
});
let output = "";
child.stdout.on("data", (x) => (output += x));
child.stderr.on("data", (x) => (output += x));
const timeout = setTimeout(() => {
  child.kill("SIGKILL");
}, 23000);
const done = new Promise((ok, fail) => {
  child.once("error", fail);
  child.once("close", (code) => {
    clearTimeout(timeout);
    ok(code);
  });
});
const read = async (p) => JSON.parse(await readFile(resolve(run, p), "utf8"));
let before, state;
const deadline = Date.now() + 15000;
while (Date.now() < deadline) {
  try {
    before = await read("checkpoint.json");
    state = await read("supervisor-state.json");
    if (before.units >= 1 && state.worker_pid) break;
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  await new Promise((r) => setTimeout(r, 25));
}
assert.ok(
  before?.units >= 1 && state?.worker_pid,
  "worker made durable progress",
);
const first = before.games[0].actions[0];
process.kill(state.worker_pid, "SIGKILL");
const code = await done;
assert.equal(code, 0, output);
const cp = await read("checkpoint.json"),
  progress = await read("progress.json"),
  after = await read("supervisor-state.json");
assert.equal(progress.status, "COMPLETE");
assert.equal(progress.completed_games, 2);
assert.ok(after.attempts >= 2);
assert.deepEqual(cp.games[0].actions[0], first);
assert.equal(cp.units, 6);
assert.ok(
  (await readdir(run)).some((x) => x.startsWith("orphan.tmp.interrupted-")),
);
console.log(
  JSON.stringify({
    status: "PASS",
    scope:
      "real arena with deterministic fixture; kill worker after durable action; automatic supervisor recovery and orphan temp quarantine",
    attempts: after.attempts,
    run,
  }),
);
