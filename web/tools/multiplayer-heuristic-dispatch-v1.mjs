// Detached, supervised candidate launch with an immutable absolute deadline.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { openSync, closeSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, unseal, seal, sha, immutable, lease } from './multiplayer-data-lib.mjs';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const rootIndex = process.argv.indexOf('--root'); assert(rootIndex >= 0 && process.argv[rootIndex + 1], 'Expected --root');
const run = resolve(process.argv[rootIndex + 1]), resume = process.argv.includes('--resume');
const supervisor = resolve(ROOT, 'web/tools/supervise-three-player-job.mjs');
const guard = resolve(ROOT, 'web/tools/multiplayer-data-deadline-guard.mjs'), jobPath = resolve(run, 'supervised-job.json');
const budgetPath = resolve(run, 'absolute-budget.json'), release = await lease(resolve(run, 'unqualified-heuristic-dispatch-v1'));
let started = false;
const sleep = ms => new Promise(done => setTimeout(done, ms));
const marker = async name => Boolean(await readFile(resolve(run, name)).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error)));
function detach(script, args, name) {
  const stdout = openSync(resolve(run, `${name}.stdout.log`), 'a'), stderr = openSync(resolve(run, `${name}.stderr.log`), 'a');
  const child = spawn(process.execPath, [script, ...args], { cwd: ROOT, windowsHide: true, detached: true, stdio: ['ignore', stdout, stderr] });
  child.unref(); closeSync(stdout); closeSync(stderr); return child.pid;
}
try {
  const protocolBytes = await readFile(resolve(run, 'protocol.json')), protocol = unseal(JSON.parse(protocolBytes)), job = await json(jobPath);
  assert.equal(protocol.schema, 'lifeline-heuristic-distillation-unqualified-training-protocol-v1');
  for (const [name, expected] of Object.entries({teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true})) assert.equal(protocol[name], expected, `Candidate-only flag ${name}`);
  for (const [file, hash] of Object.entries({ ...protocol.files, ...protocol.implementations })) assert.equal(sha(await readFile(file)), hash, `Frozen input drift: ${file}`);
  for (const [file, hash] of Object.entries(protocol.frozen)) assert.equal(sha(await readFile(resolve(run, 'frozen', file))), hash);
  let rawState = await json(resolve(run, 'supervisor-state.json'), true), state = rawState ? unseal(rawState) : null;
  if (state?.status === 'COMPLETE') console.log(JSON.stringify({ status: 'ALREADY_COMPLETE', run }));
  else {
    const free = await lease(run); await free();
    let budget = await json(budgetPath, true);
    if (!resume) {
      assert(!budget && !state, 'Existing execution requires explicit resume within its original budget');
      assert(!await marker('PAUSE') && !await marker('STOP'), 'Existing pause/stop must be respected');
      const created = Date.now();
      budget = seal({ schema: 'lifeline-absolute-budget-v1', createdEpochMs: created,
        originalDeadlineEpochMs: created + job.max_wall_seconds * 1000, budgetMinutes: job.max_wall_seconds / 60,
        jobSha256: sha(await readFile(jobPath)), protocolSha256: sha(protocolBytes),
        guardSha256: sha(await readFile(guard)), noResumeBudgetExtension: true });
      await immutable(budgetPath, budget);
    } else {
      assert(budget && state, 'Resume requires existing supervisor state and absolute budget');
      assert(['PAUSED', 'INTERRUPTED'].includes(state.status), 'Only paused/interrupted candidate jobs may resume');
    }
    budget = unseal(budget);
    assert.equal(sha(await readFile(jobPath)), budget.jobSha256); assert.equal(sha(protocolBytes), budget.protocolSha256);
    assert.equal(sha(await readFile(guard)), budget.guardSha256);
    assert(Date.now() + 10000 < budget.originalDeadlineEpochMs, 'Original absolute budget exhausted; resume cannot extend it');
    async function ensureGuard(current) {
      let freeGuard;
      try { freeGuard = await lease(resolve(run, 'original-deadline-guard')); }
      catch (error) {
        if (error.code !== 'EADDRINUSE') throw error;
        const receipt = unseal(await json(resolve(run, 'original-deadline-guard.json')));
        assert.equal(receipt.originalDeadlineEpochMs, budget.originalDeadlineEpochMs);
        assert.equal(receipt.supervisorIdentity, current.identity); assert.equal(receipt.guardSha256, budget.guardSha256);
        assert.equal(receipt.status, 'RUNNING'); return receipt.pid;
      }
      await freeGuard();
      const pid = detach(guard, ['--run-root', run, '--deadline-ms', String(budget.originalDeadlineEpochMs)], 'deadline-guard');
      const guardDeadline = Math.min(Date.now() + 15000, budget.originalDeadlineEpochMs);
      while (Date.now() < guardDeadline) {
        const raw = await json(resolve(run, 'original-deadline-guard.json'), true), receipt = raw ? unseal(raw) : null;
        if (receipt?.pid === pid) { assert(['RUNNING', 'COMPLETE_BEFORE_ORIGINAL_DEADLINE'].includes(receipt.status)); return pid; }
        await sleep(50);
      }
      throw new Error('Conditional deadline guard did not become ready');
    }
    let guardPid = resume ? await ensureGuard(state) : null;
    const supervisorPid = detach(supervisor, ['--job', jobPath, ...(resume ? ['--resume'] : [])], 'supervisor'); started = true;
    // Readiness has its own bounded allowance; the existing supervisor still
    // counts all startup time inside the unchanged worker segment and deadline.
    assert(Number.isInteger(job.worker_wall_seconds) && job.worker_wall_seconds >= 10);
    const startupAllowanceMs = Math.min(60000, job.worker_wall_seconds * 1000);
    const startupDeadline = Math.min(Date.now() + startupAllowanceMs, budget.originalDeadlineEpochMs);
    while (Date.now() < startupDeadline) {
      rawState = await json(resolve(run, 'supervisor-state.json'), true); state = rawState ? unseal(rawState) : null;
      assert(!state || !['FATAL', 'RETRY_EXHAUSTED', 'STOPPED', 'BUDGET_EXHAUSTED'].includes(state.status), `Supervisor ${state?.status}`);
      if (state?.supervisor_pid === supervisorPid && state.worker_identity && (state.worker_pid || state.status === 'COMPLETE')) break;
      await sleep(100);
    }
    assert(state?.supervisor_pid === supervisorPid && state.worker_identity && (state.worker_pid || state.status === 'COMPLETE'), 'Supervisor did not establish candidate identity within startup allowance'); guardPid ??= await ensureGuard(state);
    console.log(JSON.stringify({ status: 'UNQUALIFIED_HEURISTIC_V1_SUPERVISED_WITH_ORIGINAL_ABSOLUTE_BUDGET', run, supervisorPid, guardPid,
      startupAllowanceMs, workerWallSeconds: job.worker_wall_seconds, originalDeadlineEpochMs: budget.originalDeadlineEpochMs, pause: resolve(run, 'PAUSE'), stop: resolve(run, 'STOP'),
      resume: 'Use this launcher with --resume. The immutable original deadline never changes.' }));
  }
} catch (error) {
  if (started) await writeFile(resolve(run, 'STOP'), `Candidate launcher failed closed: ${error.message}\n`, { flag: 'a' }).catch(() => {});
  console.error(error.stack); process.exitCode = 1;
} finally { await release(); }
