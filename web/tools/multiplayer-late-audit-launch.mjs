import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { openSync, closeSync } from 'node:fs';
import { readFile, writeFile, mkdir, realpath } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, unseal, seal, sha, atomic, immutable, lease } from './multiplayer-data-lib.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const data = resolve(process.argv[2]), output = resolve(process.argv[3]), run = resolve(process.argv[4]);
const resume = process.argv.includes('--resume'), manifestPath = resolve(data, 'manifest.json');
const worker = resolve(root, 'web/tools/multiplayer-late-data-audit.mjs'), supervisor = resolve(root, 'web/tools/supervise-three-player-job.mjs');
const guard = resolve(root, 'web/tools/multiplayer-data-deadline-guard.mjs'), jobPath = resolve(run, 'supervised-job.json');
const budgetPath = resolve(run, 'absolute-budget.json'); await mkdir(run, { recursive: true });
const release = await lease(resolve(run, 'audit-launcher')); let started = false;
const sleep = ms => new Promise(done => setTimeout(done, ms));
function detach(script, args, name) {
  const out = openSync(resolve(run, `${name}.stdout.log`), 'a'), err = openSync(resolve(run, `${name}.stderr.log`), 'a');
  const child = spawn(process.execPath, [script, ...args], { cwd: root, windowsHide: true, detached: true, stdio: ['ignore', out, err] });
  child.unref(); closeSync(out); closeSync(err); return child.pid;
}
try {
  const manifest = unseal(await json(manifestPath)); assert.equal(manifest.status, 'COMPLETE');
  const recoveryProbe = process.argv.includes('--recovery-probe');
  assert(!recoveryProbe || manifest.config.evidenceTier === 'RECOVERY-FIXTURE', 'Recovery injection is fixture-only');
  let state = await json(resolve(run, 'supervisor-state.json'), true), budget = await json(budgetPath, true);
  if (state) state = unseal(state);
  if (state?.status === 'COMPLETE') console.log(JSON.stringify({ status: 'ALREADY_COMPLETE', run }));
  else {
    const canonical = (await realpath(run)).toLowerCase();
    const ports = { supervisor: 20000 + parseInt(sha(`supervisor:${canonical}`).slice(0, 8), 16) % 20000,
      host: 40000 + parseInt(sha(`worker-host:${canonical}`).slice(0, 8), 16) % 20000,
      worker: 42000 + parseInt(sha(run.toLowerCase()).slice(0, 8), 16) % 18000,
      launcher: 42000 + parseInt(sha(resolve(run, 'audit-launcher').toLowerCase()).slice(0, 8), 16) % 18000,
      guard: 42000 + parseInt(sha(resolve(run, 'original-deadline-guard').toLowerCase()).slice(0, 8), 16) % 18000 };
    assert.equal(new Set(Object.values(ports)).size, 5, 'Lease port collision');
    for (const [role, port] of Object.entries(ports)) {
      if (role === 'launcher' || resume && role === 'guard') continue;
      const server = createServer(socket => socket.destroy());
      await new Promise((done, reject) => { server.once('error', reject); server.listen({ host: '127.0.0.1', port, exclusive: true }, done); });
      await new Promise(done => server.close(done));
    }
    if (!resume) {
      assert(!state && !budget, 'Existing audit requires explicit resume');
      for (const marker of ['STOP', 'PAUSE']) assert(!await readFile(resolve(run, marker)).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error)), `Existing ${marker}`);
      const frozen = unseal(await json(resolve(data, 'frozen-files.json')));
      await atomic(jobPath, { schema: 'lifeline-supervised-job-v1', command: [process.execPath, worker, data, output, '--audit-root', run,
          ...(recoveryProbe ? ['--crash-after-episode', '1'] : [])],
        cwd: root, run_root: run, identity_files: [worker, fileURLToPath(import.meta.url), guard, manifestPath,
          resolve(root, 'web/tools/multiplayer-data-lib.mjs'), resolve(root, 'web/tools/multiplayer-late-data-lib.mjs'),
          resolve(data, 'exclusion-index.json'), ...Object.keys(frozen).map(name => resolve(data, 'frozen', name)),
          ...manifest.episodes.map(ref => resolve(data, ref.path))],
        max_wall_seconds: 600, worker_wall_seconds: 180, max_restarts: 3, max_no_progress_exits: 2, poll_ms: 200 });
      const createdEpochMs = Date.now();
      budget = seal({ schema: 'lifeline-absolute-budget-v1', createdEpochMs, originalDeadlineEpochMs: createdEpochMs + 600000,
        manifestSha256: sha(await readFile(manifestPath)), jobSha256: sha(await readFile(jobPath)),
        guardSha256: sha(await readFile(guard)), noResumeBudgetExtension: true });
      await immutable(budgetPath, budget);
    } else assert(budget && state && ['PAUSED', 'INTERRUPTED'].includes(state.status), 'Only paused/interrupted audits can resume');
    budget = unseal(budget); assert(Date.now() + 10000 < budget.originalDeadlineEpochMs, 'Original audit budget exhausted');
    assert.equal(budget.jobSha256, sha(await readFile(jobPath))); assert.equal(budget.guardSha256, sha(await readFile(guard)));
    assert.equal(budget.manifestSha256, sha(await readFile(manifestPath)));
    async function ensureGuard() {
      let unlock;
      try { unlock = await lease(resolve(run, 'original-deadline-guard')); }
      catch (error) {
        if (error.code !== 'EADDRINUSE') throw error;
        const receipt = unseal(await json(resolve(run, 'original-deadline-guard.json')));
        assert.equal(receipt.status, 'RUNNING'); assert.equal(receipt.originalDeadlineEpochMs, budget.originalDeadlineEpochMs);
        assert.equal(receipt.supervisorIdentity, state.identity); assert.equal(receipt.guardSha256, budget.guardSha256); return receipt.pid;
      }
      await unlock(); const pid = detach(guard, ['--run-root', run, '--deadline-ms', String(budget.originalDeadlineEpochMs)], 'deadline-guard');
      for (let i = 0; i < 100; i++) {
        const raw = await json(resolve(run, 'original-deadline-guard.json'), true);
        if (raw && unseal(raw).pid === pid) { assert(['RUNNING', 'COMPLETE_BEFORE_ORIGINAL_DEADLINE'].includes(unseal(raw).status)); return pid; }
        await sleep(50);
      }
      throw new Error('Audit guard not ready');
    }
    let guardPid = resume ? await ensureGuard() : null;
    const supervisorPid = detach(supervisor, ['--job', jobPath, ...(resume ? ['--resume'] : [])], 'supervisor'); started = true;
    for (let i = 0; i < 100; i++) {
      const raw = await json(resolve(run, 'supervisor-state.json'), true); state = raw ? unseal(raw) : null;
      if (state?.worker_identity) break;
      if (state && ['FATAL', 'RETRY_EXHAUSTED'].includes(state.status)) throw new Error(`Audit supervisor ${state.status}`);
      await sleep(100);
    }
    assert(state?.worker_identity, 'Audit worker identity missing'); guardPid ??= await ensureGuard();
    console.log(JSON.stringify({ status: 'SUPERVISED_CANONICAL_AUDIT_WITH_ORIGINAL_DEADLINE', run, supervisorPid, guardPid,
      originalDeadlineEpochMs: budget.originalDeadlineEpochMs, ports, pause: resolve(run, 'PAUSE'), stop: resolve(run, 'STOP'), resume: 'Use this launcher with --resume' }));
  }
} catch (error) {
  if (started) await writeFile(resolve(run, 'STOP'), `Audit launcher failed closed: ${error.message}\n`, { flag: 'a' }).catch(() => {});
  console.error(error.stack); process.exitCode = 1;
} finally { await release(); }
