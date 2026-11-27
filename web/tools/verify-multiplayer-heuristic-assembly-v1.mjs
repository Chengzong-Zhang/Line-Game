// Independent source-to-output audit. Does not import or call the assembler,
// teacher search/evaluation, training code, or the assembler's validators.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { jsHash, stableHash, sha, safePath, writeNew } from './multiplayer-conditional-io-v2.mjs';
import { LEAF_EVALUATION_CONTRACT, leafContractIdentity } from './multiplayer-fixed-teacher-v2.mjs';


const sorted = values => [...values].sort();
const ensureIds = (a,b) => assert.deepEqual(sorted(a.map(row=>row.sampleId)),sorted(b.map(row=>row.sampleId)));
const featureView = source => Array.isArray(source.features[0]) ? source.features : Array.from({length:source.features.length/11},(_,i)=>source.features.slice(i*11,i*11+11));
const observation = (features,relations) => stableHash({features:features.map(row=>row.map(Math.fround)),relations:relations.map(relation=>relation.map(row=>[...row].sort((a,b)=>a-b)))});

import { createHeuristicReader as createReader } from './multiplayer-heuristic-io-v1.mjs';
const FLAGS={teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true};
const flags=body=>{for(const[k,v]of Object.entries(FLAGS))assert.equal(body[k],v,`Invalid candidate flag ${k}`);};

export async function verifyHeuristicAssembly(root,reportPath){
  const reader=createReader(),manifestPath=resolve(root,'manifest.json'),manifest=await reader.readPath(manifestPath);flags(manifest);flags(manifest.identityBody);
  assert.equal(manifest.schema,'lifeline-heuristic-distillation-unqualified-dataset-v1');assert.equal(manifest.status,'ASSEMBLED_PENDING_INDEPENDENT_AUDIT');
  const fixture=manifest.fixture;assert.equal(typeof fixture,'boolean');assert.equal(manifest.identity,stableHash(manifest.identityBody));
  assert.equal(manifest.teacherVersion,3);assert.equal(manifest.identityBody.teacherVersion,3);assert.deepEqual(manifest.episodes,manifest.identityBody.episodes);assert.deepEqual(manifest.inputs,manifest.identityBody.inputs);
  const config=await reader.read(manifest.configRef,{sealed:false});assert.equal(config.schema,'lifeline-heuristic-distillation-unqualified-assembly-config-v1');assert.equal(config.fixture,fixture);
  assert.equal(manifest.configSha256,manifest.configRef.sha256);assert.deepEqual(config.inputs,manifest.inputs);
  assert.deepEqual(Object.keys(manifest.inputs).sort(),['labelManifest','labelVerification','lateManifest','canonicalAudit','selection','costExclusions','earlyManifest','earlyAudit','sacManifest','sacAudit'].sort());
  const input=name=>reader.read(manifest.inputs[name],{sealed:!['canonicalAudit','earlyAudit','sacAudit'].includes(name)});
  const late=await input('lateManifest'),early=await input('earlyManifest'),sac=await input('sacManifest');
  for(const[name,source]of[['lateManifest',late],['earlyManifest',early],['sacManifest',sac]]){
    assert.equal(source.status,'COMPLETE');assert.equal(new Set(source.episodes.map(row=>row.id)).size,source.episodes.length);
    reader.block(source.episodes.filter(row=>row.split==='heldout').map(row=>safePath(dirname(manifest.inputs[name].path),row.path)));}
  assert.equal(late.schema,'lifeline-multiplayer-late-dataset-v1');assert.equal(early.schema,'lifeline-multiplayer-dataset-v1');assert.equal(sac.schema,early.schema);
  const canonical=await input('canonicalAudit'),selection=await input('selection'),excluded=await input('costExclusions');
  assert.equal(canonical.status,fixture?'FIXTURE_ONLY_CANONICAL_INPUTS':'PASS_LATE_DATA_CANONICAL_REPLAY_AND_DISJOINT_INPUTS');assert.equal(canonical.identity,late.identity);assert.equal(canonical.manifestSha256,manifest.inputs.lateManifest.sha256);
  if(!fixture)assert.equal(canonical.verifierSha256,'4924a53da913f4ce0bd2af2a0768394c3b6bc4420bae9c3d98ab391426dfc120');
  assert.equal(excluded.schema,'lifeline-teacher-cost-fit-exclusions-v1');assert.equal(excluded.selections.length,4);
  const blockedIds=new Set(excluded.selections.map(row=>row.sampleId)),blockedObs=new Set(excluded.selections.map(row=>row.modelObservationHash));assert.equal(blockedIds.size,4);assert.equal(blockedObs.size,4);
  assert.equal(manifest.costExclusionsSha256,manifest.inputs.costExclusions.sha256);assert.equal(selection.schema,'lifeline-teacher-trial-and-qualification-selection-v1');assert.equal(selection.trial.length,16);
  const union=await input('labelManifest'),proof=await input('labelVerification');flags(union);flags(proof);
  assert.equal(union.schema,'lifeline-heuristic-distillation-unqualified-manifest-v1');assert.equal(union.fixture,fixture);
  assert.equal(proof.schema,'lifeline-heuristic-distillation-unqualified-verification-v1');assert.equal(proof.fixture,fixture);
  assert.equal(proof.status,fixture?'COMPLETE_UNQUALIFIED_HEURISTIC_LABELS_FIXTURE_V1':'COMPLETE_UNQUALIFIED_HEURISTIC_LABELS_V1');assert.equal(proof.complete,true);assert.equal(proof.heldoutBodiesRead,0);
  assert.equal(proof.verifierRole,'producer-completion-integrity-only');assert.equal(proof.independentAuditRequired,true);
  assert.deepEqual(proof.manifestRef,manifest.inputs.labelManifest);assert.equal(proof.manifestIdentity,jsHash(union));assert.equal(proof.identity,union.protocolRef.identity);
  assert.equal(union.sourceLateDatasetIdentity,late.identity);for(const[a,b]of[['sourceManifestRef','lateManifest'],['canonicalAuditRef','canonicalAudit'],['selectionRef','selection'],['costExclusionsRef','costExclusions']])assert.deepEqual(union[a],manifest.inputs[b]);
  assert.equal(proof.entryCount,union.entries.length);assert.equal(proof.selectionCount,union.entries.length);
  assert.equal(new Set(union.entries.map(row=>row.sampleRef.sampleId)).size,union.entries.length);
  const inherited=union.entries.filter(row=>row.origin.kind==='inherited-v3-trial');assert.equal(proof.inheritedEntries,inherited.length);assert.equal(proof.newEntries,union.entries.length-inherited.length);
  ensureIds(inherited.map(row=>row.sampleRef),selection.trial);assert.equal(inherited.length,16);
  const trial=await reader.read(union.trialProtocolRef),tp=await reader.read(union.trialVerificationRef),full=await reader.read(union.protocolRef);flags(full);
  assert.equal(full.schema,'lifeline-heuristic-distillation-unqualified-protocol-v1');assert.deepEqual(union.exhaustiveSelectionRef,full.exhaustiveSelectionRef);await reader.read(union.exhaustiveSelectionRef);
  assert.equal(jsHash(trial),union.trialProtocolRef.identity);assert.equal(jsHash(full),union.protocolRef.identity);assert.notEqual(jsHash(trial),jsHash(full));
  assert.equal(trial.schema,'lifeline-fixed-teacher-protocol-v3');assert.equal(tp.identity,jsHash(trial));assert.equal(tp.status,fixture?'COMPLETE_CONDITIONAL_ASSEMBLY_FIXTURE_LABELS':'COMPLETE_FIXED_TEACHER_V3_JOB');
  const originalArtifacts=new Map(tp.artifactRefs.map(ref=>[safePath(dirname(union.trialProtocolRef.path),ref.path),ref.sha256]));
  for(const entry of inherited){for(const ref of[entry.origin.proposalRef,entry.origin.labelRef,...entry.origin.cellRefs,...entry.origin.budgetRefs])assert.equal(originalArtifacts.get(resolve(ref.path)),ref.sha256,'Inherited byte identity differs from trial completion proof');
    if(entry.origin.verificationRef)assert.deepEqual(entry.origin.verificationRef,union.trialVerificationRef);}
  assert.equal(union.teacherLeafContractIdentity,leafContractIdentity);assert.equal(union.proposalStrategyIdentity,jsHash(union.proposalStrategy));assert.equal(union.proposalStrategy.maxCandidates,8);
  for(const doc of[trial,full]){assert.deepEqual(doc.teacherCore,union.teacherCore);assert.deepEqual(doc.proposalStrategy,union.proposalStrategy);
    for(const key of['horizons','responses','temperature','minimaxNodes','leafSettings'])assert.deepEqual(doc.config[key],trial.config[key]);}
  assert.deepEqual(full.frozen,trial.frozen,'Frozen teacher runtime/model drift');
  assert.deepEqual(full.config.horizons,[12,24]);assert.deepEqual(full.config.responses,['medium','simple']);assert.equal(full.config.minimaxNodes,1200);assert.equal(full.config.temperature,0.12);assert.deepEqual(union.teacherLeafSettings,full.config.leafSettings);
  assert(Array.isArray(union.qualificationFailureRefs)&&union.qualificationFailureRefs.length>=2);for(const ref of union.qualificationFailureRefs)await reader.read(ref,{sealed:ref.sealed!==false});
  assert(!reader.forbidden.has(resolve(union.teacherCore.path).toLowerCase()));await reader.readBytes(union.teacherCore);reader.files[resolve(union.teacherCore.path)]=union.teacherCore.sha256;
  for(const[path,expected]of Object.entries(proof.sourceHashes)){assert(!reader.forbidden.has(resolve(path).toLowerCase()));await reader.readBytes({path,sha256:expected});}
  const unionVerifierPath=fileURLToPath(new URL('./multiplayer-heuristic-distillation-unqualified-job-v1.mjs',import.meta.url));
  if(!fixture)assert.equal(proof.verifierSha256,sha(await readFile(unionVerifierPath)),'Unrecognized union verifier');
  assert.equal(proof.sourceHashes[fixture?fileURLToPath(new URL('./verify-multiplayer-heuristic-assembly-fixture-v1.mjs',import.meta.url)):unionVerifierPath],proof.verifierSha256,'Union proof verifier path binding');
  const teacherIdentitiesByPlayerCount=union.teacherIdentitiesByPlayerCount;for(const p of[3,4,5,6])assert(/^[a-f0-9]{64}$/.test(teacherIdentitiesByPlayerCount[p]));
  const expectedBindings={sourceLateDatasetIdentity:late.identity,labelManifestIdentity:jsHash(union),trialTeacherProtocolIdentity:jsHash(trial),fullLabelProtocolIdentity:jsHash(full),teacherIdentitiesByPlayerCount,
    teacherCore:union.teacherCore,proposalStrategy:union.proposalStrategy,teacherLeafContractIdentity:leafContractIdentity,teacherLeafSettings:union.teacherLeafSettings,qualificationFailureRefs:union.qualificationFailureRefs};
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
        const unionEntry=union.entries.find(row=>row.sampleRef.sampleId===sampleId);assert(unionEntry);const selected=unionEntry.sampleRef,origin=unionEntry.origin;
        for(const[key,value]of Object.entries({sampleId,split:ref.split,playerCount:source.playerCount,ply:source.ply,path:sourcePath,episodeSha256:ref.sha256,sampleSha256:jsHash(source),modelObservationHash:obs}))assert.deepEqual(selected[key],value);
        if(selected.trajectoryId!==undefined)assert.equal(selected.trajectoryId,ref.id);
        const inheritedOrigin=origin.kind==='inherited-v3-trial';assert(inheritedOrigin||origin.kind==='new-unqualified-v1');
        assert.deepEqual(origin.protocolRef,inheritedOrigin?union.trialProtocolRef:union.protocolRef);
        const prefix=inheritedOrigin?'lifeline-fixed-teacher':'lifeline-heuristic-distillation-unqualified',suffix=inheritedOrigin?'v3':'v1',parent=origin.protocolRef.identity;
        const proposalRecord=await reader.read(origin.proposalRef),proposal=proposalRecord.proposal;
        assert.equal(proposalRecord.schema,`${prefix}-proposal-record-${suffix}`);assert.equal(proposalRecord.identity,parent);assert.equal(proposalRecord.leafContractIdentity,leafContractIdentity);
        assert.equal(proposal.schema,'lifeline-fixed-candidate-proposals-v3');assert.equal(proposal.sourceIdentity,jsHash(source.state));assert.equal(proposal.teacherIdentity,teacherIdentitiesByPlayerCount[source.playerCount]);
        assert.equal(proposal.proposalStrategyIdentity,union.proposalStrategyIdentity);assert.deepEqual(proposal.legal,[...source.legal].sort((a,b)=>a-b));assert.deepEqual(proposal.validPositions,source.validPositions);
        assert(proposal.candidates.length>0&&proposal.candidates.length<=8);assert.equal(new Set(proposal.candidates.map(row=>JSON.stringify(row.point))).size,proposal.candidates.length);
        const budgets=new Map();for(const ref of origin.budgetRefs){const budget=await reader.read(ref);assert(!budgets.has(ref.sha256));budgets.set(ref.sha256,budget);
          assert.equal(budget.schema,`${prefix}-cell-absolute-budget-${suffix}`);assert.equal(budget.identity,parent);assert.equal(budget.noResumeBudgetExtension,true);assert(budget.timeMs>0);assert.equal(budget.originalDeadlineEpochMs,budget.createdEpochMs+budget.timeMs);}
        const cells=[];for(const cellRef of origin.cellRefs){const result=await reader.read(cellRef);assert.equal(result.schema,`${prefix}-cell-record-${suffix}`);assert.equal(result.identity,parent);assert.equal(result.leafContractIdentity,leafContractIdentity);
          assert(budgets.has(result.cellBudgetSha256));assert(['COMPLETE','BUDGET_EXHAUSTED'].includes(result.status));if(result.status==='COMPLETE')assert.equal(budgets.get(result.cellBudgetSha256).cellIdentity,result.cell.cellIdentity);cells.push(result);}
        assert.equal(cells.length,proposal.candidates.length*4);
        if(cells.some(row=>row.status==='BUDGET_EXHAUSTED')){assert.equal(unionEntry.status,'budget-exhausted');assert.equal(unionEntry.fitEligible,false);assert.equal(origin.labelRef,null);assert(!outputRows.has(sampleId));omissions.push({group,sampleId,reason:'budget-exhausted'});continue;}
        labelRef=origin.labelRef;const record=await reader.read(labelRef);assert.equal(record.schema,`${prefix}-label-record-${suffix}`);assert.equal(record.identity,parent);assert.equal(record.leafContractIdentity,leafContractIdentity);assert.equal(record.calibrationOnly,false);label=record.label;
        assert.equal(label.ranked.length,proposal.candidates.length);
        for(const candidate of proposal.candidates){const compared=cells.map(row=>row.cell).filter(row=>JSON.stringify(row.point)===JSON.stringify(candidate.point));assert.equal(compared.length,4);
          assert.deepEqual(compared.map(row=>`${row.horizon}:${row.response}`).sort(),['12:medium','12:simple','24:medium','24:simple']);
          let score=0,margin=0;for(const cell of compared){assert.equal(cell.complete,true);assert.equal(cell.teacherIdentity,proposal.teacherIdentity);assert.equal(cell.sourceIdentity,proposal.sourceIdentity);assert.equal(cell.leafContractIdentity,leafContractIdentity);
            assert.equal(cell.cellIdentity,jsHash({teacher:proposal.teacherIdentity,sourceIdentity:proposal.sourceIdentity,point:candidate.point,response:cell.response,horizon:cell.horizon}));assert(cell.terminal||cell.continuedPlies===cell.horizon);
            assert(['heuristic-nonterminal','native-terminal-share'].includes(cell.scoreKind));score+=cell.score;margin+=cell.margin;}
          const rank=label.ranked.find(row=>JSON.stringify(row.point)===JSON.stringify(candidate.point));assert(rank);assert.equal(rank.actionIndex,candidate.actionIndex);assert.equal(rank.score,score/4);assert.equal(rank.margin,margin/4);}
        assert.equal(unionEntry.fitEligible,label.eligible);assert.equal(unionEntry.status,label.eligible?'complete-eligible':'complete-ineligible');
        assert.equal(label.schema,'lifeline-fixed-candidate-label-v3');assert.equal(label.complete,true);assert.equal(label.teacherIdentity,teacherIdentitiesByPlayerCount[source.playerCount]);assert.equal(label.leafContractIdentity,leafContractIdentity);
        assert.equal(label.proposalStrategyIdentity,jsHash(trial.proposalStrategy),'Proposal strategy identity mismatch');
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
  assert.equal(observed,outputRows.size);ensureIds(union.entries.map(row=>row.sampleRef),sourceLateIds);
  assert.deepEqual(manifest.identityBody.omissions,omissions);assert.deepEqual(manifest.identityBody.buckets,buckets);
  for(const[hash,split]of lateObservations){assert.equal(allObservations.get(hash).size,1);assert(allObservations.get(hash).has(split));}
  for(const p of[3,4,5,6])for(const split of['train','validation']){for(const phase of['early','late'])assert(buckets[`late/${p}/${phase}/${split}`]>0);assert(buckets[`early/${p}/replay/${split}`]>0);}assert(buckets['sac/2/replay/train']>0);
  for(const[path,expected]of Object.entries(manifest.inputFiles)){assert(!reader.forbidden.has(resolve(path).toLowerCase()));await reader.readBytes({path,sha256:expected});}
  for(const[path,expected]of Object.entries(manifest.sourceHashes))await reader.readBytes({path,sha256:expected});

  const report={schema:'lifeline-heuristic-distillation-unqualified-assembly-audit-v1',status:fixture?'PASS_UNQUALIFIED_HEURISTIC_ASSEMBLY_FIXTURE_V1':'PASS_UNQUALIFIED_HEURISTIC_ASSEMBLY_V1',...FLAGS,fixture,
    datasetIdentity:manifest.identity,manifestSha256:sha(await readFile(manifestPath)),...expectedBindings,selectionSha256:manifest.inputs.selection.sha256,
    samples:observed,episodes:manifest.episodes.length,buckets,omissions,labelSelectionCount:union.entries.length,heldoutBodiesRead:0,files:reader.files,
    verifierSha256:sha(await readFile(fileURLToPath(import.meta.url))),ioSha256:sha(await readFile(new URL('./multiplayer-conditional-io-v2.mjs',import.meta.url))),
    limits:['Independent source/label/conditional-target/split/omission audit; no search or training is executed.','Unqualified heuristic labels and candidate only; no strength, browser latency or promotion claim.']};
  await writeNew(reportPath,report);return report;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){const[root,report]=process.argv.slice(2);assert(root&&report);
  verifyHeuristicAssembly(resolve(root),resolve(report)).then(result=>console.log(JSON.stringify({status:result.status,samples:result.samples,episodes:result.episodes}))).catch(error=>{console.error(error.stack);process.exitCode=78;});}
