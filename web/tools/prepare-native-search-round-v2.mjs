// Prepare fixed-window round-two jobs. This module never launches a worker.
import { createHash } from 'node:crypto';
import { mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { sources as arenaSources } from './run-ai-baseline-arena-20261117.mjs';
import { validNativePvProfile } from './native-pv-arena-adapter-v1.mjs';
import { inspectNativePolicyValueParentEvidence, nativePolicyValueFitSourceHashes } from './train-native-policy-value-v1.mjs';

const self = fileURLToPath(import.meta.url), repo = resolve(dirname(self), '../..');
const arena = resolve(repo, 'web/tools/run-ai-baseline-arena-20261117.mjs');
const controller = resolve(repo, 'web/tools/train-native-policy-value-v1.mjs');
const supervisor = resolve(repo, 'web/tools/supervise-ai-experiment-20261117.mjs');
const start = 1794998400277, deadline = 1795034400277;
const knownParents = ['44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9',
  '27db6a6e2d32f3efda4d6e2c2b9112717871813f1f1050de8525af86e7cce8a6'];
const gailManifest = resolve(repo, 'web/web前端/assets/research-ai/model-free-manifest.json');
const gailAsset = resolve(repo, 'web/web前端/assets/research-ai/gail-all-sizes.f32');
const sha = raw => createHash('sha256').update(raw).digest('hex');
const digest = value => sha(JSON.stringify(value));
const check = (ok, message) => { if (!ok) throw new Error(message); };
const norm = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
const inside = (path, base) => norm(path).startsWith(norm(base) + sep);
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const settings = { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', deferTerritoryUpdates: true, protectionRule: 'duel-first-unprotected-v1' };
const domain = { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', rootRulesVersion: 'root-v1', protectionRule: 'duel-first-unprotected-v1' };

async function physical(path) {
  check(isAbsolute(path ?? '') && norm(await realpath(path)) === norm(path), 'Expected physical absolute file');
  return readFile(path);
}
async function put(path, value) {
  const bytes = Buffer.from(JSON.stringify(value, null, 2) + '\n'), file = await open(path, 'wx');
  try { await file.writeFile(bytes); await file.sync(); } finally { await file.close(); }
  return sha(bytes);
}
function localRoot(path) {
  check(isAbsolute(path ?? '') && ['working/tmp', 'working/local_artifacts'].some(base => inside(path, resolve(repo, base))),
    'Job root must be absolute local scratch');
  return resolve(path);
}
async function evidence(candidate) {
  check(candidate && isAbsolute(candidate.path ?? '') && hex(candidate.sha256), 'Invalid candidate pin');
  const path = resolve(candidate.path), details = await inspectNativePolicyValueParentEvidence(path, candidate.sha256,
    { size: 11, testOnly: false });
  const files = [path, ...details.files], hashes = {};
  for (const file of files) hashes[file] = sha(await physical(file));
  check(hashes[path] === candidate.sha256, 'Candidate changed during inspection');
  return { path, sha256: candidate.sha256, body: details.body, files, hashes };
}
function profile(candidate, search) {
  const profile = { strategy: 'native-pv-puct-v1', candidatePath: candidate.path, candidateSha256: candidate.sha256,
    testOnly: false, ...search };
  check(validNativePvProfile(profile), 'Invalid frozen native search budget');
  return profile;
}
function validateBudget(part) {
  check(part && part.search && Number.isInteger(part.opponentTimeMs) && part.opponentTimeMs >= 25
    && part.opponentTimeMs <= part.search.timeLimitMs && part.search.timeLimitMs >= 100,
  'Invalid response or opponent budget');
}
function makeJob(runRoot, command, identityFiles) {
  return { schema: 'lifeline-supervised-job-v1', run_root: runRoot, cwd: repo, command,
    identity_files: [...new Set([supervisor, ...identityFiles])].sort(), max_wall_seconds: 36000,
    absolute_deadline_epoch_ms: deadline, worker_wall_seconds: 36000, max_restarts: 2,
    max_no_progress_exits: 2, poll_ms: 1000, stop_grace_seconds: 5 };
}
function gameId(opening, black, white) {
  return `opening-${opening}-black-${black}-white-${white}`;
}
function paired(opening, first, second) {
  return [[first, second], [second, first]].map(([black, white]) => ({ id: gameId(opening, black, white),
    openingId: opening, blackProfileIndex: black, whiteProfileIndex: white }));
}

// Six fresh first actions yield two different four-action data prefixes each;
// four further first actions are reserved for independent evaluation prefixes.
export function selectRound2Openings() {
  const genesis = new GameEngine(settings);
  const used = new Set(['0,1', '0,2', '1,0', '2,0', '3,0', '4,0', '5,0', '6,0']);
  const first = genesis.getLegalMoves().map(row => row.point).filter(point => !used.has(point.join(',')))
    .sort((a, b) => genesis._keyToIdx.get(a.join(',')) - genesis._keyToIdx.get(b.join(',')));
  check(first.length >= 10, 'Not enough unused native first actions');
  function prefix(point, variant) {
    const game = new GameEngine(settings); game._isReplayingBatch = true;
    const actions = [];
    for (let step = 0; step < 4; step++) {
      check(!game.gameOver, 'Opening ended early');
      const moves = game.getLegalMoves().map(row => row.point)
        .sort((a, b) => game._keyToIdx.get(a.join(',')) - game._keyToIdx.get(b.join(',')));
      const choice = step === 0 ? point : moves[step === 1 ? variant : 0];
      check(choice && moves.some(move => same(move, choice)), 'Opening continuation unavailable');
      const actor = game.currentPlayer;
      check(game.playMove(choice)?.success, 'Illegal native opening');
      actions.push({ type: 'move', actor, point: [...choice] });
    }
    check(!game.gameOver, 'Opening terminal');
    return { actions, state_sha256: digest(serializeEngineState(game)) };
  }
  const data = first.slice(0, 6).flatMap((point, group) => [0, 1].map((variant) => ({
    id: `r2-data-${String(group * 2 + variant + 1).padStart(2, '0')}`,
    first_group: group, ...prefix(point, variant) })));
  const evaluation = first.slice(6, 10).map((point, i) => ({ id: `r2-eval-${i + 1}`, ...prefix(point, 0) }));
  check(new Set([...data, ...evaluation].map(row => row.state_sha256)).size === 16,
    'Opening states are not distinct');
  return { data, evaluation };
}

export async function prepareNativeSearchRoundV2({ stage, specPath, windowPath, mode, batch }) {
  check(['data', 'fit', 'eval'].includes(stage) && isAbsolute(specPath ?? '') && isAbsolute(windowPath ?? ''),
    'Expected stage and absolute spec/window paths');
  const specRaw = await physical(specPath), spec = JSON.parse(specRaw);
  const windowRaw = await physical(windowPath), window = JSON.parse(windowRaw);
  check(spec.schema === 'native-search-round-v2' && spec.start_epoch_ms === start && spec.deadline_epoch_ms === deadline
    && window.schema === 'lifeline-authorized-compute-window-v1' && window.start_epoch_ms === start
    && window.deadline_epoch_ms === deadline && Date.now() >= start && Date.now() < deadline,
  'Spec and authorized fixed window do not match or are no longer active');
  check(spec.roots && ['data', 'head_only', 'joint', 'eval_1', 'eval_2'].every(key => isAbsolute(spec.roots[key] ?? ''))
    && Object.values(spec.roots).every(path => isAbsolute(path ?? ''))
    && new Set(Object.values(spec.roots).map(norm)).size === Object.values(spec.roots).length,
  'Expected distinct absolute job roots');
  for (const root of Object.values(spec.roots)) localRoot(root);
  check(Array.isArray(spec.parents) && spec.parents.length === 2
    && spec.parents.every((row, i) => row.sha256 === knownParents[i]), 'Expected the pinned old and new C candidates');
  const parents = [await evidence(spec.parents[0]), await evidence(spec.parents[1])];
  check(spec.data?.seed === 20261120, 'Round-two data seed must be 20261120');
  validateBudget(spec.data);
  const dataProfiles = parents.map(parent => profile(parent, spec.data.search));
  const openings = selectRound2Openings(), specHash = sha(specRaw), windowHash = sha(windowRaw);
  const common = { schema: 'native-search-round-v2-plan', stage, spec_sha256: specHash,
    window_sha256: windowHash, start_epoch_ms: start, deadline_epoch_ms: deadline,
    parents: parents.map(parent => ({ path: parent.path, sha256: parent.sha256, hashes: parent.hashes })),
    limitations: ['Prepared jobs are not started by this module.',
      'Search visits are approximate and are not defensive-teacher labels or product admission.',
      'Source hashes and local receipts are integrity evidence, not strength authentication.'] };
  const files = [self, resolve(specPath), resolve(windowPath), ...parents.flatMap(parent => parent.files)];
  let root, config, splitMap = null, note = {}, command;
  if (stage === 'data') {
    root = localRoot(spec.roots.data);
    const rows = openings.data.map(({ id, actions }) => ({ id, actions }));
    const includeCanonical = spec.data.includeCanonical ?? true;
    check(typeof includeCanonical === 'boolean', 'includeCanonical must be boolean');
    if (includeCanonical) rows.push({ id: 'r2-canonical', actions: [] });
    const profiles = [...dataProfiles, { strategy: 'minimax', depth: 3, timeLimitMs: spec.data.opponentTimeMs },
      { strategy: 'model-free', modelId: 'gail-all-sizes', timeLimitMs: spec.data.opponentTimeMs }];
    const opponents = [1, 1, 1, 2, 2, 2, 3, 3, 1, 2, 3, 3];
    const teacherByOpening = [0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1];
    const schedule = rows.slice(0, openings.data.length).flatMap((row, i) => {
      const other = opponents[i];
      // Self is old versus new; each C has two openings per other opponent.
      return paired(row.id, other === 1 ? 0 : teacherByOpening[i], other);
    });
    if (includeCanonical) schedule.unshift(...paired('r2-canonical', 0, 1),
      ...paired('r2-canonical', 0, 2), ...paired('r2-canonical', 1, 3));
    config = { schema: 'lifeline-baseline-arena-v7-native-selfplay', description: 'Isolated round-two league; no admission',
      settings, profiles, timeoutMs: spec.data.search.timeLimitMs, maxPlies: 200, openings: rows, schedule,
      dataPolicy: { selection: 'root-visits-temperature-1', seed: spec.data.seed } };
    splitMap = { schema: 'lifeline-arena-opening-split-v1', splits: Object.fromEntries(rows.map((row, i) =>
      [row.id, i < 8 || row.id === 'r2-canonical' ? 'train' : 'validation'])) };
    note = { openings, include_canonical: includeCanonical, split: splitMap.splits, games: schedule.length,
      quality: 'Six independent data first-action groups; full-root coverage and sampled-action evidence required.' };
  } else {
    const dataPlanPath = resolve(localRoot(spec.roots.data), 'plan.json');
    const dataPlan = JSON.parse(await physical(dataPlanPath));
    check(dataPlan.schema === 'native-search-round-v2-plan' && dataPlan.stage === 'data'
      && dataPlan.window_sha256 === windowHash && same(dataPlan.parents, common.parents)
      && same(dataPlan.openings, openings), 'Round-two data plan or openings changed');
    files.push(dataPlanPath);
    if (stage === 'fit') {
      const updates = spec.fit?.updates ?? 300;
      check(['head_only', 'joint'].includes(mode) && spec.fit && isAbsolute(spec.fit.datasetRoot ?? '')
        && isAbsolute(spec.fit.python ?? '') && [0, 1].includes(spec.fit.parentIndex)
        && [300, 500].includes(updates), 'Invalid fit specification');
      root = localRoot(spec.roots[mode]);
      const dataset = resolve(spec.fit.datasetRoot), python = resolve(spec.fit.python);
      const manifestPath = resolve(dataset, 'manifest.json'), raw = await physical(manifestPath), manifest = JSON.parse(raw);
      await physical(python);
      check(manifest.schema === 'lifeline-native-policy-value-dataset-v1' && manifest.status === 'FROZEN_DATA_NOT_TRAINED'
        && manifest.test_only === false && same(manifest.domain, domain) && Array.isArray(manifest.records)
        && manifest.lineage?.schema === 'lifeline-native-mixed-dataset-v2'
        && manifest.lineage.config_sha256 === dataPlan.config_sha256
        && ['train', 'validation'].every(split => manifest.records.some(row => row.split === split
          && row.kind === 'native_search_policy-v1' && Array.isArray(row.states) && row.states.length > 0)),
      'Expected mixed round-two search targets in both splits');
      const refs = new Set();
      const naturalSplits = new Set();
      for (const row of manifest.records) for (const ref of [row.trajectory, row.proof, row.search].filter(Boolean)) {
        check(typeof ref.path === 'string' && !isAbsolute(ref.path) && !ref.path.includes('\\')
          && ref.path.split('/').every(part => part && part !== '.' && part !== '..'), 'Invalid dataset reference');
        const path = resolve(dataset, ref.path), bytes = await physical(path);
        check(inside(path, dataset) && sha(bytes) === ref.sha256, 'Dataset reference changed');
        if (ref === row.trajectory && Array.isArray(row.states) && row.states.length > 0
          && ['native_search_policy-v1', 'native_terminal_value'].includes(row.kind)
          && (row.kind !== 'native_terminal_value' || Array.isArray(row.terminal_decision_indices)
            && row.terminal_decision_indices.length > 0)
          && JSON.parse(bytes).result?.kind === 'natural_terminal') naturalSplits.add(row.split);
        refs.add(path);
      }
      check(['train', 'validation'].every(split => naturalSplits.has(split)),
        'Both splits need nonempty natural-terminal value targets');
      const innerPath = resolve(dataset, manifest.lineage.inner_manifest_path ?? '');
      check(inside(innerPath, dataset) && sha(await physical(innerPath)) === manifest.lineage.inner_manifest_sha256,
        'Mixed source manifest changed');
      const dataRoot = resolve(spec.roots.data);
      for (const [name, expected] of [['config.json', manifest.lineage.config_sha256],
        ['checkpoint.json', manifest.lineage.arena_checkpoint_sha256], ['split-map.json', manifest.lineage.split_map_sha256],
        ['summary.json', manifest.lineage.arena_summary_sha256]]) {
        const path = resolve(dataRoot, name); check(hex(expected) && sha(await physical(path)) === expected,
          `Data provenance changed: ${name}`); refs.add(path);
      }
      const parent = parents[spec.fit.parentIndex], fit = { testOnly: false, size: 11, mode, device: 'cuda',
        seed: 20261120, batchSize: 32, learningRate: 0.0001, policyWeight: mode === 'joint' ? 1 : 0,
        valueWeight: 1, totalUpdates: updates, absoluteDeadlineEpochMs: deadline };
      config = { schema: 'lifeline-native-policy-value-fit-config-v1', datasetRoot: dataset, manifestPath,
        manifestSha256: sha(raw), runRoot: root, parentCandidatePath: parent.path, parentCandidateSha256: parent.sha256,
        pythonExecutable: python, fit };
      const frozen = await nativePolicyValueFitSourceHashes(python);
      files.push(manifestPath, innerPath, python, ...refs,
        ...Object.keys(frozen).map(path => isAbsolute(path) ? path : resolve(repo, path)));
      note = { mode, fit, dataset_manifest_sha256: sha(raw), parent_sha256: parent.sha256,
        initialization: 'weights only; new optimizer and RNG', data_plan_sha256: sha(await physical(dataPlanPath)) };
    } else {
      check([1, 2, 'reference'].includes(batch) && spec.eval && spec.eval.candidate
        && (batch !== 'reference' || isAbsolute(spec.roots.eval_reference ?? '')), 'Invalid evaluation batch');
      validateBudget(spec.eval);
      const candidate = await evidence(spec.eval.candidate);
      check(knownParents.includes(candidate.body.parent_candidate_sha256), 'Candidate is not initialized from either C parent');
      files.push(...candidate.files);
      root = localRoot(spec.roots[`eval_${batch}`]);
      const selected = batch === 'reference' ? [{ id: 'canonical-reference', actions: [] }]
        : openings.evaluation.slice((batch - 1) * 2, batch * 2);
      const rows = selected.map(({ id, actions }) => ({ id, actions }));
      const byName = { old_c: profile(parents[0], spec.eval.search),
        minimax3: { strategy: 'minimax', depth: 3, timeLimitMs: spec.eval.opponentTimeMs },
        minimax4: { strategy: 'minimax', depth: 4, timeLimitMs: spec.eval.opponentTimeMs },
        gail: { strategy: 'model-free', modelId: 'gail-all-sizes', timeLimitMs: spec.eval.opponentTimeMs } };
      const names = spec.eval.opponents;
      check(Array.isArray(names) && names.length > 0 && names.length <= 4
        && new Set(names).size === names.length && names.every(name => Object.hasOwn(byName, name)), 'Invalid evaluation opponents');
      check(batch !== 'reference' || names.length === 4, 'Canonical reference requires all four opponents');
      const profiles = [profile(candidate, spec.eval.search), ...names.map(name => byName[name])];
      const schedule = rows.flatMap(row => names.flatMap((_, i) => paired(row.id, 0, i + 1)));
      config = { schema: 'lifeline-baseline-arena-v6-native-pv', description: 'Isolated round-two evaluation; no admission',
        settings, profiles, timeoutMs: spec.eval.search.timeLimitMs, maxPlies: 200, openings: rows, schedule };
      note = { batch, openings: selected, opponents: names, games: schedule.length,
        candidate_sha256: candidate.sha256, old_c_sha256: parents[0].sha256,
        scope: batch === 'reference' ? 'Canonical start reference; report separately, not blind evaluation.'
          : 'Held-out four-action prefixes; measures play after the prefix.' };
    }
  }
  if (stage !== 'fit') {
    const m = JSON.parse(await physical(gailManifest)), asset = await physical(gailAsset);
    check(m.models?.some(row => row.id === 'gail-all-sizes' && row.asset === 'gail-all-sizes.f32'
      && row.asset_sha256 === sha(asset)), 'GAIL manifest or asset mismatch');
    files.push(gailManifest, gailAsset, arena);
  }
  check(Date.now() < deadline, 'Fixed deadline expired before job creation');
  await mkdir(dirname(root), { recursive: true });
  check(norm(await realpath(dirname(root))) === norm(dirname(root)), 'Redirected job parent');
  await mkdir(root);
  const configPath = resolve(root, 'config.json'), configHash = await put(configPath, config);
  if (splitMap) { const path = resolve(root, 'split-map.json'); await put(path, splitMap); files.push(path); }
  files.push(configPath);
  if (stage !== 'fit') {
    const known = await arenaSources(config, { sourceHashes: {} }, { sourceHashes: {} });
    files.push(...Object.keys(known));
    command = [process.execPath, arena, '--config', configPath, '--run-root', root];
  } else {
    const remaining = Math.max(1, Math.floor((deadline - Date.now()) / 1000));
    files.push(controller);
    command = [process.execPath, controller, '--config', configPath, '--config-sha256', configHash,
      '--max-new-prepare-records', '100000', '--max-new-updates', String(config.fit.totalUpdates), '--max-seconds', String(remaining)];
  }
  check(Date.now() < deadline, 'Fixed deadline expired before finalizing job');
  const jobPath = resolve(root, 'job.json'), jobHash = await put(jobPath, makeJob(root, command, files));
  await put(resolve(root, 'plan.json'), { ...common, ...note, config_sha256: configHash, job_sha256: jobHash });
  return { status: 'DRAFT_NOT_STARTED', stage, run_root: root, config: configPath, config_sha256: configHash,
    job: jobPath, job_sha256: jobHash, deadline_epoch_ms: deadline,
    start_command: [process.execPath, supervisor, '--job', jobPath, '--detach'] };
}

async function main(args) {
  const names = new Map([['--stage', 'stage'], ['--spec', 'specPath'], ['--window', 'windowPath'],
    ['--mode', 'mode'], ['--batch', 'batch']]), options = new Map();
  for (let i = 0; i < args.length; i++) {
    const name = names.get(args[i]); check(name && !options.has(name) && args[i + 1] !== undefined, 'Invalid option');
    options.set(name, args[++i]);
  }
  const values = Object.fromEntries(options);
  if (values.batch !== undefined && values.batch !== 'reference') values.batch = Number(values.batch);
  console.log(JSON.stringify(await prepareNativeSearchRoundV2(values)));
}
if (process.argv[1] && resolve(process.argv[1]) === self) {
  try { await main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
