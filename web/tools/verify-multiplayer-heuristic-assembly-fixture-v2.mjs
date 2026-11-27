// Fresh synthetic provenance fixture. Old v1 fixture bytes remain untouched.
// No native game, search, Torch, real labels, fitting or qualification.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, cp, link, symlink } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReader, jsHash, stableHash, sha, seal, writeNew } from './multiplayer-conditional-io-v2.mjs';
import { assembleHeuristic } from './assemble-multiplayer-heuristic-v2.mjs';
import { verifyHeuristicAssembly } from './verify-multiplayer-heuristic-assembly-v2.mjs';
import { PROPOSAL_STRATEGY, leafContractIdentity, LEAF_EVALUATION_CONTRACT } from './multiplayer-fixed-teacher-v3.mjs';
import { createHeuristicReader } from './multiplayer-heuristic-io-v1.mjs';

const [sourceArg,rootArg,reportArg]=process.argv.slice(2);assert(sourceArg&&rootArg&&reportArg);
const root=resolve(rootArg),reportPath=resolve(reportArg),started=performance.now(),checks=[],reader=createReader();
const FLAGS={teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true};
const TIER='UNQUALIFIED_HEURISTIC_DISTILLATION_DEVELOPMENT',PREFIX='lifeline-heuristic-distillation-unqualified';
const sources=['assemble-multiplayer-heuristic-v2.mjs','verify-multiplayer-heuristic-assembly-v2.mjs','verify-multiplayer-heuristic-assembly-fixture-v2.mjs','multiplayer-conditional-io-v2.mjs','multiplayer-heuristic-io-v1.mjs','multiplayer-fixed-teacher-v3.mjs'];
const sourceHashes=Object.fromEntries(await Promise.all(sources.map(async name=>[fileURLToPath(new URL(name,import.meta.url)),sha(await readFile(new URL(name,import.meta.url)))])));
const tick=()=>assert(performance.now()-started<25000,'Synthetic assembly exceeded 25-second internal limit');
const plain=async(path,body)=>{await mkdir(dirname(path),{recursive:true});await writeFile(path,JSON.stringify(body)+'\n',{flag:'wx'});return{path,sha256:sha(await readFile(path))};};
const ref=async path=>({path,sha256:sha(await readFile(path))});
await mkdir(root,{recursive:false});
const oldConfig=JSON.parse(await readFile(resolve(sourceArg,'config.json'),'utf8'));
const inputs=Object.fromEntries(['lateManifest','canonicalAudit','selection','costExclusions','earlyManifest','earlyAudit','sacManifest','sacAudit'].map(name=>[name,oldConfig.inputs[name]]));
const late=await reader.read(inputs.lateManifest),selection=await reader.read(inputs.selection),excluded=await reader.read(inputs.costExclusions),rows=[];
const blocked=new Set(excluded.selections.map(row=>row.sampleId)),trialIds=new Set(selection.trial.map(row=>row.sampleId));
for(const episodeRef of late.episodes){if(episodeRef.split==='heldout')continue;const path=resolve(dirname(inputs.lateManifest.path),episodeRef.path),episode=await reader.read({path,sha256:episodeRef.sha256});
  for(const sample of episode.samples)if(!blocked.has(sample.sampleId))rows.push({sample,path,episodeSha256:episodeRef.sha256});}
const settings={horizons:[12,24],responses:['medium','simple'],cellTimeMs:30000,temperature:.12,minimaxNodes:1200,leafSettings:{nodeWeight:15/43,coverageWeight:8/43,reachWeight:20/43,valueTemperature:.12}};
const corePath=fileURLToPath(new URL('./multiplayer-fixed-teacher-v3.mjs',import.meta.url)),core={path:corePath,sha256:sourceHashes[corePath]};
const common={teacherCore:core,proposalStrategy:PROPOSAL_STRATEGY,proposalStrategyIdentity:jsHash(PROPOSAL_STRATEGY),leafContractIdentity,leafEvaluationContract:LEAF_EVALUATION_CONTRACT,frozen:{fixture:true}};
const trial={schema:'lifeline-fixed-teacher-protocol-v3',config:{...settings,fixture:true,labelScope:'trial',mode:'labels'},...common};
const exhaustiveSelectionRef=await writeNew(resolve(root,'exhaustive-selection.json'),{schema:'fixture-exhaustive-selection-v2',sampleIds:rows.map(row=>row.sample.sampleId)});
const previous={schema:`${PREFIX}-protocol-v1`,...FLAGS,evidenceTier:TIER,config:{...settings,fixture:true},...common,exhaustiveSelectionRef};
const trialProtocolRef={...await writeNew(resolve(root,'trial/protocol.json'),trial),identity:jsHash(trial)},oldProtocolRef={...await writeNew(resolve(root,'old/protocol.json'),previous),identity:jsHash(previous)};
const teacherIdentitiesByPlayerCount=Object.fromEntries([3,4,5,6].map(p=>[p,sha(`unqualified-fixture-v2-${p}`)]));
const qualificationFailureRefs=[await writeNew(resolve(root,'failed-qualification.json'),{fixture:true,status:'FAIL_DEVELOPMENT_TEACHER_QUALIFICATION'}),await writeNew(resolve(root,'failed-append.json'),{fixture:true,status:'STOPPED_WITH_TRUNCATIONS'})];
const ledgerEntries=[],failures=[],proposals=new Map(),labels=new Map();let oldOrdinal=0;
const types=ref=>ref.identity===trialProtocolRef.identity?['lifeline-fixed-teacher','v3']:ref.identity===oldProtocolRef.identity?[PREFIX,'v1']:[PREFIX,'v2'];
const computation=(proposal,candidate,horizon,response)=>jsHash({teacher:proposal.teacherIdentity,sourceIdentity:proposal.sourceIdentity,point:candidate.point,response,horizon});
async function proposalOrigin(directory,protocolRef,proposal){const[prefix,version]=types(protocolRef);return{protocolRef,proposalRef:await writeNew(resolve(directory,'proposal.json'),{schema:`${prefix}-proposal-record-${version}`,identity:protocolRef.identity,leafContractIdentity,proposal})};}
async function labelOrigin(directory,protocolRef,label){const[prefix,version]=types(protocolRef);return{protocolRef,labelRef:await writeNew(resolve(directory,'label.json'),{schema:`${prefix}-label-record-${version}`,identity:protocolRef.identity,leafContractIdentity,calibrationOnly:false,label})};}
async function saveCell(directory,protocolRef,proposal,candidate,candidateIndex,horizon,response,status='COMPLETE',checkpoint=false){
  const[prefix,version]=types(protocolRef),computationCellIdentity=computation(proposal,candidate,horizon,response),executionCellIdentity=jsHash({protocolIdentity:protocolRef.identity,computationCellIdentity});
  const stem=resolve(directory,`candidate-${candidateIndex}-h${horizon}-${response}`),ids=version==='v2'?{computationCellIdentity,executionCellIdentity}:{};
  const budgetRef=await writeNew(stem+'.budget.json',{schema:`${prefix}-cell-absolute-budget-${version}`,identity:protocolRef.identity,...ids,cellIdentity:version==='v2'?executionCellIdentity:computationCellIdentity,createdEpochMs:70000,timeMs:30000,originalDeadlineEpochMs:100000,noResumeBudgetExtension:true});
  let cellRef=null,checkpointRef=null;
  if(status!=='INCOMPLETE'){
    const cell={schema:'lifeline-fixed-teacher-cell-v3',cellIdentity:computationCellIdentity,teacherIdentity:proposal.teacherIdentity,sourceIdentity:proposal.sourceIdentity,leafContractIdentity,point:candidate.point,response,horizon,complete:true,continuedPlies:horizon,terminal:false,scoreKind:'heuristic-nonterminal',score:candidateIndex===0?.12*Math.log(3):0,margin:0};
    cellRef=await writeNew(stem+'.json',{schema:`${prefix}-cell-record-${version}`,identity:protocolRef.identity,...ids,leafContractIdentity,cellBudgetSha256:budgetRef.sha256,elapsedWallMs:1,status,...(status==='COMPLETE'?{cell}:{})});}
  if(checkpoint)checkpointRef=await writeNew(stem+'.checkpoint.json',{schema:`${prefix}-checkpoint-record-${version}`,identity:protocolRef.identity,...ids,checkpoint:{cellIdentity:computationCellIdentity}});
  return status==='COMPLETE'?{computationCellIdentity,protocolRef,cellRef,budgetRef,supersededFailureRefs:[]}:{protocolRef,status,computationCellIdentity,cellRef,budgetRef,checkpointRef};
}
for(const{sample,path,episodeSha256}of rows){tick();
  const isTrial=trialIds.has(sample.sampleId),kind=isTrial?'trial':oldOrdinal++===0?'complete':oldOrdinal===2?'exhausted':oldOrdinal===3?'incomplete':'new';
  const teacherIdentity=teacherIdentitiesByPlayerCount[sample.playerCount],sourceIdentity=jsHash(sample.state),candidates=[{point:[0,0],actionIndex:0,origins:['minimax']},{point:[1,0],actionIndex:1,origins:['medium']}];
  const proposal={schema:'lifeline-fixed-candidate-proposals-v3',teacherIdentity,sourceIdentity,leafContractIdentity,proposalStrategyIdentity:jsHash(PROPOSAL_STRATEGY),proposalStrategy:PROPOSAL_STRATEGY,candidates,actor:sample.actor,validPositions:sample.validPositions,legal:sample.legal,suggestions:[{origin:'minimax',point:[0,0],scoreBound:'exact',completedDepth:1},{origin:'minimax-placement-rank2',point:[1,0],scoreBound:'upper',completedDepth:1}]};
  const label={schema:'lifeline-fixed-candidate-label-v3',teacherIdentity,sourceIdentity,leafContractIdentity,proposalStrategyIdentity:jsHash(PROPOSAL_STRATEGY),complete:true,eligible:true,selectedPass:false,selectedPoint:[0,0],ineligibleReason:null,horizons:settings.horizons,responses:settings.responses,temperature:.12,legal:sample.legal,comparisonIndices:[0,1],comparisonMask:sample.validPositions.map((_,i)=>i<2),ranked:candidates.map((candidate,i)=>({...candidate,score:i===0?.12*Math.log(3):0,margin:0})),conditionalTarget:[{actionIndex:0,probability:.75},{actionIndex:1,probability:.25}]};
  proposals.set(sample.sampleId,proposal);labels.set(sample.sampleId,label);
  const entry={sampleRef:{sampleId:sample.sampleId,split:sample.split,playerCount:sample.playerCount,ply:sample.ply,path,trajectoryId:sample.trajectoryId,episodeSha256,sampleSha256:jsHash(sample),modelObservationHash:sample.modelObservationHash},proposalOrigin:null,cellOrigins:[],oldFailures:[],labelOrigin:null};
  if(kind!=='new'){
    const parent=isTrial?trialProtocolRef:oldProtocolRef,directory=resolve(dirname(parent.path),'units',sample.sampleId);entry.proposalOrigin=await proposalOrigin(directory,parent,proposal);
    let cellOrdinal=0;
    for(const[ci,candidate]of candidates.entries())for(const horizon of settings.horizons)for(const response of settings.responses){
      const status=cellOrdinal++===0&&['exhausted','incomplete'].includes(kind)?kind==='exhausted'?'BUDGET_EXHAUSTED':'INCOMPLETE':'COMPLETE';
      const saved=await saveCell(directory,parent,proposal,candidate,ci,horizon,response,status,status==='INCOMPLETE');
      if(status==='COMPLETE')entry.cellOrigins.push(saved);else{entry.oldFailures.push(saved);failures.push(saved);}}
    if(!entry.oldFailures.length)entry.labelOrigin=await labelOrigin(directory,parent,label);}
  ledgerEntries.push(entry);
}
const oldAbsoluteBudgetRef=await writeNew(resolve(root,'old/absolute-budget.json'),{protocolSha256:oldProtocolRef.sha256,noResumeBudgetExtension:true});
const stoppedSupervisorRef=await writeNew(resolve(root,'old/supervisor-state.json'),{status:'STOPPED',worker_pid:null});
await writeFile(resolve(root,'old/STOP'),'Fixture stopped old failed experiment.\n',{flag:'wx'});
const stopMarkerRef=await ref(resolve(root,'old/STOP'));
const oldStopSummaryRef=await plain(resolve(root,'old-stop.json'),{status:'STOPPED_FIXED_BUCKET_FAILED_NOT_COMPLETE',protocolIdentity:oldProtocolRef.identity});
const oldCoverageFailureRef=await plain(resolve(root,'old-coverage.json'),{status:'FAIL_FIXED_P4_VALIDATION_LATE_NONEMPTY_BUCKET',protocolIdentity:oldProtocolRef.identity});
const failureLedger={schema:`${PREFIX}-failure-ledger-v2`,...FLAGS,evidenceTier:TIER,fixture:true,oldProtocolRef,oldAbsoluteBudgetRef,stoppedSupervisorRef,stopMarkerRef,oldStopSummaryRef,oldCoverageFailureRef,failures,boundary:'Fixture old failures remain failures; new execution is separate.'};
const oldFailureLedgerRef=await writeNew(resolve(root,'old-failure-ledger.json'),failureLedger);
const inheritanceLedger={schema:`${PREFIX}-inheritance-ledger-v2`,...FLAGS,evidenceTier:TIER,fixture:true,oldProtocolRef,oldFailureLedgerRef,exhaustiveSelectionRef,sourceLateDatasetIdentity:late.identity,entries:ledgerEntries,reusedCells:ledgerEntries.reduce((n,row)=>n+row.cellOrigins.length,0),reusedLabels:ledgerEntries.filter(row=>row.labelOrigin).length,selectionCount:rows.length,inheritedEntries:16,newEntries:rows.length-16};
const inheritanceLedgerRef=await writeNew(resolve(root,'inheritance-ledger.json'),inheritanceLedger);
// Deliberately no duplicated teacher settings in config: matches actual v2 producer.
const full={schema:`${PREFIX}-protocol-v2`,...FLAGS,evidenceTier:TIER,config:{fixture:true,parentProtocolRef:oldProtocolRef},teacherSettings:settings,...common,exhaustiveSelectionRef,oldFailureLedgerRef,inheritanceLedgerRef};
const protocolRef={...await writeNew(resolve(root,'new/protocol.json'),full),identity:jsHash(full)},entries=[];
for(const original of ledgerEntries){tick();const id=original.sampleRef.sampleId,proposal=proposals.get(id),directory=resolve(root,'new/units',id),origin={proposalOrigin:original.proposalOrigin,cellOrigins:[],labelOrigin:original.labelOrigin};
  origin.proposalOrigin??=await proposalOrigin(directory,protocolRef,proposal);
  for(const[ci,candidate]of proposal.candidates.entries())for(const horizon of settings.horizons)for(const response of settings.responses){
    const id=computation(proposal,candidate,horizon,response),old=original.cellOrigins.find(row=>row.computationCellIdentity===id);
    if(old)origin.cellOrigins.push(old);else{const fresh=await saveCell(directory,protocolRef,proposal,candidate,ci,horizon,response);fresh.supersededFailureRefs=original.oldFailures.filter(row=>row.computationCellIdentity===id);origin.cellOrigins.push(fresh);}}
  origin.labelOrigin??=await labelOrigin(directory,protocolRef,labels.get(id));entries.push({sampleRef:original.sampleRef,origin,status:'complete-eligible',fitEligible:true});}
const artifactRefs=ledgerEntries.filter(entry=>trialIds.has(entry.sampleRef.sampleId)).flatMap(entry=>[entry.proposalOrigin.proposalRef,entry.labelOrigin.labelRef,...entry.cellOrigins.flatMap(row=>[row.cellRef,row.budgetRef])]).map(ref=>({path:relative(resolve(root,'trial'),ref.path).replaceAll('\\','/'),sha256:ref.sha256}));
const trialVerificationRef=await writeNew(resolve(root,'trial/verification.json'),{schema:'lifeline-fixed-teacher-verification-v3',identity:jsHash(trial),status:'COMPLETE_CONDITIONAL_ASSEMBLY_FIXTURE_LABELS',artifactRefs});
const union={schema:`${PREFIX}-manifest-v2`,...FLAGS,evidenceTier:TIER,fixture:true,sourceLateDatasetIdentity:late.identity,sourceManifestRef:inputs.lateManifest,canonicalAuditRef:inputs.canonicalAudit,selectionRef:inputs.selection,exhaustiveSelectionRef,costExclusionsRef:inputs.costExclusions,trialProtocolRef,trialVerificationRef,protocolRef,oldFailureLedgerRef,inheritanceLedgerRef,teacherIdentitiesByPlayerCount,teacherCore:core,proposalStrategy:PROPOSAL_STRATEGY,proposalStrategyIdentity:jsHash(PROPOSAL_STRATEGY),teacherLeafContractIdentity:leafContractIdentity,teacherLeafSettings:settings.leafSettings,qualificationFailureRefs,entries};
async function variant(name,mutate){tick();const directory=resolve(root,name),next=structuredClone(union);if(mutate)await mutate(next,directory);
  const labelManifest=await writeNew(resolve(directory,'union.json'),next),proof={schema:`${PREFIX}-verification-v2`,status:'COMPLETE_UNQUALIFIED_HEURISTIC_LABELS_FIXTURE_V2',...FLAGS,evidenceTier:TIER,fixture:true,identity:next.protocolRef.identity,manifestRef:labelManifest,manifestIdentity:jsHash(next),complete:true,selectionCount:next.entries.length,entryCount:next.entries.length,inheritedEntries:next.entries.filter(row=>trialIds.has(row.sampleRef.sampleId)).length,newEntries:next.entries.filter(row=>!trialIds.has(row.sampleRef.sampleId)).length,heldoutBodiesRead:0,sourceHashes,verifierSha256:sourceHashes[fileURLToPath(import.meta.url)],verifierRole:'producer-completion-integrity-only',independentAuditRequired:true};
  const labelVerification=await writeNew(resolve(directory,'proof.json'),proof),config=await plain(resolve(directory,'config.json'),{schema:`${PREFIX}-assembly-config-v2`,fixture:true,inputs:{...inputs,labelManifest,labelVerification}});return{directory,config:config.path};}
const good=await variant('positive');await assembleHeuristic(good.config,resolve(good.directory,'assembled'));
const audit=await verifyHeuristicAssembly(resolve(good.directory,'assembled'),resolve(good.directory,'audit.json'));assert.equal(audit.samples,42);checks.push('positive-32-late-10-replay-mixed-old-v3-old-v1-and-new-v2');
assert.equal(failures.length,2);assert.equal(inheritanceLedger.reusedLabels,17);checks.push('old-exhausted-and-incomplete-provenance-preserved-new-executions');
const freshEntry=body=>body.entries.find(row=>row.origin.proposalOrigin.protocolRef.identity===body.protocolRef.identity);
const mixedEntry=body=>body.entries.find(row=>row.origin.cellOrigins.some(cell=>cell.supersededFailureRefs.length));
async function reject(name,mutate,pattern){const test=await variant(name,mutate);await assert.rejects(()=>assembleHeuristic(test.config,resolve(test.directory,'assembled')),pattern);checks.push(name);}
await reject('qualified-flag-rejected',body=>body.teacherQualified=true,/candidate-only flag/);
await reject('missing-comparison-cell',body=>freshEntry(body).origin.cellOrigins.pop(),/ordered comparison/);
await reject('duplicate-comparison-cell',body=>{const o=freshEntry(body).origin;o.cellOrigins[1]=o.cellOrigins[0];},/ordered comparison/);
await reject('missing-selection',body=>body.entries.pop(),/deep-equal/);
await reject('heldout-source-alias',body=>freshEntry(body).origin.proposalOrigin.proposalRef={path:resolve(dirname(inputs.lateManifest.path),'episodes/heldout-must-not-exist.json'),sha256:sha('unopened')},/Heldout/);
await reject('rewritten-inherited-bytes',async(body,dir)=>{const e=body.entries.find(row=>trialIds.has(row.sampleRef.sampleId)),saved=await reader.read(e.origin.labelOrigin.labelRef);saved.note='resealed replacement';e.origin.labelOrigin.labelRef=await writeNew(resolve(dir,'rewritten.json'),saved);},/original trial proof/);
await reject('old-complete-recomputation',body=>{const e=body.entries.find(row=>row.origin.proposalOrigin.protocolRef.identity===oldProtocolRef.identity);e.origin.cellOrigins[1].protocolRef=body.protocolRef;},/Completed old cell/);
await reject('old-failure-reference-omitted',body=>mixedEntry(body).origin.cellOrigins.find(row=>row.supersededFailureRefs.length).supersededFailureRefs=[],/deep-equal/);
await reject('old-failure-substituted',body=>mixedEntry(body).origin.cellOrigins.find(row=>row.supersededFailureRefs.length).supersededFailureRefs=[failures[1]],/deep-equal/);
await reject('old-failure-claimed-complete',body=>{const e=mixedEntry(body),c=e.origin.cellOrigins.find(row=>row.supersededFailureRefs.length);c.protocolRef=oldProtocolRef;c.cellRef=failures[0].cellRef;c.budgetRef=failures[0].budgetRef;},/deep-equal/);
await reject('wrong-execution-identity',async(body,dir)=>{const c=freshEntry(body).origin.cellOrigins[0],saved=await reader.read(c.cellRef);saved.executionCellIdentity=sha('wrong execution');c.cellRef=await writeNew(resolve(dir,'cell.json'),saved);},/strictly equal/);
await reject('null-cell-score-rejected',async(body,dir)=>{const c=freshEntry(body).origin.cellOrigins[4],saved=await reader.read(c.cellRef);saved.cell.score=null;c.cellRef=await writeNew(resolve(dir,'cell.json'),saved);},/Finite cell score/);
await reject('complete-over-budget-rejected',async(body,dir)=>{const c=freshEntry(body).origin.cellOrigins[0],saved=await reader.read(c.cellRef);saved.elapsedWallMs=30001;c.cellRef=await writeNew(resolve(dir,'cell.json'),saved);},/original absolute budget/);
await reject('terminal-kind-conflict-rejected',async(body,dir)=>{const c=freshEntry(body).origin.cellOrigins[0],saved=await reader.read(c.cellRef);saved.cell.terminal=true;c.cellRef=await writeNew(resolve(dir,'cell.json'),saved);},/strictly equal/);
await reject('unscored-action-negative-target',async(body,dir)=>{const o=freshEntry(body).origin.labelOrigin,saved=await reader.read(o.labelRef);saved.label.conditionalTarget=[{actionIndex:0,probability:1},{actionIndex:1,probability:0}];o.labelRef=await writeNew(resolve(dir,'label.json'),saved);},/Conditional target/);
await reject('cell-source-substitution',async(body,dir)=>{const c=freshEntry(body).origin.cellOrigins[0],saved=await reader.read(c.cellRef);saved.cell.sourceIdentity=sha('other');c.cellRef=await writeNew(resolve(dir,'cell.json'),saved);},/strictly equal/);
async function resealLedger(body,dir,mutate){const ledger=structuredClone(inheritanceLedger);mutate(ledger);body.inheritanceLedgerRef=await writeNew(resolve(dir,'ledger.json'),ledger);const protocol={...full,inheritanceLedgerRef:body.inheritanceLedgerRef};body.protocolRef={...await writeNew(resolve(dir,'protocol.json'),protocol),identity:jsHash(protocol)};}
await reject('duplicate-inheritance-cell',async(body,dir)=>resealLedger(body,dir,ledger=>{ledger.entries[0].cellOrigins.push(ledger.entries[0].cellOrigins[0]);ledger.reusedCells++;}),/Duplicate computationCellIdentity/);
const omissionEntry=body=>body.entries.find(row=>row.sampleRef.ply===64&&row.origin.proposalOrigin.protocolRef.identity===body.protocolRef.identity)??freshEntry(body);
const exhausted=await variant('exhausted-omission',async(body,dir)=>{const e=omissionEntry(body),saved=await reader.read(e.origin.cellOrigins[0].cellRef);saved.status='BUDGET_EXHAUSTED';delete saved.cell;e.origin.cellOrigins[0].cellRef=await writeNew(resolve(dir,'cell.json'),saved);e.origin.labelOrigin=null;e.fitEligible=false;e.status='budget-exhausted';});
await assembleHeuristic(exhausted.config,resolve(exhausted.directory,'assembled'));const exhaustedAudit=await verifyHeuristicAssembly(resolve(exhausted.directory,'assembled'),resolve(exhausted.directory,'audit.json'));assert.equal(exhaustedAudit.samples,41);assert(exhaustedAudit.omissions.some(row=>row.reason==='budget-exhausted'));checks.push('new-budget-exhaustion-is-counted-omission');
const passed=await variant('pass-omission',async(body,dir)=>{const e=omissionEntry(body),o=e.origin,p=await reader.read(o.proposalOrigin.proposalRef),l=await reader.read(o.labelOrigin.labelRef);p.proposal.candidates[0].point=null;p.proposal.candidates[0].actionIndex=null;o.proposalOrigin.proposalRef=await writeNew(resolve(dir,'proposal.json'),p);
  for(let i=0;i<o.cellOrigins.length;i++){const c=o.cellOrigins[i],saved=await reader.read(c.cellRef);if(saved.cell.point[0]!==0)continue;saved.cell.point=null;const identity=computation(p.proposal,p.proposal.candidates[0],saved.cell.horizon,saved.cell.response),execution=jsHash({protocolIdentity:body.protocolRef.identity,computationCellIdentity:identity}),budget=await reader.read(c.budgetRef);c.computationCellIdentity=identity;saved.cell.cellIdentity=identity;
    for(const row of[saved,budget])Object.assign(row,{computationCellIdentity:identity,executionCellIdentity:execution});budget.cellIdentity=execution;c.budgetRef=await writeNew(resolve(dir,`budget-${i}.json`),budget);saved.cellBudgetSha256=c.budgetRef.sha256;c.cellRef=await writeNew(resolve(dir,`cell-${i}.json`),saved);}
  Object.assign(l.label,{selectedPass:true,selectedPoint:null,eligible:false,ineligibleReason:'teacher-selected-pass',conditionalTarget:null,comparisonIndices:[1],comparisonMask:l.label.comparisonMask.map((_,i)=>i===1)});l.label.ranked[0].point=null;l.label.ranked[0].actionIndex=null;o.labelOrigin.labelRef=await writeNew(resolve(dir,'label.json'),l);e.fitEligible=false;e.status='complete-ineligible';});
await assembleHeuristic(passed.config,resolve(passed.directory,'assembled'));const passAudit=await verifyHeuristicAssembly(resolve(passed.directory,'assembled'),resolve(passed.directory,'audit.json'));assert.equal(passAudit.samples,41);assert(passAudit.omissions.some(row=>row.reason==='teacher-selected-pass'));checks.push('selected-PASS-omitted-without-second-choice-substitution');
const aliases=resolve(root,'physical-alias'),target=resolve(aliases,'original');await mkdir(target,{recursive:true});const protectedPath=resolve(target,'heldout.json');await writeFile(protectedPath,'{"mustRemainUnread":true}\n',{flag:'wx'});await link(protectedPath,resolve(aliases,'hardlink.json'));await symlink(target,resolve(aliases,'junction'),'junction');
const guarded=createHeuristicReader();guarded.block([protectedPath]);await assert.rejects(()=>guarded.read({path:resolve(aliases,'hardlink.json'),sha256:sha('unused')}),/Heldout physical alias/);await assert.rejects(()=>guarded.readBytes({path:resolve(aliases,'junction/heldout.json'),sha256:sha('unused')}),/Heldout physical alias/);checks.push('hardlink-and-junction-blocked-before-body-read');
const forged=resolve(root,'independent-target-forgery');await cp(resolve(good.directory,'assembled'),forged,{recursive:true});const saved=await reader.readPath(resolve(forged,'manifest.json')),episodeRef=saved.episodes.find(row=>row.sourceGroup==='late'),episode=await reader.readPath(resolve(forged,episodeRef.path));episode.samples[0].conditionalLabel.conditionalTarget[0].probability=.5;await writeFile(resolve(forged,episodeRef.path),JSON.stringify(seal(episode))+'\n');episodeRef.sha256=(await ref(resolve(forged,episodeRef.path))).sha256;saved.identityBody.episodes=saved.episodes;saved.identity=stableHash(saved.identityBody);await writeFile(resolve(forged,'manifest.json'),JSON.stringify(seal(saved))+'\n');await assert.rejects(()=>verifyHeuristicAssembly(forged,resolve(forged,'audit.json')),/deep-equal/);checks.push('independent-auditor-rejects-resealed-output-target');
// Reseal the entire outer input/manifest chain so these failures must come from
// the independent cell checks, not from a stale outer checksum.
async function rejectAudit(name,mutate,pattern){const test=await variant(name,mutate),out=resolve(test.directory,'forged-assembly');await cp(resolve(good.directory,'assembled'),out,{recursive:true});
  const manifest=await reader.readPath(resolve(out,'manifest.json')),config=JSON.parse(await readFile(test.config,'utf8')),body=await reader.read(config.inputs.labelManifest);
  manifest.inputs=config.inputs;manifest.identityBody.inputs=config.inputs;manifest.labelManifestIdentity=jsHash(body);manifest.identityBody.labelManifestIdentity=jsHash(body);
  manifest.configRef=await ref(test.config);manifest.configSha256=manifest.configRef.sha256;manifest.identity=stableHash(manifest.identityBody);
  await writeFile(resolve(out,'manifest.json'),JSON.stringify(seal(manifest))+'\n');await assert.rejects(()=>verifyHeuristicAssembly(out,resolve(test.directory,'audit.json')),pattern);checks.push(name);}
await rejectAudit('independent-null-cell-score',async(body,dir)=>{const c=freshEntry(body).origin.cellOrigins[4],record=await reader.read(c.cellRef);record.cell.score=null;c.cellRef=await writeNew(resolve(dir,'cell.json'),record);},/Invalid finite cell preference/);
await rejectAudit('independent-complete-over-budget',async(body,dir)=>{const c=freshEntry(body).origin.cellOrigins[0],record=await reader.read(c.cellRef);record.elapsedWallMs=30001;c.cellRef=await writeNew(resolve(dir,'cell.json'),record);},/original deadline/);
for(const[path,hash]of Object.entries(sourceHashes))assert.equal(sha(await readFile(path)),hash);tick();
await writeNew(reportPath,{schema:'lifeline-unqualified-heuristic-assembly-fixture-verification-v2',status:'PASS_UNQUALIFIED_HEURISTIC_ASSEMBLY_FIXTURE_BOUNDARIES_V2',...FLAGS,fixture:true,checks,samples:audit.samples,episodes:audit.episodes,sourceHashes,sourceHashesUnchanged:true,heldoutBodiesRead:0,localFixtureRoot:root,elapsedMs:Math.round(performance.now()-started),maximumWallMs:25000,verificationCommand:process.argv,limits:['Synthetic six-node records only; no native leaf/continuation audit, real labels, fit or strength proof.']});
console.log(JSON.stringify({status:'PASS_UNQUALIFIED_HEURISTIC_ASSEMBLY_FIXTURE_BOUNDARIES_V2',checks:checks.length,elapsedMs:Math.round(performance.now()-started)}));
