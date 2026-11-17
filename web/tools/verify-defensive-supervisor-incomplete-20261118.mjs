// Bounded real-compiler and protocol fixtures; no training or game evaluation.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GameEngine } from "../web前端/GameEngine.js";
import { serializeEngineState } from "../web前端/AIStateProtocol.js";
import { SOURCES } from "./defensive-training-data-v1.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const supervisor = resolve(root, "web/tools/supervise-three-player-job.mjs");
const compiler = resolve(root, "web/tools/defensive-training-data-v1.mjs");
const parent = resolve(root, "working/tmp");
await mkdir(parent, { recursive: true });
const base = await mkdtemp(resolve(parent, "defensive-supervisor-incomplete-"));
const sha = value => createHash("sha256").update(value).digest("hex");
const read = async path => JSON.parse(await readFile(path, "utf8"));
const alive = pid => {
  try { process.kill(pid, 0); return true; } catch (error) { if (error.code === "ESRCH") return false; throw error; }
};
async function run(jobPath, extra = []) {
  const child = spawn(process.execPath, [supervisor, "--job", jobPath, ...extra], { cwd: root, windowsHide: true });
  let output = "";
  child.stdout.on("data", chunk => { output += chunk; });
  child.stderr.on("data", chunk => { output += chunk; });
  const timer = setTimeout(() => child.kill("SIGKILL"), 20000);
  try {
    return await new Promise((done, fail) => {
      child.once("error", fail);
      child.once("close", (code, signal) => done({ code, signal, output }));
    });
  } finally { clearTimeout(timer); }
}
async function job(name, command, identityFiles) {
  const runRoot = resolve(base, name);
  await mkdir(runRoot, { recursive: true });
  const definition = { schema: "lifeline-supervised-job-v1", run_root: runRoot, cwd: root,
    command: command(runRoot), identity_files: identityFiles(runRoot), max_wall_seconds: 20,
    absolute_deadline_epoch_ms: Date.now() + 20000, worker_wall_seconds: 15,
    max_restarts: 2, max_no_progress_exits: 2, poll_ms: 50, stop_grace_seconds: 0.2 };
  const path = resolve(runRoot, "job.json");
  await writeFile(path, JSON.stringify(definition));
  return { runRoot, path };
}
function position(gridSize, moves = []) {
  const engine = new GameEngine({ gridSize, playerCount: 2, rulesVersion: "territory-v3", deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  for (const point of moves) assert.equal(engine.playMove(point).success, true);
  return serializeEngineState(engine);
}
const sample = position(5, [[2, 0], [3, 1], [0, 1], [0, 4]]);
const wide = position(11);
const real = await job("real-no-label", dir => [process.execPath, compiler, "--input", resolve(dir, "input.json"),
  "--run-root", dir, "--max-new-units", "2", "--max-nodes-per-label", "200", "--time-ms-per-label", "5000",
  "--max-verification-nodes-per-label", "200", "--verification-time-ms-per-label", "5000"],
dir => [resolve(dir, "input.json"), ...SOURCES.map(path => resolve(root, path))]);
await writeFile(resolve(real.runRoot, "input.json"), JSON.stringify([
  { id: "first", split: "train", state: sample }, { id: "second", split: "validation", state: wide },
]));
const first = await run(real.path);
assert.equal(first.code, 78, first.output);
const original = await read(resolve(real.runRoot, "supervisor-state.json"));
const progress = await read(resolve(real.runRoot, "progress.json"));
const checkpointBytes = await readFile(resolve(real.runRoot, "checkpoint.json"));
const checkpoint = JSON.parse(checkpointBytes);
const receipt = await read(resolve(real.runRoot, "worker-1.exit.json"));
assert.equal(original.status, "DATA_INCOMPLETE");
assert.equal(original.worker_status, "NO_LABEL_INCOMPLETE_SEARCH");
assert.equal(original.worker_exit_code, 78);
assert.equal(original.worker_outcome, "NO_LABEL_INCOMPLETE_SEARCH");
assert.equal(original.incomplete_reason, "NODE_BUDGET");
assert.equal(original.attempts, 1);
assert.equal(progress.progress_units, 1);
assert.equal(checkpoint.units, 1);
assert.equal(checkpoint.completed[0].id, "first");
const savedSample = await readFile(resolve(real.runRoot, checkpoint.completed[0].path));
assert.equal(sha(savedSample), checkpoint.completed[0].sha256);
assert.equal(receipt.exit_code, 78);
assert.equal(alive(receipt.worker_pid), false);

// Simulate supervisor death immediately after the durable exit receipt but
// before it classifies the worker: recovery must adopt it without rerunning.
const { integrity: ignored, ...stateBody } = original;
const interrupted = { ...stateBody, status: "RUNNING", active_attempt: 1 };
await writeFile(resolve(real.runRoot, "supervisor-state.json"), JSON.stringify({ ...interrupted, integrity: sha(JSON.stringify(interrupted)) }));
const recovered = await run(real.path);
assert.equal(recovered.code, 78, recovered.output);
const recoveredState = await read(resolve(real.runRoot, "supervisor-state.json"));
assert.equal(recoveredState.status, "DATA_INCOMPLETE");
assert.equal(recoveredState.attempts, 1);
assert.equal(recoveredState.deadline_epoch_ms, original.deadline_epoch_ms);
const resumed = await run(real.path, ["--resume"]);
assert.equal(resumed.code, 78, resumed.output);
const resumedState = await read(resolve(real.runRoot, "supervisor-state.json"));
assert.equal(resumedState.status, "DATA_INCOMPLETE");
assert.equal(resumedState.attempts, 1);
assert.equal(resumedState.deadline_epoch_ms, original.deadline_epoch_ms);
assert.deepEqual(await readFile(resolve(real.runRoot, "checkpoint.json")), checkpointBytes);
assert.deepEqual(await readFile(resolve(real.runRoot, checkpoint.completed[0].path)), savedSample);
assert.equal(alive(receipt.worker_pid), false);

const stale = await job("stale-corrupt", dir => [process.execPath, compiler, "--input", resolve(dir, "input.json"),
  "--run-root", dir, "--max-new-units", "2", "--max-nodes-per-label", "200", "--time-ms-per-label", "5000",
  "--max-verification-nodes-per-label", "200", "--verification-time-ms-per-label", "5000"],
dir => [resolve(dir, "input.json"), ...SOURCES.map(path => resolve(root, path))]);
await writeFile(resolve(stale.runRoot, "input.json"), await readFile(resolve(real.runRoot, "input.json")));
await writeFile(resolve(stale.runRoot, "checkpoint.json"), JSON.stringify({ ...checkpoint, integrity: "corrupt" }));
await writeFile(resolve(stale.runRoot, "progress.json"), JSON.stringify({ ...progress, status: "YIELDED" }));
await writeFile(resolve(stale.runRoot, "incomplete-search.json"), await readFile(resolve(real.runRoot, "incomplete-search.json")));
const corrupted = await run(stale.path);
assert.equal(corrupted.code, 78, corrupted.output);
assert.equal((await read(resolve(stale.runRoot, "supervisor-state.json"))).status, "FATAL");
assert.equal(alive((await read(resolve(stale.runRoot, "worker-1.exit.json"))).worker_pid), false);

// A generic worker's 78, or its attempt to imitate the special status, is
// never adopted as a no-label outcome for the trusted data compiler.
for (const [name, source] of [
  ["generic-78", "process.exitCode = 78;"],
  ["imposter-no-label", "import { writeFile } from 'node:fs/promises'; await writeFile(process.argv[2], JSON.stringify({status:'NO_LABEL_INCOMPLETE_SEARCH',identity:'fixture',progress_units:0})); process.exitCode=78;"],
  ["unknown-status", "import { writeFile } from 'node:fs/promises'; await writeFile(process.argv[2], JSON.stringify({status:'SOMETHING_UNKNOWN',identity:'fixture',progress_units:0})); process.exitCode=0;"],
]) {
  const fixture = await job(name, dir => [process.execPath, resolve(dir, "worker.mjs"), resolve(dir, "progress.json")],
    dir => [resolve(dir, "worker.mjs"), resolve(dir, "config.json")]);
  await writeFile(resolve(fixture.runRoot, "worker.mjs"), source);
  await writeFile(resolve(fixture.runRoot, "config.json"), "{}");
  const outcome = await run(fixture.path);
  assert.equal(outcome.code, 78, outcome.output);
  assert.equal((await read(resolve(fixture.runRoot, "supervisor-state.json"))).status, "FATAL");
  const exit = await read(resolve(fixture.runRoot, "worker-1.exit.json"));
  assert.equal(alive(exit.worker_pid), false);
}
console.log(JSON.stringify({ status: "PASS", preservedUnits: checkpoint.units, failedSample: original.sample_id,
  noLabelReason: original.incomplete_reason, attemptsAfterRecovery: resumedState.attempts,
  deadlineUnchanged: true, staleCorruption: "FATAL", generic78: "FATAL", imposterStatus: "FATAL", unknownStatus: "FATAL",
  actualWorkerProcessesGone: true, fixtureRoot: base }));
