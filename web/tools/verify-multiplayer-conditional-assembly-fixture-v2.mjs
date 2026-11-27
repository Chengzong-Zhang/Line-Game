// Bounded synthetic IO/contract exercise. No engine play, teacher, Torch, GPU,
// real dataset, validation set, or heldout episode is accessed by this script.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, cp } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assembleConditional } from './assemble-multiplayer-conditional-v2.mjs';
import { verifyConditionalAssembly } from './verify-multiplayer-conditional-assembly-v2.mjs';
import { createReader, jsHash, stableHash, stable, sha, seal, writeNew } from './multiplayer-conditional-io-v2.mjs';
import { LEAF_EVALUATION_CONTRACT, leafContractIdentity } from './multiplayer-fixed-teacher-v2.mjs';

const [rootArg,reportArg,versionArg='2']=process.argv.slice(2);assert(rootArg&&reportArg);
const version=Number(versionArg);assert([2,3].includes(version));
const root=resolve(rootArg),reportPath=resolve(reportArg),started=performance.now();
const sources=['multiplayer-conditional-io-v2.mjs','assemble-multiplayer-conditional-v2.mjs',
  'multiplayer-conditional-append-v1.mjs','verify-multiplayer-conditional-append-v1.mjs',
  'verify-multiplayer-conditional-assembly-v2.mjs','verify-multiplayer-conditional-assembly-fixture-v2.mjs',
  'multiplayer-fixed-teacher-v2.mjs','multiplayer-heuristic-value-v2.mjs',...(version===3?['multiplayer-fixed-teacher-v3.mjs']:[])];
const sourceHashes=Object.fromEntries(await Promise.all(sources.map(async name=>[fileURLToPath(new URL(name,import.meta.url)),sha(await readFile(new URL(name,import.meta.url)))])));
await mkdir(root,{recursive:false});
const records=[],inputs={},lateRows=[];let tag=1;
const makeSample=(id,players,ply,split,trajectoryId)=>{
  const features=Array.from({length:6},()=>Array(11).fill(0));features[0][0]=tag++/1000;
  const relations=Array.from({length:3},()=>Array.from({length:6},()=>[])),legal=[0,1,2];
  const sample={sampleId:id,trajectoryId,split,playerCount:players,gridSize:15,ply,actor:'BLACK',
    state:{fixtureOnly:true,token:id,gameOver:false,currentPlayer:'BLACK'},features,relations,legal,
    validPositions:Array.from({length:6},(_,i)=>[i,0])};
  sample.modelObservationHash=stableHash({features:features.map(row=>row.map(Math.fround)),relations});return sample;
};
const writePlain=async(path,body)=>{await mkdir(dirname(path),{recursive:true});await writeFile(path,`${JSON.stringify(body)}\n`,{flag:'wx'});return{path,sha256:sha(await readFile(path))};};
async function writePythonTokens(path,body){
  // Deliberately Python-specific 1.0 / 1e-07 / -0.0 spellings; the seal must
  // survive JS parsing without accepting a changed saved numeric token.
  body={...body,pythonNumberTokens:[1,1e-7,-0]};
  const text=JSON.stringify(stable(body)).replace('"pythonNumberTokens":[1,1e-7,0]','"pythonNumberTokens":[1.0,1e-07,-0.0]');
  const raw=`{"integrity":"${sha(text)}",${text.slice(1)}\n`;
  await mkdir(dirname(path),{recursive:true});await writeFile(path,raw,{flag:'wx'});return{path,sha256:sha(raw)};
}
for(const players of[3,4,5,6])for(const split of['train','validation']){
  const id=`fixture-late-p${players}-${split}`,plies=split==='train'?[32,64,96,97,128,160,192]:[32,96];
  const samples=plies.map(ply=>makeSample(`${id}-ply${ply}`,players,ply,split,id)),path=resolve(root,'late','episodes',`${id}.json`);
  const episode={id,split,playerCount:players,gridSize:15,samples},ref=await writeNew(path,episode);
  records.push({id,path:`episodes/${id}.json`,sha256:ref.sha256,split,playerCount:players,gridSize:15,samples:samples.length});
  for(const sample of samples)lateRows.push({sample,path,episodeSha256:ref.sha256});
}
// The heldout path intentionally does not exist. Any accidental body read makes
// the positive fixture fail, before a report can claim it stayed unopened.
records.push({id:'heldout-poison',path:'episodes/heldout-must-not-exist.json',sha256:sha('heldout-unopened'),split:'heldout',playerCount:3,gridSize:15,samples:1});
const lateIdentity=sha('fixture-late-dataset');
inputs.lateManifest=await writeNew(resolve(root,'late','manifest.json'),{schema:'lifeline-multiplayer-late-dataset-v1',status:'COMPLETE',identity:lateIdentity,episodes:records});
inputs.canonicalAudit=await writePlain(resolve(root,'canonical.json'),{status:'FIXTURE_ONLY_CANONICAL_INPUTS',identity:lateIdentity,manifestSha256:inputs.lateManifest.sha256});
const descriptor=({sample,path,episodeSha256})=>({sampleId:sample.sampleId,trajectoryId:sample.trajectoryId,path,episodeSha256,
  sampleSha256:jsHash(sample),sourceStateSha256:jsHash(sample.state),playerCount:sample.playerCount,split:sample.split,ply:sample.ply,modelObservationHash:sample.modelObservationHash});
const cost=lateRows.filter(row=>row.sample.split==='train'&&row.sample.ply===97).map(descriptor),trialRows=lateRows.filter(row=>row.sample.split==='train'&&[96,128,160,192].includes(row.sample.ply));
const trialSelection=trialRows.map(descriptor),qualificationSelection=trialRows.filter(row=>[96,128].includes(row.sample.ply)).map(descriptor);
inputs.costExclusions=await writeNew(resolve(root,'cost-exclusions.json'),{schema:'lifeline-teacher-cost-fit-exclusions-v1',selections:cost});
inputs.selection=await writeNew(resolve(root,'selection.json'),{schema:'lifeline-teacher-trial-and-qualification-selection-v1',trial:trialSelection,qualification:qualificationSelection});
for(const group of['early','sac']){
  const episodes=[],identity=sha(`fixture-${group}-replay`);
  for(const players of group==='early'?[3,4,5,6]:[2])for(const split of['train','validation']){
    const id=`fixture-${group}-p${players}-${split}`,sample=makeSample(`sample-${id}`,players,1,split,id);sample.gridSize=5;sample.target=[.4,.6,0,0,0,0];
    if(group==='sac')sample.auxiliaryTeacher={id:'sac-all-sizes-e2000',alpha:.35};
    const path=resolve(root,group,'episodes',`${id}.json`),body={id,split,playerCount:players,gridSize:5,samples:[sample]};
    const ref=group==='sac'?await writePythonTokens(path,body):await writeNew(path,body);
    episodes.push({id,path:`episodes/${id}.json`,sha256:ref.sha256,split,playerCount:players,gridSize:5,samples:1});
  }
  const body={schema:'lifeline-multiplayer-dataset-v1',status:'COMPLETE',identity,episodes};
  inputs[`${group}Manifest`]=group==='sac'?await writePythonTokens(resolve(root,group,'manifest.json'),body):await writeNew(resolve(root,group,'manifest.json'),body);
}
inputs.earlyAudit=await writePlain(resolve(root,'early-audit.json'),{status:'FIXTURE_ONLY_EARLY_REPLAY',datasetIdentity:sha('fixture-early-replay'),manifestSha256:inputs.earlyManifest.sha256});
inputs.sacAudit=await writePlain(resolve(root,'sac-audit.json'),{status:'FIXTURE_ONLY_SAC_REPLAY',datasetIdentity:sha('fixture-sac-replay'),
  baseManifestSha256:inputs.earlyManifest.sha256,overlayManifestSha256:inputs.sacManifest.sha256,allStatesMasksActionsBasicTargetsAndSplitsPreserved:true});
const teacherIdentityFor=players=>sha(`fixture-v${version}-${players===3?'three-player':'hex-player'}-qualified-teacher`),teacherConfig={mode:'labels',fixture:true,labelScope:'trial',horizons:[12],responses:['medium','simple'],temperature:.12,minimaxNodes:1200,
  leafSettings:{nodeWeight:15/43,coverageWeight:8/43,reachWeight:20/43,valueTemperature:.12}};
const implementations=Object.fromEntries([`multiplayer-fixed-teacher-v${version}.mjs`,'multiplayer-heuristic-value-v2.mjs'].map(name=>{
  const path=fileURLToPath(new URL(name,import.meta.url));return[path,sourceHashes[path]];}));
const corePath=fileURLToPath(new URL(`multiplayer-fixed-teacher-v${version}.mjs`,import.meta.url));
const proposalStrategy=version===3?(await import(new URL('./multiplayer-fixed-teacher-v3.mjs',import.meta.url))).PROPOSAL_STRATEGY
  :{schema:'lifeline-fixed-candidate-proposal-strategy-v2',firstPerOrigin:1,secondPlacementPerOrigin:0,maxCandidates:4};
const strategyFields=version===3?{proposalStrategyIdentity:jsHash(proposalStrategy)}:{},protocolFields={
  teacherCore:{path:corePath,sha256:sourceHashes[corePath]},proposalStrategy,...strategyFields};
const trialProtocol={schema:`lifeline-fixed-teacher-protocol-v${version}`,config:teacherConfig,selections:trialSelection,selectionSha256:inputs.selection.sha256,exclusionsSha256:inputs.costExclusions.sha256,
  leafContractIdentity,leafEvaluationContract:LEAF_EVALUATION_CONTRACT,frozen:{'fixture-engine.js':sha('fixture-not-real-engine')},implementations,
  ...protocolFields};
inputs.qualificationTeacherProtocol=await writeNew(resolve(root,'trial','protocol.json'),trialProtocol);
function labelFor(sample){return{schema:`lifeline-fixed-candidate-label-v${version}`,...strategyFields,teacherIdentity:teacherIdentityFor(sample.playerCount),sourceIdentity:jsHash(sample.state),leafContractIdentity,complete:true,eligible:true,selectedPass:false,
  selectedPoint:[0,0],ineligibleReason:null,horizons:[12],responses:['medium','simple'],temperature:.12,legal:[0,1,2],comparisonIndices:[0,1],comparisonMask:[true,true,false,false,false,false],
  ranked:[{point:[0,0],actionIndex:0,score:.12*Math.log(3),margin:0},{point:[1,0],actionIndex:1,score:0,margin:0}],
  conditionalTarget:[{actionIndex:0,probability:.75},{actionIndex:1,probability:.25}]};}
const trialArtifacts=[],trialHashes=new Map();
for(const{sample}of trialRows){
  const proposalPath=`units/${sample.sampleId}/proposal.json`,proposal={schema:`lifeline-fixed-candidate-proposals-v${version}`,
    teacherIdentity:teacherIdentityFor(sample.playerCount),sourceIdentity:jsHash(sample.state),leafContractIdentity,actor:sample.actor,proposalStrategy,...strategyFields,
    suggestions:[{origin:'minimax',point:[0,0]},{origin:'medium-linear',point:[1,0]},{origin:'gnn-v4-placement-argmax',point:[2,0]}]};
  const proposalRef=await writeNew(resolve(root,'trial',proposalPath),{schema:`lifeline-fixed-teacher-proposal-record-v${version}`,
    identity:jsHash(trialProtocol),leafContractIdentity,proposal});trialArtifacts.push({path:proposalPath,sha256:proposalRef.sha256});
  const path=`units/${sample.sampleId}/label.json`,ref=await writeNew(resolve(root,'trial',path),
    {schema:`lifeline-fixed-teacher-label-record-v${version}`,identity:jsHash(trialProtocol),leafContractIdentity,calibrationOnly:false,label:labelFor(sample)});
  trialArtifacts.push({path,sha256:ref.sha256});trialHashes.set(sample.sampleId,{teacherLabelSha256:ref.sha256,proposalSha256:proposalRef.sha256});}
inputs.qualificationTeacherVerification=await writeNew(resolve(root,'trial','verification.json'),{schema:`lifeline-fixed-teacher-verification-v${version}`,status:'COMPLETE_CONDITIONAL_ASSEMBLY_FIXTURE_LABELS',
  mode:'labels',evidenceTier:'ASSEMBLY-FIXTURE',identity:jsHash(trialProtocol),leafContractIdentity,artifactRefs:trialArtifacts,...protocolFields});
const qp={schema:`lifeline-teacher-qualification-protocol-v${version}`,config:{recoveryFixture:true},dataIdentity:lateIdentity,selectionSha256:inputs.selection.sha256,...protocolFields,
  teacherProtocolIdentity:jsHash(trialProtocol),teacherLeafContractIdentity:leafContractIdentity,teacherLeafSettings:teacherConfig.leafSettings,
  selections:qualificationSelection.map(row=>({...row,actor:'BLACK',firstChoices:{teacher:[0,0],medium:[1,0],gnn:[2,0]},
    teacherIdentity:teacherIdentityFor(row.playerCount),...trialHashes.get(row.sampleId)}))};
qp.units=qp.selections.flatMap(selected=>['medium','simple'].flatMap(response=>['teacher','medium','gnn'].map(variant=>({
  id:`${selected.sampleId}--${response}--${variant}`,sampleId:selected.sampleId,playerCount:selected.playerCount,
  response,variant,point:selected.firstChoices[variant],actor:selected.actor}))));
inputs.qualificationProtocol=await writeNew(resolve(root,'qualification','protocol.json'),qp);
const resultRefs=[],auditRefs=[];
for(const unit of qp.units){
  const selected=qp.selections.find(row=>row.sampleId===unit.sampleId),{id,variant}=unit,value=variant==='teacher'?1:0,path=`units/${id}/result.json`;
  const result={schema:`lifeline-teacher-qualification-unit-v${version}`,identity:jsHash(qp),unitIdentity:jsHash({identity:jsHash(qp),unit}),...unit,
    sourceStateSha256:selected.sourceStateSha256,actions:[{actor:unit.actor,point:unit.point,beforeHash:selected.sourceStateSha256}],continuedPlies:0,terminal:true,truncated:false,
    outcome:{actorShare:value,shares:{BLACK:value,WHITE:1-value}},finalState:{gameOver:true}};
  const ref=await writeNew(resolve(root,'qualification',path),result);resultRefs.push({id,path,sha256:ref.sha256});
  const auditPath=`units/${id}/audit.json`,audit=await writeNew(resolve(root,'qualification',auditPath),{status:'PASS_NATIVE_QUALIFICATION_UNIT_REPLAY',identity:jsHash(qp),resultSha256:ref.sha256});
  auditRefs.push({id,path:auditPath,sha256:audit.sha256});
}
inputs.qualificationVerification=await writeNew(resolve(root,'qualification','verification.json'),{
  schema:`lifeline-teacher-qualification-verification-v${version}`,status:'COMPLETE_CONDITIONAL_ASSEMBLY_FIXTURE_QUALIFICATION',evidenceTier:'ASSEMBLY-FIXTURE',identity:jsHash(qp),
  dataIdentity:lateIdentity,selectionSha256:inputs.selection.sha256,teacherProtocolIdentity:jsHash(trialProtocol),teacherLeafContractIdentity:leafContractIdentity,
  teacherLeafSettings:teacherConfig.leafSettings,...protocolFields,trialCoverage:trialSelection.map(row=>({sampleId:row.sampleId,playerCount:row.playerCount,complete:true,eligible:true,selectedPass:false})),
  completed:48,audited:48,resultRefs,auditRefs,qualificationGate:{status:'PASS_DEVELOPMENT_TEACHER_QUALIFICATION',
    checks:{all48NaturalTerminals:true,allPairedComparisonsComplete:true,aboveMediumUnderEachResponse:true,aboveGnnUnderEachResponse:true},
    byResponse:['medium','simple'].map(response=>({response,completePairs:8,teacherMinusMedium:1,teacherMinusGnn:1}))}});
const fullRows=lateRows.filter(row=>row.sample.ply!==97),fullProtocol={...trialProtocol,config:{...teacherConfig,labelScope:'full'},selections:fullRows.map(descriptor),
  qualificationIdentity:jsHash(qp),qualificationTeacherProtocolIdentity:jsHash(trialProtocol),sourceLateDatasetIdentity:lateIdentity};
inputs.fullLabelProtocol=await writeNew(resolve(root,'full','protocol.json'),fullProtocol);
const fullArtifacts=[];
for(const{sample}of fullRows){const path=`units/${sample.sampleId}/label.json`,ref=await writeNew(resolve(root,'full',path),
  {schema:`lifeline-fixed-teacher-label-record-v${version}`,identity:jsHash(fullProtocol),leafContractIdentity,calibrationOnly:false,label:labelFor(sample)});fullArtifacts.push({path,sha256:ref.sha256});}
inputs.fullLabelVerification=await writeNew(resolve(root,'full','verification.json'),{schema:`lifeline-fixed-teacher-verification-v${version}`,status:'COMPLETE_CONDITIONAL_ASSEMBLY_FIXTURE_LABELS',
  mode:'labels',evidenceTier:'ASSEMBLY-FIXTURE',identity:jsHash(fullProtocol),leafContractIdentity,exhaustedCells:0,artifactRefs:fullArtifacts,...protocolFields});
const config={schema:'lifeline-multiplayer-conditional-assembly-config-v2',fixture:true,teacherVersion:version,inputs},configPath=resolve(root,'config.json');await writePlain(configPath,config);
const output=resolve(root,'assembled'),manifest=await assembleConditional(configPath,output),audit=await verifyConditionalAssembly(output,resolve(root,'audit.json'));
assert.equal(audit.status,'PASS_CONDITIONAL_ASSEMBLY_FIXTURE_V2');assert.equal(audit.samples,42);assert.equal(audit.heldoutBodiesRead,0);assert.equal(audit.omissions.length,4);
assert.notEqual(manifest.teacherIdentitiesByPlayerCount[3],manifest.teacherIdentitiesByPlayerCount[4]);
const cases=[{name:'clean-fixture-source-join',passed:true},{name:'heldout-body-not-present-and-not-opened',passed:true},{name:'six-three-one-sampler-buckets',passed:true},{name:'player-count-specific-qualified-teacher-identities',passed:true}];
const ioReader=createReader(),pythonParsed=JSON.parse(await readFile(inputs.sacManifest.path,'utf8')),{integrity:pythonIntegrity,...pythonBody}=pythonParsed;
assert.notEqual(jsHash(pythonBody),pythonIntegrity);await ioReader.read(inputs.sacManifest);cases.push({name:'python-raw-number-token-seal',passed:true});
const nativeRef=await writeNew(resolve(root,'native-numeric.json'),{values:[1,1e-7,1e-6,1e20,1e21,-0,1.25]});await ioReader.read(nativeRef);cases.push({name:'javascript-native-number-seal',passed:true});
for(const[source,name]of[[inputs.sacManifest,'python-corrupt-seal'],[nativeRef,'javascript-corrupt-seal']]){
  const raw=(await readFile(source.path,'utf8')).replace(/"integrity":"[a-f0-9]{64}"/,`"integrity":"${'0'.repeat(64)}"`),path=resolve(root,`${name}.json`);
  await writeFile(path,raw,{flag:'wx'});await assert.rejects(ioReader.read({path,sha256:sha(raw)}),/Corrupt sealed/);cases.push({name,passed:true});
}
async function rejectInput(name,inputName,mutate,pattern){
  const changed=structuredClone(config),document=await createReader().read(inputs[inputName],{sealed:!['canonicalAudit','earlyAudit','sacAudit'].includes(inputName)});
  mutate(document);changed.inputs[inputName]=await writeNew(resolve(root,'negative-inputs',`${name}.json`),document);
  const path=resolve(root,'negative-configs',`${name}.json`);await writePlain(path,changed);
  await assert.rejects(assembleConditional(path,resolve(root,`rejected-${name}`)),pattern);cases.push({name,passed:true});
}
await rejectInput('full-scope-cannot-be-trial','fullLabelProtocol',row=>{row.config.labelScope='trial';});
await rejectInput('changed-qualified-leaf-settings','fullLabelProtocol',row=>{row.config.leafSettings.reachWeight+=.01;});
await rejectInput('qualification-generic-pass-rejected','qualificationVerification',row=>{row.status='PASS_FAKE';});
await rejectInput('qualification-47-audits-rejected','qualificationVerification',row=>{row.audited=47;});
await rejectInput('qualification-negative-gate-rejected','qualificationVerification',row=>{row.qualificationGate.checks.aboveGnnUnderEachResponse=false;});
await rejectInput('old-v1-full-label-proof-rejected','fullLabelVerification',row=>{row.schema='lifeline-fixed-teacher-verification-v1';});
await rejectInput('stale-early-replay-audit','earlyAudit',row=>{row.manifestSha256='0'.repeat(64);});
if(version===3)await rejectInput('changed-proposal-strategy-identity','qualificationVerification',row=>{row.proposalStrategyIdentity='0'.repeat(64);},/Proposal strategy identity mismatch/);
async function rejectQualification(name,mutateProtocol,mutateResult,pattern){
  const destination=resolve(root,`qualification-${name}`);await cp(resolve(root,'qualification'),destination,{recursive:true,errorOnExist:true,force:false});
  const changed=structuredClone(config),protocol=await createReader().readPath(resolve(destination,'protocol.json')),
    proof=await createReader().readPath(resolve(destination,'verification.json'));
  if(mutateProtocol){mutateProtocol(protocol);proof.identity=jsHash(protocol);}
  if(mutateResult){const ref=proof.resultRefs[0],path=resolve(destination,ref.path),result=await createReader().readPath(path);mutateResult(result);
    await writeFile(path,`${JSON.stringify(seal(result))}\n`);ref.sha256=sha(await readFile(path));}
  for(const[name,body]of[['protocol',protocol],['verification',proof]]){
    const path=resolve(destination,`${name}.json`);await writeFile(path,`${JSON.stringify(seal(body))}\n`);
    changed.inputs[name==='protocol'?'qualificationProtocol':'qualificationVerification']={path,sha256:sha(await readFile(path))};}
  const changedConfig=await writePlain(resolve(root,'negative-configs',`${name}.json`),changed);
  await assert.rejects(assembleConditional(changedConfig.path,resolve(root,`rejected-${name}`)),pattern);
  // Rebind the copied output to the same tampered input chain so the auditor
  // reaches this semantic check instead of rejecting a stale outer file hash.
  const outputCopy=resolve(root,`audit-rejected-${name}`);await cp(output,outputCopy,{recursive:true,errorOnExist:true,force:false});
  const path=resolve(outputCopy,'manifest.json'),m=await createReader().readPath(path);
  m.configRef=changedConfig;m.configSha256=changedConfig.sha256;m.inputs=structuredClone(changed.inputs);m.identityBody.inputs=structuredClone(m.inputs);
  m.identity=stableHash(m.identityBody);await writeFile(path,`${JSON.stringify(seal(m))}\n`);
  await assert.rejects(verifyConditionalAssembly(outputCopy,resolve(outputCopy,'must-not-pass.json')),pattern);
  cases.push({name,passed:true,assemblerAndIndependentAuditor:true});
}
await rejectQualification('changed-qualified-first-choice',protocol=>{protocol.selections[0].firstChoices.teacher=[1,0];},null,/Qualification first choice differs/);
await rejectQualification('changed-qualified-unit-identity',null,result=>{result.unitIdentity='0'.repeat(64);},/Qualification unit identity mismatch/);
await rejectQualification('changed-qualified-initial-state',null,result=>{result.actions[0].beforeHash='0'.repeat(64);},/Qualification initial state mismatch/);
const realConfig={...config,fixture:false},realPath=resolve(root,'real-with-fixture-evidence.json');await writePlain(realPath,realConfig);
await assert.rejects(assembleConditional(realPath,resolve(root,'real-rejected')));cases.push({name:'fixture-cannot-enter-real-assembly',passed:true});
const alias=structuredClone(config);alias.inputs.qualificationProtocol={path:resolve(root,'late','episodes/heldout-must-not-exist.json'),sha256:sha('heldout-unopened')};
const aliasPath=resolve(root,'heldout-alias.json');await writePlain(aliasPath,alias);await assert.rejects(assembleConditional(aliasPath,resolve(root,'heldout-alias-rejected')),/Heldout/);cases.push({name:'heldout-alias-refused-before-file-open',passed:true});

async function rejectOutput(name,mutate){
  const destination=resolve(root,`tampered-${name}`);await cp(output,destination,{recursive:true,errorOnExist:true,force:false});
  const manifestPath=resolve(destination,'manifest.json'),m=await createReader().readPath(manifestPath),record=m.episodes.find(row=>row.sourceGroup==='late'&&row.split==='train');
  const episodePath=resolve(destination,record.path),episode=await createReader().readPath(episodePath);mutate(m,episode);
  await writeFile(episodePath,`${JSON.stringify(seal(episode))}\n`);record.sha256=sha(await readFile(episodePath));record.samples=episode.samples.length;record.split=episode.split;
  m.identityBody.episodes=structuredClone(m.episodes);m.identity=stableHash(m.identityBody);await writeFile(manifestPath,`${JSON.stringify(seal(m))}\n`);
  await assert.rejects(verifyConditionalAssembly(destination,resolve(destination,'must-not-pass.json')));cases.push({name,passed:true});
}
await rejectOutput('source-sample-hash-corruption',(_,episode)=>{episode.samples[0].sourceRef.sampleSha256='0'.repeat(64);});
await rejectOutput('v1-label-cannot-enter-v2',(_,episode)=>{episode.samples[0].conditionalLabel.schema='lifeline-fixed-candidate-label-v1';});
await rejectOutput('wrong-player-count-teacher-rejected',(_,episode)=>{episode.samples[0].conditionalLabel.teacherIdentity=teacherIdentityFor(4);});
await rejectOutput('uncompared-legal-target-rejected',(_,episode)=>{episode.samples[0].conditionalLabel.conditionalTarget.push({actionIndex:2,probability:0});});
await rejectOutput('full-target-on-conditional-row-rejected',(_,episode)=>{episode.samples[0].target=[.75,.25,0,0,0,0];});
await rejectOutput('whole-trajectory-split-change-rejected',(_,episode)=>{episode.split='validation';});
await rejectOutput('dropped-eligible-source-rejected',(_,episode)=>{episode.samples.shift();});
await rejectOutput('protocol-identity-alias-rejected',m=>{m.fullLabelProtocolIdentity=m.qualificationTeacherProtocolIdentity;m.identityBody.fullLabelProtocolIdentity=m.fullLabelProtocolIdentity;});
for(const[path,expected]of Object.entries(sourceHashes))assert.equal(sha(await readFile(path)),expected,'Source drift during fixture');
const report={schema:'lifeline-conditional-assembly-fixture-verification-v2',status:'PASS_CONDITIONAL_ASSEMBLY_FIXTURE_CONTRACTS_V2',cases,sourceHashes,
  fixtureRoot:root,teacherVersion:version,elapsedMs:performance.now()-started,samples:audit.samples,episodes:audit.episodes,qualificationUnits:48,heldoutBodiesRead:0,
  realTrainingGate:'CLOSED',limits:['Synthetic six-node records only; no real teacher or native rules run.','Python number tokens exercised without importing Torch or running Python.','No real full-label, qualification, fitting, CUDA recovery or strength result.']};
await writeNew(reportPath,report);console.log(JSON.stringify({status:report.status,cases:cases.length,elapsedMs:report.elapsedMs,samples:report.samples}));
