import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json, atomic, unseal, sha, lease } from './multiplayer-data-lib.mjs';
const base = resolve('local_artifacts/multiplayer-20261023'); await mkdir(base, { recursive: true });
const root = await mkdtemp(resolve(base, 'late-recovery-')), configPath = resolve(root, 'config.json');
const config = { ...await json(resolve('web/tools/configs/multiplayer-late-data-v1.json')),
  evidenceTier: 'RECOVERY-FIXTURE', gridSize: 5, playerCounts: [4], splits: ['train', 'validation'],
  seed: 2026102399, maxSteps: 8, samplePlies: [1, 3, 6], oldDatasetManifest: null,
  excludeEvaluationRuns: [], excludeStateFiles: [], excludeActionFixtures: [] };
await atomic(configPath, config);
const worker = resolve('web/tools/multiplayer-late-data-run.mjs'), prepare = resolve('web/tools/multiplayer-late-data-prepare.mjs');
const supervisor = resolve('web/tools/supervise-three-player-job.mjs');
function execute(args) { return new Promise((done, reject) => {
  const child = spawn(process.execPath, args, { windowsHide: true }); let stdout = '', stderr = '';
  child.stdout.on('data', b => stdout += b); child.stderr.on('data', b => stderr += b);
  child.once('error', reject); child.once('exit', code => done({ code, stdout, stderr }));
}); }
const args = (run, extra = []) => [worker, '--config', configPath, '--run-root', run, ...extra];
async function setup(name) {
  const run = resolve(root, name); const result = await execute([prepare, '--config', configPath, '--run-root', run]);
  assert.equal(result.code, 0, result.stderr); return run;
}
const clean = await setup('clean'), initial = await execute(args(clean)); assert.equal(initial.code, 0, initial.stderr);
const manifest = unseal(await json(resolve(clean, 'manifest.json'))), checks = [];
assert.equal(manifest.episodes.length, 2); assert(manifest.samples > 0);
async function sameEpisodes(run) {
  const actual = unseal(await json(resolve(run, 'manifest.json'))); assert.equal(actual.actions, manifest.actions);
  assert.equal(actual.samples, manifest.samples); assert.equal(actual.episodes.length, manifest.episodes.length);
  for (const episode of manifest.episodes) assert.equal(sha(await readFile(resolve(run, episode.path))), episode.sha256);
}
for (const point of ['after-step', 'after-checkpoint', 'after-episode']) {
  const run = await setup(point), unit = point === 'after-episode' ? manifest.episodes[0].actions : 3;
  const extra = ['--crash-point', point, '--crash-at', String(unit)];
  const stopped = await execute(args(run, extra)); assert.equal(stopped.code, 86, stopped.stderr);
  await mkdir(resolve(run, 'steps', 'incomplete'), { recursive: true }); await writeFile(resolve(run, 'steps/incomplete/trailing.json.tmp'), '{');
  const resumed = await execute(args(run, extra)); assert.equal(resumed.code, 0, resumed.stderr); await sameEpisodes(run);
  assert((await readdir(resolve(run, 'interrupted-writes'))).length > 0); checks.push(`${point}:byte-identical-resume`);
}
const duplicate = await setup('duplicate'), release = await lease(duplicate);
assert.equal((await execute(args(duplicate))).code, 76); await release(); checks.push('duplicate-worker-exclusion');
for (const marker of ['PAUSE', 'STOP']) {
  const run = await setup(marker); await writeFile(resolve(run, marker), 'requested\n');
  assert.equal((await execute(args(run))).code, 75); assert.equal((await json(resolve(run, 'progress.json'))).progress_units, 0); checks.push(marker);
}
const corrupt = await setup('corrupt'); assert.equal((await execute(args(corrupt, ['--yield-after', '3']))).code, 75);
const cp = await json(resolve(corrupt, 'checkpoint.json')); cp.steps++; await atomic(resolve(corrupt, 'checkpoint.json'), cp);
assert.equal((await execute(args(corrupt))).code, 78); checks.push('checkpoint-corruption-refused');
const supervised = await setup('supervised'), frozen = unseal(await json(resolve(supervised, 'frozen-files.json'))), job = resolve(supervised, 'supervised-job.json');
await atomic(job, { schema: 'lifeline-supervised-job-v1', command: [process.execPath, ...args(supervised, ['--crash-point', 'after-checkpoint', '--crash-at', '3'])],
  cwd: resolve('.'), run_root: supervised, identity_files: [worker, configPath, resolve('web/tools/multiplayer-data-lib.mjs'),
    resolve('web/tools/multiplayer-late-data-lib.mjs'), ...Object.keys(frozen).map(name => resolve(supervised, 'frozen', name))],
  max_wall_seconds: 60, worker_wall_seconds: 20, max_restarts: 3, max_no_progress_exits: 2, poll_ms: 100 });
const recovered = await execute([supervisor, '--job', job]); assert.equal(recovered.code, 0, recovered.stderr);
const state = unseal(await json(resolve(supervised, 'supervisor-state.json'))); assert.equal(state.status, 'COMPLETE'); assert.equal(state.attempts, 2);
await sameEpisodes(supervised); checks.push('real-supervisor-crash-recovery-byte-parity');
const configBefore = await readFile(configPath); await atomic(configPath, { ...config, seed: config.seed + 1 });
assert.equal((await execute(args(clean))).code, 78); await writeFile(configPath, configBefore); checks.push('config-drift-refused');
const report = { status: 'PASS_LATE_DATA_RECOVERY', checks, episodes: manifest.episodes.length, actions: manifest.actions, samples: manifest.samples,
  supervisorAttempts: state.attempts, sourceHashes: Object.fromEntries(await Promise.all([worker, prepare, resolve('web/tools/multiplayer-late-data-lib.mjs'),
    resolve('web/tools/verify-multiplayer-late-data-recovery.mjs'), supervisor].map(async file => [file, sha(await readFile(file))]))),
  localFixtureRoot: root, command: process.argv, boundaries: 'Real frozen model behavior on small recovery fixtures; not late-board data coverage or playing strength.' };
await writeFile(resolve(process.argv[2] ?? 'docs/verification/multiplayer-20261022/late-data-recovery-v1.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(report));
