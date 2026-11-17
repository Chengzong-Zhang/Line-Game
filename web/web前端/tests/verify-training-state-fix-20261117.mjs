import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { DEFENSIVE_TRAINING_CONTRACT, defensiveTrainingLabel } from '../DefensiveTrainingTeacher.js';
import { assertSourceBoundDefensiveSample, engineFromTrainingState, SOURCES } from '../../tools/defensive-training-data-v1.mjs';
import { loadDefensiveDataset } from '../../tools/train-defensive-policy-v1.mjs';
import { root, sealed, sha } from '../../tools/neural-posttraining-data-v2.mjs';

const options = { gridSize: 5, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3', deferTerritoryUpdates: true };
const prefix = [[2, 0], [3, 1], [0, 1], [0, 4]];
function position(rootMode = 'classic') {
  const game = new GameEngine({ ...options, rootMode }); game._isReplayingBatch = true;
  for (const point of prefix) assert.equal(game.playMove(point).success, true);
  return game;
}
const failures = [], checks = [];
async function check(name, fn) {
  try { await fn(); checks.push({ name, status: 'PASS' }); }
  catch (error) { checks.push({ name, status: 'FAIL', error: String(error.message) }); failures.push(name); }
}
const classic = position(), label = defensiveTrainingLabel(classic, { maxNodes: 10000, timeMs: 5000 }).label;
assert.ok(label, 'classic teacher must complete');
const source_hashes = Object.fromEntries(await Promise.all(SOURCES.map(async path => [path, sha(await readFile(resolve(root, path)))])));
const identity = sha('diagnostic'), input_sha256 = sha('diagnostic input');
for (const mode of ['add', 'relocate']) {
  const game = position(mode), before = serializeEngineState(game);
  const sample = { sourceState: before, sourceStateHash: sha(JSON.stringify(before)), label: structuredClone(label) };
  await check(`${mode}: teacher fails closed at explicit boundary`, () => assert.throws(
    () => defensiveTrainingLabel(game, { maxNodes: 0, timeMs: 0 }), /classic.*root-v1/i));
  await check(`${mode}: source-bound consumer rejects`, () => assert.throws(
    () => assertSourceBoundDefensiveSample(sample), /classic.*root-v1/i));
  const dir = await mkdtemp(resolve(tmpdir(), 'lifeline-training-domain-'));
  await mkdir(resolve(dir, 'samples'));
  const withFeatures = structuredClone(label);
  for (const move of withFeatures.moves) move.features = [...Array(16).fill(0), Number(move.point === null)];
  const rows = [];
  for (const split of ['train', 'validation']) {
    const body = sealed({ id: split, split, identity, sourceState: before,
      sourceStateHash: sha(JSON.stringify(before)), label: withFeatures });
    const bytes = `${JSON.stringify(body)}\n`, path = `samples/${split}.json`;
    await writeFile(resolve(dir, path), bytes);
    rows.push({ id: split, split, path, sha256: sha(bytes) });
  }
  await writeFile(resolve(dir, 'manifest.json'), JSON.stringify({ schema: 'lifeline-defensive-training-dataset-v1',
    status: 'COMPLETE_DATA_NOT_TRAINED', contract: DEFENSIVE_TRAINING_CONTRACT,
    source_hashes, identity, input_sha256, minimumCompletedDepth: 3, samples: rows }));
  await check(`${mode}: sealed dataset loader rejects`, () => assert.rejects(
    loadDefensiveDataset(dir), /classic.*root-v1/i));
  await check(`${mode}: before root action roundtrip`, () => assert.deepEqual(
    serializeEngineState(engineFromTrainingState(before)), before));
  const action = game.getLegalRootActions()[0]; assert.ok(action);
  assert.equal(game.playRootAction(action.type, action.point).success, true);
  const after = serializeEngineState(game);
  await check(`${mode}: after root action roundtrip and native next action`, () => {
    const restored = engineFromTrainingState(after);
    assert.deepEqual(serializeEngineState(restored), after);
    assert.equal(restored._computeStateHash(restored.currentPlayer), game._computeStateHash(game.currentPlayer));
    assert.deepEqual(restored.getLegalRootActions(), game.getLegalRootActions());
    assert.deepEqual(restored.getLegalMoves(), game.getLegalMoves());
    assert.equal(game.skipTurn().success, true); assert.equal(restored.skipTurn().success, true);
    assert.deepEqual(serializeEngineState(restored), serializeEngineState(game));
    assert.deepEqual(restored.getLegalRootActions(), game.getLegalRootActions());
  });
}
const base = serializeEngineState(position());
await check('classic: exact roundtrip', () => assert.deepEqual(serializeEngineState(engineFromTrainingState(base)), base));
await check('classic: legacy missing root fields uses initial roots', () => {
  const legacy = structuredClone(base);
  for (const field of ['rootMode', 'rootRulesVersion', 'roots', 'rootActionsRemaining', 'rootStateIdentity', 'initialRoots']) delete legacy[field];
  assert.deepEqual(engineFromTrainingState(legacy).getRoots('BLACK'), base.roots.BLACK);
});
for (const [name, corrupt] of [
  ['classic displaced root', state => { state.roots.BLACK = [[2, 0]]; }],
  ['classic impossible quota', state => { state.rootActionsRemaining.BLACK.add = 1; }],
  ['bad root identity', state => { state.rootStateIdentity = 'bad'; }],
  ['partial roots', state => { delete state.roots.WHITE; }],
  ['out of bounds root', state => { state.roots.BLACK = [[99, 99]]; }],
  ['partial quota', state => { delete state.rootActionsRemaining.WHITE; }],
]) {
  await check(name, () => { const state = structuredClone(base); corrupt(state);
    assert.throws(() => engineFromTrainingState(state), /root/i); });
}
console.log(JSON.stringify({ checks, failures, status: failures.length ? 'FAIL' : 'PASS' }, null, 2));
if (failures.length) process.exitCode = 1;
