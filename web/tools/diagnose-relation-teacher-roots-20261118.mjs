// Isolated two-position diagnostic: --prepare freezes, --summarize reads results.
// Neither mode starts training, a campaign worker, or a supervisor.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, open, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { assertCompletedTrainingLabel, compareDefensiveValues, DEFENSIVE_TRAINING_CONTRACT } from '../web前端/DefensiveTrainingTeacher.js';
import { fastPolicyCandidates } from '../web前端/MultiplayerSearch.js';
import { engineFromTrainingState } from './defensive-training-data-v1.mjs';
import { encodeDefensiveNeuralPosition } from './defensive-neural-encoder-v1.mjs';
import { defensiveNeuralScores } from './defensive-neural-inference-v1.mjs';
import { prepareRelationAssets } from './relation-arena-adapter-20261118.mjs';
import { sourceClosure } from './prepare-product-teacher-pilot-20261118.mjs';
import { supervisorIdentityPaths } from './prepare-defensive-night-campaign-20261118.mjs';

const self = fileURLToPath(import.meta.url), root = resolve(dirname(self), '../..');
const base = resolve(root, 'working/tmp/high-level-ai-20261117');
const evalRoot = resolve(base, 'night-standard-g11-20261118-eval-v1');
const draftRoot = resolve(base, 'arena/relation-development-plan-bAqfud');
const campaign = resolve(root, 'web/tools/defensive-data-campaign-v1.mjs');
const wrapper = resolve(root, 'web/tools/supervise-ai-experiment-20261117.mjs');
const supervisor = resolve(root, 'web/tools/supervise-three-player-job.mjs');
const guardian = resolve(root, 'web/tools/windows-job-guardian-20261117.ps1');
const totalDeadline = 1794981188343;
const expectedCheckpoint = 'af6c70ce8fe870a2d8d3605608fff6dc6509d3177dd2511ef5b48bd8eb451032';
const expectedReplay = '8d6a05cd6051ab02e9a30618229ed7f33198589e1e049d0599185c44c4069296';
const expectedConfig = '6a75373fd95cca9dabeaf8854672e0aed323fe06bccc5912c85afefe3399eebb';
const sha = b => createHash('sha256').update(b).digest('hex'), digest = x => sha(JSON.stringify(x));
const data = x => Buffer.from(`${JSON.stringify(x)}\n`);
const check = (ok, message) => { if (!ok) throw Error(message); };
const same = isDeepStrictEqual;
const unseal = value => { const { integrity, ...body } = value ?? {}; check(integrity === digest(body), 'Invalid evidence seal'); return body; };
const norm = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
const within = (path, parent) => norm(path).startsWith(`${norm(parent)}${sep}`);
const hashFiles = async paths => { const result = {}; for (const path of [...new Set(paths)].sort()) result[path] = sha(await readFile(path)); return result; };
async function exclusive(path, bytes) { const f = await open(path, 'wx'); try { await f.writeFile(bytes); await f.sync(); } finally { await f.close(); } }
async function optional(path) { try { return JSON.parse(await readFile(path)); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }

async function extract() {
  const cpBytes = await readFile(resolve(evalRoot, 'checkpoint.json'));
  const replayBytes = await readFile(resolve(evalRoot, 'native-replay-verification.json'));
  const configBytes = await readFile(resolve(draftRoot, 'config.json'));
  check(sha(cpBytes) === expectedCheckpoint && sha(replayBytes) === expectedReplay && sha(configBytes) === expectedConfig,
    'Frozen arena checkpoint, native replay or config drift');
  const cp = unseal(JSON.parse(cpBytes)), replay = JSON.parse(replayBytes), config = JSON.parse(configBytes);
  const prep = unseal(JSON.parse(await readFile(resolve(evalRoot, 'preparation.json'))));
  const progress = JSON.parse(await readFile(resolve(evalRoot, 'progress.json')));
  const state = unseal(JSON.parse(await readFile(resolve(evalRoot, 'supervisor-state.json'))));
  const launch = unseal(JSON.parse(await readFile(resolve(evalRoot, 'launch-identity.json'))));
  check(replay.status === 'PASS' && replay.checkpointHash === sha(cpBytes) && replay.configHash === sha(configBytes)
    && replay.units === 649 && replay.plannedGames === 16 && replay.games.length === 16
    && cp.units === 649 && cp.games.length === 16 && cp.games.every(game => game.result?.status === 'terminal')
    && progress.status === 'COMPLETE' && progress.identity === cp.identity && progress.progress_units === cp.units
    && state.status === 'COMPLETE' && state.worker_identity === cp.identity && state.identity === launch.expected_supervisor_identity
    && prep.config_sha256 === sha(configBytes) && prep.deadline_epoch_ms === totalDeadline
    && config.schema === 'lifeline-baseline-arena-v5-relation' && config.profiles[0]?.strategy === 'relation-policy-g11-v1',
  'Arena evidence is not the completed replayed evaluation');
  const assets = await prepareRelationAssets(config), candidate = assets.byProfile[0];
  const rows = [], selections = [];
  for (const [openingId, split] of [['c', 'train'], ['d', 'validation']]) {
    const games = cp.games.filter(game => game.opening?.id === openingId && game.actions?.[0]?.profileIndex === 0);
    check(games.length === 4, `Expected four candidate-first ${openingId} games`);
    const opening = config.openings.find(item => item.id === openingId), first = games[0].actions[0];
    const engine = new GameEngine(config.settings); engine._isReplayingBatch = true;
    check(opening?.actions?.length === 2, 'Unexpected opening');
    for (const [index, action] of opening.actions.entries()) {
      check(engine.currentPlayer === action.actor && !engine.gameOver, 'Opening actor mismatch');
      const before = digest(serializeEngineState(engine)), result = engine.playMove(action.point);
      const after = digest(serializeEngineState(engine)), step = games[0].opening.steps[index];
      check(result.success && same(step, { ...action, before, after }), 'Native opening replay mismatch');
    }
    const serialized = serializeEngineState(engine), stateHash = digest(serialized);
    check(!engine.gameOver && stateHash === games[0].opening.stateHash && same(serialized, games[0].opening.state)
      && first.actor === engine.currentPlayer && first.before === stateHash && first.profileIndex === 0
      && first.workerEvidence?.stateHash === stateHash && first.workerEvidence?.candidateSha256 === candidate.candidateSha256
      && first.workerEvidence?.receiptSha256 === candidate.receiptSha256 && first.workerEvidence?.manifestSha256 === candidate.manifestSha256
      && first.workerEvidence?.candidateIdentity === candidate.identity && same(first.point, first.workerEvidence.point)
      && (first.type === 'pass' && first.point === null || first.type === 'move'
        && engine.getLegalMoves().some(move => same(move.point, first.point))), 'Candidate opening evidence mismatch');
    if (openingId === 'c') check(same(first.point, [8, 0]), 'Unexpected c candidate action');
    for (const game of games) {
      const action = game.actions[0], evidence = action.workerEvidence;
      check(game.opening.stateHash === stateHash && same(game.opening.state, serialized)
        && action.before === stateHash && action.actor === first.actor && action.type === first.type && same(action.point, first.point)
        && evidence?.candidateSha256 === candidate.candidateSha256 && evidence.logitsSha256 === first.workerEvidence.logitsSha256
        && evidence.legalMaskSha256 === first.workerEvidence.legalMaskSha256 && evidence.selectedIndex === first.workerEvidence.selectedIndex,
      'Candidate-first opening actions disagree across opponents');
    }
    const id = `diagnostic-opening-${openingId}`;
    rows.push({ id, split, state: serialized });
    selections.push({ id, openingId, split, stateHash, firstAction: { actor: first.actor, type: first.type,
      point: first.point, selectedIndex: first.workerEvidence.selectedIndex, logitsSha256: first.workerEvidence.logitsSha256,
      legalMaskSha256: first.workerEvidence.legalMaskSha256 }, games: games.map(game => game.id) });
  }
  return { rows, selections, config, assets, replay, checkpointSha256: sha(cpBytes), replaySha256: sha(replayBytes), configSha256: sha(configBytes) };
}

async function prepare(requested) {
  check(process.platform === 'win32' && !process.env.NODE_OPTIONS && !process.env.NODE_PATH && !process.execArgv.length,
    'Expected unmodified Windows Node runtime');
  check(isAbsolute(requested ?? '') && within(requested, base), 'Use an absolute new diagnostic path inside the workspace');
  const realBase = await realpath(base), parent = await realpath(dirname(requested));
  check(norm(parent) === norm(realBase) || within(parent, realBase), 'Output resolves outside workspace');
  const extracted = await extract(), closure = await sourceClosure();
  const originalPaths = ['checkpoint.json', 'native-replay-verification.json', 'preparation.json', 'progress.json',
    'supervisor-state.json', 'launch-identity.json'].map(name => resolve(evalRoot, name));
  const sources = [...new Set([...closure.files, self, ...Object.keys(extracted.assets.sourceHashes),
    resolve(root, 'web/tools/defensive-neural-encoder-v1.mjs'), resolve(root, 'web/tools/defensive-neural-inference-v1.mjs'),
    resolve(root, 'web/tools/relation-arena-adapter-20261118.mjs'), resolve(root, 'web/tools/relation-arena-worker-20261118.mjs'),
    resolve(root, 'web/tools/run-ai-baseline-arena-20261117.mjs'), resolve(draftRoot, 'config.json'), ...originalPaths])].sort();
  const sourceHashes = await hashFiles(sources);
  for (const path of sources) if (extracted.replay.sourceHashes?.[path])
    check(sourceHashes[path] === extracted.replay.sourceHashes[path], `Evaluation source drift: ${path}`);
  for (const [path, hash] of Object.entries(extracted.assets.sourceHashes)) check(sourceHashes[path] === hash, 'Candidate source drift');
  const start = Date.now(), deadline = Math.min(start + 8 * 60 * 1000, totalDeadline);
  const seconds = Math.floor((deadline - start) / 1000);
  check(seconds > 0 && deadline <= start + 480000 && deadline <= totalDeadline, 'Diagnostic window unavailable');
  const run = resolve(requested), inputPath = resolve(run, 'input.json'), planPath = resolve(run, 'plan.json');
  const metaPath = resolve(run, 'diagnostic-input-evidence.json'), jobPath = resolve(run, 'job.json');
  const prepPath = resolve(run, 'preparation.json'), readyPath = resolve(run, 'frozen-ready.json');
  const inputBytes = data(extracted.rows);
  const metadata = { schema: 'relation-teacher-root-diagnostic-input-v1', scope: 'Two observed development openings, diagnostic only; not a training dataset or global-optimality proof',
    arena_checkpoint_sha256: extracted.checkpointSha256, native_replay_sha256: extracted.replaySha256,
    arena_config_sha256: extracted.configSha256, candidate: extracted.assets.byProfile[0], selections: extracted.selections };
  const metaBytes = data(metadata);
  const plan = { schema: 'lifeline-defensive-campaign-plan-v1', scope: 'g11-duel-v3', input: inputPath, supervisor_job: jobPath,
    deadline_epoch_ms: deadline, max_interrupted_retries: 1, targets: { train: 1, validation: 1 },
    limits: { maxNodes: 1000000, timeMs: 90000, maxVerificationNodes: 1000000, verificationTimeMs: 120000 } };
  const job = { schema: 'lifeline-supervised-job-v1', run_root: run, cwd: root,
    command: [process.execPath, campaign, '--plan', planPath, '--run-root', run],
    identity_files: [...new Set([wrapper, ...sources, inputPath, planPath, metaPath, readyPath])],
    absolute_deadline_epoch_ms: deadline, max_wall_seconds: seconds, worker_wall_seconds: seconds,
    max_restarts: 2, max_no_progress_exits: 2, poll_ms: 1000, stop_grace_seconds: 5 };
  check(same(await hashFiles(sources), sourceHashes), 'Sources changed before diagnostic freeze');
  await mkdir(run); check(within(await realpath(run), realBase), 'Diagnostic run escapes workspace');
  const planBytes = data(plan), jobBytes = data(job);
  await exclusive(inputPath, inputBytes); await exclusive(metaPath, metaBytes); await exclusive(planPath, planBytes); await exclusive(jobPath, jobBytes);
  const body = { schema: 'relation-teacher-root-diagnostic-preparation-v1', created_epoch_ms: start, deadline_epoch_ms: deadline,
    original_total_deadline_epoch_ms: totalDeadline, input_sha256: sha(inputBytes), metadata_sha256: sha(metaBytes),
    plan_sha256: sha(planBytes), job_sha256: sha(jobBytes), source_hashes: sourceHashes,
    scope: 'Development diagnosis only; no automatic fit; unknown if incomplete; finite-horizon teacher is not global optimality.' };
  const prepBytes = data({ ...body, integrity: digest(body) }); await exclusive(prepPath, prepBytes);
  const readyBytes = data({ schema: 'relation-teacher-root-diagnostic-ready-v1', input_sha256: sha(inputBytes),
    metadata_sha256: sha(metaBytes), plan_sha256: sha(planBytes), job_sha256: sha(jobBytes), preparation_sha256: sha(prepBytes) });
  const powershell = resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), identityFiles = {};
  for (const path of supervisorIdentityPaths(job, [supervisor, guardian, powershell, process.execPath]))
    identityFiles[path] = norm(path) === norm(readyPath) ? sha(readyBytes) : sha(await readFile(path));
  const identity = digest({ raw_job_sha256: sha(jobBytes), identity_files: identityFiles });
  const launch = { schema: 'relation-teacher-root-diagnostic-launch-v1', raw_job_sha256: sha(jobBytes),
    expected_supervisor_identity: identity, expected_identity_files: identityFiles,
    limitation: 'Actual supervisor-state identity must be independently compared.' };
  await exclusive(resolve(run, 'launch-identity.json'), data({ ...launch, integrity: digest(launch) }));
  check(same(await hashFiles(sources), sourceHashes) && sha(await readFile(inputPath)) === sha(inputBytes)
    && sha(await readFile(metaPath)) === sha(metaBytes) && sha(await readFile(planPath)) === sha(planBytes)
    && sha(await readFile(jobPath)) === sha(jobBytes) && sha(await readFile(prepPath)) === sha(prepBytes)
    && Date.now() < deadline, 'Frozen diagnostic evidence drift or deadline');
  await exclusive(readyPath, readyBytes);
  console.log(JSON.stringify({ status: 'FROZEN_NOT_STARTED', run_root: run, deadline_epoch_ms: deadline,
    expected_supervisor_identity: identity, selections: extracted.selections.map(({ openingId, firstAction }) => ({ openingId, point: firstAction.point })) }));
}

async function summarize(requested) {
  check(isAbsolute(requested ?? '') && within(requested, base), 'Use an absolute diagnostic path inside the workspace');
  const run = await realpath(requested), realBase = await realpath(base);
  check(within(run, realBase), 'Diagnostic path escapes workspace');
  const read = async name => readFile(resolve(run, name));
  const inputBytes = await read('input.json'), metaBytes = await read('diagnostic-input-evidence.json');
  const planBytes = await read('plan.json'), jobBytes = await read('job.json'), prepBytes = await read('preparation.json');
  const ready = JSON.parse(await read('frozen-ready.json')), launch = unseal(JSON.parse(await read('launch-identity.json')));
  const prep = unseal(JSON.parse(prepBytes)), input = JSON.parse(inputBytes), metadata = JSON.parse(metaBytes);
  check(prep.schema === 'relation-teacher-root-diagnostic-preparation-v1' && ready.schema === 'relation-teacher-root-diagnostic-ready-v1'
    && ready.input_sha256 === sha(inputBytes) && prep.input_sha256 === sha(inputBytes)
    && ready.metadata_sha256 === sha(metaBytes) && prep.metadata_sha256 === sha(metaBytes)
    && ready.plan_sha256 === sha(planBytes) && prep.plan_sha256 === sha(planBytes)
    && ready.job_sha256 === sha(jobBytes) && prep.job_sha256 === sha(jobBytes) && launch.raw_job_sha256 === sha(jobBytes)
    && ready.preparation_sha256 === sha(prepBytes) && input.length === 2 && metadata.selections.length === 2
    && prep.deadline_epoch_ms <= prep.created_epoch_ms + 480000 && prep.deadline_epoch_ms <= totalDeadline,
  'Diagnostic freeze evidence mismatch');
  check(same(await hashFiles(Object.keys(prep.source_hashes)), prep.source_hashes), 'Diagnostic frozen source drift');
  const supervisorStateRaw = await optional(resolve(run, 'supervisor-state.json'));
  const supervisorState = supervisorStateRaw ? unseal(supervisorStateRaw) : null;
  if (supervisorState) check(supervisorState.identity === launch.expected_supervisor_identity, 'Supervisor identity mismatch');
  const checkpointRaw = await optional(resolve(run, 'campaign-checkpoint.json'));
  const checkpoint = checkpointRaw ? unseal(checkpointRaw) : null;
  if (checkpoint) check(checkpoint.schema === 'lifeline-defensive-campaign-checkpoint-v1'
    && (!supervisorState?.worker_identity || supervisorState.worker_identity === checkpoint.identity), 'Campaign identity mismatch');
  const candidateRaw = await readFile(metadata.candidate.candidatePath);
  check(sha(candidateRaw) === metadata.candidate.candidateSha256, 'Candidate drift');
  const candidate = JSON.parse(candidateRaw).body, reports = [];
  for (const [index, row] of input.entries()) {
    const selection = metadata.selections[index];
    check(selection.id === row.id && selection.split === row.split && selection.stateHash === digest(row.state), 'Diagnostic input identity mismatch');
    const engine = engineFromTrainingState(row.state), before = engine._captureReplayState();
    check(same(serializeEngineState(engine), row.state), 'Diagnostic engine reconstruction mismatch');
    const features = fastPolicyCandidates(engine).map(move => ({ point: move.point, features: [...move.features, 0] }));
    features.push({ point: null, features: [...Array(16).fill(0), 1] });
    const obs = encodeDefensiveNeuralPosition(engine, features), scores = defensiveNeuralScores(candidate, obs);
    const selectedIndex = selection.firstAction.selectedIndex;
    check(obs.nodes.length === 66 && obs.legal[66] && obs.legal[selectedIndex]
      && digest(obs.legal) === selection.firstAction.legalMaskSha256 && digest(scores.logits) === selection.firstAction.logitsSha256
      && (selectedIndex === 66 ? selection.firstAction.point === null : same(engine.validPositions[selectedIndex], selection.firstAction.point)),
    'Recomputed neural decision differs from original evidence');
    let bestIndex = -1;
    for (let i = 0; i < scores.logits.length; i++) if (obs.legal[i] && (bestIndex < 0 || scores.logits[i] > scores.logits[bestIndex])) bestIndex = i;
    check(bestIndex === selectedIndex && same(engine._captureReplayState(), before), 'Neural decision or source state changed');
    const result = { opening: selection.openingId, state_sha256: selection.stateHash, nn_action: selection.firstAction.point,
      nn_probability: scores.probabilities[selectedIndex], nn_pass_probability: scores.probabilities[66],
      teacher_status: 'UNKNOWN', teacher_reason: 'UNPROCESSED_OR_INTERRUPTED' };
    const outcome = checkpoint?.outcomes?.find(item => item.index === index);
    if (outcome) {
      const receiptPath = resolve(run, 'receipts', `${String(index).padStart(6, '0')}.json`);
      const receiptBytes = await readFile(receiptPath), receipt = unseal(JSON.parse(receiptBytes));
      const { receipt_sha256, ...expected } = outcome;
      check(sha(receiptBytes) === receipt_sha256 && same(receipt, expected) && outcome.id === row.id
        && outcome.split === row.split && outcome.source_sha256 === selection.stateHash
        && outcome.campaign_identity === checkpoint.identity, 'Diagnostic outcome receipt mismatch');
      result.teacher_reason = outcome.kind === 'NO_LABEL' ? outcome.reason : outcome.kind;
      if (outcome.kind === 'QUALIFIED') {
        const shard = resolve(run, 'shards', String(index).padStart(6, '0'));
        const samplePath = resolve(shard, 'samples', `${row.id}.json`);
        const sampleBytes = await readFile(samplePath), sample = unseal(JSON.parse(sampleBytes));
        check(sha(sampleBytes) === outcome.sample_sha256 && sample.id === row.id && sample.split === row.split
          && sample.identity === outcome.shard_identity && sample.sourceStateHash === selection.stateHash
          && same(sample.sourceState, row.state), 'Qualified teacher sample mismatch');
        const qualification = outcome.qualification;
        if (qualification?.method === 'frozen_producer_completed_source_bound_check') {
          const manifestBytes = await readFile(resolve(shard, 'manifest.json'));
          const producerCheckpointBytes = await readFile(resolve(shard, 'checkpoint.json'));
          const progressBytes = await readFile(resolve(shard, 'progress.json'));
          const manifest = JSON.parse(manifestBytes), producerCheckpoint = unseal(JSON.parse(producerCheckpointBytes));
          const progress = JSON.parse(progressBytes);
          check(sha(manifestBytes) === qualification.manifest_sha256 && sha(producerCheckpointBytes) === qualification.checkpoint_sha256
            && sha(progressBytes) === qualification.progress_sha256 && qualification.producer_progress === 'COMPLETE'
            && manifest.identity === outcome.shard_identity && manifest.input_sha256 === outcome.shard_input_sha256
            && manifest.samples?.length === 1 && manifest.samples[0].sha256 === outcome.sample_sha256
            && producerCheckpoint.identity === outcome.shard_identity && producerCheckpoint.units === 1
            && producerCheckpoint.completed?.length === 1 && producerCheckpoint.completed[0].sha256 === outcome.sample_sha256
            && progress.identity === outcome.shard_identity && progress.status === 'COMPLETE' && progress.progress_units === 1,
          'Producer qualification proof mismatch');
        } else check(qualification?.method === 'source_bound_replay_for_unindexed_sample', 'Unknown qualification method');
        const label = assertCompletedTrainingLabel(sample.label), chosen = label.moves.find(move => same(move.point, selection.firstAction.point));
        const pass = label.moves.find(move => move.point === null);
        const best = label.moves.reduce((a, b) => compareDefensiveValues(b.value, a.value) > 0 ? b : a);
        const nativeKeys = [...engine.getLegalMoves().map(move => move.point.join(',')), 'PASS'].sort();
        check(chosen && pass && label.actor === engine.currentPlayer && label.rulesVersion === engine.rulesVersion
          && label.playerCount === engine.playerCount && same([...label.legalActionKeys].sort(), nativeKeys)
          && label.search.complete && label.search.allRootScoresExact, 'Teacher root coverage missing');
        const difference = best.value.findIndex((value, i) => value !== chosen.value[i]);
        Object.assign(result, { teacher_status: 'COMPLETE_QUALIFIED', teacher_reason: null,
          teacher_horizon: { requiredDepth: label.search.requiredDepth, completedDepth: label.search.completedDepth,
            maxReachedPly: label.search.maxReachedPly, nodes: label.search.nodes, includesPass: label.search.includesPass },
          nn_action_is_teacher_best: chosen.target > 0, nn_action_teacher_target: chosen.target,
          nn_action_teacher_value: chosen.value, best_teacher_value: best.value,
          first_differing_dimension: difference < 0 ? null : { index: difference,
            name: DEFENSIVE_TRAINING_CONTRACT.valueOrder[difference], best: best.value[difference], chosen: chosen.value[difference] },
          teacher_best_actions: label.moves.filter(move => move.target > 0).map(move => ({ point: move.point, target: move.target })),
          teacher_pass_target: pass.target, teacher_pass_value: pass.value, sample_sha256: sha(sampleBytes) });
      }
    }
    reports.push(result);
  }
  const out = await mkdtemp(resolve(run, 'diagnostic-analysis-'));
  const report = { schema: 'relation-teacher-root-diagnostic-result-v1', observedUtc: new Date().toISOString(),
    scope: 'Two observed openings; teacher values are exact only for its finite horizon, not globally optimal; no causal or strength claim.',
    supervisor_status: supervisorState?.status ?? 'NOT_STARTED', checkpoint_identity: checkpoint?.identity ?? null,
    candidate_sha256: metadata.candidate.candidateSha256, input_sha256: sha(inputBytes), reports };
  await writeFile(resolve(out, 'result.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ output: out, supervisor_status: report.supervisor_status, reports }));
}

const args = process.argv.slice(2);
check(args.length === 2 && ['--prepare', '--summarize'].includes(args[0]), 'Usage: node diagnose-relation-teacher-roots-20261118.mjs --prepare|--summarize ABS_RUN_ROOT');
if (args[0] === '--prepare') await prepare(args[1]); else await summarize(args[1]);
