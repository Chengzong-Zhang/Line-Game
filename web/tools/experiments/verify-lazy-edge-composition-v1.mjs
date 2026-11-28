// Reuse accepted checks against the new edge-geometry composition. No timing claim.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, writeFile, access } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const output = resolve(process.argv[2] ?? '');
assert(process.argv[2], 'Fresh explicit report path required');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const hashes = async () => Object.fromEntries(await Promise.all([
  'web/web前端/MultiplayerNativeGeometry.js', 'web/web前端/MultiplayerSearch.js',
  'web/tools/experiments/NativeEdgeGeometryV1.mjs',
  'web/tools/experiments/verify-lazy-edge-composition-v1.mjs',
].map(async path => [path, sha(await readFile(resolve(root, path)))])));
const sources = await hashes(), started = performance.now(), deadline = started + 110000;
await assert.rejects(access(output), error => error.code === 'ENOENT');
const tasks = [
  ['argmax', 'verify-multiplayer-lazy-gnn-argmax-v1.mjs', ['--scope', 'all'], 'PASS_LAZY_GNN_ARGMAX_CORRECTNESS', 118],
  ['roots', 'verify-multiplayer-lazy-rollout-v1.mjs', [], 'PASS_LAZY_ROLLOUT_EQUIVALENCE', 29],
];
const report = { schema: 'lifeline-lazy-edge-composition-v1', status: 'RUNNING', sourceHashes: sources,
  command: process.argv, maximumWallMs: 110000, children: [],
  limits: ['Existing parent asset only; no newly trained candidate verification.',
    'Exact selection and complete-root composition checks, not a speed or playing-strength result.',
    'No production runtime, training input, admission registry or bundle is changed.'] };
try {
  const native = await readFile(resolve(root, 'web/tools/experiments/NativeEdgeGeometryV1.mjs'), 'utf8');
  const application = await readFile(resolve(root, 'web/web前端/MultiplayerNativeGeometry.js'), 'utf8');
  assert.equal(application, native.replace("'../../web前端/GameEngine.js'", "'./GameEngine.js'"));
  for (const [label, script, extra, status, checks] of tasks) {
    const path = output.replace(/\.json$/, '') + `-${label}.json`;
    await assert.rejects(access(path), error => error.code === 'ENOENT');
    const args = [resolve(root, 'web/tools/experiments', script), '--output', path, '--max-ms', '45000', ...extra];
    const childStarted = performance.now();
    const child = spawn(process.execPath, args, { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const row = { command: [process.execPath, ...args], pid: child.pid, path, stdout: '', stderr: '', timedOut: false };
    report.children.push(row);
    child.stdout.on('data', bytes => row.stdout += bytes); child.stderr.on('data', bytes => row.stderr += bytes);
    const timer = setTimeout(() => { row.timedOut = true; child.kill(); }, Math.max(1, Math.min(50000, deadline - performance.now())));
    try { row.exitCode = await new Promise((done, reject) => { child.once('error', reject); child.once('close', done); }); }
    finally { clearTimeout(timer); }
    row.elapsedMs = performance.now() - childStarted;
    assert.equal(row.exitCode, 0, row.stderr); assert.equal(row.timedOut, false);
    const bytes = await readFile(path), result = JSON.parse(bytes);
    assert.equal(result.status, status); assert.equal(result.checks, checks);
    assert.equal(result.sourceHashesUnchanged, true); assert.equal(result.inputHashesUnchanged, true);
    row.sha256 = sha(bytes); row.status = result.status; row.checks = result.checks;
  }
  assert.deepEqual(await hashes(), sources); assert(performance.now() < deadline);
  report.status = 'PASS_LAZY_SELECTION_AND_ROOT_PRIORS_WITH_NATIVE_EDGE_GEOMETRY';
  report.sourceHashesUnchanged = true;
} catch (error) {
  report.status = 'FAIL_LAZY_EDGE_COMPOSITION'; report.error = { message: error.message, stack: error.stack };
  process.exitCode = 1;
} finally {
  report.elapsedMs = performance.now() - started;
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
}
console.log(JSON.stringify({ status: report.status, elapsedMs: report.elapsedMs,
  checks: report.children.reduce((sum, child) => sum + (child.checks ?? 0), 0) }));
