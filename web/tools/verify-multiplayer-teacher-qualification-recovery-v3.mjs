// Bounded synthetic reliability fixture. Never reads real train/validation/heldout episodes.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json, unseal, seal, sha, atomic, immutable, restoreEngine } from './multiplayer-data-lib.mjs';
import { freezeLateSnapshot, loadLateRuntime } from './multiplayer-late-data-lib.mjs';
import { LEAF_EVALUATION_CONTRACT, leafContractIdentity, PROPOSAL_STRATEGY, proposalStrategyIdentity } from './multiplayer-fixed-teacher-v3.mjs';
import { hashValue, qualificationSummary, variants, responses } from './multiplayer-teacher-qualification-lib.mjs';
const started = Date.now(), deadline = started + 180000, children = new Set(), supervised = new Set();
const ROOT = resolve('.'), source = resolve(process.argv[2] || 'local_artifacts/multiplayer-20261023/late-data-v1');
const output = resolve(process.argv[3] || 'docs/verification/multiplayer-20261022/teacher-qualification-v3-recovery-v1.json');
const base = resolve('local_artifacts/multiplayer-20261023'); await mkdir(base, { recursive: true });
const root = await mkdtemp(resolve(base, 'qualification-v3-recovery-'));
const worker = resolve('web/tools/multiplayer-teacher-qualification-v3.mjs'), launcher = resolve('web/tools/multiplayer-teacher-qualification-launch-v3.mjs');
const supervisor = resolve('web/tools/supervise-three-player-job.mjs'), guard = resolve('web/tools/multiplayer-data-deadline-guard.mjs');
const hashFile = async file => sha(await readFile(file)), sleep = ms => new Promise(done => setTimeout(done, ms));
const exists = async file => readFile(file).then(() => true, error => error.code === 'ENOENT' ? false : Promise.reject(error));
async function execute(args, env = {}) {
  assert(Date.now() < deadline, 'Total recovery fixture cap exhausted');
  return new Promise((done, reject) => {
    const child = spawn(process.execPath, args, { windowsHide: true, env: { ...process.env, ...env } }); children.add(child);
    let stdout = '', stderr = ''; child.stdout.on('data', bytes => stdout += bytes); child.stderr.on('data', bytes => stderr += bytes);
    const timer = setTimeout(() => child.kill(), Math.min(30000, deadline - Date.now()));
    child.once('error', error => { clearTimeout(timer); children.delete(child); reject(error); });
    child.once('exit', code => { clearTimeout(timer); children.delete(child); done({ code, stdout, stderr }); });
  });
}
async function until(test, maximum = 30000) {
  const end = Math.min(deadline, Date.now() + maximum);
  while (!await test()) { assert(Date.now() < end, 'Bounded fixture wait exhausted'); await sleep(100); }
}
const watchdog = setTimeout(async () => {
  for (const run of supervised) await writeFile(resolve(run, 'STOP'), 'Recovery fixture total 180-second cap reached.\n').catch(() => {});
  for (const child of children) child.kill();
}, 180000);
try {
  const fixtureData = resolve(root, 'fixture-data'); await mkdir(fixtureData, { recursive: true });
  await freezeLateSnapshot(source, fixtureData); const { runtime } = await loadLateRuntime(fixtureData);
  const selections = [], files = {}, units = [];
  const sentinel = resolve(root, 'identity-input.txt'); await writeFile(sentinel, 'recovery-fixture-only\n'); files[sentinel] = await hashFile(sentinel);
  for (const playerCount of [3, 4, 5, 6]) for (const replica of [0, 1]) {
    const engine = runtime.isolatedSearchEngine(new runtime.GameEngine({ playerCount, gridSize: 5, boardShape: playerCount === 3 ? 'triangle' : 'hexagon', rulesVersion: 'territory-v2', deferTerritoryUpdates: true }));
    const states = [];
    for (let ply = 0; ply < 100 && !engine.gameOver; ply++) {
      const state = runtime.serializeEngineState(engine), legal = engine.getLegalMoves();
      if (legal.length) states.push(state);
      const point = legal.length ? legal[(replica + ply) % legal.length].point : null;
      assert((point === null ? engine.skipTurn() : engine.playMove(point)).success);
    }
    assert(states.length, 'Synthetic reachable state required');
    const state = states[Math.max(0, states.length - 2)], restored = restoreEngine(runtime, state), point = restored.getLegalMoves()[0].point;
    const sampleId = `RECOVERY-p${playerCount}-r${replica}`, sample = { sampleId, actor: restored.currentPlayer, state };
    const path = `${sampleId}.json`, episodePath = resolve(fixtureData, path); await immutable(episodePath, seal({ id: sampleId, samples: [sample] }));
    files[episodePath] = await hashFile(episodePath);
    selections.push({ sampleId, playerCount, trajectoryId: sampleId, path, sampleSha256: hashValue(sample), sourceStateSha256: hashValue(state) });
    units.push(...responses.flatMap(response => variants.map(variant => ({ id: `${sampleId}--${response}--${variant}`,
      sampleId, playerCount, response, variant, point, actor: sample.actor }))));
  }
  const implementations = {};
  for (const file of [worker, launcher, supervisor, guard, resolve('web/tools/multiplayer-fixed-teacher-launch-v1.mjs'),
    resolve('web/tools/multiplayer-fixed-teacher-v3.mjs'), resolve('web/tools/multiplayer-heuristic-value-v2.mjs'),
    resolve('web/tools/multiplayer-teacher-qualification-lib.mjs'), resolve('web/tools/multiplayer-data-lib.mjs'), resolve('web/tools/multiplayer-late-data-lib.mjs')]) implementations[file] = await hashFile(file);
  async function prepare(name, crash = false, fixtureActionDelayMs = 5) {
    const run = resolve(root, name); await mkdir(run, { recursive: true });
    const frozen = await freezeLateSnapshot(fixtureData, run);
    const protocol = { schema: 'lifeline-teacher-qualification-protocol-v3', config: { recoveryFixture: true,
      maxContinuedPlies: 256, maxWallSeconds: 120, workerWallSeconds: 30, fixtureActionDelayMs },
      dataRoot: fixtureData, dataIdentity: 'RECOVERY-FIXTURE-NOT-A-DATASET', selectionSha256: 'RECOVERY-FIXTURE-NOT-A-SELECTION',
      teacherLeafContractIdentity: leafContractIdentity, teacherLeafEvaluationContract: LEAF_EVALUATION_CONTRACT,
      teacherLeafSettings: { nodeWeight: 15 / 43, coverageWeight: 8 / 43, reachWeight: 20 / 43, valueTemperature: 0.12 },
      teacherCore: { path: resolve('web/tools/multiplayer-fixed-teacher-v3.mjs'),
        sha256: implementations[resolve('web/tools/multiplayer-fixed-teacher-v3.mjs')] },
      proposalStrategy: PROPOSAL_STRATEGY, proposalStrategyIdentity,
      teacherProtocolIdentity: 'RECOVERY-FIXTURE-NO-TEACHER-LABELS', trialCoverage: [], selections, units, files, implementations, frozen };
    await immutable(resolve(run, 'protocol.json'), seal(protocol));
    await atomic(resolve(run, 'supervised-job.json'), { schema: 'lifeline-supervised-job-v1',
      command: [process.execPath, worker, 'run', '--root', run, ...(crash ? ['--crash-after-actions', '1', '--crash-after-results', '1', '--crash-after-audits', '1'] : [])],
      cwd: ROOT, run_root: run, identity_files: [resolve(run, 'protocol.json'), ...Object.keys(files), ...Object.keys(implementations),
        ...Object.keys(frozen).map(file => resolve(run, 'frozen', file))], max_wall_seconds: 120,
      worker_wall_seconds: 30, max_restarts: 3, max_no_progress_exits: 3, stop_grace_seconds: 1, poll_ms: 50 });
    return run;
  }
  async function directBudget(run, milliseconds = 120000) {
    const createdEpochMs = Date.now(); await immutable(resolve(run, 'absolute-budget.json'), seal({ schema: 'lifeline-absolute-budget-v1',
      createdEpochMs, originalDeadlineEpochMs: createdEpochMs + milliseconds, noResumeBudgetExtension: true,
      protocolSha256: await hashFile(resolve(run, 'protocol.json')), jobSha256: await hashFile(resolve(run, 'supervised-job.json')) }));
  }
  const run = await prepare('supervised', true), clean = await prepare('clean'); supervised.add(run);
  const port = 40000 + parseInt(sha(`worker-host:${run.toLowerCase()}`).slice(0, 8), 16) % 20000;
  const blocker = createServer(socket => socket.destroy());
  await new Promise((done, reject) => { blocker.once('error', reject); blocker.listen({ host: '127.0.0.1', port, exclusive: true }, done); });
  let collision;
  try { collision = await execute([launcher, '--root', run]); } finally { await new Promise(done => blocker.close(done)); }
  assert.notEqual(collision.code, 0); assert.match(collision.stderr, /Preflight workerHost lease port/);
  assert(!await exists(resolve(run, 'absolute-budget.json'))); assert(!await exists(resolve(run, 'STOP')));
  const launched = await execute([launcher, '--root', run]); assert.equal(launched.code, 0, launched.stderr);
  const firstDispatch = JSON.parse(launched.stdout.trim()), budgetBytes = await readFile(resolve(run, 'absolute-budget.json'));
  const duplicate = await execute([launcher, '--root', run]); assert.notEqual(duplicate.code, 0); assert(!await exists(resolve(run, 'STOP')));
  await writeFile(resolve(run, 'PAUSE'), 'Bounded recovery fixture explicit pause.\n');
  await until(async () => unseal(await json(resolve(run, 'supervisor-state.json'))).status === 'PAUSED');
  const paused = unseal(await json(resolve(run, 'supervisor-state.json'))); assert(paused.progress_units > 0);
  await writeFile(resolve(run, 'units', units[0].id, 'checkpoint.json.incomplete.tmp'), '{');
  const resumed = await execute([launcher, '--root', run, '--resume']); assert.equal(resumed.code, 0, resumed.stderr);
  const resumedDispatch = JSON.parse(resumed.stdout.trim()); assert.notEqual(resumedDispatch.supervisorPid, firstDispatch.supervisorPid);
  assert.equal(await hashFile(resolve(run, 'absolute-budget.json')), sha(budgetBytes));
  await until(async () => {
    const state = unseal(await json(resolve(run, 'supervisor-state.json')));
    assert(!['FATAL', 'RETRY_EXHAUSTED', 'BUDGET_EXHAUSTED'].includes(state.status), JSON.stringify(state)); return state.status === 'COMPLETE';
  }, 45000);
  await until(async () => unseal(await json(resolve(run, 'original-deadline-guard.json'))).status === 'COMPLETE_BEFORE_ORIGINAL_DEADLINE');
  const supervisorState = unseal(await json(resolve(run, 'supervisor-state.json'))); assert.equal(supervisorState.abnormal_exits, 3);
  const events = (await readFile(resolve(run, 'supervisor-events.jsonl'), 'utf8')).trim().split(/\r?\n/).map(line => JSON.parse(line));
  assert.equal(events.filter(event => event.type === 'WORKER_EXIT' && event.code === 86).length, 3);
  assert((await readdir(resolve(run, 'interrupted-writes'))).length > 0);
  const final = unseal(await json(resolve(run, 'verification.json'))); assert.equal(final.status, 'COMPLETE_RECOVERY_FIXTURE_CONTINUATIONS_AND_NATIVE_REPLAY');
  assert.equal(final.evidenceTier, 'RECOVERY-FIXTURE'); assert.equal(final.completed, 48); assert.equal(final.audited, 48);
  const committedBefore = new Map(await Promise.all([...final.resultRefs, ...final.auditRefs].map(async ref => [ref.path, await readFile(resolve(run, ref.path))])));
  await directBudget(clean); const control = await execute([worker, 'run', '--root', clean], { LIFELINE_SUPERVISOR_ATTEMPT: 'fixture-direct-control' });
  assert.equal(control.code, 0, control.stderr);
  const expected = unseal(await json(resolve(clean, 'verification.json'))); assert.deepEqual(final, expected);
  for (const [path, bytes] of committedBefore) assert.equal(await hashFile(resolve(clean, path)), sha(bytes), 'Recovered results must equal uninterrupted results byte for byte');
  const again = await execute([launcher, '--root', run]); assert.equal(again.code, 0, again.stderr); assert.equal(JSON.parse(again.stdout).status, 'ALREADY_COMPLETE_VERIFIED');
  for (const [path, bytes] of committedBefore) assert.equal(await hashFile(resolve(run, path)), sha(bytes));
  const corrupt = await prepare('corrupt-checkpoint'); await directBudget(corrupt);
  const interrupted = await execute([worker, 'run', '--root', corrupt, '--crash-after-actions', '1'], { LIFELINE_SUPERVISOR_ATTEMPT: 'fixture-interrupt' });
  assert.equal(interrupted.code, 86, interrupted.stderr);
  const cp = resolve(corrupt, 'units', units[0].id, 'checkpoint.json'); const rawCp = await json(cp);
  const validCheckpoint = unseal(rawCp);
  await atomic(cp, seal({ ...validCheckpoint, schema: 'lifeline-teacher-qualification-unit-checkpoint-v2' }));
  const oldCheckpoint = await execute([worker, 'run', '--root', corrupt], { LIFELINE_SUPERVISOR_ATTEMPT: 'fixture-old-checkpoint-schema' });
  assert.equal(oldCheckpoint.code, 78); assert.match(oldCheckpoint.stderr, /Qualification checkpoint schema mismatch/);
  rawCp.actions[0].actor = -99; await atomic(cp, rawCp);
  const corruptResult = await execute([worker, 'run', '--root', corrupt], { LIFELINE_SUPERVISOR_ATTEMPT: 'fixture-corrupt' });
  assert.equal(corruptResult.code, 78); assert.match(corruptResult.stderr, /Corrupt data integrity/);
  const { integrity: ignored, ...resealedCp } = rawCp; await atomic(cp, seal(resealedCp));
  const badActor = await execute([worker, 'run', '--root', corrupt], { LIFELINE_SUPERVISOR_ATTEMPT: 'fixture-resealed-corrupt' });
  assert.equal(badActor.code, 78); assert.match(badActor.stderr, /AssertionError/);
  const oldResultRun = await prepare('old-result-schema'); await directBudget(oldResultRun);
  const oldResultStart = await execute([worker, 'run', '--root', oldResultRun, '--crash-after-results', '1'], { LIFELINE_SUPERVISOR_ATTEMPT: 'fixture-first-result' });
  assert.equal(oldResultStart.code, 86, oldResultStart.stderr);
  const oldResultPath = resolve(oldResultRun, 'units', units[0].id, 'result.json'), validResult = unseal(await json(oldResultPath));
  await atomic(oldResultPath, seal({ ...validResult, schema: 'lifeline-teacher-qualification-unit-v2' }));
  const oldResult = await execute([worker, 'run', '--root', oldResultRun], { LIFELINE_SUPERVISOR_ATTEMPT: 'fixture-old-result-schema' });
  assert.equal(oldResult.code, 78); assert.match(oldResult.stderr, /Qualification result schema mismatch/);
  const drift = await prepare('source-drift'); await directBudget(drift); await writeFile(sentinel, 'CHANGED-FIXTURE-INPUT\n');
  const driftResult = await execute([worker, 'run', '--root', drift], { LIFELINE_SUPERVISOR_ATTEMPT: 'fixture-drift' });
  assert.equal(driftResult.code, 78); assert.match(driftResult.stderr, /Frozen qualification input drift/); await writeFile(sentinel, 'recovery-fixture-only\n');
  const expired = await prepare('expired-budget'); await directBudget(expired, -1);
  const expiredResult = await execute([worker, 'run', '--root', expired], { LIFELINE_SUPERVISOR_ATTEMPT: 'fixture-expired' });
  assert.equal(expiredResult.code, 78); assert.match(expiredResult.stderr, /Original qualification budget exhausted/);
  const midDeadline = await prepare('mid-run-deadline', false, 50); await directBudget(midDeadline, 1500);
  const midResult = await execute([worker, 'run', '--root', midDeadline], { LIFELINE_SUPERVISOR_ATTEMPT: 'fixture-mid-deadline' });
  assert.equal(midResult.code, 75, midResult.stderr); assert(await exists(resolve(midDeadline, 'STOP')));
  const midProgress = await json(resolve(midDeadline, 'progress.json')); assert.equal(midProgress.status, 'STOPPED');
  assert(midProgress.progress_units > 0 && midProgress.progress_units < final.actions + 96);
  const frozenMismatch = await prepare('frozen-index-mismatch');
  const alteredProtocol = unseal(await json(resolve(frozenMismatch, 'protocol.json'))); alteredProtocol.frozen['GameEngine.js'] = '0'.repeat(64);
  await atomic(resolve(frozenMismatch, 'protocol.json'), seal(alteredProtocol)); await directBudget(frozenMismatch);
  const mismatch = await execute([worker, 'run', '--root', frozenMismatch], { LIFELINE_SUPERVISOR_ATTEMPT: 'fixture-index-mismatch' });
  assert.equal(mismatch.code, 78); assert.match(mismatch.stderr, /Frozen runtime index differs/);
  const rows = await Promise.all(final.resultRefs.map(async ref => unseal(await json(resolve(run, ref.path)))));
  const truncatedRows = rows.map(row => ({ ...row, terminal: false, truncated: true, outcome: null }));
  const truncation = qualificationSummary(truncatedRows); assert.equal(truncation.passed, false);
  assert(truncation.byResponse.every(row => row.teacherMinusMedium === null && row.teacherMinusGnn === null));
  const report = { schema: 'lifeline-teacher-qualification-v3-recovery-verification-v1', status: 'PASS_BOUNDED_TEACHER_QUALIFICATION_RECOVERY',
    evidenceTier: 'RECOVERY-FIXTURE', checks: ['occupied-host-port-rejected-before-budget', 'duplicate-launch-does-not-stop-active-worker',
      'actual-new-supervisor-acknowledgement', 'PAUSE-resume-original-budget-byte-identical', 'durable-action-crash-recovery',
      'durable-result-crash-recovery', 'durable-audit-crash-recovery', 'monotonic-progress-after-all-restarts', 'incomplete-write-quarantined',
      'all-results-and-audits-byte-identical-to-uninterrupted-control', 'completed-rerun-preserves-evidence', 'corrupt-checkpoint-rejected',
      'resealed-invalid-transition-rejected', 'resealed-v2-checkpoint-schema-rejected', 'resealed-v2-result-schema-rejected',
      'source-input-drift-rejected', 'expired-original-budget-rejected',
      'worker-self-stops-at-original-deadline-without-guard', 'frozen-runtime-index-protocol-mismatch-rejected',
      'truncations-have-null-outcome-and-fail-qualification', 'fixture-cannot-masquerade-as-real-qualification'],
    workerSha256: implementations[worker], launcherSha256: implementations[launcher], supervisorSha256: implementations[supervisor],
    guardSha256: implementations[guard], testSha256: await hashFile(new URL(import.meta.url)),
    actions: final.actions, completed: final.completed, audited: final.audited, attempts: supervisorState.attempts,
    abnormalExits: supervisorState.abnormal_exits, pausedAtProgress: paused.progress_units,
    originalBudgetSha256: sha(budgetBytes), originalDeadlineEpochMs: unseal(JSON.parse(budgetBytes)).originalDeadlineEpochMs,
    maximumFixtureWallMs: 180000, elapsedMs: Date.now() - started, localFixtureRoot: root, command: process.argv,
    boundary: 'Synthetic reachable size-5 states, identical forced first choices, frozen runtime. No real labels, real 48-state qualification, model fitting, large-board performance, or strength claim.' };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); console.log(JSON.stringify(report));
} finally {
  clearTimeout(watchdog);
  for (const run of supervised) {
    const raw = await json(resolve(run, 'supervisor-state.json'), true).catch(() => null);
    if (raw && !['COMPLETE', 'FATAL', 'RETRY_EXHAUSTED', 'STOPPED', 'BUDGET_EXHAUSTED'].includes(unseal(raw).status)) await writeFile(resolve(run, 'STOP'), 'Recovery test ended; stop fixture.\n').catch(() => {});
  }
  for (const child of children) child.kill();
}
