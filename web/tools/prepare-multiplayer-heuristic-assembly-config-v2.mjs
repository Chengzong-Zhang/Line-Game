// Prepare explicit real refs after the producer's complete union exists.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReader, sha } from './multiplayer-conditional-io-v2.mjs';
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),reader=createReader();
const option=name=>{const index=process.argv.indexOf(name);assert(index>=0&&process.argv[index+1],`Expected ${name}`);return resolve(process.argv[index+1]);};
const unionPath=option('--label-manifest'),proofPath=option('--label-verification'),output=option('--output');
const ref=async path=>({path:resolve(path),sha256:sha(await readFile(path))});
const union=await reader.readPath(unionPath),proof=await reader.readPath(proofPath);
assert.equal(union.schema,'lifeline-heuristic-distillation-unqualified-manifest-v2');assert.equal(union.fixture,false);
assert.equal(proof.status,'COMPLETE_UNQUALIFIED_HEURISTIC_LABELS_V2');assert.equal(proof.complete,true);
assert.equal(proof.heldoutBodiesRead,0);assert.equal(proof.selectionCount,109);
for(const value of[union,proof])for(const[key,expected]of Object.entries({teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true}))assert.equal(value[key],expected);
const inputs={labelManifest:await ref(unionPath),labelVerification:await ref(proofPath),
  lateManifest:union.sourceManifestRef,canonicalAudit:union.canonicalAuditRef,selection:union.selectionRef,costExclusions:union.costExclusionsRef,
  earlyManifest:await ref(resolve(ROOT,'local_artifacts/multiplayer-20261022/data-v2/manifest.json')),
  earlyAudit:await ref(resolve(ROOT,'docs/verification/multiplayer-20261022/frozen-live-replay-audit-v2.json')),
  sacManifest:await ref(resolve(ROOT,'local_artifacts/multiplayer-20261022/data-sac-overlay-v1/manifest.json')),
  sacAudit:await ref(resolve(ROOT,'docs/verification/multiplayer-20261022/sac-overlay-independent.json'))};
assert.deepEqual(proof.manifestRef,inputs.labelManifest);
for(const value of Object.values(inputs))assert(value&&value.sha256===sha(await readFile(value.path)));
const earlyAudit=await reader.read(inputs.earlyAudit,{sealed:false}),sacAudit=await reader.read(inputs.sacAudit,{sealed:false});
assert.equal(earlyAudit.status,'PASS_FROZEN_LIVE_RULES_AND_TERMINAL_LABELS_V2');assert.equal(earlyAudit.manifestSha256,inputs.earlyManifest.sha256);
assert.equal(sacAudit.status,'PASS_SAC_OVERLAY_INDEPENDENT_CURRENT_SOURCE');
assert.equal(sacAudit.baseManifestSha256,inputs.earlyManifest.sha256);assert.equal(sacAudit.overlayManifestSha256,inputs.sacManifest.sha256);
await mkdir(dirname(output),{recursive:true});
await writeFile(output,JSON.stringify({schema:'lifeline-heuristic-distillation-unqualified-assembly-config-v2',fixture:false,inputs},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:'PREPARED_REAL_UNQUALIFIED_ASSEMBLY_CONFIG_V2',output,sha256:sha(await readFile(output))}));
