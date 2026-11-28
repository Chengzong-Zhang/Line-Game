// Independent source-to-output audit. Does not import or call the assembler,
// teacher search/evaluation, training code, or the assembler's validators.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createReader, jsHash, stableHash, sha, safePath, writeNew } from './multiplayer-conditional-io-v2.mjs';
import { LEAF_EVALUATION_CONTRACT, leafContractIdentity } from './multiplayer-fixed-teacher-v2.mjs';
import { auditQualificationAppend } from './verify-multiplayer-conditional-append-v1.mjs';

const sorted = values => [...values].sort();
const ensureIds = (a,b) => assert.deepEqual(sorted(a.map(row=>row.sampleId)),sorted(b.map(row=>row.sampleId)));
const featureView = source => Array.isArray(source.features[0]) ? source.features : Array.from({length:source.features.length/11},(_,i)=>source.features.slice(i*11,i*11+11));
const observation = (features,relations) => stableHash({features:features.map(row=>row.map(Math.fround)),relations:relations.map(relation=>relation.map(row=>[...row].sort((a,b)=>a-b)))});

export async function verifyConditionalAssembly(root,reportPath){
  const reader=createReader(),manifestPath=resolve(root,'manifest.json'),manifest=await reader.readPath(manifestPath);
  assert.equal(manifest.schema,'lifeline-multiplayer-conditional-dataset-v2');assert.equal(manifest.status,'ASSEMBLED_PENDING_INDEPENDENT_AUDIT');
  const fixture=manifest.fixture;assert.equal(typeof fixture,'boolean');assert.equal(manifest.identity,stableHash(manifest.identityBody));
  const version=manifest.teacherVersion;assert([2,3].includes(version));assert.equal(manifest.identityBody.teacherVersion,version);
  assert.deepEqual(manifest.episodes,manifest.identityBody.episodes);assert.deepEqual(manifest.inputs,manifest.identityBody.inputs);
  const config=await reader.read(manifest.configRef,{sealed:false});assert.equal(manifest.configSha256,manifest.configRef.sha256);
  assert.equal(config.schema,'lifeline-multiplayer-conditional-assembly-config-v2');assert.equal(config.fixture,fixture);assert.deepEqual(config.inputs,manifest.inputs);
  assert.equal(config.teacherVersion,version);
  const hasAppend=config.qualificationEvidence==='native-v3-append-v1';assert(!hasAppend||version===3);
  assert(config.qualificationEvidence===undefined||config.qualificationEvidence===`native-v${version}`||hasAppend);
  assert.equal(Object.hasOwn(manifest.inputs,'qualificationAppendProtocol'),hasAppend);assert.equal(Object.hasOwn(manifest.inputs,'qualificationAppendVerification'),hasAppend);
  const input=async name=>reader.read(manifest.inputs[name],{sealed:!['canonicalAudit','earlyAudit','sacAudit'].includes(name)});
  const late=await input('lateManifest'),early=await input('earlyManifest'),sac=await input('sacManifest');
  for(const[name,source]of[['lateManifest',late],['earlyManifest',early],['sacManifest',sac]]){
    assert.equal(source.status,'COMPLETE');assert.equal(new Set(source.episodes.map(row=>row.id)).size,source.episodes.length);
    reader.block(source.episodes.filter(row=>row.split==='heldout').map(row=>safePath(dirname(manifest.inputs[name].path),row.path)));
  }
  assert.equal(late.schema,'lifeline-multiplayer-late-dataset-v1');assert.equal(early.schema,'lifeline-multiplayer-dataset-v1');assert.equal(sac.schema,early.schema);
  const canonical=await input('canonicalAudit'),selection=await input('selection'),excluded=await input('costExclusions');
  assert.equal(canonical.status,fixture?'FIXTURE_ONLY_CANONICAL_INPUTS':'PASS_LATE_DATA_CANONICAL_REPLAY_AND_DISJOINT_INPUTS');
  assert.equal(canonical.identity,late.identity);assert.equal(canonical.manifestSha256,manifest.inputs.lateManifest.sha256);
  if(!fixture)assert.equal(canonical.verifierSha256,'4924a53da913f4ce0bd2af2a0768394c3b6bc4420bae9c3d98ab391426dfc120');
  assert.equal(excluded.schema,'lifeline-teacher-cost-fit-exclusions-v1');assert.equal(excluded.selections.length,4);
  const blockedIds=new Set(excluded.selections.map(row=>row.sampleId)),blockedObs=new Set(excluded.selections.map(row=>row.modelObservationHash));
  assert.equal(blockedIds.size,4);assert.equal(blockedObs.size,4);assert.equal(manifest.costExclusionsSha256,manifest.inputs.costExclusions.sha256);
  assert.equal(selection.schema,'lifeline-teacher-trial-and-qualification-selection-v1');assert.equal(selection.trial.length,16);assert.equal(selection.qualification.length,8);
  assert.equal(new Set(selection.trial.map(row=>row.sampleId)).size,16);assert.equal(new Set(selection.qualification.map(row=>row.sampleId)).size,8);
  assert(selection.trial.every(row=>row.split==='train'&&row.ply>=96&&!blockedIds.has(row.sampleId)&&!blockedObs.has(row.modelObservationHash)));
  const trial=await input('qualificationTeacherProtocol'),trialProof=await input('qualificationTeacherVerification');
  const qp=await input('qualificationProtocol'),qv=await input('qualificationVerification');
  assert.equal(trial.schema,`lifeline-fixed-teacher-protocol-v${version}`);assert.equal(trial.config.labelScope,'trial');assert.equal(trial.config.mode,'labels');
  assert(!trial.config.singleRoot);assert.equal(Boolean(trial.config.fixture),fixture);ensureIds(trial.selections,selection.trial);
  assert.equal(trial.selectionSha256,manifest.inputs.selection.sha256);assert.equal(trial.exclusionsSha256,manifest.inputs.costExclusions.sha256);
  assert(trial.teacherCore&&typeof trial.teacherCore.path==='string'&&/^[a-f0-9]{64}$/.test(trial.teacherCore.sha256));
  assert.equal(trial.implementations[trial.teacherCore.path],trial.teacherCore.sha256);
  assert(trial.proposalStrategy&&typeof trial.proposalStrategy.schema==='string'&&Number.isInteger(trial.proposalStrategy.maxCandidates)&&trial.proposalStrategy.maxCandidates>=4&&trial.proposalStrategy.maxCandidates<=8);
  assert(trial.proposalStrategy.schema.endsWith(`-v${version}`));assert.equal(trial.proposalStrategy.maxCandidates,version===3?8:4);
  assert.equal(trialProof.schema,`lifeline-fixed-teacher-verification-v${version}`);assert.equal(trialProof.identity,jsHash(trial));
  assert.equal(trialProof.status,fixture?'COMPLETE_CONDITIONAL_ASSEMBLY_FIXTURE_LABELS':`COMPLETE_FIXED_TEACHER_V${version}_JOB`);
  assert.equal(trialProof.evidenceTier,fixture?'ASSEMBLY-FIXTURE':'TRAIN-TRIAL-LABELS');
  assert.equal(trialProof.leafContractIdentity,leafContractIdentity);assert.equal(trialProof.mode,'labels');assert(trialProof.artifactRefs.length>0);
  if(version===3)for(const evidence of[trial,trialProof,qp,qv]){
    assert.equal(evidence.proposalStrategyIdentity,jsHash(trial.proposalStrategy),'Proposal strategy identity mismatch');
    assert.deepEqual(evidence.proposalStrategy,trial.proposalStrategy);assert.deepEqual(evidence.teacherCore,trial.teacherCore);}
  assert.equal(new Set(trialProof.artifactRefs.map(row=>row.path)).size,trialProof.artifactRefs.length);
  const trialRecords=new Map();for(const ref of trialProof.artifactRefs){
    const value=await reader.read({path:safePath(dirname(manifest.inputs.qualificationTeacherProtocol.path),ref.path),sha256:ref.sha256});
    trialRecords.set(ref.path,{value,sha256:ref.sha256});}
  assert.equal(qp.schema,`lifeline-teacher-qualification-protocol-v${version}`);assert.equal(qv.schema,`lifeline-teacher-qualification-verification-v${version}`);
  assert.equal(qv.status,fixture?'COMPLETE_CONDITIONAL_ASSEMBLY_FIXTURE_QUALIFICATION':'COMPLETE_48_QUALIFICATION_CONTINUATIONS_AND_NATIVE_REPLAY');
  assert.equal(qv.evidenceTier,fixture?'ASSEMBLY-FIXTURE':'TRAIN_DEVELOPMENT_QUALIFICATION');assert.equal(qv.identity,jsHash(qp));
  assert.equal(Boolean(qp.config.recoveryFixture),fixture);ensureIds(qp.selections,selection.qualification);ensureIds(qv.trialCoverage,selection.trial);
  assert(qp.selections.every(row=>{const selected=selection.qualification.find(item=>item.sampleId===row.sampleId);return row.playerCount===selected.playerCount&&row.sourceStateSha256===selected.sourceStateSha256;}));
  assert(qv.trialCoverage.every(row=>row.playerCount===selection.trial.find(selected=>selected.sampleId===row.sampleId).playerCount));
  assert.equal(qv.completed,48);assert.equal(qv.audited,48);
  for(const row of[qp,qv]){assert.equal(row.dataIdentity,late.identity);assert.equal(row.selectionSha256,manifest.inputs.selection.sha256);
    assert.equal(row.teacherProtocolIdentity,jsHash(trial));assert.equal(row.teacherLeafContractIdentity,leafContractIdentity);assert.deepEqual(row.teacherLeafSettings,trial.config.leafSettings);}
  const eligible=qv.trialCoverage.filter(row=>row.complete&&row.eligible&&!row.selectedPass);
  assert(eligible.length>=12);for(const count of[3,4,5,6])assert(eligible.filter(row=>row.playerCount===count).length>=2);
  assert(selection.qualification.every(row=>eligible.some(item=>item.sampleId===row.sampleId)));
  const forcedChoices=new Map();
  for(const fixed of selection.trial){
    const proposalEntry=trialRecords.get(`units/${fixed.sampleId}/proposal.json`);assert(proposalEntry,'Missing fixed trial proposal');
    const wrapper=proposalEntry.value,p=wrapper.proposal;
    assert.equal(wrapper.schema,`lifeline-fixed-teacher-proposal-record-v${version}`);assert.equal(wrapper.identity,jsHash(trial));assert.equal(wrapper.leafContractIdentity,leafContractIdentity);
    assert.equal(p.schema,`lifeline-fixed-candidate-proposals-v${version}`);assert.equal(p.sourceIdentity,fixed.sourceStateSha256);assert.equal(p.leafContractIdentity,leafContractIdentity);
    if(version===3){assert.equal(p.proposalStrategyIdentity,jsHash(trial.proposalStrategy),'Proposal strategy identity mismatch');assert.deepEqual(p.proposalStrategy,trial.proposalStrategy);}
    const labelEntry=trialRecords.get(`units/${fixed.sampleId}/label.json`),label=labelEntry?.value.label;
    if(labelEntry){const wrapper=labelEntry.value;assert.equal(wrapper.schema,`lifeline-fixed-teacher-label-record-v${version}`);
      assert.equal(wrapper.identity,jsHash(trial));assert.equal(wrapper.calibrationOnly,false);assert.equal(wrapper.leafContractIdentity,leafContractIdentity);
      assert.equal(label.schema,`lifeline-fixed-candidate-label-v${version}`);assert.equal(label.sourceIdentity,p.sourceIdentity);
      assert.equal(label.teacherIdentity,p.teacherIdentity);assert.equal(label.leafContractIdentity,leafContractIdentity);}
    if(version===3&&label)assert.equal(label.proposalStrategyIdentity,jsHash(trial.proposalStrategy),'Proposal strategy identity mismatch');
    const coverage=qv.trialCoverage.find(row=>row.sampleId===fixed.sampleId);
    assert.equal(coverage.complete,label?.complete??false);assert.equal(coverage.selectedPass,label?.selectedPass??null);
    assert.equal(coverage.eligible,Boolean(label?.complete&&label.eligible&&!label.selectedPass&&Array.isArray(label.selectedPoint)));
    const selected=qp.selections.find(row=>row.sampleId===fixed.sampleId);if(!selected)continue;
    assert(label?.eligible);assert.equal(selected.teacherLabelSha256,labelEntry.sha256);assert.equal(selected.proposalSha256,proposalEntry.sha256);
    assert.equal(selected.teacherIdentity,p.teacherIdentity);assert.equal(selected.actor,p.actor);
    const expected={teacher:label.selectedPoint};for(const[name,origin]of[['medium','medium-linear'],['gnn','gnn-v4-placement-argmax']]){
      const suggestion=p.suggestions.find(row=>row.origin===origin);assert(suggestion);expected[name]=suggestion.point;}
    assert.deepEqual(selected.firstChoices,expected,'Qualification first choice differs from fixed trial source');forcedChoices.set(selected.sampleId,expected);
  }
  const teacherIdentitiesByPlayerCount={};for(const count of[3,4,5,6]){
    const values=new Set(qp.selections.filter(row=>row.playerCount===count).map(row=>row.teacherIdentity));assert.equal(values.size,1);
    const identity=[...values][0];assert(/^[a-f0-9]{64}$/.test(identity));teacherIdentitiesByPlayerCount[count]=identity;}
  const units=selection.qualification.flatMap(row=>['medium','simple'].flatMap(response=>['teacher','medium','gnn'].map(variant=>({id:`${row.sampleId}--${response}--${variant}`,sampleId:row.sampleId,response,variant}))));
  assert.deepEqual(sorted(qp.units.map(row=>row.id)),sorted(units.map(row=>row.id)));
  assert.deepEqual(sorted(qv.resultRefs.map(row=>row.id)),sorted(units.map(row=>row.id)));assert.deepEqual(sorted(qv.auditRefs.map(row=>row.id)),sorted(units.map(row=>row.id)));
  let scores=new Map();const parentRows=new Map(),qroot=dirname(manifest.inputs.qualificationProtocol.path);
  for(const unit of units){
    const ref=qv.resultRefs.find(row=>row.id===unit.id),result=await reader.read({path:safePath(qroot,ref.path),sha256:ref.sha256});
    assert.equal(result.schema,`lifeline-teacher-qualification-unit-v${version}`);assert.equal(result.id,unit.id);assert.equal(result.identity,jsHash(qp));
    const selected=qp.selections.find(row=>row.sampleId===unit.sampleId),savedUnit=qp.units.find(row=>row.id===unit.id);
    const expectedUnit={id:unit.id,sampleId:unit.sampleId,playerCount:selected.playerCount,response:unit.response,variant:unit.variant,
      point:forcedChoices.get(unit.sampleId)[unit.variant],actor:selected.actor};assert.deepEqual(savedUnit,expectedUnit);
    for(const[name,value]of Object.entries(expectedUnit))assert.deepEqual(result[name],value);
    assert.equal(result.unitIdentity,jsHash({identity:jsHash(qp),unit:savedUnit}),'Qualification unit identity mismatch');assert.equal(result.sourceStateSha256,selected.sourceStateSha256);
    assert(Array.isArray(result.actions)&&result.actions.length>0);const first=result.actions[0];
    assert.equal(first.actor,expectedUnit.actor);assert.deepEqual(first.point,expectedUnit.point);assert.equal(first.beforeHash,selected.sourceStateSha256,'Qualification initial state mismatch');
    assert.equal(result.continuedPlies,result.actions.length-1);
    if(hasAppend&&result.truncated){assert.equal(result.terminal,false);assert.equal(result.finalState.gameOver,false);assert.equal(result.outcome,null);}
    else{assert.equal(result.terminal,true);assert.equal(result.truncated,false);assert.equal(result.finalState.gameOver,true);
      const value=result.outcome?.actorShare;assert(Number.isFinite(value)&&value>=0&&value<=1);assert.equal(result.outcome.shares[result.actor],value);scores.set(unit.id,value);}
    const a=qv.auditRefs.find(row=>row.id===unit.id),proof=await reader.read({path:safePath(qroot,a.path),sha256:a.sha256});
    assert.equal(proof.status,'PASS_NATIVE_QUALIFICATION_UNIT_REPLAY');assert.equal(proof.identity,jsHash(qp));assert.equal(proof.resultSha256,ref.sha256);
    parentRows.set(unit.id,{result,audit:proof,resultRef:{path:safePath(qroot,ref.path),sha256:ref.sha256},auditRef:{path:safePath(qroot,a.path),sha256:a.sha256}});
  }
  let acceptedQualification=jsHash(qp),finalQualification=qv;
  let qualificationProvenance={schema:'lifeline-conditional-qualification-provenance-v1',kind:`native-v${version}`,baseProtocolIdentity:acceptedQualification,
    baseVerificationSha256:manifest.inputs.qualificationVerification.sha256,acceptedProtocolIdentity:acceptedQualification};
  if(hasAppend){const appended=await auditQualificationAppend(reader,manifest.inputs,qp,qv,parentRows,fixture);
    acceptedQualification=appended.identity;finalQualification=appended.proof;scores=appended.scores;qualificationProvenance=appended.provenance;}
  assert.equal(finalQualification.qualificationGate.status,'PASS_DEVELOPMENT_TEACHER_QUALIFICATION');
  for(const name of['all48NaturalTerminals','allPairedComparisonsComplete','aboveMediumUnderEachResponse','aboveGnnUnderEachResponse'])assert.equal(finalQualification.qualificationGate.checks[name],true);
  for(const response of['medium','simple'])for(const opponent of['medium','gnn']){
    const difference=selection.qualification.reduce((sum,row)=>sum+scores.get(`${row.sampleId}--${response}--teacher`)-scores.get(`${row.sampleId}--${response}--${opponent}`),0)/8;
    assert(difference>0);const actual=finalQualification.qualificationGate.byResponse.find(row=>row.response===response);assert.equal(actual.completePairs,8);
    assert(Math.abs(difference-actual[opponent==='medium'?'teacherMinusMedium':'teacherMinusGnn'])<1e-12,'Final qualification paired margin mismatch');
  }
  const full=await input('fullLabelProtocol'),fv=await input('fullLabelVerification');
  assert.equal(full.schema,`lifeline-fixed-teacher-protocol-v${version}`);assert.equal(full.config.labelScope,'full');assert.equal(full.config.mode,'labels');
  assert(!full.config.singleRoot);assert.equal(Boolean(full.config.fixture),fixture);assert.equal(full.qualificationIdentity,acceptedQualification);
  if(hasAppend)assert.deepEqual(full.qualificationProvenance,qualificationProvenance,'Full labels must retain explicit append provenance');
  assert.equal(full.qualificationTeacherProtocolIdentity,jsHash(trial));assert.equal(full.sourceLateDatasetIdentity,late.identity);
  assert.equal(full.selectionSha256,manifest.inputs.selection.sha256);assert.equal(full.exclusionsSha256,manifest.inputs.costExclusions.sha256);
  assert.notEqual(jsHash(full),jsHash(trial));assert.equal(full.leafContractIdentity,leafContractIdentity);assert.equal(trial.leafContractIdentity,leafContractIdentity);
  assert.deepEqual(full.leafEvaluationContract,LEAF_EVALUATION_CONTRACT);assert.deepEqual(trial.leafEvaluationContract,LEAF_EVALUATION_CONTRACT);
  for(const key of['horizons','responses','temperature','minimaxNodes','leafSettings'])assert.deepEqual(full.config[key],trial.config[key]);
  assert.deepEqual(full.frozen,trial.frozen);assert.deepEqual(full.teacherCore,trial.teacherCore);assert.deepEqual(full.proposalStrategy,trial.proposalStrategy);
  assert.equal(full.implementations[full.teacherCore.path],full.teacherCore.sha256);for(const suffix of['multiplayer-heuristic-value-v2.mjs']){
    const key=Object.keys(trial.implementations).find(path=>path.endsWith(suffix));assert(key);assert.equal(full.implementations[key],trial.implementations[key]);}
  assert.equal(fv.schema,`lifeline-fixed-teacher-verification-v${version}`);assert.equal(fv.identity,jsHash(full));assert.equal(fv.mode,'labels');
  assert.equal(fv.status,fixture?'COMPLETE_CONDITIONAL_ASSEMBLY_FIXTURE_LABELS':`COMPLETE_FIXED_TEACHER_V${version}_JOB`);assert.equal(fv.evidenceTier,fixture?'ASSEMBLY-FIXTURE':'TRAIN-VALIDATION-FULL-LABELS');
  assert.equal(fv.leafContractIdentity,leafContractIdentity);assert.equal(fv.exhaustedCells,0);
  if(version===3)for(const evidence of[full,fv]){
    assert.equal(evidence.proposalStrategyIdentity,jsHash(trial.proposalStrategy),'Proposal strategy identity mismatch');
    assert.deepEqual(evidence.proposalStrategy,trial.proposalStrategy);assert.deepEqual(evidence.teacherCore,trial.teacherCore);}
  assert.equal(new Set(fv.artifactRefs.map(row=>row.path)).size,fv.artifactRefs.length);
  for(const ref of fv.artifactRefs)await reader.read({path:safePath(dirname(manifest.inputs.fullLabelProtocol.path),ref.path),sha256:ref.sha256});
  const expectedBindings={sourceLateDatasetIdentity:late.identity,qualificationTeacherProtocolIdentity:jsHash(trial),fullLabelProtocolIdentity:jsHash(full),qualificationIdentity:acceptedQualification,qualificationProvenance,teacherIdentitiesByPlayerCount,teacherCore:full.teacherCore,proposalStrategy:full.proposalStrategy,teacherLeafContractIdentity:leafContractIdentity,teacherLeafSettings:full.config.leafSettings};
  for(const[name,value]of Object.entries(expectedBindings)){assert.deepEqual(manifest[name],value);assert.deepEqual(manifest.identityBody[name],value);}
  assert.deepEqual(manifest.identityBody.sampler.cycle,['late','late','late','late','late','late','early','early','early','sac']);
  const earlyAudit=await input('earlyAudit'),sacAudit=await input('sacAudit');
  assert.equal(earlyAudit.status,fixture?'FIXTURE_ONLY_EARLY_REPLAY':'PASS_FROZEN_LIVE_RULES_AND_TERMINAL_LABELS_V2');assert.equal(earlyAudit.datasetIdentity,early.identity);
  assert.equal(earlyAudit.manifestSha256,manifest.inputs.earlyManifest.sha256,'Stale early native replay audit');
  assert.equal(sacAudit.status,fixture?'FIXTURE_ONLY_SAC_REPLAY':'PASS_SAC_OVERLAY_INDEPENDENT_CURRENT_SOURCE');assert.equal(sacAudit.baseManifestSha256,manifest.inputs.earlyManifest.sha256);
  assert.equal(sacAudit.overlayManifestSha256,manifest.inputs.sacManifest.sha256);assert.equal(sacAudit.datasetIdentity,sac.identity);assert.equal(sacAudit.allStatesMasksActionsBasicTargetsAndSplitsPreserved,true);
  const outputRows=new Map(),trajectorySplits=new Map(),buckets={},lateObservations=new Map(),allObservations=new Map();let observed=0;
  for(const ref of manifest.episodes){
    assert(['train','validation'].includes(ref.split));const episode=await reader.read({path:safePath(root,ref.path),sha256:ref.sha256});
    assert.equal(episode.id,ref.id);assert.equal(episode.split,ref.split);assert.equal(episode.samples.length,ref.samples);assert.equal(episode.sourceGroup,ref.sourceGroup);
    const key=`${episode.sourceDatasetIdentity}/${episode.sourceTrajectoryId}`;assert(!trajectorySplits.has(key),'Trajectory split or duplicate episode');trajectorySplits.set(key,episode.split);
    for(const row of episode.samples){
      assert(!outputRows.has(row.sampleId));assert(!blockedIds.has(row.sampleId));assert(!blockedObs.has(row.modelObservationHash));
      assert.equal(row.sourceGroup,episode.sourceGroup);assert.equal(row.sourceRef.episodeId,episode.sourceTrajectoryId);
      assert.equal(row.modelObservationHash,observation(row.features,row.relations));
      const n=row.features.length;assert(n&&row.features.every(r=>r.length===11&&r.every(Number.isFinite)));
      assert(row.legal.length&&new Set(row.legal).size===row.legal.length&&row.legal.every(i=>Number.isInteger(i)&&i>=0&&i<n));
      assert(row.relations.length===3&&row.relations.every(relation=>relation.length===n&&relation.every(neighbors=>new Set(neighbors).size===neighbors.length&&neighbors.every(i=>Number.isInteger(i)&&i>=0&&i<n))));
      assert(Number.isInteger(row.gridSize)&&row.gridSize>=5&&row.gridSize<=15);assert(row.sourceGroup==='sac'?row.playerCount===2:[3,4,5,6].includes(row.playerCount));
      if(row.sourceGroup==='late'){assert.equal(row.gridSize,15);assert(Number.isInteger(row.ply)&&([32,64].includes(row.ply)||row.ply>=96));lateObservations.set(row.modelObservationHash,episode.split);}
      const old=allObservations.get(row.modelObservationHash)??new Set();old.add(episode.split);allObservations.set(row.modelObservationHash,old);
      const phase=row.sourceGroup==='late'?(row.ply>=96?'late':'early'):'replay',bucket=`${row.sourceGroup}/${row.playerCount}/${phase}/${episode.split}`;buckets[bucket]=(buckets[bucket]??0)+1;
      outputRows.set(row.sampleId,{row,episode});
    }
  }
  const sourceLateIds=[],omissions=[];
  for(const[group,name,sourceManifest]of[['late','lateManifest',late],['early','earlyManifest',early],['sac','sacManifest',sac]])for(const ref of sourceManifest.episodes){
    if(ref.split==='heldout'||(group==='early'&&![3,4,5,6].includes(ref.playerCount))||(group==='sac'&&ref.playerCount!==2))continue;
    assert(['train','validation'].includes(ref.split));const sourcePath=safePath(dirname(manifest.inputs[name].path),ref.path),episode=await reader.read({path:sourcePath,sha256:ref.sha256});
    assert.equal(episode.id,ref.id);assert.equal(episode.split,ref.split);assert.equal(episode.samples.length,ref.samples);
    for(let ordinal=0;ordinal<episode.samples.length;ordinal++){
      const source=episode.samples[ordinal],sampleId=source.sampleId??`${group}-${episode.id}-sample-${ordinal}`,features=featureView(source),obs=observation(features,source.relations);
      if(blockedIds.has(sampleId)||blockedObs.has(obs)){assert(!outputRows.has(sampleId));omissions.push({group,sampleId,reason:'permanent-cost-exclusion'});continue;}
      let label=null,labelRef=null;if(group==='late'){
        assert.equal(source.split,ref.split);assert.equal(source.trajectoryId,ref.id);assert.equal(source.modelObservationHash,obs);sourceLateIds.push(source);
        const selected=full.selections.find(row=>row.sampleId===sampleId);assert(selected);assert.equal(selected.sampleSha256,jsHash(source));assert.equal(resolve(selected.path),sourcePath);assert.equal(selected.split,ref.split);
        const path=`units/${sampleId}/label.json`,references=fv.artifactRefs.filter(row=>row.path===path);assert.equal(references.length,1);
        labelRef={path:safePath(dirname(manifest.inputs.fullLabelProtocol.path),path),sha256:references[0].sha256};const record=await reader.read(labelRef);
        assert.equal(record.schema,`lifeline-fixed-teacher-label-record-v${version}`);assert.equal(record.identity,jsHash(full));assert.equal(record.leafContractIdentity,leafContractIdentity);assert.equal(record.calibrationOnly,false);label=record.label;
        assert.equal(label.schema,`lifeline-fixed-candidate-label-v${version}`);assert.equal(label.complete,true);assert.equal(label.teacherIdentity,teacherIdentitiesByPlayerCount[source.playerCount]);assert.equal(label.leafContractIdentity,leafContractIdentity);
        if(version===3)assert.equal(label.proposalStrategyIdentity,jsHash(trial.proposalStrategy),'Proposal strategy identity mismatch');
        assert.equal(label.sourceIdentity,jsHash(source.state));assert.deepEqual(label.horizons,full.config.horizons);assert.deepEqual(label.responses,full.config.responses);assert.equal(label.temperature,full.config.temperature);
        assert.deepEqual(label.legal,[...source.legal].sort((a,b)=>a-b));
        assert(label.ranked.length>0&&label.ranked.length<=full.proposalStrategy.maxCandidates);assert(label.ranked.every(row=>Number.isFinite(row.score)&&row.score>=0&&row.score<=1&&Number.isFinite(row.margin)));
        const ranked=[...label.ranked].sort((a,b)=>b.score-a.score||b.margin-a.margin||(a.point===null?(b.point===null?0:1):b.point===null?-1:a.point[1]-b.point[1]||a.point[0]-b.point[0]));
        assert.deepEqual(label.ranked,ranked);assert.deepEqual(label.selectedPoint,ranked[0].point);assert.equal(label.selectedPass,ranked[0].point===null);
        const placements=ranked.filter(row=>row.point!==null);assert.equal(new Set(placements.map(row=>row.actionIndex)).size,placements.length);
        for(const row of placements){assert(source.legal.includes(row.actionIndex));assert.deepEqual(row.point,source.validPositions[row.actionIndex]);}
        assert.deepEqual(label.comparisonIndices,placements.map(row=>row.actionIndex).sort((a,b)=>a-b));assert.equal(label.eligible,!label.selectedPass&&placements.length>=2);
        if(!label.eligible){assert(label.selectedPass===true||label.comparisonIndices.length<2);assert.equal(label.conditionalTarget,null);assert(!outputRows.has(sampleId));omissions.push({group,sampleId,reason:label.ineligibleReason,labelSha256:labelRef.sha256});continue;}
        assert.equal(label.selectedPass,false);assert(Array.isArray(label.selectedPoint));assert(label.comparisonIndices.length>=2);
        assert.equal(new Set(label.comparisonIndices).size,label.comparisonIndices.length);assert(label.comparisonIndices.every(i=>Number.isInteger(i)&&source.legal.includes(i)));
        assert.deepEqual(label.comparisonMask,features.map((_,i)=>label.comparisonIndices.includes(i)));
        assert.equal(label.conditionalTarget.length,label.comparisonIndices.length);assert.deepEqual(sorted(label.conditionalTarget.map(row=>row.actionIndex)),sorted(label.comparisonIndices));
        assert(label.conditionalTarget.every(row=>Number.isFinite(row.probability)&&row.probability>=0));assert(Math.abs(label.conditionalTarget.reduce((sum,row)=>sum+row.probability,0)-1)<1e-10);
        const terms=placements.map(row=>Math.exp((row.score-placements[0].score)/label.temperature)),total=terms.reduce((sum,p)=>sum+p,0);
        placements.forEach((row,i)=>assert(Math.abs(label.conditionalTarget.find(target=>target.actionIndex===row.actionIndex).probability-terms[i]/total)<1e-12));
      }
      const entry=outputRows.get(sampleId);assert(entry,`Dropped eligible source sample ${sampleId}`);const{row,episode:out}=entry;observed++;
      assert.equal(out.split,ref.split);assert.equal(out.sourceTrajectoryId,ref.id);assert.equal(out.sourceDatasetIdentity,sourceManifest.identity);
      assert.equal(row.sourceGroup,group);assert.equal(row.playerCount,group==='late'?source.playerCount:episode.playerCount);assert.equal(row.gridSize,group==='late'?source.gridSize:episode.gridSize);
      assert.deepEqual(row.features,features);assert.deepEqual(row.relations,source.relations);assert.deepEqual(row.legal,source.legal);assert.equal(row.modelObservationHash,obs);
      assert.deepEqual(row.sourceRef,{manifestSha256:manifest.inputs[name].sha256,episodeId:ref.id,path:sourcePath,sha256:ref.sha256,ordinal,sampleSha256:jsHash(source),sourceStateSha256:jsHash(source.state)});
      if(group==='late'){assert.equal(row.ply,source.ply);assert.equal(row.teacherSourceIdentity,jsHash(source.state));assert.deepEqual(row.conditionalLabel,label);assert.deepEqual(row.labelRef,labelRef);assert(!Object.hasOwn(row,'target'));}
      else{assert.deepEqual(row.target,source.target);assert.equal(row.target.length,features.length);assert(row.target.every((p,i)=>Number.isFinite(p)&&p>=0&&(source.legal.includes(i)||p===0)));assert(Math.abs(row.target.reduce((sum,p)=>sum+p,0)-1)<1e-5);if(group==='sac')assert.equal(source.auxiliaryTeacher?.id,'sac-all-sizes-e2000');}
    }
  }
  assert.equal(observed,outputRows.size);ensureIds(full.selections,sourceLateIds);
  assert.deepEqual(manifest.identityBody.omissions,omissions);assert.deepEqual(manifest.identityBody.buckets,buckets);
  for(const[hash,split]of lateObservations){assert.equal(allObservations.get(hash).size,1);assert(allObservations.get(hash).has(split));}
  for(const p of[3,4,5,6])for(const split of['train','validation']){for(const phase of['early','late'])assert(buckets[`late/${p}/${phase}/${split}`]>0);assert(buckets[`early/${p}/replay/${split}`]>0);}assert(buckets['sac/2/replay/train']>0);
  for(const[path,expected]of Object.entries(manifest.inputFiles)){assert(!reader.forbidden.has(resolve(path).toLowerCase()));assert.equal(sha(await readFile(path)),expected);}
  for(const[path,expected]of Object.entries(manifest.sourceHashes))assert.equal(sha(await readFile(path)),expected,'Assembler source drift');
  // Include the independent helper in the existing audited-file chain so the
  // Python loader enforces its current bytes without changing that contract.
  const appendVerifierPath=fileURLToPath(new URL('./verify-multiplayer-conditional-append-v1.mjs',import.meta.url));
  const appendVerifierSha256=sha(await readFile(appendVerifierPath));reader.files[appendVerifierPath]=appendVerifierSha256;
  const report={schema:'lifeline-multiplayer-conditional-assembly-audit-v2',status:fixture?'PASS_CONDITIONAL_ASSEMBLY_FIXTURE_V2':'PASS_EXACT_CANONICAL_TEACHER_QUALIFIED_CONDITIONAL_ASSEMBLY_V2',fixture,
    datasetIdentity:manifest.identity,manifestSha256:sha(await readFile(manifestPath)),...expectedBindings,selectionSha256:manifest.inputs.selection.sha256,
    samples:observed,episodes:manifest.episodes.length,buckets,omissions,qualificationUnits:48,heldoutBodiesRead:0,files:reader.files,
    verifierSha256:sha(await readFile(fileURLToPath(import.meta.url))),ioSha256:sha(await readFile(new URL('./multiplayer-conditional-io-v2.mjs',import.meta.url))),
    appendVerifierSha256,
    limits:['Independent source/label/target/split audit; native qualification replay receipts are validated, not rerun.','No training, CUDA recovery, model promotion or independent heldout strength claim.']};
  await writeNew(reportPath,report);return report;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){const[root,report]=process.argv.slice(2);assert(root&&report);
  verifyConditionalAssembly(resolve(root),resolve(report)).then(result=>console.log(JSON.stringify({status:result.status,samples:result.samples,episodes:result.episodes})))
    .catch(error=>{console.error(error.stack);process.exitCode=78;});}
