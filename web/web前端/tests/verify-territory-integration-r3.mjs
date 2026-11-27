import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const expected = process.argv[2];
assert.match(expected || '', /^[a-f0-9]{64}$/);
const sha = value => createHash('sha256').update(value).digest('hex');
const sources = ['GameEngine', 'GameController', 'Renderer', 'TerritoryWorker',
  'TerritoryWorkerPool', 'AIStateProtocol', 'AIEngine'].map(name => `web/web前端/${name}.js`);
const suites = ['verify-territory-v2', 'verify-hexagon-engine', 'verify-ai-search-15',
  'verify-controller-refresh-r2', 'verify-territory-pool', 'verify-territory-worker']
  .map(name => `web/web前端/tests/${name}.mjs`);
const hashes = async files => Object.fromEntries(await Promise.all(files.map(async file =>
  [file, sha(await readFile(path.join(root, file)))])));
const sourceHashes = await hashes(sources), testHashes = await hashes(suites);
assert.equal(sourceHashes[sources[0]], expected);
const target = path.join(root, 'docs/verification/territory-performance-20261022-r3/integrated-final/regression.json');
await assert.rejects(access(target), { code: 'ENOENT' });
const raw = path.join(root, 'local_artifacts/territory-performance-20261022-r3/integrated-final/regression');
await mkdir(raw, { recursive: true });
const report = { status: 'RUNNING', node: process.version, sourceHashes, testHashes, checks: [] };
for (const file of suites) {
  const args = ['--unhandled-rejections=strict', file];
  const result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 180000,
    maxBuffer: 8 * 1024 * 1024 });
  const output = `${result.stdout || ''}${result.stderr || ''}`;
  await writeFile(path.join(raw, `${path.basename(file)}.txt`), output);
  report.checks.push({ command: `node --unhandled-rejections=strict '${file}'`, exitCode: result.status,
    error: result.error?.message || null, outputSha256: sha(output), outputTail: output.slice(-5000) });
  console.log(JSON.stringify({ suite: file, exitCode: result.status, error: result.error?.message || null }));
}
assert.deepEqual(await hashes(sources), sourceHashes, 'Source changed during regression');
assert.deepEqual(await hashes(suites), testHashes, 'Tests changed during regression');
report.status = report.checks.every(check => check.exitCode === 0 && !check.error) ? 'PASS' : 'FAIL';
await writeFile(target, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
assert.equal(report.status, 'PASS', 'See regression.json and preserved local outputs');
