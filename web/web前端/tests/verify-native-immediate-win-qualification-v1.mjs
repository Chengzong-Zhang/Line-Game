import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { proveNativeTerminalRoots } from '../../tools/native-terminal-root-proof-v1.mjs';
import { qualifyNativeImmediateWin } from '../../tools/qualify-native-immediate-win-v1.mjs';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const settings = size => ({ gridSize: size, playerCount: 2, boardShape: 'triangle',
  rulesVersion: 'territory-v3', rootMode: 'classic', rootRulesVersion: 'root-v1',
  protectionRule: 'duel-first-unprotected-v1', startPlayer: 'BLACK' });
const config = { timeMs: 60000, clock: () => 0 };
function prefixFor(size, actions) {
  const s = settings(size), engine = new GameEngine({ ...s, deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  const initial = serializeEngineState(engine), rows = [];
  for (const action of actions) {
    assert.equal(engine.currentPlayer, action.actor);
    const before = hash(serializeEngineState(engine));
    const applied = action.type === 'pass' ? engine.skipTurn() : engine.playMove(action.point);
    assert.equal(applied.success, true);
    rows.push({ ...action, before_sha256: before, after_sha256: hash(serializeEngineState(engine)) });
  }
  assert.equal(engine.gameOver, false);
  return { engine, prefix: { schema: 'lifeline-native-terminal-trajectory-v1', run_id: 'fixture', game_id: 'fixture',
    source: { generator: 'fixture', config_sha256: 'a'.repeat(64), generator_source_sha256: 'b'.repeat(64) },
    settings: s, initial_state: initial, initial_state_sha256: hash(initial), actions: rows,
    result: { kind: 'truncated', final_state_sha256: hash(serializeEngineState(engine)), reason: 'decision' } } };
}
const move = (actor, point) => ({ actor, type: 'move', point });
const skip = actor => ({ actor, type: 'pass', point: null });
const seven = [move('BLACK',[0,1]), move('WHITE',[9,1]), move('BLACK',[8,0]), move('WHITE',[2,8]),
  move('BLACK',[8,1]), move('WHITE',[7,3]), move('BLACK',[8,2])];
const fixture = prefixFor(11, seven), proof = proveNativeTerminalRoots(fixture.engine, config);
assert.equal(fixture.prefix.result.final_state_sha256, 'db979df25a05bd3fd343fcbebf1af84542fc562b111fae7bd2aa8b7076b71821');
const savedPrefix = structuredClone(fixture.prefix), savedProof = structuredClone(proof);
const qualified = qualifyNativeImmediateWin(fixture.prefix, proof);
const passIndex = proof.legal_mask.length - 1;
assert.equal(qualified.target_kind, 'native_immediate_win_proof-v1');
assert.equal(qualified.value_mask, true); assert.equal(qualified.value_target, 1);
assert.equal(qualified.policy_mask, true); assert.ok(qualified.policy_target[passIndex] > 0);
const winPass = qualified.verified_terminal_roots.find(row => row.index === passIndex);
assert.deepEqual(winPass.area, { BLACK: 19, WHITE: 2 }); assert.equal(winPass.value, 1);
assert.ok(Math.abs(qualified.policy_target.reduce((a, b) => a + b, 0) - 1) < 1e-12);
assert.deepEqual(fixture.prefix, savedPrefix); assert.deepEqual(proof, savedProof);

// With no terminal root, no target or PASS fallback is invented.
const fresh = prefixFor(5, []), freshProof = proveNativeTerminalRoots(fresh.engine, config);
const freshTarget = qualifyNativeImmediateWin(fresh.prefix, freshProof);
assert.equal(freshTarget.value_mask, false); assert.equal(freshTarget.value_target, null);
assert.equal(freshTarget.policy_mask, false); assert.equal(freshTarget.policy_target, null);

// A symmetric consecutive PASS is a draw, not an immediate win.
const draw = prefixFor(5, [skip('BLACK')]), drawProof = proveNativeTerminalRoots(draw.engine, config);
const drawTarget = qualifyNativeImmediateWin(draw.prefix, drawProof);
assert.equal(drawTarget.verified_terminal_roots.find(row => row.action.type === 'pass').value, 0);
assert.equal(drawTarget.value_mask, false); assert.equal(drawTarget.policy_mask, false);

// Find a legal short prefix with an opponent-leading result on PASS.
function lossFixture() {
  const e = new GameEngine({ ...settings(5), deferTerritoryUpdates: true });
  for (const first of e.getLegalMoves()) {
    const e1 = new GameEngine({ ...settings(5), deferTerritoryUpdates: true });
    if (!e1.playMove(first.point).success || e1.currentPlayer !== 'WHITE') continue;
    for (const second of e1.getLegalMoves()) {
      const actions = [move('BLACK', first.point), move('WHITE', second.point), skip('BLACK')];
      const ref = new GameEngine({ ...settings(5), deferTerritoryUpdates: true });
      if (!ref.playMove(first.point).success || !ref.playMove(second.point).success
        || ref.currentPlayer !== 'BLACK' || !ref.skipTurn().success || ref.gameOver
        || ref.currentPlayer !== 'WHITE' || !ref.skipTurn().success || !ref.gameOver) continue;
      if (ref.getWinner() === 'BLACK') return prefixFor(5, actions);
    }
  }
  throw new Error('No losing PASS fixture found');
}
const loss = lossFixture(), lossProof = proveNativeTerminalRoots(loss.engine, config);
const lossTarget = qualifyNativeImmediateWin(loss.prefix, lossProof);
assert.equal(lossTarget.verified_terminal_roots.find(row => row.action.type === 'pass').value, -1);
assert.equal(lossTarget.value_mask, false); assert.equal(lossTarget.policy_mask, false);

function rejected(changePrefix, changeProof) {
  const p = structuredClone(fixture.prefix), q = structuredClone(proof);
  if (changePrefix) changePrefix(p);
  if (changeProof) changeProof(q);
  const beforeP = structuredClone(p), beforeQ = structuredClone(q);
  assert.throws(() => qualifyNativeImmediateWin(p, q));
  assert.deepEqual(p, beforeP); assert.deepEqual(q, beforeQ);
}
rejected(null, q => { q.root_player = 'WHITE'; });
rejected(p => { p.initial_state.historyHashes.push('fake-history'); p.initial_state_sha256 = hash(p.initial_state); });
rejected(p => { p.source.config_sha256 = 'invalid-hash'; });
rejected(p => { p.actions[0].after_sha256 = 'f'.repeat(64); });
rejected(null, q => { q.roots.find(row => row.action.type === 'pass').after_sha256 = 'f'.repeat(64); });
rejected(null, q => { q.roots.find(row => row.action.type === 'pass').area.BLACK++; });
rejected(null, q => { q.roots[1] = structuredClone(q.roots[0]); });
rejected(null, q => { q.roots.find(row => row.status === 'UNKNOWN').value = 0; });
rejected(null, q => { q.legal_mask[0] = !q.legal_mask[0]; });
rejected(null, q => { q.roots.find(row => row.action.type === 'move').action.point = [99,99]; });
console.log(JSON.stringify({ status: 'PASS_NATIVE_IMMEDIATE_WIN_QUALIFICATION_FIXTURES',
  scope: 'same-native-engine fresh-genesis checks, not independent rules or teacher labels' }));
