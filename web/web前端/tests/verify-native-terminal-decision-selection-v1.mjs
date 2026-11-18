// Short g5 native replay/selection fixture; no training or search.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { prepareNativePolicyValueTargetUnits } from '../../tools/native-policy-value-target-unit-v1.mjs';
import { nativeTargetSourceHashes, prepareNativePolicyValueDataset } from '../../tools/prepare-native-policy-value-data-v1.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => Buffer.from(JSON.stringify(value) + '\n');
const digest = value => sha(JSON.stringify(value));
const domain = { gridSize: 5, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', rootRulesVersion: 'root-v1', protectionRule: 'duel-first-unprotected-v1' };
function trajectory(firstMove) {
  const settings = { ...domain, startPlayer: 'BLACK' };
  const engine = new GameEngine({ ...settings, deferTerritoryUpdates: true }); engine._isReplayingBatch = true;
  const initial = serializeEngineState(engine), actions = [];
  for (const action of firstMove ? [{ actor: 'BLACK', type: 'move', point: firstMove },
    { actor: 'WHITE', type: 'pass', point: null }, { actor: 'BLACK', type: 'pass', point: null }]
    : [{ actor: 'BLACK', type: 'pass', point: null }, { actor: 'WHITE', type: 'pass', point: null }]) {
    assert.equal(engine.currentPlayer, action.actor);
    const before_sha256 = digest(serializeEngineState(engine));
    const applied = action.type === 'pass' ? engine.skipTurn() : engine.playMove(action.point);
    assert.equal(applied.success, true);
    actions.push({ ...action, before_sha256, after_sha256: digest(serializeEngineState(engine)) });
  }
  assert.equal(engine.gameOver, true);
  engine._updateTerritories();
  const area = Object.fromEntries(engine.activePlayers.map(p => [p, engine.cachedTerritories[p].area]));
  const high = Math.max(...Object.values(area)), leaders = engine.activePlayers.filter(p => area[p] === high);
  return { schema: 'lifeline-native-terminal-trajectory-v1', run_id: 'selection_fixture', game_id: 'selection_fixture',
    source: { generator: 'selection_fixture', config_sha256: 'a'.repeat(64), generator_source_sha256: 'b'.repeat(64) },
    settings, initial_state: initial, initial_state_sha256: digest(initial), actions,
    result: { kind: 'natural_terminal', final_state_sha256: digest(serializeEngineState(engine)), area, leaders } };
}
function options(value) {
  const bytes = new Uint8Array(json(value));
  return { kind: 'native_terminal_value', trajectoryBytes: bytes, trajectorySha256: sha(bytes), testOnly: true };
}
const a = trajectory(null), b = trajectory([1, 0]), aOptions = options(a), bOptions = options(b);
const fullA = await prepareNativePolicyValueTargetUnits(aOptions);
const fullB = await prepareNativePolicyValueTargetUnits(bOptions);
assert.deepEqual(fullA.units.map(row => row.decision_index), [0, 1]);
assert.deepEqual(fullB.units.map(row => row.decision_index), [0, 1, 2]);
const onlyA = await prepareNativePolicyValueTargetUnits({ ...aOptions, terminalDecisionIndices: [1] });
const onlyB = await prepareNativePolicyValueTargetUnits({ ...bOptions, terminalDecisionIndices: [1, 2] });
assert.deepEqual(onlyA.terminal_decision_indices, [1]);
assert.deepEqual(onlyA.units, [fullA.units[1]]);
assert.deepEqual(onlyB.units, fullB.units.slice(1));
for (const indices of [[], [0, 0], [1, 0], [2], [-1], [0.5], [true]])
  await assert.rejects(prepareNativePolicyValueTargetUnits({ ...aOptions, terminalDecisionIndices: indices }));
await assert.rejects(prepareNativePolicyValueTargetUnits({ ...aOptions, kind: 'native_search_policy-v1',
  terminalDecisionIndices: [0] }), /Invalid terminal decision selection/);
const selection = [1], pending = prepareNativePolicyValueTargetUnits({ ...aOptions, terminalDecisionIndices: selection });
selection[0] = 0; assert.deepEqual((await pending).units, [fullA.units[1]]);

const tmp = resolve(repo, 'working/tmp'); await mkdir(tmp, { recursive: true });
const work = await mkdtemp(resolve(tmp, 'native-terminal-selection-fixture-'));
const data = resolve(work, 'data'); await mkdir(data);
await writeFile(resolve(data, 'a.json'), json(a)); await writeFile(resolve(data, 'b.json'), json(b));
const record = (id, split, name, value, units, indices) => ({ id, split, game_group: id, opening_group: id,
  kind: 'native_terminal_value', trajectory: { path: name, sha256: sha(json(value)) },
  terminal_decision_indices: indices,
  states: units.map(unit => ({ decision_index: unit.decision_index, source_state_sha256: unit.source_state_sha256, actor: unit.actor })) });
const manifest = { schema: 'lifeline-native-policy-value-dataset-v1', status: 'FROZEN_DATA_NOT_TRAINED',
  test_only: true, domain, source_hashes: await nativeTargetSourceHashes(), shared_initial_states: [],
  records: [record('a', 'train', 'a.json', a, onlyA.units, [1]), record('b', 'validation', 'b.json', b, onlyB.units, [1, 2])] };
async function prepare(value, run) {
  const path = resolve(data, `manifest-${run}.json`), bytes = json(value); await writeFile(path, bytes);
  return prepareNativePolicyValueDataset({ datasetRoot: data, manifestPath: path, expectedManifestSha256: sha(bytes),
    runRoot: resolve(work, run), resume: false, deadlineEpochMs: Date.now() + 60000, maxNewUnits: 2 });
}
const done = await prepare(manifest, 'ok');
assert.equal(done.status, 'PREPARED_NOT_TRAINED');
const index = JSON.parse(await readFile(done.indexPath));
assert.deepEqual(index.records.map(row => row.terminal_decision_indices), [[1], [1, 2]]);
for (const row of index.records) {
  const prepared = JSON.parse(await readFile(resolve(work, 'ok', row.path)));
  assert.deepEqual(prepared.terminal_decision_indices, row.terminal_decision_indices);
  assert.deepEqual(prepared.units.map(unit => unit.decision_index), row.terminal_decision_indices);
}
for (const [name, mutate] of [
  ['states', m => { m.records[0].states[0].decision_index = 0; }],
  ['duplicate', m => { m.records[1].terminal_decision_indices = [1, 1]; }],
  ['outside', m => { m.records[0].terminal_decision_indices = [2]; m.records[0].states[0].decision_index = 2; }],
  ['wrongkind', m => { m.records[0].kind = 'native_search_policy-v1'; m.records[0].search = { path: 'unused', sha256: 'c'.repeat(64) }; }],
]) {
  const bad = structuredClone(manifest); mutate(bad);
  await assert.rejects(prepare(bad, `bad-${name}`));
}
console.log(JSON.stringify({ status: 'PASS_NATIVE_TERMINAL_SELECTION', fixture_root: work,
  scope: 'g5 native terminal replay and selected metadata; no training or search' }));
