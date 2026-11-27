// V2 transport copy selects the dedicated supervisor; budget/guard behavior is unchanged.
// Detached, supervised teacher launch with an immutable absolute deadline.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { openSync, closeSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, unseal, seal, sha, immutable, lease } from './multiplayer-data-lib.mjs';
import { boundedMap } from './multiplayer-verified-io-v2.mjs';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const rootIndex = process.argv.indexOf('--root'); assert(rootIndex >= 0 && process.argv[rootIndex + 1], 'Expected --root');
const run = resolve(process.argv[rootIndex + 1]), resume = process.argv.includes('--resume');
const supervisor = resolve(ROOT, 'web/tools/supervise-multiplayer-heuristic-job-v2.mjs');
const guard = resolve(ROOT, 'web/tools/multiplayer-data-deadline-guard.mjs'), jobPath = resolve(run, 'supervised-job.json');
const budgetPath = resolve(run, 'absolute-budget.json'), release = await lease(resolve(run, 'teacher-launcher'));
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
  const validationStartedEpochMs = Date.now();
  await boundedMap(Object.entries({ ...protocol.files, ...protocol.implementations }), async ([file, hash]) => assert.equal(sha(await readFile(file)), hash, `Frozen input drift: ${file}`));
  await boundedMap(Object.entries(protocol.frozen), async ([file, hash]) => assert.equal(sha(await readFile(resolve(run, 'frozen', file))), hash));
  const frozenInputValidationMs = Date.now() - validationStartedEpochMs;
  if (process.argv.includes('--validate-only')) {
    assert.equal(protocol.preflightOnly, true, 'Validation-only transport requires a cost-only protocol');
    console.log(JSON.stringify({ status: 'TRANSPORT_VALIDATION_ONLY_NO_DISPATCH', run, frozenInputValidationMs, inputCount: Object.keys(protocol.files).length }));
  } else {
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
      assert(['PAUSED', 'INTERRUPTED'].includes(state.status), 'Only paused/interrupted teacher jobs may resume');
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
      for (let i = 0; i < 100; i++) {
        const raw = await json(resolve(run, 'original-deadline-guard.json'), true), receipt = raw ? unseal(raw) : null;
        if (receipt?.pid === pid) { assert(['RUNNING', 'COMPLETE_BEFORE_ORIGINAL_DEADLINE'].includes(receipt.status)); return pid; }
        await sleep(50);
      }
      throw new Error('Teacher deadline guard did not become ready');
    }
    let guardPid = resume ? await ensureGuard(state) : null;
    const supervisorPid = detach(supervisor, ['--job', jobPath, ...(resume ? ['--resume'] : [])], 'supervisor'); started = true;
    for (let i = 0; i < 100; i++) {
      rawState = await json(resolve(run, 'supervisor-state.json'), true); state = rawState ? unseal(rawState) : null;
      if (state?.worker_identity) break;
      assert(!state || !['FATAL', 'RETRY_EXHAUSTED'].includes(state.status), `Supervisor ${state?.status}`);
      await sleep(100);
    }
    assert(state?.worker_identity, 'Supervisor did not establish teacher identity'); guardPid ??= await ensureGuard(state);
    console.log(JSON.stringify({ status: 'TEACHER_SUPERVISED_WITH_ORIGINAL_ABSOLUTE_BUDGET', run, supervisorPid, guardPid, frozenInputValidationMs,
      originalDeadlineEpochMs: budget.originalDeadlineEpochMs, pause: resolve(run, 'PAUSE'), stop: resolve(run, 'STOP'),
      resume: 'Use this launcher with --resume. The immutable original deadline never changes.' }));
  }
  }
} catch (error) {
  if (started) await writeFile(resolve(run, 'STOP'), `Teacher launcher failed closed: ${error.message}\n`, { flag: 'a' }).catch(() => {});
  console.error(error.stack); process.exitCode = 1;
} finally { await release(); }
