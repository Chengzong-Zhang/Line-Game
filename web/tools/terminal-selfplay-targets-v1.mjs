// Native complete-game terminal values only. No policy search, teacher or fitting.
import { createHash } from 'node:crypto';
import { open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';

const self = fileURLToPath(import.meta.url), root = resolve(dirname(self), '../..');
const sha = x => createHash('sha256').update(x).digest('hex'), digest = x => sha(JSON.stringify(x));
const same = isDeepStrictEqual, hex = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const check = (ok, message) => { if (!ok) throw new Error(message); };
const norm = p => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
const within = (p, parent) => norm(p).startsWith(`${norm(parent)}${sep}`);
const settingsKeys = new Set(['gridSize', 'playerCount', 'boardShape', 'rulesVersion', 'rootMode', 'rootRulesVersion',
  'protectionRule', 'startPlayer', 'turnOrder', 'initialPositions', 'initialRoots']);
const identifier = x => typeof x === 'string' && /^[-a-zA-Z0-9_]{1,100}$/.test(x);

export function extractTerminalTargets(input) {
  check(input?.schema === 'lifeline-native-terminal-trajectory-v1' && identifier(input.run_id) && identifier(input.game_id)
    && input.source && identifier(input.source.generator) && hex(input.source.config_sha256)
    && hex(input.source.generator_source_sha256) && input.settings && typeof input.settings === 'object'
    && !Array.isArray(input.settings) && Object.keys(input.settings).every(k => settingsKeys.has(k)), 'Invalid trajectory/config identity');
  const s = input.settings;
  check([5, 11].includes(s.gridSize) && s.playerCount === 2 && s.boardShape === 'triangle'
    && s.rulesVersion === 'territory-v3' && s.rootMode === 'classic' && s.rootRulesVersion === 'root-v1'
    && s.protectionRule === 'duel-first-unprotected-v1' && ['BLACK', 'WHITE'].includes(s.startPlayer), 'Unsupported rule domain');
  check(Array.isArray(input.actions) && input.actions.length <= 10000 && hex(input.initial_state_sha256)
    && input.initial_state && digest(input.initial_state) === input.initial_state_sha256, 'Invalid initial state or action list');
  // Full trajectories start at native genesis. An arbitrary state + self-declared
  // history cannot prove its earlier moves, so this version rejects midgame starts.
  const engine = new GameEngine({ ...s, deferTerritoryUpdates: true }); engine._isReplayingBatch = true;
  check(engine.validPositions.length === s.gridSize * (s.gridSize + 1) / 2
    && same(serializeEngineState(engine), input.initial_state)
    && digest(serializeEngineState(engine)) === input.initial_state_sha256, 'Initial state is not the native genesis');
  const decisions = [];
  for (const [index, action] of input.actions.entries()) {
    check(!engine.gameOver && action && typeof action === 'object' && !Array.isArray(action)
      && Object.keys(action).every(k => ['actor', 'type', 'point', 'before_sha256', 'after_sha256'].includes(k))
      && action.actor === engine.currentPlayer && hex(action.before_sha256) && hex(action.after_sha256),
      `Terminal, actor or action identity mismatch at ${index}`);
    const before = serializeEngineState(engine), beforeHash = digest(before);
    check(beforeHash === action.before_sha256, `Before state/history mismatch at ${index}`);
    const legalMoves = engine.getLegalMoves().map(move => [...move.point]);
    check(same(serializeEngineState(engine), before), `Legal enumeration changed state at ${index}`);
    check(action.type === 'pass' && action.point === null || action.type === 'move' && Array.isArray(action.point)
      && action.point.length === 2 && action.point.every(Number.isInteger)
      && legalMoves.some(point => same(point, action.point)), `Invalid or illegal action at ${index}`);
    const mask = Array(engine.validPositions.length + 1).fill(false);
    for (const point of legalMoves) { const i = engine._keyToIdx.get(point.join(',')); check(Number.isInteger(i), 'Invalid legal point'); mask[i] = true; }
    mask[engine.validPositions.length] = true;
    const applied = action.type === 'pass' ? engine.skipTurn() : engine.playMove(action.point);
    check(applied?.success && digest(serializeEngineState(engine)) === action.after_sha256, `After state/history mismatch at ${index}`);
    decisions.push({ step: index, actor: action.actor, state: before, state_sha256: beforeHash,
      legal_mask: mask, action: { type: action.type, point: action.point }, after_state_sha256: action.after_sha256 });
  }
  const result = input.result;
  check(result && typeof result === 'object' && hex(result.final_state_sha256)
    && digest(serializeEngineState(engine)) === result.final_state_sha256, 'Final state/history mismatch');
  const natural = result.kind === 'natural_terminal';
  check(natural || ['truncated', 'error', 'timeout', 'cancelled'].includes(result.kind), 'Unsupported result kind');
  let outcome = null;
  if (natural) {
    check(Object.keys(result).every(k => ['kind', 'final_state_sha256', 'area', 'leaders'].includes(k))
      && engine.gameOver && engine.resignedPlayers.size === 0 && input.actions.length > 0, 'Claimed natural terminal is not native');
    GameEngine.prototype._updateTerritories.call(engine);
    const area = Object.fromEntries(engine.activePlayers.map(player => [player, engine.cachedTerritories[player].area]));
    const top = Math.max(...Object.values(area)), leaders = engine.activePlayers.filter(player => area[player] === top);
    const winner = leaders.length === 1 ? leaders[0] : 'DRAW';
    check(same(result.area, area) && same(result.leaders, leaders) && engine.getWinner() === winner
      && digest(serializeEngineState(engine)) === result.final_state_sha256, 'Natural terminal discrete area/leaders mismatch');
    outcome = { kind: 'natural_terminal', area, leaders, winner };
  } else {
    check(Object.keys(result).every(k => ['kind', 'final_state_sha256', 'reason'].includes(k))
      && !engine.gameOver && typeof result.reason === 'string' && result.reason.length > 0,
    'Incomplete result must not assert a natural outcome');
    outcome = { kind: result.kind, reason: result.reason, winner: null };
  }
  return { schema: 'lifeline-native-terminal-value-records-v1', run_id: input.run_id, game_id: input.game_id,
    domain: { ...s }, settings_sha256: digest(s), initial_state_sha256: input.initial_state_sha256,
    final_state_sha256: result.final_state_sha256, source_claims: structuredClone(input.source),
    target_semantics: { type: 'native_terminal_value', gamma: 1, perspective: 'actual_actor',
      policy_mask: false, policy_target: null }, outcome,
    records: decisions.map(row => ({ ...row, value_mask: natural,
      value_target: !natural ? null : outcome.winner === 'DRAW' ? 0 : outcome.winner === row.actor ? 1 : -1,
      policy_mask: false, policy_target: null })),
    limitation: 'Replay is checked from native genesis; caller-declared generator/config hashes are provenance claims, not independently authenticated.' };
}

async function main(args) {
  check(args.length === 4 && ['--input', '--output'].every(flag => args.filter(x => x === flag).length === 1),
    'Usage: node terminal-selfplay-targets-v1.mjs --input ABS_TRAJECTORY_JSON --output ABS_NEW_OUTPUT_JSON');
  const option = flag => { const value = args[args.indexOf(flag) + 1]; check(isAbsolute(value ?? ''), `Use absolute ${flag}`); return resolve(value); };
  const inputPath = option('--input'), outputPath = option('--output'), outputParent = await realpath(dirname(outputPath));
  const allowed = await Promise.all(['working/tmp', 'working/local_artifacts'].map(p => realpath(resolve(root, p))));
  check(allowed.some(p => within(outputParent, p) || norm(outputParent) === norm(p)), 'Output must be inside local scratch/artifacts');
  check(norm(outputParent) === norm(dirname(outputPath)), 'Output parent must not be a junction');
  const paths = [self, resolve(root, 'web/web前端/GameEngine.js'), resolve(root, 'web/web前端/AIStateProtocol.js'), resolve(root, 'web/package.json')];
  const sources = {}; for (const p of paths) sources[p] = sha(await readFile(p));
  const inputRaw = await readFile(inputPath), extracted = extractTerminalTargets(JSON.parse(inputRaw));
  check(sha(await readFile(inputPath)) === sha(inputRaw), 'Input changed during replay');
  for (const [p, hash] of Object.entries(sources)) check(sha(await readFile(p)) === hash, `Replay source changed: ${p}`);
  const body = { ...extracted, input_sha256: sha(inputRaw), replay_source_hashes: sources };
  const payload = Buffer.from(`${JSON.stringify({ ...body, integrity: digest(body) })}\n`), file = await open(outputPath, 'wx');
  try { await file.writeFile(payload); await file.sync(); } finally { await file.close(); }
  console.log(JSON.stringify({ status: 'EXTRACTED_NOT_TRAINED', output: outputPath, sha256: sha(payload),
    outcome: body.outcome.kind, records: body.records.length, qualified_values: body.records.filter(r => r.value_mask).length }));
}
if (process.argv[1] && resolve(process.argv[1]) === self) await main(process.argv.slice(2));
