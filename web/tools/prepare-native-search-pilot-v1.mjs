// Prepare an isolated search-policy pilot. This module never starts a worker.
import { createHash } from 'node:crypto';
import { mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { sources as arenaSources } from './run-ai-baseline-arena-20261117.mjs';
import { inspectNativePolicyValueParentEvidence, nativePolicyValueFitSourceHashes } from './train-native-policy-value-v1.mjs';

const self = fileURLToPath(import.meta.url), repo = resolve(dirname(self), '../..');
const arena = resolve(repo, 'web/tools/run-ai-baseline-arena-20261117.mjs');
const controller = resolve(repo, 'web/tools/train-native-policy-value-v1.mjs');
const supervisor = resolve(repo, 'web/tools/supervise-ai-experiment-20261117.mjs');
const parentSha = '44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9';
const sha = raw => createHash('sha256').update(raw).digest('hex');
const digest = value => sha(JSON.stringify(value));
const check = (ok, message) => { if (!ok) throw new Error(message); };
const norm = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
const inside = (path, base) => norm(path).startsWith(norm(base) + sep);
const settings = { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', deferTerritoryUpdates: true, protectionRule: 'duel-first-unprotected-v1' };
const domain = { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', rootRulesVersion: 'root-v1', protectionRule: 'duel-first-unprotected-v1' };
async function physical(path) {
  check(isAbsolute(path ?? '') && norm(await realpath(path)) === norm(path), 'Expected physical absolute input');
  return readFile(path);
}
async function put(path, value) {
  const raw = Buffer.from(JSON.stringify(value, null, 2) + '\n'), file = await open(path, 'wx');
  try { await file.writeFile(raw); await file.sync(); } finally { await file.close(); }
  return sha(raw);
}
async function parentEvidence(path, expected) {
  const evidence = await inspectNativePolicyValueParentEvidence(path, expected, { size: 11, testOnly: false });
  const files = [path, ...evidence.files];
  const hashes = {};
  for (const file of files) hashes[file] = sha(await physical(file));
  return { ...evidence, binding: { candidate_path: path, candidate_sha256: expected,
    manifest_path: evidence.files[2], manifest_sha256: hashes[evidence.files[2]], files: hashes } };
}

// Distinct first moves make the four data openings and two reserves separate.
// Only deterministic native legality and four setup actions are evaluated.
export function selectOpenings() {
  const initial = new GameEngine(settings);
  const firstMoves = initial.getLegalMoves().map(row => row.point)
    .filter(point => !['0,1', '0,2'].includes(point.join(',')))
    .sort((a, b) => initial._keyToIdx.get(a.join(',')) - initial._keyToIdx.get(b.join(',')));
  const result = [];
  for (const first of firstMoves) {
    const game = new GameEngine(settings); game._isReplayingBatch = true;
    const actions = [];
    for (let i = 0; i < 4; i++) {
      if (game.gameOver) break;
      const moves = game.getLegalMoves().map(row => row.point)
        .sort((a, b) => game._keyToIdx.get(a.join(',')) - game._keyToIdx.get(b.join(',')));
      const point = i === 0 ? first : moves[0];
      if (!point || !moves.some(move => isDeepStrictEqual(move, point))) break;
      const actor = game.currentPlayer;
      if (!game.playMove(point)?.success) break;
      actions.push({ type: 'move', actor, point: [...point] });
    }
    if (actions.length === 4 && !game.gameOver)
      result.push({ actions, state_sha256: digest(serializeEngineState(game)) });
    if (result.length === 6) break;
  }
  check(result.length === 6 && new Set(result.map(row => row.state_sha256)).size === 6,
    'Not enough distinct four-action openings');
  return result;
}
export function searchProfile(candidatePath, candidateSha256, deep) {
  return { strategy: 'native-pv-puct-v1', candidatePath, candidateSha256, testOnly: false,
    timeLimitMs: 5000, searchTimeMs: 2500, maxSimulations: deep ? 256 : 64,
    maxNodes: deep ? 256 : 64, maxDepth: deep ? 16 : 12, cPuct: 1.4, priorMix: 0.05, proofTimeMs: 75 };
}
function schedule(openings, opponents) {
  return openings.flatMap((opening, i) => opponents(i).flatMap(opponent => [[0, opponent], [opponent, 0]]
    .map(([black, white]) => ({ id: `opening-${opening.id}-black-${black}-white-${white}`,
      openingId: opening.id, blackProfileIndex: black, whiteProfileIndex: white }))));
}
function makeJob(runRoot, command, identityFiles, start, deadline) {
  const seconds = Math.max(1, Math.ceil((deadline - start) / 1000));
  return { schema: 'lifeline-supervised-job-v1', run_root: runRoot, cwd: repo, command,
    identity_files: [...new Set([supervisor, ...identityFiles])].sort(), max_wall_seconds: seconds,
    absolute_deadline_epoch_ms: deadline, worker_wall_seconds: seconds, max_restarts: 2,
    max_no_progress_exits: 2, poll_ms: 1000, stop_grace_seconds: 5 };
}

export async function prepareNativeSearchPilot(opts) {
  const { stage, startEpochMs: start, deadlineEpochMs: deadline } = opts ?? {};
  check(['data', 'fit', 'eval'].includes(stage) && isAbsolute(opts.pilotRoot ?? '')
    && Number.isSafeInteger(start) && Number.isSafeInteger(deadline) && deadline > start
    && deadline - start <= 36000000 && Date.now() >= start && Date.now() < deadline,
  'Expected an active fixed window of at most ten hours');
  const pilot = resolve(opts.pilotRoot), stageRoot = resolve(pilot, stage);
  check(['working/tmp', 'working/local_artifacts'].some(path => inside(pilot, resolve(repo, path))),
    'Pilot root must be local scratch');
  let binding;
  const windowPath = resolve(pilot, 'window.json');
  if (stage === 'data') {
    check(isAbsolute(opts.parentCandidate ?? ''), 'Data stage needs an absolute parent candidate');
    const parent = resolve(opts.parentCandidate);
    binding = (await parentEvidence(parent, parentSha)).binding;
    check(norm(await realpath(dirname(pilot))) === norm(dirname(pilot)), 'Pilot parent must be physical');
    await mkdir(pilot);
    await put(windowPath, { schema: 'native-search-pilot-window-v1', start_epoch_ms: start,
      deadline_epoch_ms: deadline, parent: binding });
  } else {
    check(norm(await realpath(pilot)) === norm(pilot), 'Pilot root must be physical');
    const window = JSON.parse(await physical(windowPath));
    check(window.schema === 'native-search-pilot-window-v1' && window.start_epoch_ms === start
      && window.deadline_epoch_ms === deadline && window.parent?.candidate_sha256 === parentSha,
    'Pilot window or parent mismatch');
    binding = (await parentEvidence(window.parent.candidate_path, parentSha)).binding;
    check(isDeepStrictEqual(binding, window.parent), 'Pinned parent evidence changed');
  }
  const parentPath = binding.candidate_path;
  const selected = selectOpenings();
  let dataPlan = null;
  if (stage !== 'data') {
    dataPlan = JSON.parse(await physical(resolve(pilot, 'data/plan.json')));
    const expected = selected.map((row, i) => ({ id: i < 4 ? `data-${i + 1}` : `reserve-${i - 3}`, ...row }));
    check(dataPlan.schema === 'native-search-pilot-plan-v1' && dataPlan.stage === 'data'
      && isDeepStrictEqual(dataPlan.parent, binding) && isDeepStrictEqual(dataPlan.openings, expected)
      && sha(await physical(resolve(pilot, 'data/config.json'))) === dataPlan.config_sha256,
    'Frozen data plan or opening set changed');
  }
  const note = { schema: 'native-search-pilot-plan-v1', stage, start_epoch_ms: start, deadline_epoch_ms: deadline,
    parent: binding, seed: 20261119, limitations: [
      'Approximate visits are search targets, not defensive-teacher labels or product admission.',
      'A small search budget and forced full-root coverage can yield near-uniform targets and reinforce a weak policy.',
      'Fixed deadline is shared by data, fitting and evaluation; incomplete work remains checkpointed rather than reducing quality.',
      'Openings are distinct within this pilot, not proven fresh against every historical game.',
      'Evaluation is an exploratory paired comparison, not a blind strength result.' ] };
  let config, configPath = resolve(stageRoot, 'config.json'), splitMap = null, splitPath = null, files = [], command;
  if (stage === 'data' || stage === 'eval') {
    let openings, profiles;
    if (stage === 'data') {
      openings = selected.slice(0, 4).map((row, i) => ({ id: `data-${i + 1}`, actions: row.actions }));
      const parent = searchProfile(parentPath, parentSha, true);
      profiles = [parent, { ...parent }, { strategy: 'minimax', depth: 3, timeLimitMs: 2500 }];
      splitMap = { schema: 'lifeline-arena-opening-split-v1', splits: Object.fromEntries(openings.map((o, i) =>
        [o.id, i < 2 ? 'train' : 'validation'])) };
      splitPath = resolve(stageRoot, 'split-map.json');
      note.openings = selected.map((row, i) => ({ id: i < 4 ? openings[i].id : `reserve-${i - 3}`, ...row }));
      note.opening_split = splitMap.splits;
    } else {
      check(isAbsolute(opts.cCandidate ?? ''), 'Eval stage needs an absolute candidate');
      const candidatePath = resolve(opts.cCandidate), candidateRaw = await physical(candidatePath), candidateSha = sha(candidateRaw);
      const candidate = await parentEvidence(candidatePath, candidateSha);
      const fitPlan = JSON.parse(await physical(resolve(pilot, 'fit/plan.json')));
      check(candidate.body.config?.mode === 'joint' && candidate.body.parent_candidate_sha256 === parentSha
        && candidate.body.dataset_manifest_sha256 === fitPlan.dataset_manifest_sha256
        && isDeepStrictEqual(fitPlan.parent, binding), 'Eval candidate is not this pilot joint fit');
      openings = [{ id: 'eval-1', actions: [] }, { id: 'eval-2', actions: selected[4].actions }];
      profiles = [searchProfile(candidatePath, candidateSha, false), searchProfile(parentPath, parentSha, false),
        { strategy: 'minimax', depth: 3, timeLimitMs: 2500 }];
      note.openings = [{ ...openings[0], state_sha256: digest(serializeEngineState(new GameEngine(settings))) },
        { ...openings[1], state_sha256: selected[4].state_sha256 }, { id: 'eval-reserve', ...selected[5] }];
      note.candidate_sha256 = candidateSha;
      note.limitations.push('Canonical genesis was used previously and is not an independent held-out opening.');
      files.push(candidatePath, ...candidate.files, resolve(pilot, 'fit/plan.json'),
        resolve(pilot, 'data/plan.json'), resolve(pilot, 'data/config.json'));
    }
    config = { schema: stage === 'data' ? 'lifeline-baseline-arena-v7-native-selfplay' : 'lifeline-baseline-arena-v6-native-pv',
      description: 'Isolated search-policy pilot; not product admission', settings, profiles, timeoutMs: 5000,
      maxPlies: 200, openings, schedule: schedule(openings, i => stage === 'data' ? [i % 2 === 0 ? 1 : 2] : [1, 2]),
      ...(stage === 'data' ? { dataPolicy: { selection: 'root-visits-temperature-1', seed: 20261119 } } : {}) };
    note.games = config.schedule.length;
  } else {
    check(isAbsolute(opts.datasetRoot ?? '') && isAbsolute(opts.python ?? ''), 'Fit needs absolute dataset and Python paths');
    const dataset = resolve(opts.datasetRoot), python = resolve(opts.python), manifestPath = resolve(dataset, 'manifest.json');
    await physical(python);
    const raw = await physical(manifestPath), manifest = JSON.parse(raw);
    const originalSplitPath = resolve(pilot, 'data/split-map.json');
    const splitHash = sha(await physical(originalSplitPath));
    check(manifest.schema === 'lifeline-native-policy-value-dataset-v1' && manifest.status === 'FROZEN_DATA_NOT_TRAINED'
      && manifest.test_only === false && isDeepStrictEqual(manifest.domain, domain) && Array.isArray(manifest.records)
      && manifest.lineage?.config_sha256 === dataPlan.config_sha256 && manifest.lineage?.split_map_sha256 === splitHash
      && ['train', 'validation'].every(split => manifest.records.some(row => row.split === split
        && row.kind === 'native_search_policy-v1' && Array.isArray(row.states) && row.states.length > 0)),
    'Expected this pilot search dataset with nonempty train and validation targets');
    const fit = { testOnly: false, size: 11, mode: 'joint', device: 'cuda', seed: 20261119, batchSize: 32,
      learningRate: 0.0001, policyWeight: 1, valueWeight: 1, totalUpdates: 300, absoluteDeadlineEpochMs: deadline };
    config = { schema: 'lifeline-native-policy-value-fit-config-v1', datasetRoot: dataset, manifestPath,
      manifestSha256: sha(raw), runRoot: stageRoot, parentCandidatePath: parentPath, parentCandidateSha256: parentSha,
      pythonExecutable: python, fit };
    const frozen = await nativePolicyValueFitSourceHashes(python);
    files.push(manifestPath, python, resolve(pilot, 'data/plan.json'), resolve(pilot, 'data/config.json'), originalSplitPath,
      ...Object.keys(frozen).map(path => isAbsolute(path) ? path : resolve(repo, path)));
    const naturalSplits = new Set();
    for (const row of manifest.records) {
      for (const ref of [row.trajectory, row.proof, row.search].filter(Boolean)) {
        check(typeof ref.path === 'string' && !isAbsolute(ref.path) && !ref.path.includes('\\')
          && ref.path.split('/').every(part => part && part !== '.' && part !== '..'), 'Invalid dataset reference');
        const path = resolve(dataset, ref.path), bytes = await physical(path);
        check(inside(path, dataset) && sha(bytes) === ref.sha256, 'Dataset record drift');
        if (ref === row.trajectory && row.kind === 'native_search_policy-v1' && row.states?.length > 0
            && JSON.parse(bytes).result?.kind === 'natural_terminal') naturalSplits.add(row.split);
        files.push(path);
      }
    }
    check(['train', 'validation'].every(split => naturalSplits.has(split)),
      'Both splits need at least one nonempty natural-terminal search record for value targets');
    note.dataset_manifest_sha256 = sha(raw);
    note.fit = fit;
    note.openings = dataPlan.openings;
    note.opening_split = dataPlan.opening_split;
    note.initialization = 'weights-only from frozen parent; new optimizer and random state';
  }
  check(Date.now() < deadline, 'Pilot deadline passed while preparing');
  await mkdir(stageRoot);
  const configHash = await put(configPath, config);
  if (splitMap) await put(splitPath, splitMap);
  files.push(self, configPath, windowPath, parentPath, ...Object.keys(binding.files));
  if (stage === 'data' || stage === 'eval') {
    const known = await arenaSources(config, { sourceHashes: {} }, { sourceHashes: {} });
    files.push(arena, ...Object.keys(known), ...(splitPath ? [splitPath] : []));
    command = [process.execPath, arena, '--config', configPath, '--run-root', stageRoot];
  } else {
    const remaining = Math.max(1, Math.floor((deadline - Date.now()) / 1000));
    files.push(controller);
    command = [process.execPath, controller, '--config', configPath, '--config-sha256', configHash,
      '--max-new-prepare-records', '100000', '--max-new-updates', '300', '--max-seconds', String(remaining)];
  }
  check(Date.now() < deadline, 'Pilot deadline passed before job creation');
  const jobPath = resolve(stageRoot, 'job.json'), job = makeJob(stageRoot, command, files, start, deadline);
  const jobHash = await put(jobPath, job);
  await put(resolve(stageRoot, 'plan.json'), { ...note, config_sha256: configHash, job_sha256: jobHash });
  return { status: 'DRAFT_NOT_STARTED', stage, run_root: stageRoot, config: configPath, config_sha256: configHash,
    job: jobPath, job_sha256: jobHash, split_map: splitPath, deadline_epoch_ms: deadline,
    start_command: [process.execPath, supervisor, '--job', jobPath, '--detach'] };
}

async function main(args) {
  const options = new Map();
  const names = new Map([['--stage', 'stage'], ['--pilot-root', 'pilotRoot'], ['--start-epoch-ms', 'startEpochMs'],
    ['--deadline-epoch-ms', 'deadlineEpochMs'], ['--parent-candidate', 'parentCandidate'],
    ['--dataset-root', 'datasetRoot'], ['--python', 'python'], ['--c-candidate', 'cCandidate']]);
  for (let i = 0; i < args.length; i++) {
    const name = names.get(args[i]);
    check(name && !options.has(name) && args[i + 1] !== undefined, 'Unknown, duplicate or missing option');
    options.set(name, args[++i]);
  }
  const opts = Object.fromEntries(options);
  opts.startEpochMs = Number(opts.startEpochMs); opts.deadlineEpochMs = Number(opts.deadlineEpochMs);
  console.log(JSON.stringify(await prepareNativeSearchPilot(opts)));
}
if (process.argv[1] && resolve(process.argv[1]) === self) {
  try { await main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
