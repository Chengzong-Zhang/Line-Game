// V3 cost-only admission around unchanged detached supervisor/deadline machinery.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { readFile, writeFile, realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json, unseal, sha, lease } from '../multiplayer-data-lib.mjs';
import { ROOT, FLAGS, hashFile, digest, verifyInputs } from './v3-teacher-calibration-probe-v1.mjs';

const at = process.argv.indexOf('--root'); assert(at >= 0 && process.argv[at + 1], 'Expected --root');
const run = resolve(process.argv[at + 1]), resume = process.argv.includes('--resume');
const role = 'v3-calibration-cost-launcher', release = await lease(resolve(run, role));
const launch = resolve(ROOT, 'web/tools/multiplayer-fixed-teacher-launch-v1.mjs');
const sleep = ms => new Promise(done => setTimeout(done, ms));
let dispatched = false;
try {
  const protocol = unseal(await json(resolve(run, 'protocol.json'))); await verifyInputs(run, protocol);
  const job = await json(resolve(run, 'supervised-job.json'));
  assert.equal(resolve(job.run_root), run);
  assert.deepEqual(job.command, [process.execPath, resolve(ROOT, 'web/tools/experiments/v3-teacher-calibration-probe-v1.mjs'), 'run', '--root', run]);
  assert.equal(job.max_wall_seconds, protocol.config.maxWallSeconds);
  assert.equal(job.worker_wall_seconds, protocol.config.maxWallSeconds);
  assert.equal(job.stop_grace_seconds, 3); assert.equal(job.poll_ms, 100);
  assert.equal(job.max_restarts, 2); assert.equal(job.max_no_progress_exits, 2);
  const rawPrevious = await json(resolve(run, 'supervisor-state.json'), true);
  const previous = rawPrevious ? unseal(rawPrevious) : null;
  if (previous?.status === 'COMPLETE') {
    const proof = unseal(await json(resolve(run, 'observation.json')));
    assert.equal(proof.schema, 'lifeline-v3-calibration-cost-observation-v1');
    assert.equal(proof.identity, digest(protocol)); assert.deepEqual(proof.flags, FLAGS);
    assert.equal(proof.checkpointSha256, digest(await json(resolve(run, 'checkpoint.json'))));
    for (const [index, ref] of proof.stepRefs.entries()) {
      assert.equal(ref.path, `steps/${String(index).padStart(5, '0')}.json`);
      assert.equal(await hashFile(resolve(run, ref.path)), ref.sha256);
    }
    console.log(JSON.stringify({ status: 'ALREADY_COMPLETE_COST_OBSERVATION_ARTIFACTS_VERIFIED', run, flags: FLAGS }));
  } else {
    if (resume) {
      assert(previous && ['PAUSED', 'INTERRUPTED'].includes(previous.status), 'Only paused/interrupted jobs may resume');
      const budget = unseal(await json(resolve(run, 'absolute-budget.json')));
      assert.equal(budget.noResumeBudgetExtension, true);
      assert(Date.now() + 10000 < budget.originalDeadlineEpochMs, 'Original deadline cannot be extended or refunded');
      assert(!await readFile(resolve(run, 'STOP')).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error)), 'STOP forbids resume');
    } else assert(!previous && !await json(resolve(run, 'absolute-budget.json'), true), 'Existing execution requires explicit resume');
    const canonical = (await realpath(run)).toLowerCase();
    const dataPort = path => 42000 + parseInt(sha(resolve(path).toLowerCase()).slice(0, 8), 16) % 18000;
    const ports = {
      supervisor: 20000 + parseInt(sha(`supervisor:${canonical}`).slice(0, 8), 16) % 20000,
      workerHost: 40000 + parseInt(sha(`worker-host:${canonical}`).slice(0, 8), 16) % 20000,
      worker: dataPort(run), guard: dataPort(resolve(run, 'original-deadline-guard')),
      teacherLauncher: dataPort(resolve(run, 'teacher-launcher')), costLauncher: dataPort(resolve(run, role)),
    };
    assert.equal(new Set(Object.values(ports)).size, Object.keys(ports).length, 'Internal lease-port collision');
    for (const [name, port] of Object.entries(ports)) {
      if (name === 'costLauncher' || resume && name === 'guard') continue;
      const server = createServer(socket => socket.destroy());
      try { await new Promise((done, fail) => { server.once('error', fail); server.listen({ host: '127.0.0.1', port, exclusive: true }, done); }); }
      catch (error) { throw new Error(`Preflight ${name} lease port: ${error.message}`); }
      await new Promise(done => server.close(done));
    }
    dispatched = true;
    const result = await new Promise((done, fail) => {
      const child = spawn(process.execPath, [launch, '--root', run, ...(resume ? ['--resume'] : [])], { cwd: ROOT, windowsHide: true });
      let stdout = '', stderr = '';
      const timer = setTimeout(() => child.kill(), 20000);
      child.stdout.on('data', bytes => { stdout += bytes; }); child.stderr.on('data', bytes => { stderr += bytes; });
      child.once('error', error => { clearTimeout(timer); fail(error); });
      child.once('close', code => { clearTimeout(timer); done({ code, stdout, stderr }); });
    });
    assert.equal(result.code, 0, result.stderr);
    const receipt = JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1));
    assert(Number.isInteger(receipt.supervisorPid) && receipt.supervisorPid !== previous?.supervisor_pid);
    let state;
    for (let count = 0; count < 50; count++) {
      const raw = await json(resolve(run, 'supervisor-state.json'), true); state = raw ? unseal(raw) : null;
      if (state?.supervisor_pid === receipt.supervisorPid && state.worker_identity && (state.worker_pid || state.status === 'COMPLETE')) break;
      assert(!state || !['FATAL', 'RETRY_EXHAUSTED', 'STOPPED', 'BUDGET_EXHAUSTED'].includes(state.status), `Supervisor ${state?.status}`);
      await sleep(100);
    }
    assert.equal(state?.supervisor_pid, receipt.supervisorPid);
    assert(state.worker_identity && (state.worker_pid || state.status === 'COMPLETE'));
    const budget = unseal(await json(resolve(run, 'absolute-budget.json')));
    assert.equal(budget.noResumeBudgetExtension, true);
    const guard = unseal(await json(resolve(run, 'original-deadline-guard.json')));
    assert.equal(guard.originalDeadlineEpochMs, budget.originalDeadlineEpochMs);
    assert.equal(guard.stopMarkerAtEpochMs, budget.originalDeadlineEpochMs - 10000);
    console.log(JSON.stringify({ status: 'V3_COST_PROBE_SUPERVISED_WITH_ORIGINAL_ABSOLUTE_BUDGET', run,
      supervisorPid: receipt.supervisorPid, workerPid: state.worker_pid, guardPid: receipt.guardPid,
      originalDeadlineEpochMs: budget.originalDeadlineEpochMs, stopMarkerAtEpochMs: guard.stopMarkerAtEpochMs,
      lastNewStepAdmissionEpochMs: budget.createdEpochMs + protocol.config.stopNewStepsAfterSeconds * 1000,
      absoluteBudgetSha256: await hashFile(resolve(run, 'absolute-budget.json')), ports, flags: FLAGS,
      pause: resolve(run, 'PAUSE'), stop: resolve(run, 'STOP'),
      resume: 'Explicit --resume only while PAUSED/INTERRUPTED and before the unchanged deadline. STOP is final.' }));
  }
} catch (error) {
  if (dispatched) await writeFile(resolve(run, 'STOP'), `V3 cost launcher failed closed: ${error.message}\n`, { flag: 'a' }).catch(() => {});
  console.error(error.stack); process.exitCode = 1;
} finally { await release(); }
