// Native short trajectories only; no teacher, policy search, training or model.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { extractTerminalTargets } from '../../tools/terminal-selfplay-targets-v1.mjs';

const sha = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const settings = (startPlayer = 'BLACK', gridSize = 5) => ({ gridSize, playerCount: 2, boardShape: 'triangle',
  rulesVersion: 'territory-v3', rootMode: 'classic', rootRulesVersion: 'root-v1',
  protectionRule: 'duel-first-unprotected-v1', startPlayer });
const source = { generator: 'native_fixture', config_sha256: '1'.repeat(64), generator_source_sha256: '2'.repeat(64) };
function make(s) {
  const engine = new GameEngine({ ...s, deferTerritoryUpdates: true }); engine._isReplayingBatch = true;
  const initial = serializeEngineState(engine);
  return { engine, trajectory: { schema: 'lifeline-native-terminal-trajectory-v1', run_id: 'fixture', game_id: 'game',
    source, settings: s, initial_state: initial, initial_state_sha256: sha(initial), actions: [] } };
}
function apply(game, type, point = null, expectedActor = null) {
  const e = game.engine, actor = e.currentPlayer, before_sha256 = sha(serializeEngineState(e));
  if (expectedActor) assert.equal(actor, expectedActor, 'Fixture actual actor drift');
  const result = type === 'pass' ? e.skipTurn() : e.playMove(point); assert.equal(result.success, true);
  game.trajectory.actions.push({ actor, type, point, before_sha256, after_sha256: sha(serializeEngineState(e)) });
}
function natural(game) {
  assert.equal(game.engine.gameOver, true, 'Fixture must terminate naturally');
  GameEngine.prototype._updateTerritories.call(game.engine);
  const area = Object.fromEntries(game.engine.activePlayers.map(p => [p, game.engine.cachedTerritories[p].area]));
  const best = Math.max(...Object.values(area)), leaders = game.engine.activePlayers.filter(p => area[p] === best);
  game.trajectory.result = { kind: 'natural_terminal', final_state_sha256: sha(serializeEngineState(game.engine)), area, leaders };
  return game.trajectory;
}
function finishByPass(game) {
  while (!game.engine.gameOver) apply(game, 'pass');
  return natural(game);
}
function oneMoveThenPass(start) {
  const game = make(settings(start)), point = game.engine.getLegalMoves()[0].point;
  apply(game, 'move', point, start); return finishByPass(game);
}
const draw = make(settings()); apply(draw, 'pass', null, 'BLACK'); apply(draw, 'pass', null, 'WHITE');
const drawInput = natural(draw), drawResult = extractTerminalTargets(drawInput);
assert.equal(drawResult.outcome.winner, 'DRAW');
assert.deepEqual(drawResult.records.map(r => r.value_target), [0, 0]);
assert.ok(drawResult.records.every(r => r.value_mask && !r.policy_mask && r.policy_target === null));
assert.ok(drawResult.records.every(r => r.legal_mask.at(-1)), 'PASS must be legal before each nonterminal action');

const blackInput = oneMoveThenPass('BLACK'), black = extractTerminalTargets(blackInput);
assert.equal(black.outcome.winner, 'BLACK');
assert.ok(black.records.some(r => r.actor === 'BLACK' && r.value_target === 1));
assert.ok(black.records.some(r => r.actor === 'WHITE' && r.value_target === -1));
const whiteInput = oneMoveThenPass('WHITE'), white = extractTerminalTargets(whiteInput);
assert.equal(white.outcome.winner, 'WHITE');
assert.ok(white.records.some(r => r.actor === 'WHITE' && r.value_target === 1));
assert.ok(white.records.some(r => r.actor === 'BLACK' && r.value_target === -1));

// Recorded product-rule g11 sequence. BLACK is automatically skipped after
// WHITE's [0,1], so the following explicit PASS is also WHITE's action.
const automatic = make(settings('BLACK', 11));
for (const [actor, point] of [['BLACK',[1,0]], ['WHITE',[9,0]], ['BLACK',[0,9]], ['WHITE',[2,8]],
  ['BLACK',[3,6]], ['WHITE',[2,7]], ['BLACK',[1,8]], ['WHITE',[2,0]], ['BLACK',[0,5]],
  ['WHITE',[1,1]], ['BLACK',[2,5]], ['WHITE',[0,1]]]) apply(automatic, 'move', point, actor);
assert.equal(automatic.engine.currentPlayer, 'WHITE'); assert.equal(automatic.engine.consecutiveSkips, 1);
apply(automatic, 'pass', null, 'WHITE');
const autoInput = natural(automatic), auto = extractTerminalTargets(autoInput), n = auto.records.length;
assert.equal(n, autoInput.actions.length, 'Automatic skip must not invent an action');
assert.deepEqual(auto.records.slice(-2).map(r => r.actor), ['WHITE', 'WHITE']);
assert.equal(auto.records[n - 2].value_target, auto.records[n - 1].value_target, 'Same actor keeps the same outcome perspective');
assert.equal(auto.records[n - 1].state.consecutiveSkips, 1);

for (const kind of ['truncated', 'error', 'timeout', 'cancelled']) {
  const partial = make(settings()); apply(partial, 'move', partial.engine.getLegalMoves()[0].point);
  partial.trajectory.result = { kind, reason: 'fixture_stop', final_state_sha256: sha(serializeEngineState(partial.engine)) };
  const result = extractTerminalTargets(partial.trajectory);
  assert.equal(result.outcome.winner, null);
  assert.ok(result.records.every(r => r.value_mask === false && r.value_target === null && !r.policy_mask));
}
function changed(input, mutate) { const copy = structuredClone(input); mutate(copy); return copy; }
assert.throws(() => extractTerminalTargets(changed(blackInput, x => { x.actions[0].actor = 'WHITE'; })), /actor/);
assert.throws(() => extractTerminalTargets(changed(blackInput, x => { x.actions[0].type = 'resign'; })), /illegal action/);
assert.throws(() => extractTerminalTargets(changed(blackInput, x => { x.actions[0].point = [99, 99]; })), /illegal action/);
assert.throws(() => extractTerminalTargets(changed(blackInput, x => { x.actions[0].after_sha256 = '0'.repeat(64); })), /After state/);
assert.throws(() => extractTerminalTargets(changed(blackInput, x => { x.result.area.BLACK++; })), /area\/leaders/);
assert.throws(() => extractTerminalTargets(changed(blackInput, x => { x.result.final_state_sha256 = '0'.repeat(64); })), /Final state/);
assert.throws(() => extractTerminalTargets(changed(blackInput, x => { x.result.kind = 'timeout'; x.result.reason = 'fixture'; })), /Incomplete result/);
assert.throws(() => extractTerminalTargets(changed(blackInput, x => { x.actions.pop(); })), /Final state|natural terminal/);
const forgedHistory = changed(blackInput, x => { x.initial_state.historyHashes.push('forged'); x.initial_state_sha256 = sha(x.initial_state); });
assert.throws(() => extractTerminalTargets(forgedHistory), /native genesis/, 'Different Superko history cannot be silently collapsed');
const missingHistory = changed(blackInput, x => { delete x.initial_state.historyHashes; x.initial_state_sha256 = sha(x.initial_state); });
assert.throws(() => extractTerminalTargets(missingHistory), /native genesis/);
assert.throws(() => extractTerminalTargets(changed(blackInput, x => { x.settings.gridSize = 3; })), /rule domain/);
console.log(JSON.stringify({ status: 'PASS_NATIVE_TERMINAL_VALUE_FIXTURES',
  cases: ['draw', 'black_win_and_white_loss', 'white_win_and_black_loss', 'consecutive_pass', 'automatic_skip_same_actor',
    'truncated_error_timeout_cancelled', 'actor_action_history_final_result_corruption', 'g3_rejected'],
  scope: 'short native g5 and recorded g11 trajectory fixtures only; no policy label or model strength' }));
