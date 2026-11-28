// Operational recovery only. Preserve the fatal root and the original absolute deadline.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile, readdir, mkdir, copyFile, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { canonical, readChecked, sha256 } from "./three-player-arena-lib.mjs";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../.."), self = fileURLToPath(import.meta.url);
const base = resolve(root, "local_artifacts/hex-player-distill-v3"), docs = resolve(root, "docs/verification/hex-ai-distill-v3");
const original = resolve(base, "final-20261021-r1"), destination = resolve(base, "final-checkout-recovery-20261021-r1");
const verification = resolve(base, "final-checkout-recovery-verification-20261021-r1");
const supervisor = resolve(root, "web/tools/supervise-three-player-job.mjs");
const read = async (p) => JSON.parse(await readFile(p, "utf8"));
const hash = async (p) => sha256(await readFile(p));
const remaining = async () => Math.floor(((await read(resolve(base, "campaign-budget-v2.json"))).deadlineEpochMs - Date.now()) / 1000) - 3;
async function writeNew(p, value) { await writeFile(p, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" }); }
async function snapshot(directory, prefix = "") {
  const result = {};
  for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a,b) => a.name.localeCompare(b.name))) {
    const key = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) Object.assign(result, await snapshot(resolve(directory, entry.name), key));
    else { assert.ok(entry.isFile()); result[key] = await hash(resolve(directory, entry.name)); }
  }
  return result;
}
async function validate() {
  const operational = await read(resolve(original, "supervisor-state.json"));
  assert.equal(operational.status, "FATAL"); assert.match(operational.error, /ENOENT.*PROTOCOL\.md/);
  assert.equal(operational.active_attempt, null); assert.equal(operational.worker_pid, null);
  const jobBytes = await readFile(resolve(original, "job.json")), job = JSON.parse(jobBytes), identityFiles = {};
  for (const p of [supervisor, ...job.identity_files.map((p) => resolve(job.cwd, p))]) identityFiles[p] = await hash(p);
  assert.equal(sha256(JSON.stringify({ raw_job_sha256: sha256(jobBytes), identity_files: identityFiles })), operational.identity,
    "Every frozen operational file must exactly match its pre-interruption bytes");
  const cp = await readChecked(resolve(original, "checkpoint.json"));
  assert.equal(cp.identity, "bcef2fcdc60a2a9785c089036d867ccf67db1211f343f1619301eedaff0ccd92");
  assert.equal(sha256(canonical(cp.identityData)), cp.identity); assert.equal(cp.games.length, 75);
  assert.equal(cp.current.actions.length, 583); assert.equal(cp.phase, "final");
  for (const [p,h] of Object.entries(cp.identityData.sources)) assert.equal(await hash(resolve(root,p)), h, p);
  assert.equal(await hash(cp.candidatePath), cp.identityData.candidate); assert.equal(await hash(cp.parentPath), cp.identityData.parent);
  for (const game of cp.games) { const g = await readChecked(resolve(original, "games", `${game.id}.json`)); assert.equal(g.identity, cp.identity); assert.equal(g.integrity, game.integrity); assert.equal(g.terminal, true); }
  return { cp, job, operational, identityFiles };
}
function detach(command) {
  const child = spawn(process.execPath, command, { cwd: root, windowsHide: true, detached: true, stdio: "ignore" }); child.unref(); return child.pid;
}
async function launch(isVerify) {
  const manifest = await read(resolve(docs, "CHECKOUT_RECOVERY.json"));
  assert.deepEqual(await snapshot(original), manifest.originalFiles, "Original fatal evidence changed");
  const { cp, job } = await validate();
  const active = await readChecked(resolve(destination, "checkpoint.json")); assert.equal(active.identity, cp.identity);
  for (const game of cp.games) assert.equal(await hash(resolve(destination,"games",`${game.id}.json`)), await hash(resolve(original,"games",`${game.id}.json`)));
  if (isVerify) assert.equal(active.phase, "complete");
  const runRoot = isVerify ? verification : destination;
  await mkdir(runRoot, { recursive: true });
  const seconds = await remaining(); assert.ok(seconds > 0, "Original absolute total deadline exhausted");
  const worker = resolve(root, `web/tools/${isVerify ? "verify" : "run"}-hex-distillation-v3-final.mjs`);
  const args = isVerify ? ["--run-root", destination, "--output-root", verification]
    : ["--run-root", destination, "--config", resolve(root,"web/tools/configs/hex-player-policy-v3-final.json"), "--candidate", cp.candidatePath];
  const fresh = { ...job, run_root: runRoot, command: [process.execPath, "--unhandled-rejections=strict", worker, ...args, "--max-seconds", "120"],
    identity_files: [...job.identity_files, self, resolve(docs,"CHECKOUT_RECOVERY.json"), ...(isVerify ? [resolve(destination,"checkpoint.json"),resolve(destination,"summary.json")] : [])],
    max_wall_seconds: seconds };
  const path = resolve(runRoot,"job.json"); await writeNew(path, fresh);
  const pid = detach([supervisor, "--job", path]);
  await writeNew(resolve(base, `checkout-recovery-${isVerify ? "verification" : "final"}.launch.json`), { pid, launchedAt: new Date().toISOString(), maxWallSeconds: seconds, absoluteDeadlineEpochMs: (await read(resolve(base,"campaign-budget-v2.json"))).deadlineEpochMs });
  return pid;
}
const mode = process.argv[2];
if (mode === "prepare-launch") {
  const { cp, operational, identityFiles } = await validate(); const before = await snapshot(original);
  await mkdir(destination); await mkdir(resolve(destination,"games")); await mkdir(resolve(destination,"candidates"));
  for (const name of ["checkpoint.json", ...cp.games.map((g) => `games/${g.id}.json`), ...cp.candidates.map((g) => `candidates/stage-${g.stage}.json`)]) {
    await copyFile(resolve(original,name),resolve(destination,name),1); assert.equal(await hash(resolve(original,name)), await hash(resolve(destination,name)));
  }
  assert.deepEqual(await snapshot(original), before);
  await writeNew(resolve(docs,"CHECKOUT_RECOVERY.json"), { status: "EXACT_HASH_RECOVERY", recordedAt: new Date().toISOString(), originalRoot: original, recoveredRoot: destination, verificationRoot: verification,
    scientificIdentity: cp.identity, originalSupervisor: operational, restoredIdentityFiles: identityFiles, originalFiles: before,
    copiedFiles: await snapshot(destination), reusedGames: 75, preservedInFlightActions: 583,
    originalDeadlineEpochMs: (await read(resolve(base,"campaign-budget-v2.json"))).deadlineEpochMs,
    authorization: "Parent authorized recovery only after exact original job identity equality, in new supervision root within the same absolute 4500-second deadline",
    cause: "Another chat switched the shared checkout, temporarily removing a frozen protocol file; hashes are exactly restored",
    scientificInputsChanged: false, completedGamesRerun: false, budgetExtended: false,
    recoveryTest: "Existing FINAL_RECOVERY.json actual frozen-candidate process crash/resume PASS; native checkpoint and completed seals validated here" });
  const finalPid = await launch(false); const queuePid = detach([self,"queue"]);
  console.log(JSON.stringify({ launched: true, finalPid, queuePid, remainingSeconds: await remaining(), destination, verification }));
} else if (mode === "queue") {
  await writeNew(resolve(base,"checkout-recovery-queue.claim.json"), { pid: process.pid });
  for (;;) {
    const state = await read(resolve(destination,"supervisor-state.json")).catch((e) => e.code === "ENOENT" ? null : Promise.reject(e));
    if (state?.status === "COMPLETE") { const pid = await launch(true); await writeNew(resolve(base,"checkout-recovery-queue.receipt.json"), { status:"LAUNCHED",pid }); break; }
    if ((state && !["RUNNING","STARTING"].includes(state.status)) || await remaining() <= 0) { await writeNew(resolve(base,"checkout-recovery-queue.receipt.json"), { status:state?.status ?? "DEADLINE", launched:false }); break; }
    await new Promise((done) => setTimeout(done,500));
  }
} else throw new Error("Use prepare-launch|queue");
