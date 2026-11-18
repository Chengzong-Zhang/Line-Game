import assert from 'node:assert/strict';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { proveNativeTerminalRoots } from '../../tools/native-terminal-root-proof-v1.mjs';
import { prepareNativePolicyValueTargetUnits } from '../../tools/native-policy-value-target-unit-v1.mjs';

const hash = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
  b => b.toString(16).padStart(2, '0')).join('');
const encode = value => new TextEncoder().encode(JSON.stringify(value));
const stateHash = state => hash(encode(state));
const settings = size => ({ gridSize: size, playerCount: 2, boardShape: 'triangle',
  rulesVersion: 'territory-v3', rootMode: 'classic', rootRulesVersion: 'root-v1',
  protectionRule: 'duel-first-unprotected-v1', startPlayer: 'BLACK' });
const move = (actor, point) => ({ actor, type: 'move', point });
const pass = actor => ({ actor, type: 'pass', point: null });
async function makeTrajectory(size, actions) {
  const s = settings(size), engine = new GameEngine({ ...s, deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  const initial = serializeEngineState(engine), rows = [];
  for (const action of actions) {
    assert.equal(engine.currentPlayer, action.actor);
    const before = await stateHash(serializeEngineState(engine));
    const applied = action.type === 'pass' ? engine.skipTurn() : engine.playMove(action.point);
    assert.equal(applied.success, true);
    rows.push({ ...action, before_sha256: before, after_sha256: await stateHash(serializeEngineState(engine)) });
  }
  const end = await stateHash(serializeEngineState(engine));
  let result;
  if (engine.gameOver) {
    engine._updateTerritories();
    const area = Object.fromEntries(engine.activePlayers.map(player => [player, engine.cachedTerritories[player].area]));
    const maximum = Math.max(...Object.values(area)), leaders = engine.activePlayers.filter(player => area[player] === maximum);
    result = { kind: 'natural_terminal', final_state_sha256: end, area, leaders };
  } else result = { kind: 'truncated', final_state_sha256: end, reason: 'fixture' };
  return { engine, trajectory: { schema: 'lifeline-native-terminal-trajectory-v1', run_id: 'fixture', game_id: 'fixture',
    source: { generator: 'fixture', config_sha256: 'a'.repeat(64), generator_source_sha256: 'b'.repeat(64) },
    settings: s, initial_state: initial, initial_state_sha256: await stateHash(initial), actions: rows, result } };
}
async function optionsFor(kind, trajectory, proof, testOnly) {
  const trajectoryBytes = encode(trajectory), out = { kind, trajectoryBytes,
    trajectorySha256: await hash(trajectoryBytes), testOnly };
  if (proof !== undefined) { out.proofBytes = encode(proof); out.proofSha256 = await hash(out.proofBytes); }
  return out;
}
const episode = await makeTrajectory(5, [pass('BLACK'), pass('WHITE')]);
const epOptions = await optionsFor('native_terminal_value', episode.trajectory, undefined, true);
const saved = epOptions.trajectoryBytes.slice(), episodeBefore = structuredClone(episode.trajectory);
const episodeResult = await prepareNativePolicyValueTargetUnits(epOptions);
assert.deepEqual(epOptions.trajectoryBytes, saved); assert.deepEqual(episode.trajectory, episodeBefore);
assert.equal(episodeResult.units.length, 2);
assert.equal(episodeResult.test_only, true); assert.equal(episodeResult.runtime_admitted, false);
assert.deepEqual(episodeResult.units.map(u => u.actor), ['BLACK', 'WHITE']);
assert.ok(episodeResult.units.every(u => u.target_kind === 'native_terminal_value'
  && u.value_mask && u.value_target === 0 && !u.policy_mask && u.policy_target === null
  && u.test_only && !u.runtime_admitted && u.legal_mask.at(-1) && u.observation.actions.at(-1)[16] === 1));
assert.notEqual(episodeResult.units[0].source_state_sha256, episodeResult.units[1].source_state_sha256);

const partial = await makeTrajectory(5, [pass('BLACK')]);
const truncOptions = await optionsFor('native_terminal_value', partial.trajectory, undefined, true);
const trunc = await prepareNativePolicyValueTargetUnits(truncOptions);
assert.deepEqual(trunc.units, []); // Truncation is not a draw.

const seven = [move('BLACK',[0,1]), move('WHITE',[9,1]), move('BLACK',[8,0]), move('WHITE',[2,8]),
  move('BLACK',[8,1]), move('WHITE',[7,3]), move('BLACK',[8,2])];
const fixture = await makeTrajectory(11, seven);
assert.equal(fixture.trajectory.result.final_state_sha256, 'db979df25a05bd3fd343fcbebf1af84542fc562b111fae7bd2aa8b7076b71821');
const proof = proveNativeTerminalRoots(fixture.engine, { timeMs: 60000, clock: () => 0 });
const immediateOptions = await optionsFor('native_immediate_win_proof-v1', fixture.trajectory, proof, false);
const beforeTrajectory = immediateOptions.trajectoryBytes.slice(), beforeProof = immediateOptions.proofBytes.slice();
const qualified = await prepareNativePolicyValueTargetUnits(immediateOptions);
assert.deepEqual(immediateOptions.trajectoryBytes, beforeTrajectory); assert.deepEqual(immediateOptions.proofBytes, beforeProof);
assert.equal(qualified.units.length, 1);
const unit = qualified.units[0];
assert.equal(qualified.test_only, false); assert.equal(qualified.runtime_admitted, false);
assert.equal(unit.test_only, false); assert.equal(unit.runtime_admitted, false);
assert.equal(unit.target_kind, 'native_immediate_win_proof-v1'); assert.equal(unit.actor, 'BLACK');
assert.equal(unit.source_state_sha256, fixture.trajectory.result.final_state_sha256);
assert.equal(unit.value_target, 1); assert.equal(unit.policy_mask, true);
assert.ok(unit.policy_target[66] > 0); assert.equal(unit.observation.actions[66][16], 1);
assert.deepEqual(unit.legal_mask, unit.observation.legal);
assert.deepEqual(unit.legal_mask, proof.legal_mask);

// Native auto-skip gives WHITE consecutive turns, including final PASS.
const autoSequence = [move('BLACK',[1,0]), move('WHITE',[9,0]), move('BLACK',[0,9]), move('WHITE',[2,8]),
  move('BLACK',[3,6]), move('WHITE',[2,7]), move('BLACK',[1,8]), move('WHITE',[2,0]),
  move('BLACK',[0,5]), move('WHITE',[1,1]), move('BLACK',[2,5]), move('WHITE',[0,1]), pass('WHITE')];
const auto = await makeTrajectory(11, autoSequence);
const autoResult = await prepareNativePolicyValueTargetUnits(await optionsFor('native_terminal_value', auto.trajectory, undefined, false));
assert.equal(autoResult.units.length, autoSequence.length);
assert.deepEqual(autoResult.units.slice(-2).map(row => row.actor), ['WHITE', 'WHITE']);
assert.equal(autoResult.units.at(-2).value_target, autoResult.units.at(-1).value_target);

// No immediate winning proof never produces any target.
const fresh = await makeTrajectory(5, []), freshProof = proveNativeTerminalRoots(fresh.engine, { timeMs: 60000, clock: () => 0 });
const freshOptions = await optionsFor('native_immediate_win_proof-v1', fresh.trajectory, freshProof, true);
assert.deepEqual((await prepareNativePolicyValueTargetUnits(freshOptions)).units, []);

await assert.rejects(prepareNativePolicyValueTargetUnits({ ...epOptions, trajectorySha256: 'f'.repeat(64) }), /SHA-256/);
await assert.rejects(prepareNativePolicyValueTargetUnits({ ...immediateOptions, proofSha256: 'f'.repeat(64) }), /SHA-256/);
await assert.rejects(prepareNativePolicyValueTargetUnits({ ...epOptions, testOnly: false }), /g5 requires testOnly/);
await assert.rejects(prepareNativePolicyValueTargetUnits({ ...epOptions, kind: 'approximate_visits' }), /Invalid target unit request/);
await assert.rejects(prepareNativePolicyValueTargetUnits({ ...epOptions, kind: 'teacher' }), /Invalid target unit request/);
await assert.rejects(prepareNativePolicyValueTargetUnits({ ...epOptions, proofBytes: immediateOptions.proofBytes,
  proofSha256: immediateOptions.proofSha256 }), /Proof is required only/);
const fakeQualification = await optionsFor('native_terminal_value',
  { schema: 'lifeline-native-immediate-win-qualification-v1', value_target: 1 }, undefined, true);
await assert.rejects(prepareNativePolicyValueTargetUnits(fakeQualification));
const badActor = structuredClone(episode.trajectory); badActor.actions[0].actor = 'WHITE';
await assert.rejects(prepareNativePolicyValueTargetUnits(await optionsFor('native_terminal_value', badActor, undefined, true)));
const badProof = structuredClone(proof); badProof.roots.find(row => row.action.type === 'pass').area.BLACK++;
await assert.rejects(prepareNativePolicyValueTargetUnits(
  await optionsFor('native_immediate_win_proof-v1', fixture.trajectory, badProof, false)));
const badHistory = structuredClone(episode.trajectory);
badHistory.initial_state.historyHashes.push('fake'); badHistory.initial_state_sha256 = await stateHash(badHistory.initial_state);
await assert.rejects(prepareNativePolicyValueTargetUnits(await optionsFor('native_terminal_value', badHistory, undefined, true)));

// Caller mutations immediately after invoking the async consumer cannot alter
// either hashed input or target kind after the first await.
const race = await optionsFor('native_immediate_win_proof-v1', fixture.trajectory, proof, false);
const promise = prepareNativePolicyValueTargetUnits(race);
race.trajectoryBytes.fill(0); race.proofBytes.fill(0); race.kind = 'teacher';
const result = await promise;
assert.equal(result.target_kind, 'native_immediate_win_proof-v1'); assert.equal(result.units.length, 1);
console.log(JSON.stringify({ status: 'PASS_NATIVE_POLICY_VALUE_TARGET_UNITS',
  scope: 'bounded local fixtures; no split provenance, training, production admission or independent rules' }));
