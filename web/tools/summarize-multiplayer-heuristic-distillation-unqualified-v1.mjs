import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {json,unseal,sha} from './multiplayer-data-lib.mjs';
import {FLAGS,TIER,PREFIX,checkFlags} from './multiplayer-heuristic-distillation-unqualified-lib-v1.mjs';
const root=resolve(process.argv[2]),output=resolve(process.argv[3]),hash=async path=>sha(await readFile(path));
const protocol=unseal(await json(resolve(root,'protocol.json'))),proof=unseal(await json(resolve(root,'verification.json')));checkFlags(protocol);checkFlags(proof);
assert.equal(protocol.schema,`${PREFIX}-protocol-v1`);assert.equal(proof.schema,`${PREFIX}-verification-v1`);assert.equal(proof.identity,sha(JSON.stringify(protocol)));
assert.equal(proof.complete,true);assert.equal(proof.heldoutBodiesRead,0);assert.equal(proof.independentAuditRequired,true);assert.equal(proof.verifierRole,'producer-completion-integrity-only');
for(const[path,expected]of Object.entries(proof.sourceHashes))assert.equal(await hash(path),expected);assert.equal(await hash(proof.manifestRef.path),proof.manifestRef.sha256);
const manifest=unseal(await json(proof.manifestRef.path));assert.equal(sha(JSON.stringify(manifest)),proof.manifestIdentity);checkFlags(manifest);
assert.equal(manifest.entries.length,protocol.inventory.selections.length);const counts={};
for(const row of manifest.entries){const key=`${row.sampleRef.split}:p${row.sampleRef.playerCount}:${row.origin.kind}:${row.status}`;counts[key]=(counts[key]??0)+1;}
const report={schema:`${PREFIX}-summary-v1`,status:proof.status,...FLAGS,evidenceTier:TIER,fixture:Boolean(protocol.config.fixture),root,
 protocolRef:{path:resolve(root,'protocol.json'),sha256:await hash(resolve(root,'protocol.json')),identity:proof.identity},proofRef:{path:resolve(root,'verification.json'),sha256:await hash(resolve(root,'verification.json'))},manifestRef:proof.manifestRef,manifestIdentity:proof.manifestIdentity,
 fixedStates:proof.selectionCount,inheritedStates:proof.inheritedEntries,newStates:proof.newEntries,newCompletedCells:proof.completedCells,newExhaustedCells:proof.exhaustedCells,newEligibleLabels:proof.eligibleLabels,
 unionEligibleLabels:manifest.entries.filter(row=>row.fitEligible).length,counts,heldoutBodiesRead:0,qualificationFailureRefs:manifest.qualificationFailureRefs,independentAuditRequired:true,
 sourceHashes:proof.sourceHashes,command:process.argv,boundary:'Producer completion integrity summary only. Requires the separate independent union audit before assembly/fitting. Original teacher qualification remains failed; no strength or production promotion.'};
await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,fixedStates:report.fixedStates,inheritedStates:report.inheritedStates,newStates:report.newStates,newEligibleLabels:report.newEligibleLabels}));
