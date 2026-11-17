import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const supervisor = resolve(root, "web/tools/supervise-ai-experiment-20261117.mjs");
const fixture = resolve(root, "web/web前端/tests/fixtures/supervised-job-worker.mjs");
const base = resolve(root, `tmp/high-level-ai-20261117/recovery/${Date.now()}`);
const rows = [];
await mkdir(base, { recursive: true });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const readJSON = async (path) => JSON.parse(await readFile(path, "utf8"));
async function waitFor(read, predicate, label, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try { const value = await read(); if (predicate(value)) return value; } catch (error) { if (error.code !== "ENOENT") throw error; }
    await sleep(25);
  }
  throw new Error(`Timeout: ${label}`);
}
async function setup(name, workerConfig, options = {}) {
  const runRoot = resolve(base, name);
  await mkdir(runRoot);
  const config = resolve(runRoot, "worker-config.json"), source = resolve(runRoot, "worker.mjs");
  await writeFile(config, JSON.stringify(workerConfig)); await copyFile(fixture, source);
  const job = {
    schema: "lifeline-supervised-job-v1", run_root: runRoot, cwd: root,
    command: [process.execPath, source, "--run-root", runRoot, "--config", config],
    identity_files: [source, config, supervisor], max_wall_seconds: 20, worker_wall_seconds: 10,
    max_restarts: 2, max_no_progress_exits: 2, poll_ms: 40, stop_grace_seconds: 0.2, ...options,
  };
  const path = resolve(runRoot, "job.json"); await writeFile(path, JSON.stringify(job));
  return { runRoot, path, source, config, job };
}
function start(job, extra = []) {
  const child = spawn(process.execPath, [supervisor, "--job", job.path, ...extra], { cwd: root, windowsHide: true });
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; }); child.stderr.on("data", (chunk) => { output += chunk; });
  const timer = setTimeout(() => child.kill("SIGKILL"), 25000);
  const result = new Promise((done, fail) => {
    child.once("error", fail);
    child.once("close", (code, signal) => { clearTimeout(timer); done({ code, signal, output }); });
  });
  return { child, result };
}
const state = (job) => readJSON(resolve(job.runRoot, "supervisor-state.json"));
const checkpoint = (job) => readJSON(resolve(job.runRoot, "checkpoint.json"));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (error) { if (error.code === "ESRCH") return false; throw error; } };
async function addDescendant(job) {
  const source = await readFile(job.source, "utf8");
  await writeFile(job.source, `import { spawn as makeChild } from "node:child_process";
import { writeFileSync as saveChild, readFileSync as readPrior } from "node:fs";
if (Number(process.env.LIFELINE_SUPERVISOR_ATTEMPT) > 1) {
  try {
    const rootArg = process.argv[process.argv.indexOf("--run-root") + 1];
    const prior = JSON.parse(readPrior(rootArg + "/worker-1.launch.json", "utf8"));
    let oldAlive = false;
    try { process.kill(prior.worker_pid, 0); oldAlive = true; } catch (error) { if (error.code !== "ESRCH") throw error; }
    if (oldAlive) { saveChild(rootArg + "/overlap-detected.json", JSON.stringify(prior)); process.exit(78); }
  } catch (error) { if (error.code !== "ENOENT") throw error; }
}
const sub = makeChild(process.execPath, ["-e", "setInterval(()=>{},1000)"], {stdio:"ignore",windowsHide:true});
sub.unref();
saveChild(process.argv[process.argv.indexOf("--run-root")+1]+"/descendant-"+process.env.LIFELINE_SUPERVISOR_ATTEMPT+".json", JSON.stringify({pid:sub.pid}));
` + source);
}

if (process.platform === "win32") {
  const mismatch = await setup("creation-identity-mismatch", { units: 1 });
  const executable = resolve(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe");
  const script = resolve(root, "web/tools/windows-job-guardian-20261117.ps1");
  const nonce = "ab".repeat(32);
  const child = spawn(executable, ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", script,
    "-HostPid", String(process.pid), "-Nonce", nonce], { cwd: root, windowsHide: true });
  let out = "", err = ""; child.stdout.on("data", (v) => out += v); child.stderr.on("data", (v) => err += v);
  const timer = setTimeout(() => child.kill("SIGKILL"), 15000);
  const completion = new Promise((done, fail) => { child.once("error", fail); child.once("close", (code) => done(code)); });
  child.stdin.end(`${JSON.stringify({ nonce, host_image: process.execPath, host_creation_filetime: "0",
    name: createHash("sha256").update(mismatch.runRoot.toLowerCase()).digest("hex"), cwd: root,
    command: mismatch.job.command, stdout: resolve(mismatch.runRoot, "stdout.log"), stderr: resolve(mismatch.runRoot, "stderr.log") })}\n`);
  const code = await completion; clearTimeout(timer);
  assert.equal(code, 78, err); assert.match(err, /Host creation identity mismatch/);
  assert.doesNotMatch(out, /STARTED/);
  assert.equal(await readJSON(resolve(mismatch.runRoot, "progress.json")).catch(() => null), null);
  rows.push({case:"forged-host-creation-filetime-fails-closed",pass:true});
}

const resumed = await setup("worker-kill", { units: 8, delay_ms: 90 });
let running = start(resumed);
await waitFor(() => checkpoint(resumed), (value) => value.units.length >= 2, "worker checkpoint");
let saved = await waitFor(() => state(resumed), (value) => value.worker_pid, "worker pid");
process.kill(saved.worker_pid, "SIGKILL");
let result = await running.result;
assert.equal(result.code, 0, result.output);
assert.equal((await state(resumed)).attempts, 2);
assert.deepEqual((await checkpoint(resumed)).units, Array.from({ length: 8 }, (_, i) => i));
rows.push({ case: "actual-worker-kill", pass: true, attempts: 2, no_completed_units_repeated: true });

if (process.platform === "win32") {
  for (const victim of ["host", "guardian", "worker"]) {
    const job = await setup(`tree-${victim}`, { units: 12, delay_ms: 100 });
    await addDescendant(job);
    running = start(job);
    const launch = await waitFor(() => readJSON(resolve(job.runRoot, "worker-1.launch.json")), (v) => v.worker_pid, `${victim} launch`);
    const descendant = await waitFor(() => readJSON(resolve(job.runRoot, "descendant-1.json")), (v) => v.pid, `${victim} descendant`);
    await waitFor(() => checkpoint(job), (v) => v.units.length >= 2, `${victim} progress`);
    process.kill(launch[`${victim}_pid`], "SIGKILL");
    await waitFor(async () => !alive(launch.worker_pid) && !alive(descendant.pid), Boolean, `${victim} entire tree exited`);
    result = await running.result;
    assert.equal(result.code, 0, result.output);
    assert.deepEqual((await checkpoint(job)).units, Array.from({ length: 12 }, (_, i) => i));
    rows.push({ case: `actual-${victim}-kill-cleans-descendant-and-resumes`, pass: true, old_worker: launch.worker_pid, old_descendant: descendant.pid });
  }
  const startup = await setup("startup-host-kill", { units: 20, delay_ms: 100 });
  running = start(startup);
  const initial = await waitFor(() => readJSON(resolve(startup.runRoot, "worker-1.guardian.json")), (v) => v.guardian_pid, "startup guardian");
  await writeFile(resolve(startup.runRoot, "PAUSE"), "");
  process.kill(initial.host_pid, "SIGKILL");
  assert.equal((await running.result).code, 75);
  await waitFor(async () => !alive(initial.guardian_pid), Boolean, "startup guardian exits");
  const firstLaunch = await readJSON(resolve(startup.runRoot, "worker-1.launch.json")).catch(() => null);
  if (firstLaunch) await waitFor(async () => !alive(firstLaunch.worker_pid), Boolean, "startup worker exits");
  const before = await readJSON(resolve(startup.runRoot, "progress.json")).catch(() => null);
  await sleep(350);
  assert.deepEqual(await readJSON(resolve(startup.runRoot, "progress.json")).catch(() => null), before);
  rows.push({ case: "startup-host-kill-leaves-no-live-guardian-or-worker", pass: true });
  const startupGuardian = await setup("startup-guardian-kill", { units: 4, delay_ms: 60 });
  running = start(startupGuardian);
  const initialGuardian = await waitFor(() => readJSON(resolve(startupGuardian.runRoot, "worker-1.guardian.json")), (v) => v.guardian_pid, "startup guardian to kill");
  process.kill(initialGuardian.guardian_pid, "SIGKILL");
  result = await running.result; assert.equal(result.code, 0, result.output);
  assert.deepEqual((await checkpoint(startupGuardian)).units, [0, 1, 2, 3]);
  const initialLaunch = await readJSON(resolve(startupGuardian.runRoot, "worker-1.launch.json")).catch(() => null);
  if (initialLaunch) assert.equal(alive(initialLaunch.worker_pid), false);
  rows.push({ case: "startup-guardian-kill-bounded-recovery", pass: true });
}

const parent = await setup("supervisor-kill", { units: 8, delay_ms: 100 });
running = start(parent);
await waitFor(() => checkpoint(parent), (value) => value.units.length >= 2, "supervisor checkpoint");
saved = await waitFor(() => state(parent), (value) => value.worker_pid, "orphan worker pid");
process.kill((await state(parent)).supervisor_pid, "SIGKILL"); await running.result;
// Windows may terminate the process tree before the host can write a receipt.
// Either way the exact spawned worker must be gone before a replacement starts.
await waitFor(async () => alive(saved.worker_pid), (value) => value === false, "orphan worker gone");
let orphan = null;
try { orphan = await readJSON(resolve(parent.runRoot, "worker-1.exit.json")); }
catch (error) { if (error.code !== "ENOENT") throw error; }
if (orphan) assert.equal(orphan.worker_pid, saved.worker_pid);
result = await start(parent).result;
assert.equal(result.code, 0, result.output);
assert.deepEqual((await checkpoint(parent)).units, Array.from({ length: 8 }, (_, i) => i));
rows.push({ case: "actual-supervisor-kill-and-restart", pass: true, orphan_worker_alive: false,
  orphan_exit_receipt: orphan?.cancelled ?? "not-written-before-process-tree-exit" });

const duplicate = await setup("duplicate", { units: 8, delay_ms: 100 });
running = start(duplicate);
await waitFor(() => state(duplicate), (value) => value.worker_pid, "lease owner");
result = await start(duplicate).result;
assert.equal(result.code, 76, result.output);
assert.equal((await running.result).code, 0);
assert.equal((await state(duplicate)).attempts, 1);
rows.push({ case: "duplicate-supervisor-rejected", pass: true });

for (const marker of ["PAUSE", "STOP"]) {
  const job = await setup(marker.toLowerCase(), { units: 8, delay_ms: 90 });
  if (process.platform === "win32" && marker === "STOP") await addDescendant(job);
  running = start(job);
  await waitFor(() => checkpoint(job), (value) => value.units.length >= 2, marker);
  const firstLaunch = await readJSON(resolve(job.runRoot, "worker-1.launch.json"));
  const descendant = process.platform === "win32" && marker === "STOP"
    ? await readJSON(resolve(job.runRoot, "descendant-1.json")) : null;
  await writeFile(resolve(job.runRoot, marker), "");
  assert.equal((await running.result).code, 75);
  assert.equal(alive(firstLaunch.worker_pid), false);
  if (descendant) assert.equal(alive(descendant.pid), false);
  const before = await checkpoint(job), attempts = (await state(job)).attempts;
  assert.equal((await start(job).result).code, 75, "markers require explicit resume");
  assert.equal((await state(job)).attempts, attempts);
  assert.deepEqual(await checkpoint(job), before);
  assert.equal((await start(job, ["--resume"]).result).code, 0);
  rows.push({ case: `${marker}-explicit-resume`, pass: true, preserved_units: before.units.length });
}
const yielded = await setup("yielded", { units: 6, delay_ms: 20, units_per_launch: 2 });
assert.equal((await start(yielded).result).code, 0);
assert.equal((await state(yielded)).attempts, 3);
assert.equal((await state(yielded)).abnormal_exits, 0);
rows.push({ case: "incremental-budget-yields", pass: true });

for (const mode of ["corrupt", "drift", "semantic-corrupt"]) {
  const job = await setup(mode, { units: 6, delay_ms: 60 });
  running = start(job);
  await waitFor(() => checkpoint(job), (value) => value.units.length >= 1, mode);
  await writeFile(resolve(job.runRoot, "PAUSE"), "");
  assert.equal((await running.result).code, 75);
  const before = (await state(job)).attempts;
  if (mode === "drift") await writeFile(job.source, `${await readFile(job.source, "utf8")}\n// source drift\n`);
  else if (mode === "corrupt") await writeFile(resolve(job.runRoot, "checkpoint.json"), '{"broken":');
  else {
    const value = await checkpoint(job); value.sum = -1;
    await writeFile(resolve(job.runRoot, "checkpoint.json"), JSON.stringify(value));
  }
  result = await start(job, ["--resume"]).result;
  assert.equal(result.code, 78, result.output);
  assert.ok((await state(job)).attempts <= before + (mode === "semantic-corrupt" ? 1 : 0));
  rows.push({ case: `${mode}-fatal-without-retry`, pass: true });
}
const deadline = Date.now() + 6000;
const fixedBudget = await setup("fixed-deadline", { units: 100, delay_ms: 100 }, { absolute_deadline_epoch_ms: deadline });
running = start(fixedBudget);
await waitFor(() => checkpoint(fixedBudget), (value) => value.units.length >= 1, "fixed deadline checkpoint");
await writeFile(resolve(fixedBudget.runRoot, "PAUSE"), "");
assert.equal((await running.result).code, 75);
const savedDeadline = (await state(fixedBudget)).deadline_epoch_ms;
assert.ok(savedDeadline <= deadline);
await sleep(Math.max(0, deadline - Date.now()) + 100);
assert.equal((await start(fixedBudget, ["--resume"]).result).code, 75);
assert.equal((await state(fixedBudget)).status, "BUDGET_EXHAUSTED");
assert.equal((await state(fixedBudget)).deadline_epoch_ms, savedDeadline);
rows.push({ case: "absolute-deadline-never-extended-on-resume", pass: true });
const bounded = await setup("bounded-retry", { units: 8, always_fail: true });
assert.equal((await start(bounded).result).code, 1);
assert.equal((await state(bounded)).status, "RETRY_EXHAUSTED");
assert.equal((await state(bounded)).attempts, 2);
rows.push({ case: "no-progress-bounded-retry", pass: true, attempts: 2 });
const budget = await setup("hard-budget", { units: 8, hang: true }, { max_wall_seconds: 0.7 });
const budgetStart = Date.now();
assert.equal((await start(budget).result).code, 75);
assert.equal((await state(budget)).status, "BUDGET_EXHAUSTED");
assert.ok(Date.now() - budgetStart < 7000);
rows.push({ case: "hard-wall-budget", pass: true });
if (process.platform === "win32") {
  const treeBudget = await setup("hard-budget-live-tree", { units: 100, delay_ms: 120 }, { max_wall_seconds: 5 });
  await addDescendant(treeBudget); running = start(treeBudget);
  const launch = await waitFor(() => readJSON(resolve(treeBudget.runRoot, "worker-1.launch.json")), (v) => v.worker_pid, "budget live worker");
  const descendant = await waitFor(() => readJSON(resolve(treeBudget.runRoot, "descendant-1.json")), (v) => v.pid, "budget descendant");
  await waitFor(() => checkpoint(treeBudget), (v) => v.units.length >= 1, "budget progress");
  assert.equal((await running.result).code, 75);
  assert.equal((await state(treeBudget)).status, "BUDGET_EXHAUSTED");
  assert.equal(alive(launch.worker_pid), false); assert.equal(alive(descendant.pid), false);
  rows.push({case:"hard-deadline-cleans-live-worker-and-descendant",pass:true});
}
// An ordinary Python process uses the same progress contract; no special
// test-only IPC is required by the supervisor.
const python = await setup("python-worker", { units: 1 });
const pythonSource = resolve(python.runRoot, "worker.py");
await writeFile(pythonSource, `import json, os, sys\nr=sys.argv[1]\ndef save(name, body):\n p=os.path.join(r,name); t=p+'.tmp'\n with open(t,'w',encoding='utf-8') as f: json.dump(body,f)\n os.replace(t,p)\nsave('checkpoint.json', {'units':[0]})\nsave('progress.json', {'status':'COMPLETE','identity':'python-fixture','progress_units':1})\n`);
python.job.command = ["python", pythonSource, python.runRoot];
python.job.identity_files = [pythonSource, python.config, supervisor];
await writeFile(python.path, JSON.stringify(python.job));
result = await start(python).result;
assert.equal(result.code, 0, result.output);
assert.equal((await state(python)).status, "COMPLETE");
rows.push({ case: "python-worker-contract", pass: true });

if (process.platform === "win32") {
  const job = await setup("python-guardian-kill", { units: 8 });
  const source = resolve(job.runRoot, "tree-worker.py");
  await writeFile(source, `import json, os, sys, time, subprocess
r=sys.argv[1]
attempt=os.environ['LIFELINE_SUPERVISOR_ATTEMPT']
sub=subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
with open(os.path.join(r, 'python-descendant-'+attempt+'.json'),'w') as f: json.dump({'pid':sub.pid},f)
def save(name, body):
 p=os.path.join(r,name); t=p+'.tmp'
 with open(t,'w',encoding='utf-8') as f: json.dump(body,f)
 os.replace(t,p)
p=os.path.join(r,'checkpoint.json')
n=json.load(open(p))['units'] if os.path.exists(p) else 0
while n<8:
 n+=1; save('checkpoint.json',{'units':n}); save('progress.json',{'status':'RUNNING','identity':'python-tree','progress_units':n}); time.sleep(.15)
save('progress.json',{'status':'COMPLETE','identity':'python-tree','progress_units':n})
`);
  job.job.command = ["python", source, job.runRoot]; job.job.identity_files = [source, job.config, supervisor];
  await writeFile(job.path, JSON.stringify(job.job)); running = start(job);
  const launch = await waitFor(() => readJSON(resolve(job.runRoot, "worker-1.launch.json")), (v) => v.worker_pid, "python launch");
  const descendant = await waitFor(() => readJSON(resolve(job.runRoot, "python-descendant-1.json")), (v) => v.pid, "python descendant");
  await waitFor(() => state(job), (v) => v.progress_units >= 2, "python progress");
  process.kill(launch.guardian_pid, "SIGKILL");
  await waitFor(async () => !alive(launch.worker_pid) && !alive(descendant.pid), Boolean, "python old tree exits");
  result = await running.result; assert.equal(result.code, 0, result.output);
  assert.equal((await state(job)).progress_units, 8);
  rows.push({case:"python-guardian-kill-cleans-descendant-and-resumes",pass:true});
}

// Exercise the detached entry, then observe the supervisor rather than treating
// successful process creation as completion.
const detached = await setup("detached", { units: 4, delay_ms: 50 });
result = await start(detached, ["--detach"]).result;
assert.equal(result.code, 0, result.output);
assert.match(result.output, /STARTED_UNVERIFIED/);
await waitFor(() => state(detached), (value) => value.status === "COMPLETE", "detached completion");
rows.push({ case: "detached-survives-launcher", pass: true });

// The worker owns partial-write isolation. This derived deterministic fixture
// demonstrates the integration contract, not behavior of an arbitrary worker.
const partial = await setup("partial-write", { units: 3, delay_ms: 10 });
let fixtureSource = await readFile(partial.source, "utf8");
fixtureSource = fixtureSource.replace('  if (await exists(checkpointPath)) {',
  '  if (await exists(checkpointPath + ".tmp")) await rename(checkpointPath + ".tmp", checkpointPath + ".tmp.interrupted");\n  if (await exists(checkpointPath)) {');
await writeFile(partial.source, fixtureSource);
await writeFile(resolve(partial.runRoot, "checkpoint.json.tmp"), '{"partial":');
assert.equal((await start(partial).result).code, 0);
assert.equal(await readFile(resolve(partial.runRoot, "checkpoint.json.tmp.interrupted"), "utf8"), '{"partial":');
assert.deepEqual((await checkpoint(partial)).units, [0, 1, 2]);
rows.push({ case: "fixture-partial-write-isolated", pass: true });
const clean = await setup("clean", { units: 8, delay_ms: 1 });
assert.equal((await start(clean).result).code, 0);
assert.deepEqual((await checkpoint(clean)).units, (await checkpoint(resumed)).units);
assert.equal((await checkpoint(clean)).sum, (await checkpoint(resumed)).sum);
rows.push({ case: "clean-versus-resumed-equivalence", pass: true });
const completeCheckpoint = await checkpoint(clean);
assert.equal((await start(clean).result).code, 0);
assert.deepEqual(await checkpoint(clean), completeCheckpoint, "completed units must not rerun during verification");
await writeFile(resolve(clean.runRoot, "checkpoint.json"), JSON.stringify({ ...completeCheckpoint, sum: -1 }));
assert.equal((await start(clean).result).code, 78, "completed checkpoint corruption must be revalidated by the worker");
assert.deepEqual((await checkpoint(clean)).units, completeCheckpoint.units);
rows.push({ case: "completed-checkpoint-revalidated-without-rerun", pass: true });

const evidence = { status: "PASS_GENERIC_SUPERVISOR_FIXTURES", real_training_started: false,
  cases: rows, operating_system: process.platform, node: process.version,
  files: Object.fromEntries(await Promise.all([supervisor, resolve(root, "web/tools/supervise-three-player-job.mjs"), ...(process.platform === "win32" ? [resolve(root, "web/tools/windows-job-guardian-20261117.ps1"), process.execPath, resolve(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe")] : []), fixture, fileURLToPath(import.meta.url)].map(async (path) =>
    [(path.startsWith(root + "\\") ? path.slice(root.length + 1).replaceAll("\\", "/") : path), createHash("sha256").update(await readFile(path)).digest("hex")]))),
  scope: "OS leases, killed worker/supervisor, atomic deterministic fixture recovery, explicit pause/stop, corruption/source drift, retry and wall bounds; not real trainer/arena recovery; derived fixture tests partial-write isolation; actual workers must separately verify it.",
  artifact_directory: base };
await writeFile(resolve(base, "recovery-summary.json"), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify(evidence, null, 2));
