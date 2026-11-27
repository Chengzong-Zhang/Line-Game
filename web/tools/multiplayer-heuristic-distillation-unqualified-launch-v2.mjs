// V2 typed preflight reuses the unchanged supervisor and absolute-budget transport.
// Inherited proposals are recognized by the v2 operational watcher.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { openSync, closeSync } from 'node:fs';
import { createServer } from 'node:net';
import { readFile, writeFile, realpath } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, unseal, sha, lease } from './multiplayer-data-lib.mjs';
import { FLAGS, checkFlags } from './multiplayer-heuristic-distillation-unqualified-lib-v2.mjs';
import { boundedMap } from './multiplayer-verified-io-v2.mjs';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const at = process.argv.indexOf('--root'); assert(at >= 0 && process.argv[at + 1], 'Expected --root');
const run = resolve(process.argv[at + 1]), resume = process.argv.includes('--resume');
const launch = resolve(ROOT, 'web/tools/multiplayer-heuristic-transport-v2.mjs');
const sleep = ms => new Promise(done => setTimeout(done, ms));
const release = await lease(resolve(run, 'unqualified-heuristic-launcher'));
let dispatchedPid = null, launchAttempted = false;
try {
  const protocol = unseal(await json(resolve(run, 'protocol.json')));
  checkFlags(protocol);
  assert.equal(protocol.schema, 'lifeline-heuristic-distillation-unqualified-protocol-v2');
  if (process.argv.includes('--test-drop-transport-ack')) assert.equal(protocol.config.fixture, true, 'Transport acknowledgement fault injection is fixture-only');
  const job = await json(resolve(run, 'supervised-job.json'));
  assert.equal(resolve(job.run_root), run); assert.equal(resolve(job.command[1]), resolve(ROOT, 'web/tools/multiplayer-heuristic-distillation-unqualified-job-v2.mjs'));
  assert.equal(job.command[2], protocol.preflightOnly ? 'restore-cost' : 'run'); assert.equal(job.max_wall_seconds, protocol.config.maxWallSeconds);
  const validationStartedEpochMs = Date.now();
  await boundedMap(Object.entries({ ...protocol.files, ...protocol.implementations }), async ([file, expected]) => assert.equal(sha(await readFile(file)), expected));
  await boundedMap(Object.entries(protocol.frozen), async ([file, expected]) => assert.equal(sha(await readFile(resolve(run, 'frozen', file))), expected));
  const frozenInputValidationMs = Date.now() - validationStartedEpochMs;
  if (process.argv.includes('--validate-only')) {
    assert.equal(protocol.preflightOnly, true, 'Validation-only launch mode requires a cost-only protocol');
    console.log(JSON.stringify({ status: 'TYPED_VALIDATION_ONLY_NO_DISPATCH', run, frozenInputValidationMs, inputCount: Object.keys(protocol.files).length }));
  } else {
  const previousRaw = await json(resolve(run, 'supervisor-state.json'), true), previous = previousRaw ? unseal(previousRaw) : null;
  if (previous?.status === 'COMPLETE') {
    const proof = unseal(await json(resolve(run, 'verification.json')));
    assert.equal(proof.schema, 'lifeline-heuristic-distillation-unqualified-verification-v2');
    checkFlags(proof);assert.equal(proof.leafContractIdentity, protocol.leafContractIdentity);
    assert.deepEqual(proof.teacherCore, protocol.teacherCore); assert.deepEqual(proof.proposalStrategy, protocol.proposalStrategy);
    assert.equal(proof.proposalStrategyIdentity, protocol.proposalStrategyIdentity);
    assert.equal(proof.identity, sha(JSON.stringify(protocol)));assert.equal(proof.complete,true);
    assert.equal(proof.selectionCount,protocol.inventory.selections.length);assert.equal(proof.entryCount,proof.selectionCount);
    assert.equal(proof.status, protocol.config.fixture ? 'COMPLETE_UNQUALIFIED_HEURISTIC_LABELS_FIXTURE_V2' : 'COMPLETE_UNQUALIFIED_HEURISTIC_LABELS_V2');
    assert.equal(sha(await readFile(proof.manifestRef.path)),proof.manifestRef.sha256);
    for (const [path,expected]of Object.entries(proof.sourceHashes))assert.equal(sha(await readFile(path)),expected);
    for (const ref of proof.artifactRefs) assert.equal(sha(await readFile(resolve(run, ref.path))), ref.sha256);
    console.log(JSON.stringify({ status: 'ALREADY_COMPLETE_VERIFIED', run }));
  } else {
    if (resume) assert(previous && ['PAUSED', 'INTERRUPTED'].includes(previous.status), 'Only paused/interrupted qualification jobs can resume');
    else assert(!previous, 'Existing qualification job requires explicit resume');
    const canonical = (await realpath(run)).toLowerCase();
    const dataPort = path => 42000 + parseInt(sha(resolve(path).toLowerCase()).slice(0, 8), 16) % 18000;
    const ports = { supervisor: 20000 + parseInt(sha(`supervisor:${canonical}`).slice(0, 8), 16) % 20000,
      workerHost: 40000 + parseInt(sha(`worker-host:${canonical}`).slice(0, 8), 16) % 20000,
      worker: dataPort(run), guard: dataPort(resolve(run, 'original-deadline-guard')),
      teacherLauncher: dataPort(resolve(run, 'teacher-launcher')), unqualifiedHeuristicLauncher: dataPort(resolve(run, 'unqualified-heuristic-launcher')),
      proposalWatcher:dataPort(resolve(run,'proposal-budget-watch')) };
    assert.equal(new Set(Object.values(ports)).size, Object.keys(ports).length, 'Internal qualification lease collision');
    for (const [role, port] of Object.entries(ports)) {
      if (role === 'unqualifiedHeuristicLauncher' || resume && role === 'guard') continue;
      const server = createServer(socket => socket.destroy());
      try { await new Promise((done, reject) => { server.once('error', reject); server.listen({ host: '127.0.0.1', port, exclusive: true }, done); }); }
      catch (error) { throw new Error(`Preflight ${role} lease port ${port}: ${error.message}`); }
      await new Promise(done => server.close(done));
    }
    launchAttempted = true;
    const childResult = await new Promise((done, reject) => {
      const child = spawn(process.execPath, [launch, '--root', run, ...(resume ? ['--resume'] : [])], { cwd: ROOT, windowsHide: true });
      let stdout = '', stderr = ''; child.stdout.on('data', bytes => stdout += bytes); child.stderr.on('data', bytes => stderr += bytes);
      const timer = setTimeout(() => child.kill(), 25000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', code => { clearTimeout(timer); done({ code, stdout, stderr }); });
    });
    if (process.argv.includes('--test-drop-transport-ack')) {
      throw new Error('Fixture dropped transport acknowledgement after dispatch');
    }
    assert.equal(childResult.code, 0, childResult.stderr);
    const dispatch = JSON.parse(childResult.stdout.trim().split(/\r?\n/).at(-1)); dispatchedPid = dispatch.supervisorPid;
    assert(Number.isInteger(dispatchedPid) && dispatchedPid !== previous?.supervisor_pid, 'Expected a new actual supervisor process');
    let current;
    for (let i = 0; i < 150; i++) {
      const raw = await json(resolve(run, 'supervisor-state.json'), true); current = raw ? unseal(raw) : null;
      if (current?.supervisor_pid === dispatchedPid && current.worker_identity && (current.worker_pid || current.status === 'COMPLETE')) break;
      assert(!current || !['FATAL', 'RETRY_EXHAUSTED', 'STOPPED', 'BUDGET_EXHAUSTED'].includes(current.status), `Qualification supervisor ${current?.status}`);
      await sleep(100);
    }
    assert.equal(current?.supervisor_pid, dispatchedPid); assert(current.worker_identity && (current.worker_pid || current.status === 'COMPLETE'), 'New qualification worker did not acknowledge readiness');
    let proposalWatcherPid=null;
    if(current.status!=='COMPLETE'){
      const watcher=resolve(ROOT,'web/tools/watch-multiplayer-teacher-proposal-v2.mjs');
      const stdout=openSync(resolve(run,'proposal-watcher.stdout.log'),'a'),stderr=openSync(resolve(run,'proposal-watcher.stderr.log'),'a');
      const child=spawn(process.execPath,[watcher,'--root',run],{cwd:ROOT,windowsHide:true,detached:true,stdio:['ignore',stdout,stderr]});
      proposalWatcherPid=child.pid;child.unref();closeSync(stdout);closeSync(stderr);
      let ready=false;for(let i=0;i<100;i++){const raw=await json(resolve(run,'proposal-budget-watch.json'),true),row=raw?unseal(raw):null;
        if(row?.pid===proposalWatcherPid){assert.equal(row.protocolSha256,sha(await readFile(resolve(run,'protocol.json'))));ready=true;break;}await sleep(50);}
      assert(ready,'Unqualified proposal timeout watcher did not acknowledge');
    }
    const budget = unseal(await json(resolve(run, 'absolute-budget.json')));
    console.log(JSON.stringify({ status: 'UNQUALIFIED_HEURISTIC_SUPERVISED_WITH_ACTUAL_PROCESS_ACKNOWLEDGEMENT', ...FLAGS,run,proposalWatcherPid,
      supervisorPid: dispatchedPid, workerPid: current.worker_pid, guardPid: dispatch.guardPid, supervisorStatus: current.status,
      frozenInputValidationMs, transportFrozenInputValidationMs: dispatch.frozenInputValidationMs,
      progressUnits: current.progress_units, originalDeadlineEpochMs: budget.originalDeadlineEpochMs,
      absoluteBudgetSha256: sha(await readFile(resolve(run, 'absolute-budget.json'))), ports,
      pause: resolve(run, 'PAUSE'), stop: resolve(run, 'STOP'), resume: 'Use this launcher with --resume; the original deadline cannot be extended.' }));
  }
  }
} catch (error) {
  if (launchAttempted || dispatchedPid) await writeFile(resolve(run, 'STOP'), `Qualification acknowledgement failed closed: ${error.message}\n`, { flag: 'a' }).catch(() => {});
  console.error(error.stack); process.exitCode = 1;
} finally { await release(); }
