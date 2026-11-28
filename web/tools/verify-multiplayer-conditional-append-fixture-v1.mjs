// Synthetic contract exercise only. Reuses immutable fixture inputs; never
// opens heldout bodies, invokes an engine policy, imports Torch, or fits a model.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assembleConditional } from './assemble-multiplayer-conditional-v2.mjs';
import { verifyConditionalAssembly } from './verify-multiplayer-conditional-assembly-v2.mjs';
import { createReader, jsHash, stableHash, sha, writeNew } from './multiplayer-conditional-io-v2.mjs';

const [sourceArg,rootArg,reportArg]=process.argv.slice(2);assert(sourceArg&&rootArg&&reportArg);
const root=resolve(rootArg),reportPath=resolve(reportArg),started=performance.now();
const sourceConfigPath=resolve(sourceArg,'config.json'),reader=createReader();
const sourceConfig=await reader.readPath(sourceConfigPath,{sealed:false});
assert.equal(sourceConfig.fixture,true);assert.equal(sourceConfig.teacherVersion,3);assert(!sourceConfig.qualificationEvidence);
const sourceNames=['multiplayer-conditional-io-v2.mjs','assemble-multiplayer-conditional-v2.mjs',
  'multiplayer-conditional-append-v1.mjs','verify-multiplayer-conditional-assembly-v2.mjs',
  'verify-multiplayer-conditional-append-v1.mjs','verify-multiplayer-conditional-append-fixture-v1.mjs'];
const sourceHashes=Object.fromEntries(await Promise.all(sourceNames.map(async name=>{
  const path=fileURLToPath(new URL(name,import.meta.url));return[path,sha(await readFile(path))];})));
await mkdir(root,{recursive:false});
const qp=await reader.read(sourceConfig.inputs.qualificationProtocol),qv=await reader.read(sourceConfig.inputs.qualificationVerification);
const full=await reader.read(sourceConfig.inputs.fullLabelProtocol),fv=await reader.read(sourceConfig.inputs.fullLabelVerification);
const parentResults=new Map(),fullLabels=new Map();
for(const ref of qv.resultRefs)parentResults.set(ref.id,await reader.read({path:resolve(dirname(sourceConfig.inputs.qualificationProtocol.path),ref.path),sha256:ref.sha256}));
for(const ref of fv.artifactRefs)fullLabels.set(ref.path,await reader.read({path:resolve(dirname(sourceConfig.inputs.fullLabelProtocol.path),ref.path),sha256:ref.sha256}));
const checks={all48NaturalTerminals:true,allPairedComparisonsComplete:true,aboveMediumUnderEachResponse:true,aboveGnnUnderEachResponse:true};
const byResponse=['medium','simple'].map(response=>({response,completePairs:8,teacherMinusMedium:1,teacherMinusGnn:1}));
const contextFields=['dataIdentity','selectionSha256','teacherProtocolIdentity','teacherLeafContractIdentity','teacherLeafSettings','teacherCore','proposalStrategy','proposalStrategyIdentity'];

async function build(name,hooks={}){
  const destination=resolve(root,name),config=structuredClone(sourceConfig),parent=structuredClone(qp),parentProof=structuredClone(qv);
  config.qualificationEvidence='native-v3-append-v1';
  parent.config.maxContinuedPlies=0;parent.frozen=structuredClone(full.frozen);parent.responseContract='synthetic-fixed-actor-medium-other-response';
  hooks.parent?.(parent);const parentIdentity=jsHash(parent);
  config.inputs.qualificationProtocol=await writeNew(resolve(destination,'parent','protocol.json'),parent);
  parentProof.identity=parentIdentity;parentProof.resultRefs=[];parentProof.auditRefs=[];
  const parents=new Map();
  for(const unit of parent.units){
    const r=structuredClone(parentResults.get(unit.id));Object.assign(r,unit,{identity:parentIdentity,unitIdentity:jsHash({identity:parentIdentity,unit})});
    if(unit.id===parent.units[0].id){r.terminal=false;r.truncated=true;r.outcome=null;r.finalState={gameOver:false,fixtureSuffixStart:unit.id};}
    hooks.parentResult?.(r,unit,parent);
    r.actions.at(-1).afterHash=jsHash(r.finalState);
    const relative=`units/${unit.id}/result.json`,resultRef=await writeNew(resolve(destination,'parent',relative),r);
    parentProof.resultRefs.push({id:unit.id,path:relative,sha256:resultRef.sha256});
    const audit={status:'PASS_NATIVE_QUALIFICATION_UNIT_REPLAY',identity:parentIdentity,resultSha256:resultRef.sha256,
      actions:r.actions.length,terminal:r.terminal,actorShare:r.outcome?.actorShare??null};
    const auditRelative=`units/${unit.id}/audit.json`,auditRef=await writeNew(resolve(destination,'parent',auditRelative),audit);
    parentProof.auditRefs.push({id:unit.id,path:auditRelative,sha256:auditRef.sha256});parents.set(unit.id,{result:r,resultRef,auditRef});
  }
  parentProof.qualificationGate={status:'FAIL_DEVELOPMENT_TEACHER_QUALIFICATION',checks:{...checks,all48NaturalTerminals:false,allPairedComparisonsComplete:false},byResponse:[]};
  config.inputs.qualificationVerification=await writeNew(resolve(destination,'parent','verification.json'),parentProof);
  const link={root:resolve(destination,'parent'),protocolPath:config.inputs.qualificationProtocol.path,protocolSha256:config.inputs.qualificationProtocol.sha256,
    protocolIdentity:parentIdentity,verificationPath:config.inputs.qualificationVerification.path,verificationSha256:config.inputs.qualificationVerification.sha256};
  const fields=Object.fromEntries(contextFields.map(key=>[key,parent[key]]));
  const ap={schema:'lifeline-teacher-qualification-append-protocol-v1',config:{recoveryFixture:true,fixtureParentMaximumPlies:0,maxAdditionalPlies:1,maxTotalContinuedPlies:1},
    ...fields,parentQualification:link,selections:parent.selections,frozen:parent.frozen,responseContract:parent.responseContract,
    units:parent.units.map(unit=>{const entry=parents.get(unit.id),r=entry.result;return{...unit,sourceStateSha256:r.sourceStateSha256,parentResult:entry.resultRef,parentAudit:entry.auditRef,
      parentFinalStateSha256:jsHash(r.finalState),parentActionsSha256:jsHash(r.actions),parentContinuedPlies:r.continuedPlies,prefixActions:r.actions.length,inheritedTerminal:r.terminal&&!r.truncated};})};
  hooks.appendProtocol?.(ap);const identity=jsHash(ap);
  config.inputs.qualificationAppendProtocol=await writeNew(resolve(destination,'append','protocol.json'),ap);
  const av={schema:'lifeline-teacher-qualification-append-verification-v1',status:'COMPLETE_CONDITIONAL_ASSEMBLY_FIXTURE_APPEND_QUALIFICATION',evidenceTier:'ASSEMBLY-FIXTURE',
    identity,...fields,parentQualification:link,completed:48,audited:48,inheritedTerminals:47,continuedUnits:1,suffixReplayedUnits:1,actions:1,resultRefs:[],auditRefs:[],
    qualificationGate:{status:'PASS_DEVELOPMENT_TEACHER_QUALIFICATION',checks,byResponse}};
  for(const unit of ap.units){
    const parentResult=parents.get(unit.id).result,original=parentResults.get(unit.id),finalState=structuredClone(original.finalState),outcome=structuredClone(parentResult.outcome??original.outcome);
    const suffixActions=unit.inheritedTerminal?[]:[{actor:unit.actor,point:null,beforeHash:jsHash(parentResult.finalState),afterHash:jsHash(finalState)}];
    const r={schema:'lifeline-teacher-qualification-append-unit-v1',identity,unitIdentity:jsHash({identity,unit}),...unit,suffixActions,
      appendedPlies:suffixActions.length,continuedPlies:parentResult.continuedPlies+suffixActions.length,terminal:true,truncated:false,outcome,finalState};
    hooks.appendResult?.(r,unit,ap);
    const relative=`units/${unit.id}/result.json`,rr=await writeNew(resolve(destination,'append',relative),r);av.resultRefs.push({id:unit.id,path:relative,sha256:rr.sha256});
    const a={schema:'lifeline-teacher-qualification-append-native-audit-v1',status:'PASS_NATIVE_APPEND_QUALIFICATION_UNIT_PROVENANCE',identity,unitIdentity:r.unitIdentity,
      kind:unit.inheritedTerminal?'inherited-parent-native-audit':'replayed-suffix-from-parent-native-audit',resultSha256:rr.sha256,parentResultSha256:unit.parentResult.sha256,
      parentAuditSha256:unit.parentAudit.sha256,parentFinalStateSha256:unit.parentFinalStateSha256,parentActionsSha256:unit.parentActionsSha256,
      prefixActions:unit.prefixActions,suffixActions:r.suffixActions.length,terminal:r.terminal,actorShare:r.outcome?.actorShare??null};
    hooks.appendAudit?.(a,unit);
    const auditRelative=`units/${unit.id}/audit.json`,ar=await writeNew(resolve(destination,'append',auditRelative),a);av.auditRefs.push({id:unit.id,path:auditRelative,sha256:ar.sha256});
  }
  hooks.appendProof?.(av);
  config.inputs.qualificationAppendVerification=await writeNew(resolve(destination,'append','verification.json'),av);
  const provenance={schema:'lifeline-conditional-qualification-provenance-v1',kind:'native-v3-append-v1',baseProtocolIdentity:parentIdentity,
    baseVerificationSha256:config.inputs.qualificationVerification.sha256,baseGateStatus:parentProof.qualificationGate.status,acceptedProtocolIdentity:identity,
    appendProtocolRef:config.inputs.qualificationAppendProtocol,appendVerificationRef:config.inputs.qualificationAppendVerification,inheritedTerminals:47,continuedUnits:1,suffixActions:1};
  const fp={...structuredClone(full),qualificationIdentity:identity,qualificationProvenance:provenance};hooks.full?.(fp);
  const fullIdentity=jsHash(fp),proof=structuredClone(fv);proof.identity=fullIdentity;proof.artifactRefs=[];
  config.inputs.fullLabelProtocol=await writeNew(resolve(destination,'full','protocol.json'),fp);
  for(const[path,value]of fullLabels){const wrapper={...structuredClone(value),identity:fullIdentity},ref=await writeNew(resolve(destination,'full',path),wrapper);proof.artifactRefs.push({path,sha256:ref.sha256});}
  config.inputs.fullLabelVerification=await writeNew(resolve(destination,'full','verification.json'),proof);
  // Configuration is intentionally unsealed, matching the real CLI contract.
  const configPath=resolve(destination,'config.json');await writeFile(configPath,`${JSON.stringify(config)}\n`,{flag:'wx'});
  return{configPath,output:resolve(destination,'assembled'),auditPath:resolve(destination,'audit.json'),provenance,config};
}

const nativeOutput=resolve(root,'native-control'),nativeManifest=await assembleConditional(sourceConfigPath,nativeOutput);
const nativeAudit=await verifyConditionalAssembly(nativeOutput,resolve(root,'native-audit.json'));
assert.equal(nativeAudit.samples,42);assert.equal(nativeManifest.qualificationProvenance.kind,'native-v3');
const positive=await build('positive'),manifest=await assembleConditional(positive.configPath,positive.output);
const audit=await verifyConditionalAssembly(positive.output,positive.auditPath);
assert.equal(audit.status,'PASS_CONDITIONAL_ASSEMBLY_FIXTURE_V2');assert.equal(audit.samples,42);assert.equal(audit.episodes,18);assert.equal(audit.heldoutBodiesRead,0);
assert.deepEqual(manifest.qualificationProvenance,positive.provenance);
const helperPath=fileURLToPath(new URL('./verify-multiplayer-conditional-append-v1.mjs',import.meta.url));assert.equal(audit.files[helperPath],sourceHashes[helperPath]);
const cases=[{name:'native-v3-control',passed:true},{name:'explicit-append-provenance-positive',passed:true},{name:'47-inherited-one-suffix',passed:true},
  {name:'heldout-body-unopened',passed:true},{name:'independent-helper-in-loader-audited-files',passed:true}];
for(const[name,hooks,expected]of[
  ['parent-digest-drift',{appendProtocol:p=>{p.units[0].parentFinalStateSha256='0'.repeat(64);}}],
  ['fixed-first-choice-swap',{parent:p=>{p.selections[0].firstChoices.teacher=[1,0];p.units[0].point=[1,0];}},/Qualification first choice differs/],
  ['inherited-outcome-forged',{appendResult:(r,u)=>{if(u.inheritedTerminal){r.outcome.actorShare=.5;r.outcome.shares.BLACK=.5;}}}],
  ['inherited-final-state-forged',{appendResult:(r,u)=>{if(u.inheritedTerminal)r.finalState.changed=true;}}],
  ['suffix-start-forged',{appendResult:(r,u)=>{if(!u.inheritedTerminal)r.suffixActions[0].beforeHash='0'.repeat(64);}}],
  ['suffix-end-forged',{appendResult:(r,u)=>{if(!u.inheritedTerminal)r.suffixActions[0].afterHash='0'.repeat(64);}}],
  ['missing-unit',{appendProtocol:p=>{p.units.pop();}}],
  ['full-omits-provenance',{full:p=>{delete p.qualificationProvenance;}},/Full labels must retain explicit append provenance/],
  ['wrong-original-source-state',{appendProtocol:p=>{p.units[0].sourceStateSha256='0'.repeat(64);}}],
  ['wrong-fixture-parent-cap',{appendProtocol:p=>{p.config.fixtureParentMaximumPlies=1;}}],
  ['wrong-audit-kind',{appendAudit:(a,u)=>{if(!u.inheritedTerminal)a.kind='inherited-parent-native-audit';}}],
  ['false-recomputed-gate',{appendProof:p=>{p.qualificationGate=structuredClone(p.qualificationGate);p.qualificationGate.byResponse[0].teacherMinusMedium=.5;}},/Final qualification paired margin mismatch/],
]){
  const item=await build(name,hooks);
  const assemblerFailure=expected??/multiplayer-conditional-append-v1\.mjs/;
  await assert.rejects(assembleConditional(item.configPath,item.output),error=>assemblerFailure.test(error.stack));
  // Independently test the source join by replacing all manifest input/config
  // identities with this fully resealed case, retaining the output rows. The
  // auditor must reach and reject the malformed provenance before row loading.
  const body=structuredClone(manifest),configBytes=await readFile(item.configPath);
  body.inputs=item.config.inputs;body.configRef={path:item.configPath,sha256:sha(configBytes)};body.configSha256=sha(configBytes);
  body.identityBody.inputs=body.inputs;
  body.identity=stableHash(body.identityBody);
  const auditRoot=resolve(root,`audit-negative-${name}`);await writeNew(resolve(auditRoot,'manifest.json'),body);
  const auditorFailure=expected??/verify-multiplayer-conditional-append-v1\.mjs/;
  await assert.rejects(verifyConditionalAssembly(auditRoot,resolve(auditRoot,'audit.json')),error=>auditorFailure.test(error.stack));
  cases.push({name,assemblerRejected:true,independentAuditorRejected:true,rejectionScope:expected?.source??'append-helper',passed:true});
}
for(const[path,expected]of Object.entries(sourceHashes))assert.equal(sha(await readFile(path)),expected,'Source drift during append fixture');
const report={schema:'lifeline-conditional-append-fixture-verification-v1',status:'PASS_CONDITIONAL_APPEND_FIXTURE_CONTRACTS_V1',fixture:true,cases,
  verificationCommand:[process.execPath,...process.argv.slice(1)],
  sourceHashes,inputFiles:reader.files,native:{samples:nativeAudit.samples,episodes:nativeAudit.episodes},append:{samples:audit.samples,episodes:audit.episodes,
    inheritedTerminals:47,continuedUnits:1,suffixActions:1,heldoutBodiesRead:0,manifestSha256:audit.manifestSha256},
  output:positive.output,audit:positive.auditPath,durationSeconds:(performance.now()-started)/1000,
  limits:['Synthetic source/qualification/append provenance only. No native rule replay, real qualification, training, recovery, model strength or promotion claim.']};
await writeNew(reportPath,report);console.log(JSON.stringify({status:report.status,cases:cases.length,durationSeconds:report.durationSeconds,output:positive.output,audit:positive.auditPath}));
