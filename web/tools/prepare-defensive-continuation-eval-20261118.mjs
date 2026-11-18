// Freeze development evaluation only; never launch its supervisor or arena.
import { createHash } from 'node:crypto';
import { mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { sources } from './run-ai-baseline-arena-20261117.mjs';
import { readDefensiveManifest, readDefensiveSample, checkDefensiveSplits } from './train-defensive-policy-v1.mjs';
import { readNeuralProgress } from './defensive-neural-prepare-v1.mjs';

const self = fileURLToPath(import.meta.url), root = resolve(dirname(self), '../..');
const base = resolve(root, 'working/tmp/high-level-ai-20261117');
const arena = resolve(root, 'web/tools/run-ai-baseline-arena-20261117.mjs');
const wrapper = resolve(root, 'web/tools/supervise-ai-experiment-20261117.mjs');
const supervisor = resolve(root, 'web/tools/supervise-three-player-job.mjs');
const guardian = resolve(root, 'web/tools/windows-job-guardian-20261117.ps1');
const protocol = resolve(root, 'working/docs/verification/high-level-ai-20261117/NIGHT-STANDARD-G11-PROTOCOL-v1-20261118.md');
const continuationProtocol = resolve(root, 'working/docs/verification/high-level-ai-20261117/CONTINUATION-STANDARD-G11-PROTOCOL-v1-20261118.md');
const sha = b => createHash('sha256').update(b).digest('hex'), digest = x => sha(JSON.stringify(x));
const bytes = x => Buffer.from(`${JSON.stringify(x)}\n`), same = isDeepStrictEqual;
const check = (ok, message) => { if (!ok) throw new Error(message); };
const norm = p => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
const within = (p, parent) => norm(p).startsWith(`${norm(parent)}${sep}`);
const canonical = v => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v;
const unseal = v => { const { integrity, ...body } = v ?? {}; check(integrity === digest(body), 'Invalid evidence seal'); return body; };
const hashFiles = async paths => { const result = {}; for (const p of [...new Set(paths)].sort()) result[p] = sha(await readFile(p)); return result; };
async function exclusive(path, data) { const f = await open(path, 'wx'); try { await f.writeFile(data); await f.sync(); } finally { await f.close(); } }

async function prepare(fitArg, planArg, outArg) {
  check(process.platform === 'win32' && !process.env.NODE_OPTIONS && !process.env.NODE_PATH && !process.execArgv.length,
    'Expected unmodified Windows Node runtime');
  check([fitArg, planArg, outArg].every(p => isAbsolute(p ?? '') && within(p, base)), 'Use absolute paths inside the standard workspace');
  const realBase = await realpath(base), fit = await realpath(fitArg), draft = await realpath(planArg), parent = await realpath(dirname(outArg));
  check(within(fit, realBase) && within(draft, realBase) && (norm(parent) === norm(realBase) || within(parent, realBase)), 'Path escapes workspace');
  const tracked = new Set(), read = async p => { tracked.add(p); return readFile(p); }, json = async p => JSON.parse(await read(p));
  const f = n => resolve(fit, n), cfgPath = resolve(draft, 'config.json'), planPath = resolve(draft, 'plan.json');
  const fitPrep = unseal(await json(f('preparation.json'))), fitLaunch = unseal(await json(f('launch-identity.json')));
  const fitReady = await json(f('frozen-ready.json')), fitJobRaw = await read(f('job.json')), fitJob = JSON.parse(fitJobRaw);
  const fitState = unseal(await json(f('supervisor-state.json'))), fitReceiptRaw = await read(f('fit-receipt.json'));
  const fitReceipt = unseal(JSON.parse(fitReceiptRaw)), candidateRaw = await read(f('candidate.json')), candidate = JSON.parse(candidateRaw).body;
  const progressPath = f('progress.json'), progress = await readNeuralProgress(progressPath); await read(progressPath);
  const fitPreparedRaw = await read(f('prepare-checkpoint.json')), fitPrepared = unseal(JSON.parse(fitPreparedRaw));
  await read(f('neural-checkpoint.json'));
  check(fitPrep.schema === 'lifeline-continuation-fit-preparation-v1' && fitReady.schema === 'lifeline-continuation-fit-ready-v1'
    && fitReady.job_sha256 === sha(fitJobRaw) && fitReady.preparation_sha256 === sha(await read(f('preparation.json')))
    && fitPrep.job_sha256 === sha(fitJobRaw) && fitLaunch.raw_job_sha256 === sha(fitJobRaw)
    && fitState.status === 'COMPLETE' && fitState.identity === fitLaunch.expected_supervisor_identity
    && fitState.worker_identity === progress?.identity && progress.status === 'COMPLETE' && progress.completed_updates === 1000
    && progress.total_updates === 1000 && progress.completed_samples === 120 && progress.total_samples === 120,
  'Fit job or completion evidence mismatch');
  check(fitPrep.campaign_start_epoch_ms === 1794952388343 && fitPrep.fit_deadline_epoch_ms === 1794973988343
    && fitPrep.total_deadline_epoch_ms === 1794981188343
    && fitPrep.source_hashes?.[continuationProtocol] === sha(await read(continuationProtocol)), 'Fit protocol or deadline mismatch');
  const ps = resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), fitIdentity = {};
  for (const p of [supervisor, guardian, ps, process.execPath, ...fitJob.identity_files.map(p => resolve(fitJob.cwd, p))]) fitIdentity[p] = sha(await read(p));
  check(same(fitIdentity, fitLaunch.expected_identity_files)
    && digest({ raw_job_sha256: sha(fitJobRaw), identity_files: fitIdentity }) === fitLaunch.expected_supervisor_identity,
  'Fit supervisor identity/source drift');
  const campaign = resolve(fitPrep.campaign_root), c = n => resolve(campaign, n), cp = unseal(await json(c('campaign-checkpoint.json')));
  const campProgress = await json(c('progress.json')), campState = unseal(await json(c('supervisor-state.json')));
  const campPrep = unseal(await json(c('preparation.json'))), campReady = await json(c('frozen-ready.json'));
  const importRaw = await read(c('parent-import.json')), imported = unseal(JSON.parse(importRaw));
  const data = resolve(fitPrep.data_root), manifestPath = resolve(data, 'manifest.json'), loaded = await readDefensiveManifest(data); await read(manifestPath);
  check(within(campaign, realBase) && norm(data) === norm(c('dataset')) && campState.status === 'COMPLETE'
    && campProgress.status === 'COMPLETE' && campProgress.identity === cp.identity && campState.worker_identity === cp.identity
    && campProgress.campaign_outcome === 'TARGET_MET_DATASET_READY_NOT_TRAINED'
    && same(campProgress.qualified_samples, { train: 96, validation: 24 }) && cp.dataset?.manifest_sha256 === loaded.manifestHash
    && campPrep.schema === 'lifeline-defensive-continuation-preparation-v1'
    && campPrep.start_epoch_ms === 1794952388343 && campPrep.deadline_epoch_ms === 1794966600000
    && campPrep.total_deadline_epoch_ms === 1794981188343
    && campPrep.source_hashes?.[continuationProtocol] === sha(await read(continuationProtocol))
    && campPrep.parent_import_sha256 === sha(importRaw) && campReady.parent_import_sha256 === sha(importRaw)
    && imported.schema === 'lifeline-continuation-parent-import-v1' && imported.adopted?.length === 40
    && imported.adopted.every((item, i) => item.index === i && cp.outcomes[i]?.id === item.id
      && cp.outcomes[i]?.kind === 'QUALIFIED' && cp.outcomes[i]?.attempt_history?.[0]?.outcome === 'RECOVERED_SAMPLE'),
  'Campaign parent import mismatch');
  check(fitPrep.dataset_manifest_sha256 === loaded.manifestHash && fitReady.dataset_manifest_sha256 === loaded.manifestHash,
  'Campaign or dataset completion mismatch');
  check(fitReceipt.schema === 'lifeline-defensive-neural-qualified-fit-receipt-v1'
    && fitReceipt.status === 'QUALIFIED_POLICY_FIT_NOT_STRENGTH_VERIFIED' && fitReceipt.candidate_sha256 === sha(candidateRaw)
    && fitReceipt.dataset_manifest_sha256 === loaded.manifestHash && fitReceipt.progress_identity === progress.identity
    && fitReceipt.identity === progress.training_identity && candidate?.identity === fitReceipt.identity
    && fitReceipt.preparation_checkpoint_sha256 === sha(fitPreparedRaw) && fitPrepared.completed?.length === 120
    && same(fitPrepared.completed, fitReceipt.prepared_units)
    && candidate.config?.architecture === 'relation-policy-g11-v1' && candidate.config.device === 'cuda'
    && candidate.config.totalUpdates === 1000 && candidate.config.batchSize === 16 && candidate.config.seed === 20261118
    && candidate.config.learningRate === 0.001 && same(candidate.config.verification, { maxVerificationNodes: 1000000, verificationTimeMs: 45000 })
    && candidate.runtime_admitted === false
    && loaded.manifest.samples.length === 120, 'Fit candidate or receipt mismatch');
  const samples = [];
  for (const record of loaded.manifest.samples) {
    const sample = await readDefensiveSample(data, loaded.manifest, record);
    check(sha(await read(resolve(data, record.path))) === record.sha256 && fitReceipt.sample_sha256?.[record.id] === record.sha256,
      'Dataset sample drift'); samples.push(sample);
  }
  checkDefensiveSplits(samples);
  check(samples.filter(x => x.split === 'train').length === 96 && samples.filter(x => x.split === 'validation').length === 24,
    'Dataset split mismatch');
  const configRaw = await read(cfgPath), config = JSON.parse(configRaw), plan = await json(planPath), openingCheck = await json(resolve(draft, 'opening-check.json'));
  const expectedSettings = { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
    rootMode: 'classic', deferTerritoryUpdates: true, protectionRule: 'duel-first-unprotected-v1' };
  const opening = (id, black, white) => ({ id, actions: [{ type: 'move', actor: 'BLACK', point: black }, { type: 'move', actor: 'WHITE', point: white }] });
  const openings = [opening('c', [0, 1], [9, 1]), opening('d', [0, 2], [8, 2])];
  const candidateProfile = { strategy: 'relation-policy-g11-v1', timeLimitMs: 10000, candidatePath: f('candidate.json'),
    fitReceiptPath: f('fit-receipt.json'), datasetManifestPath: manifestPath, pythonPath: resolve('C:/Users/zcz/anaconda3/envs/rl310/python.exe') };
  const profiles = [candidateProfile, { strategy: 'minimax', depth: 3, timeLimitMs: 5000 },
    { strategy: 'model-free', modelId: 'gail-all-sizes', timeLimitMs: 5000 }, { strategy: 'greedy', timeLimitMs: 5000 },
    { strategy: 'mcts', simulations: 200, rolloutDepth: 24, seed: 20261118, timeLimitMs: 5000 }];
  const schedule = openings.flatMap(x => [1, 2, 3, 4].flatMap(i => [[0, i], [i, 0]].map(([b, w]) =>
    ({ id: `opening-${x.id}-black-${b}-white-${w}`, openingId: x.id, blackProfileIndex: b, whiteProfileIndex: w }))));
  check(config.schema === 'lifeline-baseline-arena-v5-relation' && same(config.settings, expectedSettings)
    && same(config.profiles, profiles) && same(config.openings, openings) && same(config.schedule, schedule)
    && config.timeoutMs === 10000 && config.maxPlies === 200 && !config.fixture
    && plan.schema === 'relation-development-plan-v1' && plan.status === 'DRAFT_NOT_FROZEN'
    && plan.configSha256 === sha(configRaw) && openingCheck.status === 'OPENINGS_REPLAYED'
    && same(openingCheck.settings, expectedSettings) && same(openingCheck.checks, plan.openings), 'Development protocol mismatch');
  const trainingHashes = new Set(samples.map(s => digest(canonical(s.sourceState)))), openingHashes = [];
  for (const [i, item] of openings.entries()) {
    const game = new GameEngine(expectedSettings); game._isReplayingBatch = true;
    for (const [j, action] of item.actions.entries()) {
      check(!game.gameOver && game.currentPlayer === action.actor, 'Opening actor or terminal mismatch');
      const before = digest(serializeEngineState(game)), result = game.playMove(action.point), after = digest(serializeEngineState(game));
      check(result?.success && same(plan.openings[i].steps[j].action, action) && plan.openings[i].steps[j].success === true
        && plan.openings[i].steps[j].before === before && plan.openings[i].steps[j].after === after, 'Native opening mismatch');
    }
    const state = serializeEngineState(game), hash = digest(canonical(state));
    check(!game.gameOver && digest(state) === plan.openings[i].stateHash && !trainingHashes.has(hash), 'Opening duplicates dataset or is invalid');
    openingHashes.push({ id: item.id, state_sha256: digest(state), canonical_state_sha256: hash });
  }
  check(openingHashes[0].canonical_state_sha256 !== openingHashes[1].canonical_state_sha256, 'Duplicate openings');
  // For v5 this invokes the existing adapter's candidate seal verification in Python; it does not run a game.
  const arenaSources = await sources(config);
  for (const [p, h] of Object.entries(plan.sourceHashes ?? {})) check(arenaSources[p] === h, 'Draft source drift');
  check(plan.candidate?.candidateSha256 === sha(candidateRaw) && plan.candidate?.receiptSha256 === sha(fitReceiptRaw)
    && plan.candidate?.manifestSha256 === loaded.manifestHash && plan.candidate?.identity === candidate.identity, 'Draft candidate drift');
  const start = fitPrep.campaign_start_epoch_ms, deadline = fitPrep.total_deadline_epoch_ms;
  check(start === 1794952388343 && deadline === start + 8 * 3600000, 'Unified protocol deadline mismatch');
  const seconds = Math.min(7200, Math.floor((deadline - Date.now()) / 1000)); check(seconds > 0, 'No evaluation window remains');
  const sourcePaths = [...new Set([...Object.keys(arenaSources), ...tracked, self, protocol, continuationProtocol])].sort(), frozen = await hashFiles(sourcePaths);
  for (const [p, h] of Object.entries(arenaSources)) check(frozen[p] === h, 'Arena source changed while preparing');
  const run = resolve(outArg), jobPath = resolve(run, 'job.json'), readyPath = resolve(run, 'frozen-ready.json');
  const job = { schema: 'lifeline-supervised-job-v1', run_root: run, cwd: root,
    command: [process.execPath, arena, '--config', cfgPath, '--run-root', run],
    identity_files: [...new Set([wrapper, ...sourcePaths, readyPath])], max_wall_seconds: seconds,
    absolute_deadline_epoch_ms: deadline, worker_wall_seconds: seconds, max_restarts: 2, max_no_progress_exits: 2,
    poll_ms: 1000, stop_grace_seconds: 5 };
  check(same(await hashFiles(sourcePaths), frozen), 'Sources changed during preparation');
  await mkdir(run); check(within(await realpath(run), realBase), 'Evaluation path escapes workspace');
  const jobBytes = bytes(job); await exclusive(jobPath, jobBytes);
  const body = { schema: 'lifeline-continuation-eval-preparation-v1', campaign_root: campaign, fit_root: fit, draft_root: draft,
    config_sha256: sha(configRaw), job_sha256: sha(jobBytes), source_hashes: frozen, opening_hashes: openingHashes,
    dataset_manifest_sha256: loaded.manifestHash, start_epoch_ms: start, deadline_epoch_ms: deadline,
    scope: 'Repeated development comparison with c/d; exact full-state nonduplication against 120 dataset states is not blind evaluation or independent holdout.' };
  const prepBytes = bytes({ ...body, integrity: digest(body) }); await exclusive(resolve(run, 'preparation.json'), prepBytes);
  const ready = bytes({ schema: 'lifeline-continuation-eval-ready-v1', job_sha256: sha(jobBytes), preparation_sha256: sha(prepBytes), config_sha256: sha(configRaw) });
  const identity = {};
  for (const p of [supervisor, guardian, ps, process.execPath, ...job.identity_files.map(p => resolve(job.cwd, p))])
    identity[p] = norm(p) === norm(readyPath) ? sha(ready) : sha(await readFile(p));
  const expected = digest({ raw_job_sha256: sha(jobBytes), identity_files: identity });
  const launch = { schema: 'lifeline-continuation-eval-launch-identity-v1', expected_supervisor_identity: expected,
    raw_job_sha256: sha(jobBytes), expected_identity_files: identity, limitation: 'Compare actual supervisor identity independently.' };
  await exclusive(resolve(run, 'launch-identity.json'), bytes({ ...launch, integrity: digest(launch) }));
  check(same(await hashFiles(sourcePaths), frozen) && sha(await readFile(jobPath)) === sha(jobBytes)
    && sha(await readFile(resolve(run, 'preparation.json'))) === sha(prepBytes) && Date.now() < deadline, 'Freeze drift or deadline');
  await exclusive(readyPath, ready);
  console.log(JSON.stringify({ status: 'FROZEN_NOT_STARTED', run_root: run, deadline_epoch_ms: deadline, expected_supervisor_identity: expected, opening_hashes: openingHashes }));
}
if (process.argv[1] && resolve(process.argv[1]) === self) {
  check(process.argv.length === 6 && process.argv[2] === '--prepare', 'Usage: node prepare-defensive-continuation-eval-20261118.mjs --prepare ABS_COMPLETE_FIT ABS_DRAFT_DIR ABS_NEW_RUN');
  await prepare(process.argv[3], process.argv[4], process.argv[5]);
}
