import assert from "node:assert/strict";
import { readFile, readdir, writeFile, copyFile } from "node:fs/promises";
import { resolve } from "node:path";
import { canonical, readChecked, sha256, exists } from "./three-player-arena-lib.mjs";
const root = process.cwd(), base = resolve(root,"local_artifacts/hex-player-distill-v3"), docs = resolve(root,"docs/verification/hex-ai-distill-v3");
const read = async (p) => JSON.parse(await readFile(p,"utf8"));
const hash = async (p) => sha256(await readFile(p));
async function readSupervisor(path) { const value = await read(path), {integrity,...body} = value; assert.equal(sha256(JSON.stringify(body)),integrity,"Supervisor seal mismatch"); return value; }
const manifest = await read(resolve(docs,"CHECKOUT_RECOVERY.json"));
const source = manifest.originalRoot, finalRoot = manifest.recoveredRoot, verifyRoot = manifest.verificationRoot;
async function snapshot(directory,prefix="") {
  const out = {};
  for (const entry of (await readdir(directory,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))) {
    const key = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) Object.assign(out,await snapshot(resolve(directory,entry.name),key));
    else out[key] = await hash(resolve(directory,entry.name));
  }
  return out;
}
assert.deepEqual(await snapshot(source),manifest.originalFiles,"Original fatal run changed");
const original = await readChecked(resolve(source,"checkpoint.json")), cp = await readChecked(resolve(finalRoot,"checkpoint.json"));
assert.equal(cp.identity,original.identity); assert.equal(sha256(canonical(cp.identityData)),cp.identity);
assert.deepEqual(cp.identityData,original.identityData);
for (const [path,expected] of Object.entries(cp.identityData.sources)) assert.equal(await hash(resolve(root,path)),expected,path);
assert.equal(await hash(cp.parentPath),cp.identityData.parent); assert.equal(await hash(cp.candidatePath),cp.identityData.candidate);
const configPath=resolve(root,"web/tools/configs/hex-player-policy-v3-final.json");
assert.equal(await hash(configPath),cp.identityData.config); assert.deepEqual(await read(configPath),cp.config);
for (const g of original.games) assert.equal(await hash(resolve(finalRoot,"games",`${g.id}.json`)),await hash(resolve(source,"games",`${g.id}.json`)));
const partialGame = await exists(resolve(finalRoot,"games",`${original.current.id}.json`))
  ? await readChecked(resolve(finalRoot,"games",`${original.current.id}.json`)) : cp.current;
assert.equal(partialGame.id,original.current.id); assert.deepEqual(partialGame.actions.slice(0,original.current.actions.length),original.current.actions);
const finalState = await readSupervisor(resolve(finalRoot,"supervisor-state.json")); assert.notEqual(finalState.status,"RUNNING");
assert.equal(finalState.worker_identity,cp.identity);
const verificationState = await exists(resolve(verifyRoot,"supervisor-state.json")) ? await readSupervisor(resolve(verifyRoot,"supervisor-state.json")) : null;
assert.notEqual(verificationState?.status,"RUNNING");
const summary = await exists(resolve(finalRoot,"summary.json")) ? await readChecked(resolve(finalRoot,"summary.json")) : null;
const report = await exists(resolve(verifyRoot,"report.json")) ? await readChecked(resolve(verifyRoot,"report.json")) : null;
const verificationCheckpoint = await exists(resolve(verifyRoot,"checkpoint.json")) ? await readChecked(resolve(verifyRoot,"checkpoint.json")) : null;
if (summary) { assert.equal(summary.integrity,cp.summaryIntegrity); assert.equal(summary.identity,cp.identity); }
if (report) {
  assert.equal(report.sourceIdentity,cp.identity); assert.equal(report.status,"PASS"); assert.equal(report.games,90); assert.equal(cp.games.length,90);
  assert.equal(report.identity,verificationState.worker_identity); assert.equal(verificationCheckpoint.identity,report.identity); assert.equal(verificationCheckpoint.checked.length,report.games);
  assert.equal(report.identity,sha256(canonical({training:cp.identity,verifier:await hash(resolve(root,"web/tools/verify-hex-distillation-v3-final.mjs"))})));
}
const verified = cp.phase === "complete" && finalState.status === "COMPLETE" && verificationState?.status === "COMPLETE" && report?.status === "PASS";
if (verified) {
  assert.equal((await read(resolve(docs,"IDENTITY_AUDIT.json"))).status,"PASS");
  assert.ok(finalState.updated_epoch_ms <= manifest.originalDeadlineEpochMs,"FINAL completed after the original absolute deadline");
  assert.ok(verificationState.updated_epoch_ms <= manifest.originalDeadlineEpochMs,"Verification completed after the original absolute deadline");
}
const roots = { train:resolve(base,"train-20261021-r1"), "train-verification":resolve(base,"train-verification-20261021-r1"),
  "final-original-fatal":source, final:finalRoot, "final-verification":verifyRoot };
for (const [stage,directory] of Object.entries(roots)) {
  for (const name of ["job.json","supervisor-state.json",stage.endsWith("verification")?"report.json":"summary.json"]) {
    const path = resolve(directory,name); if(await exists(path)) await copyFile(path,resolve(docs,`${stage}.${name}`),1);
  }
}
if (verificationCheckpoint && !report) await copyFile(resolve(verifyRoot,"checkpoint.json"),resolve(docs,"final-verification.partial-checkpoint.json"),1);
await copyFile(cp.candidatePath,resolve(docs,"hex-player-policy-v3.candidate.json"),1);
const terminalAudit = await exists(resolve(docs,"TERMINAL_SUMMARY_AUDIT.json")) ? await read(resolve(docs,"TERMINAL_SUMMARY_AUDIT.json")) : null;
if (terminalAudit) {
  assert.equal(terminalAudit.sourceIdentity,cp.identity); assert.equal(terminalAudit.games,90); assert.equal(terminalAudit.fullPolicyVerification,false);
  assert.equal(terminalAudit.summarySha256,await hash(resolve(finalRoot,"summary.json")));
  assert.ok(terminalAudit.completedEpochMs<=manifest.originalDeadlineEpochMs);
}
const receipt = { status:verified?"COMPLETE_VERIFIED":"INCOMPLETE", scientificIdentity:cp.identity, candidateSha256:await hash(cp.candidatePath),
  originalFilesUnchanged:true, reusedCompletedGames:original.games.length, preservedInFlightActions:original.current.actions.length,
  finalCompletedGames:cp.games.length, finalStatus:finalState.status, verificationStatus:verificationState?.status??"NOT_STARTED", final:summary, verification:report, terminalAndSummaryAudit:terminalAudit,
  partialVerification: report || !verificationCheckpoint ? null : { status:"INCOMPLETE_NOT_A_PASS", checkedGames:verificationCheckpoint.checked.length,
    actions:verificationCheckpoint.checked.reduce((s,g)=>s+g.actions,0), policyDecisions:verificationCheckpoint.checked.reduce((s,g)=>s+g.policyDecisions,0),
    checkpointSha256:await hash(resolve(verifyRoot,"checkpoint.json")), resumeRoot:verifyRoot },
  hardBudgetSeconds:4500, absoluteDeadlineEpochMs:manifest.originalDeadlineEpochMs, originalStartPreserved:true,
  independentlyVerifiedPromotion:verified && Boolean(summary?.promotion?.pass ?? summary?.promote), defaultsChanged:false,deployed:false,
  command:"node web/tools/collect-hex-v3-checkout-recovery.mjs" };
await writeFile(resolve(docs,"delivery-receipt.json"),`${JSON.stringify(receipt,null,2)}\n`,{flag:"wx"});
console.log(JSON.stringify(receipt));
