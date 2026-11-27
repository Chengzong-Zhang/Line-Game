import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json, unseal, sha } from './multiplayer-data-lib.mjs';
const run = resolve(process.argv[2]), output = resolve(process.argv[3]);
const base = resolve('local_artifacts/multiplayer-20261023'); await mkdir(base, { recursive: true });
const root = await mkdtemp(resolve(base, 'late-audit-recovery-')), auditor = resolve('web/tools/multiplayer-late-data-audit.mjs');
function execute(args) { return new Promise((done, reject) => {
  const child = spawn(process.execPath, args, { windowsHide: true }); let stderr = '';
  child.stdout.resume(); child.stderr.on('data', bytes => stderr += bytes);
  child.once('error', reject); child.once('exit', code => done({ code, stderr }));
}); }
const args = name => [auditor, run, resolve(root, `${name}.json`), '--audit-root', resolve(root, name)];
const interrupted = await execute([...args('resumed'), '--crash-after-episode', '1']); assert.equal(interrupted.code, 86, interrupted.stderr);
const first = unseal(await json(resolve(root, 'resumed/checkpoint.json'))); assert.equal(first.coverage.length, 1);
await writeFile(resolve(root, 'resumed/checkpoint.json.incomplete.tmp'), '{');
const resumed = await execute(args('resumed')); assert.equal(resumed.code, 0, resumed.stderr);
assert((await readdir(resolve(root, 'resumed/interrupted-writes'))).length > 0);
const again = await execute(args('resumed')); assert.equal(again.code, 0, again.stderr);
const clean = await execute(args('clean')); assert.equal(clean.code, 0, clean.stderr);
const actual = await json(resolve(root, 'resumed.json')), expected = await json(resolve(root, 'clean.json'));
const { command: actualCommand, ...actualBody } = actual, { command: expectedCommand, ...expectedBody } = expected;
assert.deepEqual(actualBody, expectedBody);
const final = unseal(await json(resolve(root, 'resumed/checkpoint.json'))); assert.equal(final.status, 'COMPLETE');
assert.equal(final.reportSha256, sha(await readFile(resolve(root, 'resumed.json'))));
const report = { status: 'PASS_LATE_CANONICAL_AUDIT_RECOVERY',
  checks: ['durable-episode-checkpoint', 'resume-skips-completed-episode', 'same-result-as-uninterrupted-replay', 'completed-audit-idempotent', 'incomplete-write-quarantined'],
  completedBeforeCrash: first.coverage.length, trajectories: actual.trajectories, actions: actual.actions,
  samples: actual.acceptedSamples, auditorSha256: sha(await readFile(auditor)), sourceRun: run, localFixtureRoot: root,
  canonicalReceipt: resolve(root, 'resumed.json'), command: process.argv,
  boundary: 'Canonical rules, legal sets, input/RNG/prefix parity and exclusions; no behavior argmax or CandidateFeatures16 independent recomputation.' };
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); console.log(JSON.stringify(report));
