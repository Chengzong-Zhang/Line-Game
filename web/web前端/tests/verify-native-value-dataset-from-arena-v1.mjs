import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { convertNativeArenaValues } from '../../tools/native-value-dataset-from-arena-v1.mjs';
import { prepareNativePolicyValueDataset } from '../../tools/prepare-native-policy-value-data-v1.mjs';

const sha = x => createHash('sha256').update(x).digest('hex'), digest = x => sha(JSON.stringify(x));
const bytes = x => Buffer.from(JSON.stringify(x) + '\n');
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const work = await mkdtemp(resolve(repo, 'working/tmp/native-arena-value-fixture-'));
const config = { schema: 'lifeline-baseline-arena-v4-protection', fixture: true,
  settings: { gridSize: 5, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
    rootMode: 'classic', protectionRule: 'duel-first-unprotected-v1', deferTerritoryUpdates: true },
  profiles: [{ strategy: 'fixture-a' }, { strategy: 'fixture-b' }],
  openings: [{ id:'one', actions:[{ actor:'BLACK', type:'move', point:[0,1] }] },
    { id:'two', actions:[{ actor:'BLACK', type:'move', point:[1,0] }] }],
  schedule: [{ id:'game_one', openingId:'one', blackProfileIndex:0, whiteProfileIndex:1 },
    { id:'game_two', openingId:'two', blackProfileIndex:1, whiteProfileIndex:0 }] };
function makeGame(plan) {
  const game = new GameEngine(config.settings); game._isReplayingBatch = true;
  const opening = config.openings.find(row => row.id === plan.openingId), steps = [];
  function apply(action) {
    assert.equal(game.currentPlayer, action.actor);
    const before = digest(serializeEngineState(game));
    const result = action.type === 'pass' ? game.skipTurn() : game.playMove(action.point);
    assert.equal(result.success, true);
    return { ...action, before, after: digest(serializeEngineState(game)) };
  }
  for (const action of opening.actions) steps.push(apply(action));
  const state = serializeEngineState(game);
  const proof = { id: opening.id, steps, state, stateHash: digest(state) };
  const actions = [];
  for (let i = 0; i < 2; i++) {
    const actor = game.currentPlayer;
    actions.push({ ...apply({ actor, type:'pass', point:null }),
      profileIndex: actor === 'BLACK' ? plan.blackProfileIndex : plan.whiteProfileIndex });
  }
  assert.equal(game.gameOver, true); game._updateTerritories();
  const area = Object.fromEntries(game.activePlayers.map(player => [player, game.cachedTerritories[player].area]));
  const max = Math.max(...Object.values(area)), leaders = game.activePlayers.filter(player => area[player] === max);
  return { id:plan.id, opening:proof, actions, result:{ status:'terminal', outcome:{ area, leaders } } };
}
const games = config.schedule.map(makeGame), body = { identity:'1'.repeat(64),
  units:games.reduce((n,g) => n + g.actions.length + 1,0), games };
const cp = { ...body, integrity:digest(body) };
const map = { schema:'lifeline-arena-opening-split-v1', splits:{ one:'train', two:'validation' } };
const configPath = resolve(work,'config.json'), checkpointPath = resolve(work,'checkpoint.json'), splitMapPath = resolve(work,'split.json');
await writeFile(configPath,bytes(config)); await writeFile(checkpointPath,bytes(cp)); await writeFile(splitMapPath,bytes(map));
const params = output => ({ configPath, checkpointPath, splitMapPath, outputRoot:resolve(work,output) });
const result = await convertNativeArenaValues(params('dataset'));
assert.equal(result.status,'FROZEN_DATA_NOT_TRAINED'); assert.equal(result.records,2);
assert.equal(result.decisions,6); assert.equal(result.shared_initial_states,1);
const manifestRaw = await readFile(result.manifest), manifest = JSON.parse(manifestRaw);
assert.equal(sha(manifestRaw), result.manifest_sha256); assert.equal(manifest.test_only,true);
assert.deepEqual(manifest.records.map(row => row.split),['train','validation']);
assert.equal(manifest.lineage.shared_genesis.units_by_split.train,1);
assert.equal(manifest.lineage.shared_genesis.units_by_split.validation,1);
for (const row of manifest.records) {
  const trajectory = JSON.parse(await readFile(resolve(result.output_root,row.trajectory.path)));
  assert.equal(row.kind,'native_terminal_value'); assert.equal(trajectory.result.kind,'natural_terminal');
  assert.equal(row.states.length,3); assert.equal(row.trajectory.sha256,sha(await readFile(resolve(result.output_root,row.trajectory.path))));
}
// The actual durable consumer must accept the generated g5 test-only manifest.
const prepared = await prepareNativePolicyValueDataset({ datasetRoot:result.output_root, manifestPath:result.manifest,
  expectedManifestSha256:result.manifest_sha256, runRoot:resolve(work,'prepared-run'), resume:false,
  deadlineEpochMs:Date.now() + 600000, maxNewUnits:2 });
assert.equal(prepared.status,'PREPARED_NOT_TRAINED');
assert.equal(JSON.parse(await readFile(prepared.indexPath)).split_audit.shared_genesis_cross_split_states,1);
const v6Path = resolve(work,'v6-config.json');
await writeFile(v6Path, bytes({ ...config, schema:'lifeline-baseline-arena-v6-native-pv' }));
assert.equal((await convertNativeArenaValues({ ...params('dataset-v6'), configPath:v6Path })).records,2);
await assert.rejects(convertNativeArenaValues(params('dataset')), /EEXIST/);
const incomplete = structuredClone(body); incomplete.games[0].result = { status:'truncated' };
await writeFile(checkpointPath,bytes({ ...incomplete, integrity:digest(incomplete) }));
await assert.rejects(convertNativeArenaValues(params('incomplete')), /not complete/);
await writeFile(checkpointPath,bytes(cp));
const corrupted = structuredClone(body); corrupted.games[0].actions[0].before = 'f'.repeat(64);
await writeFile(checkpointPath,bytes({ ...corrupted, integrity:digest(corrupted) }));
await assert.rejects(convertNativeArenaValues(params('corrupt')), /Invalid source action/);
await writeFile(checkpointPath,bytes(cp));
await writeFile(splitMapPath,bytes({ ...map, splits:{ one:'train', two:'train' } }));
await assert.rejects(convertNativeArenaValues(params('bad-split')), /Split map/);
console.log(JSON.stringify({ status:'PASS_NATIVE_ARENA_VALUE_DATASET_FIXTURE', fixture_root:work,
  scope:'g5 synthetic same-engine replay; no production data, fitting or independent rules' }));
