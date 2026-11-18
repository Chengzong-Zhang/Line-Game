// One observed PASS state: freeze an official single-label job or summarize it.
// Never launches a supervisor, fits a model, or changes existing evidence.
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, open, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { assertCompletedTrainingLabel, compareDefensiveValues, DEFENSIVE_TRAINING_CONTRACT } from '../web前端/DefensiveTrainingTeacher.js';
import { engineFromTrainingState, SOURCES } from './defensive-training-data-v1.mjs';
import { sourceClosure } from './prepare-product-teacher-pilot-20261118.mjs';
import { supervisorIdentityPaths } from './prepare-defensive-night-campaign-20261118.mjs';

const self = fileURLToPath(import.meta.url), root = resolve(dirname(self), '../..');
const base = resolve(root, 'working/tmp/high-level-ai-20261117');
const evaluation = resolve(base, 'night-standard-g11-20261118-eval-v1');
const configPath = resolve(base, 'arena/relation-development-plan-bAqfud/config.json');
const forensicPath = resolve(base, 'relation-candidate-pass-forensic-lLBps5/result.json');
const checkpointPath = resolve(evaluation, 'checkpoint.json'), replayPath = resolve(evaluation, 'native-replay-verification.json');
const producer = resolve(root, 'web/tools/defensive-training-data-v1.mjs');
const wrapper = resolve(root, 'web/tools/supervise-ai-experiment-20261117.mjs');
const supervisor = resolve(root, 'web/tools/supervise-three-player-job.mjs');
const guardian = resolve(root, 'web/tools/windows-job-guardian-20261117.ps1');
const oldDeadline = 1794981188343, sampleId = 'observed-candidate-pass-d';
const expected = { checkpoint: 'af6c70ce8fe870a2d8d3605608fff6dc6509d3177dd2511ef5b48bd8eb451032',
  replay: '8d6a05cd6051ab02e9a30618229ed7f33198589e1e049d0599185c44c4069296',
  config: '6a75373fd95cca9dabeaf8854672e0aed323fe06bccc5912c85afefe3399eebb',
  forensic: 'fcff7f98d0af35b7e3d672b3fec008cec85b6b548765222aba0fef83edcc50eb',
  state: '9aaa9ab61f2f06cfb3c67a0b1d739ac8c692924a8ce97b5781a5a2de03bd4f55',
  mask: '296d39152031c8474bf6e19e8dc386eec2764378c70f7c707f7942c46cddfa44' };
const sha = value => createHash('sha256').update(value).digest('hex'), digest = value => sha(JSON.stringify(value));
const bytes = value => Buffer.from(`${JSON.stringify(value)}\n`), same = isDeepStrictEqual;
const check = (ok, message) => { if (!ok) throw Error(message); };
const unseal = value => { const { integrity, ...body } = value ?? {}; check(integrity === digest(body), 'Invalid evidence seal'); return body; };
const norm = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
const within = (path, parent) => norm(path).startsWith(`${norm(parent)}${sep}`);
const hashes = async paths => { const out = {}; for (const path of [...new Set(paths)].sort()) out[path] = sha(await readFile(path)); return out; };
async function exclusive(path, data) { const file = await open(path, 'wx'); try { await file.writeFile(data); await file.sync(); } finally { await file.close(); } }
async function optional(path) { try { return JSON.parse(await readFile(path)); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }

async function originalState() {
  const [cpRaw, replayRaw, configRaw, forensicRaw] = await Promise.all([checkpointPath, replayPath, configPath, forensicPath].map(path => readFile(path)));
  check(sha(cpRaw) === expected.checkpoint && sha(replayRaw) === expected.replay
    && sha(configRaw) === expected.config && sha(forensicRaw) === expected.forensic, 'Original evidence drift');
  const cp = unseal(JSON.parse(cpRaw)), replay = JSON.parse(replayRaw), config = JSON.parse(configRaw), forensic = JSON.parse(forensicRaw);
  check(replay.status === 'PASS' && replay.checkpointHash === expected.checkpoint && replay.configHash === expected.config
    && replay.units === 649 && replay.plannedGames === 16 && cp.units === 649 && cp.games.length === 16
    && forensic.schema === 'relation-candidate-pass-forensic-v1' && forensic.gameId === 'opening-d-black-1-white-0'
    && forensic.actionNumber === 6 && forensic.beforeSha256 === expected.state && forensic.actor === 'WHITE'
    && forensic.legalNonPassCount === 3 && forensic.passForced === false && forensic.consecutiveSkipsBefore === 0,
  'Original PASS evidence mismatch');
  const matches = cp.games.flatMap(game => game.actions.flatMap((action, i) =>
    action.profileIndex === 0 && action.type === 'pass' ? [{ game, action, index: i }] : []));
  check(matches.length === 1 && matches[0].game.id === forensic.gameId && matches[0].index === 5, 'Expected unique observed candidate PASS');
  const { game, action, index } = matches[0], opening = config.openings.find(item => item.id === game.opening.id);
  const engine = new GameEngine(config.settings); engine._isReplayingBatch = true;
  for (const [i, move] of opening.actions.entries()) {
    check(!engine.gameOver && engine.currentPlayer === move.actor, 'Opening actor mismatch');
    const before = digest(serializeEngineState(engine)), result = engine.playMove(move.point);
    check(result.success && same(game.opening.steps[i], { ...move, before, after: digest(serializeEngineState(engine)) }), 'Opening replay mismatch');
  }
  check(same(serializeEngineState(engine), game.opening.state) && digest(serializeEngineState(engine)) === game.opening.stateHash,
    'Opening state mismatch');
  for (const item of game.actions.slice(0, index)) {
    check(!engine.gameOver && engine.currentPlayer === item.actor && digest(serializeEngineState(engine)) === item.before, 'Action pre-state mismatch');
    const result = item.type === 'pass' ? engine.skipTurn() : item.type === 'move' ? engine.playMove(item.point) : null;
    check(result?.success && digest(serializeEngineState(engine)) === item.after, 'Action post-state mismatch');
  }
  const state = serializeEngineState(engine), stateHash = digest(state), evidence = action.workerEvidence;
  check(stateHash === expected.state && action.before === stateHash && engine.currentPlayer === 'WHITE' && !engine.gameOver
    && state.consecutiveSkips === 0 && action.point === null && evidence?.selectedIndex === 66
    && evidence.stateHash === stateHash && evidence.legalMaskSha256 === expected.mask
    && evidence.candidateSha256 === forensic.candidateSha256 && evidence.actor === 'WHITE'
    && evidence.requestId === `${game.id}-${index}` && evidence.point === null, 'Original neural PASS mismatch');
  const legal = engine.getLegalMoves().map(move => [...move.point]), mask = Array(67).fill(false);
  for (const point of legal) mask[engine._keyToIdx.get(point.join(','))] = true;
  mask[66] = true;
  check(digest(mask) === expected.mask && legal.length === 3
    && same(legal.map(x => x.join(',')).sort(), forensic.alternatives.NONTERMINAL.points.map(x => x.join(',')).sort()),
  'Native legal mask/forensic alternatives mismatch');
  const passClone = engineFromTrainingState(state);
  check(passClone.skipTurn().success && digest(serializeEngineState(passClone)) === action.after && action.after === forensic.afterSha256,
    'Recorded PASS transition mismatch');
  for (const path of SOURCES.map(path => resolve(root, path))) {
    const hash = sha(await readFile(path));
    check(replay.sourceHashes[path] === hash && forensic.sourceHashes[path] === hash, `Producer source drift: ${path}`);
  }
  return { state, legal, forensic, config, actionEvidence: evidence };
}

async function prepare(path) {
  check(process.platform === 'win32' && !process.env.NODE_OPTIONS && !process.env.NODE_PATH && !process.execArgv.length,
    'Expected unmodified Windows Node runtime');
  check(isAbsolute(path ?? '') && within(path, base), 'Use an absolute new local diagnostic path');
  const realBase = await realpath(base), parent = await realpath(dirname(path));
  check(norm(parent) === norm(realBase) || within(parent, realBase), 'Diagnostic path escapes workspace');
  const original = await originalState(), closure = await sourceClosure();
  const paths = [...new Set([...closure.files, self, resolve(root, 'web/tools/prepare-defensive-night-campaign-20261118.mjs'),
    checkpointPath, replayPath, configPath, forensicPath])].sort(), sourceHashes = await hashes(paths);
  const started = Date.now(), deadline = Math.min(started + 240000, oldDeadline), seconds = Math.floor((deadline - started) / 1000);
  check(seconds > 0 && deadline <= started + 240000 && deadline <= oldDeadline, 'No diagnostic time remains');
  const run = resolve(path), inputPath = resolve(run, 'input.json'), jobPath = resolve(run, 'job.json');
  const prepPath = resolve(run, 'preparation.json'), readyPath = resolve(run, 'frozen-ready.json');
  const inputBytes = bytes([{ id: sampleId, split: 'train', state: original.state }]);
  const job = { schema: 'lifeline-supervised-job-v1', run_root: run, cwd: root,
    command: [process.execPath, producer, '--input', inputPath, '--run-root', run, '--max-new-units', '1', '--max-seconds', '240',
      '--max-nodes-per-label', '1000000', '--time-ms-per-label', '90000',
      '--max-verification-nodes-per-label', '1000000', '--verification-time-ms-per-label', '120000'],
    identity_files: [...new Set([wrapper, ...paths, inputPath, readyPath])], absolute_deadline_epoch_ms: deadline,
    max_wall_seconds: seconds, worker_wall_seconds: seconds, max_restarts: 1, max_no_progress_exits: 2, poll_ms: 1000, stop_grace_seconds: 5 };
  check(same(await hashes(paths), sourceHashes), 'Diagnostic sources changed before freeze');
  await mkdir(run); check(within(await realpath(run), realBase), 'Diagnostic output escaped workspace');
  await exclusive(inputPath, inputBytes);
  const jobBytes = bytes(job); await exclusive(jobPath, jobBytes);
  const body = { schema: 'observed-pass-single-teacher-preparation-v1', started_epoch_ms: started, deadline_epoch_ms: deadline,
    old_deadline_epoch_ms: oldDeadline, input_sha256: sha(inputBytes), job_sha256: sha(jobBytes), source_hashes: sourceHashes,
    original: { game_id: original.forensic.gameId, action_number: original.forensic.actionNumber, before_sha256: expected.state,
      mask_sha256: expected.mask, after_sha256: original.forensic.afterSha256, pass_probability: original.forensic.candidatePassProbability,
      legal_nonpass: original.legal, candidate_sha256: original.forensic.candidateSha256 },
    scope: 'Single diagnostic label only; no automatic fitting; bounded-horizon teacher is not a global-optimality certificate.' };
  const prepBytes = bytes({ ...body, integrity: digest(body) }); await exclusive(prepPath, prepBytes);
  const readyBytes = bytes({ schema: 'observed-pass-single-teacher-ready-v1', input_sha256: sha(inputBytes),
    job_sha256: sha(jobBytes), preparation_sha256: sha(prepBytes) });
  const powershell = resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), identityFiles = {};
  for (const p of supervisorIdentityPaths(job, [supervisor, guardian, powershell, process.execPath]))
    identityFiles[p] = norm(p) === norm(readyPath) ? sha(readyBytes) : sha(await readFile(p));
  const identity = digest({ raw_job_sha256: sha(jobBytes), identity_files: identityFiles });
  const launch = { schema: 'observed-pass-single-teacher-launch-v1', raw_job_sha256: sha(jobBytes),
    expected_supervisor_identity: identity, expected_identity_files: identityFiles,
    limitation: 'Actual supervisor-state identity must be independently compared.' };
  await exclusive(resolve(run, 'launch-identity.json'), bytes({ ...launch, integrity: digest(launch) }));
  check(same(await hashes(paths), sourceHashes) && sha(await readFile(inputPath)) === sha(inputBytes)
    && sha(await readFile(jobPath)) === sha(jobBytes) && sha(await readFile(prepPath)) === sha(prepBytes)
    && Date.now() < deadline, 'Diagnostic freeze drift or deadline');
  await exclusive(readyPath, readyBytes);
  console.log(JSON.stringify({ status: 'FROZEN_NOT_STARTED', run_root: run, deadline_epoch_ms: deadline,
    expected_supervisor_identity: identity, state_sha256: expected.state, legal_nonpass: original.legal }));
}

async function summarize(path) {
  check(isAbsolute(path ?? '') && within(path, base) && within(await realpath(path), await realpath(base)), 'Use the absolute diagnostic path');
  const run = resolve(path), read = name => readFile(resolve(run, name));
  const [inputRaw, jobRaw, prepRaw, readyRaw, launchRaw] = await Promise.all(
    ['input.json', 'job.json', 'preparation.json', 'frozen-ready.json', 'launch-identity.json'].map(read));
  const prep = unseal(JSON.parse(prepRaw)), ready = JSON.parse(readyRaw), launch = unseal(JSON.parse(launchRaw));
  const rows = JSON.parse(inputRaw), job = JSON.parse(jobRaw);
  check(prep.schema === 'observed-pass-single-teacher-preparation-v1' && ready.schema === 'observed-pass-single-teacher-ready-v1'
    && prep.input_sha256 === sha(inputRaw) && ready.input_sha256 === sha(inputRaw)
    && prep.job_sha256 === sha(jobRaw) && ready.job_sha256 === sha(jobRaw) && launch.raw_job_sha256 === sha(jobRaw)
    && ready.preparation_sha256 === sha(prepRaw) && prep.deadline_epoch_ms <= prep.started_epoch_ms + 240000
    && prep.deadline_epoch_ms <= oldDeadline && job.absolute_deadline_epoch_ms === prep.deadline_epoch_ms
    && rows.length === 1 && rows[0].id === sampleId && rows[0].split === 'train' && digest(rows[0].state) === expected.state,
  'Diagnostic freeze mismatch');
  check(same(await hashes(Object.keys(prep.source_hashes)), prep.source_hashes), 'Frozen diagnostic source changed');
  const supervisorRaw = await optional(resolve(run, 'supervisor-state.json'));
  const state = supervisorRaw ? unseal(supervisorRaw) : null;
  if (state) check(state.identity === launch.expected_supervisor_identity, 'Supervisor identity mismatch');
  const progress = await optional(resolve(run, 'progress.json')), cpRaw = await optional(resolve(run, 'checkpoint.json'));
  const cp = cpRaw ? unseal(cpRaw) : null, incomplete = await optional(resolve(run, 'incomplete-search.json'));
  const report = { schema: 'observed-pass-single-teacher-result-v1', observedUtc: new Date().toISOString(),
    scope: 'One observed state; exact only within the teacher finite horizon and paranoid opponent model.',
    supervisor_status: state?.status ?? 'NOT_STARTED', producer_status: progress?.status ?? 'NOT_STARTED',
    state_sha256: expected.state, original: prep.original, result: 'UNKNOWN', reason: 'INCOMPLETE_OR_UNVERIFIED' };
  if (state?.status === 'COMPLETE' && progress?.status === 'COMPLETE') {
    const manifestBytes = await read('manifest.json'), manifest = JSON.parse(manifestBytes);
    check(cp && cp.units === 1 && cp.completed.length === 1 && cp.identity === progress.identity
      && progress.progress_units === 1 && state.progress_units === 1 && state.worker_identity === cp.identity
      && manifest.status === 'COMPLETE_DATA_NOT_TRAINED' && manifest.identity === cp.identity
      && manifest.input_sha256 === sha(inputRaw) && manifest.samples.length === 1
      && manifest.samples[0].id === sampleId && manifest.samples[0].path === `samples/${sampleId}.json`
      && same(manifest.samples[0], cp.completed[0]), 'Producer completion mismatch');
    const sampleBytes = await read(manifest.samples[0].path), sample = unseal(JSON.parse(sampleBytes));
    check(sha(sampleBytes) === manifest.samples[0].sha256 && sample.identity === cp.identity && sample.id === sampleId
      && sample.split === 'train' && sample.sourceStateHash === expected.state && same(sample.sourceState, rows[0].state), 'Teacher sample mismatch');
    const label = assertCompletedTrainingLabel(sample.label), engine = engineFromTrainingState(rows[0].state);
    const legal = [...engine.getLegalMoves().map(move => move.point.join(',')), 'PASS'].sort();
    check(label.actor === 'WHITE' && label.rulesVersion === 'territory-v3' && label.search.complete
      && label.search.allRootScoresExact && same([...label.legalActionKeys].sort(), legal) && legal.length === 4,
    'Incomplete teacher root coverage');
    const pass = label.moves.find(move => move.point === null);
    const best = label.moves.reduce((a, b) => compareDefensiveValues(b.value, a.value) > 0 ? b : a);
    check(pass && label.moves.every(move => [-1, 0, 1].includes(move.value[0])), 'Invalid teacher terminal dimension');
    const values = label.moves.map(move => ({ point: move.point, value: move.value, target: move.target }));
    const hasAvoidance = label.moves.some(move => move.value[0] >= 0);
    const firstDimension = !hasAvoidance ? 'ALL_ROOTS_TERMINAL_LOSS_WITHIN_TEACHER_HORIZON'
      : pass.value[0] === -1 ? 'PASS_LOSS_BUT_OTHER_ROOT_NOT_LOSS_WITHIN_TEACHER_HORIZON'
      : 'PASS_NOT_A_FIRST_DIMENSION_LOSS';
    Object.assign(report, { result: 'COMPLETE_QUALIFIED', reason: null,
      horizon: { requestedDepth: label.search.requestedDepth, requiredDepth: label.search.requiredDepth,
        completedDepth: label.search.completedDepth, maxReachedPly: label.search.maxReachedPly, nodes: label.search.nodes },
      pass: { value: pass.value, target: pass.target, isBest: pass.target > 0 },
      alternatives: values.filter(move => move.point !== null), bestActions: values.filter(move => move.target > 0),
      bestValue: best.value, firstDimension,
      firstDimensionExplanation: firstDimension === 'ALL_ROOTS_TERMINAL_LOSS_WITHIN_TEACHER_HORIZON'
        ? 'All roots are losses in the fully completed finite-horizon paranoid minimax; this alone does not attribute the loss to PASS.'
        : firstDimension === 'PASS_LOSS_BUT_OTHER_ROOT_NOT_LOSS_WITHIN_TEACHER_HORIZON'
          ? 'PASS has first dimension -1 while another root has 0 or +1; 0 can mean a nonterminal horizon leaf or a draw, not a global win.'
          : 'PASS does not have a first-dimension -1 while another root avoids it; inspect the remaining lexicographic dimensions.',
      sample_sha256: sha(sampleBytes), manifest_sha256: sha(manifestBytes) });
  } else if (incomplete) {
    check(incomplete.sampleId === sampleId && incomplete.label === null && incomplete.search?.complete === false
      && (!progress?.identity || incomplete.identity === progress.identity),
      'Invalid incomplete diagnostic evidence');
    report.reason = incomplete.search.incompleteReason ?? incomplete.status;
  } else if (progress?.status === 'COMPLETE') {
    report.reason = 'SUPERVISOR_COMPLETION_NOT_VERIFIED';
  }
  const output = await mkdtemp(resolve(run, 'pass-teacher-analysis-'));
  await writeFile(resolve(output, 'result.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ output, report }));
}
const args = process.argv.slice(2);
check(args.length === 2 && ['--prepare', '--summarize'].includes(args[0]), 'Usage: node diagnose-pass-teacher-single-20261118.mjs --prepare|--summarize ABS_RUN');
if (args[0] === '--prepare') await prepare(args[1]); else await summarize(args[1]);
