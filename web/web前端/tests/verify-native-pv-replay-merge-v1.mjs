import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { convertNativeArenaMixed } from '../../tools/native-mixed-dataset-from-arena-v2.mjs';
import { mergeNativePvReplay } from '../../tools/merge-native-pv-replay-v1.mjs';
import { prepareNativePolicyValueDataset } from '../../tools/prepare-native-policy-value-data-v1.mjs';
const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../../..'),sha=x=>createHash('sha256').update(x).digest('hex');
const digest=x=>sha(JSON.stringify(x)),bytes=x=>Buffer.from(JSON.stringify(x)+'\n');
const result=spawnSync(process.execPath,[resolve(repo,'web/web前端/tests/verify-native-mixed-dataset-v2.mjs')],
 {cwd:repo,encoding:'utf8',timeout:60000});assert.equal(result.status,0,result.stderr);
const fixture=JSON.parse(result.stdout.trim()),work=fixture.fixture_root,first=resolve(work,'mixed'),firstManifest=resolve(first,'manifest.json');
// A second synthetic sealed checkpoint changes declared source identity. This
// tests namespacing and copy mechanics, not independent provenance or games.
const input2=resolve(work,'second-input');await mkdir(input2);
const configRaw=await readFile(resolve(work,'config.json')),cp=JSON.parse(await readFile(resolve(work,'checkpoint.json')));
const {integrity,...body}=cp;body.identity='e'.repeat(64);
const summary=JSON.parse(await readFile(resolve(work,'summary.json')));summary.identity=body.identity;
await writeFile(resolve(input2,'config.json'),configRaw);await writeFile(resolve(input2,'checkpoint.json'),bytes({...body,integrity:digest(body)}));
await writeFile(resolve(input2,'summary.json'),bytes(summary));
const second=await convertNativeArenaMixed({configPath:resolve(input2,'config.json'),checkpointPath:resolve(input2,'checkpoint.json'),
 splitMapPath:resolve(work,'split.json'),outputRoot:resolve(work,'mixed-second')});
const batches=[{id:'batch_a',manifestPath:firstManifest,sha256:sha(await readFile(firstManifest))},
 {id:'batch_b',manifestPath:second.manifest,sha256:sha(await readFile(second.manifest))}];
const merged=await mergeNativePvReplay({batches,maxBatches:2,maxGames:5,outputRoot:resolve(work,'replay')});
assert.equal(merged.games,5);const manifest=JSON.parse(await readFile(merged.manifest));
assert.equal(manifest.lineage.games_seen,8);assert.equal(manifest.lineage.games_retained,5);
assert.equal(new Set(manifest.records.map(r=>r.id)).size,manifest.records.length);
assert.equal(new Set(manifest.records.map(r=>r.game_group)).size,5);
for(const r of manifest.records){
 assert.match(r.trajectory.path,/^batches\/batch_[ab]\//);assert.equal(sha(await readFile(resolve(merged.output_root,r.trajectory.path))),r.trajectory.sha256);
 assert.equal((await stat(resolve(merged.output_root,r.trajectory.path))).nlink,1);
 if(r.search)assert.equal(sha(await readFile(resolve(merged.output_root,r.search.path))),r.search.sha256);
}
const prepared=await prepareNativePolicyValueDataset({datasetRoot:merged.output_root,manifestPath:merged.manifest,
 expectedManifestSha256:merged.manifest_sha256,runRoot:resolve(work,'replay-prepared'),resume:false,
 deadlineEpochMs:Date.now()+600000,maxNewUnits:100});assert.equal(prepared.status,'PREPARED_NOT_TRAINED');
await assert.rejects(mergeNativePvReplay({batches:[batches[0],{...batches[0],id:'same_again'}],maxBatches:2,maxGames:8,
 outputRoot:resolve(work,'bad-duplicate')}),/Duplicate physical game/);
const bad=JSON.parse(await readFile(second.manifest)),group=bad.records[0].opening_group;
for(const row of bad.records.filter(r=>r.opening_group===group))row.split='validation';
bad.lineage.first_action_groups[group].split='validation';
const badPath=resolve(second.output_root,'wrong-split-manifest.json'),badRaw=bytes(bad);await writeFile(badPath,badRaw);
await assert.rejects(mergeNativePvReplay({batches:[batches[0],{id:'bad_split',manifestPath:badPath,sha256:sha(badRaw)}],
 maxBatches:2,maxGames:8,outputRoot:resolve(work,'bad-split')}),/spans splits|Cross-split/);
const drift=structuredClone(batches);drift[1].sha256='0'.repeat(64);
await assert.rejects(mergeNativePvReplay({batches:drift,maxBatches:2,maxGames:8,outputRoot:resolve(work,'bad-hash')}),/manifest hash/);
console.log(JSON.stringify({status:'PASS_NATIVE_REPLAY_MERGE_FIXTURE',fixture_root:work,games:merged.games,
 scope:'synthetic g5 native replay and dataset preparation only; no model inference, search or training'}));
