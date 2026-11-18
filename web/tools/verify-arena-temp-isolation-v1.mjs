import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rmdir, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isolateArenaTemps } from './run-ai-baseline-arena-20261117.mjs';

const directory = await mkdtemp(resolve('working/tmp/arena-temp-isolation-'));
const owned = ['checkpoint.json.123.tmp', 'progress.json.123.tmp', 'summary.json.123.tmp'];
const other = ['supervisor-state.json.456.tmp', 'worker-1.guardian.json.456.tmp', 'other.tmp'];
try {
  for (const name of [...owned, ...other]) await writeFile(resolve(directory, name), name);
  await isolateArenaTemps(directory);
  const names = await readdir(directory);
  for (const name of owned) {
    assert.ok(!names.includes(name));
    const saved = names.filter(entry => entry.startsWith(`${name}.interrupted-`));
    assert.equal(saved.length, 1);
    assert.equal(await readFile(resolve(directory, saved[0]), 'utf8'), name);
  }
  for (const name of other) assert.equal(await readFile(resolve(directory, name), 'utf8'), name);
  console.log(JSON.stringify({ status: 'PASS_ARENA_TEMP_ISOLATION', scope: 'synthetic files; no game or training' }));
} finally {
  for (const name of await readdir(directory)) await unlink(resolve(directory, name));
  await rmdir(directory);
}
