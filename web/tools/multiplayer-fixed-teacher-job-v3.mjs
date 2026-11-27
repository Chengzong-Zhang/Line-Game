import { rejectRetiredTrainingEntry } from "./training-policy-v1.mjs";
// Durable offline teacher cells. Long execution is launched only through the
// independent supervisor; intentional budget exhaustion is a final outcome.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha, seal, unseal, json, atomic, immutable, lease, restoreEngine } from './multiplayer-data-lib.mjs';
import { freezeLateSnapshot, loadLateRuntime, quarantineLateTemps } from './multiplayer-late-data-lib.mjs';
import { createFixedCandidateTeacher, FixedTeacherBudgetError, LEAF_EVALUATION_CONTRACT, leafContractIdentity,
  PROPOSAL_STRATEGY, proposalStrategyIdentity } from './multiplayer-fixed-teacher-v3.mjs';
import assert from 'node:assert/strict';

const SELF = fileURLToPath(import.meta.url), ROOT = resolve(dirname(SELF), '../..');
const options = Object.fromEntries(process.argv.slice(3).reduce((all, word, i, words) => i % 2 ? all
  : [...all, [word.replace(/^--/, ''), words[i + 1]]], []));
const hashFile = async file => sha(await readFile(file));
const exists = async file => (await readFile(file).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error))) !== null;
const check = (condition, message) => { if (!condition) throw new Error(message); };
const sampleKey = sample => sample.sampleId;
class ControlStop extends Error { constructor(status) { super(status); this.status = status; } }

// All real cost and trial input lists are fixed before v2 labels are observed.
// Full-data fitting gets its own later protocol after the unchanged 48-game gate.
async function selectionContract(config, files) {
  if (config.fixture === true) return null;
  check(config.selectionPath && config.exclusionsPath && config.expectedSelectionSha256
    && config.expectedExclusionsSha256, 'Real teacher jobs require the fixed trial and permanent cost exclusion identities');
  const selectionPath = resolve(config.selectionPath), exclusionsPath = resolve(config.exclusionsPath);
  check(await hashFile(selectionPath) === config.expectedSelectionSha256, 'Frozen qualification selection mismatch');
  check(await hashFile(exclusionsPath) === config.expectedExclusionsSha256, 'Permanent cost exclusion mismatch');
  const selection = unseal(await json(selectionPath)), exclusions = unseal(await json(exclusionsPath));
  check(selection.schema === 'lifeline-teacher-trial-and-qualification-selection-v1'
    && exclusions.schema === 'lifeline-teacher-cost-fit-exclusions-v1', 'Unsupported fixed selection contract');
  check(selection.trial.length === 16 && selection.qualification.length === 8 && exclusions.selections.length === 4,
    'Fixed sixteen/eight/four membership changed');
  check(resolve(selection.dataRoot) === resolve(config.dataRoot) && resolve(exclusions.dataRoot) === resolve(config.dataRoot), 'Dataset root mismatch');
  check(resolve(selection.exclusionsPath) === exclusionsPath, 'Selection exclusion source mismatch');
  for (const [file, expected] of Object.entries({ ...selection.inputFiles, ...selection.sourceHashes })) {
    check(await hashFile(file) === expected, `Frozen selection input drift: ${file}`); files[file] = expected;
  }
  files[selectionPath] = config.expectedSelectionSha256; files[exclusionsPath] = config.expectedExclusionsSha256;
  if (config.mode === 'labels') check(config.labelScope === 'trial', 'Full labels require a separately frozen protocol after teacher qualification');
  const expected = config.mode === 'cost-calibration' ? exclusions.selections : selection.trial;
  assert.deepEqual(config.selections.map(row => row.sampleId).sort(), expected.map(row => row.sampleId).sort(),
    'Cost/trial membership is fixed; missing, failed or PASS samples cannot be replaced');
  for (const row of config.selections) check(resolve(config.dataRoot, row.path)
    === resolve(config.dataRoot, expected.find(item => item.sampleId === row.sampleId).path),
  'Selected paths must match fixed train episodes before any episode content is opened');
  return { selection, exclusions, expected };
}

async function prepare() {
  rejectRetiredTrainingEntry("multiplayer-fixed-teacher-v3");
  const root = resolve(options.root), configPath = resolve(options.config), config = await json(configPath);
  check(!await exists(resolve(root, 'protocol.json')), 'Teacher preparation requires a fresh directory');
  check(config.schema === 'lifeline-fixed-teacher-job-v3' && ['cost-calibration', 'labels'].includes(config.mode), 'Invalid teacher job config');
  check(!config.singleRoot || config.mode === 'cost-calibration', 'Single-root cells are cost probes, not comparison labels');
  check(config.selections.length > 0 && config.horizons.length > 0 && config.responses.length > 0, 'Empty teacher job');
  check(config.horizons.every(n => Number.isInteger(n) && n >= 0 && n <= 256)
    && new Set(config.horizons).size === config.horizons.length, 'Invalid comparison horizons');
  check(config.responses.every(name => ['medium', 'simple'].includes(name))
    && new Set(config.responses).size === config.responses.length, 'Invalid response set');
  check(config.cellTimeMs > 0 && config.cellTimeMs <= 120000 && Number.isInteger(config.minimaxNodes) && config.minimaxNodes > 0,
    'Invalid teacher cost ceiling');
  const leafKeys = ['nodeWeight', 'coverageWeight', 'reachWeight', 'valueTemperature'];
  check(config.leafSettings && Object.keys(config.leafSettings).length === leafKeys.length
    && leafKeys.every(key => Number.isFinite(config.leafSettings[key]))
    && leafKeys.slice(0, 3).every(key => config.leafSettings[key] >= 0)
    && config.leafSettings.nodeWeight + config.leafSettings.coverageWeight + config.leafSettings.reachWeight > 0
    && config.leafSettings.valueTemperature > 0, 'Explicit finite v2 leaf settings are required');
  if (!config.fixture) check(Number.isInteger(config.maxWallSeconds) && Number.isInteger(config.workerWallSeconds),
    'Real teacher wall budgets must be explicitly frozen after cost calibration');
  if (!config.fixture) check(config.minimaxNodes === 1200, 'The v3 real teacher keeps the agreed 1200-node minimax proposal');
  const dataRoot = resolve(config.dataRoot), runtimeSourceRun = resolve(config.runtimeSourceRun ?? dataRoot); await mkdir(root, { recursive: true });
  const files = { [configPath]: await hashFile(configPath) }, contract = await selectionContract(config, files), selections = [];
  const frozen = await freezeLateSnapshot(runtimeSourceRun, root);
  for (const selection of config.selections) {
    const path = resolve(dataRoot, selection.path), episode = unseal(await json(path)); files[path] = await hashFile(path);
    const sample = episode.samples.find(sample => sample.sampleId === selection.sampleId);
    check(sample && /^[a-zA-Z0-9_-]+$/.test(sampleKey(sample)), 'Missing or unsafe sample ID');
    check(config.fixture === true || sample.gridSize === 15 && sample.playerCount >= 3 && sample.playerCount <= 6, 'Expected native size15 late sample');
    if (config.mode === 'cost-calibration') check(sample.split === 'train', 'Cost calibration must not consume validation/heldout');
    else check(['train', 'validation'].includes(sample.split), 'Development labels cannot open sealed heldout samples');
    if (contract) {
      const expected = contract.expected.find(row => row.sampleId === sample.sampleId);
      check(expected && resolve(dataRoot, expected.path) === path && expected.sampleSha256 === sha(JSON.stringify(sample)), 'Selected source sample identity mismatch');
      check(await hashFile(path) === expected.episodeSha256, 'Selected source episode identity mismatch');
      check(sample.split === 'train', 'Cost and trial preparation cannot read validation or heldout');
      if (config.mode === 'labels') check(!contract.exclusions.selections.some(row => row.sampleId === sample.sampleId
        || row.modelObservationHash === sample.modelObservationHash), 'Permanent cost sample or matching observation cannot supply labels');
    }
    selections.push({ path, sampleId: sampleKey(sample), sampleSha256: sha(JSON.stringify(sample)),
      playerCount: sample.playerCount, split: sample.split, ply: sample.ply, modelObservationHash: sample.modelObservationHash ?? null });
  }
  check(new Set(selections.map(item => item.sampleId)).size === selections.length, 'Duplicate teacher selection');
  const implementations = {};
  for (const file of [SELF, resolve(ROOT, 'web/tools/multiplayer-fixed-teacher-v3.mjs'),
    resolve(ROOT, 'web/tools/multiplayer-heuristic-value-v2.mjs'),
    resolve(ROOT, 'web/tools/multiplayer-data-lib.mjs'), resolve(ROOT, 'web/tools/multiplayer-late-data-lib.mjs'),
    resolve(ROOT, 'web/tools/multiplayer-fixed-teacher-launch-v3.mjs'), resolve(ROOT, 'web/tools/multiplayer-fixed-teacher-launch-v1.mjs'),
    resolve(ROOT, 'web/tools/supervise-three-player-job.mjs'), resolve(ROOT, 'web/tools/multiplayer-data-deadline-guard.mjs')]) implementations[file] = await hashFile(file);
  const protocol = { schema: 'lifeline-fixed-teacher-protocol-v3', config, dataRoot, runtimeSourceRun, files, frozen, implementations, selections,
    teacherCore: { path: resolve(ROOT, 'web/tools/multiplayer-fixed-teacher-v3.mjs'),
      sha256: implementations[resolve(ROOT, 'web/tools/multiplayer-fixed-teacher-v3.mjs')] },
    proposalStrategy: PROPOSAL_STRATEGY, proposalStrategyIdentity,
    leafEvaluationContract: LEAF_EVALUATION_CONTRACT, leafContractIdentity,
    selectionSha256: config.expectedSelectionSha256 ?? null, exclusionsSha256: config.expectedExclusionsSha256 ?? null,
    scope: 'Conditional candidate preference only. Cost calibration samples must be excluded from later train/validation/heldout use.',
    interruption: 'Completed cells immutable; incomplete action checkpoints replayed, no policy decisions repeated; normal timeout is terminal for that cell.',
    cellBudgetContract: 'Each cell receives one immutable absolute wall deadline at its first attempt. Pause, exit, replay and checkpoint I/O consume this same budget; resume never refunds time. checkpoint.elapsedMs is diagnostic active time only.' };
  await atomic(resolve(root, 'protocol.json'), seal(protocol));
  const job = { schema: 'lifeline-supervised-job-v1', run_root: root, cwd: ROOT,
    command: [process.execPath, SELF, 'run', '--root', root],
    identity_files: [resolve(root, 'protocol.json'), ...Object.keys(implementations),
      ...Object.keys(frozen).map(file => resolve(root, 'frozen', file)), ...Object.keys(files)],
    max_wall_seconds: config.maxWallSeconds ?? 1200,
    worker_wall_seconds: config.workerWallSeconds ?? 60, stop_grace_seconds: 3, poll_ms: 200,
    max_restarts: 3, max_no_progress_exits: 3 };
  check(job.max_wall_seconds > 0 && job.max_wall_seconds <= 7200 && job.worker_wall_seconds > 0
    && job.worker_wall_seconds <= 300, 'Invalid external wall-clock bounds');
  await writeFile(resolve(root, 'supervised-job.json'), JSON.stringify(job, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: 'PREPARED_FIXED_TEACHER_V3_NOT_RUN', selections: selections.length, root }));
}

async function context(root) {
  const protocol = unseal(await json(resolve(root, 'protocol.json'))), identity = sha(JSON.stringify(protocol));
  check(protocol.schema === 'lifeline-fixed-teacher-protocol-v3' && protocol.leafContractIdentity === leafContractIdentity,
    'Teacher v3 protocol/leaf identity mismatch');
  assert.deepEqual(protocol.leafEvaluationContract, LEAF_EVALUATION_CONTRACT);
  assert.deepEqual(protocol.proposalStrategy, PROPOSAL_STRATEGY); assert.equal(protocol.proposalStrategyIdentity, proposalStrategyIdentity);
  assert.equal(protocol.teacherCore.path, resolve(ROOT, 'web/tools/multiplayer-fixed-teacher-v3.mjs'));
  assert.equal(protocol.teacherCore.sha256, protocol.implementations[protocol.teacherCore.path]);
  for (const [file, expected] of Object.entries({ ...protocol.files, ...protocol.implementations })) check(await hashFile(file) === expected, `Frozen teacher input drift: ${file}`);
  for (const [file, expected] of Object.entries(protocol.frozen)) check(await hashFile(resolve(root, 'frozen', file)) === expected, `Frozen runtime drift: ${file}`);
  assert.deepEqual(unseal(await json(resolve(root, 'frozen-files.json'))), protocol.frozen, 'Frozen runtime index mismatch');
  return { protocol, identity };
}
async function worker(verifyOnly = false) {
  if (!verifyOnly) rejectRetiredTrainingEntry("multiplayer-fixed-teacher-v3");
  const root = resolve(options.root), release = await lease(root), started = performance.now();
  try {
    const { protocol, identity } = await context(root);
    check(verifyOnly || protocol.config.fixture || process.env.LIFELINE_SUPERVISOR_ATTEMPT,
      'Non-fixture teacher jobs require independent supervision');
    let absoluteBudget = null;
    if (!verifyOnly && (!protocol.config.fixture || protocol.config.requireAbsoluteBudget)) {
      absoluteBudget = unseal(await json(resolve(root, 'absolute-budget.json')));
      check(absoluteBudget.noResumeBudgetExtension === true
        && absoluteBudget.jobSha256 === await hashFile(resolve(root, 'supervised-job.json'))
        && absoluteBudget.protocolSha256 === await hashFile(resolve(root, 'protocol.json')),
      'Teacher absolute budget identity mismatch');
      check(Date.now() < absoluteBudget.originalDeadlineEpochMs, 'Original teacher absolute budget exhausted');
    }
    await quarantineLateTemps(root);
    let progressUnits = 0, completedCells = 0, exhaustedCells = 0, completeComparisons = 0, eligibleLabels = 0;
    const summaries = [], artifactRefs = [];
    const progress = async status => atomic(resolve(root, 'progress.json'), seal({ schema: 'lifeline-fixed-teacher-job-progress-v3', identity, leafContractIdentity, status,
      progress_units: progressUnits, completedCells, exhaustedCells, completeComparisons, eligibleLabels }));
    // Restore all durable counters first. PAUSE/STOP or a segment yield after
    // recovery must never publish a lower progress value to the supervisor.
    for (const selection of protocol.selections) {
      const directory = resolve(root, 'units', selection.sampleId), rawProposal = await json(resolve(directory, 'proposal.json'), true);
      if (!rawProposal) continue;
      const savedProposal = unseal(rawProposal);
      check(savedProposal.schema === 'lifeline-fixed-teacher-proposal-record-v3' && savedProposal.identity === identity
        && savedProposal.leafContractIdentity === leafContractIdentity, 'Saved proposal record mismatch');
      const candidates = protocol.config.singleRoot ? savedProposal.proposal.candidates.slice(0, 1) : savedProposal.proposal.candidates;
      for (let ci = 0; ci < candidates.length; ci++) for (const horizon of protocol.config.horizons) for (const response of protocol.config.responses) {
        const name = `candidate-${ci}-h${horizon}-${response}`, rawResult = await json(resolve(directory, `${name}.json`), true);
        if (rawResult) {
          const result = unseal(rawResult); check(result.schema === 'lifeline-fixed-teacher-cell-record-v3' && result.identity === identity
            && result.leafContractIdentity === leafContractIdentity && Number.isInteger(result.actions) && result.actions >= 0, 'Saved cell counter mismatch');
          check(['COMPLETE', 'BUDGET_EXHAUSTED'].includes(result.status), 'Invalid durable cell status');
          progressUnits += result.actions + 1;
          if (result.status === 'COMPLETE') completedCells++; else exhaustedCells++;
        } else {
          const rawCheckpoint = await json(resolve(directory, `${name}.checkpoint.json`), true);
          if (rawCheckpoint) {
            const checkpoint = unseal(rawCheckpoint); check(checkpoint.schema === 'lifeline-fixed-teacher-checkpoint-record-v3'
              && checkpoint.identity === identity && checkpoint.leafContractIdentity === leafContractIdentity
              && Array.isArray(checkpoint.checkpoint.actions), 'Saved checkpoint counter mismatch');
            progressUnits += checkpoint.checkpoint.actions.length;
          }
        }
      }
      const rawLabel = await json(resolve(directory, 'label.json'), true);
      if (rawLabel) {
        const label = unseal(rawLabel); check(label.schema === 'lifeline-fixed-teacher-label-record-v3'
          && label.identity === identity && label.leafContractIdentity === leafContractIdentity, 'Saved label counter mismatch');
        completeComparisons++; eligibleLabels += Number(label.label.eligible);
      }
    }
    await progress('RUNNING');
    const { runtime, model, source } = await loadLateRuntime(root);
    const manifest = await json(resolve(source, 'assets/research-ai/multiplayer-v1/manifest.json'));
    const simple = manifest.models.find(model => model.id === 'multiplayer-easy-v1'); check(simple, 'Missing simple300 teacher');
    const control = async () => {
      for (const [marker, status] of [['STOP', 'STOPPED'], ['PAUSE', 'PAUSED']]) if (await exists(resolve(root, marker))) throw new ControlStop(status);
      if (absoluteBudget && Date.now() >= absoluteBudget.originalDeadlineEpochMs) {
        await writeFile(resolve(root, 'STOP'), 'Original teacher absolute deadline reached.\n', { flag: 'a' });
        throw new ControlStop('STOPPED');
      }
      const segmentMs = (protocol.config.workerWallSeconds ?? 60) * 1000;
      const reserve = Math.min(protocol.config.cellTimeMs + 1000, segmentMs / 2);
      if (performance.now() - started >= segmentMs - reserve) throw new ControlStop('YIELDED');
    };
    try {
      for (const selection of protocol.selections) {
        const episode = unseal(await json(selection.path)), sample = episode.samples.find(sample => sampleKey(sample) === selection.sampleId);
        check(sha(JSON.stringify(sample)) === selection.sampleSha256, 'Teacher sample changed');
        const engine = restoreEngine(runtime, sample.state), medium = await runtime.createMediumRuntime(engine);
        const teacher = createFixedCandidateTeacher(runtime, { gnn: model, medium: medium.policySpec, simple,
          minimaxNodes: protocol.config.minimaxNodes, ...protocol.config.leafSettings });
        const directory = resolve(root, 'units', selection.sampleId); await mkdir(directory, { recursive: true });
        const proposalPath = resolve(directory, 'proposal.json'); let proposal;
        if (await exists(proposalPath)) {
          const saved = unseal(await json(proposalPath)); check(saved.identity === identity, 'Proposal run identity mismatch'); proposal = saved.proposal;
          check(proposal.schema === 'lifeline-fixed-candidate-proposals-v3' && proposal.leafContractIdentity === leafContractIdentity
            && proposal.proposalStrategyIdentity === proposalStrategyIdentity
            && proposal.teacherIdentity === teacher.identity && proposal.sourceIdentity === sha(JSON.stringify(runtime.serializeEngineState(engine))), 'Proposal source mismatch');
        } else {
          check(!verifyOnly, 'Missing proposal'); await control();
          if (protocol.config.fixture && options['test-proposal-delay-ms']) await new Promise(done => setTimeout(done, Number(options['test-proposal-delay-ms'])));
          proposal = teacher.propose(engine);
          await immutable(proposalPath, seal({ schema: 'lifeline-fixed-teacher-proposal-record-v3', identity, leafContractIdentity, proposal }));
        }
        const cells = [], budgetOutcomes = [], evaluatedCandidates = protocol.config.singleRoot ? proposal.candidates.slice(0, 1) : proposal.candidates;
        for (let ci = 0; ci < evaluatedCandidates.length; ci++) for (const horizon of protocol.config.horizons) for (const response of protocol.config.responses) {
          const name = `candidate-${ci}-h${horizon}-${response}`, resultPath = resolve(directory, `${name}.json`), checkpointPath = resolve(directory, `${name}.checkpoint.json`);
          const cellIdentity = sha(JSON.stringify({ teacher: teacher.identity, sourceIdentity: proposal.sourceIdentity,
            point: proposal.candidates[ci].point, response, horizon }));
          const budgetPath = resolve(directory, `${name}.budget.json`);
          let cellBudget = await json(budgetPath, true);
          if (cellBudget) {
            cellBudget = unseal(cellBudget);
            check(cellBudget.schema === 'lifeline-fixed-teacher-cell-absolute-budget-v3' && cellBudget.identity === identity
              && cellBudget.cellIdentity === cellIdentity && cellBudget.timeMs === protocol.config.cellTimeMs
              && Number.isSafeInteger(cellBudget.createdEpochMs)
              && cellBudget.originalDeadlineEpochMs === cellBudget.createdEpochMs + cellBudget.timeMs
              && cellBudget.noResumeBudgetExtension === true, 'Cell absolute budget identity mismatch');
          }
          if (await exists(resultPath)) {
            const result = unseal(await json(resultPath)); check(result.identity === identity && result.leafContractIdentity === leafContractIdentity
              && result.schema === 'lifeline-fixed-teacher-cell-record-v3', 'Cell run identity mismatch');
            check(cellBudget && result.cellBudgetSha256 === await hashFile(budgetPath), 'Completed cell absolute budget changed');
            if (result.status === 'BUDGET_EXHAUSTED') budgetOutcomes.push(result);
            else { check(result.status === 'COMPLETE', 'Unknown cell status'); cells.push(result.cell); }
            continue;
          }
          check(!verifyOnly, 'Missing teacher cell'); await control();
          const previous = await json(checkpointPath, true), saved = previous ? unseal(previous) : null;
          if (saved) check(saved.identity === identity && saved.leafContractIdentity === leafContractIdentity
            && saved.schema === 'lifeline-fixed-teacher-checkpoint-record-v3', 'Checkpoint run identity mismatch');
          let latest = saved?.checkpoint ?? null, priorActions = latest?.actions.length ?? 0;
          if (!cellBudget) {
            check(!saved, 'A resumed cell cannot invent a new absolute budget');
            const createdEpochMs = Date.now();
            cellBudget = { schema: 'lifeline-fixed-teacher-cell-absolute-budget-v3', identity, cellIdentity,
              timeMs: protocol.config.cellTimeMs, createdEpochMs, originalDeadlineEpochMs: createdEpochMs + protocol.config.cellTimeMs,
              noResumeBudgetExtension: true };
            await immutable(budgetPath, seal(cellBudget));
          }
          const cellBudgetSha256 = await hashFile(budgetPath);
          const started = performance.now(), elapsedPrior = latest?.elapsedMs ?? 0;
          try {
            const remainingWallMs = cellBudget.originalDeadlineEpochMs - Date.now();
            if (remainingWallMs <= 0) throw new FixedTeacherBudgetError();
            const cell = await teacher.evaluateCell(engine, proposal.candidates[ci], { response, horizon,
              // The kernel subtracts elapsedPrior on resume. Add it here so
              // its remaining allowance is exactly the durable wall remainder.
              timeMs: elapsedPrior + remainingWallMs, resume: latest, beforeStep: async () => {
                await control();
                if (Date.now() >= cellBudget.originalDeadlineEpochMs) throw new FixedTeacherBudgetError();
              },
              onStep: async checkpoint => {
                latest = checkpoint; await atomic(checkpointPath, seal({ schema: 'lifeline-fixed-teacher-checkpoint-record-v3', identity, leafContractIdentity, checkpoint }));
                progressUnits += checkpoint.actions.length - priorActions; priorActions = checkpoint.actions.length;
                await progress('RUNNING');
                if (protocol.config.fixture && Number(options['test-crash-after-actions']) === progressUnits
                  && !await exists(resolve(root, 'test-crashed'))) {
                  await writeFile(resolve(root, 'test-crashed'), 'controlled crash after committed continuation\n'); process.exit(71);
                }
                if (protocol.config.fixture && options['test-delay-ms']) await new Promise(done => setTimeout(done, Number(options['test-delay-ms'])));
              } });
            await immutable(resultPath, seal({ schema: 'lifeline-fixed-teacher-cell-record-v3', identity, leafContractIdentity,
              cellBudgetSha256, elapsedWallMs: Date.now() - cellBudget.createdEpochMs,
              status: 'COMPLETE', actions: cell.actions.length, cell }));
            cells.push(cell); completedCells++;
            if (protocol.config.fixture && Number(options['test-crash-after-cells']) === completedCells
              && !await exists(resolve(root, 'test-crashed-cells'))) {
              await writeFile(resolve(root, 'test-crashed-cells'), 'controlled crash after immutable cell result\n'); process.exit(72);
            }
          } catch (error) {
            if (!(error instanceof FixedTeacherBudgetError)) throw error;
            const result = { schema: 'lifeline-fixed-teacher-cell-record-v3', identity, leafContractIdentity, cellBudgetSha256,
              elapsedWallMs: Date.now() - cellBudget.createdEpochMs, status: 'BUDGET_EXHAUSTED', actions: latest?.actions.length ?? 0,
              point: proposal.candidates[ci].point, horizon, response, elapsedMs: elapsedPrior + performance.now() - started,
              checkpointCellIdentity: latest?.cellIdentity ?? null, eligible: false };
            await immutable(resultPath, seal(result)); budgetOutcomes.push(result); exhaustedCells++;
          }
          progressUnits++; await progress('RUNNING');
        }
        let label = null;
        if (!budgetOutcomes.length && !protocol.config.singleRoot) {
          label = teacher.assemble(proposal, cells, { horizons: protocol.config.horizons, responses: protocol.config.responses,
            temperature: protocol.config.temperature });
          const labelPath = resolve(directory, 'label.json'), existed = await exists(labelPath);
          await immutable(labelPath, seal({ schema: 'lifeline-fixed-teacher-label-record-v3', identity, leafContractIdentity, label, calibrationOnly: protocol.config.mode === 'cost-calibration' }));
          if (!existed) { completeComparisons++; eligibleLabels += Number(label.eligible); }
        }
        const names = ['proposal.json', ...evaluatedCandidates.flatMap((_, ci) => protocol.config.horizons.flatMap(horizon =>
          protocol.config.responses.flatMap(response => [`candidate-${ci}-h${horizon}-${response}.json`,
            `candidate-${ci}-h${horizon}-${response}.budget.json`]))), ...(label ? ['label.json'] : [])];
        for (const name of names) artifactRefs.push({ path: `units/${selection.sampleId}/${name}`, sha256: await hashFile(resolve(directory, name)) });
        summaries.push({ sampleId: selection.sampleId, playerCount: selection.playerCount, ply: selection.ply, split: selection.split,
          candidates: proposal.candidates.length, evaluatedCandidates: evaluatedCandidates.length,
          singleRootCostOnly: Boolean(protocol.config.singleRoot), proposalMs: proposal.elapsedMs, completeCells: cells.length,
          exhaustedCells: budgetOutcomes.length, eligible: label?.eligible ?? false, selectedPoint: label?.selectedPoint ?? null,
          cells: cells.map(cell => ({ point: cell.point, response: cell.response, horizon: cell.horizon, elapsedMs: cell.elapsedMs,
            terminal: cell.terminal, continuedPlies: cell.continuedPlies, score: cell.score, scoreKind: cell.scoreKind,
            margin: cell.margin, marginKind: cell.marginKind, heuristicMargin: cell.heuristicMargin, nativeAreaMargin: cell.nativeAreaMargin })), budgetOutcomes });
      }
      await immutable(resolve(root, 'verification.json'), seal({ schema: 'lifeline-fixed-teacher-verification-v3', identity, leafContractIdentity,
        teacherCore: protocol.teacherCore, proposalStrategy: PROPOSAL_STRATEGY, proposalStrategyIdentity,
        status: protocol.config.fixture ? 'COMPLETE_FIXED_TEACHER_V3_RECOVERY_FIXTURE' : 'COMPLETE_FIXED_TEACHER_V3_JOB', mode: protocol.config.mode,
        evidenceTier: protocol.config.fixture ? 'RECOVERY-FIXTURE' : protocol.config.mode === 'cost-calibration' ? 'COST-CALIBRATION' : 'TRAIN-TRIAL-LABELS',
        summaries, artifactRefs, completedCells, exhaustedCells, completeComparisons, eligibleLabels,
        limitations: ['Completion is not teacher-quality acceptance or training authorization.', 'Unfinished cells do not generate labels.',
          'Candidate-set preferences do not establish full-legal optimum.'] }));
      await progress('COMPLETE'); console.log(JSON.stringify({ status: protocol.config.fixture ? 'COMPLETE_FIXED_TEACHER_V3_RECOVERY_FIXTURE' : 'COMPLETE_FIXED_TEACHER_V3_JOB', completedCells, exhaustedCells, completeComparisons, eligibleLabels }));
    } catch (error) {
      if (!(error instanceof ControlStop)) throw error;
      await progress(error.status); console.log(JSON.stringify({ status: error.status }));
      if (error.status === 'YIELDED') process.exitCode = 75;
    }
  } finally { await release(); }
}
try {
  if (process.argv[2] === 'prepare') await prepare();
  else if (process.argv[2] === 'run') await worker();
  else if (process.argv[2] === 'verify') await worker(true);
  else throw new Error('Expected prepare, run or verify');
} catch (error) { console.error(error.stack); process.exitCode = error.code === 'EADDRINUSE' ? 76 : 78; }
