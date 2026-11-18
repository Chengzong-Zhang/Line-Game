import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, writeFile, link, unlink } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { proveNativeTerminalRoots } from '../../tools/native-terminal-root-proof-v1.mjs';
import { nativeTargetSourceHashes, prepareNativePolicyValueDataset } from '../../tools/prepare-native-policy-value-data-v1.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const json = value => Buffer.from(JSON.stringify(value) + '\n');
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const work = await mkdtemp(resolve(repo, 'working/tmp/native-target-prepare-fixture-'));
const data = resolve(work, 'dataset'); await mkdir(data);
const domain = { gridSize: 5, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', rootRulesVersion: 'root-v1', protectionRule: 'duel-first-unprotected-v1' };
const settings = { ...domain, startPlayer: 'BLACK', deferTerritoryUpdates: true };
const pass = actor => ({ actor, type: 'pass', point: null });
const move = (actor, point) => ({ actor, type: 'move', point });
function trajectory(actions) {
  const engine = new GameEngine(settings); engine._isReplayingBatch = true;
  const initial = serializeEngineState(engine), rows = [], states = [];
  for (const action of actions) {
    const before = serializeEngineState(engine);
    assert.equal(engine.currentPlayer, action.actor);
    states.push({ decision_index: rows.length, source_state_sha256: digest(before), actor: action.actor });
    const result = action.type === 'pass' ? engine.skipTurn() : engine.playMove(action.point);
    assert.equal(result.success, true);
    rows.push({ ...action, before_sha256: digest(before), after_sha256: digest(serializeEngineState(engine)) });
  }
  const final = digest(serializeEngineState(engine)); let result;
  if (engine.gameOver) {
    engine._updateTerritories();
    const area = Object.fromEntries(engine.activePlayers.map(player => [player, engine.cachedTerritories[player].area]));
    const max = Math.max(...Object.values(area));
    result = { kind: 'natural_terminal', final_state_sha256: final, area,
      leaders: engine.activePlayers.filter(player => area[player] === max) };
  } else result = { kind: 'truncated', final_state_sha256: final, reason: 'fixture' };
  const { deferTerritoryUpdates, ...storedSettings } = settings;
  return { engine, states, value: { schema: 'lifeline-native-terminal-trajectory-v1', run_id: 'fixture',
    game_id: 'fixture', source: { generator: 'fixture', config_sha256: 'a'.repeat(64), generator_source_sha256: 'b'.repeat(64) },
    settings: storedSettings, initial_state: initial, initial_state_sha256: digest(initial), actions: rows, result } };
}
const a = trajectory([pass('BLACK'), pass('WHITE')]);
const b = trajectory([move('BLACK',[1,0]), pass('WHITE'), pass('BLACK')]);
assert.equal(a.value.result.kind, 'natural_terminal'); assert.equal(b.value.result.kind, 'natural_terminal');
const rawA = json(a.value), rawB = json(b.value);
await writeFile(resolve(data, 'a.json'), rawA); await writeFile(resolve(data, 'b.json'), rawB);
const record = (id, split, name, raw, states) => ({ id, split, game_group: id + '_game',
  opening_group: id + '_opening', kind: 'native_terminal_value', trajectory: { path: name, sha256: sha(raw) }, states });
const manifest = { schema: 'lifeline-native-policy-value-dataset-v1', status: 'FROZEN_DATA_NOT_TRAINED',
  test_only: true, domain, source_hashes: await nativeTargetSourceHashes(),
  shared_initial_states: [a.value.initial_state_sha256],
  records: [record('a','train','a.json',rawA,a.states), record('b','validation','b.json',rawB,b.states)] };
const manifestPath = resolve(data, 'manifest.json');
async function putManifest(value) { const raw = json(value); await writeFile(manifestPath, raw); return sha(raw); }
const manifestHash = await putManifest(manifest), deadlineEpochMs = Date.now() + 600000;
const args = run => ({ datasetRoot: data, manifestPath, expectedManifestSha256: manifestHash,
  runRoot: resolve(work, run), resume: false, deadlineEpochMs, maxNewUnits: 1 });

// Ordered pause/resume: no index before the whole dataset is checked.
let first = await prepareNativePolicyValueDataset(args('normal'));
assert.equal(first.status, 'YIELDED'); assert.equal(first.completedRecords, 1);
assert.equal(first.totalRecords, 2); assert.equal(first.indexPath, null);
const complete = await prepareNativePolicyValueDataset({ ...args('normal'), resume: true });
assert.equal(complete.status, 'PREPARED_NOT_TRAINED'); assert.equal(complete.completedRecords, 2);
const indexRaw = await readFile(complete.indexPath); assert.equal(sha(indexRaw), complete.indexSha256);
const index = JSON.parse(indexRaw);
assert.equal(index.records.length, 2);
assert.equal(index.split_audit.shared_genesis_cross_split_states, 1);
assert.equal(index.split_audit.shared_genesis_cross_split_units, 2);
assert.equal(index.split_audit.validation_units, 3);
assert.equal(index.split_audit.shared_genesis_validation_units, 1);
assert.equal(index.split_audit.shared_genesis_validation_fraction, 1 / 3);
assert.deepEqual(index.records.map(row => row.unit_count), [2,3]);
assert.equal(index.test_only, true);

// Complete unindexed tail is requalified; zero budget cannot adopt it.
await assert.rejects(prepareNativePolicyValueDataset({ ...args('orphan'), faultAfterUnit: true }), /Injected interruption/);
const zero = await prepareNativePolicyValueDataset({ ...args('orphan'), resume: true, maxNewUnits: 0 });
assert.equal(zero.completedRecords, 0); assert.equal(zero.status, 'YIELDED');
const adopt = await prepareNativePolicyValueDataset({ ...args('orphan'), resume: true });
assert.equal(adopt.completedRecords, 1); assert.equal(adopt.newRecords, 1);
assert.equal((await prepareNativePolicyValueDataset({ ...args('orphan'), resume: true })).status, 'PREPARED_NOT_TRAINED');

// Half-written temporary tail is isolated and retried, never treated as a record.
await assert.rejects(prepareNativePolicyValueDataset({ ...args('partial'), faultAfterTemp: true }), /incomplete temporary/);
const resumed = await prepareNativePolicyValueDataset({ ...args('partial'), resume: true });
assert.equal(resumed.completedRecords, 1);
assert.ok((await readdir(resolve(work, 'partial/quarantine'))).length > 0);

// An existing STOP is respected and cannot be bypassed by resume.
await mkdir(resolve(work, 'stopped'));
assert.equal((await prepareNativePolicyValueDataset({ ...args('stopped'), maxNewUnits: 0 })).status, 'YIELDED');
const stopRun = await prepareNativePolicyValueDataset({ ...args('stoprun'), maxNewUnits: 0 });
assert.equal(stopRun.status, 'YIELDED');
await writeFile(resolve(work, 'stoprun/STOP'), '');
const stopped = await prepareNativePolicyValueDataset({ ...args('stoprun'), resume: true });
assert.equal(stopped.status, 'STOPPED'); assert.equal(stopped.completedRecords, 0);

// Legacy supervisor can precreate its root. Resume before the first completed
// checkpoint is safe only without this component's committed evidence.
const hostedRoot = resolve(work, 'hosted'); await mkdir(hostedRoot);
await writeFile(resolve(hostedRoot, 'supervisor-state.json'), '{"host":"metadata"}');
await writeFile(resolve(hostedRoot, 'supervisor-state.json.123.tmp'), 'host-in-flight');
await writeFile(resolve(hostedRoot, 'controller.json.123.tmp'), 'controller-in-flight');
await writeFile(resolve(hostedRoot, 'prepare-checkpoint.json.00000000-0000-4000-8000-000000000000.tmp'), '{');
await writeFile(resolve(hostedRoot, 'STOP'), '');
const hosted = await prepareNativePolicyValueDataset({ ...args('hosted'), resume: true, maxNewUnits: 0 });
assert.equal(hosted.status, 'STOPPED'); assert.equal(hosted.completedRecords, 0);
assert.equal(await readFile(resolve(hostedRoot, 'STOP'), 'utf8'), '');
assert.equal(await readFile(resolve(hostedRoot, 'supervisor-state.json.123.tmp'), 'utf8'), 'host-in-flight');
assert.equal(await readFile(resolve(hostedRoot, 'controller.json.123.tmp'), 'utf8'), 'controller-in-flight');
assert.equal((await readdir(resolve(hostedRoot, 'quarantine'))).length, 1);
for (const evidence of ['progress.json', 'prepare-progress.json', 'prepared-index.json', 'native-pv-checkpoint.json', 'candidate.json']) {
  const name = `missingcp_${evidence.replace(/[^a-z]/g, '_')}`, root = resolve(work, name);
  await mkdir(root); await writeFile(resolve(root, evidence), '{}');
  await assert.rejects(prepareNativePolicyValueDataset({ ...args(name), resume: true }), /Missing checkpoint|Prepared index/);
  assert.equal(await readFile(resolve(root, evidence), 'utf8'), '{}');
}
const occupied = resolve(work, 'missingcp_prepared'); await mkdir(occupied); await mkdir(resolve(occupied, 'prepared'));
await writeFile(resolve(occupied, 'prepared/00000000.json'), '{}');
await assert.rejects(prepareNativePolicyValueDataset({ ...args('missingcp_prepared'), resume: true }), /Missing checkpoint/);

// Corruption and non-prefix evidence are preserved and rejected.
await prepareNativePolicyValueDataset(args('corruptcp'));
const corruptCpPath = resolve(work, 'corruptcp/prepare-checkpoint.json');
const corruptCp = JSON.parse(await readFile(corruptCpPath)); corruptCp.completed[0].id = 'tampered';
await writeFile(corruptCpPath, json(corruptCp));
await assert.rejects(prepareNativePolicyValueDataset({ ...args('corruptcp'), resume: true }), /integrity/);
await prepareNativePolicyValueDataset({ ...args('gap'), maxNewUnits: 0 });
await writeFile(resolve(work, 'gap/prepared/00000001.json'), '{}');
await assert.rejects(prepareNativePolicyValueDataset({ ...args('gap'), resume: true }), /out-of-order/);
await assert.rejects(prepareNativePolicyValueDataset({ ...args('badorphan'), faultAfterUnit: true }), /Injected interruption/);
await writeFile(resolve(work, 'badorphan/prepared/00000000.json'), '{}');
await assert.rejects(prepareNativePolicyValueDataset({ ...args('badorphan'), resume: true }), /orphan fails/);
await prepareNativePolicyValueDataset(args('earlyindex'));
await writeFile(resolve(work, 'earlyindex/prepared-index.json'), '{}');
await assert.rejects(prepareNativePolicyValueDataset({ ...args('earlyindex'), resume: true }), /before all records/);

// Source drift and manifest/cross-split violations fail closed.
await writeFile(resolve(data, 'a.json'), Buffer.from('corrupt'));
await assert.rejects(prepareNativePolicyValueDataset({ ...args('normal'), resume: true }), /Trajectory byte hash mismatch/);
await writeFile(resolve(data, 'a.json'), rawA);
await link(resolve(data, 'a.json'), resolve(data, 'hardlink.json'));
await assert.rejects(prepareNativePolicyValueDataset({ ...args('normal'), resume: true }), /physical file/);
await unlink(resolve(data, 'hardlink.json'));
const leak = structuredClone(manifest); leak.shared_initial_states = [];
const leakHash = await putManifest(leak);
await assert.rejects(prepareNativePolicyValueDataset({ ...args('leak'), expectedManifestSha256: leakHash }), /Cross-split state/);
const wrongGroup = structuredClone(manifest); wrongGroup.records[1].game_group = wrongGroup.records[0].game_group;
const groupHash = await putManifest(wrongGroup);
await assert.rejects(prepareNativePolicyValueDataset({ ...args('group'), expectedManifestSha256: groupHash }), /spans splits/);
const wrongSource = structuredClone(manifest); wrongSource.source_hashes[Object.keys(wrongSource.source_hashes)[0]] = 'f'.repeat(64);
const sourceHash = await putManifest(wrongSource);
await assert.rejects(prepareNativePolicyValueDataset({ ...args('source'), expectedManifestSha256: sourceHash }), /source closure/);
const sameSplit = structuredClone(manifest); sameSplit.shared_initial_states = [];
sameSplit.records = [sameSplit.records[0], { ...structuredClone(sameSplit.records[0]), id: 'repeat' }];
const repeatHash = await putManifest(sameSplit);
await prepareNativePolicyValueDataset({ ...args('repeat'), expectedManifestSha256: repeatHash });
const repeat = await prepareNativePolicyValueDataset({ ...args('repeat'), expectedManifestSha256: repeatHash, resume: true });
assert.equal(JSON.parse(await readFile(repeat.indexPath)).split_audit.same_split_duplicate_units, 2);
await putManifest(manifest);

// A separately frozen g5 immediate proof goes through the same pinned consumer.
const instant = trajectory([move('BLACK',[1,0]), pass('WHITE')]);
const proof = proveNativeTerminalRoots(instant.engine, { timeMs: 60000, clock: () => 0 });
assert.equal(proof.proof_kind, 'IMMEDIATE_NATURAL_WIN');
const instantBytes = json(instant.value), proofBytes = json(proof);
await writeFile(resolve(data, 'instant.json'), instantBytes); await writeFile(resolve(data, 'proof.json'), proofBytes);
const instantManifest = { ...manifest, shared_initial_states: [], records: [{ id: 'instant', split: 'train',
  game_group: 'instant_game', opening_group: 'instant_opening', kind: 'native_immediate_win_proof-v1',
  trajectory: { path: 'instant.json', sha256: sha(instantBytes) }, proof: { path: 'proof.json', sha256: sha(proofBytes) },
  states: [{ decision_index: instant.value.actions.length, source_state_sha256: instant.value.result.final_state_sha256,
    actor: instant.engine.currentPlayer }] }] };
const instantHash = await putManifest(instantManifest);
const immediate = await prepareNativePolicyValueDataset({ ...args('instant'), expectedManifestSha256: instantHash });
assert.equal(immediate.status, 'PREPARED_NOT_TRAINED');
assert.equal(JSON.parse(await readFile(immediate.indexPath)).records[0].unit_count, 1);
console.log(JSON.stringify({ status: 'PASS_NATIVE_POLICY_VALUE_PREPARATION_FIXTURES', fixture_root: work,
  scope: 'g5 local interruption and source-bound tests; not supervision, training, independent rules or product admission' }));
