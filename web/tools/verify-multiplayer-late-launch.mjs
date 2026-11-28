import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, mkdtemp, readFile, writeFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json, atomic, seal, unseal, sha } from './multiplayer-data-lib.mjs';
const base = resolve('local_artifacts/multiplayer-20261023'); await mkdir(base, { recursive: true });
const root = await mkdtemp(resolve(base, 'late-launch-check-')), run = resolve(root, 'supervised'), clean = resolve(root, 'clean'), configPath = resolve(root, 'config.json');
const config = { ...await json(resolve('web/tools/configs/multiplayer-late-data-v1.json')), evidenceTier: 'RECOVERY-FIXTURE',
  gridSize: 5, playerCounts: [4], splits: ['train', 'validation'], seed: 2026102501, maxSteps: 40,
  samplePlies: [1, 3, 6, 12], oldDatasetManifest: null, excludeEvaluationRuns: [], excludeStateFiles: [], excludeActionFixtures: [], budgetMinutes: 1 };
await atomic(configPath, config);
const prepare = resolve('web/tools/multiplayer-late-data-prepare.mjs'), launcher = resolve('web/tools/multiplayer-late-data-launch.mjs'), worker = resolve('web/tools/multiplayer-late-data-run.mjs');
function execute(args) { return new Promise((done, reject) => {
  const child = spawn(process.execPath, args, { windowsHide: true }); let stderr = '', stdout = '';
  child.stderr.on('data', b => stderr += b); child.stdout.on('data', b => stdout += b);
  child.once('error', reject); child.once('exit', code => done({ code, stdout, stderr }));
}); }
const options = path => ['--config', configPath, '--run-root', path];
const sleep = ms => new Promise(done => setTimeout(done, ms));
async function until(test, timeout = 30000) {
  const end = Date.now() + timeout;
  while (!await test()) { assert(Date.now() < end, 'Fixture timeout'); await sleep(100); }
}
for (const path of [run, clean]) { const result = await execute([prepare, ...options(path)]); assert.equal(result.code, 0, result.stderr); }
const occupiedPort = 40000 + parseInt(sha(`worker-host:${run.toLowerCase()}`).slice(0, 8), 16) % 20000;
const blocker = createServer(socket => socket.destroy());
await new Promise((done, reject) => { blocker.once('error', reject); blocker.listen({ host: '127.0.0.1', port: occupiedPort, exclusive: true }, done); });
const refused = await execute([launcher, ...options(run)]); assert.notEqual(refused.code, 0); assert.match(refused.stderr, /Preflight workerHost lease port/);
assert(!await access(resolve(run, 'absolute-budget.json')).then(() => true, () => false), 'Collision must be refused before creating a budget');
assert(!await access(resolve(run, 'STOP')).then(() => true, () => false));
await new Promise(done => blocker.close(done));
const launched = await execute([launcher, ...options(run)]); assert.equal(launched.code, 0, launched.stderr);
const originalBudgetRaw = await readFile(resolve(run, 'absolute-budget.json')), originalBudget = unseal(JSON.parse(originalBudgetRaw));
const duplicate = await execute([launcher, ...options(run), '--resume']); assert.notEqual(duplicate.code, 0);
assert(!await access(resolve(run, 'STOP')).then(() => true, () => false), 'A duplicate launcher must not stop the active worker');
await writeFile(resolve(run, 'PAUSE'), 'fixture pause\n');
await until(async () => unseal(await json(resolve(run, 'supervisor-state.json'))).status === 'PAUSED');
const paused = unseal(await json(resolve(run, 'supervisor-state.json'))); assert(paused.progress_units > 0);
const resumed = await execute([launcher, ...options(run), '--resume']); assert.equal(resumed.code, 0, resumed.stderr);
assert.equal(sha(await readFile(resolve(run, 'absolute-budget.json'))), sha(originalBudgetRaw));
await until(async () => unseal(await json(resolve(run, 'supervisor-state.json'))).status === 'COMPLETE');
await until(async () => unseal(await json(resolve(run, 'original-deadline-guard.json'))).status === 'COMPLETE_BEFORE_ORIGINAL_DEADLINE');
const guard = unseal(await json(resolve(run, 'original-deadline-guard.json')));
assert.equal(guard.originalDeadlineEpochMs, originalBudget.originalDeadlineEpochMs); assert.equal(guard.completedWithinOriginalDeadline, true);
const control = await execute([worker, ...options(clean)]); assert.equal(control.code, 0, control.stderr);
const expected = unseal(await json(resolve(clean, 'manifest.json'))), actual = unseal(await json(resolve(run, 'manifest.json')));
for (const ref of expected.episodes) assert.equal(sha(await readFile(resolve(run, ref.path))), ref.sha256);
assert.equal(expected.actions, actual.actions);
const bounded = resolve(root, 'worker-deadline');
assert.equal((await execute([prepare, ...options(bounded)])).code, 0);
const jobPath = resolve(bounded, 'supervised-job.json');
await atomic(jobPath, { command: [process.execPath, worker, ...options(bounded)], run_root: bounded });
const createdEpochMs = Date.now(), deadlineBudget = seal({ schema: 'lifeline-absolute-budget-v1', createdEpochMs,
  originalDeadlineEpochMs: createdEpochMs + 1200, budgetMinutes: config.budgetMinutes, noResumeBudgetExtension: true,
  jobSha256: sha(await readFile(jobPath)), configSha256: sha(await readFile(configPath)) });
await atomic(resolve(bounded, 'absolute-budget.json'), deadlineBudget);
const deadlineResult = await execute([worker, ...options(bounded)]); assert.equal(deadlineResult.code, 75, deadlineResult.stderr);
const deadlineProgress = await json(resolve(bounded, 'progress.json'));
assert.equal(deadlineProgress.status, 'STOPPED'); assert(deadlineProgress.progress_units < expected.actions);
const exhaustedRestart = await execute([worker, ...options(bounded)]); assert.equal(exhaustedRestart.code, 78);
assert.match(exhaustedRestart.stderr, /Original absolute data budget exhausted/);
const report = { status: 'PASS_LATE_LAUNCH_PAUSE_AND_ORIGINAL_BUDGET',
  checks: ['detached-supervisor-and-guard', 'duplicate-does-not-stop-active-worker', 'safe-PAUSE',
    'same-absolute-budget-after-resume', 'guard-completion-before-original-deadline', 'byte-identical-episodes-after-resume',
    'occupied-host-port-rejected-before-budget', 'worker-stops-at-original-deadline-without-guard', 'expired-worker-restart-refused'],
  pausedAtActions: paused.progress_units, actions: actual.actions, episodes: actual.episodes.length,
  budgetSha256: sha(originalBudgetRaw), originalDeadlineEpochMs: originalBudget.originalDeadlineEpochMs,
  launcherSha256: sha(await readFile(launcher)), workerSha256: sha(await readFile(worker)), guardSha256: guard.guardSha256,
  independentlyStoppedWorkerActions: deadlineProgress.progress_units,
  localFixtureRoot: root, command: process.argv, boundary: 'Small real-model reliability fixture; not large-board throughput or training evidence.' };
await writeFile(resolve(process.argv[2] ?? 'docs/verification/multiplayer-20261022/late-data-launch-recovery-v1.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); console.log(JSON.stringify(report));
