// Explicitly unqualified heuristic labels; never opens the qualified-v2 gate.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { jsHash, stableHash, sha, HEX, safePath, writeNew } from './multiplayer-conditional-io-v2.mjs';
import { leafContractIdentity } from './multiplayer-fixed-teacher-v3.mjs';
import { createHeuristicReader as createReader } from './multiplayer-heuristic-io-v1.mjs';
const FLAGS={teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true};
const BINDINGS=['sourceLateDatasetIdentity','labelManifestIdentity','trialTeacherProtocolIdentity','fullLabelProtocolIdentity',
  'teacherIdentitiesByPlayerCount','teacherCore','proposalStrategy','teacherLeafContractIdentity','teacherLeafSettings','qualificationFailureRefs'];
const requiredInputs=['labelManifest','labelVerification','lateManifest','canonicalAudit','selection','costExclusions','earlyManifest','earlyAudit','sacManifest','sacAudit'];
const unique=(rows,field)=>assert.equal(new Set(rows.map(row=>row[field])).size,rows.length,`Duplicate ${field}`);
const flags=value=>{for(const[key,wanted]of Object.entries(FLAGS))assert.equal(value[key],wanted,`Invalid candidate-only flag ${key}`);};
function tensors(sample) {
  const features = Array.isArray(sample.features[0]) ? sample.features.map(row => [...row])
    : Array.from({ length: sample.features.length / 11 }, (_, index) => sample.features.slice(index * 11, index * 11 + 11));
  const n = features.length, legal = [...sample.legal], relations = structuredClone(sample.relations);
  assert(n && features.every(row => row.length === 11 && row.every(Number.isFinite)));
  assert(legal.length && new Set(legal).size === legal.length && legal.every(index => Number.isInteger(index) && index >= 0 && index < n));
  assert(relations.length === 3 && relations.every(relation => relation.length === n && relation.every(neighbors =>
    new Set(neighbors).size === neighbors.length && neighbors.every(index => Number.isInteger(index) && index >= 0 && index < n))));
  const modelObservationHash = stableHash({ features: features.map(row => row.map(Math.fround)),
    relations: relations.map(relation => relation.map(neighbors => [...neighbors].sort((a, b) => a - b))) });
  return { features, relations, legal, modelObservationHash };
}

function conditional(label, sample, sourceIdentity, teacherIdentity, full, version) {
  assert.equal(label.schema, `lifeline-fixed-candidate-label-v${version}`);
  if(version===3)assert.equal(label.proposalStrategyIdentity,jsHash(full.proposalStrategy),'Proposal strategy identity mismatch');
  assert.equal(label.teacherIdentity, teacherIdentity); assert.equal(label.sourceIdentity, sourceIdentity);
  assert.equal(label.leafContractIdentity, leafContractIdentity); assert.equal(label.complete, true);
  assert.deepEqual(label.horizons, full.config.horizons); assert.deepEqual(label.responses, full.config.responses);
  assert.equal(label.temperature, full.config.temperature);
  assert.deepEqual(label.legal, [...sample.legal].sort((a, b) => a - b));
  assert(Array.isArray(label.ranked) && label.ranked.length > 0 && label.ranked.length <= full.proposalStrategy.maxCandidates);
  assert(label.ranked.every(row => Number.isFinite(row.score) && row.score >= 0 && row.score <= 1 && Number.isFinite(row.margin)));
  const coordinateOrder = (a,b) => a.point === null ? (b.point === null ? 0 : 1) : b.point === null ? -1 : a.point[1]-b.point[1] || a.point[0]-b.point[0];
  assert.deepEqual(label.ranked,[...label.ranked].sort((a,b)=>b.score-a.score||b.margin-a.margin||coordinateOrder(a,b)));
  assert.deepEqual(label.selectedPoint,label.ranked[0].point);assert.equal(label.selectedPass,label.ranked[0].point===null);
  const placements=label.ranked.filter(row=>row.point!==null);
  unique(placements,'actionIndex');assert(placements.every(row=>sample.legal.includes(row.actionIndex)));
  for(const row of placements)assert.deepEqual(row.point,sample.validPositions[row.actionIndex]);
  assert.deepEqual(label.comparisonIndices,placements.map(row=>row.actionIndex).sort((a,b)=>a-b));
  assert.equal(label.eligible,!label.selectedPass&&placements.length>=2);
  if (!label.eligible) {
    assert(label.selectedPass === true || label.comparisonIndices.length < 2);
    assert.equal(label.conditionalTarget, null); return false;
  }
  assert.equal(label.selectedPass, false); assert(Array.isArray(label.selectedPoint));
  const indices = label.comparisonIndices, targets = label.conditionalTarget;
  assert(indices.length >= 2 && new Set(indices).size === indices.length && indices.every(index => sample.legal.includes(index)));
  assert.deepEqual(label.comparisonMask, sample.features.map((_, i) => indices.includes(i)));
  assert.equal(targets.length, indices.length); unique(targets, 'actionIndex');
  assert.deepEqual(targets.map(row => row.actionIndex).sort((a,b) => a-b), [...indices].sort((a,b) => a-b));
  assert(targets.every(row => Number.isFinite(row.probability) && row.probability >= 0));
  assert(Math.abs(targets.reduce((sum,row) => sum+row.probability,0)-1) < 1e-10);
  const logits=placements.map(row=>Math.exp((row.score-placements[0].score)/label.temperature)),denominator=logits.reduce((sum,value)=>sum+value,0);
  for(let i=0;i<placements.length;i++)assert(Math.abs(targets.find(row=>row.actionIndex===placements[i].actionIndex).probability-logits[i]/denominator)<1e-12,
    'Conditional target disagrees with complete compared scores');
  return true;
}


export async function assembleHeuristic(configPath, output) {
  const rawConfig=await readFile(configPath),config=JSON.parse(rawConfig),fixture=config.fixture;
  assert.equal(config.schema,'lifeline-heuristic-distillation-unqualified-assembly-config-v1');assert.equal(typeof fixture,'boolean');
  assert.deepEqual(Object.keys(config.inputs).sort(),requiredInputs.sort());
  const reader=createReader(),input=name=>reader.read(config.inputs[name],{sealed:!['canonicalAudit','earlyAudit','sacAudit'].includes(name)});
  const late=await input('lateManifest'),early=await input('earlyManifest'),sac=await input('sacManifest');
  for(const[name,source]of[['lateManifest',late],['earlyManifest',early],['sacManifest',sac]]){
    assert.equal(source.status,'COMPLETE');unique(source.episodes,'id');
    reader.block(source.episodes.filter(row=>row.split==='heldout').map(row=>safePath(dirname(config.inputs[name].path),row.path)));
  }
  assert.equal(late.schema,'lifeline-multiplayer-late-dataset-v1');assert.equal(early.schema,'lifeline-multiplayer-dataset-v1');assert.equal(sac.schema,early.schema);
  const canonical=await input('canonicalAudit'),selection=await input('selection'),exclusions=await input('costExclusions');
  assert.equal(canonical.status,fixture?'FIXTURE_ONLY_CANONICAL_INPUTS':'PASS_LATE_DATA_CANONICAL_REPLAY_AND_DISJOINT_INPUTS');
  assert.equal(canonical.identity,late.identity);assert.equal(canonical.manifestSha256,config.inputs.lateManifest.sha256);
  if(!fixture)assert.equal(canonical.verifierSha256,'4924a53da913f4ce0bd2af2a0768394c3b6bc4420bae9c3d98ab391426dfc120');
  assert.equal(exclusions.schema,'lifeline-teacher-cost-fit-exclusions-v1');assert.equal(exclusions.selections.length,4);
  unique(exclusions.selections,'sampleId');unique(exclusions.selections,'modelObservationHash');
  const blockedIds=new Set(exclusions.selections.map(row=>row.sampleId)),blockedObs=new Set(exclusions.selections.map(row=>row.modelObservationHash));
  assert.equal(selection.schema,'lifeline-teacher-trial-and-qualification-selection-v1');assert.equal(selection.trial.length,16);unique(selection.trial,'sampleId');
  const union=await input('labelManifest'),proof=await input('labelVerification');flags(union);flags(proof);
  assert.equal(union.schema,'lifeline-heuristic-distillation-unqualified-manifest-v1');assert.equal(union.fixture,fixture);
  assert.equal(proof.schema,'lifeline-heuristic-distillation-unqualified-verification-v1');assert.equal(proof.fixture,fixture);
  assert.equal(proof.status,fixture?'COMPLETE_UNQUALIFIED_HEURISTIC_LABELS_FIXTURE_V1':'COMPLETE_UNQUALIFIED_HEURISTIC_LABELS_V1');
  assert.equal(proof.complete,true);assert.equal(proof.heldoutBodiesRead,0);
  assert.equal(proof.verifierRole,'producer-completion-integrity-only');assert.equal(proof.independentAuditRequired,true);
  assert.deepEqual(proof.manifestRef,config.inputs.labelManifest);assert.equal(proof.manifestIdentity,jsHash(union));
  assert.equal(proof.identity,union.protocolRef.identity);assert.equal(union.sourceLateDatasetIdentity,late.identity);
  for(const[a,b]of[['sourceManifestRef','lateManifest'],['canonicalAuditRef','canonicalAudit'],['selectionRef','selection'],['costExclusionsRef','costExclusions']])assert.deepEqual(union[a],config.inputs[b]);
  assert.equal(union.teacherLeafContractIdentity,leafContractIdentity);assert.equal(union.proposalStrategyIdentity,jsHash(union.proposalStrategy));
  assert.equal(union.proposalStrategy.maxCandidates,8);await reader.readBytes(union.teacherCore);
  reader.files[resolve(union.teacherCore.path)]=union.teacherCore.sha256;
  for(const[path,expected]of Object.entries(proof.sourceHashes)){assert(HEX.test(expected));assert(!reader.forbidden.has(resolve(path).toLowerCase()));
    await reader.readBytes({path,sha256:expected});}
  const unionVerifierPath=fileURLToPath(new URL('./multiplayer-heuristic-distillation-unqualified-job-v1.mjs',import.meta.url));
  if(!fixture)assert.equal(proof.verifierSha256,sha(await readFile(unionVerifierPath)),'Unrecognized union verifier');
  assert.equal(proof.sourceHashes[fixture?fileURLToPath(new URL('./verify-multiplayer-heuristic-assembly-fixture-v1.mjs',import.meta.url)):unionVerifierPath],proof.verifierSha256,'Union proof verifier path binding');
  const trial=await reader.read(union.trialProtocolRef),trialProof=await reader.read(union.trialVerificationRef),full=await reader.read(union.protocolRef);
  assert.equal(jsHash(trial),union.trialProtocolRef.identity);assert.equal(jsHash(full),union.protocolRef.identity);flags(full);
  assert.equal(full.schema,'lifeline-heuristic-distillation-unqualified-protocol-v1');
  assert.deepEqual(union.exhaustiveSelectionRef,full.exhaustiveSelectionRef);await reader.read(union.exhaustiveSelectionRef);
  assert.equal(trial.schema,'lifeline-fixed-teacher-protocol-v3');assert.equal(trialProof.identity,jsHash(trial));
  assert.equal(trialProof.status,fixture?'COMPLETE_CONDITIONAL_ASSEMBLY_FIXTURE_LABELS':'COMPLETE_FIXED_TEACHER_V3_JOB');
  for(const protocol of[trial,full]){
    assert.deepEqual(protocol.teacherCore,union.teacherCore);assert.deepEqual(protocol.proposalStrategy,union.proposalStrategy);
    for(const key of['horizons','responses','temperature','minimaxNodes','leafSettings'])assert.deepEqual(protocol.config[key],trial.config[key]);
  }
  assert.deepEqual(full.frozen,trial.frozen,'Frozen teacher runtime/model drift');
  assert.deepEqual(trial.config.horizons,[12,24]);assert.deepEqual(trial.config.responses,['medium','simple']);assert.equal(trial.config.temperature,0.12);assert.equal(trial.config.minimaxNodes,1200);
  assert.deepEqual(union.teacherLeafSettings,trial.config.leafSettings);
  assert(Array.isArray(union.qualificationFailureRefs)&&union.qualificationFailureRefs.length>=2);
  for(const ref of union.qualificationFailureRefs)await reader.read(ref,{sealed:ref.sealed!==false});
  assert.equal(proof.selectionCount,union.entries.length);assert.equal(proof.entryCount,union.entries.length);unique(union.entries.map(row=>row.sampleRef),'sampleId');
  const inherited=union.entries.filter(row=>row.origin.kind==='inherited-v3-trial');
  for(const entry of inherited){
    const originalRefs=new Map(trialProof.artifactRefs.map(ref=>[safePath(dirname(union.trialProtocolRef.path),ref.path),ref.sha256]));
    for(const ref of[entry.origin.proposalRef,entry.origin.labelRef,...entry.origin.cellRefs,...entry.origin.budgetRefs])assert.equal(originalRefs.get(resolve(ref.path)),ref.sha256,'Inherited artifact differs from original trial proof');
    if(entry.origin.verificationRef)assert.deepEqual(entry.origin.verificationRef,union.trialVerificationRef);
  }
  assert.deepEqual(inherited.map(row=>row.sampleRef.sampleId).sort(),selection.trial.map(row=>row.sampleId).sort());
  assert.equal(proof.inheritedEntries,inherited.length);assert.equal(proof.newEntries,union.entries.length-inherited.length);
  const teacherIdentitiesByPlayerCount=union.teacherIdentitiesByPlayerCount;
  for(const player of[3,4,5,6])assert(HEX.test(teacherIdentitiesByPlayerCount[player]));
  const allSource=[],episodeInputs=[];
  for(const ref of late.episodes){if(ref.split==='heldout')continue;assert(['train','validation'].includes(ref.split));
    const path=safePath(dirname(config.inputs.lateManifest.path),ref.path),episode=await reader.read({path,sha256:ref.sha256});
    assert.equal(episode.id,ref.id);assert.equal(episode.split,ref.split);assert.equal(episode.samples.length,ref.samples);episodeInputs.push({group:'late',ref,path,episode});
    for(const sample of episode.samples){assert.equal(sample.trajectoryId,episode.id);assert.equal(sample.split,episode.split);
      const view=tensors(sample);assert.equal(view.modelObservationHash,sample.modelObservationHash);
      if(!blockedIds.has(sample.sampleId)&&!blockedObs.has(view.modelObservationHash))allSource.push(sample);}}
  assert.deepEqual(union.entries.map(row=>row.sampleRef.sampleId).sort(),allSource.map(row=>row.sampleId).sort(),'Union must cover complete fixed train/validation selection');
  const outputEpisodes=[],omitted=[],rows=[],buckets={};
  for(const{group,ref,path,episode}of episodeInputs){const samples=[];
    for(let ordinal=0;ordinal<episode.samples.length;ordinal++){
      const source=episode.samples[ordinal],view=tensors(source),sourceIdentity=jsHash(source.state);
      if(blockedIds.has(source.sampleId)||blockedObs.has(view.modelObservationHash)){omitted.push({group,sampleId:source.sampleId,reason:'permanent-cost-exclusion'});continue;}
      const entry=union.entries.find(row=>row.sampleRef.sampleId===source.sampleId),selected=entry.sampleRef,origin=entry.origin;
      for(const[key,value]of Object.entries({sampleId:source.sampleId,split:ref.split,playerCount:source.playerCount,ply:source.ply,path,episodeSha256:ref.sha256,sampleSha256:jsHash(source),modelObservationHash:view.modelObservationHash}))assert.deepEqual(selected[key],value);
      if(selected.trajectoryId!==undefined)assert.equal(selected.trajectoryId,episode.id);
      assert(['inherited-v3-trial','new-unqualified-v1'].includes(origin.kind));
      assert.deepEqual(origin.protocolRef,origin.kind==='inherited-v3-trial'?union.trialProtocolRef:union.protocolRef);
      const parentIdentity=origin.protocolRef.identity,prefix=origin.kind==='inherited-v3-trial'?'lifeline-fixed-teacher':'lifeline-heuristic-distillation-unqualified',suffix=origin.kind==='inherited-v3-trial'?'v3':'v1';
      const record=await reader.read(origin.proposalRef),proposal=record.proposal;
      assert.equal(record.schema,`${prefix}-proposal-record-${suffix}`);assert.equal(record.identity,parentIdentity);assert.equal(record.leafContractIdentity,leafContractIdentity);
      assert.equal(proposal.sourceIdentity,sourceIdentity);assert.equal(proposal.teacherIdentity,teacherIdentitiesByPlayerCount[source.playerCount]);
      assert.equal(proposal.proposalStrategyIdentity,union.proposalStrategyIdentity);assert.deepEqual(proposal.legal,[...view.legal].sort((a,b)=>a-b));
      assert.deepEqual(proposal.validPositions,source.validPositions);assert(proposal.candidates.length>0&&proposal.candidates.length<=8);
      const cells=[];for(const cellRef of origin.cellRefs){const saved=await reader.read(cellRef);
        assert.equal(saved.schema,`${prefix}-cell-record-${suffix}`);assert.equal(saved.identity,parentIdentity);assert.equal(saved.leafContractIdentity,leafContractIdentity);cells.push(saved);}
      const budgets=new Map();for(const budgetRef of origin.budgetRefs){const budget=await reader.read(budgetRef);
        assert.equal(budget.schema,`${prefix}-cell-absolute-budget-${suffix}`);assert.equal(budget.identity,parentIdentity);assert.equal(budget.noResumeBudgetExtension,true);
        assert.equal(budget.originalDeadlineEpochMs,budget.createdEpochMs+budget.timeMs);assert(budget.timeMs>0);assert(!budgets.has(budgetRef.sha256));budgets.set(budgetRef.sha256,budget);}
      assert.equal(cells.length,proposal.candidates.length*4);
      for(const saved of cells){assert(budgets.has(saved.cellBudgetSha256),'Cell missing its original absolute budget');if(saved.status==='COMPLETE')assert.equal(budgets.get(saved.cellBudgetSha256).cellIdentity,saved.cell.cellIdentity);}
      assert(!cells.some(row=>!['COMPLETE','BUDGET_EXHAUSTED'].includes(row.status)),'Unfinished comparison cannot be assembled');
      if(cells.some(row=>row.status==='BUDGET_EXHAUSTED')){assert.equal(entry.status,'budget-exhausted');assert.equal(entry.fitEligible,false);assert.equal(origin.labelRef,null);
        omitted.push({group,sampleId:source.sampleId,reason:'budget-exhausted'});continue;}
      const labelRecord=await reader.read(origin.labelRef),label=labelRecord.label;
      assert.equal(labelRecord.schema,`${prefix}-label-record-${suffix}`);assert.equal(labelRecord.identity,parentIdentity);assert.equal(labelRecord.leafContractIdentity,leafContractIdentity);assert.equal(labelRecord.calibrationOnly,false);
      assert.equal(label.ranked.length,proposal.candidates.length);
      for(const candidate of proposal.candidates){const matched=cells.map(row=>row.cell).filter(cell=>jsHash(cell.point)===jsHash(candidate.point));
        assert.equal(matched.length,4);assert.deepEqual(matched.map(cell=>`${cell.horizon}/${cell.response}`).sort(),['12/medium','12/simple','24/medium','24/simple']);
        for(const cell of matched){assert.equal(cell.complete,true);assert.equal(cell.sourceIdentity,sourceIdentity);assert.equal(cell.teacherIdentity,proposal.teacherIdentity);
          assert.equal(cell.cellIdentity,jsHash({teacher:proposal.teacherIdentity,sourceIdentity,point:candidate.point,response:cell.response,horizon:cell.horizon}));
          assert(cell.terminal||cell.continuedPlies===cell.horizon);assert(['heuristic-nonterminal','native-terminal-share'].includes(cell.scoreKind));}
        const rank=label.ranked.find(row=>jsHash(row.point)===jsHash(candidate.point));assert(rank);assert.equal(rank.actionIndex,candidate.actionIndex);
        assert.equal(rank.score,matched.reduce((sum,cell)=>sum+cell.score,0)/4);assert.equal(rank.margin,matched.reduce((sum,cell)=>sum+cell.margin,0)/4);}
      const eligible=conditional(label,{...view,validPositions:source.validPositions},sourceIdentity,proposal.teacherIdentity,full,3);
      assert.equal(entry.fitEligible,eligible);assert.equal(entry.status,eligible?'complete-eligible':'complete-ineligible');
      if(!eligible){omitted.push({group,sampleId:source.sampleId,reason:label.ineligibleReason,labelSha256:origin.labelRef.sha256});continue;}
      assert.equal(source.gridSize,15);assert([3,4,5,6].includes(source.playerCount));assert(Number.isInteger(source.ply)&&([32,64].includes(source.ply)||source.ply>=96));
      const row={...view,sampleId:source.sampleId,sourceGroup:group,playerCount:source.playerCount,gridSize:source.gridSize,ply:source.ply,
        teacherSourceIdentity:sourceIdentity,conditionalLabel:label,labelRef:origin.labelRef,
        sourceRef:{manifestSha256:config.inputs.lateManifest.sha256,episodeId:episode.id,path,sha256:ref.sha256,ordinal,sampleSha256:jsHash(source),sourceStateSha256:sourceIdentity}};
      samples.push(row);rows.push({...row,split:episode.split});
    }if(samples.length)outputEpisodes.push({id:`late--${episode.id}`,sourceGroup:'late',sourceTrajectoryId:episode.id,sourceDatasetIdentity:late.identity,split:episode.split,samples});}
  const earlyAudit=await input('earlyAudit'),sacAudit=await input('sacAudit');
  assert.equal(earlyAudit.status,fixture?'FIXTURE_ONLY_EARLY_REPLAY':'PASS_FROZEN_LIVE_RULES_AND_TERMINAL_LABELS_V2');assert.equal(earlyAudit.datasetIdentity,early.identity);
  assert.equal(earlyAudit.manifestSha256,config.inputs.earlyManifest.sha256,'Stale early native replay audit');
  assert.equal(sacAudit.status,fixture?'FIXTURE_ONLY_SAC_REPLAY':'PASS_SAC_OVERLAY_INDEPENDENT_CURRENT_SOURCE');
  assert.equal(sacAudit.baseManifestSha256,config.inputs.earlyManifest.sha256);assert.equal(sacAudit.overlayManifestSha256,config.inputs.sacManifest.sha256);
  assert.equal(sacAudit.datasetIdentity,sac.identity);assert.equal(sacAudit.allStatesMasksActionsBasicTargetsAndSplitsPreserved,true);
  for(const [group,name,manifest]of[['early','earlyManifest',early],['sac','sacManifest',sac]])for(const ref of manifest.episodes){
    if(ref.split==='heldout'||(group==='sac'?ref.playerCount!==2:![3,4,5,6].includes(ref.playerCount)))continue;
    assert(['train','validation'].includes(ref.split));const path=safePath(dirname(config.inputs[name].path),ref.path);
    const episode=await reader.read({path,sha256:ref.sha256});assert.equal(episode.id,ref.id);assert.equal(episode.split,ref.split);assert.equal(episode.samples.length,ref.samples);
    const samples=[];
    for(let ordinal=0;ordinal<episode.samples.length;ordinal++){
      const source=episode.samples[ordinal],view=tensors(source),sampleId=source.sampleId??`${group}-${episode.id}-sample-${ordinal}`;
      if(blockedIds.has(sampleId)||blockedObs.has(view.modelObservationHash)){omitted.push({group,sampleId,reason:'permanent-cost-exclusion'});continue;}
      assert(source.target.length===view.features.length&&source.target.every((p,i)=>Number.isFinite(p)&&p>=0&&(view.legal.includes(i)||p===0)));
      assert(Math.abs(source.target.reduce((sum,p)=>sum+p,0)-1)<1e-5);
      if(group==='sac')assert.equal(source.auxiliaryTeacher?.id,'sac-all-sizes-e2000');
      const row={...view,sampleId,sourceGroup:group,playerCount:episode.playerCount,gridSize:episode.gridSize,target:source.target,
        sourceRef:{manifestSha256:config.inputs[name].sha256,episodeId:episode.id,path,sha256:ref.sha256,ordinal,sampleSha256:jsHash(source),sourceStateSha256:jsHash(source.state)}};
      samples.push(row);rows.push({...row,split:episode.split});
    }
    if(samples.length)outputEpisodes.push({id:`${group}--${episode.id}`,sourceGroup:group,sourceTrajectoryId:episode.id,sourceDatasetIdentity:manifest.identity,split:episode.split,samples});
  }
  unique(rows,'sampleId');const observationSplits=new Map();
  for(const row of rows){const prior=observationSplits.get(row.modelObservationHash);if(prior&&(row.sourceGroup==='late'||prior.late))assert.equal(prior.split,row.split,'Late/replay cross-split observation collision');
    observationSplits.set(row.modelObservationHash,{split:row.split,late:row.sourceGroup==='late'||prior?.late});
    const phase=row.sourceGroup==='late'?(row.ply>=96?'late':'early'):'replay',key=`${row.sourceGroup}/${row.playerCount}/${phase}/${row.split}`;buckets[key]=(buckets[key]??0)+1;}
  for(const player of[3,4,5,6])for(const split of['train','validation']){
    for(const phase of['early','late'])assert(buckets[`late/${player}/${phase}/${split}`]>0,'Missing late-data phase/player/split bucket');
    assert(buckets[`early/${player}/replay/${split}`]>0,'Missing early replay player/split bucket');}
  assert(buckets['sac/2/replay/train']>0,'Missing SAC replay bucket');
  const records=[];for(const episode of outputEpisodes){const path=`episodes/${episode.id}.json`;assert(/^[a-zA-Z0-9_-]+$/.test(episode.id));
    const ref=await writeNew(safePath(output,path),episode);records.push({id:episode.id,path,sha256:ref.sha256,split:episode.split,sourceGroup:episode.sourceGroup,samples:episode.samples.length});}

  const identityBody={schema:'lifeline-heuristic-distillation-unqualified-dataset-identity-v1',...FLAGS,fixture,teacherVersion:3,inputs:config.inputs,episodes:records,
    sourceLateDatasetIdentity:late.identity,labelManifestIdentity:jsHash(union),trialTeacherProtocolIdentity:jsHash(trial),fullLabelProtocolIdentity:jsHash(full),
    teacherIdentitiesByPlayerCount,teacherCore:union.teacherCore,proposalStrategy:union.proposalStrategy,teacherLeafContractIdentity:leafContractIdentity,
    teacherLeafSettings:union.teacherLeafSettings,qualificationFailureRefs:union.qualificationFailureRefs,
    sampler:{cycle:['late','late','late','late','late','late','early','early','early','sac'],latePhase:'every fifth late draw uses ply32/64; all other late draws use ply96+',players:'round-robin 3/4/5/6'},omissions:omitted,buckets};
  const manifest={schema:'lifeline-heuristic-distillation-unqualified-dataset-v1',status:'ASSEMBLED_PENDING_INDEPENDENT_AUDIT',...FLAGS,fixture,teacherVersion:3,
    identity:stableHash(identityBody),identityBody,...Object.fromEntries(BINDINGS.map(name=>[name,identityBody[name]])),episodes:records,inputs:config.inputs,
    costExclusionsSha256:config.inputs.costExclusions.sha256,inputFiles:reader.files,
    sourceHashes:Object.fromEntries(await Promise.all(['./assemble-multiplayer-heuristic-v1.mjs','./multiplayer-conditional-io-v2.mjs','./multiplayer-heuristic-io-v1.mjs'].map(async name=>[fileURLToPath(new URL(name,import.meta.url)),sha(await readFile(new URL(name,import.meta.url)))]))),
    configRef:{path:resolve(configPath),sha256:sha(rawConfig)},configSha256:sha(rawConfig),
    limits:['Unqualified heuristic candidate only; no teacher qualification, playing-strength, latency or promotion claim.','Uncompared legal actions are unlabelled.','Heldout episode bodies remain unopened.']};
  await writeNew(resolve(output,'manifest.json'),manifest);return manifest;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){const[config,output]=process.argv.slice(2);assert(config&&output);
  assembleHeuristic(resolve(config),resolve(output)).then(result=>console.log(JSON.stringify({status:result.status,identity:result.identity,episodes:result.episodes.length}))).catch(error=>{console.error(error.stack);process.exitCode=78;});}
