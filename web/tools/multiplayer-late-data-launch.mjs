import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { openSync, closeSync } from 'node:fs';
import { readFile, writeFile, realpath } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, unseal, seal, sha, atomic, immutable, lease } from './multiplayer-data-lib.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const option = (key, fallback) => process.argv.includes(key) ? process.argv[process.argv.indexOf(key) + 1] : fallback;
const run = resolve(option('--run-root', 'local_artifacts/multiplayer-20261023/late-data-v1'));
const configPath = resolve(option('--config', 'web/tools/configs/multiplayer-late-data-v1.json'));
const worker = resolve(root, 'web/tools/multiplayer-late-data-run.mjs'), supervisor = resolve(root, 'web/tools/supervise-three-player-job.mjs');
const guard = resolve(root, 'web/tools/multiplayer-data-deadline-guard.mjs'), jobPath = resolve(run, 'supervised-job.json');
const budgetPath = resolve(run, 'absolute-budget.json'), resume = process.argv.includes('--resume');
const launcherLease = await lease(resolve(run, 'late-launcher'));
let startedByThisInvocation = false;
const sleep = ms => new Promise(done => setTimeout(done, ms));
async function preflightPorts() {
  const canonical = (await realpath(run)).toLowerCase();
  const ports = {
    supervisor: 20000 + parseInt(sha(`supervisor:${canonical}`).slice(0, 8), 16) % 20000,
    workerHost: 40000 + parseInt(sha(`worker-host:${canonical}`).slice(0, 8), 16) % 20000,
    worker: 42000 + parseInt(sha(run.toLowerCase()).slice(0, 8), 16) % 18000,
    launcher: 42000 + parseInt(sha(resolve(run, 'late-launcher').toLowerCase()).slice(0, 8), 16) % 18000,
    guard: 42000 + parseInt(sha(resolve(run, 'original-deadline-guard').toLowerCase()).slice(0, 8), 16) % 18000,
  };
  assert.equal(new Set(Object.values(ports)).size, Object.keys(ports).length, 'Lease ports collide within this run; use a new reviewed run directory');
  for (const [role, port] of Object.entries(ports)) {
    if (role === 'launcher' || (resume && role === 'guard')) continue;
    const server = createServer(socket => socket.destroy());
    try { await new Promise((done, reject) => { server.once('error', reject); server.listen({ host: '127.0.0.1', port, exclusive: true }, done); }); }
    catch (error) { throw new Error(`Preflight ${role} lease port ${port} unavailable (${error.code}); no budget or worker started`, { cause: error }); }
    await new Promise(done => server.close(done));
  }
  return ports;
}
function detach(script, args, name) {
  const out = openSync(resolve(run, `${name}.stdout.log`), 'a'), err = openSync(resolve(run, `${name}.stderr.log`), 'a');
  const child = spawn(process.execPath, [script, ...args], { cwd: root, windowsHide: true, detached: true, stdio: ['ignore', out, err] });
  child.unref(); closeSync(out); closeSync(err); return child.pid;
}
try {
  const config = await json(configPath), preparation = unseal(await json(resolve(run, 'preparation.json')));
  assert.equal(sha(await readFile(configPath)), preparation.configSha256);
  assert.equal(sha(await readFile(resolve(run, 'exclusion-index.json'))), preparation.exclusionIndexSha256);
  const frozen = unseal(await json(resolve(run, 'frozen-files.json')));
  let budget = await json(budgetPath, true), state = await json(resolve(run, 'supervisor-state.json'), true);
  if (state) state = unseal(state);
  if (state?.status === 'COMPLETE') { console.log(JSON.stringify({ status: 'ALREADY_COMPLETE', run })); }
  else {
    const leasePorts = await preflightPorts();
    // Acquire the worker lease just to rule out an active worker before launch.
    const workerLease = await lease(run); await workerLease();
    if (!resume) {
      assert(!budget && !state, 'Existing execution requires explicit resume, never a new budget');
      assert(!await readFile(resolve(run, 'PAUSE')).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error)), 'Existing PAUSE must be respected');
      assert(!await readFile(resolve(run, 'STOP')).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error)), 'Existing STOP must be respected');
      const job = { schema: 'lifeline-supervised-job-v1', command: [process.execPath, worker, '--config', configPath, '--run-root', run],
        cwd: root, run_root: run, identity_files: [worker, configPath, guard, resolve(root, 'web/tools/multiplayer-data-lib.mjs'),
          resolve(root, 'web/tools/multiplayer-late-data-lib.mjs'), resolve(run, 'preparation.json'), resolve(run, 'exclusion-index.json'),
          resolve(run, 'frozen-files.json'), ...Object.keys(frozen).map(name => resolve(run, 'frozen', name))],
        max_wall_seconds: config.budgetMinutes * 60, worker_wall_seconds: 600, max_restarts: 5, max_no_progress_exits: 2, poll_ms: 500 };
      await atomic(jobPath, job);
      budget = seal({ schema: 'lifeline-absolute-budget-v1', createdEpochMs: Date.now(),
        originalDeadlineEpochMs: Date.now() + config.budgetMinutes * 60000, budgetMinutes: config.budgetMinutes,
        jobSha256: sha(await readFile(jobPath)), configSha256: preparation.configSha256,
        guardSha256: sha(await readFile(guard)), noResumeBudgetExtension: true });
      await immutable(budgetPath, budget);
    } else {
      assert(budget && state, 'Resume requires an existing budget and supervisor state');
      assert(['PAUSED', 'INTERRUPTED'].includes(state.status), 'Only a paused/interrupted run can resume within its original budget');
    }
    budget = unseal(budget);
    assert.equal(sha(await readFile(jobPath)), budget.jobSha256); assert.equal(sha(await readFile(guard)), budget.guardSha256);
    assert(Date.now() + 10000 < budget.originalDeadlineEpochMs, 'Original absolute budget already exhausted');
    async function ensureGuard(currentState) {
      let free;
      try { free = await lease(resolve(run, 'original-deadline-guard')); }
      catch (error) {
        if (error.code !== 'EADDRINUSE') throw error;
        const receipt = unseal(await json(resolve(run, 'original-deadline-guard.json')));
        assert.equal(receipt.originalDeadlineEpochMs, budget.originalDeadlineEpochMs);
        assert.equal(receipt.supervisorIdentity, currentState.identity); assert.equal(receipt.guardSha256, budget.guardSha256);
        assert.equal(receipt.status, 'RUNNING'); return receipt.pid;
      }
      await free();
      const pid = detach(guard, ['--run-root', run, '--deadline-ms', String(budget.originalDeadlineEpochMs)], 'deadline-guard');
      for (let i = 0; i < 100; i++) {
        const raw = await json(resolve(run, 'original-deadline-guard.json'), true), receipt = raw ? unseal(raw) : null;
        if (receipt?.pid === pid) {
          assert(['RUNNING', 'COMPLETE_BEFORE_ORIGINAL_DEADLINE'].includes(receipt.status)); return pid;
        }
        await sleep(50);
      }
      throw new Error('Deadline guard did not become ready');
    }
    // A paused run gets its immutable-budget guard before the worker resumes.
    let guardPid = resume ? await ensureGuard(state) : null;
    const supervisorPid = detach(supervisor, ['--job', jobPath, ...(resume ? ['--resume'] : [])], 'supervisor');
    startedByThisInvocation = true;
    for (let i = 0; i < 100; i++) {
      const raw = await json(resolve(run, 'supervisor-state.json'), true); state = raw ? unseal(raw) : null;
      if (state?.worker_identity) break;
      if (state && ['FATAL', 'RETRY_EXHAUSTED'].includes(state.status)) throw new Error(`Supervisor ${state.status}`);
      await sleep(100);
    }
    assert(state?.worker_identity, 'Supervisor did not establish worker identity');
    guardPid ??= await ensureGuard(state);
    console.log(JSON.stringify({ status: 'SUPERVISED_WITH_ORIGINAL_ABSOLUTE_BUDGET', run,
      supervisorPid, guardPid, leasePorts, originalDeadlineEpochMs: budget.originalDeadlineEpochMs,
      episodes: preparation.tasks.length, maximumActions: preparation.maximumActions,
      pause: resolve(run, 'PAUSE'), stop: resolve(run, 'STOP'), resume: 'Use this launcher with --resume; never reset absolute-budget.json' }));
  }
} catch (error) {
  // The supervisor will checkpoint or terminate its worker if launch is incomplete.
  if (startedByThisInvocation) await writeFile(resolve(run, 'STOP'), `Launcher failed closed: ${error.message}\n`, { flag: 'a' }).catch(() => {});
  console.error(error.stack); process.exitCode = 1;
} finally { await launcherLease(); }
