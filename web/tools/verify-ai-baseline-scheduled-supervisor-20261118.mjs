import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { sources } from "./run-ai-baseline-arena-20261117.mjs";

const args = process.argv.slice(2);
if (args.some(arg => !["--real-neural", "--v4"].includes(arg))) throw Error("Unknown option");
const real = args.includes("--real-neural");
const v4 = args.includes("--v4");
const root = process.cwd();
const base = resolve("working/tmp/high-level-ai-20261117/arena");
await mkdir(base, { recursive: true });
const run = await mkdtemp(join(base, real ? "scheduled-real-kill-" : "scheduled-arena-kill-"));
const configPath = resolve(run, "config.json");
const jobPath = resolve(run, "job.json");
const arena = resolve("web/tools/run-ai-baseline-arena-20261117.mjs");
const supervisor = resolve("web/tools/supervise-ai-experiment-20261117.mjs");
const config = {
  schema: v4 ? "lifeline-baseline-arena-v4-protection" : "lifeline-baseline-arena-v3-openings",
  settings: {
    gridSize: 11, playerCount: 2, boardShape: "triangle",
    rulesVersion: "territory-v3", rootMode: "classic", deferTerritoryUpdates: true,
    ...(v4 ? { protectionRule: "duel-first-unprotected-v1" } : {}),
  },
  openings: [{
    id: "a",
    actions: [
      { type: "move", actor: "BLACK", point: [1, 0] },
      { type: "move", actor: "WHITE", point: [9, 0] },
    ],
  }],
  schedule: [
    { id: "opening-a-black-0-white-1", openingId: "a", blackProfileIndex: 0, whiteProfileIndex: 1 },
    { id: "opening-a-black-1-white-0", openingId: "a", blackProfileIndex: 1, whiteProfileIndex: 0 },
  ],
  ...(real ? {} : { fixture: true, fixtureDelayMs: 700 }),
  profiles: [
    real ? { strategy: "model-free", modelId: "dqn-all-sizes-e2000", timeLimitMs: 100 }
      : { strategy: "greedy", timeLimitMs: 100 },
    { strategy: "minimax", depth: 2, timeLimitMs: 100 },
  ],
  timeoutMs: real ? 10000 : 100,
  maxPlies: real ? 4 : 8,
};
await writeFile(configPath, JSON.stringify(config));
const command = [process.execPath, arena, "--run-root", run, "--config", configPath];
if (!real) command.push("--fixture");
const deadline = Date.now() + (real ? 29000 : 18000);
const job = {
  schema: "lifeline-supervised-job-v1",
  run_root: run,
  cwd: root,
  command,
  identity_files: [supervisor, configPath, ...Object.keys(await sources(config))],
  absolute_deadline_epoch_ms: deadline,
  max_wall_seconds: real ? 29 : 18,
  worker_wall_seconds: real ? 27 : 12,
  max_restarts: 3,
  max_no_progress_exits: 3,
  poll_ms: 50,
  stop_grace_seconds: 1,
};
await writeFile(jobPath, JSON.stringify(job));
await writeFile(resolve(run, "orphan.tmp"), "incomplete");
const child = spawn(process.execPath, [supervisor, "--job", jobPath], {
  cwd: root, windowsHide: true,
});
let output = "";
child.stdout.on("data", chunk => { output += chunk; });
child.stderr.on("data", chunk => { output += chunk; });
const done = new Promise((ok, fail) => {
  child.once("error", fail);
  child.once("close", code => ok(code));
});
const timeout = setTimeout(() => {
  void writeFile(resolve(run, "STOP"), "fixture timeout");
}, real ? 31000 : 23000);
const read = async name => JSON.parse(await readFile(resolve(run, name), "utf8"));
try {
  let before;
  let state;
  const waitUntil = Math.min(deadline, Date.now() + 20000);
  while (Date.now() < waitUntil) {
    try {
      before = await read("checkpoint.json");
      state = await read("supervisor-state.json");
      if (before.units >= 1 && state.worker_pid) break;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    await new Promise(doneWaiting => setTimeout(doneWaiting, 25));
  }
  assert.ok(before?.games[0]?.actions?.length && state?.worker_pid,
    "worker must have a durable first action");
  const first = before.games[0].actions[0];
  const opening = before.games[0].opening;
  if (v4) assert.equal(opening.state.protectionRule, "duel-first-unprotected-v1");
  const launch = await read(`worker-${state.active_attempt}.launch.json`);
  assert.equal(launch.worker_pid, state.worker_pid);
  assert.equal(launch.identity, state.identity);
  assert.equal(launch.attempt, state.active_attempt);
  assert.equal(state.deadline_epoch_ms, deadline);
  if (real) {
    assert.equal(first.workerEvidence.request.modelId, "dqn-all-sizes-e2000");
    assert.equal(first.workerEvidence.result.strategy, "model-free");
    if (v4) {
      assert.equal(first.workerEvidence.request.serializedState.protectionRule, "duel-first-unprotected-v1");
      assert.equal(first.workerEvidence.ready.protectionRule, "duel-first-unprotected-v1");
      assert.equal(first.workerEvidence.result.protectionRule, "duel-first-unprotected-v1");
    }
    assert.equal(first.modelSource.selected.id, "dqn-all-sizes-e2000");
  }

  let commandLine;
  if (process.platform === "win32") {
    const script = `$p = Get-CimInstance Win32_Process -Filter 'ProcessId = ${launch.worker_pid}'; if (!$p) { exit 1 }; [Console]::Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($p.CommandLine)))`;
    const query = spawnSync("powershell.exe", [
      "-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand",
      Buffer.from(script, "utf16le").toString("base64"),
    ], { encoding: "utf8", windowsHide: true, timeout: 5000 });
    assert.equal(query.status, 0, query.stderr);
    commandLine = Buffer.from(query.stdout.trim(), "base64").toString("utf8");
  } else {
    commandLine = (await readFile(`/proc/${launch.worker_pid}/cmdline`, "utf8")).replaceAll("\0", " ");
  }
  for (const expected of [arena, run, configPath]) {
    assert.ok(commandLine.toLowerCase().includes(expected.toLowerCase()), `worker command lacks ${expected}`);
  }
  const current = await read("supervisor-state.json");
  assert.equal(current.active_attempt, launch.attempt);
  assert.equal(current.worker_pid, launch.worker_pid);
  process.kill(launch.worker_pid, "SIGKILL");
  const code = await done;
  assert.equal(code, 0, output);

  const checkpoint = await read("checkpoint.json");
  const progress = await read("progress.json");
  const after = await read("supervisor-state.json");
  const workerExit = await read(`worker-${launch.attempt}.exit.json`);
  assert.equal(workerExit.worker_pid, launch.worker_pid);
  assert.ok(workerExit.exit_code !== 0 || workerExit.signal);
  assert.equal(progress.status, "COMPLETE");
  assert.equal(progress.completed_games, 2);
  assert.ok(after.attempts >= 2);
  assert.equal(after.deadline_epoch_ms, deadline);
  assert.deepEqual(checkpoint.games[0].actions[0], first);
  assert.deepEqual(checkpoint.games[0].opening, opening);
  assert.deepEqual(checkpoint.games.map(game => game.id), config.schedule.map(item => item.id));
  assert.equal(checkpoint.games[0].opening.stateHash, checkpoint.games[1].opening.stateHash);
  assert.ok(checkpoint.games.every(game => ["terminal", "truncated"].includes(game.result.status)));
  const actionCount = checkpoint.games.reduce((total, game) => total + game.actions.length, 0);
  assert.equal(checkpoint.units, actionCount + 2);
  assert.ok((await readdir(run)).some(name => name.startsWith("orphan.tmp.interrupted-")));
  console.log(JSON.stringify({
    status: "PASS", run, real, v4, attempts: after.attempts, actionCount,
    results: checkpoint.games.map(game => game.result.status),
    scope: "scheduled prefix, durable action, identified worker kill, automatic recovery and fixed deadline; not a strength comparison",
  }));
} finally {
  clearTimeout(timeout);
  if (child.exitCode === null && child.signalCode === null) {
    await writeFile(resolve(run, "STOP"), "fixture cleanup");
    await done;
  }
}
