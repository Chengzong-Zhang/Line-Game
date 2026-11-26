// Prepare one supervised AZ continuation run (2026-11-26): start from the frozen gen-8 model of
// window-10h-0100, keep its two newest replay shards, play more generations with a larger gate,
// then a fairer final evaluation (equal 7.5 s cap, 4 concurrent games) against G2 and the gen-8 anchor.
// Same AZ sources as the 2026-11-25 window (identity = sha256 of the source files).
// Usage: node launch-az-continue-20261126.mjs --run-root ABS --hours H [--profile window|drill]
//          [--final-minutes M] [--final-openings K] [--final-parallel P]
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = name => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : null; };
const runRoot = resolve(arg('--run-root'));
const hours = Number(arg('--hours'));
const profile = arg('--profile') ?? 'window';
const python = 'C:/Users/zcz/anaconda3/envs/rl310/python.exe';
if (!(hours > 0 && hours <= 5)) throw new Error('hours must be in (0, 5]');
await mkdir(runRoot, { recursive: true });
const windowPath = resolve(runRoot, 'compute-window.json');
let window = existsSync(windowPath) ? JSON.parse(await readFile(windowPath, 'utf8')) : null;
if (!window) {
  const start = Date.now();
  window = { schema: 'lifeline-az-compute-window-v1', start_epoch_ms: start, deadline_epoch_ms: start + Math.round(hours * 3600e3),
    hours, profile, note: 'Continuation window: single shared budget for loop + final evaluation; restarts never extend it.' };
  await writeFile(windowPath, JSON.stringify(window, null, 1));
}
const finalMinutes = Number(arg('--final-minutes') ?? 65), finalOpenings = Number(arg('--final-openings') ?? 14),
  finalParallel = Number(arg('--final-parallel') ?? 2);
const loopDeadline = window.deadline_epoch_ms - finalMinutes * 60e3;
const az = p => resolve(repo, 'web/tools/az', p);
const sources = ['az-features.mjs', 'az-net.mjs', 'az-mcts.mjs', 'az-players.mjs', 'az-selfplay.mjs', 'az-prepare.mjs',
  'az-arena.mjs', 'az-loop.mjs', 'az-lock.mjs', 'az-window.mjs', 'train_az.py'].map(az);
const prev = resolve(repo, 'working/tmp/az-20261124/window-10h-0100');
const sha = async p => createHash('sha256').update(await readFile(p)).digest('hex');
const g8 = resolve(prev, 'gen-8/train/weights.json');
const g8sha = await sha(g8);
if (g8sha !== '0ed42bcc66f15fdb031ad8b76faec67a3770e4d3ea488624b80bb2bc7222e2ee') throw new Error(`gen-8 weights changed: ${g8sha}`);
const initialBest = { weights: g8, sha256: g8sha, netWeight: 0.5, gen: -1, label: 'prev-gen-8' };
const extraShards = ['gen-8/shard', 'gen-9/shard'].map(p => resolve(prev, p));
for (const s of extraShards) if (!existsSync(resolve(s, 'meta.json'))) throw new Error(`missing shard ${s}`);
const pv = rel => resolve(repo, 'working/tmp/high-level-ai-20261117', rel);
const G2 = { type: 'nativepv', label: 'G2', parallel: finalParallel, candidateSha256: 'bfc28d6156cc3fc835ed2fc6f18050104061cd42f30c36fd353ac9d8137f0e7a',
  candidatePath: pv('native-pv-generalization-10h-1795329000000/generalization-loop-v4-recovery/g002/fit/candidate.json') };
const G8 = { type: 'az', label: 'G8', net: g8, netSha256: g8sha, netWeight: 0.5, sims: 800, timeMs: 7500, seed: 778, parallel: finalParallel };
const identity = createHash('sha256');
for (const f of sources) identity.update(await readFile(f));
const loop = profile === 'drill' ? {
  root: runRoot, deadlineEpochMs: loopDeadline, workers: 3, python, seed: 5, maxGens: 1, identity: identity.digest('hex'), initialBest,
  selfplay: { gamesPerGen: 6, fullSims: 120, fastSims: 40, pFull: 0.25, dirichletAlpha: 0.3, dirichletEps: 0.25, tempPlies: 8, cPuct: 1.5, scoreWeight: 0.2 },
  train: { steps: 200, batch: 64, lr: 1e-3, H: 64, L: 4, window: 2, warmStart: true, extraShards },
  gate: { sims: 60, openings: 2, plies: 2, parallel: 4, threshold: 0.55, netWeights: [1] },
  final: { sims: 100, timeMs: 7500, openings: 1, plies: 2, seed: 5151, opponents: [{ ...G2, parallel: 2 }, { ...G8, sims: 100, parallel: 2 }] },
} : {
  root: runRoot, deadlineEpochMs: loopDeadline, workers: 14, python, seed: 20261126, maxGens: 30, identity: identity.digest('hex'), initialBest,
  selfplay: { gamesPerGen: 420, fullSims: 320, fastSims: 64, pFull: 0.25, dirichletAlpha: 0.3, dirichletEps: 0.25, tempPlies: 10, cPuct: 1.5, scoreWeight: 0.2 },
  train: { steps: 3000, batch: 256, lr: 1e-3, H: 64, L: 4, window: 4, warmStart: true, extraShards },
  gate: { sims: 300, openings: 24, plies: 2, parallel: 14, threshold: 0.55, netWeights: [1, 0.5] },
  // Fairer final: AZ capped at the opponents' 7.5 s; 2 opponents x parallel 2 = 4 concurrent games; fresh opening seed.
  final: { sims: 800, timeMs: 7500, openings: finalOpenings, plies: 2, seed: 5151, opponents: [G2, G8] },
};
await writeFile(resolve(runRoot, 'loop.json'), JSON.stringify(loop, null, 1));
const supervisorEntry = resolve(repo, 'web/tools/supervise-ai-experiment-20261122.mjs');
const remaining = Math.ceil((window.deadline_epoch_ms - Date.now()) / 1000) + 60;
const job = { schema: 'lifeline-supervised-job-v1', run_root: runRoot, cwd: repo,
  command: [process.execPath, az('az-window.mjs'), '--config', resolve(runRoot, 'loop.json')],
  identity_files: [python, process.execPath, supervisorEntry, resolve(repo, 'web/tools/supervise-three-player-job-v2.mjs'),
    resolve(repo, 'web/web前端/GameEngine.js'), resolve(repo, 'web/web前端/AIWorker.js'), ...sources],
  max_wall_seconds: remaining, worker_wall_seconds: remaining, absolute_deadline_epoch_ms: window.deadline_epoch_ms,
  max_restarts: profile === 'drill' ? 3 : 6, max_no_progress_exits: 3, poll_ms: 1000, stop_grace_seconds: 10,
  retry_base_ms: profile === 'drill' ? 2000 : 15000, retry_cap_ms: 60000 };
await writeFile(resolve(runRoot, 'job.json'), JSON.stringify(job, null, 1));
console.log(JSON.stringify({ runRoot, window, loopDeadline, profile }));
