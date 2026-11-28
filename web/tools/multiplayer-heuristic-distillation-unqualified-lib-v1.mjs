import assert from 'node:assert/strict';
import { readFile, realpath, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json, unseal, sha } from './multiplayer-data-lib.mjs';
export const FLAGS = Object.freeze({ teacherQualified:false, strengthVerified:false, productionPromoted:false, candidateOnly:true });
export const TIER = 'UNQUALIFIED_HEURISTIC_DISTILLATION_DEVELOPMENT';
export const PREFIX = 'lifeline-heuristic-distillation-unqualified';
export const RECOVERY_CHECKS=Object.freeze(['inherited-v3-original-bytes','exhaustive-fixed-whitelist','cost-id-and-observation-exclusions','heldout-invalid-json-never-read','heldout-hardlink-alias-rejected','action-checkpoint-recovery','immutable-cell-recovery','partial-write-quarantined','completed-rerun-preserves-bytes','checkpoint-corruption-rejected','configuration-drift-rejected','wrong-flags-rejected','duplicate-worker-rejected','pause-stop-before-proposal','expired-cell-has-no-label','independent-supervisor-worker-recovery','supervisor-kill-recovery','detached-launch-pause-resume-same-budget','duplicate-launch-no-stop','lost-transport-ack-fails-closed','expired-global-budget-rejected','union-inherited-new-provenance']);
export const implementationPaths=root=>['multiplayer-heuristic-distillation-unqualified-job-v1.mjs','multiplayer-heuristic-distillation-unqualified-lib-v1.mjs','multiplayer-heuristic-distillation-unqualified-launch-v1.mjs','multiplayer-fixed-teacher-v3.mjs','multiplayer-heuristic-value-v2.mjs','multiplayer-data-lib.mjs','multiplayer-late-data-lib.mjs','multiplayer-fixed-teacher-launch-v1.mjs','supervise-three-player-job.mjs','multiplayer-data-deadline-guard.mjs','watch-multiplayer-teacher-proposal-v1.mjs'].map(file=>resolve(root,'web/tools',file));
export const hashValue = value => sha(JSON.stringify(value));
export const hashFile = async path => sha(await readFile(path));
export const recordSchema = (kind, inherited = false) => inherited ? `lifeline-fixed-teacher-${kind}-record-v3` : `${PREFIX}-${kind}-record-v1`;
export function checkFlags(value) { for (const [key, expected] of Object.entries(FLAGS)) assert.equal(value[key], expected, `Unqualified boundary ${key}`); }
// Filesystem metadata may identify heldout aliases; their bytes are never read.
export async function makeReferenceGuard(dataRoot, manifest) {
  const paths = new Set(), physical = new Set();
  for (const row of manifest.episodes.filter(row => row.split === 'heldout')) {
    const path = await realpath(resolve(dataRoot, row.path)), info = await stat(path);
    paths.add(path.toLowerCase()); physical.add(`${info.dev}:${info.ino}`);
  }
  return async path => {
    const canonical = await realpath(path), info = await stat(canonical);
    assert(!paths.has(canonical.toLowerCase()) && !physical.has(`${info.dev}:${info.ino}`), 'Heldout reference or alias forbidden before file read');
    return canonical;
  };
}
export async function selectionInventory(config) {
  checkFlags(config); const dataRoot = resolve(config.dataRoot), manifestPath = resolve(dataRoot, 'manifest.json');
  const manifest = unseal(await json(manifestPath)); assert.equal(manifest.schema, 'lifeline-multiplayer-late-dataset-v1'); assert.equal(manifest.status, 'COMPLETE');
  const guard = await makeReferenceGuard(dataRoot, manifest), files = { [manifestPath]: await hashFile(manifestPath) };
  const read = async (path, sealed=true) => { path = await guard(resolve(path)); files[path] = await hashFile(path); const value=await json(path); return sealed?unseal(value):value; };
  const exclusionsPath = resolve(config.exclusionsPath), exclusions = await read(exclusionsPath);
  assert.equal(exclusions.schema, 'lifeline-teacher-cost-fit-exclusions-v1');
  if (!config.fixture) { assert.equal(exclusions.selections.length, 4); assert.equal(files[await guard(exclusionsPath)], config.expectedExclusionsSha256); }
  const blockedIds = new Set(exclusions.selections.map(row => row.sampleId)), blockedObservations = new Set(exclusions.selections.map(row => row.modelObservationHash));
  const selections = [], excluded = [];
  // Decide the whitelist from manifest metadata before opening an episode.
  const allowedEpisodes = manifest.episodes.filter(row => ['train','validation'].includes(row.split));
  for (const episodeRef of allowedEpisodes) {
    const path = resolve(dataRoot, episodeRef.path); assert.equal(await hashFile(await guard(path)), episodeRef.sha256);
    const episode = await read(path); assert.equal(episode.id, episodeRef.id); assert.equal(episode.split, episodeRef.split);
    for (const sample of episode.samples) {
      assert.equal(sample.split, episodeRef.split); assert.equal(sample.playerCount, episodeRef.playerCount);
      const row = { sampleId:sample.sampleId, split:sample.split, playerCount:sample.playerCount, ply:sample.ply, path,
        trajectoryId:episode.id, episodeSha256:episodeRef.sha256, sampleSha256:hashValue(sample), modelObservationHash:sample.modelObservationHash };
      assert(row.modelObservationHash && /^[a-zA-Z0-9_-]+$/.test(row.sampleId));
      if (blockedIds.has(row.sampleId) || blockedObservations.has(row.modelObservationHash)) excluded.push(row); else selections.push(row);
    }
  }
  selections.sort((a,b) => a.split.localeCompare(b.split) || a.playerCount-b.playerCount || a.trajectoryId.localeCompare(b.trajectoryId) || a.ply-b.ply || a.sampleId.localeCompare(b.sampleId));
  assert.equal(new Set(selections.map(row => row.sampleId)).size, selections.length);
  assert.equal(new Set(selections.map(row => row.modelObservationHash)).size, selections.length, 'Source canonical observation deduplication must hold');
  const trialRoot = resolve(config.trialRoot), trialProtocolPath = resolve(trialRoot,'protocol.json'), trialVerificationPath = resolve(trialRoot,'verification.json');
  const trial = await read(trialProtocolPath), proof = await read(trialVerificationPath), trialIdentity = hashValue(trial);
  assert.equal(trial.schema,'lifeline-fixed-teacher-protocol-v3'); assert.equal(Boolean(trial.config.fixture), Boolean(config.fixture));
  assert.equal(proof.schema,'lifeline-fixed-teacher-verification-v3'); assert.equal(proof.identity,trialIdentity);
  assert.equal(proof.status,config.fixture?'COMPLETE_FIXED_TEACHER_V3_RECOVERY_FIXTURE':'COMPLETE_FIXED_TEACHER_V3_JOB');
  if(!config.fixture){assert.equal(trial.selections.length,16);assert.equal(proof.completeComparisons,16);assert.equal(proof.eligibleLabels,16);}
  const inherited = [];
  for(const selected of trial.selections){
    const sampleRef=selections.find(row=>row.sampleId===selected.sampleId);assert(sampleRef,'Inherited trial state excluded or missing from exhaustive whitelist');
    assert.equal(sampleRef.sampleSha256,selected.sampleSha256);assert.equal(sampleRef.path,selected.path);
    const refs=proof.artifactRefs.filter(ref=>ref.path.startsWith(`units/${sampleRef.sampleId}/`));
    const refsByName=new Map();for(const ref of refs){const path=resolve(trialRoot,ref.path);await guard(path);assert.equal(await hashFile(path),ref.sha256);files[path]=ref.sha256;refsByName.set(ref.path.split('/').at(-1),{path,sha256:ref.sha256});}
    const proposalRef=refsByName.get('proposal.json'),labelRef=refsByName.get('label.json');assert(proposalRef&&labelRef);
    const proposal=await read(proposalRef.path),label=await read(labelRef.path);assert.equal(proposal.identity,trialIdentity);assert.equal(label.identity,trialIdentity);
    assert.equal(proposal.schema,recordSchema('proposal',true));assert.equal(label.schema,recordSchema('label',true));assert(label.label.complete&&label.label.eligible);
    const cellRefs=[],budgetRefs=[];
    for(let ci=0;ci<proposal.proposal.candidates.length;ci++)for(const horizon of trial.config.horizons)for(const response of trial.config.responses){
      const stem=`candidate-${ci}-h${horizon}-${response}`,cellRef=refsByName.get(`${stem}.json`),budgetRef=refsByName.get(`${stem}.budget.json`);assert(cellRef&&budgetRef);cellRefs.push(cellRef);budgetRefs.push(budgetRef);
    }
    inherited.push({sampleRef,origin:{kind:'inherited-v3-trial',protocolRef:{path:trialProtocolPath,sha256:await hashFile(trialProtocolPath),identity:trialIdentity},
      verificationRef:{path:trialVerificationPath,sha256:await hashFile(trialVerificationPath)},proposalRef,labelRef,cellRefs,budgetRefs},status:'complete-eligible',fitEligible:true});
  }
  const originalSelectionPath=resolve(config.originalSelectionPath),originalSelection=await read(originalSelectionPath);
  assert.equal(originalSelection.schema,'lifeline-teacher-trial-and-qualification-selection-v1');
  assert.deepEqual(originalSelection.trial.map(row=>row.sampleId).sort(),inherited.map(row=>row.sampleRef.sampleId).sort());
  if(!config.fixture)assert.equal(await hashFile(originalSelectionPath),config.expectedOriginalSelectionSha256);
  const canonicalAuditPath=resolve(config.canonicalAuditPath),canonical=await read(canonicalAuditPath,false);
  if(!config.fixture){assert.equal(canonical.status,'PASS_LATE_DATA_CANONICAL_REPLAY_AND_DISJOINT_INPUTS');assert.equal(canonical.manifestSha256,await hashFile(manifestPath));assert.equal(canonical.identity,manifest.identity);assert.equal(await hashFile(canonicalAuditPath),config.expectedCanonicalAuditSha256);}
  const qualificationFailureRefs=[];
  for(const ref of config.qualificationFailureRefs??[]){const path=resolve(ref.path);await guard(path);assert.equal(await hashFile(path),ref.sha256);files[path]=ref.sha256;qualificationFailureRefs.push({path,sha256:ref.sha256,sealed:ref.sealed!==false});}
  if(config.sharedContractRef){const path=resolve(config.sharedContractRef.path);await guard(path);assert.equal(await hashFile(path),config.sharedContractRef.sha256);files[path]=config.sharedContractRef.sha256;}
  if(!config.fixture)assert(qualificationFailureRefs.length>=3,'Bind original qualification failure, append STOP and partial audit');
  return {schema:`${PREFIX}-selection-v1`,...FLAGS,evidenceTier:TIER,fixture:Boolean(config.fixture),sourceLateDatasetIdentity:manifest.identity,
    dataRoot,sourceManifestRef:{path:manifestPath,sha256:await hashFile(manifestPath)},canonicalAuditRef:{path:canonicalAuditPath,sha256:await hashFile(canonicalAuditPath)},
    selectionRef:{path:originalSelectionPath,sha256:await hashFile(originalSelectionPath)},costExclusionsRef:{path:exclusionsPath,sha256:await hashFile(exclusionsPath)},trialProtocolRef:{path:trialProtocolPath,sha256:await hashFile(trialProtocolPath),identity:trialIdentity},
    trialVerificationRef:{path:trialVerificationPath,sha256:await hashFile(trialVerificationPath)},qualificationFailureRefs,selections,excluded,inherited,
    newSelections:selections.filter(row=>!inherited.some(entry=>entry.sampleRef.sampleId===row.sampleId)),files,heldoutBodiesRead:0,
    boundary:'Exhaustive original train/validation whitelist after permanent cost ID/observation exclusions. No outcomes or heldout bodies used to select members.'};
}
export async function unionManifest({root,protocol,identity,teacherFactory,runtime}){
  const inventory=protocol.inventory,source=unseal(await json(inventory.sourceManifestRef.path)),guard=await makeReferenceGuard(protocol.dataRoot,source);
  const sourceHashes={...protocol.files,...protocol.implementations};
  const read=async ref=>{await guard(ref.path);assert.equal(await hashFile(ref.path),ref.sha256);sourceHashes[ref.path]=ref.sha256;return unseal(await json(ref.path));};
  const entries=[],teacherIdentitiesByPlayerCount={};
  for(const sampleRef of inventory.selections){
    const inherited=inventory.inherited.find(entry=>entry.sampleRef.sampleId===sampleRef.sampleId);let entry;
    if(inherited)entry=structuredClone(inherited);
    else{
      const path=resolve(root,'units',sampleRef.sampleId),ref=async name=>({path:resolve(path,name),sha256:await hashFile(resolve(path,name))});
      const proposalRef=await ref('proposal.json'),proposalRecord=await read(proposalRef),cellRefs=[],budgetRefs=[];
      for(let ci=0;ci<proposalRecord.proposal.candidates.length;ci++)for(const horizon of protocol.config.horizons)for(const response of protocol.config.responses){
        const stem=`candidate-${ci}-h${horizon}-${response}`;cellRefs.push(await ref(`${stem}.json`));budgetRefs.push(await ref(`${stem}.budget.json`));
      }
      const rawLabel=await json(resolve(path,'label.json'),true),labelRef=rawLabel?await ref('label.json'):null;
      entry={sampleRef,origin:{kind:'new-unqualified-v1',protocolRef:{path:resolve(root,'protocol.json'),sha256:await hashFile(resolve(root,'protocol.json')),identity},proposalRef,labelRef,cellRefs,budgetRefs},status:'incomplete',fitEligible:false};
    }
    const isInherited=entry.origin.kind==='inherited-v3-trial',expectedIdentity=entry.origin.protocolRef.identity;
    const sourceProtocol=await read(entry.origin.protocolRef);assert.equal(hashValue(sourceProtocol),expectedIdentity);
    const proposalRecord=await read(entry.origin.proposalRef);assert.equal(proposalRecord.schema,recordSchema('proposal',isInherited));assert.equal(proposalRecord.identity,expectedIdentity);
    const proposal=proposalRecord.proposal;
    await guard(sampleRef.path);assert.equal(await hashFile(sampleRef.path),sampleRef.episodeSha256);sourceHashes[sampleRef.path]=sampleRef.episodeSha256;
    const episode=unseal(await json(sampleRef.path)),sample=episode.samples.find(row=>row.sampleId===sampleRef.sampleId);assert(sample);assert.equal(hashValue(sample),sampleRef.sampleSha256);
    const teacher=await teacherFactory(sample);assert.equal(proposal.teacherIdentity,teacher.identity);
    assert.equal(proposal.sourceIdentity,hashValue(sample.state));assert.equal(proposal.leafContractIdentity,protocol.leafContractIdentity);
    assert.equal(proposal.proposalStrategyIdentity,protocol.proposalStrategyIdentity);
    const prior=teacherIdentitiesByPlayerCount[sampleRef.playerCount];if(prior)assert.equal(prior,teacher.identity);teacherIdentitiesByPlayerCount[sampleRef.playerCount]=teacher.identity;
    const expectedCells=proposal.candidates.length*protocol.config.horizons.length*protocol.config.responses.length;
    assert.equal(entry.origin.cellRefs.length,expectedCells);assert.equal(entry.origin.budgetRefs.length,expectedCells);
    const cells=[],seen=new Set();let exhausted=0;
    for(let i=0;i<expectedCells;i++){
      const row=await read(entry.origin.cellRefs[i]),budget=await read(entry.origin.budgetRefs[i]);
      assert.equal(row.schema,recordSchema('cell',isInherited));assert.equal(row.identity,expectedIdentity);assert.equal(row.leafContractIdentity,protocol.leafContractIdentity);
      assert.equal(budget.schema,isInherited?'lifeline-fixed-teacher-cell-absolute-budget-v3':`${PREFIX}-cell-absolute-budget-v1`);
      assert.equal(budget.identity,expectedIdentity);assert.equal(budget.noResumeBudgetExtension,true);assert.equal(row.cellBudgetSha256,entry.origin.budgetRefs[i].sha256);
      assert.equal(budget.timeMs,sourceProtocol.config.cellTimeMs);assert.equal(budget.originalDeadlineEpochMs,budget.createdEpochMs+budget.timeMs);
      const payload=row.status==='COMPLETE'?row.cell:row;
      assert.equal(budget.cellIdentity,hashValue({teacher:teacher.identity,sourceIdentity:proposal.sourceIdentity,point:payload.point,response:payload.response,horizon:payload.horizon}));
      if(row.status==='COMPLETE'){
        const cell=row.cell;assert.equal(cell.teacherIdentity,teacher.identity);assert.equal(cell.sourceIdentity,proposal.sourceIdentity);
        assert(protocol.config.horizons.includes(cell.horizon)&&protocol.config.responses.includes(cell.response));
        const key=JSON.stringify([cell.point,cell.horizon,cell.response]);assert(!seen.has(key));seen.add(key);cells.push(cell);
      }else{assert.equal(row.status,'BUDGET_EXHAUSTED');exhausted++;}
    }
    if(exhausted){assert.equal(entry.origin.labelRef,null);entry.status='budget-exhausted';entry.fitEligible=false;}
    else{
      assert(entry.origin.labelRef);const wrapper=await read(entry.origin.labelRef);assert.equal(wrapper.schema,recordSchema('label',isInherited));assert.equal(wrapper.identity,expectedIdentity);
      const expected=teacher.assemble(proposal,cells,{horizons:protocol.config.horizons,responses:protocol.config.responses,temperature:protocol.config.temperature});
      assert.deepEqual(wrapper.label,expected);entry.status=expected.eligible?'complete-eligible':'complete-ineligible';entry.fitEligible=expected.eligible;
    }
    entries.push(entry);
  }
  const manifest={schema:`${PREFIX}-manifest-v1`,status:'COMPLETE',...FLAGS,evidenceTier:TIER,fixture:Boolean(protocol.config.fixture),
    sourceLateDatasetIdentity:inventory.sourceLateDatasetIdentity,sourceManifestRef:inventory.sourceManifestRef,canonicalAuditRef:inventory.canonicalAuditRef,
    selectionRef:inventory.selectionRef,exhaustiveSelectionRef:protocol.exhaustiveSelectionRef,costExclusionsRef:inventory.costExclusionsRef,trialProtocolRef:inventory.trialProtocolRef,trialVerificationRef:inventory.trialVerificationRef,
    protocolRef:{path:resolve(root,'protocol.json'),sha256:await hashFile(resolve(root,'protocol.json')),identity},teacherIdentitiesByPlayerCount,
    teacherCore:protocol.teacherCore,proposalStrategy:protocol.proposalStrategy,proposalStrategyIdentity:protocol.proposalStrategyIdentity,
    teacherLeafContractIdentity:protocol.leafContractIdentity,teacherLeafSettings:protocol.config.leafSettings,qualificationFailureRefs:inventory.qualificationFailureRefs,
    heldoutBodiesRead:0,entries,boundary:'Unqualified heuristic conditional-preference distillation only. Original qualification remains failed; no strength or production promotion.'};
  return{manifest,sourceHashes};
}
