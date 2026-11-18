// One previously observed failure state; no teacher search or training.
// prepareRelationAssets invokes Python solely to validate each candidate seal.
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { assertCompletedTrainingLabel, compareDefensiveValues } from '../web前端/DefensiveTrainingTeacher.js';
import { engineFromTrainingState } from './defensive-training-data-v1.mjs';
import { readDefensiveManifest, readDefensiveSample, checkDefensiveSplits } from './train-defensive-policy-v1.mjs';
import { readNeuralProgress } from './defensive-neural-prepare-v1.mjs';
import { prepareRelationAssets } from './relation-arena-adapter-20261118.mjs';
import { relationPlayDecision } from './relation-play-lab-20261118/decision.mjs';

const self = fileURLToPath(import.meta.url), root = resolve(dirname(self), '../..');
const base = resolve(root, 'working/tmp/high-level-ai-20261117'), diagnostic = resolve(base, 'pass-teacher-diagnostic-20261118-v1');
const forensicPath = resolve(base, 'relation-candidate-pass-forensic-lLBps5/result.json');
const oldArenaPath = resolve(base, 'night-standard-g11-20261118-eval-v1/checkpoint.json');
const analysisPath = resolve(diagnostic, 'pass-teacher-analysis-5TWM2I/result.json');
const expected = { state: '9aaa9ab61f2f06cfb3c67a0b1d739ac8c692924a8ce97b5781a5a2de03bd4f55',
  oldCandidate: 'a82d24c1714972767e38190fa3253aad5cdf7afbfd1336d27b3d5dc58673159f',
  mask: '296d39152031c8474bf6e19e8dc386eec2764378c70f7c707f7942c46cddfa44',
  logits: '510ee190d9ff9286cf5387db74c6efd15d6ed9c5ebd00b5b0d576c0e6a27b533',
  forensic: 'fcff7f98d0af35b7e3d672b3fec008cec85b6b548765222aba0fef83edcc50eb',
  arena: 'af6c70ce8fe870a2d8d3605608fff6dc6509d3177dd2511ef5b48bd8eb451032',
  analysis: '7937bf950f65e8ed176957169e8f7bcabe2d437312f495b78ce3e1c88a1960aa',
  sample: '75a0faa03b587523b9000ae0fea52515738fe7bff7ef5c54a0ea198a6f0cd64d',
  manifest: '26cea92c3125858c97ac2e958a4c83a77bd62872a940d0a4ce56896e65b536a0' };
const sha = x => createHash('sha256').update(x).digest('hex'), digest = x => sha(JSON.stringify(x));
const same = isDeepStrictEqual, check = (ok, message) => { if (!ok) throw new Error(message); };
const norm = p => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
const within = (p, parent) => norm(p).startsWith(`${norm(parent)}${sep}`);
const canonical = v => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v;
const unseal = v => { const { integrity, ...body } = v ?? {}; check(integrity === digest(body), 'Evidence seal mismatch'); return body; };
const key = p => p === null ? 'PASS' : p.join(',');
const args = process.argv.slice(2);
check(args.length === 4 && ['--old-fit', '--new-fit'].every(flag => args.filter(x => x === flag).length === 1),
  'Usage: node compare-relation-pass-regression-20261118.mjs --old-fit ABS --new-fit ABS');
const option = flag => { const v = args[args.indexOf(flag) + 1]; check(isAbsolute(v ?? ''), `Use absolute ${flag}`); return resolve(v); };
const realBase = await realpath(base), oldFit = await realpath(option('--old-fit')), newFit = await realpath(option('--new-fit'));
check(within(oldFit, realBase) && within(newFit, realBase) && norm(oldFit) !== norm(newFit), 'Use two distinct local fit roots');
const inputs = new Map(), started = Date.now(), deadline = started + 300000;
const budget = () => check(Date.now() < deadline, 'Comparison soft deadline reached');
async function read(path) { const raw = await readFile(path), old = inputs.get(path); check(!old || old === sha(raw), `Input drift: ${path}`); inputs.set(path, sha(raw)); return raw; }
const json = async path => JSON.parse(await read(path));
for (const path of [self, resolve(root, 'web/tools/relation-play-lab-20261118/decision.mjs'),
  resolve(root, 'web/tools/relation-play-lab-20261118/state.mjs'), resolve(root, 'web/tools/relation-arena-adapter-20261118.mjs')]) await read(path);
async function verifySupervisorIdentity(jobRaw, job, launch, supervisor, expectedRoot) {
  check(process.platform === 'win32' && isAbsolute(job?.cwd ?? '') && isAbsolute(job?.run_root ?? '')
    && norm(job.cwd) === norm(root) && norm(job.run_root) === norm(expectedRoot)
    && Array.isArray(job.identity_files) && launch.expected_identity_files && typeof launch.expected_identity_files === 'object',
  'Invalid supervised job identity inputs');
  const paths = [resolve(root, 'web/tools/supervise-three-player-job.mjs'),
    resolve(root, 'web/tools/windows-job-guardian-20261117.ps1'),
    resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), process.execPath,
    ...job.identity_files.map(p => resolve(job.cwd, p))];
  const actual = {};
  // Preserve the supervisor's original path keys, insertion order and duplicate-key semantics.
  for (const path of paths) actual[path] = sha(await read(path));
  check(same(Object.keys(actual), Object.keys(launch.expected_identity_files))
    && same(actual, launch.expected_identity_files) && launch.raw_job_sha256 === sha(jobRaw)
    && digest({ raw_job_sha256: sha(jobRaw), identity_files: actual }) === launch.expected_supervisor_identity
    && supervisor.identity === launch.expected_supervisor_identity, 'Supervisor identity file drift');
}
const d = name => resolve(diagnostic, name), sampleId = 'observed-candidate-pass-d';
const inputRaw = await read(d('input.json')), rows = JSON.parse(inputRaw);
const manifestRaw = await read(d('manifest.json')), manifest = JSON.parse(manifestRaw);
const cp = unseal(await json(d('checkpoint.json'))), progress = await json(d('progress.json'));
const supervisor = unseal(await json(d('supervisor-state.json'))), prepRaw = await read(d('preparation.json'));
const prep = unseal(JSON.parse(prepRaw)), ready = await json(d('frozen-ready.json'));
const launch = unseal(await json(d('launch-identity.json'))), jobRaw = await read(d('job.json')), job = JSON.parse(jobRaw);
const sampleRaw = await read(d(`samples/${sampleId}.json`)), sample = unseal(JSON.parse(sampleRaw));
const analysisRaw = await read(analysisPath), analysis = JSON.parse(analysisRaw);
const forensicRaw = await read(forensicPath), forensic = JSON.parse(forensicRaw);
const arenaRaw = await read(oldArenaPath), arena = unseal(JSON.parse(arenaRaw));
check(sha(sampleRaw) === expected.sample && sha(manifestRaw) === expected.manifest && sha(analysisRaw) === expected.analysis
  && sha(forensicRaw) === expected.forensic && sha(arenaRaw) === expected.arena, 'Frozen diagnostic/forensic evidence changed');
check(prep.schema === 'observed-pass-single-teacher-preparation-v1' && ready.schema === 'observed-pass-single-teacher-ready-v1'
  && prep.input_sha256 === sha(inputRaw) && ready.input_sha256 === sha(inputRaw) && prep.job_sha256 === sha(jobRaw)
  && ready.job_sha256 === sha(jobRaw) && ready.preparation_sha256 === sha(prepRaw) && launch.raw_job_sha256 === sha(jobRaw)
  && supervisor.status === 'COMPLETE' && supervisor.identity === launch.expected_supervisor_identity
  && supervisor.worker_identity === cp.identity && supervisor.progress_units === 1 && progress.status === 'COMPLETE'
  && progress.identity === cp.identity && progress.progress_units === 1 && progress.completed_samples === 1 && cp.units === 1
  && cp.completed?.length === 1 && manifest.identity === cp.identity && manifest.input_sha256 === sha(inputRaw)
  && manifest.status === 'COMPLETE_DATA_NOT_TRAINED' && manifest.samples?.length === 1
  && same(manifest.samples[0], cp.completed[0]) && manifest.samples[0].id === sampleId && manifest.samples[0].sha256 === sha(sampleRaw)
  && sample.identity === cp.identity && sample.id === sampleId && sample.split === 'train'
  && rows.length === 1 && rows[0].id === sampleId && rows[0].split === 'train'
  && sample.sourceStateHash === expected.state && digest(rows[0].state) === expected.state && same(sample.sourceState, rows[0].state)
  && analysis.result === 'COMPLETE_QUALIFIED' && analysis.state_sha256 === expected.state
  && analysis.sample_sha256 === sha(sampleRaw) && analysis.manifest_sha256 === sha(manifestRaw)
  && job.absolute_deadline_epoch_ms === prep.deadline_epoch_ms, 'Diagnostic completion/source mismatch');
await verifySupervisorIdentity(jobRaw, job, launch, supervisor, diagnostic);
const state = rows[0].state, stateSnapshot = JSON.stringify(state), label = assertCompletedTrainingLabel(sample.label);
check(state.currentPlayer === 'WHITE' && state.consecutiveSkips === 0 && !state.gameOver && label.actor === 'WHITE'
  && label.search.completedDepth === 4 && label.search.allRootScoresExact && label.moves.length === 4,
'Diagnostic state or finite teacher proof mismatch');
const engine = engineFromTrainingState(state), nativeLegal = engine.getLegalMoves().map(move => key(move.point));
check(same(serializeEngineState(engine), state) && same([...nativeLegal, 'PASS'].sort(), [...label.legalActionKeys].sort()),
  'Diagnostic native legal roots mismatch');
const roots = new Map(label.moves.map(move => [key(move.point), move]));
const best = label.moves.reduce((a, b) => compareDefensiveValues(b.value, a.value) > 0 ? b : a);
check(same(roots.get('PASS')?.value, [-1, 0, 0, 0, 0, 0, 0, 2, 3]) && roots.get('PASS')?.target === 0
  && roots.get('8,0')?.target === 1 && same(best.value, [0, 0, 0, 0, 0, 0, 0, 4, 6])
  && label.moves.every(x => [-1, 0, 1].includes(x.value[0])), 'Teacher root values changed');
const game = arena.games.find(g => g.id === 'opening-d-black-1-white-0'), recorded = game?.actions?.[5];
const evidence = recorded?.workerEvidence;
check(forensic.gameId === game?.id && forensic.actionNumber === 6 && forensic.beforeSha256 === expected.state
  && forensic.candidateSha256 === expected.oldCandidate && recorded?.type === 'pass' && recorded.actor === 'WHITE'
  && recorded.before === expected.state && evidence?.candidateSha256 === expected.oldCandidate && evidence.selectedIndex === 66
  && evidence.legalMaskSha256 === expected.mask && evidence.logitsSha256 === expected.logits,
'Original recorded action/forensic mismatch');

async function inspectFit(fit, name) {
  budget();
  const f = n => resolve(fit, n), preparation = unseal(await json(f('preparation.json')));
  check(isAbsolute(preparation.data_root ?? ''), 'Fit preparation has no absolute dataset');
  const data = await realpath(preparation.data_root); check(within(data, realBase), 'Fit data outside workspace');
  const jobRaw = await read(f('job.json')), job = JSON.parse(jobRaw), fitReady = await json(f('frozen-ready.json'));
  const launch = unseal(await json(f('launch-identity.json'))), fitSupervisor = unseal(await json(f('supervisor-state.json')));
  const fitReceiptRaw = await read(f('fit-receipt.json')), receipt = unseal(JSON.parse(fitReceiptRaw));
  const progressPath = f('progress.json'), fitProgress = await readNeuralProgress(progressPath); await read(progressPath);
  const prepCheckpointRaw = await read(f('prepare-checkpoint.json')), fitCheckpoint = unseal(JSON.parse(prepCheckpointRaw));
  check(fitReady.job_sha256 === sha(jobRaw) && fitReady.preparation_sha256 === sha(await read(f('preparation.json')))
    && launch.raw_job_sha256 === sha(jobRaw) && fitSupervisor.status === 'COMPLETE'
    && fitSupervisor.identity === launch.expected_supervisor_identity && fitSupervisor.worker_identity === fitProgress?.identity
    && fitProgress.status === 'COMPLETE' && fitProgress.completed_updates === fitProgress.total_updates
    && receipt.schema === 'lifeline-defensive-neural-qualified-fit-receipt-v1'
    && receipt.status === 'QUALIFIED_POLICY_FIT_NOT_STRENGTH_VERIFIED' && receipt.progress_identity === fitProgress.identity
    && receipt.identity === fitProgress.training_identity && receipt.preparation_checkpoint_sha256 === sha(prepCheckpointRaw)
    && same(receipt.prepared_units, fitCheckpoint.completed), 'Fit completion/receipt mismatch');
  await verifySupervisorIdentity(jobRaw, job, launch, fitSupervisor, fit);
  const pythonIndex = job.command.indexOf('--python'), python = job.command[pythonIndex + 1];
  check(pythonIndex >= 0 && job.command.lastIndexOf('--python') === pythonIndex && isAbsolute(python ?? ''), 'Fit Python path missing');
  const candidatePath = f('candidate.json'), manifestPath = resolve(data, 'manifest.json');
  const assets = await prepareRelationAssets({ profiles: [{ strategy: 'relation-policy-g11-v1', timeLimitMs: 10000,
    candidatePath, fitReceiptPath: f('fit-receipt.json'), datasetManifestPath: manifestPath, pythonPath: python }] });
  const candidateRaw = await read(candidatePath), selected = assets.byProfile[0], candidate = JSON.parse(candidateRaw).body;
  check(sha(candidateRaw) === selected.candidateSha256 && receipt.candidate_sha256 === sha(candidateRaw)
    && candidate.identity === receipt.identity && candidate.runtime_admitted === false, 'Candidate identity mismatch');
  for (const [path, hash] of Object.entries(assets.sourceHashes)) check(sha(await read(path)) === hash, 'Fit source drift');
  const loaded = await readDefensiveManifest(data); await read(manifestPath);
  check(loaded.manifestHash === receipt.dataset_manifest_sha256 && loaded.manifestHash === preparation.dataset_manifest_sha256
    && [40, 120].includes(loaded.manifest.samples.length) && fitProgress.completed_samples === loaded.manifest.samples.length
    && fitProgress.total_samples === loaded.manifest.samples.length, 'Fit dataset mismatch');
  const matches = [], samples = [], targetHash = digest(canonical(state));
  for (const record of loaded.manifest.samples) {
    budget(); const value = await readDefensiveSample(data, loaded.manifest, record), raw = await read(resolve(data, record.path));
    check(sha(raw) === record.sha256 && receipt.sample_sha256?.[record.id] === record.sha256
      && value.sourceStateHash === digest(value.sourceState), 'Dataset sample mismatch');
    if (digest(canonical(value.sourceState)) === targetHash) matches.push({ id: value.id, split: value.split });
    samples.push(value);
  }
  checkDefensiveSplits(samples);
  const counts = { train: samples.filter(x => x.split === 'train').length, validation: samples.filter(x => x.split === 'validation').length };
  check(same(counts, samples.length === 40 ? { train: 32, validation: 8 } : { train: 96, validation: 24 }), 'Unexpected fit split');
  const decision = relationPlayDecision(candidate, state);
  check(JSON.stringify(state) === stateSnapshot && decision.legal.length === 67 && decision.legal[66]
    && digest(decision.legal) === expected.mask && decision.logits.length === 67, 'Decision state or legal mask mismatch');
  const action = roots.get(key(decision.point)); check(action, 'Selected action has no teacher root');
  const max = decision.logits[decision.selectedIndex];
  const normalizer = decision.logits.reduce((sum, value, i) => sum + (decision.legal[i] ? Math.exp(value - max) : 0), 0);
  check(Number.isFinite(normalizer) && normalizer >= 1, 'Invalid policy normalization');
  const passProbability = Math.exp(decision.logits[66] - max) / normalizer;
  const legalActions = decision.logits.flatMap((value, i) => decision.legal[i] ? [{ index: i,
    point: i === 66 ? null : [...engine.validPositions[i]], logit: value,
    probability: Math.exp(value - max) / normalizer, teacher_target: roots.get(i === 66 ? 'PASS' : key(engine.validPositions[i]))?.target,
    teacher_value: roots.get(i === 66 ? 'PASS' : key(engine.validPositions[i]))?.value }] : []);
  check(legalActions.length === label.moves.length && legalActions.every(x => x.teacher_value), 'Policy/teacher action coverage mismatch');
  return { name, candidate_sha256: sha(candidateRaw), candidate_identity: candidate.identity,
    fit_receipt_sha256: sha(fitReceiptRaw), dataset_manifest_sha256: loaded.manifestHash,
    training_updates_completed: fitProgress.completed_updates, split_counts: counts, exact_full_state_dataset_matches: matches,
    selected_index: decision.selectedIndex, selected_point: decision.point, pass_probability: passProbability,
    legal_mask_sha256: digest(decision.legal), logits_sha256: digest(decision.logits), logits_min: Math.min(...decision.logits),
    logits_max: Math.max(...decision.logits), legal_actions: legalActions, selected_teacher_target: action.target,
    selected_teacher_value: action.value, best_teacher_value: best.value,
    avoids_original_pass: decision.point !== null, avoids_finite_first_coordinate_minus_one: action.value[0] !== -1,
    selected_exact_teacher_best: compareDefensiveValues(action.value, best.value) === 0 };
}
const old = await inspectFit(oldFit, 'old'), current = await inspectFit(newFit, 'new');
check(old.candidate_sha256 === expected.oldCandidate && old.selected_index === 66 && old.logits_sha256 === expected.logits
  && evidence.receiptSha256 === old.fit_receipt_sha256 && evidence.manifestSha256 === old.dataset_manifest_sha256
  && evidence.candidateIdentity === old.candidate_identity
  && Math.abs(old.pass_probability - forensic.candidatePassProbability) < 1e-12
  && Math.abs(old.pass_probability - 0.6564950005169208) < 1e-12, 'Old model fails observed PASS reproduction');
for (const [path, hash] of inputs) { budget(); check(sha(await readFile(path)) === hash, `Evidence changed during comparison: ${path}`); }
const report = { schema: 'lifeline-known-pass-regression-comparison-v1', status: 'COMPLETE_DEVELOPMENT_DIAGNOSTIC',
  observed_at_utc: new Date().toISOString(), diagnostic_state_sha256: expected.state,
  teacher_sample_sha256: sha(sampleRaw), teacher_manifest_sha256: sha(manifestRaw), forensic_sha256: sha(forensicRaw),
  original_arena_checkpoint_sha256: sha(arenaRaw), teacher: { finite_depth: label.search.completedDepth,
    nodes: label.search.nodes, actor: label.actor, roots: label.moves.map(({ point, value, target }) => ({ point, value, target })), best_value: best.value },
  models: [old, current], source_hashes: Object.fromEntries(inputs),
  scope: 'One previously observed development failure; raw v5 legal argmax, no new teacher search, training, game or blind evaluation.',
  limitations: ['A finite teacher first coordinate of zero may be nonterminal or draw and does not prove a global win or rescue.',
    'State matching sorts object keys but preserves array order; absence is exact full-state nonduplication, not independence.',
    'The same existing rule and inference implementations are reused; this single state does not establish strength or product admission.',
    'prepareRelationAssets used Python candidate-seal verification; the 300s deadline is cooperative between operations.'] };
const actualRoot = await realpath(root), scratch = await realpath(resolve(root, 'working/tmp'));
check(norm(scratch) === norm(resolve(actualRoot, 'working/tmp')), 'Scratch root redirects outside checkout');
const outParent = resolve(base, 'relation-pass-regression');
try { await mkdir(outParent); } catch (error) { if (error.code !== 'EEXIST') throw error; }
check(norm(await realpath(outParent)) === norm(outParent), 'Output parent is a junction');
const out = await mkdtemp(resolve(outParent, 'comparison-')), resultPath = resolve(out, 'result.json');
const resultRaw = Buffer.from(`${JSON.stringify(report, null, 2)}\n`), file = await open(resultPath, 'wx');
try { await file.writeFile(resultRaw); await file.sync(); } finally { await file.close(); }
console.log(JSON.stringify({ status: report.status, result_path: resultPath, sha256: sha(resultRaw),
  old_selected: old.selected_point, new_selected: current.selected_point, new_avoids_original_pass: current.avoids_original_pass,
  new_avoids_finite_first_coordinate_minus_one: current.avoids_finite_first_coordinate_minus_one,
  new_selected_exact_teacher_best: current.selected_exact_teacher_best }));
