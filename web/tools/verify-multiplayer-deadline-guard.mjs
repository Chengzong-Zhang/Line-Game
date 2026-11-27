import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, access, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { seal, unseal, atomic, json, sha } from './multiplayer-data-lib.mjs';
const base = resolve('local_artifacts/multiplayer-20261022'); await mkdir(base, { recursive: true });
const root = await mkdtemp(resolve(base, 'deadline-guard-check-'));
const guard = resolve('web/tools/multiplayer-data-deadline-guard.mjs');
const sleep = ms => new Promise(done => setTimeout(done, ms));
const exists = async file => access(file).then(() => true, () => false);
async function until(predicate) {
  const end = Date.now() + 8000;
  while (!await predicate()) { assert(Date.now() < end, 'Fixture wait exceeded bound'); await sleep(50); }
}
async function fixture(name) {
  const run = resolve(root, name); await mkdir(run);
  await atomic(resolve(run, 'supervised-job.json'), { run_root: run, stop_grace_seconds: 3 });
  const state = { identity: 'supervisor-fixture', worker_identity: 'worker-fixture', status: 'RUNNING', progress_units: 7, updated_epoch_ms: Date.now() };
  await atomic(resolve(run, 'supervisor-state.json'), seal(state));
  return { run, state };
}
function start(run, deadline) {
  const child = spawn(process.execPath, [guard, '--run-root', run, '--deadline-ms', String(deadline)], { windowsHide: true, stdio: 'pipe' });
  let stderr = ''; child.stdout.resume(); child.stderr.on('data', b => stderr += b);
  const done = new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', code => resolve({ code, stderr })); });
  return { child, done };
}
const rows = [];
for (const mode of ['complete', 'stop', 'corrupt', 'duplicate']) {
  const { run, state } = await fixture(mode), deadline = Date.now() + (mode === 'stop' ? 12000 : 30000);
  const active = start(run, deadline);
  try {
    await until(() => exists(resolve(run, 'original-deadline-guard.json')));
    if (mode === 'duplicate') {
      const other = await start(run, deadline).done; assert.notEqual(other.code, 0);
      assert.match(other.stderr, /EADDRINUSE/);
    }
    if (mode === 'stop') {
      await until(() => exists(resolve(run, 'STOP')));
      assert(Date.now() < deadline);
      await atomic(resolve(run, 'supervisor-state.json'), seal({ ...state, status: 'STOPPED', updated_epoch_ms: Date.now() }));
    } else if (mode === 'corrupt') {
      await atomic(resolve(run, 'supervisor-state.json'), { ...seal(state), integrity: 'corrupt' });
    } else await atomic(resolve(run, 'supervisor-state.json'), seal({ ...state, status: 'COMPLETE', updated_epoch_ms: Date.now() }));
    const result = await active.done, receipt = unseal(await json(resolve(run, 'original-deadline-guard.json')));
    assert.equal(result.code, mode === 'corrupt' ? 1 : 0);
    assert.equal(await exists(resolve(run, 'STOP')), ['stop', 'corrupt'].includes(mode));
    assert.equal(receipt.status, mode === 'corrupt' ? 'FAILED_CLOSED' : mode === 'stop' ? 'TERMINAL_SUPERVISOR' : 'COMPLETE_BEFORE_ORIGINAL_DEADLINE');
    rows.push({ mode, status: receipt.status, exitCode: result.code });
  } finally { if (active.child.exitCode === null) active.child.kill(); }
}
const report = { status: 'PASS_ORIGINAL_DEADLINE_GUARD', guardSha256: sha(await readFile(guard)), rows,
  command: process.argv, boundaries: ['Supplemental marker control; existing supervisor remains responsible for checkpoint grace and worker termination.'] };
await writeFile(resolve(process.argv[2] ?? 'docs/verification/multiplayer-20261022/original-deadline-guard-v1.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(report));
