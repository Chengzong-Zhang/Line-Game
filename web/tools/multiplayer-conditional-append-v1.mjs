// Explicit additional-qualification provenance for the assembler only.
// The independent auditor has a separate implementation.
import assert from 'node:assert/strict';
import { resolve, dirname } from 'node:path';
import { jsHash, safePath } from './multiplayer-conditional-io-v2.mjs';

export async function readQualifiedAppend({reader,inputs,base,baseProof,parentResults,fixture}){
  const protocol=await reader.read(inputs.qualificationAppendProtocol),proof=await reader.read(inputs.qualificationAppendVerification);
  assert.equal(protocol.schema,'lifeline-teacher-qualification-append-protocol-v1');
  assert.equal(proof.schema,'lifeline-teacher-qualification-append-verification-v1');
  assert.equal(Boolean(protocol.config.recoveryFixture),fixture);const identity=jsHash(protocol);
  assert.equal(Boolean(base.config.recoveryFixture),fixture);
  assert(Number.isInteger(protocol.config.maxAdditionalPlies)&&protocol.config.maxAdditionalPlies>0);
  assert(Number.isInteger(protocol.config.maxTotalContinuedPlies)&&protocol.config.maxTotalContinuedPlies>0);
  assert.equal(protocol.config.maxTotalContinuedPlies,base.config.maxContinuedPlies+protocol.config.maxAdditionalPlies);
  if(fixture)assert.equal(protocol.config.fixtureParentMaximumPlies,base.config.maxContinuedPlies);
  if(!fixture){assert.equal(base.config.maxContinuedPlies,256);assert.equal(protocol.config.maxAdditionalPlies,512);assert.equal(protocol.config.maxTotalContinuedPlies,768);}
  assert.equal(proof.identity,identity);assert.equal(proof.status,fixture?'COMPLETE_CONDITIONAL_ASSEMBLY_FIXTURE_APPEND_QUALIFICATION':'COMPLETE_48_APPEND_QUALIFICATION_UNITS_AND_NATIVE_PROVENANCE');
  assert.equal(proof.evidenceTier,fixture?'ASSEMBLY-FIXTURE':'TRAIN_DEVELOPMENT_APPEND_QUALIFICATION');
  assert.equal(base.schema,'lifeline-teacher-qualification-protocol-v3');
  assert.equal(baseProof.qualificationGate.status,'FAIL_DEVELOPMENT_TEACHER_QUALIFICATION','Parent failed receipt must remain visible');
  assert.equal(baseProof.qualificationGate.checks.all48NaturalTerminals,false);
  const origin=protocol.parentQualification;assert.deepEqual(proof.parentQualification,origin);
  assert.equal(resolve(origin.root),dirname(inputs.qualificationProtocol.path));
  assert.equal(resolve(origin.protocolPath),resolve(inputs.qualificationProtocol.path));assert.equal(origin.protocolSha256,inputs.qualificationProtocol.sha256);
  assert.equal(origin.protocolIdentity,jsHash(base));assert.equal(resolve(origin.verificationPath),resolve(inputs.qualificationVerification.path));
  assert.equal(origin.verificationSha256,inputs.qualificationVerification.sha256);
  for(const document of[protocol,proof])for(const field of['dataIdentity','selectionSha256','teacherProtocolIdentity','teacherLeafContractIdentity','teacherLeafSettings','teacherCore','proposalStrategy','proposalStrategyIdentity'])assert.deepEqual(document[field],base[field],`Append changed ${field}`);
  assert.deepEqual(protocol.selections,base.selections);assert.deepEqual(protocol.frozen,base.frozen);assert.equal(protocol.responseContract,base.responseContract);
  assert.equal(protocol.units.length,48);assert.equal(proof.completed,48);assert.equal(proof.audited,48);
  const ids=base.units.map(row=>row.id).sort();for(const values of[protocol.units,proof.resultRefs,proof.auditRefs])assert.deepEqual(values.map(row=>row.id).sort(),ids);
  const scores=new Map(),root=dirname(inputs.qualificationAppendProtocol.path);let inherited=0,actions=0;
  for(const unit of protocol.units){
    const original=base.units.find(row=>row.id===unit.id),entry=parentResults.get(unit.id);assert(entry);
    for(const field of['id','sampleId','playerCount','response','variant','point','actor'])assert.deepEqual(unit[field],original[field]);
    assert.equal(resolve(unit.parentResult.path),resolve(entry.resultRef.path));assert.equal(unit.parentResult.sha256,entry.resultRef.sha256);
    assert.equal(resolve(unit.parentAudit.path),resolve(entry.auditRef.path));assert.equal(unit.parentAudit.sha256,entry.auditRef.sha256);
    const parent=entry.result;assert.equal(unit.parentFinalStateSha256,jsHash(parent.finalState));assert.equal(unit.parentActionsSha256,jsHash(parent.actions));
    assert.equal(unit.parentContinuedPlies,parent.continuedPlies);assert.equal(unit.prefixActions,parent.actions.length);assert.equal(unit.sourceStateSha256,parent.sourceStateSha256);
    assert(parent.continuedPlies<=base.config.maxContinuedPlies);assert.equal(entry.audit.actions,parent.actions.length);
    assert.equal(entry.audit.terminal,parent.terminal);assert.equal(entry.audit.actorShare,parent.outcome?.actorShare??null);
    assert.equal(unit.inheritedTerminal,parent.terminal===true&&!parent.truncated);
    const ref=proof.resultRefs.find(row=>row.id===unit.id),result=await reader.read({path:safePath(root,ref.path),sha256:ref.sha256});
    assert.equal(result.schema,'lifeline-teacher-qualification-append-unit-v1');assert.equal(result.identity,identity);
    assert.equal(result.unitIdentity,jsHash({identity,unit}));for(const[field,value]of Object.entries(unit))assert.deepEqual(result[field],value);
    assert.equal(result.sourceStateSha256,parent.sourceStateSha256);
    assert(Array.isArray(result.suffixActions));assert.equal(result.appendedPlies,result.suffixActions.length);assert.equal(result.parentContinuedPlies,parent.continuedPlies);
    assert.equal(result.continuedPlies,parent.continuedPlies+result.appendedPlies);assert.equal(result.terminal,true);assert.equal(result.truncated,false);assert.equal(result.finalState.gameOver,true);
    assert(result.appendedPlies<=protocol.config.maxAdditionalPlies&&result.continuedPlies<=protocol.config.maxTotalContinuedPlies);
    if(unit.inheritedTerminal){
      inherited++;assert.equal(result.appendedPlies,0);assert.deepEqual(result.finalState,parent.finalState);assert.deepEqual(result.outcome,parent.outcome);
    }else{
      assert.equal(parent.terminal,false);assert.equal(parent.truncated,true);assert.equal(parent.finalState.gameOver,false);assert.equal(parent.outcome,null);
      assert.equal(parent.continuedPlies,base.config.maxContinuedPlies);
      assert(result.appendedPlies>0);assert.equal(result.suffixActions[0].beforeHash,unit.parentFinalStateSha256);
      for(let index=1;index<result.suffixActions.length;index++)assert.equal(result.suffixActions[index].beforeHash,result.suffixActions[index-1].afterHash);
      assert.equal(result.suffixActions.at(-1).afterHash,jsHash(result.finalState));
    }
    const value=result.outcome?.actorShare;assert(Number.isFinite(value)&&value>=0&&value<=1);assert.equal(result.outcome.shares[result.actor],value);scores.set(unit.id,value);actions+=result.appendedPlies;
    const auditRef=proof.auditRefs.find(row=>row.id===unit.id),audit=await reader.read({path:safePath(root,auditRef.path),sha256:auditRef.sha256});
    assert.equal(audit.schema,'lifeline-teacher-qualification-append-native-audit-v1');assert.equal(audit.status,'PASS_NATIVE_APPEND_QUALIFICATION_UNIT_PROVENANCE');
    assert.equal(audit.identity,identity);assert.equal(audit.resultSha256,ref.sha256);assert.equal(audit.parentResultSha256,entry.resultRef.sha256);assert.equal(audit.parentAuditSha256,entry.auditRef.sha256);
    assert.equal(audit.unitIdentity,result.unitIdentity);assert.equal(audit.parentFinalStateSha256,unit.parentFinalStateSha256);assert.equal(audit.parentActionsSha256,unit.parentActionsSha256);
    assert.equal(audit.kind,unit.inheritedTerminal?'inherited-parent-native-audit':'replayed-suffix-from-parent-native-audit');
    assert.equal(audit.prefixActions,parent.actions.length);assert.equal(audit.suffixActions,result.appendedPlies);assert.equal(audit.terminal,true);assert.equal(audit.actorShare,value);
  }
  assert(inherited<48,'Append requires at least one parent truncation');assert.equal(proof.inheritedTerminals,inherited);assert.equal(proof.continuedUnits,48-inherited);
  assert.equal(proof.suffixReplayedUnits,48-inherited);assert.equal(proof.actions,actions);
  return {identity,proof,scores,provenance:{schema:'lifeline-conditional-qualification-provenance-v1',kind:'native-v3-append-v1',
    baseProtocolIdentity:jsHash(base),baseVerificationSha256:inputs.qualificationVerification.sha256,baseGateStatus:baseProof.qualificationGate.status,
    acceptedProtocolIdentity:identity,appendProtocolRef:inputs.qualificationAppendProtocol,appendVerificationRef:inputs.qualificationAppendVerification,
    inheritedTerminals:inherited,continuedUnits:48-inherited,suffixActions:actions}};
}
