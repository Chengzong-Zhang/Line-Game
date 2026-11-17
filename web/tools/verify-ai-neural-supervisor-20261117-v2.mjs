import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { sources } from "./run-ai-baseline-arena-20261117.mjs";

// Real model decisions, durable first action, actual arena-process kill, then
// unattended supervisor restart. This is a short recovery fixture, not a match
// for strength or a complete long-run readiness claim.
const root = process.cwd();
const base = resolve("working/tmp/high-level-ai-20261117/arena");
await mkdir(base, { recursive: true });
const run = await mkdtemp(join(base, "neural-supervisor-kill-"));
const configPath = resolve(run, "config.json");
const jobPath = resolve(run, "job.json");
const supervisor = resolve("web/tools/supervise-ai-experiment-20261117.mjs");
const arena = resolve("web/tools/run-ai-baseline-arena-20261117.mjs");
const profile = {
  strategy: "neural-puct",
  modelId: "grid-gnn-d14-s20260825-g200",
  simulations: 1,
  cPuct: 1.5,
  timeLimitMs: 5000,
};
const config = {
  schema: "lifeline-baseline-arena-v2",
  settings: {
    gridSize: 11, playerCount: 2, boardShape: "triangle",
    rulesVersion: "territory-v3", rootMode: "classic", deferTerritoryUpdates: true,
  },
  profiles: [profile, profile],
  timeoutMs: 10000,
  maxPlies: 8,
};
await writeFile(configPath, JSON.stringify(config));
const identityFiles = [supervisor, configPath, ...Object.keys(await sources(config))];
const job = {
  schema: "lifeline-supervised-job-v1",
  run_root: run,
  cwd: root,
  command: [process.execPath, arena, "--run-root", run, "--config", configPath],
  identity_files: identityFiles,
  max_wall_seconds: 50,
  worker_wall_seconds: 40,
  max_restarts: 3,
  max_no_progress_exits: 3,
  poll_ms: 50,
  stop_grace_seconds: 1,
};
await writeFile(jobPath, JSON.stringify(job));
const child = spawn(process.execPath, [supervisor, "--job", jobPath], {
  cwd: root,
  windowsHide: true,
});
let output = "";
child.stdout.on("data", chunk => { output += chunk; });
child.stderr.on("data", chunk => { output += chunk; });
const timeout = setTimeout(() => {
  // The entry point wraps a second supervisor; killing the wrapper alone would
  // leave its descendants alive. The supervisor observes STOP and exits safely.
  void writeFile(resolve(run, "STOP"), "fixture deadline");
}, 55000);
const done = new Promise((ok, fail) => {
  child.once("error", fail);
  child.once("close", code => { clearTimeout(timeout); ok(code); });
});
const read = async name => JSON.parse(await readFile(resolve(run, name), "utf8"));
let before, state;
try {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      before = await read("checkpoint.json");
      state = await read("supervisor-state.json");
      if (before.units >= 1 && before.games[0]?.actions?.length && state.worker_pid) break;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    await new Promise(done => setTimeout(done, 20));
  }
  assert.ok(before?.games[0]?.actions?.length && state?.worker_pid,
    "real model action must be durable while supervised worker runs");
  assert.ok(!before.games[0].result, "first game must still be in progress");
  const firstAction = before.games[0].actions[0];
  assert.equal(firstAction.workerEvidence.result.strategy, "neural-puct");
  assert.equal(firstAction.modelInfo.id, profile.modelId);
  const attempt = state.active_attempt;
  assert.ok(Number.isSafeInteger(attempt) && attempt > 0);
  assert.ok(Number.isSafeInteger(state.worker_pid) && state.worker_pid > 0);
  const launch = await read(`worker-${attempt}.launch.json`);
  assert.equal(launch.attempt, attempt);
  assert.equal(launch.worker_pid, state.worker_pid);
  assert.equal(launch.identity, state.identity);
  let commandLine;
  if (process.platform === "win32") {
    const script = `$p = Get-CimInstance Win32_Process -Filter 'ProcessId = ${state.worker_pid}'; if (!$p) { exit 1 }; [Console]::Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($p.CommandLine)))`;
    const query = spawnSync("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
      { encoding: "utf8", windowsHide: true, timeout: 5000 });
    assert.equal(query.status, 0, query.stderr);
    commandLine = Buffer.from(query.stdout.trim(), "base64").toString("utf8");
  } else {
    commandLine = (await readFile(`/proc/${state.worker_pid}/cmdline`, "utf8")).replaceAll("\0", " ");
  }
  const lowerCommand = commandLine.toLowerCase();
  for (const expected of [arena, run, configPath]) {
    assert.ok(lowerCommand.includes(expected.toLowerCase()), `worker command lacks ${expected}`);
  }
  const active = await read("supervisor-state.json");
  assert.equal(active.active_attempt, attempt);
  assert.equal(active.worker_pid, launch.worker_pid);
  process.kill(launch.worker_pid, "SIGKILL");
  const code = await done;
  assert.equal(code, 0, output);
  const cp = await read("checkpoint.json");
  const progress = await read("progress.json");
  const after = await read("supervisor-state.json");
  assert.equal(progress.status, "COMPLETE");
  assert.equal(progress.completed_games, 2);
  assert.ok(after.attempts >= 2, "supervisor restarted the killed worker");
  const exit = await read(`worker-${attempt}.exit.json`);
  assert.equal(exit.attempt, attempt);
  assert.equal(exit.worker_pid, launch.worker_pid);
  assert.equal(exit.identity, launch.identity);
  assert.equal(exit.cancelled, null);
  assert.ok(exit.exit_code !== 0 || exit.signal, "killed worker must exit abnormally");
  assert.deepEqual(cp.games[0].actions[0], firstAction);
  assert.deepEqual(cp.games[0].actions.slice(0, before.games[0].actions.length),
    before.games[0].actions, "the complete durable prefix remains unchanged");
  assert.equal(cp.games.length, 2);
  assert.ok(cp.games.every(game => ["terminal", "truncated"].includes(game.result?.status)),
    "failed decisions are not complete matches");
  const actionCount = cp.games.reduce((sum, game) => sum + game.actions.length, 0);
  assert.ok(actionCount >= before.games[0].actions.length);
  assert.equal(cp.units, actionCount + 2);
  assert.equal(progress.progress_units, cp.units);
  const hash = bytes => createHash("sha256").update(bytes).digest("hex");
  for (const action of cp.games.flatMap(game => game.actions)) {
    const evidence = action.modelSource;
    const selected = evidence.selected;
    assert.equal(selected.id, profile.modelId);
    assert.equal(action.workerEvidence.request.modelId, profile.modelId);
    assert.equal(action.modelInfo.id, profile.modelId);
    assert.equal(hash(await readFile(fileURLToPath(selected.manifestUrl))), selected.manifestSha256);
    assert.equal(hash(await readFile(fileURLToPath(selected.assetUrl))), selected.assetSha256);
    for (const [url, sha256] of [[selected.manifestUrl, selected.manifestSha256], [selected.assetUrl, selected.assetSha256]]) {
      assert.ok(evidence.fetched.some(item => item.url === url && item.sha256 === sha256));
    }
  }
  console.log(JSON.stringify({ status: "PASS", attempts: after.attempts, actions: actionCount,
    units: cp.units, run, scope: "real neural actions, arena worker kill, supervisor recovery" }));
} finally {
  clearTimeout(timeout);
  if (child.exitCode === null && child.signalCode === null) {
    // Ask the supervisor to stop its own worker if this fixture fails early.
    await writeFile(resolve(run, "STOP"), "fixture cleanup");
    await done;
  }
}
