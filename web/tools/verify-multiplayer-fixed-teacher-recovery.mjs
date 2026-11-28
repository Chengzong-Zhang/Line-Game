import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, mkdtemp, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json, atomic, seal, unseal, sha, lease } from './multiplayer-data-lib.mjs';

const dataRoot = resolve(process.argv[2]), output = resolve(process.argv[3]);
const base = resolve('local_artifacts/multiplayer-20261023'); await mkdir(base, { recursive: true });
const root = await mkdtemp(resolve(base, 'fixed-teacher-recovery-'));
const manifest = unseal(await json(resolve(dataRoot, 'manifest.json')));
const episodeRef = manifest.episodes.find(item => item.split === 'train'); assert(episodeRef);
const episode = unseal(await json(resolve(dataRoot, episodeRef.path))), sample = episode.samples[0]; assert(sample);
const worker = resolve('web/tools/multiplayer-fixed-teacher-job-v1.mjs'), supervisor = resolve('web/tools/supervise-three-player-job.mjs');
const launcher = resolve('web/tools/multiplayer-fixed-teacher-launch-v1.mjs'), guard = resolve('web/tools/multiplayer-data-deadline-guard.mjs');
const checks = [];
const delay = ms => new Promise(done => setTimeout(done, ms));
function start(args) {
  const child = spawn(process.execPath, args, { windowsHide: true }); let stdout = '', stderr = '';
  child.stdout.on('data', bytes => stdout += bytes); child.stderr.on('data', bytes => stderr += bytes);
  const completed = new Promise((done, reject) => { child.once('error', reject); child.once('exit', (code, signal) => done({ code, signal, stdout, stderr })); });
  return { child, completed };
}
async function execute(args) { return await start(args).completed; }
const command = (run, extra = []) => [worker, 'run', '--root', run, ...extra];
async function setup(name, changes = {}) {
  const run = resolve(root, name), configPath = resolve(root, `${name}-config.json`);
  const config = { schema: 'lifeline-fixed-teacher-job-v1', mode: 'cost-calibration', fixture: true, dataRoot,
    selections: [{ path: episodeRef.path, sampleId: sample.sampleId }], horizons: [2], responses: ['medium', 'simple'],
    cellTimeMs: 20000, minimaxNodes: 20, temperature: 0.12, maxWallSeconds: 60, workerWallSeconds: 20, ...changes };
  await atomic(configPath, config);
  const prepared = await execute([worker, 'prepare', '--root', run, '--config', configPath]); assert.equal(prepared.code, 0, prepared.stderr);
  return { run, configPath };
}
async function resultFiles(run) {
  const directory = resolve(run, 'units', sample.sampleId);
  return (await readdir(directory)).filter(name => /^candidate-.*\.json$/.test(name) && !name.endsWith('.checkpoint.json'))
    .sort().map(name => resolve(directory, name));
}
async function semanticResults(run) {
  return await Promise.all((await resultFiles(run)).map(async file => {
    const saved = unseal(await json(file));
    if (saved.status !== 'COMPLETE') return { status: saved.status, point: saved.point, horizon: saved.horizon, response: saved.response };
    const { elapsedMs, ...cell } = saved.cell; return cell;
  }));
}
const clean = await setup('clean'), initial = await execute(command(clean.run)); assert.equal(initial.code, 0, initial.stderr);
const expected = await semanticResults(clean.run); assert(expected.length >= 2);
const resumed = await setup('after-action');
const stopped = await execute(command(resumed.run, ['--test-crash-after-actions', '2'])); assert.equal(stopped.code, 71, stopped.stderr);
await writeFile(resolve(resumed.run, 'units', sample.sampleId, 'unfinished.json.tmp'), '{');
const recovered = await execute(command(resumed.run)); assert.equal(recovered.code, 0, recovered.stderr);
assert.deepEqual(await semanticResults(resumed.run), expected);
assert((await readdir(resolve(resumed.run, 'interrupted-writes'))).length >= 1);
checks.push('actual-exit-after-committed-action-resumes-same-actions-state-scores', 'partial-write-quarantined');
const completedFiles = await resultFiles(resumed.run), hashes = await Promise.all(completedFiles.map(async file => sha(await readFile(file))));
assert.equal((await execute(command(resumed.run))).code, 0);
assert.deepEqual(await Promise.all(completedFiles.map(async file => sha(await readFile(file)))), hashes);
checks.push('completed-cells-preserved-byte-for-byte');
const corrupted = await setup('corrupted-checkpoint');
assert.equal((await execute(command(corrupted.run, ['--test-crash-after-actions', '2']))).code, 71);
const corruptDir = resolve(corrupted.run, 'units', sample.sampleId);
const checkpointFile = resolve(corruptDir, (await readdir(corruptDir)).find(name => name.endsWith('.checkpoint.json')));
const wrong = await json(checkpointFile); wrong.checkpoint.elapsedMs += 1; await atomic(checkpointFile, wrong);
assert.equal((await execute(command(corrupted.run))).code, 78); checks.push('checkpoint-corruption-fails-closed');
const configBytes = await readFile(clean.configPath), drift = JSON.parse(configBytes); drift.minimaxNodes++;
await atomic(clean.configPath, drift); assert.equal((await execute(command(clean.run))).code, 78);
await writeFile(clean.configPath, configBytes); checks.push('configuration-drift-fails-closed');
const duplicate = await setup('duplicate'), release = await lease(duplicate.run);
assert.equal((await execute(command(duplicate.run))).code, 76); await release(); checks.push('duplicate-worker-lease');
for (const marker of ['PAUSE', 'STOP']) {
  const paused = await setup(marker); await writeFile(resolve(paused.run, marker), 'fixture request\n');
  assert.equal((await execute(command(paused.run))).code, 0);
  assert.equal((await json(resolve(paused.run, 'progress.json'))).status, marker === 'PAUSE' ? 'PAUSED' : 'STOPPED');
  assert.equal((await json(resolve(paused.run, 'progress.json'))).progress_units, 0);
  checks.push(`${marker.toLowerCase()}-before-proposal`);
}
const budget = await setup('normal-budget', { cellTimeMs: 0.001 });
assert.equal((await execute(command(budget.run))).code, 0);
const budgetReport = unseal(await json(resolve(budget.run, 'verification.json')));
assert.equal(budgetReport.completedCells, 0); assert(budgetReport.exhaustedCells > 0); assert.equal(budgetReport.eligibleLabels, 0);
const budgetFiles = await resultFiles(budget.run), budgetHashes = await Promise.all(budgetFiles.map(async file => sha(await readFile(file))));
assert.equal((await execute(command(budget.run))).code, 0);
assert.deepEqual(await Promise.all(budgetFiles.map(async file => sha(await readFile(file)))), budgetHashes);
checks.push('normal-budget-exhaustion-is-terminal-never-retried-or-labelled');
const supervised = await setup('supervised-exit'), jobPath = resolve(supervised.run, 'supervised-job.json'), job = await json(jobPath);
job.command.push('--test-crash-after-actions', '2'); await atomic(jobPath, job);
const supervisorResult = await execute([supervisor, '--job', jobPath]); assert.equal(supervisorResult.code, 0, supervisorResult.stderr);
assert.equal(unseal(await json(resolve(supervised.run, 'supervisor-state.json'))).attempts, 2);
assert.deepEqual(await semanticResults(supervised.run), expected); checks.push('independent-supervisor-recovers-actual-worker-exit');
const restart = await setup('supervisor-restart'), restartJobPath = resolve(restart.run, 'supervised-job.json'), restartJob = await json(restartJobPath);
restartJob.command.push('--test-delay-ms', '150'); await atomic(restartJobPath, restartJob);
const running = start([supervisor, '--job', restartJobPath]);
let observed = false;
for (let attempt = 0; attempt < 250; attempt++) {
  const current = await json(resolve(restart.run, 'progress.json'), true);
  if (current?.progress_units >= 1) { observed = true; break; }
  await delay(20);
}
assert(observed, 'Supervisor must have started and committed real progress');
running.child.kill('SIGKILL'); await running.completed; await delay(500);
const restarted = await execute([supervisor, '--job', restartJobPath]); assert.equal(restarted.code, 0, restarted.stderr);
assert.deepEqual(await semanticResults(restart.run), expected); checks.push('supervisor-death-reaps-child-and-restarts-from-action-checkpoint');
const launched = await setup('absolute-launcher', { requireAbsoluteBudget: true });
assert.equal((await execute(command(launched.run))).code, 78, 'Guarded worker cannot start without its original budget');
const guardedJobPath = resolve(launched.run, 'supervised-job.json'), guardedJob = await json(guardedJobPath);
guardedJob.command.push('--test-delay-ms', '200'); await atomic(guardedJobPath, guardedJob);
const launchedResult = await execute([launcher, '--root', launched.run]); assert.equal(launchedResult.code, 0, launchedResult.stderr);
const budgetBytes = await readFile(resolve(launched.run, 'absolute-budget.json')), originalBudget = unseal(JSON.parse(budgetBytes));
await writeFile(resolve(launched.run, 'PAUSE'), 'test original deadline retention\n');
let pausedState;
for (let attempt = 0; attempt < 250; attempt++) {
  const raw = await json(resolve(launched.run, 'supervisor-state.json'), true); pausedState = raw ? unseal(raw) : null;
  if (pausedState?.status === 'PAUSED') break;
  await delay(20);
}
assert.equal(pausedState?.status, 'PAUSED');
const resumedLaunch = await execute([launcher, '--root', launched.run, '--resume']); assert.equal(resumedLaunch.code, 0, resumedLaunch.stderr);
for (let attempt = 0; attempt < 600; attempt++) {
  const state = unseal(await json(resolve(launched.run, 'supervisor-state.json')));
  if (state.status === 'COMPLETE') break;
  assert(!['FATAL','RETRY_EXHAUSTED','BUDGET_EXHAUSTED'].includes(state.status), state.status);
  await delay(20);
}
assert.equal(unseal(await json(resolve(launched.run, 'supervisor-state.json'))).status, 'COMPLETE');
assert.equal(sha(await readFile(resolve(launched.run, 'absolute-budget.json'))), sha(budgetBytes));
assert.equal(unseal(await json(resolve(launched.run, 'original-deadline-guard.json'))).originalDeadlineEpochMs, originalBudget.originalDeadlineEpochMs);
assert.deepEqual(await semanticResults(launched.run), expected);
checks.push('real-detached-launch-pause-resume-retains-original-absolute-deadline');
const expiredJob = await setup('expired-original-budget', { requireAbsoluteBudget: true });
const expiredBudget = { schema: 'lifeline-absolute-budget-v1', createdEpochMs: Date.now() - 10000,
  originalDeadlineEpochMs: Date.now() - 1, budgetMinutes: 1,
  jobSha256: sha(await readFile(resolve(expiredJob.run, 'supervised-job.json'))), protocolSha256: sha(await readFile(resolve(expiredJob.run, 'protocol.json'))),
  guardSha256: sha(await readFile(guard)), noResumeBudgetExtension: true };
await atomic(resolve(expiredJob.run, 'absolute-budget.json'), seal(expiredBudget));
await atomic(resolve(expiredJob.run, 'supervisor-state.json'), seal({ status: 'PAUSED', identity: 'expired-fixture' }));
assert.equal((await execute([launcher, '--root', expiredJob.run, '--resume'])).code, 1);
assert.equal((await execute(command(expiredJob.run))).code, 78);
checks.push('expired-original-budget-refuses-launcher-and-direct-worker-resume');
const sourceFiles = [worker, resolve('web/tools/multiplayer-fixed-teacher-v1.mjs'), resolve('web/tools/multiplayer-late-data-lib.mjs'),
  resolve('web/tools/multiplayer-data-lib.mjs'), supervisor, launcher, guard, resolve('web/tools/verify-multiplayer-fixed-teacher-recovery.mjs')];
const report = { status: 'PASS_FIXED_TEACHER_JOB_RECOVERY', checks, cellsPerFixture: expected.length,
  root, dataFixture: dataRoot, sampleId: sample.sampleId,
  sourceHashes: Object.fromEntries(await Promise.all(sourceFiles.map(async file => [file, sha(await readFile(file))]))),
  command: [process.execPath, ...process.argv.slice(1)],
  limits: ['Size5 real frozen GNN/medium/simple fixture; not late-board cost or teacher-quality qualification.',
    'Fixture minimax budget is 20 nodes. Cost calibration must use its independently frozen intended budget.'] };
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, checks: checks.length, root }));
