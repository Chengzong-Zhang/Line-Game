import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, mkdtemp, readdir, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json, atomic, seal, unseal, sha, lease } from './multiplayer-data-lib.mjs';

const dataRoot = resolve(process.argv[2]), output = resolve(process.argv[3]);
const base = resolve('local_artifacts/multiplayer-20261023'); await mkdir(base, { recursive: true });
const root = await mkdtemp(resolve(base, 'fixed-teacher-v2-recovery-'));
const manifest = unseal(await json(resolve(dataRoot, 'manifest.json')));
const episodeRef = manifest.episodes.find(item => item.split === 'train'); assert(episodeRef);
const episode = unseal(await json(resolve(dataRoot, episodeRef.path))), sample = episode.samples[0]; assert(sample);
assert.equal(sample.gridSize, 5, 'Recovery fixtures must use size5 data, never real late size15 episodes');
const worker = resolve('web/tools/multiplayer-fixed-teacher-job-v2.mjs'), supervisor = resolve('web/tools/supervise-three-player-job.mjs');
const launcher = resolve('web/tools/multiplayer-fixed-teacher-launch-v2.mjs'), guard = resolve('web/tools/multiplayer-data-deadline-guard.mjs');
const fixtureStarted = Date.now(), checks = [], children = new Set(), supervisedRuns = new Set(), deadline = fixtureStarted + 180000, cellBudgetChecks = [];
const watchdog = setTimeout(async () => {
  for (const run of supervisedRuns) await writeFile(resolve(run, 'STOP'), 'Recovery fixture 180-second deadline.\n').catch(() => {});
  for (const child of children) child.kill();
}, 180000);
const delay = ms => new Promise(done => setTimeout(done, ms));
function start(args) {
  assert(Date.now() < deadline, 'Recovery fixture absolute cap exhausted');
  const child = spawn(process.execPath, args, { windowsHide: true }); children.add(child); let stdout = '', stderr = '';
  const timer = setTimeout(() => child.kill(), Math.min(45000, deadline - Date.now()));
  child.stdout.on('data', bytes => stdout += bytes); child.stderr.on('data', bytes => stderr += bytes);
  const completed = new Promise((done, reject) => { child.once('error', error => { clearTimeout(timer); children.delete(child); reject(error); }); child.once('exit', (code, signal) => { clearTimeout(timer); children.delete(child); done({ code, signal, stdout, stderr }); }); });
  return { child, completed };
}
async function execute(args) { return await start(args).completed; }
const command = (run, extra = []) => [worker, 'run', '--root', run, ...extra];
async function setup(name, changes = {}) {
  const run = resolve(root, name), configPath = resolve(root, `${name}-config.json`);
  const config = { schema: 'lifeline-fixed-teacher-job-v2', mode: 'cost-calibration', fixture: true, dataRoot,
    leafSettings: { nodeWeight: 15 / 43, coverageWeight: 8 / 43, reachWeight: 20 / 43, valueTemperature: 0.12 },
    selections: [{ path: episodeRef.path, sampleId: sample.sampleId }], horizons: [2], responses: ['medium', 'simple'],
    cellTimeMs: 20000, minimaxNodes: 20, temperature: 0.12, maxWallSeconds: 60, workerWallSeconds: 20, ...changes };
  await atomic(configPath, config);
  const prepared = await execute([worker, 'prepare', '--root', run, '--config', configPath]); assert.equal(prepared.code, 0, prepared.stderr);
  return { run, configPath };
}
async function resultFiles(run) {
  const directory = resolve(run, 'units', sample.sampleId);
  return (await readdir(directory)).filter(name => /^candidate-.*\.json$/.test(name) && !name.endsWith('.checkpoint.json') && !name.endsWith('.budget.json'))
    .sort().map(name => resolve(directory, name));
}
async function semanticResults(run) {
  return await Promise.all((await resultFiles(run)).map(async file => {
    const saved = unseal(await json(file));
    if (saved.status !== 'COMPLETE') return { status: saved.status, point: saved.point, horizon: saved.horizon, response: saved.response };
    const { elapsedMs, ...cell } = saved.cell; return cell;
  }));
}
try {
const clean = await setup('clean'), initial = await execute(command(clean.run)); assert.equal(initial.code, 0, initial.stderr);
const expected = await semanticResults(clean.run); assert(expected.length >= 2);
const resumed = await setup('after-action');
const stopped = await execute(command(resumed.run, ['--test-crash-after-actions', '2'])); assert.equal(stopped.code, 71, stopped.stderr);
await writeFile(resolve(resumed.run, 'PAUSE'), 'pause after durable progress\n');
assert.equal((await execute(command(resumed.run))).code, 0);
const pausedProgress = unseal(await json(resolve(resumed.run, 'progress.json')));
assert.equal(pausedProgress.status, 'PAUSED'); assert.equal(pausedProgress.progress_units, 2);
await unlink(resolve(resumed.run, 'PAUSE'));
checks.push('pause-after-recovery-preserves-monotonic-progress');
await writeFile(resolve(resumed.run, 'units', sample.sampleId, 'unfinished.json.tmp'), '{');
const recovered = await execute(command(resumed.run)); assert.equal(recovered.code, 0, recovered.stderr);
assert.deepEqual(await semanticResults(resumed.run), expected);
assert((await readdir(resolve(resumed.run, 'interrupted-writes'))).length >= 1);
checks.push('actual-exit-after-committed-action-resumes-same-actions-state-scores', 'partial-write-quarantined');
const completedFiles = await resultFiles(resumed.run), hashes = await Promise.all(completedFiles.map(async file => sha(await readFile(file))));
assert.equal((await execute(command(resumed.run))).code, 0);
assert.deepEqual(await Promise.all(completedFiles.map(async file => sha(await readFile(file)))), hashes);
checks.push('completed-cells-preserved-byte-for-byte');
const afterCell = await setup('after-cell-result');
assert.equal((await execute(command(afterCell.run, ['--test-crash-after-cells', '1']))).code, 72);
const firstCell = (await resultFiles(afterCell.run))[0], firstCellHash = sha(await readFile(firstCell));
assert.equal((await execute(command(afterCell.run))).code, 0);
assert.equal(sha(await readFile(firstCell)), firstCellHash); assert.deepEqual(await semanticResults(afterCell.run), expected);
checks.push('exit-after-immutable-cell-result-preserves-completed-unit');
const corrupted = await setup('corrupted-checkpoint');
assert.equal((await execute(command(corrupted.run, ['--test-crash-after-actions', '2']))).code, 71);
const corruptDir = resolve(corrupted.run, 'units', sample.sampleId);
const checkpointFile = resolve(corruptDir, (await readdir(corruptDir)).find(name => name.endsWith('.checkpoint.json')));
const wrong = await json(checkpointFile); wrong.checkpoint.elapsedMs += 1; await atomic(checkpointFile, wrong);
assert.equal((await execute(command(corrupted.run))).code, 78); checks.push('checkpoint-corruption-fails-closed');
const { integrity: discardedIntegrity, ...wrongBody } = wrong;
wrongBody.checkpoint.actions[0].actor = -99; await atomic(checkpointFile, seal(wrongBody));
assert.equal((await execute(command(corrupted.run))).code, 78); checks.push('resealed-wrong-actor-rejected-by-replay');
const indexMismatch = await setup('frozen-index-mismatch');
const alteredIndex = unseal(await json(resolve(indexMismatch.run, 'frozen-files.json')));
alteredIndex['GameEngine.js'] = '0'.repeat(64); await atomic(resolve(indexMismatch.run, 'frozen-files.json'), seal(alteredIndex));
assert.equal((await execute(command(indexMismatch.run))).code, 78); checks.push('frozen-index-mismatch-fails-before-runtime-import');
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
for (const interruption of ['pause-after-checkpoint-io', 'hard-kill-after-checkpoint']) {
  const limited = await setup(interruption, { singleRoot: true, horizons: [0], responses: ['medium'], cellTimeMs: 500 });
  const active = start(command(limited.run, ['--test-delay-ms', '1200']));
  const cpPath = resolve(limited.run, 'units', sample.sampleId, 'candidate-0-h0-medium.checkpoint.json');
  let cp;
  for (let attempt = 0; attempt < 150; attempt++) {
    cp = await json(cpPath, true); if (cp) break; await delay(20);
  }
  assert(cp, 'First action must commit before interruption');
  const cellBudgetPath = cpPath.replace('.checkpoint.json', '.budget.json'), cellBudgetBytes = await readFile(cellBudgetPath);
  const originalCellBudget = unseal(JSON.parse(cellBudgetBytes));
  assert(unseal(cp).checkpoint.elapsedMs < 500);
  if (interruption === 'pause-after-checkpoint-io') {
    await writeFile(resolve(limited.run, 'PAUSE'), 'Pause during checkpoint callback.\n');
    const pausedResult = await active.completed; assert.equal(pausedResult.code, 0, pausedResult.stderr);
    assert.equal(unseal(await json(resolve(limited.run, 'progress.json'))).status, 'PAUSED'); await unlink(resolve(limited.run, 'PAUSE'));
  } else { active.child.kill('SIGKILL'); await active.completed; }
  while (Date.now() <= originalCellBudget.originalDeadlineEpochMs) await delay(20);
  const completed = await execute(command(limited.run)); assert.equal(completed.code, 0, completed.stderr);
  const final = unseal(await json((await resultFiles(limited.run))[0]));
  assert.equal(final.status, 'BUDGET_EXHAUSTED'); assert.equal(final.actions, 1); assert.equal(final.eligible, false);
  assert.equal(sha(await readFile(cellBudgetPath)), sha(cellBudgetBytes));
  assert.equal(final.cellBudgetSha256, sha(cellBudgetBytes));
  assert.equal(unseal(await json(resolve(limited.run, 'verification.json'))).eligibleLabels, 0);
  cellBudgetChecks.push({ interruption, run: limited.run, originalDeadlineEpochMs: originalCellBudget.originalDeadlineEpochMs,
    cellBudgetSha256: sha(cellBudgetBytes), resultStatus: final.status, preservedActions: final.actions });
  checks.push(`${interruption}-cannot-refund-absolute-cell-budget`);
}
const supervised = await setup('supervised-exit'), jobPath = resolve(supervised.run, 'supervised-job.json'), job = await json(jobPath);
supervisedRuns.add(supervised.run);
job.command.push('--test-crash-after-actions', '2'); await atomic(jobPath, job);
const supervisorResult = await execute([supervisor, '--job', jobPath]); assert.equal(supervisorResult.code, 0, supervisorResult.stderr);
assert.equal(unseal(await json(resolve(supervised.run, 'supervisor-state.json'))).attempts, 2);
assert.deepEqual(await semanticResults(supervised.run), expected); checks.push('independent-supervisor-recovers-actual-worker-exit');
const restart = await setup('supervisor-restart'), restartJobPath = resolve(restart.run, 'supervised-job.json'), restartJob = await json(restartJobPath);
supervisedRuns.add(restart.run);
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
supervisedRuns.add(launched.run);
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
const slowProposal = await setup('slow-first-proposal', { singleRoot: true, horizons: [0], responses: ['medium'], requireAbsoluteBudget: true, workerWallSeconds: 30 });
const slowJobPath = resolve(slowProposal.run, 'supervised-job.json'), slowJob = await json(slowJobPath);
slowJob.command.push('--test-proposal-delay-ms', '11000'); await atomic(slowJobPath, slowJob); supervisedRuns.add(slowProposal.run);
const slowLaunch = await execute([launcher, '--root', slowProposal.run]); assert.equal(slowLaunch.code, 0, slowLaunch.stderr);
assert(!await json(resolve(slowProposal.run, 'verification.json'), true), 'Launch must acknowledge the worker before the deliberately slow proposal finishes');
for (let attempt = 0; attempt < 200; attempt++) {
  const state = unseal(await json(resolve(slowProposal.run, 'supervisor-state.json')));
  if (state.status === 'COMPLETE') break;
  assert(!['FATAL', 'STOPPED', 'RETRY_EXHAUSTED', 'BUDGET_EXHAUSTED'].includes(state.status), state.status); await delay(100);
}
assert.equal(unseal(await json(resolve(slowProposal.run, 'supervisor-state.json'))).status, 'COMPLETE');
checks.push('initial-verified-progress-acknowledges-worker-before-slow-first-proposal');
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
const sourceFiles = [worker, resolve('web/tools/multiplayer-fixed-teacher-v2.mjs'), resolve('web/tools/multiplayer-heuristic-value-v2.mjs'), resolve('web/tools/multiplayer-fixed-teacher-launch-v1.mjs'), resolve('web/tools/multiplayer-late-data-lib.mjs'),
  resolve('web/tools/multiplayer-data-lib.mjs'), supervisor, launcher, guard, resolve('web/tools/verify-multiplayer-fixed-teacher-recovery-v2.mjs')];
const report = { schema: 'lifeline-fixed-teacher-v2-recovery-verification-v1', evidenceTier: 'RECOVERY-FIXTURE', status: 'PASS_BOUNDED_FIXED_TEACHER_V2_JOB_RECOVERY', checks, cellsPerFixture: expected.length,
  maximumFixtureWallMs: 180000, elapsedMs: Date.now() - fixtureStarted, cellBudgetChecks,
  originalDeadlineEpochMs: originalBudget.originalDeadlineEpochMs, originalAbsoluteBudgetSha256: sha(budgetBytes),
  root, dataFixture: dataRoot, sampleId: sample.sampleId,
  sourceHashes: Object.fromEntries(await Promise.all(sourceFiles.map(async file => [file, sha(await readFile(file))]))),
  command: [process.execPath, ...process.argv.slice(1)],
  limits: ['Size5 real frozen GNN/medium/simple fixture; not late-board cost or teacher-quality qualification.',
    'Fixture minimax budget is 20 nodes. Cost calibration must use its independently frozen intended budget.'] };
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, checks: checks.length, root }));

} finally {
  clearTimeout(watchdog);
  for (const run of supervisedRuns) {
    const raw = await json(resolve(run, 'supervisor-state.json'), true).catch(() => null);
    if (raw && unseal(raw).status !== 'COMPLETE') await writeFile(resolve(run, 'STOP'), 'Recovery fixture closed.\n').catch(() => {});
  }
  for (const child of children) child.kill();
}
