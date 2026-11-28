// New data artifact only. This never runs a teacher, opens heldout episodes,
// trains a network or enables the conditional trainer's real-data gate.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createReader, jsHash, stableHash, sha, HEX, safePath, writeNew } from './multiplayer-conditional-io-v2.mjs';
import { LEAF_EVALUATION_CONTRACT, leafContractIdentity } from './multiplayer-fixed-teacher-v2.mjs';
import { readQualifiedAppend } from './multiplayer-conditional-append-v1.mjs';

const requiredInputs = ['lateManifest','canonicalAudit','selection','costExclusions','qualificationProtocol',
  'qualificationVerification','qualificationTeacherProtocol','qualificationTeacherVerification',
  'fullLabelProtocol','fullLabelVerification','earlyManifest','earlyAudit','sacManifest','sacAudit'];
const checks = ['all48NaturalTerminals','allPairedComparisonsComplete','aboveMediumUnderEachResponse','aboveGnnUnderEachResponse'];
const equalIds = (a, b) => assert.deepEqual(a.map(row => row.sampleId).sort(), b.map(row => row.sampleId).sort());
const unique = (rows, field) => assert.equal(new Set(rows.map(row => row[field])).size, rows.length, `Duplicate ${field}`);
const settingsKeys = ['horizons','responses','temperature','minimaxNodes','leafSettings'];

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

export async function assembleConditional(configPath, output) {
  const rawConfig = await readFile(configPath), config = JSON.parse(rawConfig), fixture = config.fixture === true;
  const version=config.teacherVersion;assert([2,3].includes(version),'Explicit supported teacher version required');
  const append=config.qualificationEvidence==='native-v3-append-v1';
  assert(config.qualificationEvidence===undefined||config.qualificationEvidence===`native-v${version}`||append);
  if(append)assert.equal(version,3);
  assert.equal(config.schema, 'lifeline-multiplayer-conditional-assembly-config-v2');
  assert.equal(typeof config.fixture, 'boolean');
  assert.deepEqual(Object.keys(config.inputs).sort(), [...requiredInputs,...(append?['qualificationAppendProtocol','qualificationAppendVerification']:[])].sort());
  const reader = createReader(), inputs = {}, input = async name => {
    const value = await reader.read(config.inputs[name], { sealed: !['canonicalAudit','earlyAudit','sacAudit'].includes(name) });
    inputs[name] = value; return value;
  };
  // Manifest metadata is safe to read. Register heldout paths before opening
  // any episode or qualification references, including malicious aliases.
  const late = await input('lateManifest'), early = await input('earlyManifest'), sac = await input('sacManifest');
  for (const [name, manifest] of [['lateManifest',late],['earlyManifest',early],['sacManifest',sac]]) {
    assert.equal(manifest.status, 'COMPLETE'); assert(HEX.test(manifest.identity)); unique(manifest.episodes, 'id');
    reader.block(manifest.episodes.filter(row => row.split === 'heldout').map(row => safePath(dirname(config.inputs[name].path), row.path)));
  }
  assert.equal(late.schema, 'lifeline-multiplayer-late-dataset-v1');
  assert.equal(early.schema, 'lifeline-multiplayer-dataset-v1'); assert.equal(sac.schema, early.schema);
  const canonical = await input('canonicalAudit'), exclusions = await input('costExclusions'), selection = await input('selection');
  assert.equal(canonical.status, fixture ? 'FIXTURE_ONLY_CANONICAL_INPUTS' : 'PASS_LATE_DATA_CANONICAL_REPLAY_AND_DISJOINT_INPUTS');
  assert.equal(canonical.identity, late.identity); assert.equal(canonical.manifestSha256, config.inputs.lateManifest.sha256);
  if (!fixture) assert.equal(canonical.verifierSha256, '4924a53da913f4ce0bd2af2a0768394c3b6bc4420bae9c3d98ab391426dfc120');
  assert.equal(exclusions.schema, 'lifeline-teacher-cost-fit-exclusions-v1'); assert.equal(exclusions.selections.length, 4);
  unique(exclusions.selections, 'sampleId'); unique(exclusions.selections, 'modelObservationHash');
  assert.equal(selection.schema, 'lifeline-teacher-trial-and-qualification-selection-v1');
  assert.equal(selection.trial.length, 16); assert.equal(selection.qualification.length, 8);
  unique(selection.trial, 'sampleId'); unique(selection.qualification, 'sampleId');
  assert(selection.trial.every(row => row.split === 'train' && row.ply >= 96));
  assert(selection.qualification.every(row => selection.trial.some(trial => trial.sampleId === row.sampleId)));
  const blockedIds = new Set(exclusions.selections.map(row => row.sampleId)), blockedObs = new Set(exclusions.selections.map(row => row.modelObservationHash));
  assert(selection.trial.every(row => !blockedIds.has(row.sampleId) && !blockedObs.has(row.modelObservationHash)));
  const trial = await input('qualificationTeacherProtocol'), trialVerification = await input('qualificationTeacherVerification');
  assert.equal(trial.schema, `lifeline-fixed-teacher-protocol-v${version}`); assert.equal(trial.config.mode, 'labels');
  assert.equal(trial.config.labelScope, 'trial'); assert.equal(Boolean(trial.config.fixture), fixture); assert(!trial.config.singleRoot);
  equalIds(trial.selections, selection.trial); assert.equal(trial.selectionSha256, config.inputs.selection.sha256);
  assert.equal(trial.exclusionsSha256, config.inputs.costExclusions.sha256);
  assert.equal(trial.leafContractIdentity, leafContractIdentity); assert.deepEqual(trial.leafEvaluationContract, LEAF_EVALUATION_CONTRACT);
  assert(trial.teacherCore && HEX.test(trial.teacherCore.sha256) && typeof trial.teacherCore.path === 'string');
  assert.equal(trial.implementations[trial.teacherCore.path],trial.teacherCore.sha256);
  assert(trial.proposalStrategy && typeof trial.proposalStrategy.schema === 'string'
    && Number.isInteger(trial.proposalStrategy.maxCandidates) && trial.proposalStrategy.maxCandidates >= 4 && trial.proposalStrategy.maxCandidates <= 8);
  assert(trial.proposalStrategy.schema.endsWith(`-v${version}`));assert.equal(trial.proposalStrategy.maxCandidates,version===3?8:4);
  assert.equal(trialVerification.schema, `lifeline-fixed-teacher-verification-v${version}`); assert.equal(trialVerification.identity, jsHash(trial));
  assert.equal(trialVerification.status, fixture ? 'COMPLETE_CONDITIONAL_ASSEMBLY_FIXTURE_LABELS' : `COMPLETE_FIXED_TEACHER_V${version}_JOB`);
  assert.equal(trialVerification.evidenceTier, fixture ? 'ASSEMBLY-FIXTURE' : 'TRAIN-TRIAL-LABELS');
  assert.equal(trialVerification.leafContractIdentity, leafContractIdentity);
  assert.equal(trialVerification.mode, 'labels');
  const strategyIdentity=jsHash(trial.proposalStrategy);
  if(version===3)for(const document of[trial,trialVerification]){
    assert.equal(document.proposalStrategyIdentity,strategyIdentity,'Proposal strategy identity mismatch');
    assert.deepEqual(document.proposalStrategy,trial.proposalStrategy);assert.deepEqual(document.teacherCore,trial.teacherCore);}
  assert(Array.isArray(trialVerification.artifactRefs) && trialVerification.artifactRefs.length > 0);
  unique(trialVerification.artifactRefs, 'path');
  const trialArtifacts=new Map();
  for (const ref of trialVerification.artifactRefs) trialArtifacts.set(ref.path,{sha256:ref.sha256,
    body:await reader.read({ path: safePath(dirname(config.inputs.qualificationTeacherProtocol.path), ref.path), sha256: ref.sha256 })});
  const qualification = await input('qualificationProtocol'), verified = await input('qualificationVerification');
  assert.equal(qualification.schema, `lifeline-teacher-qualification-protocol-v${version}`);
  assert.equal(Boolean(qualification.config.recoveryFixture), fixture);
  assert.equal(verified.schema, `lifeline-teacher-qualification-verification-v${version}`); assert.equal(verified.identity, jsHash(qualification));
  assert.equal(verified.status, fixture ? 'COMPLETE_CONDITIONAL_ASSEMBLY_FIXTURE_QUALIFICATION' : 'COMPLETE_48_QUALIFICATION_CONTINUATIONS_AND_NATIVE_REPLAY');
  assert.equal(verified.evidenceTier, fixture ? 'ASSEMBLY-FIXTURE' : 'TRAIN_DEVELOPMENT_QUALIFICATION');
  for (const row of [qualification,verified]) {
    assert.equal(row.dataIdentity, late.identity); assert.equal(row.selectionSha256, config.inputs.selection.sha256);
    assert.equal(row.teacherProtocolIdentity, jsHash(trial)); assert.equal(row.teacherLeafContractIdentity, leafContractIdentity);
    assert.deepEqual(row.teacherLeafSettings, trial.config.leafSettings);
    if(version===3){assert.equal(row.proposalStrategyIdentity,strategyIdentity,'Proposal strategy identity mismatch');
      assert.deepEqual(row.proposalStrategy,trial.proposalStrategy);assert.deepEqual(row.teacherCore,trial.teacherCore);}
  }
  equalIds(qualification.selections, selection.qualification); equalIds(verified.trialCoverage, selection.trial);
  assert(qualification.selections.every(row=>{const selected=selection.qualification.find(item=>item.sampleId===row.sampleId);
    return row.playerCount===selected.playerCount&&row.sourceStateSha256===selected.sourceStateSha256;}));
  assert(verified.trialCoverage.every(row => row.playerCount === selection.trial.find(selected => selected.sampleId === row.sampleId).playerCount));
  assert.equal(verified.trialCoverage.filter(row => row.eligible && row.complete && !row.selectedPass).length >= 12, true);
  for (const count of [3,4,5,6]) assert(verified.trialCoverage.filter(row => row.playerCount === count && row.eligible && row.complete && !row.selectedPass).length >= 2);
  assert(selection.qualification.every(row => verified.trialCoverage.some(item => item.sampleId === row.sampleId && item.eligible && item.complete && !item.selectedPass)));
  const trialBySample=new Map();
  for(const selected of selection.trial){
    const proposalRef=trialArtifacts.get(`units/${selected.sampleId}/proposal.json`),labelRef=trialArtifacts.get(`units/${selected.sampleId}/label.json`);assert(proposalRef);
    const record=proposalRef.body,proposal=record.proposal;assert.equal(record.schema,`lifeline-fixed-teacher-proposal-record-v${version}`);
    assert.equal(record.identity,jsHash(trial));assert.equal(record.leafContractIdentity,leafContractIdentity);
    assert.equal(proposal.schema,`lifeline-fixed-candidate-proposals-v${version}`);assert.equal(proposal.sourceIdentity,selected.sourceStateSha256);assert.equal(proposal.leafContractIdentity,leafContractIdentity);
    if(version===3){assert.equal(proposal.proposalStrategyIdentity,strategyIdentity,'Proposal strategy identity mismatch');assert.deepEqual(proposal.proposalStrategy,trial.proposalStrategy);}
    const label=labelRef?.body.label;if(labelRef){assert.equal(labelRef.body.schema,`lifeline-fixed-teacher-label-record-v${version}`);assert.equal(labelRef.body.identity,jsHash(trial));assert.equal(labelRef.body.calibrationOnly,false);assert.equal(labelRef.body.leafContractIdentity,leafContractIdentity);
      assert.equal(label.schema,`lifeline-fixed-candidate-label-v${version}`);assert.equal(label.sourceIdentity,proposal.sourceIdentity);assert.equal(label.teacherIdentity,proposal.teacherIdentity);assert.equal(label.leafContractIdentity,leafContractIdentity);}
    if(version===3&&label)assert.equal(label.proposalStrategyIdentity,strategyIdentity,'Proposal strategy identity mismatch');
    const usable=Boolean(label?.complete&&label.eligible&&!label.selectedPass&&Array.isArray(label.selectedPoint)),coverage=verified.trialCoverage.find(row=>row.sampleId===selected.sampleId);
    assert.equal(coverage.eligible,usable);assert.equal(coverage.complete,label?.complete??false);assert.equal(coverage.selectedPass,label?.selectedPass??null);
    trialBySample.set(selected.sampleId,{proposal,label,proposalSha256:proposalRef.sha256,labelSha256:labelRef?.sha256});
  }
  for(const selected of qualification.selections){
    const trialSample=trialBySample.get(selected.sampleId);assert(trialSample.label?.eligible);
    assert.equal(selected.teacherLabelSha256,trialSample.labelSha256);assert.equal(selected.proposalSha256,trialSample.proposalSha256);
    assert.equal(selected.teacherIdentity,trialSample.proposal.teacherIdentity);assert.equal(selected.actor,trialSample.proposal.actor);
    const medium=trialSample.proposal.suggestions.find(row=>row.origin==='medium-linear'),gnn=trialSample.proposal.suggestions.find(row=>row.origin==='gnn-v4-placement-argmax');assert(medium&&gnn);
    assert.deepEqual(selected.firstChoices,{teacher:trialSample.label.selectedPoint,medium:medium.point,gnn:gnn.point},'Qualification first choice differs from fixed trial source');
  }
  const teacherIdentitiesByPlayerCount=Object.fromEntries([3,4,5,6].map(count=>{
    const identities=new Set(qualification.selections.filter(row=>row.playerCount===count).map(row=>row.teacherIdentity));
    assert.equal(identities.size,1,`Ambiguous teacher identity for ${count} players`);const identity=[...identities][0];assert(HEX.test(identity));return[count,identity];}));
  assert.equal(verified.completed, 48); assert.equal(verified.audited, 48);
  if(!append){assert.equal(verified.qualificationGate.status, 'PASS_DEVELOPMENT_TEACHER_QUALIFICATION');assert(checks.every(name => verified.qualificationGate.checks[name] === true));}
  const expectedUnits = selection.qualification.flatMap(row => ['medium','simple'].flatMap(response => ['teacher','medium','gnn'].map(variant => `${row.sampleId}--${response}--${variant}`)));
  assert.deepEqual(qualification.units.map(row=>row.id).sort(),[...expectedUnits].sort());
  assert.deepEqual(verified.resultRefs.map(row => row.id).sort(), [...expectedUnits].sort());
  assert.deepEqual(verified.auditRefs.map(row => row.id).sort(), [...expectedUnits].sort());
  let outcomes = new Map();const parentResults=new Map(),qualificationRoot = dirname(config.inputs.qualificationProtocol.path);
  for (const ref of verified.resultRefs) {
    const result = await reader.read({ path: safePath(qualificationRoot, ref.path), sha256: ref.sha256 });
    assert.equal(result.schema, `lifeline-teacher-qualification-unit-v${version}`); assert.equal(result.id, ref.id); assert.equal(result.identity, jsHash(qualification));
    const unit=qualification.units.find(row=>row.id===result.id),selected=qualification.selections.find(row=>row.sampleId===unit.sampleId);assert(selected);
    assert.deepEqual(unit,{id:unit.id,sampleId:selected.sampleId,playerCount:selected.playerCount,response:unit.response,variant:unit.variant,point:selected.firstChoices[unit.variant],actor:selected.actor});
    assert(['medium','simple'].includes(unit.response)&&['teacher','medium','gnn'].includes(unit.variant));
    assert.equal(unit.id,`${unit.sampleId}--${unit.response}--${unit.variant}`);
    for(const name of['sampleId','playerCount','response','variant','point','actor'])assert.deepEqual(result[name],unit[name]);
    assert.equal(result.unitIdentity,jsHash({identity:jsHash(qualification),unit}),'Qualification unit identity mismatch');assert.equal(result.sourceStateSha256,selected.sourceStateSha256);
    assert(result.actions.length>0);assert.equal(result.actions[0].actor,unit.actor);assert.deepEqual(result.actions[0].point,unit.point);
    assert.equal(result.actions[0].beforeHash,selected.sourceStateSha256,'Qualification initial state mismatch');assert.equal(result.continuedPlies,result.actions.length-1);
    if(append&&result.truncated){assert.equal(result.terminal,false);assert.equal(result.finalState.gameOver,false);assert.equal(result.outcome,null);}
    else{assert.equal(result.terminal, true); assert.equal(result.truncated, false); assert.equal(result.finalState.gameOver, true);
      assert(Number.isFinite(result.outcome?.actorShare) && result.outcome.actorShare >= 0 && result.outcome.actorShare <= 1);
      assert.equal(result.outcome.actorShare, result.outcome.shares[result.actor]); outcomes.set(result.id, result.outcome.actorShare);}
    const auditRef = verified.auditRefs.find(row => row.id === result.id);
    const audit = await reader.read({ path: safePath(qualificationRoot, auditRef.path), sha256: auditRef.sha256 });
    assert.equal(audit.status, 'PASS_NATIVE_QUALIFICATION_UNIT_REPLAY'); assert.equal(audit.identity, jsHash(qualification)); assert.equal(audit.resultSha256, ref.sha256);
    parentResults.set(result.id,{result,audit,resultRef:{path:safePath(qualificationRoot,ref.path),sha256:ref.sha256},auditRef:{path:safePath(qualificationRoot,auditRef.path),sha256:auditRef.sha256}});
  }
  let acceptedIdentity=jsHash(qualification),acceptedProof=verified;
  let qualificationProvenance={schema:'lifeline-conditional-qualification-provenance-v1',kind:`native-v${version}`,baseProtocolIdentity:acceptedIdentity,
    baseVerificationSha256:config.inputs.qualificationVerification.sha256,acceptedProtocolIdentity:acceptedIdentity};
  if(append){const result=await readQualifiedAppend({reader,inputs:config.inputs,base:qualification,baseProof:verified,parentResults,fixture});
    acceptedIdentity=result.identity;acceptedProof=result.proof;outcomes=result.scores;qualificationProvenance=result.provenance;}
  assert.equal(acceptedProof.qualificationGate.status,'PASS_DEVELOPMENT_TEACHER_QUALIFICATION');assert(checks.every(name=>acceptedProof.qualificationGate.checks[name]===true));
  for (const response of ['medium','simple']) for (const baseline of ['medium','gnn']) {
    const mean = selection.qualification.reduce((sum,row) => sum + outcomes.get(`${row.sampleId}--${response}--teacher`) - outcomes.get(`${row.sampleId}--${response}--${baseline}`), 0) / 8;
    assert(mean > 0, 'Teacher must exceed each baseline under each response');
    const reported = acceptedProof.qualificationGate.byResponse.find(row => row.response === response);
    assert.equal(reported.completePairs, 8); assert(Math.abs(reported[baseline === 'medium' ? 'teacherMinusMedium' : 'teacherMinusGnn'] - mean) < 1e-12,'Final qualification paired margin mismatch');
  }
  // Full-label permission is checked BEFORE opening any validation episode.
  const full = await input('fullLabelProtocol'), fullVerification = await input('fullLabelVerification');
  assert.equal(full.schema, `lifeline-fixed-teacher-protocol-v${version}`); assert.equal(full.config.mode, 'labels');
  assert.equal(full.config.labelScope, 'full'); assert.equal(Boolean(full.config.fixture), fixture); assert(!full.config.singleRoot);
  assert.equal(full.qualificationIdentity, acceptedIdentity); assert.equal(full.qualificationTeacherProtocolIdentity, jsHash(trial));
  if(append)assert.deepEqual(full.qualificationProvenance,qualificationProvenance,'Full labels must retain explicit append provenance');
  assert.equal(full.sourceLateDatasetIdentity, late.identity); assert.equal(full.selectionSha256, config.inputs.selection.sha256);
  assert.equal(full.exclusionsSha256, config.inputs.costExclusions.sha256); assert.notEqual(jsHash(full), jsHash(trial));
  assert.equal(full.leafContractIdentity, leafContractIdentity); assert.deepEqual(full.leafEvaluationContract, LEAF_EVALUATION_CONTRACT);
  for (const name of settingsKeys) assert.deepEqual(full.config[name], trial.config[name], `Changed qualified teacher setting ${name}`);
  assert.deepEqual(full.frozen, trial.frozen, 'Qualified teacher runtime/model drift');
  assert.deepEqual(full.teacherCore,trial.teacherCore,'Qualified teacher core identity changed');
  assert.deepEqual(full.proposalStrategy,trial.proposalStrategy,'Qualified proposal strategy changed');
  assert.equal(full.implementations[full.teacherCore.path],full.teacherCore.sha256);
  for (const suffix of ['multiplayer-heuristic-value-v2.mjs']) {
    const source = Object.keys(trial.implementations).find(path => path.endsWith(suffix)); assert(source);
    assert.equal(full.implementations[source], trial.implementations[source]);
  }
  assert.equal(fullVerification.schema, `lifeline-fixed-teacher-verification-v${version}`); assert.equal(fullVerification.identity, jsHash(full));
  assert.equal(fullVerification.leafContractIdentity, leafContractIdentity); assert.equal(fullVerification.mode, 'labels');
  assert.equal(fullVerification.status, fixture ? 'COMPLETE_CONDITIONAL_ASSEMBLY_FIXTURE_LABELS' : `COMPLETE_FIXED_TEACHER_V${version}_JOB`);
  assert.equal(fullVerification.evidenceTier, fixture ? 'ASSEMBLY-FIXTURE' : 'TRAIN-VALIDATION-FULL-LABELS');
  assert.equal(fullVerification.exhaustedCells, 0, 'Incomplete full-label cells cannot supply training data');
  if(version===3)for(const document of[full,fullVerification]){
    assert.equal(document.proposalStrategyIdentity,strategyIdentity,'Proposal strategy identity mismatch');
    assert.deepEqual(document.proposalStrategy,trial.proposalStrategy);assert.deepEqual(document.teacherCore,trial.teacherCore);}
  unique(full.selections, 'sampleId'); assert(full.selections.every(row => ['train','validation'].includes(row.split)));
  const artifactRefs = new Map();
  for (const ref of fullVerification.artifactRefs) { assert(!artifactRefs.has(ref.path)); artifactRefs.set(ref.path, ref.sha256);
    await reader.read({ path: safePath(dirname(config.inputs.fullLabelProtocol.path), ref.path), sha256: ref.sha256 }); }
  const fullRoot = dirname(config.inputs.fullLabelProtocol.path), allSource = [], episodeInputs = [];
  for (const ref of late.episodes) {
    if (ref.split === 'heldout') continue;
    assert(['train','validation'].includes(ref.split));
    const path = safePath(dirname(config.inputs.lateManifest.path), ref.path), episode = await reader.read({path,sha256:ref.sha256});
    assert.equal(episode.id,ref.id); assert.equal(episode.split,ref.split); assert.equal(episode.samples.length,ref.samples);
    episodeInputs.push({group:'late',ref,path,episode});
    for (let ordinal = 0; ordinal < episode.samples.length; ordinal++) {
      const sample = episode.samples[ordinal]; assert.equal(sample.trajectoryId,episode.id); assert.equal(sample.split,episode.split);
      const view = tensors(sample); assert.equal(view.modelObservationHash,sample.modelObservationHash);
      if (!blockedIds.has(sample.sampleId) && !blockedObs.has(view.modelObservationHash)) allSource.push({sample,view,ref,path,ordinal});
    }
  }
  equalIds(full.selections,allSource.map(row=>row.sample));
  const outputEpisodes = [], omitted = [], rows = [], buckets = {};
  for (const {group,ref,path,episode} of episodeInputs) {
    const samples=[];
    for (let ordinal=0;ordinal<episode.samples.length;ordinal++) {
      const source=episode.samples[ordinal], view=tensors(source), sourceIdentity=jsHash(source.state);
      if (blockedIds.has(source.sampleId)||blockedObs.has(view.modelObservationHash)) {omitted.push({group,sampleId:source.sampleId,reason:'permanent-cost-exclusion'});continue;}
      const selected=full.selections.find(row=>row.sampleId===source.sampleId); assert.equal(selected.sampleSha256,jsHash(source));
      assert.equal(resolve(selected.path),path); assert.equal(selected.split,ref.split);
      const labelPath=`units/${source.sampleId}/label.json`, expected=artifactRefs.get(labelPath); assert(HEX.test(expected));
      const record=await reader.read({path:safePath(fullRoot,labelPath),sha256:expected});
      assert.equal(record.schema,`lifeline-fixed-teacher-label-record-v${version}`);assert.equal(record.identity,jsHash(full));
      assert.equal(record.leafContractIdentity,leafContractIdentity);assert.equal(record.calibrationOnly,false);
      if (!conditional(record.label,{...view,validPositions:source.validPositions},sourceIdentity,teacherIdentitiesByPlayerCount[source.playerCount],full,version)) {omitted.push({group,sampleId:source.sampleId,reason:record.label.ineligibleReason,labelSha256:expected});continue;}
      assert.equal(source.gridSize,15);assert([3,4,5,6].includes(source.playerCount));assert(Number.isInteger(source.ply)&&([32,64].includes(source.ply)||source.ply>=96));
      const row={...view,sampleId:source.sampleId,sourceGroup:group,playerCount:source.playerCount,gridSize:source.gridSize,ply:source.ply,
        teacherSourceIdentity:sourceIdentity,conditionalLabel:record.label,labelRef:{path:safePath(fullRoot,labelPath),sha256:expected},
        sourceRef:{manifestSha256:config.inputs.lateManifest.sha256,episodeId:episode.id,path,sha256:ref.sha256,ordinal,sampleSha256:jsHash(source),sourceStateSha256:sourceIdentity}};
      samples.push(row);rows.push({...row,split:episode.split});
    }
    if(samples.length)outputEpisodes.push({id:`late--${episode.id}`,sourceGroup:'late',sourceTrajectoryId:episode.id,sourceDatasetIdentity:late.identity,split:episode.split,samples});
  }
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
  const identityBody={schema:'lifeline-multiplayer-conditional-dataset-identity-v2',fixture,teacherVersion:version,inputs:config.inputs,episodes:records,
    sourceLateDatasetIdentity:late.identity,qualificationTeacherProtocolIdentity:jsHash(trial),fullLabelProtocolIdentity:jsHash(full),qualificationIdentity:acceptedIdentity,qualificationProvenance,
    teacherIdentitiesByPlayerCount,teacherCore:full.teacherCore,proposalStrategy:full.proposalStrategy,teacherLeafContractIdentity:leafContractIdentity,teacherLeafSettings:full.config.leafSettings,
    sampler:{cycle:['late','late','late','late','late','late','early','early','early','sac'],latePhase:'every fifth late draw uses ply32/64; all other late draws use ply96+',players:'round-robin 3/4/5/6'},
    omissions:omitted,buckets};
  const manifest={schema:'lifeline-multiplayer-conditional-dataset-v2',status:'ASSEMBLED_PENDING_INDEPENDENT_AUDIT',fixture,teacherVersion:version,identity:stableHash(identityBody),identityBody,
    ...Object.fromEntries(['sourceLateDatasetIdentity','qualificationTeacherProtocolIdentity','fullLabelProtocolIdentity','qualificationIdentity','qualificationProvenance','teacherIdentitiesByPlayerCount','teacherCore','proposalStrategy','teacherLeafContractIdentity','teacherLeafSettings'].map(name=>[name,identityBody[name]])),
    episodes:records,inputs:config.inputs,costExclusionsSha256:config.inputs.costExclusions.sha256,inputFiles:reader.files,
    sourceHashes:Object.fromEntries(await Promise.all(['./assemble-multiplayer-conditional-v2.mjs','./multiplayer-conditional-io-v2.mjs','./multiplayer-conditional-append-v1.mjs'].map(async name=>[fileURLToPath(new URL(name,import.meta.url)),sha(await readFile(new URL(name,import.meta.url)))]))),
    configRef:{path:resolve(configPath),sha256:sha(rawConfig)},configSha256:sha(rawConfig),limits:['Assembly is not training, teacher qualification execution, strength verification or model promotion.','Legacy replay observation overlap is preserved; no late/replay cross-split overlap is accepted.','Heldout episode bodies remain unopened.']};
  await writeNew(resolve(output,'manifest.json'),manifest);return manifest;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const[config,output]=process.argv.slice(2);assert(config&&output);
  assembleConditional(resolve(config),resolve(output)).then(result=>console.log(JSON.stringify({status:result.status,identity:result.identity,episodes:result.episodes.length})))
    .catch(error=>{console.error(error.stack);process.exitCode=78;});
}
