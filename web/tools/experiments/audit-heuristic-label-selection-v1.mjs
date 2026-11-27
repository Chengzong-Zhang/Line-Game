// Independent file-only real selection audit. No teacher helper, search,
// training, source selection implementation or heldout body is imported/read.
import assert from 'node:assert/strict';
import { readFile, writeFile, realpath, stat } from 'node:fs/promises';
import { resolve, dirname, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const SELF=fileURLToPath(import.meta.url),[configName,outputName]=process.argv.slice(2);assert(configName&&outputName);
const configPath=resolve(configName),output=resolve(outputName),sha=x=>createHash('sha256').update(x).digest('hex');
const hash=async path=>sha(await readFile(path)),plain=async path=>JSON.parse(await readFile(path,'utf8'));
const unseal=raw=>{const{integrity,...body}=raw;assert.equal(integrity,sha(JSON.stringify(body)));return body;};
const flags=body=>{for(const[key,value]of Object.entries({teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true}))assert.equal(body[key],value);};
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
const child=(root,name)=>{const path=resolve(root,name),rel=relative(root,path);assert(rel&&!rel.startsWith('..')&&!isAbsolute(rel));return path;};
const config=await plain(configPath);flags(config);assert.equal(config.fixture,false);
assert.equal(await hash(configPath),'c6020bc7fa9e76b824abe0f3a9f7762019d0a426d0dec3278ec2f9c743513ab1');
assert.equal(config.schema,'lifeline-heuristic-distillation-unqualified-job-v1');assert.equal(config.mode,'labels');
const selectionPath=resolve(config.selectionPath);assert.equal(await hash(selectionPath),config.expectedSelectionSha256);
assert.equal(config.expectedSelectionSha256,'60fb3eca3fcd395bfb54a13bfe26aef29fde045915943b8691f634c8da63649d');
const selected=unseal(await plain(selectionPath));flags(selected);assert.equal(selected.fixture,false);assert.equal(selected.heldoutBodiesRead,0);
assert.equal(selected.schema,'lifeline-heuristic-distillation-unqualified-selection-v1');
const dataRoot=resolve(config.dataRoot),manifestPath=resolve(dataRoot,'manifest.json'),manifest=unseal(await plain(manifestPath));
assert.equal(manifest.status,'COMPLETE');assert.equal(selected.sourceManifestRef.path,manifestPath);assert.equal(selected.sourceManifestRef.sha256,await hash(manifestPath));assert.equal(selected.sourceLateDatasetIdentity,manifest.identity);
const heldoutPaths=new Set(),heldoutPhysical=new Set();for(const ref of manifest.episodes.filter(row=>row.split==='heldout')){
  const path=await realpath(child(dataRoot,ref.path)),info=await stat(path);heldoutPaths.add(path.toLowerCase());heldoutPhysical.add(`${info.dev}:${info.ino}`);}
const guard=async path=>{const real=await realpath(path),info=await stat(real);assert(!heldoutPaths.has(real.toLowerCase())&&!heldoutPhysical.has(`${info.dev}:${info.ino}`));return real;};
const readRef=async(ref,sealed=true)=>{const path=await guard(ref.path);assert.equal(await hash(path),ref.sha256);const value=await plain(path);return sealed?unseal(value):value;};
const exclusions=await readRef(selected.costExclusionsRef),original=await readRef(selected.selectionRef),canonical=await readRef(selected.canonicalAuditRef,false);
assert.equal(selected.costExclusionsRef.sha256,config.expectedExclusionsSha256);assert.equal(selected.selectionRef.sha256,config.expectedOriginalSelectionSha256);assert.equal(selected.canonicalAuditRef.sha256,config.expectedCanonicalAuditSha256);
assert.equal(canonical.status,'PASS_LATE_DATA_CANONICAL_REPLAY_AND_DISJOINT_INPUTS');assert.equal(canonical.identity,manifest.identity);assert.equal(canonical.manifestSha256,await hash(manifestPath));
assert.equal(canonical.verifierSha256,'4924a53da913f4ce0bd2af2a0768394c3b6bc4420bae9c3d98ab391426dfc120');
assert.equal(exclusions.selections.length,4);const excludedIds=new Set(exclusions.selections.map(row=>row.sampleId)),excludedObs=new Set(exclusions.selections.map(row=>row.modelObservationHash));
assert.equal(excludedIds.size,4);assert.equal(excludedObs.size,4);
const expected=[],excluded=[],counts={train:0,validation:0};let episodes=0;
for(const ref of manifest.episodes.filter(row=>['train','validation'].includes(row.split))){
  const path=child(dataRoot,ref.path),episode=await readRef({path,sha256:ref.sha256});assert.equal(episode.id,ref.id);assert.equal(episode.split,ref.split);assert.equal(episode.samples.length,ref.samples);episodes++;
  for(const sample of episode.samples){assert.equal(sample.split,ref.split);assert.equal(sample.trajectoryId,ref.id);assert.equal(sample.playerCount,ref.playerCount);
    const features=Array.isArray(sample.features[0])?sample.features:Array.from({length:sample.features.length/11},(_,i)=>sample.features.slice(i*11,i*11+11));
    const observation=sha(JSON.stringify(stable({features:features.map(row=>row.map(Math.fround)),relations:sample.relations.map(relation=>relation.map(row=>[...row].sort((a,b)=>a-b)))})));
    assert.equal(observation,sample.modelObservationHash);
    const row={sampleId:sample.sampleId,split:sample.split,playerCount:sample.playerCount,ply:sample.ply,path,trajectoryId:episode.id,episodeSha256:ref.sha256,sampleSha256:sha(JSON.stringify(sample)),modelObservationHash:observation};
    if(excludedIds.has(row.sampleId)||excludedObs.has(observation))excluded.push(row);else{expected.push(row);counts[row.split]++;}
  }
}
const ordered=rows=>[...rows].sort((a,b)=>a.sampleId.localeCompare(b.sampleId));
assert.deepEqual(ordered(selected.selections),ordered(expected));assert.deepEqual(ordered(selected.excluded),ordered(excluded));assert.equal(expected.length,109);assert.deepEqual(counts,{train:85,validation:24});assert.equal(excluded.length,4);
assert.equal(new Set(expected.map(row=>row.modelObservationHash)).size,109);assert.equal(new Set(expected.map(row=>row.sampleId)).size,109);
const trial=await readRef(selected.trialProtocolRef),proof=await readRef(selected.trialVerificationRef),trialIdentity=sha(JSON.stringify(trial));
assert.equal(selected.trialProtocolRef.identity,trialIdentity);assert.equal(proof.identity,trialIdentity);assert.equal(proof.status,'COMPLETE_FIXED_TEACHER_V3_JOB');assert.equal(proof.completeComparisons,16);assert.equal(proof.eligibleLabels,16);
assert.deepEqual(selected.inherited.map(row=>row.sampleRef.sampleId).sort(),original.trial.map(row=>row.sampleId).sort());
assert.deepEqual(ordered(selected.newSelections),ordered(expected.filter(row=>!selected.inherited.some(entry=>entry.sampleRef.sampleId===row.sampleId))));assert.equal(selected.newSelections.length,93);
const oldRefs=new Map(proof.artifactRefs.map(ref=>[child(dirname(selected.trialProtocolRef.path),ref.path),ref.sha256]));let inheritedArtifacts=0,inheritedCells=0;
for(const entry of selected.inherited){assert.deepEqual(entry.sampleRef,expected.find(row=>row.sampleId===entry.sampleRef.sampleId));assert.equal(entry.origin.kind,'inherited-v3-trial');assert.equal(entry.fitEligible,true);assert.equal(entry.status,'complete-eligible');
  assert.deepEqual(entry.origin.protocolRef,selected.trialProtocolRef);assert.deepEqual(entry.origin.verificationRef,selected.trialVerificationRef);
  for(const ref of[entry.origin.proposalRef,entry.origin.labelRef,...entry.origin.cellRefs,...entry.origin.budgetRefs]){assert.equal(oldRefs.get(resolve(ref.path)),ref.sha256);const row=await readRef(ref);assert.equal(row.identity,trialIdentity);inheritedArtifacts++;}
  inheritedCells+=entry.origin.cellRefs.length;
}
assert.equal(inheritedCells,296);
for(const key of['horizons','responses','temperature','minimaxNodes','leafSettings','cellTimeMs'])assert.deepEqual(config[key],trial.config[key]);
assert.deepEqual(config.horizons,[12,24]);assert.deepEqual(config.responses,['medium','simple']);assert.equal(config.temperature,.12);assert.equal(config.minimaxNodes,1200);assert.equal(config.cellTimeMs,30000);assert.equal(config.maxWallSeconds,7200);assert.equal(config.workerWallSeconds,60);
const provenance=[];for(const ref of selected.qualificationFailureRefs){const body=await readRef(ref,ref.sealed!==false);provenance.push({sha256:ref.sha256,schema:body.schema,status:body.status,qualificationPassed:body.qualificationGate?.passed??body.qualificationPassed??null});}
assert.equal(provenance[0].qualificationPassed,false);assert.equal(provenance[1].status,'STOPPED_PARTIAL_RUN_FIXED_NATURAL_TERMINAL_GATE_FALSE');assert.equal(provenance[2].qualificationPassed,false);
let inputFiles=0;for(const[path,expectedHash]of Object.entries(selected.files)){await guard(path);assert.equal(await hash(path),expectedHash);inputFiles++;}
const report={schema:'lifeline-heuristic-real-selection-independent-audit-v1',status:'PASS_REAL_FIXED_SELECTION_AND_INHERITED_PROVENANCE_ONLY',
  configRef:{path:configPath,sha256:await hash(configPath)},selectionRef:{path:selectionPath,sha256:await hash(selectionPath)},
  teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true,sourceDatasetIdentity:manifest.identity,
  developmentEpisodesRead:episodes,selected:109,splitCounts:counts,permanentCostExclusions:4,inheritedStates:16,newStates:93,
  inheritedCells,inheritedArtifactsMatchedToOriginalProof:inheritedArtifacts,inputFilesVerified:inputFiles,heldoutBodiesRead:0,
  originalFailureProvenance:provenance,unchangedTeacherSettings:true,prepareOrLaunchPerformed:false,
  auditorSha256:await hash(SELF),command:process.argv,
  limits:['Read-only file/hash/Float32 observation/selection/provenance audit. No strategy, new label, training or native continuation executed.',
    'This verifies the frozen real selection and cost exclusions only. Completion, independent real assembly, candidate fitting, strength and browser gates remain separate.']};
await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,selected:109,inherited:16,new:93,inputFiles,inheritedArtifacts}));
