import { rejectRetiredTrainingEntry } from "./training-policy-v1.mjs";
// Durable offline teacher cells. Long execution is launched only through the
// independent supervisor; intentional budget exhaustion is a final outcome.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha, seal, unseal, json, atomic, immutable, lease, restoreEngine } from './multiplayer-data-lib.mjs';
import { freezeLateSnapshot, loadLateRuntime, quarantineLateTemps } from './multiplayer-late-data-lib.mjs';
import { createFixedCandidateTeacher, FixedTeacherBudgetError } from './multiplayer-fixed-teacher-v1.mjs';

const SELF = fileURLToPath(import.meta.url), ROOT = resolve(dirname(SELF), '../..');
const options = Object.fromEntries(process.argv.slice(3).reduce((all, word, i, words) => i % 2 ? all
  : [...all, [word.replace(/^--/, ''), words[i + 1]]], []));
const hashFile = async file => sha(await readFile(file));
const exists = async file => (await readFile(file).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error))) !== null;
const check = (condition, message) => { if (!condition) throw new Error(message); };
const sampleKey = sample => sample.sampleId;
class ControlStop extends Error { constructor(status) { super(status); this.status = status; } }

async function prepare() {
  rejectRetiredTrainingEntry("multiplayer-fixed-teacher-v1");
  const root = resolve(options.root), configPath = resolve(options.config), config = await json(configPath);
  check(!await exists(resolve(root, 'protocol.json')), 'Teacher preparation requires a fresh directory');
  check(config.schema === 'lifeline-fixed-teacher-job-v1' && ['cost-calibration', 'labels'].includes(config.mode), 'Invalid teacher job config');
  check(!config.singleRoot || config.mode === 'cost-calibration', 'Single-root cells are cost probes, not comparison labels');
  check(config.selections.length > 0 && config.horizons.length > 0 && config.responses.length > 0, 'Empty teacher job');
  check(config.horizons.every(n => Number.isInteger(n) && n >= 0 && n <= 256)
    && new Set(config.horizons).size === config.horizons.length, 'Invalid comparison horizons');
  check(config.responses.every(name => ['medium', 'simple'].includes(name))
    && new Set(config.responses).size === config.responses.length, 'Invalid response set');
  check(config.cellTimeMs > 0 && config.cellTimeMs <= 120000 && Number.isInteger(config.minimaxNodes) && config.minimaxNodes > 0,
    'Invalid teacher cost ceiling');
  const dataRoot = resolve(config.dataRoot), runtimeSourceRun = resolve(config.runtimeSourceRun ?? dataRoot); await mkdir(root, { recursive: true });
  const frozen = await freezeLateSnapshot(runtimeSourceRun, root), files = { [configPath]: await hashFile(configPath) }, selections = [];
  for (const selection of config.selections) {
    const path = resolve(dataRoot, selection.path), episode = unseal(await json(path)); files[path] = await hashFile(path);
    const sample = episode.samples.find(sample => sample.sampleId === selection.sampleId);
    check(sample && /^[a-zA-Z0-9_-]+$/.test(sampleKey(sample)), 'Missing or unsafe sample ID');
    check(config.fixture === true || sample.gridSize === 15 && sample.playerCount >= 3 && sample.playerCount <= 6, 'Expected native size15 late sample');
    if (config.mode === 'cost-calibration') check(sample.split === 'train', 'Cost calibration must not consume validation/heldout');
    else check(['train', 'validation'].includes(sample.split), 'Development labels cannot open sealed heldout samples');
    selections.push({ path, sampleId: sampleKey(sample), sampleSha256: sha(JSON.stringify(sample)),
      playerCount: sample.playerCount, split: sample.split, ply: sample.ply });
  }
  check(new Set(selections.map(item => item.sampleId)).size === selections.length, 'Duplicate teacher selection');
  const implementations = {};
  for (const file of [SELF, resolve(ROOT, 'web/tools/multiplayer-fixed-teacher-v1.mjs'),
    resolve(ROOT, 'web/tools/multiplayer-data-lib.mjs'), resolve(ROOT, 'web/tools/multiplayer-late-data-lib.mjs'),
    resolve(ROOT, 'web/tools/multiplayer-fixed-teacher-launch-v1.mjs'), resolve(ROOT, 'web/tools/multiplayer-data-deadline-guard.mjs')]) implementations[file] = await hashFile(file);
  const protocol = { schema: 'lifeline-fixed-teacher-protocol-v1', config, dataRoot, runtimeSourceRun, files, frozen, implementations, selections,
    scope: 'Conditional candidate preference only. Cost calibration samples must be excluded from later train/validation/heldout use.',
    interruption: 'Completed cells immutable; incomplete action checkpoints replayed, no policy decisions repeated; normal timeout is terminal for that cell.' };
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
  console.log(JSON.stringify({ status: 'PREPARED_FIXED_TEACHER', selections: selections.length, root }));
}

async function context(root) {
  const protocol = unseal(await json(resolve(root, 'protocol.json'))), identity = sha(JSON.stringify(protocol));
  for (const [file, expected] of Object.entries({ ...protocol.files, ...protocol.implementations })) check(await hashFile(file) === expected, `Frozen teacher input drift: ${file}`);
  for (const [file, expected] of Object.entries(protocol.frozen)) check(await hashFile(resolve(root, 'frozen', file)) === expected, `Frozen runtime drift: ${file}`);
  return { protocol, identity };
}
async function worker(verifyOnly = false) {
  if (!verifyOnly) rejectRetiredTrainingEntry("multiplayer-fixed-teacher-v1");
  const root = resolve(options.root), release = await lease(root), started = performance.now();
  try {
    const { protocol, identity } = await context(root), { runtime, model, source } = await loadLateRuntime(root);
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
    const manifest = await json(resolve(source, 'assets/research-ai/multiplayer-v1/manifest.json'));
    const simple = manifest.models.find(model => model.id === 'multiplayer-easy-v1'); check(simple, 'Missing simple300 teacher');
    await quarantineLateTemps(root);
    let progressUnits = 0, completedCells = 0, exhaustedCells = 0, completeComparisons = 0, eligibleLabels = 0;
    const summaries = [];
    const progress = async status => atomic(resolve(root, 'progress.json'), seal({ identity, status,
      progress_units: progressUnits, completedCells, exhaustedCells, completeComparisons, eligibleLabels }));
    const control = async () => {
      for (const [marker, status] of [['STOP', 'STOPPED'], ['PAUSE', 'PAUSED']]) if (await exists(resolve(root, marker))) throw new ControlStop(status);
      check(!absoluteBudget || Date.now() < absoluteBudget.originalDeadlineEpochMs, 'Original teacher absolute budget exhausted');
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
          minimaxNodes: protocol.config.minimaxNodes });
        const directory = resolve(root, 'units', selection.sampleId); await mkdir(directory, { recursive: true });
        const proposalPath = resolve(directory, 'proposal.json'); let proposal;
        if (await exists(proposalPath)) {
          const saved = unseal(await json(proposalPath)); check(saved.identity === identity, 'Proposal run identity mismatch'); proposal = saved.proposal;
          check(proposal.teacherIdentity === teacher.identity && proposal.sourceIdentity === sha(JSON.stringify(runtime.serializeEngineState(engine))), 'Proposal source mismatch');
        } else {
          check(!verifyOnly, 'Missing proposal'); await control(); proposal = teacher.propose(engine);
          await immutable(proposalPath, seal({ identity, proposal }));
        }
        const cells = [], budgetOutcomes = [], evaluatedCandidates = protocol.config.singleRoot ? proposal.candidates.slice(0, 1) : proposal.candidates;
        for (let ci = 0; ci < evaluatedCandidates.length; ci++) for (const horizon of protocol.config.horizons) for (const response of protocol.config.responses) {
          const name = `candidate-${ci}-h${horizon}-${response}`, resultPath = resolve(directory, `${name}.json`), checkpointPath = resolve(directory, `${name}.checkpoint.json`);
          if (await exists(resultPath)) {
            const result = unseal(await json(resultPath)); check(result.identity === identity, 'Cell run identity mismatch');
            if (result.status === 'BUDGET_EXHAUSTED') { exhaustedCells++; budgetOutcomes.push(result); }
            else { check(result.status === 'COMPLETE', 'Unknown cell status'); cells.push(result.cell); completedCells++; }
            progressUnits += result.actions + 1; continue;
          }
          check(!verifyOnly, 'Missing teacher cell'); await control();
          const previous = await json(checkpointPath, true), saved = previous ? unseal(previous) : null;
          if (saved) check(saved.identity === identity, 'Checkpoint run identity mismatch');
          let latest = saved?.checkpoint ?? null, priorActions = latest?.actions.length ?? 0;
          progressUnits += priorActions;
          const started = performance.now(), elapsedPrior = latest?.elapsedMs ?? 0;
          try {
            const cell = await teacher.evaluateCell(engine, proposal.candidates[ci], { response, horizon,
              timeMs: protocol.config.cellTimeMs, resume: latest, beforeStep: control,
              onStep: async checkpoint => {
                latest = checkpoint; await atomic(checkpointPath, seal({ identity, checkpoint }));
                progressUnits += checkpoint.actions.length - priorActions; priorActions = checkpoint.actions.length;
                await progress('RUNNING');
                if (protocol.config.fixture && Number(options['test-crash-after-actions']) === progressUnits
                  && !await exists(resolve(root, 'test-crashed'))) {
                  await writeFile(resolve(root, 'test-crashed'), 'controlled crash after committed continuation\n'); process.exit(71);
                }
                if (protocol.config.fixture && options['test-delay-ms']) await new Promise(done => setTimeout(done, Number(options['test-delay-ms'])));
              } });
            await immutable(resultPath, seal({ identity, status: 'COMPLETE', actions: cell.actions.length, cell }));
            cells.push(cell); completedCells++;
          } catch (error) {
            if (!(error instanceof FixedTeacherBudgetError)) throw error;
            const result = { identity, status: 'BUDGET_EXHAUSTED', actions: latest?.actions.length ?? 0,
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
          await immutable(resolve(directory, 'label.json'), seal({ identity, label, calibrationOnly: protocol.config.mode === 'cost-calibration' }));
          completeComparisons++; eligibleLabels += Number(label.eligible);
        }
        summaries.push({ sampleId: selection.sampleId, playerCount: selection.playerCount, ply: selection.ply, split: selection.split,
          candidates: proposal.candidates.length, evaluatedCandidates: evaluatedCandidates.length,
          singleRootCostOnly: Boolean(protocol.config.singleRoot), proposalMs: proposal.elapsedMs, completeCells: cells.length,
          exhaustedCells: budgetOutcomes.length, eligible: label?.eligible ?? false, selectedPoint: label?.selectedPoint ?? null,
          cells: cells.map(cell => ({ point: cell.point, response: cell.response, horizon: cell.horizon, elapsedMs: cell.elapsedMs,
            terminal: cell.terminal, continuedPlies: cell.continuedPlies, score: cell.score })), budgetOutcomes });
      }
      await immutable(resolve(root, 'verification.json'), seal({ identity, status: 'COMPLETE_FIXED_TEACHER_JOB', mode: protocol.config.mode,
        summaries, completedCells, exhaustedCells, completeComparisons, eligibleLabels,
        limitations: ['Completion is not teacher-quality acceptance or training authorization.', 'Unfinished cells do not generate labels.',
          'Candidate-set preferences do not establish full-legal optimum.'] }));
      await progress('COMPLETE'); console.log(JSON.stringify({ status: 'COMPLETE_FIXED_TEACHER_JOB', completedCells, exhaustedCells, completeComparisons, eligibleLabels }));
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
