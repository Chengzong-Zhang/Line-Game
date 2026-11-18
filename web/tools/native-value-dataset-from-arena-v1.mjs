import { createHash } from 'node:crypto';
import { mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { extractTerminalTargets } from './terminal-selfplay-targets-v1.mjs';
import { nativeTargetSourceHashes } from './prepare-native-policy-value-data-v1.mjs';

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
// native genesis. It emits episode value evidence only; no behavior policy
// labels, models, teacher calls, new games or training are performed.
export async function convertNativeArenaValues({ configPath, checkpointPath, splitMapPath, outputRoot }) {
  check([configPath, checkpointPath, splitMapPath, outputRoot].every(isAbsolute), 'All paths must be absolute');
  const inputPaths = [configPath, checkpointPath, splitMapPath].map(path => resolve(path)), output = resolve(outputRoot);
  const raw = await Promise.all(inputPaths.map(path => readFile(path)));
  const hashes = raw.map(sha), [config, envelope, splitMap] = raw.map(bytes => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
  check(hashes[1] !== 'c1faf585ada428720c3d67f0b1546579b3a5fc29754c000ee92ee0c5f25e90f7',
    'The prior development checkpoint is not a new dataset');
  const { integrity, ...cp } = envelope;
  check(integrity === digest(cp) && typeof cp.identity === 'string' && /^[a-f0-9]{64}$/.test(cp.identity)
    && Array.isArray(cp.games) && Number.isSafeInteger(cp.units), 'Invalid arena checkpoint');
  const settings = config?.settings, testOnly = settings?.gridSize === 5;
  check(['lifeline-baseline-arena-v4-protection','lifeline-baseline-arena-v5-relation',
    'lifeline-baseline-arena-v6-native-pv'].includes(config?.schema)
    && settings && (settings.gridSize === 11 || testOnly && config.fixture === true) && settings.playerCount === 2
    && settings.boardShape === 'triangle' && settings.rulesVersion === 'territory-v3' && settings.rootMode === 'classic'
    && settings.protectionRule === 'duel-first-unprotected-v1' && Array.isArray(config.profiles) && config.profiles.length >= 2
    && Array.isArray(config.openings) && config.openings.length >= 2, 'Unsupported arena config/domain');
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
    + (game.result?.status === 'terminal' ? 1 : 0), 0);
  check(cp.units === expectedUnits && cp.games.every(game => game.result?.status === 'terminal'), 'Arena is not complete with natural terminals');
  const domain = { gridSize: settings.gridSize, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
    rootMode: 'classic', rootRulesVersion: 'root-v1', protectionRule: 'duel-first-unprotected-v1' };
  const nativeSettings = { ...domain, startPlayer: 'BLACK' };
  const converterHash = sha(await readFile(self)), arenaSource = sha(await readFile(resolve(repo, 'web/tools/run-ai-baseline-arena-20261117.mjs')));
  const sourceHashes = await nativeTargetSourceHashes();
  const parent = await realpath(dirname(output));
  const roots = await Promise.all(['working/tmp','working/local_artifacts'].map(path => realpath(resolve(repo,path))));
  check(norm(parent) === norm(dirname(output)) && roots.some(root => norm(parent) === norm(root) || inside(parent,root)),
    'Output parent must be physical local scratch');
  await mkdir(output); // exclusive fresh output
  check(norm(await realpath(output)) === norm(output), 'Redirected output root');
  await mkdir(resolve(output, 'trajectories'));
  const records = [], genesisBySplit = new Map(), crossStates = new Map();
  const source = { generator: 'native_arena_value_converter_v1', config_sha256: hashes[0],
    generator_source_sha256: converterHash, arena_checkpoint_sha256: hashes[1] };
  for (const [index, game] of cp.games.entries()) {
    const planned = schedule[index], opening = config.openings.find(o => o.id === planned.openingId);
    check(game.id === planned.id && game.opening?.id === opening.id && Array.isArray(opening.actions)
      && Array.isArray(game.opening.steps) && game.opening.steps.length === opening.actions.length
      && Array.isArray(game.actions) && game.result?.outcome, `Game identity mismatch ${index}`);
    const engine = new GameEngine({ ...nativeSettings, deferTerritoryUpdates: true }); engine._isReplayingBatch = true;
    const initial = serializeEngineState(engine), actions = [];
    function append(row, isOpening, j) {
      check(row && !engine.gameOver && row.actor === engine.currentPlayer && row.before === digest(serializeEngineState(engine))
        && (row.type === 'pass' && row.point === null || row.type === 'move' && Array.isArray(row.point)
          && row.point.length === 2 && row.point.every(Number.isInteger)), `Invalid source action ${game.id}/${j}`);
      if (isOpening) {
        const fixed = opening.actions[j];
        check(fixed && row.actor === fixed.actor && row.type === fixed.type && same(row.point, fixed.point), 'Opening/config mismatch');
      } else check(row.profileIndex === (row.actor === 'BLACK' ? planned.blackProfileIndex : planned.whiteProfileIndex), 'Profile/seat mismatch');
      const result = row.type === 'pass' ? engine.skipTurn() : engine.playMove(row.point);
      check(result?.success && row.after === digest(serializeEngineState(engine)), `Source replay mismatch ${game.id}/${j}`);
      actions.push({ actor: row.actor, type: row.type, point: row.point, before_sha256: row.before, after_sha256: row.after });
    }
    game.opening.steps.forEach((row,j) => append(row,true,j));
    check(digest(serializeEngineState(engine)) === game.opening.stateHash && same(serializeEngineState(engine),game.opening.state),
      'Opening state/history mismatch');
    check(testOnly || !['c5889274deea178efec701af671db2aa2781aecfb0429b8e571d350209a7d080',
      '44b459ea86b930dc5dfd33d827703b639aab856a8c53d2804e25ca3a65fe6658'].includes(game.opening.stateHash),
    'Previously observed development opening is not a fresh pilot opening');
    game.actions.forEach((row,j) => append(row,false,j));
    check(engine.gameOver && engine.resignedPlayers.size === 0 && actions.length > 0, 'Recorded result is not a natural terminal');
    GameEngine.prototype._updateTerritories.call(engine);
    const state = serializeEngineState(engine), area = Object.fromEntries(engine.activePlayers.map(p => [p, engine.cachedTerritories[p].area]));
    const highest = Math.max(...Object.values(area)), leaders = engine.activePlayers.filter(p => area[p] === highest);
    check(same(area,game.result.outcome.area) && same(leaders,game.result.outcome.leaders)
      && engine.getWinner() === (leaders.length === 1 ? leaders[0] : 'DRAW'), 'Native terminal outcome mismatch');
    const trajectory = { schema: 'lifeline-native-terminal-trajectory-v1', run_id: 'arena_value_v1', game_id: game.id,
      source, settings: nativeSettings, initial_state: initial, initial_state_sha256: digest(initial), actions,
      result: { kind: 'natural_terminal', final_state_sha256: digest(state), area, leaders } };
    const extracted = extractTerminalTargets(trajectory);
    check(extracted.outcome.kind === 'natural_terminal' && extracted.records.length === actions.length
      && extracted.records.every(row => row.value_mask === true && row.policy_mask === false && row.policy_target === null),
    'Extractor returned unexpected target semantics');
    const split = splitMap.splits[opening.id], initialHash = trajectory.initial_state_sha256;
    if (!genesisBySplit.has(initialHash)) genesisBySplit.set(initialHash, new Set());
    genesisBySplit.get(initialHash).add(split);
    for (const row of extracted.records) {
      const prev = crossStates.get(row.state_sha256);
      if (prev && prev.split !== split) check(row.step === 0 && prev.step === 0 && row.state_sha256 === initialHash,
        'Non-genesis state occurs across splits');
      else if (!prev) crossStates.set(row.state_sha256, { split, step: row.step });
    }
    const path = `trajectories/${String(index).padStart(8,'0')}.json`;
    const trajectoryHash = await writeNew(resolve(output,path), trajectory);
    records.push({ id: game.id, split, game_group: game.id, opening_group: opening.id, kind: 'native_terminal_value',
      trajectory: { path, sha256: trajectoryHash },
      states: extracted.records.map(row => ({ decision_index: row.step, source_state_sha256: row.state_sha256, actor: row.actor })) });
  }
  for (let i = 0; i < inputPaths.length; i++) check(sha(await readFile(inputPaths[i])) === hashes[i], 'Input changed during conversion');
  check(sha(await readFile(self)) === converterHash && sha(await readFile(resolve(repo, 'web/tools/run-ai-baseline-arena-20261117.mjs'))) === arenaSource
    && same(await nativeTargetSourceHashes(), sourceHashes), 'Converter or target sources changed');
  const sharedInitial = [...genesisBySplit].filter(([,splits]) => splits.size > 1).map(([hash]) => hash).sort();
  const sharedUnits = Object.fromEntries(['train','validation'].map(split => [split,
    records.filter(row => row.split === split).flatMap(row => row.states)
      .filter(state => state.decision_index === 0 && sharedInitial.includes(state.source_state_sha256)).length]));
  const manifest = { schema: 'lifeline-native-policy-value-dataset-v1', status: 'FROZEN_DATA_NOT_TRAINED',
    test_only: testOnly, domain, source_hashes: sourceHashes, shared_initial_states: sharedInitial, records,
    lineage: { config_sha256: hashes[0], arena_checkpoint_sha256: hashes[1], split_map_sha256: hashes[2],
      converter_sha256: converterHash, current_arena_runner_sha256: arenaSource, arena_checkpoint_identity: cp.identity,
      shared_genesis: { states: sharedInitial.length, units_by_split: sharedUnits },
      limitations: 'Arena source/config provenance needs its own receipt; current runner hash is a local reference, not proof of original execution.' } };
  const manifestPath = resolve(output, 'manifest.json'), manifestHash = await writeNew(manifestPath, manifest);
  return { status: 'FROZEN_DATA_NOT_TRAINED', output_root: output, manifest: manifestPath, manifest_sha256: manifestHash,
    records: records.length, decisions: records.reduce((n,row) => n + row.states.length,0), shared_initial_states: sharedInitial.length };
}
async function main(args) {
  const flags = ['--config','--checkpoint','--split-map','--output-root'];
  check(args.length === 8 && flags.every(flag => args.filter(x => x === flag).length === 1), 'Required --config --checkpoint --split-map --output-root');
  const get = flag => args[args.indexOf(flag) + 1];
  console.log(JSON.stringify(await convertNativeArenaValues({ configPath: get('--config'), checkpointPath: get('--checkpoint'),
    splitMapPath: get('--split-map'), outputRoot: get('--output-root') })));
}
if (process.argv[1] && resolve(process.argv[1]) === self) await main(process.argv.slice(2));
