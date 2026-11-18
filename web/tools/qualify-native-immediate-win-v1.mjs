import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { extractTerminalTargets } from './terminal-selfplay-targets-v1.mjs';

const check = (ok, message) => { if (!ok) throw new Error(message); };
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const same = isDeepStrictEqual;

// Independently checks claims on an isolated engine reconstructed from native
// genesis. Input/source hash fields remain caller-supplied provenance claims.
export function qualifyNativeImmediateWin(prefix, proof) {
  check(prefix?.result?.kind === 'truncated', 'Expected truncated decision prefix');
  const extracted = extractTerminalTargets(prefix);
  check(extracted.outcome.kind === 'truncated', 'Prefix is not a decision state');
  const engine = new GameEngine({ ...prefix.settings, deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  check(same(serializeEngineState(engine), prefix.initial_state), 'Genesis mismatch');
  for (const [index, action] of prefix.actions.entries()) {
    check(!engine.gameOver && engine.currentPlayer === action.actor
      && digest(serializeEngineState(engine)) === action.before_sha256, `Replay before mismatch: ${index}`);
    const applied = action.type === 'pass' ? engine.skipTurn() : engine.playMove(action.point);
    check(applied?.success && digest(serializeEngineState(engine)) === action.after_sha256, `Replay after mismatch: ${index}`);
  }
  const state = serializeEngineState(engine), stateHash = digest(state), actor = engine.currentPlayer;
  check(!engine.gameOver && stateHash === extracted.final_state_sha256
    && proof?.schema === 'lifeline-native-terminal-root-proof-v1'
    && proof.root_state_sha256 === stateHash && proof.root_player === actor, 'Proof root identity mismatch');

  const expected = new Map();
  for (const move of engine.getLegalMoves()) {
    const point = move.point, index = engine._keyToIdx.get(point.join(','));
    check(Number.isInteger(index) && !expected.has(index), 'Invalid native legal root');
    expected.set(index, { type: 'move', point: [...point] });
  }
  check(digest(serializeEngineState(engine)) === stateHash, 'Native legal enumeration changed state');
  const passIndex = engine.validPositions.length;
  expected.set(passIndex, { type: 'pass', point: null });
  const mask = Array(passIndex + 1).fill(false);
  for (const index of expected.keys()) mask[index] = true;
  check(same(proof.legal_mask, mask) && Array.isArray(proof.roots)
    && proof.roots.length === expected.size, 'Incomplete or incorrect legal roots');
  const seen = new Set(), snapshot = engine._captureReplayState(), verified = [];
  for (const row of proof.roots) {
    check(row && Number.isInteger(row.index) && expected.has(row.index) && !seen.has(row.index)
      && same(row.action, expected.get(row.index)) && row.before_sha256 === stateHash
      && (row.after_sha256 === null || hex(row.after_sha256)), 'Invalid or duplicate root');
    seen.add(row.index);
    if (row.status === 'UNKNOWN') {
      check(['not_checked', 'deadline', 'nonterminal'].includes(row.reason)
        && !Object.hasOwn(row, 'value') && !Object.hasOwn(row, 'wdl')
        && !Object.hasOwn(row, 'area') && !Object.hasOwn(row, 'leaders') && !Object.hasOwn(row, 'winner')
        && (row.reason !== 'not_checked' || row.after_sha256 === null)
        && (row.reason !== 'nonterminal' || row.after_sha256 !== null), 'UNKNOWN root asserts an outcome');
      continue;
    }
    check(row.status === 'TERMINAL' && row.reason === null && hex(row.after_sha256), 'Invalid terminal root');
    engine._restoreReplayState(snapshot);
    check(digest(serializeEngineState(engine)) === stateHash && engine.currentPlayer === actor, 'Root restoration mismatch');
    const applied = row.action.type === 'pass' ? engine.skipTurn() : engine.playMove(row.action.point);
    check(applied?.success && engine.gameOver && digest(serializeEngineState(engine)) === row.after_sha256,
      'Claimed terminal transition mismatch');
    GameEngine.prototype._updateTerritories.call(engine);
    const area = Object.fromEntries(engine.activePlayers.map(player => [player, engine.cachedTerritories[player].area]));
    const top = Math.max(...Object.values(area)), leaders = engine.activePlayers.filter(player => area[player] === top);
    const winner = leaders.length === 1 ? leaders[0] : 'DRAW';
    const value = winner === 'DRAW' ? 0 : winner === actor ? 1 : -1;
    const wdl = value > 0 ? 'win' : value < 0 ? 'loss' : 'draw';
    check(engine.getWinner() === winner && digest(serializeEngineState(engine)) === row.after_sha256
      && same(row.area, area) && same(row.leaders, leaders) && row.winner === winner
      && row.value === value && row.wdl === wdl, 'Claimed terminal outcome mismatch');
    verified.push({ index: row.index, action: structuredClone(row.action), after_sha256: row.after_sha256,
      area, leaders, winner, value, wdl });
  }
  const wins = verified.filter(row => row.value === 1), policy = wins.length ? Array(mask.length).fill(0) : null;
  if (policy) for (const row of wins) policy[row.index] = 1 / wins.length;
  return { schema: 'lifeline-native-immediate-win-qualification-v1',
    target_kind: 'native_immediate_win_proof-v1', prefix_sha256: digest(prefix), proof_sha256: digest(proof),
    source_claims: structuredClone(extracted.source_claims), root_state: state, root_state_sha256: stateHash,
    root_actor: actor, legal_mask: mask, verified_terminal_roots: verified,
    policy_mask: wins.length > 0, policy_target: policy,
    value_mask: wins.length > 0, value_target: wins.length ? 1 : null,
    limitation: 'Same native engine replay; source hashes are caller-declared claims, not authenticated. A checked immediate win attains the maximum outcome, not proof of uniqueness or all optimal actions. Not teacher-depth labels, visits, or complete-episode returns.' };
}
