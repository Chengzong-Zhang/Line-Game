// Independent append-provenance audit. No assembler validator is imported.
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { jsHash, safePath } from './multiplayer-conditional-io-v2.mjs';

export async function auditQualificationAppend(reader,refs,parentProtocol,parentProof,parentRows,fixture){
  const ap=await reader.read(refs.qualificationAppendProtocol),av=await reader.read(refs.qualificationAppendVerification),identity=jsHash(ap);
  assert.equal(ap.schema,'lifeline-teacher-qualification-append-protocol-v1');assert.equal(av.schema,'lifeline-teacher-qualification-append-verification-v1');
  assert.equal(av.identity,identity);assert.equal(av.status,fixture?'COMPLETE_CONDITIONAL_ASSEMBLY_FIXTURE_APPEND_QUALIFICATION':'COMPLETE_48_APPEND_QUALIFICATION_UNITS_AND_NATIVE_PROVENANCE');
  assert.equal(av.evidenceTier,fixture?'ASSEMBLY-FIXTURE':'TRAIN_DEVELOPMENT_APPEND_QUALIFICATION');
  assert.equal(Boolean(ap.config.recoveryFixture),fixture);assert.equal(Boolean(parentProtocol.config.recoveryFixture),fixture);
  assert.equal(parentProtocol.schema,'lifeline-teacher-qualification-protocol-v3');assert.equal(parentProof.qualificationGate.status,'FAIL_DEVELOPMENT_TEACHER_QUALIFICATION');
  assert.equal(parentProof.qualificationGate.checks.all48NaturalTerminals,false);
  const link=ap.parentQualification;
  assert.deepEqual(av.parentQualification,link);assert.equal(link.protocolIdentity,jsHash(parentProtocol));
  for(const[key,ref]of[['protocol',refs.qualificationProtocol],['verification',refs.qualificationVerification]]){
    assert.equal(resolve(link[`${key}Path`]),resolve(ref.path));assert.equal(link[`${key}Sha256`],ref.sha256);}
  assert.equal(resolve(link.root),dirname(refs.qualificationProtocol.path));
  for(const key of['dataIdentity','selectionSha256','teacherProtocolIdentity','teacherLeafContractIdentity','teacherLeafSettings','teacherCore','proposalStrategy','proposalStrategyIdentity']){
    assert.deepEqual(ap[key],parentProtocol[key]);assert.deepEqual(av[key],parentProtocol[key]);}
  assert.deepEqual(ap.selections,parentProtocol.selections);assert.deepEqual(ap.frozen,parentProtocol.frozen);assert.equal(ap.responseContract,parentProtocol.responseContract);
  const additional=ap.config.maxAdditionalPlies,total=ap.config.maxTotalContinuedPlies,parentCap=parentProtocol.config.maxContinuedPlies;
  assert(Number.isInteger(additional)&&additional>0&&Number.isInteger(total)&&total>0&&total===parentCap+additional);
  if(fixture)assert.equal(ap.config.fixtureParentMaximumPlies,parentCap);
  if(!fixture)assert.deepEqual([parentCap,additional,total],[256,512,768]);
  const sorted=values=>values.map(row=>row.id).sort(),expected=sorted(parentProtocol.units);assert.equal(expected.length,48);
  for(const list of[ap.units,av.resultRefs,av.auditRefs])assert.deepEqual(sorted(list),expected);
  assert.equal(av.completed,48);assert.equal(av.audited,48);
  const root=dirname(refs.qualificationAppendProtocol.path),scoreById=new Map();let inheritedCount=0,suffixCount=0;
  for(const id of expected){
    const before=parentRows.get(id),u=ap.units.find(row=>row.id===id),old=parentProtocol.units.find(row=>row.id===id);assert(before);
    for(const name of['id','sampleId','playerCount','response','variant','point','actor'])assert.deepEqual(u[name],old[name]);
    for(const name of['result','audit']){assert.equal(resolve(u[name==='result'?'parentResult':'parentAudit'].path),resolve(before[`${name}Ref`].path));assert.equal(u[name==='result'?'parentResult':'parentAudit'].sha256,before[`${name}Ref`].sha256);}
    const parent=before.result;
    assert.equal(u.parentActionsSha256,jsHash(parent.actions));assert.equal(u.parentFinalStateSha256,jsHash(parent.finalState));
    assert.equal(u.sourceStateSha256,parent.sourceStateSha256);assert.equal(u.parentContinuedPlies,parent.continuedPlies);assert.equal(u.prefixActions,parent.actions.length);
    assert(parent.continuedPlies<=parentCap);assert.equal(before.audit.actions,parent.actions.length);assert.equal(before.audit.terminal,parent.terminal);
    assert.equal(before.audit.actorShare,parent.outcome?.actorShare??null);assert.equal(u.inheritedTerminal,parent.terminal===true&&!parent.truncated);
    const rr=av.resultRefs.find(row=>row.id===id),ar=av.auditRefs.find(row=>row.id===id);
    const r=await reader.read({path:safePath(root,rr.path),sha256:rr.sha256}),a=await reader.read({path:safePath(root,ar.path),sha256:ar.sha256});
    assert.equal(r.schema,'lifeline-teacher-qualification-append-unit-v1');assert.equal(r.identity,identity);assert.equal(r.unitIdentity,jsHash({identity,unit:u}));
    for(const[name,value]of Object.entries(u))assert.deepEqual(r[name],value);
    assert.equal(r.sourceStateSha256,parent.sourceStateSha256);assert(Array.isArray(r.suffixActions));assert.equal(r.appendedPlies,r.suffixActions.length);
    assert.equal(r.parentContinuedPlies,parent.continuedPlies);assert.equal(r.continuedPlies,parent.continuedPlies+r.suffixActions.length);
    assert(r.appendedPlies<=additional&&r.continuedPlies<=total);assert.equal(r.terminal,true);assert.equal(r.truncated,false);assert.equal(r.finalState.gameOver,true);
    if(u.inheritedTerminal){inheritedCount++;assert.equal(r.suffixActions.length,0);assert.deepEqual(r.finalState,parent.finalState);assert.deepEqual(r.outcome,parent.outcome);}
    else{
      assert.equal(parent.terminal,false);assert.equal(parent.truncated,true);assert.equal(parent.finalState.gameOver,false);assert.equal(parent.outcome,null);assert.equal(parent.continuedPlies,parentCap);
      assert(r.suffixActions.length>0);let cursor=jsHash(parent.finalState);
      for(const action of r.suffixActions){assert.equal(action.beforeHash,cursor);assert(/^[a-f0-9]{64}$/.test(action.afterHash));cursor=action.afterHash;}
      assert.equal(cursor,jsHash(r.finalState));}
    const score=r.outcome?.actorShare;assert(Number.isFinite(score)&&score>=0&&score<=1);assert.equal(r.outcome.shares[r.actor],score);
    scoreById.set(id,score);suffixCount+=r.suffixActions.length;
    assert.equal(a.schema,'lifeline-teacher-qualification-append-native-audit-v1');assert.equal(a.status,'PASS_NATIVE_APPEND_QUALIFICATION_UNIT_PROVENANCE');
    assert.equal(a.identity,identity);assert.equal(a.unitIdentity,r.unitIdentity);assert.equal(a.resultSha256,rr.sha256);
    assert.equal(a.parentResultSha256,before.resultRef.sha256);assert.equal(a.parentAuditSha256,before.auditRef.sha256);
    assert.equal(a.parentFinalStateSha256,u.parentFinalStateSha256);assert.equal(a.parentActionsSha256,u.parentActionsSha256);
    assert.equal(a.kind,u.inheritedTerminal?'inherited-parent-native-audit':'replayed-suffix-from-parent-native-audit');
    assert.equal(a.prefixActions,parent.actions.length);assert.equal(a.suffixActions,r.suffixActions.length);assert.equal(a.actorShare,score);assert.equal(a.terminal,true);
  }
  assert(inheritedCount<48);assert.equal(av.inheritedTerminals,inheritedCount);assert.equal(av.continuedUnits,48-inheritedCount);assert.equal(av.suffixReplayedUnits,48-inheritedCount);assert.equal(av.actions,suffixCount);
  const provenance={schema:'lifeline-conditional-qualification-provenance-v1',kind:'native-v3-append-v1',
    baseProtocolIdentity:jsHash(parentProtocol),baseVerificationSha256:refs.qualificationVerification.sha256,baseGateStatus:parentProof.qualificationGate.status,
    acceptedProtocolIdentity:identity,appendProtocolRef:refs.qualificationAppendProtocol,appendVerificationRef:refs.qualificationAppendVerification,
    inheritedTerminals:inheritedCount,continuedUnits:48-inheritedCount,suffixActions:suffixCount};
  return {identity,proof:av,scores:scoreById,provenance};
}
