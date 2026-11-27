// Synthetic adapter test only; no native game, search, Torch or real labels.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, cp, link, symlink } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReader, jsHash, stableHash, sha, seal, writeNew } from './multiplayer-conditional-io-v2.mjs';
import { assembleHeuristic } from './assemble-multiplayer-heuristic-v1.mjs';
import { verifyHeuristicAssembly } from './verify-multiplayer-heuristic-assembly-v1.mjs';
import { PROPOSAL_STRATEGY, leafContractIdentity, LEAF_EVALUATION_CONTRACT } from './multiplayer-fixed-teacher-v3.mjs';
import { createHeuristicReader } from './multiplayer-heuristic-io-v1.mjs';

const [sourceArg,rootArg,reportArg]=process.argv.slice(2);assert(sourceArg&&rootArg&&reportArg);
const root=resolve(rootArg),reportPath=resolve(reportArg),started=performance.now(),checks=[],reader=createReader();
const FLAGS={teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true};
const sources=['assemble-multiplayer-heuristic-v1.mjs','verify-multiplayer-heuristic-assembly-v1.mjs','verify-multiplayer-heuristic-assembly-fixture-v1.mjs','multiplayer-conditional-io-v2.mjs','multiplayer-heuristic-io-v1.mjs','multiplayer-fixed-teacher-v3.mjs'];
const sourceHashes=Object.fromEntries(await Promise.all(sources.map(async name=>[fileURLToPath(new URL(name,import.meta.url)),sha(await readFile(new URL(name,import.meta.url)))])));
const tick=()=>assert(performance.now()-started<25000,'Synthetic assembly exceeded 25-second internal limit');
const plain=async(path,body)=>{await mkdir(dirname(path),{recursive:true});await writeFile(path,JSON.stringify(body)+'\n',{flag:'wx'});return{path,sha256:sha(await readFile(path))};};
const ref=async path=>({path,sha256:sha(await readFile(path))});
await mkdir(root,{recursive:false});
const oldConfig=JSON.parse(await readFile(resolve(sourceArg,'config.json'),'utf8'));
const inputs=Object.fromEntries(['lateManifest','canonicalAudit','selection','costExclusions','earlyManifest','earlyAudit','sacManifest','sacAudit'].map(name=>[name,oldConfig.inputs[name]]));
const late=await reader.read(inputs.lateManifest),selection=await reader.read(inputs.selection),excluded=await reader.read(inputs.costExclusions),rows=[];
const blocked=new Set(excluded.selections.map(row=>row.sampleId));
for(const episodeRef of late.episodes){if(episodeRef.split==='heldout')continue;const path=resolve(dirname(inputs.lateManifest.path),episodeRef.path),episode=await reader.read({path,sha256:episodeRef.sha256});
  for(const sample of episode.samples)if(!blocked.has(sample.sampleId))rows.push({sample,path,episodeSha256:episodeRef.sha256});}
const settings={horizons:[12,24],responses:['medium','simple'],temperature:.12,minimaxNodes:1200,leafSettings:{nodeWeight:15/43,coverageWeight:8/43,reachWeight:20/43,valueTemperature:.12}};
const corePath=fileURLToPath(new URL('./multiplayer-fixed-teacher-v3.mjs',import.meta.url)),core={path:corePath,sha256:sourceHashes[corePath]};
const common={teacherCore:core,proposalStrategy:PROPOSAL_STRATEGY,proposalStrategyIdentity:jsHash(PROPOSAL_STRATEGY),leafContractIdentity,leafEvaluationContract:LEAF_EVALUATION_CONTRACT,frozen:{fixture:true}};
const trial={schema:'lifeline-fixed-teacher-protocol-v3',config:{...settings,fixture:true,labelScope:'trial',mode:'labels'},...common};
const exhaustiveSelectionRef=await writeNew(resolve(root,'exhaustive-selection.json'),{schema:'fixture-exhaustive-selection-v1',sampleIds:rows.map(row=>row.sample.sampleId)});
const full={schema:'lifeline-heuristic-distillation-unqualified-protocol-v1',...FLAGS,config:{...settings,fixture:true},...common,exhaustiveSelectionRef};
const trialProtocolRef={...await writeNew(resolve(root,'trial/protocol.json'),trial),identity:jsHash(trial)},protocolRef={...await writeNew(resolve(root,'full/protocol.json'),full),identity:jsHash(full)};
const teacherIdentitiesByPlayerCount=Object.fromEntries([3,4,5,6].map(p=>[p,sha(`unqualified-fixture-${p}`)]));
const qualificationFailureRefs=[await writeNew(resolve(root,'failed-qualification.json'),{fixture:true,status:'FAIL_DEVELOPMENT_TEACHER_QUALIFICATION'}),await writeNew(resolve(root,'failed-append.json'),{fixture:true,status:'STOPPED_WITH_TRUNCATIONS'})];
const entries=[];
for(const{sample,path,episodeSha256}of rows){tick();
  const inherited=selection.trial.some(row=>row.sampleId===sample.sampleId),parentRef=inherited?trialProtocolRef:protocolRef;
  const prefix=inherited?'lifeline-fixed-teacher':'lifeline-heuristic-distillation-unqualified',suffix=inherited?'v3':'v1';
  const directory=resolve(root,inherited?'trial':'full','units',sample.sampleId),teacherIdentity=teacherIdentitiesByPlayerCount[sample.playerCount],sourceIdentity=jsHash(sample.state);
  const candidates=[{point:[0,0],actionIndex:0,origins:['minimax']},{point:[1,0],actionIndex:1,origins:['medium']}];
  const proposal={schema:'lifeline-fixed-candidate-proposals-v3',teacherIdentity,sourceIdentity,leafContractIdentity,proposalStrategyIdentity:jsHash(PROPOSAL_STRATEGY),proposalStrategy:PROPOSAL_STRATEGY,
    candidates,actor:sample.actor,validPositions:sample.validPositions,legal:sample.legal,suggestions:[{origin:'minimax',point:[0,0],scoreBound:'exact',completedDepth:1},{origin:'minimax-placement-rank2',point:[1,0],scoreBound:'upper',completedDepth:1}]};
  const proposalRef=await writeNew(resolve(directory,'proposal.json'),{schema:`${prefix}-proposal-record-${suffix}`,identity:parentRef.identity,leafContractIdentity,proposal});
  const cellRefs=[],budgetRefs=[];
  for(const[candidateIndex,candidate]of candidates.entries())for(const horizon of settings.horizons)for(const response of settings.responses){
    const cellIdentity=jsHash({teacher:teacherIdentity,sourceIdentity,point:candidate.point,response,horizon});
    const budget=await writeNew(resolve(directory,`budget-${candidateIndex}-${horizon}-${response}.json`),{schema:`${prefix}-cell-absolute-budget-${suffix}`,identity:parentRef.identity,cellIdentity,createdEpochMs:70000,timeMs:30000,originalDeadlineEpochMs:100000,noResumeBudgetExtension:true});budgetRefs.push(budget);
    const cell={schema:'lifeline-fixed-teacher-cell-v3',cellIdentity,teacherIdentity,sourceIdentity,leafContractIdentity,point:candidate.point,response,horizon,complete:true,continuedPlies:horizon,terminal:false,
      scoreKind:'heuristic-nonterminal',score:candidateIndex===0?.12*Math.log(3):0,margin:0};
    cellRefs.push(await writeNew(resolve(directory,`cell-${candidateIndex}-${horizon}-${response}.json`),{schema:`${prefix}-cell-record-${suffix}`,identity:parentRef.identity,leafContractIdentity,cellBudgetSha256:budget.sha256,status:'COMPLETE',cell}));
  }
  const label={schema:'lifeline-fixed-candidate-label-v3',teacherIdentity,sourceIdentity,leafContractIdentity,proposalStrategyIdentity:jsHash(PROPOSAL_STRATEGY),complete:true,eligible:true,selectedPass:false,selectedPoint:[0,0],ineligibleReason:null,
    horizons:settings.horizons,responses:settings.responses,temperature:.12,legal:sample.legal,comparisonIndices:[0,1],comparisonMask:sample.validPositions.map((_,i)=>i<2),
    ranked:candidates.map((candidate,i)=>({...candidate,score:i===0?.12*Math.log(3):0,margin:0})),conditionalTarget:[{actionIndex:0,probability:.75},{actionIndex:1,probability:.25}]};
  const labelRef=await writeNew(resolve(directory,'label.json'),{schema:`${prefix}-label-record-${suffix}`,identity:parentRef.identity,leafContractIdentity,calibrationOnly:false,label});
  entries.push({sampleRef:{sampleId:sample.sampleId,split:sample.split,playerCount:sample.playerCount,ply:sample.ply,path,trajectoryId:sample.trajectoryId,episodeSha256,sampleSha256:jsHash(sample),modelObservationHash:sample.modelObservationHash},
    origin:{kind:inherited?'inherited-v3-trial':'new-unqualified-v1',protocolRef:parentRef,proposalRef,labelRef,cellRefs,budgetRefs},status:'complete-eligible',fitEligible:true});
}
const artifactRefs=entries.filter(entry=>entry.origin.kind==='inherited-v3-trial').flatMap(entry=>[entry.origin.proposalRef,entry.origin.labelRef,...entry.origin.cellRefs,...entry.origin.budgetRefs]).map(ref=>({path:relative(resolve(root,'trial'),ref.path).replaceAll('\\','/'),sha256:ref.sha256}));
const trialVerificationRef=await writeNew(resolve(root,'trial/verification.json'),{schema:'lifeline-fixed-teacher-verification-v3',identity:jsHash(trial),status:'COMPLETE_CONDITIONAL_ASSEMBLY_FIXTURE_LABELS',artifactRefs});
const union={schema:'lifeline-heuristic-distillation-unqualified-manifest-v1',...FLAGS,fixture:true,sourceLateDatasetIdentity:late.identity,sourceManifestRef:inputs.lateManifest,
  canonicalAuditRef:inputs.canonicalAudit,selectionRef:inputs.selection,exhaustiveSelectionRef,costExclusionsRef:inputs.costExclusions,trialProtocolRef,trialVerificationRef,protocolRef,
  teacherIdentitiesByPlayerCount,teacherCore:core,proposalStrategy:PROPOSAL_STRATEGY,proposalStrategyIdentity:jsHash(PROPOSAL_STRATEGY),teacherLeafContractIdentity:leafContractIdentity,
  teacherLeafSettings:settings.leafSettings,qualificationFailureRefs,entries};
async function variant(name,mutate){tick();const directory=resolve(root,name),next=structuredClone(union);if(mutate)await mutate(next,directory);
  const labelManifest=await writeNew(resolve(directory,'union.json'),next);
  const proof={schema:'lifeline-heuristic-distillation-unqualified-verification-v1',status:'COMPLETE_UNQUALIFIED_HEURISTIC_LABELS_FIXTURE_V1',...FLAGS,fixture:true,identity:next.protocolRef.identity,
    manifestRef:labelManifest,manifestIdentity:jsHash(next),complete:true,selectionCount:next.entries.length,entryCount:next.entries.length,inheritedEntries:next.entries.filter(row=>row.origin.kind==='inherited-v3-trial').length,
    newEntries:next.entries.filter(row=>row.origin.kind==='new-unqualified-v1').length,heldoutBodiesRead:0,sourceHashes,verifierSha256:sourceHashes[fileURLToPath(import.meta.url)],verifierRole:'producer-completion-integrity-only',independentAuditRequired:true};
  const labelVerification=await writeNew(resolve(directory,'proof.json'),proof),config=await plain(resolve(directory,'config.json'),{schema:'lifeline-heuristic-distillation-unqualified-assembly-config-v1',fixture:true,inputs:{...inputs,labelManifest,labelVerification}});
  return{directory,config:config.path};}
const good=await variant('positive');await assembleHeuristic(good.config,resolve(good.directory,'assembled'));
const audit=await verifyHeuristicAssembly(resolve(good.directory,'assembled'),resolve(good.directory,'audit.json'));assert.equal(audit.samples,42);checks.push('positive-32-late-10-replay-inherited-and-new');
async function reject(name,mutate,pattern){const test=await variant(name,mutate);await assert.rejects(()=>assembleHeuristic(test.config,resolve(test.directory,'assembled')),pattern);checks.push(name);}
await reject('qualified-flag-rejected',body=>body.teacherQualified=true,/candidate-only flag/);
await reject('missing-comparison-cell',body=>body.entries[0].origin.cellRefs.pop(),/strictly equal/);
await reject('inherited-identity-rewrite',body=>body.entries.find(row=>row.origin.kind==='inherited-v3-trial').origin.protocolRef=body.protocolRef,/deep-equal/);
await reject('missing-selection',body=>body.entries.pop(),/complete fixed train/);
await reject('heldout-source-alias',body=>{body.entries[0].origin.proposalRef={path:resolve(dirname(inputs.lateManifest.path),'episodes/heldout-must-not-exist.json'),sha256:sha('unopened')};},/Heldout/);
await reject('unscored-action-negative-target',async(body,dir)=>{const entry=body.entries[0],record=await reader.read(entry.origin.labelRef);record.label.conditionalTarget=[{actionIndex:0,probability:1},{actionIndex:1,probability:0}];entry.origin.labelRef=await writeNew(resolve(dir,'changed-label.json'),record);},/Conditional target/);
await reject('upper-bound-used-as-soft-score',async(body,dir)=>{const entry=body.entries[0],record=await reader.read(entry.origin.labelRef);record.label.ranked[1].score=.05;entry.origin.labelRef=await writeNew(resolve(dir,'changed-label.json'),record);},/strictly equal/);
await reject('cell-source-substitution',async(body,dir)=>{const entry=body.entries[0],saved=await reader.read(entry.origin.cellRefs[0]);saved.cell.sourceIdentity=sha('other');entry.origin.cellRefs[0]=await writeNew(resolve(dir,'changed-cell.json'),saved);},/strictly equal/);
await reject('missing-original-cell-budget',body=>body.entries[0].origin.budgetRefs.pop(),/original absolute budget/);
await reject('rewritten-inherited-bytes',async(body,dir)=>{const entry=body.entries.find(row=>row.origin.kind==='inherited-v3-trial'),saved=await reader.read(entry.origin.labelRef);saved.note='resealed replacement';entry.origin.labelRef=await writeNew(resolve(dir,'rewritten.json'),saved);},/original trial proof/);
const exhausted=await variant('exhausted-omission',async(body,dir)=>{const entry=body.entries.find(row=>row.sampleRef.ply===64),saved=await reader.read(entry.origin.cellRefs[0]);saved.status='BUDGET_EXHAUSTED';delete saved.cell;
  entry.origin.cellRefs[0]=await writeNew(resolve(dir,'exhausted-cell.json'),saved);entry.origin.labelRef=null;entry.fitEligible=false;entry.status='budget-exhausted';});
await assembleHeuristic(exhausted.config,resolve(exhausted.directory,'assembled'));const exhaustedAudit=await verifyHeuristicAssembly(resolve(exhausted.directory,'assembled'),resolve(exhausted.directory,'audit.json'));
assert.equal(exhaustedAudit.samples,41);assert(exhaustedAudit.omissions.some(row=>row.reason==='budget-exhausted'));checks.push('budget-exhaustion-is-counted-omission');
const passed=await variant('pass-omission',async(body,dir)=>{const entry=body.entries.find(row=>row.sampleRef.ply===64),proposal=await reader.read(entry.origin.proposalRef),record=await reader.read(entry.origin.labelRef);
  proposal.proposal.candidates[0].point=null;proposal.proposal.candidates[0].actionIndex=null;entry.origin.proposalRef=await writeNew(resolve(dir,'pass-proposal.json'),proposal);
  for(let i=0;i<entry.origin.cellRefs.length;i++){const saved=await reader.read(entry.origin.cellRefs[i]);if(saved.cell.point[0]!==0)continue;saved.cell.point=null;saved.cell.cellIdentity=jsHash({teacher:saved.cell.teacherIdentity,sourceIdentity:saved.cell.sourceIdentity,point:null,response:saved.cell.response,horizon:saved.cell.horizon});
    const budget=await reader.read(entry.origin.budgetRefs[i]);budget.cellIdentity=saved.cell.cellIdentity;entry.origin.budgetRefs[i]=await writeNew(resolve(dir,`pass-budget-${i}.json`),budget);saved.cellBudgetSha256=entry.origin.budgetRefs[i].sha256;
    entry.origin.cellRefs[i]=await writeNew(resolve(dir,`pass-cell-${i}.json`),saved);}
  Object.assign(record.label,{selectedPass:true,selectedPoint:null,eligible:false,ineligibleReason:'teacher-selected-pass',conditionalTarget:null,comparisonIndices:[1],comparisonMask:record.label.comparisonMask.map((_,i)=>i===1)});
  record.label.ranked[0].point=null;record.label.ranked[0].actionIndex=null;entry.origin.labelRef=await writeNew(resolve(dir,'pass-label.json'),record);entry.status='complete-ineligible';entry.fitEligible=false;});
await assembleHeuristic(passed.config,resolve(passed.directory,'assembled'));const passAudit=await verifyHeuristicAssembly(resolve(passed.directory,'assembled'),resolve(passed.directory,'audit.json'));
assert.equal(passAudit.samples,41);assert(passAudit.omissions.some(row=>row.reason==='teacher-selected-pass'));checks.push('selected-PASS-omitted-without-second-choice-substitution');
const aliases=resolve(root,'physical-alias'),target=resolve(aliases,'original');await mkdir(target,{recursive:true});const protectedPath=resolve(target,'heldout.json');
await writeFile(protectedPath,'{"mustRemainUnread":true}\n',{flag:'wx'});await link(protectedPath,resolve(aliases,'hardlink.json'));await symlink(target,resolve(aliases,'junction'),'junction');
const guarded=createHeuristicReader();guarded.block([protectedPath]);
await assert.rejects(()=>guarded.read({path:resolve(aliases,'hardlink.json'),sha256:sha('unused')}),/Heldout physical alias/);
await assert.rejects(()=>guarded.readBytes({path:resolve(aliases,'junction/heldout.json'),sha256:sha('unused')}),/Heldout physical alias/);checks.push('hardlink-and-junction-blocked-before-body-read');
const forged=resolve(root,'independent-target-forgery');await cp(resolve(good.directory,'assembled'),forged,{recursive:true});
const saved=await reader.readPath(resolve(forged,'manifest.json')),episodeRef=saved.episodes.find(row=>row.sourceGroup==='late'),episode=await reader.readPath(resolve(forged,episodeRef.path));
episode.samples[0].conditionalLabel.conditionalTarget[0].probability=.5;await writeFile(resolve(forged,episodeRef.path),JSON.stringify(seal(episode))+'\n');episodeRef.sha256=(await ref(resolve(forged,episodeRef.path))).sha256;
saved.identityBody.episodes=saved.episodes;saved.identity=stableHash(saved.identityBody);await writeFile(resolve(forged,'manifest.json'),JSON.stringify(seal(saved))+'\n');
await assert.rejects(()=>verifyHeuristicAssembly(forged,resolve(forged,'audit.json')),/deep-equal/);checks.push('independent-auditor-rejects-resealed-output-target');
for(const[path,hash]of Object.entries(sourceHashes))assert.equal(sha(await readFile(path)),hash);tick();
await writeNew(reportPath,{schema:'lifeline-unqualified-heuristic-assembly-fixture-verification-v1',status:'PASS_UNQUALIFIED_HEURISTIC_ASSEMBLY_FIXTURE_BOUNDARIES_V1',...FLAGS,fixture:true,checks,
  samples:audit.samples,episodes:audit.episodes,sourceHashes,sourceHashesUnchanged:true,heldoutBodiesRead:0,localFixtureRoot:root,elapsedMs:Math.round(performance.now()-started),maximumWallMs:25000,
  verificationCommand:process.argv,limits:['Synthetic six-node records only; no native leaf/continuation audit, real labels, fit or strength proof.']});
console.log(JSON.stringify({status:'PASS_UNQUALIFIED_HEURISTIC_ASSEMBLY_FIXTURE_BOUNDARIES_V1',checks:checks.length,elapsedMs:Math.round(performance.now()-started)}));
