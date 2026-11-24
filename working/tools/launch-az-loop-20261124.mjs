// Prepare (and optionally start) one supervised AZ loop run.
// Usage: node launch-az-loop-20261124.mjs --run-root ABS --hours H [--profile window|drill] [--start] [--no-awake]
// Writes loop.json + job.json under the run root. With --start: launches the keep-awake guard and
// the existing detached supervisor (supervise-ai-experiment-20261122.mjs). The loop deadline leaves
// time for the final evaluation inside the same absolute window (window profile).
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = name => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : null; };
const runRoot = resolve(arg('--run-root'));
const hours = Number(arg('--hours'));
const profile = arg('--profile') ?? 'window';
const python = 'C:/Users/zcz/anaconda3/envs/rl310/python.exe';
if (!(hours > 0 && hours <= 10)) throw new Error('hours must be in (0, 10]');
// Usage extras: --final-minutes M --final-openings K --final-parallel P (window profile)
await mkdir(runRoot, { recursive: true });
const windowPath = resolve(runRoot, 'compute-window.json');
let window = existsSync(windowPath) ? JSON.parse(await readFile(windowPath, 'utf8')) : null;
if (!window) {
  const start = Date.now();
  window = { schema: 'lifeline-az-compute-window-v1', start_epoch_ms: start, deadline_epoch_ms: start + Math.round(hours * 3600e3),
    hours, profile, note: 'Single shared budget for loop + final evaluation; restarts never extend it.' };
  await writeFile(windowPath, JSON.stringify(window, null, 1));
}
const finalMinutes = Number(arg('--final-minutes') ?? 100), finalOpenings = Number(arg('--final-openings') ?? 16),
  finalParallel = Number(arg('--final-parallel') ?? 2);
const finalEvalMs = profile === 'window' ? finalMinutes * 60e3 : 0;
const loopDeadline = window.deadline_epoch_ms - finalEvalMs;
const az = p => resolve(repo, 'web/tools/az', p);
const sources = ['az-features.mjs', 'az-net.mjs', 'az-mcts.mjs', 'az-players.mjs', 'az-selfplay.mjs', 'az-prepare.mjs',
  'az-arena.mjs', 'az-loop.mjs', 'az-lock.mjs', 'az-window.mjs', 'train_az.py'].map(az);
const pv = rel => resolve(repo, 'working/tmp/high-level-ai-20261117', rel);
const final = profile === 'window' ? { sims: 800, timeMs: 9000, openings: finalOpenings, plies: 2, seed: 4242, opponents: [
  { type: 'minimax', label: 'M3', depth: 3, timeLimitMs: 7500, parallel: Math.max(finalParallel, 3) },
  { type: 'nativepv', label: 'd0', parallel: finalParallel, candidateSha256: 'd0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15',
    candidatePath: pv('native-search-joint-10h-1794998400277/round-2/joint/candidate.json') },
  { type: 'nativepv', label: 'G2', parallel: finalParallel, candidateSha256: 'bfc28d6156cc3fc835ed2fc6f18050104061cd42f30c36fd353ac9d8137f0e7a',
    candidatePath: pv('native-pv-generalization-10h-1795329000000/generalization-loop-v4-recovery/g002/fit/candidate.json') },
] } : null;
const identity = createHash('sha256');
for (const f of sources) identity.update(await readFile(f));
const loop = profile === 'drill' ? {
  root: runRoot, deadlineEpochMs: loopDeadline, workers: 3, python, seed: 3, maxGens: 2, identity: identity.digest('hex'),
  selfplay: { gamesPerGen: 6, fullSims: 120, fastSims: 40, pFull: 0.25, dirichletAlpha: 0.3, dirichletEps: 0.25, tempPlies: 8, cPuct: 1.5,
    gen0: { gamesPerGen: 6, fullSims: 150, fastSims: 50 } },
  train: { steps: 300, batch: 64, lr: 1e-3, H: 64, L: 4, window: 2, warmStart: true },
  gate: { sims: 60, openings: 2, plies: 2, parallel: 3, threshold: 0.55, netWeights: [1] },
} : {
  root: runRoot, deadlineEpochMs: loopDeadline, workers: 14, python, seed: 20261124, maxGens: 30, identity: identity.digest('hex'),
  selfplay: { gamesPerGen: 420, fullSims: 320, fastSims: 64, pFull: 0.25, dirichletAlpha: 0.3, dirichletEps: 0.25, tempPlies: 10, cPuct: 1.5,
    scoreWeight: 0.2, gen0: { gamesPerGen: 1400, fullSims: 600, fastSims: 150 } },
  train: { steps: 3000, batch: 256, lr: 1e-3, H: 64, L: 4, window: 4, warmStart: true },
  gate: { sims: 300, openings: 16, plies: 2, parallel: 14, threshold: 0.55, netWeights: [1, 0.5] },
};
loop.final = final;
await writeFile(resolve(runRoot, 'loop.json'), JSON.stringify(loop, null, 1));
const supervisorEntry = resolve(repo, 'web/tools/supervise-ai-experiment-20261122.mjs');
const job = { schema: 'lifeline-supervised-job-v1', run_root: runRoot, cwd: repo,
  command: [process.execPath, az('az-window.mjs'), '--config', resolve(runRoot, 'loop.json')],
  identity_files: [python, process.execPath, supervisorEntry, resolve(repo, 'web/tools/supervise-three-player-job-v2.mjs'),
    resolve(repo, 'web/web前端/GameEngine.js'), resolve(repo, 'web/web前端/AIWorker.js'), ...sources],
  max_wall_seconds: Math.ceil((window.deadline_epoch_ms - Date.now()) / 1000) + 60,
  worker_wall_seconds: Math.ceil((window.deadline_epoch_ms - Date.now()) / 1000) + 60,
  absolute_deadline_epoch_ms: window.deadline_epoch_ms, max_restarts: profile === 'drill' ? 3 : 6, max_no_progress_exits: 3, poll_ms: 1000,
  stop_grace_seconds: 10, retry_base_ms: profile === 'drill' ? 2000 : 15000, retry_cap_ms: 60000 };
await writeFile(resolve(runRoot, 'job.json'), JSON.stringify(job, null, 1));
console.log(JSON.stringify({ runRoot, window, loopDeadline, profile }));
if (process.argv.includes('--start')) {
  if (!process.argv.includes('--no-awake')) {
    // A detached child of this short-lived launcher did not survive on Windows (2026-11-24);
    // Start-Process creates an independent hidden PowerShell instead.
    const q = x => `'${String(x).replace(/'/g, "''")}'`;
    const inner = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', `"${resolve(repo, 'working/tools/hold-az-awake-20261124.ps1')}"`,
      '-RunRoot', `"${runRoot}"`, '-DeadlineEpochMs', String(window.deadline_epoch_ms)];
    const ps = spawn('powershell.exe', ['-NoProfile', '-Command',
      `Start-Process -WindowStyle Hidden -FilePath powershell.exe -ArgumentList @(${inner.map(q).join(',')})`], { stdio: 'inherit' });
    await new Promise(done => ps.on('exit', done));
  }
  const sup = spawn(process.execPath, [supervisorEntry, '--job', resolve(runRoot, 'job.json'), '--detach'], { cwd: repo, stdio: 'inherit' });
  await new Promise(done => sup.on('exit', done));
}
