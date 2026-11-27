// Teacher-v3 preflight and actual-process acknowledgement. The
// frozen teacher launcher remains unchanged for the earlier cost experiment.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { readFile, writeFile, realpath } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, unseal, sha, lease } from './multiplayer-data-lib.mjs';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const at = process.argv.indexOf('--root'); assert(at >= 0 && process.argv[at + 1], 'Expected --root');
const run = resolve(process.argv[at + 1]), resume = process.argv.includes('--resume');
const launch = resolve(ROOT, 'web/tools/multiplayer-fixed-teacher-launch-v1.mjs');
const sleep = ms => new Promise(done => setTimeout(done, ms));
const release = await lease(resolve(run, 'teacher-v3-launcher'));
let dispatchedPid = null;
try {
  const protocol = unseal(await json(resolve(run, 'protocol.json')));
  assert.equal(protocol.schema, 'lifeline-fixed-teacher-protocol-v3');
  const job = await json(resolve(run, 'supervised-job.json'));
  assert.equal(resolve(job.run_root), run); assert.equal(resolve(job.command[1]), resolve(ROOT, 'web/tools/multiplayer-fixed-teacher-job-v3.mjs'));
  assert.equal(job.command[2], 'run'); assert.equal(job.max_wall_seconds, protocol.config.maxWallSeconds);
  for (const [file, expected] of Object.entries({ ...protocol.files, ...protocol.implementations })) assert.equal(sha(await readFile(file)), expected);
  for (const [file, expected] of Object.entries(protocol.frozen)) assert.equal(sha(await readFile(resolve(run, 'frozen', file))), expected);
  assert.deepEqual(unseal(await json(resolve(run, 'frozen-files.json'))), protocol.frozen, 'Frozen runtime index mismatch');
  const previousRaw = await json(resolve(run, 'supervisor-state.json'), true), previous = previousRaw ? unseal(previousRaw) : null;
  if (previous?.status === 'COMPLETE') {
    const proof = unseal(await json(resolve(run, 'verification.json')));
    assert.equal(proof.schema, 'lifeline-fixed-teacher-verification-v3');
    assert.equal(proof.identity, sha(JSON.stringify(protocol))); assert.equal(proof.leafContractIdentity, protocol.leafContractIdentity);
    assert.deepEqual(proof.teacherCore, protocol.teacherCore); assert.deepEqual(proof.proposalStrategy, protocol.proposalStrategy);
    assert.equal(proof.proposalStrategyIdentity, protocol.proposalStrategyIdentity);
    assert.equal(proof.status, protocol.config.fixture ? 'COMPLETE_FIXED_TEACHER_V3_RECOVERY_FIXTURE' : 'COMPLETE_FIXED_TEACHER_V3_JOB');
    assert.equal(proof.summaries.length, protocol.selections.length);
    assert(Array.isArray(proof.artifactRefs) && proof.artifactRefs.length > 0);
    for (const ref of proof.artifactRefs) assert.equal(sha(await readFile(resolve(run, ref.path))), ref.sha256, 'Completed teacher artifact drift');
    for (const selected of protocol.selections) {
      const directory = resolve(run, 'units', selected.sampleId), record = unseal(await json(resolve(directory, 'proposal.json')));
      assert.equal(record.identity, proof.identity); assert.equal(record.leafContractIdentity, proof.leafContractIdentity);
      assert.equal(record.proposal.proposalStrategyIdentity, protocol.proposalStrategyIdentity);
      assert.deepEqual(record.proposal.proposalStrategy, protocol.proposalStrategy);
      const candidates = protocol.config.singleRoot ? record.proposal.candidates.slice(0, 1) : record.proposal.candidates;
      for (let ci = 0; ci < candidates.length; ci++) for (const horizon of protocol.config.horizons) for (const response of protocol.config.responses) {
        const cell = unseal(await json(resolve(directory, `candidate-${ci}-h${horizon}-${response}.json`)));
        assert.equal(cell.identity, proof.identity); assert.equal(cell.leafContractIdentity, proof.leafContractIdentity);
        assert(['COMPLETE', 'BUDGET_EXHAUSTED'].includes(cell.status));
      }
    }
    console.log(JSON.stringify({ status: 'ALREADY_COMPLETE_VERIFIED', run }));
  } else {
    if (resume) assert(previous && ['PAUSED', 'INTERRUPTED'].includes(previous.status), 'Only paused/interrupted teacher-v3 jobs can resume');
    else assert(!previous, 'Existing teacher-v3 job requires explicit resume');
    const canonical = (await realpath(run)).toLowerCase();
    const dataPort = path => 42000 + parseInt(sha(resolve(path).toLowerCase()).slice(0, 8), 16) % 18000;
    const ports = { supervisor: 20000 + parseInt(sha(`supervisor:${canonical}`).slice(0, 8), 16) % 20000,
      workerHost: 40000 + parseInt(sha(`worker-host:${canonical}`).slice(0, 8), 16) % 20000,
      worker: dataPort(run), guard: dataPort(resolve(run, 'original-deadline-guard')),
      teacherLauncher: dataPort(resolve(run, 'teacher-launcher')), teacherV3Launcher: dataPort(resolve(run, 'teacher-v3-launcher')) };
    assert.equal(new Set(Object.values(ports)).size, Object.keys(ports).length, 'Internal teacher-v3 lease collision');
    for (const [role, port] of Object.entries(ports)) {
      if (role === 'teacherV3Launcher' || resume && role === 'guard') continue;
      const server = createServer(socket => socket.destroy());
      try { await new Promise((done, reject) => { server.once('error', reject); server.listen({ host: '127.0.0.1', port, exclusive: true }, done); }); }
      catch (error) { throw new Error(`Preflight ${role} lease port ${port}: ${error.message}`); }
      await new Promise(done => server.close(done));
    }
    const childResult = await new Promise((done, reject) => {
      const child = spawn(process.execPath, [launch, '--root', run, ...(resume ? ['--resume'] : [])], { cwd: ROOT, windowsHide: true });
      let stdout = '', stderr = ''; child.stdout.on('data', bytes => stdout += bytes); child.stderr.on('data', bytes => stderr += bytes);
      const timer = setTimeout(() => child.kill(), 25000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', code => { clearTimeout(timer); done({ code, stdout, stderr }); });
    });
    assert.equal(childResult.code, 0, childResult.stderr);
    const dispatch = JSON.parse(childResult.stdout.trim().split(/\r?\n/).at(-1)); dispatchedPid = dispatch.supervisorPid;
    assert(Number.isInteger(dispatchedPid) && dispatchedPid !== previous?.supervisor_pid, 'Expected a new actual supervisor process');
    let current;
    for (let i = 0; i < 150; i++) {
      const raw = await json(resolve(run, 'supervisor-state.json'), true); current = raw ? unseal(raw) : null;
      if (current?.supervisor_pid === dispatchedPid && current.worker_identity && (current.worker_pid || current.status === 'COMPLETE')) break;
      assert(!current || !['FATAL', 'RETRY_EXHAUSTED', 'STOPPED', 'BUDGET_EXHAUSTED'].includes(current.status), `Teacher-v3 supervisor ${current?.status}`);
      await sleep(100);
    }
    assert.equal(current?.supervisor_pid, dispatchedPid); assert(current.worker_identity && (current.worker_pid || current.status === 'COMPLETE'), 'New teacher-v3 worker did not acknowledge readiness');
    const budget = unseal(await json(resolve(run, 'absolute-budget.json')));
    console.log(JSON.stringify({ status: 'TEACHER_V3_SUPERVISED_WITH_ACTUAL_PROCESS_ACKNOWLEDGEMENT', run,
      supervisorPid: dispatchedPid, workerPid: current.worker_pid, guardPid: dispatch.guardPid, supervisorStatus: current.status,
      progressUnits: current.progress_units, originalDeadlineEpochMs: budget.originalDeadlineEpochMs,
      absoluteBudgetSha256: sha(await readFile(resolve(run, 'absolute-budget.json'))), ports,
      pause: resolve(run, 'PAUSE'), stop: resolve(run, 'STOP'), resume: 'Use this launcher with --resume; the original deadline cannot be extended.' }));
  }
} catch (error) {
  if (dispatchedPid) await writeFile(resolve(run, 'STOP'), `Teacher-v3 acknowledgement failed closed: ${error.message}\n`, { flag: 'a' }).catch(() => {});
  console.error(error.stack); process.exitCode = 1;
} finally { await release(); }
