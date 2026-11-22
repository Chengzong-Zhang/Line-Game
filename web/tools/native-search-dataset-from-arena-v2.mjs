import { createHash } from 'node:crypto';
import { mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { extractTerminalTargets } from './terminal-selfplay-targets-v1.mjs';
import { qualifyNativeSearchPolicy } from './qualify-native-search-policy-v1.mjs';
import { nativeTargetSourceHashes } from './prepare-native-policy-value-data-v1.mjs';
import { prepareNativePvAssets } from './native-pv-arena-adapter-v1.mjs';
import { sources as v8ArenaSources } from './run-native-pv-arena-v8.mjs';
import { verifyNativePvReplayV2 } from './native-pv-arena-adapter-v2.mjs';
import { isNativeSearchSamplingEligible, sampleNativeSearchAction } from './native-search-sampling-v1.mjs';

const self = fileURLToPath(import.meta.url), repo = resolve(dirname(self), '..', '..');
const sha = value => createHash('sha256').update(value).digest('hex');
const digest = value => sha(JSON.stringify(value));
const check = (ok, message) => { if (!ok) throw new Error(message); };
const same = isDeepStrictEqual;
const label = value => typeof value === 'string' && /^[-a-zA-Z0-9_]{1,100}$/.test(value);
const norm = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
const inside = (path, root) => norm(path).startsWith(norm(root) + sep);
async function writeNew(path, value) {
  const bytes = Buffer.from(JSON.stringify(value) + '\n'), file = await open(path, 'wx');
  try { await file.writeFile(bytes); await file.sync(); } finally { await file.close(); }
  return sha(bytes);
}

// Reads a completed legacy arena checkpoint and rebuilds every game from
// native genesis. It emits approximate visited-root policy evidence only; no teacher labels,
// models, new games or training are performed.
export async function convertNativeArenaSearchV8({ configPath, checkpointPath, splitMapPath, outputRoot }) {
  check([configPath, checkpointPath, splitMapPath, outputRoot].every(isAbsolute), 'All paths must be absolute');
  const inputPaths = [configPath, checkpointPath, splitMapPath].map(path => resolve(path)), output = resolve(outputRoot);
  const raw = await Promise.all(inputPaths.map(path => readFile(path)));
  const hashes = raw.map(sha), [config, envelope, splitMap] = raw.map(bytes => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
  check(!['c1faf585ada428720c3d67f0b1546579b3a5fc29754c000ee92ee0c5f25e90f7',
    'e643cb57d3c19ce7493c5986d4bcb94c2d75da712ca6929d043bd29b43847d1b',
    '42190279eac6b0d0bed066fdcad0b61c22da6fa106dc9fc3a3ad2b2ec594618a',
    '993e9b6f2ddc6f85e0a575ea05c3f8944bb084cd89e9b86432ba7ddb9c871fa0'].includes(hashes[1]),
  'Prior frozen development checkpoint is not a new search dataset');
  const { integrity, ...cp } = envelope;
  check(integrity === digest(cp) && typeof cp.identity === 'string' && /^[a-f0-9]{64}$/.test(cp.identity)
    && Array.isArray(cp.games) && Number.isSafeInteger(cp.units), 'Invalid arena checkpoint');
  // Arena summary records the sources used by the existing worker. Current
  // files must match those recorded bytes; this does not authenticate origin.
  const summaryPath = resolve(dirname(inputPaths[1]), 'summary.json'), summaryRaw = await readFile(summaryPath);
  const summary = JSON.parse(summaryRaw);
  check(summary.identity === cp.identity && summary.configHash === hashes[0] && summary.sourceHashes,
    'Arena summary missing or mismatched');
  const searchPaths = ['web/tools/native-policy-value-search-v1.mjs', 'web/tools/native-pv-arena-worker-v2.mjs',
    'web/tools/native-pv-arena-session-v2.mjs', 'web/tools/native-pv-arena-adapter-v2.mjs',
    'web/tools/native-pv-arena-adapter-v1.mjs', 'web/tools/python-candidate-envelope-v1.mjs',
    'web/tools/native-policy-value-trained-inference-v2.mjs', 'web/tools/run-native-pv-arena-v8.mjs',
    'web/tools/native-policy-value-search-evaluator-v1.mjs', 'web/web前端/GameEngine.js', 'web/web前端/AIStateProtocol.js'];
  if (config?.schema === 'lifeline-baseline-arena-v8-native-selfplay')
    searchPaths.push('web/tools/native-search-sampling-v1.mjs');
  const searchHashes = {};
  for (const relativePath of searchPaths) {
    const actualPath = resolve(repo, relativePath);
    const matches = Object.entries(summary.sourceHashes).filter(([name]) => norm(name) === norm(actualPath));
    check(matches.length === 1 && matches[0][1] === sha(await readFile(actualPath)), `Arena search source drift: ${relativePath}`);
    searchHashes[relativePath] = matches[0][1];
  }
  for (const [path, expected] of Object.entries(summary.sourceHashes))
    check(sha(await readFile(path)) === expected, `Arena source drift: ${path}`);
  const settings = config?.settings, testOnly = settings?.gridSize === 5;
  check(config?.schema === 'lifeline-baseline-arena-v8-native-selfplay'
    && settings && (settings.gridSize === 11 || testOnly && config.fixture === true) && settings.playerCount === 2
    && settings.boardShape === 'triangle' && settings.rulesVersion === 'territory-v3' && settings.rootMode === 'classic'
    && settings.protectionRule === 'duel-first-unprotected-v1' && Array.isArray(config.profiles) && config.profiles.length >= 2
    && Array.isArray(config.openings) && config.openings.length >= 2, 'Unsupported arena config/domain');
  if (config.schema === 'lifeline-baseline-arena-v8-native-selfplay') {
    check(config.dataPolicy?.selection === 'root-visits-temperature-1'
      && Number.isSafeInteger(config.dataPolicy.seed), 'Invalid v8 sampling policy');
  }
  const openingIds = config.openings.map(row => row.id);
  check(openingIds.every(label) && new Set(openingIds).size === openingIds.length
    && splitMap?.schema === 'lifeline-arena-opening-split-v1' && splitMap.splits
    && typeof splitMap.splits === 'object' && !Array.isArray(splitMap.splits)
    && Object.keys(splitMap.splits).length === openingIds.length
    && openingIds.every(id => ['train','validation'].includes(splitMap.splits[id]))
    && ['train','validation'].every(split => openingIds.some(id => splitMap.splits[id] === split)),
  'Split map must assign every opening to exactly one of both splits');
  const derived = config.openings.flatMap(opening => [0, 1].map(seat => ({
    id: `opening-${opening.id}-seat-${seat}`, openingId: opening.id, blackProfileIndex: seat, whiteProfileIndex: 1 - seat })));
  const schedule = config.schedule ?? derived;
  check(Array.isArray(schedule) && schedule.length > 0 && cp.games.length === schedule.length
    && new Set(schedule.map(row => row.id)).size === schedule.length && schedule.every(row => label(row.id)
      && openingIds.includes(row.openingId) && Number.isInteger(row.blackProfileIndex) && Number.isInteger(row.whiteProfileIndex)
      && row.blackProfileIndex >= 0 && row.whiteProfileIndex >= 0
      && row.blackProfileIndex < config.profiles.length && row.whiteProfileIndex < config.profiles.length
      && row.blackProfileIndex !== row.whiteProfileIndex)
    && openingIds.every(id => schedule.some(row => row.openingId === id)), 'Incomplete or invalid arena schedule');
  const expectedUnits = cp.games.reduce((sum, game) => sum + (Array.isArray(game.actions) ? game.actions.length : 0)
    + (game.result ? 1 : 0), 0);
  const resultStatuses = ['terminal','truncated','timeout','error','identity-error','no-result','illegal'];
  check(cp.units === expectedUnits && cp.games.every(game => resultStatuses.includes(game.result?.status)),
    'Arena is not complete or has an unsupported result');
  const resultsByStatus = Object.fromEntries(resultStatuses.map(status => [status, cp.games.filter(game => game.result.status === status).length]));
  const domain = { gridSize: settings.gridSize, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
    rootMode: 'classic', rootRulesVersion: 'root-v1', protectionRule: 'duel-first-unprotected-v1' };
  const nativeSettings = { ...domain, startPlayer: 'BLACK' };
  const converterHash = sha(await readFile(self)), arenaSource = sha(await readFile(resolve(repo, 'web/tools/run-native-pv-arena-v8.mjs')));
  const nativePvAssets = await prepareNativePvAssets(config);
  check(same(await v8ArenaSources(config, null, nativePvAssets), summary.sourceHashes), 'V8 arena source closure mismatch');
  const sourceHashes = await nativeTargetSourceHashes();
  const parent = await realpath(dirname(output));
  const roots = await Promise.all(['working/tmp','working/local_artifacts'].map(path => realpath(resolve(repo,path))));
  check(norm(parent) === norm(dirname(output)) && roots.some(root => norm(parent) === norm(root) || inside(parent,root)),
    'Output parent must be physical local scratch');
  await mkdir(output); // exclusive fresh output
  check(norm(await realpath(output)) === norm(output), 'Redirected output root');
  await mkdir(resolve(output, 'trajectories'));
  await mkdir(resolve(output, 'search'));
  const records = [], genesisBySplit = new Map(), crossStates = new Map();
  const skipped = {}, qualityRows = [];
  const skip = reason => { skipped[reason] = (skipped[reason] ?? 0) + 1; };
  const source = { generator: 'native_arena_search_converter_v8', config_sha256: hashes[0],
    generator_source_sha256: converterHash, arena_checkpoint_sha256: hashes[1] };
  for (const [index, game] of cp.games.entries()) {
    const planned = schedule[index], opening = config.openings.find(o => o.id === planned.openingId);
    check(game.id === planned.id && game.opening?.id === opening.id && Array.isArray(opening.actions)
      && Array.isArray(game.opening.steps) && game.opening.steps.length === opening.actions.length
      && Array.isArray(game.actions), `Game identity mismatch ${index}`);
    const engine = new GameEngine({ ...nativeSettings, deferTerritoryUpdates: true }); engine._isReplayingBatch = true;
    const initial = serializeEngineState(engine), actions = [], candidates = [];
    function append(row, isOpening, j) {
      check(row && !engine.gameOver && row.actor === engine.currentPlayer && row.before === digest(serializeEngineState(engine))
        && (row.type === 'pass' && row.point === null || row.type === 'move' && Array.isArray(row.point)
          && row.point.length === 2 && row.point.every(Number.isInteger)), `Invalid source action ${game.id}/${j}`);
      if (isOpening) {
        const fixed = opening.actions[j];
        check(fixed && row.actor === fixed.actor && row.type === fixed.type && same(row.point, fixed.point), 'Opening/config mismatch');
      } else check(row.profileIndex === (row.actor === 'BLACK' ? planned.blackProfileIndex : planned.whiteProfileIndex), 'Profile/seat mismatch');
      if (!isOpening) {
        const profile = config.profiles[row.profileIndex], evidence = row.workerEvidence, search = evidence?.search;
        if (profile?.strategy === 'native-pv-puct-v1') {
          const original = search?.selected_action;
          check(original, 'Missing original V8 selection');
          const eligible = isNativeSearchSamplingEligible(search);
          verifyNativePvReplayV2(engine, eligible ? { ...row, type: original.type, point: original.point } : row,
            `${game.id}-${j}`, row.profileIndex, profile, nativePvAssets);
          if (eligible) {
            const sampled = sampleNativeSearchAction({ search, runSeed: config.dataPolicy.seed,
              gameId: game.id, decisionIndex: opening.actions.length + j, stateSha256: row.before });
            check(same(row.searchSampling, sampled.selection) && same({type:row.type,point:row.point},sampled.action), 'V8 sampling mismatch');
          } else check(row.searchSampling === undefined, 'Unexpected sampling on ineligible action');
        } else check(row.searchSampling === undefined, 'Sampling on non-native action');
        if (profile?.strategy !== 'native-pv-puct-v1') skip('non_native_profile');
        else if (search?.decision_source !== 'PUCT_APPROX_VISITS') skip('not_visit_search');
        else {
          const mask = Array(engine.validPositions.length + 1).fill(false);
          for (const move of engine.getLegalMoves()) {
            const index = engine._keyToIdx.get(move.point.join(','));
            check(Number.isInteger(index) && !mask[index], 'Invalid legal action during evidence selection'); mask[index] = true;
          }
          mask[engine.validPositions.length] = true;
          const indices = mask.flatMap((ok, index) => ok ? [index] : []);
          const roots = search.roots, budget = search.budget;
          const full = same(search.legal_mask, mask) && Array.isArray(roots) && roots.length === indices.length
            && roots.every((root, i) => root.index === indices[i] && Number.isInteger(root.visits) && root.visits > 0);
          const budgetMatches = full && budget && Number.isInteger(budget.simulations) && budget.simulations === roots.reduce((n, root) => n + root.visits, 0)
            && budget.maxSimulations === profile.maxSimulations && budget.maxNodes === profile.maxNodes
            && budget.maxDepth === profile.maxDepth && budget.cPuct === profile.cPuct && budget.priorMix === profile.priorMix
            && Number.isFinite(budget.timeMs) && budget.timeMs >= 0 && budget.timeMs <= profile.searchTimeMs
            && budget.proofTimeMs === Math.min(profile.proofTimeMs, budget.timeMs);
          if (!full) skip('incomplete_root_coverage');
          else if (!budgetMatches) skip('budget_mismatch');
          else {
            check(config.schema !== 'lifeline-baseline-arena-v8-native-selfplay'
              || row.searchSampling?.run_seed === config.dataPolicy.seed,
              'v8 covered search action has missing or mismatched sampling seed');
            candidates.push({ decision_index: actions.length, profile: structuredClone(profile),
              worker_evidence: structuredClone(evidence), transport: structuredClone(row.transport),
              ...(row.searchSampling === undefined ? {} : { selection: structuredClone(row.searchSampling) }) });
          }
        }
      }
      const result = row.type === 'pass' ? engine.skipTurn() : engine.playMove(row.point);
      check(result?.success && row.after === digest(serializeEngineState(engine)), `Source replay mismatch ${game.id}/${j}`);
      actions.push({ actor: row.actor, type: row.type, point: row.point, before_sha256: row.before, after_sha256: row.after });
    }
    game.opening.steps.forEach((row,j) => append(row,true,j));
    check(digest(serializeEngineState(engine)) === game.opening.stateHash && same(serializeEngineState(engine),game.opening.state),
      'Opening state/history mismatch');
    game.actions.forEach((row,j) => append(row,false,j));
    const status = game.result.status, natural = status === 'terminal';
    check(engine.resignedPlayers.size === 0 && (natural ? engine.gameOver : !engine.gameOver), 'Result disagrees with native replay');
    const state = serializeEngineState(engine);
    let result;
    if (natural) {
      check(actions.length > 0 && game.result.outcome, 'Missing natural outcome');
      GameEngine.prototype._updateTerritories.call(engine);
      const area = Object.fromEntries(engine.activePlayers.map(p => [p, engine.cachedTerritories[p].area]));
      const highest = Math.max(...Object.values(area)), leaders = engine.activePlayers.filter(p => area[p] === highest);
      check(same(area,game.result.outcome.area) && same(leaders,game.result.outcome.leaders)
        && engine.getWinner() === (leaders.length === 1 ? leaders[0] : 'DRAW'), 'Native terminal outcome mismatch');
      result = { kind: 'natural_terminal', final_state_sha256: digest(serializeEngineState(engine)), area, leaders };
    } else {
      check(Number.isSafeInteger(config.maxPlies) && (status === 'truncated'
        ? game.actions.length === config.maxPlies : game.actions.length < config.maxPlies), 'Invalid incomplete result length');
      if (status !== 'truncated') {
        const timeout = status === 'timeout', winner = timeout ? (engine.currentPlayer === 'BLACK' ? 'WHITE' : 'BLACK') : null;
        check(game.result.actor === engine.currentPlayer && game.result.timeoutForfeit === timeout && game.result.winner === winner
          && Number.isFinite(game.result.returnedMs) && game.result.returnedMs >= 0
          && (!timeout || game.result.returnedMs + 2 >= config.timeoutMs), 'Invalid failure result');
      }
      result = { kind: status === 'truncated' ? 'truncated' : status === 'timeout' ? 'timeout' : 'error',
        final_state_sha256: digest(state), reason: status };
    }
    const trajectory = { schema: 'lifeline-native-terminal-trajectory-v1', run_id: 'arena_search_v8', game_id: game.id,
      source, settings: nativeSettings, initial_state: initial, initial_state_sha256: digest(initial), actions, result };
    const extracted = extractTerminalTargets(trajectory);
    check(extracted.outcome.kind === result.kind && extracted.records.length === actions.length
      && extracted.records.every(row => row.value_mask === natural && row.policy_mask === false && row.policy_target === null),
    'Extractor returned unexpected target semantics');
    const path = `trajectories/${String(index).padStart(8,'0')}.json`;
    const trajectoryHash = await writeNew(resolve(output,path), trajectory);
    if (!candidates.length) continue;
    const searchSource = { config_sha256: hashes[0], arena_checkpoint_sha256: hashes[1],
      generator_source_sha256: converterHash, search_source_hashes: searchHashes };
    const evidence = { schema: 'lifeline-native-search-policy-evidence-v1', trajectory_sha256: trajectoryHash,
      source: searchSource, decisions: candidates };
    const qualified = qualifyNativeSearchPolicy(trajectory, evidence, { trajectorySha256: trajectoryHash });
    check(qualified && Array.isArray(qualified.records) && Array.isArray(qualified.skipped), 'Invalid search qualification result');
    const qualifiedIndices = new Set(qualified.records.map(row => row.decision_index));
    check(qualifiedIndices.size === qualified.records.length
      && qualified.records.every(row => row.policy_mask === true && row.search_target?.method === 'root_visits_temperature_1'
        && row.search_target.approximate === true && row.decision_index >= game.opening.steps.length
        && candidates.some(candidate => candidate.decision_index === row.decision_index)), 'Invalid qualified search record');
    for (const row of qualified.skipped) skip(`qualifier_${row.reason}`);
    for (const row of qualified.records) {
      const roots = row.search_target.roots.length, visits = row.search_target.total_visits;
      const entropy = -row.policy_target.reduce((sum, probability) => probability > 0 ? sum + probability * Math.log(probability) : sum, 0);
      qualityRows.push({ roots, visits, entropy, excess: visits - roots });
    }
    if (!qualified.records.length) continue;
    evidence.decisions = candidates.filter(candidate => qualifiedIndices.has(candidate.decision_index));
    const searchPath = `search/${String(index).padStart(8,'0')}.json`;
    const searchHash = await writeNew(resolve(output,searchPath), evidence);
    const split = splitMap.splits[opening.id], initialHash = trajectory.initial_state_sha256;
    for (const row of qualified.records) {
      const prev = crossStates.get(row.source_state_sha256);
      if (prev && prev.split !== split) check(row.decision_index === 0 && prev.step === 0 && row.source_state_sha256 === initialHash,
        'Non-genesis state occurs across splits');
      else if (!prev) crossStates.set(row.source_state_sha256, { split, step: row.decision_index });
      if (row.decision_index === 0) {
        if (!genesisBySplit.has(initialHash)) genesisBySplit.set(initialHash, new Set());
        genesisBySplit.get(initialHash).add(split);
      }
    }
    records.push({ id: game.id, split, game_group: game.id, opening_group: opening.id, kind: 'native_search_policy-v1',
      trajectory: { path, sha256: trajectoryHash }, search: { path:searchPath, sha256:searchHash },
      states: qualified.records.map(row => ({ decision_index: row.decision_index, source_state_sha256: row.source_state_sha256, actor: row.actor })) });
  }
  for (let i = 0; i < inputPaths.length; i++) check(sha(await readFile(inputPaths[i])) === hashes[i], 'Input changed during conversion');
  check(sha(await readFile(self)) === converterHash && sha(await readFile(resolve(repo, 'web/tools/run-native-pv-arena-v8.mjs'))) === arenaSource
    && sha(await readFile(summaryPath)) === sha(summaryRaw)
    && same(await nativeTargetSourceHashes(), sourceHashes), 'Converter, summary or target sources changed');
  check(same(await v8ArenaSources(config, null, nativePvAssets), summary.sourceHashes), 'V8 arena source closure changed during conversion');
  for (const [path, expected] of Object.entries(summary.sourceHashes))
    check(sha(await readFile(path)) === expected, `Arena source changed during conversion: ${path}`);
  for (const [relativePath, expected] of Object.entries(searchHashes))
    check(sha(await readFile(resolve(repo, relativePath))) === expected, 'Search source changed during conversion');
  const sharedInitial = [...genesisBySplit].filter(([,splits]) => splits.size > 1).map(([hash]) => hash).sort();
  const sharedUnits = Object.fromEntries(['train','validation'].map(split => [split,
    records.filter(row => row.split === split).flatMap(row => row.states)
      .filter(state => state.decision_index === 0 && sharedInitial.includes(state.source_state_sha256)).length]));
  const ratios = qualityRows.map(row => row.visits / row.roots).sort((a,b) => a-b);
  const middle = Math.floor(ratios.length / 2);
  const searchQuality = { eligible: qualityRows.length, skipped_by_reason: skipped,
    visits_per_root_min: ratios.length ? ratios[0] : null,
    visits_per_root_median: ratios.length ? (ratios.length % 2 ? ratios[middle] : (ratios[middle-1] + ratios[middle]) / 2) : null,
    total_visits: qualityRows.reduce((n,row) => n + row.visits,0), total_roots: qualityRows.reduce((n,row) => n + row.roots,0),
    excess_visits: qualityRows.reduce((n,row) => n + row.excess,0),
    mean_policy_entropy_nats: qualityRows.length ? qualityRows.reduce((n,row) => n + row.entropy,0) / qualityRows.length : null };
  const manifest = { schema: 'lifeline-native-policy-value-dataset-v1', status: 'FROZEN_DATA_NOT_TRAINED',
    test_only: testOnly, domain, source_hashes: sourceHashes, shared_initial_states: sharedInitial, records,
    lineage: { generator_version: 'native-search-dataset-from-arena-v2', arena_schema: config.schema, transport: 'persistent-v2', config_sha256: hashes[0], arena_checkpoint_sha256: hashes[1], split_map_sha256: hashes[2],
      converter_sha256: converterHash, current_arena_runner_sha256: arenaSource, arena_checkpoint_identity: cp.identity,
      arena_summary_sha256: sha(summaryRaw), search_source_hashes: searchHashes, search_quality: searchQuality,
      results_by_status: resultsByStatus,
      shared_genesis: { states: sharedInitial.length, units_by_split: sharedUnits },
      limitations: 'Approximate completed-root visits are not teacher labels; summary source declarations and raw hashes are provenance claims, not independently authenticated.' } };
  const manifestPath = resolve(output, 'manifest.json'), manifestHash = await writeNew(manifestPath, manifest);
  return { status: 'FROZEN_DATA_NOT_TRAINED', output_root: output, manifest: manifestPath, manifest_sha256: manifestHash,
    records: records.length, decisions: records.reduce((n,row) => n + row.states.length,0),
    search_quality: searchQuality, results_by_status: resultsByStatus, shared_initial_states: sharedInitial.length };
}
async function main(args) {
  const flags = ['--config','--checkpoint','--split-map','--output-root'];
  check(args.length === 8 && flags.every(flag => args.filter(x => x === flag).length === 1), 'Required --config --checkpoint --split-map --output-root');
  const get = flag => args[args.indexOf(flag) + 1];
  console.log(JSON.stringify(await convertNativeArenaSearchV8({ configPath: get('--config'), checkpointPath: get('--checkpoint'),
    splitMapPath: get('--split-map'), outputRoot: get('--output-root') })));
}
if (process.argv[1] && resolve(process.argv[1]) === self) await main(process.argv.slice(2));
