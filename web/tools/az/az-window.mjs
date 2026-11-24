// One supervised compute window: generation loop until the loop deadline, then a
// frozen final evaluation of the promoted best network against fixed opponents
// until the window deadline. Both stages are resumable; progress units only grow.
// Usage: node az-window.mjs --config ABS_LOOP.json
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const arg = name => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : null; };
const log = (...xs) => console.log(new Date().toISOString(), ...xs);
const readJson = async (p, f = null) => existsSync(p) ? JSON.parse(await readFile(p, 'utf8')) : f;
async function writeJson(path, obj) { const tmp = `${path}.tmp-${process.pid}`; await writeFile(tmp, JSON.stringify(obj, null, 1)); await rename(tmp, path); }
const run = (args) => new Promise(done => {
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true });
  child.on('exit', code => done(code));
});

const cfgPath = resolve(arg('--config'));
const cfg = JSON.parse(await readFile(cfgPath, 'utf8'));
const finalCfg = cfg.final;
const stop = () => existsSync(resolve(cfg.root, 'STOP'));

async function progress(status, extra = {}) {
  // Final-stage units sit above every loop unit (loop uses 1e6 * gen + ...).
  const done = await finalGames();
  await writeJson(resolve(cfg.root, 'progress.json'), { status, identity: cfg.identity, progress_units: 1_000_000_000 + done,
    stage: 'final', final_games: done, updated: new Date().toISOString(), ...extra });
}
async function finalGames() {
  let n = 0;
  for (const opp of finalCfg?.opponents ?? []) {
    const s = await readJson(resolve(cfg.root, 'final', opp.label, 'summary.json'));
    n += s?.completed ?? 0;
  }
  return n;
}

// Stage 1: loop (its own deadline is cfg.deadlineEpochMs).
const stateBefore = await readJson(resolve(cfg.root, 'state.json'));
if (!stateBefore?.finalStarted && Date.now() < cfg.deadlineEpochMs && !stop()) {
  const code = await run([resolve(here, 'az-loop.mjs'), '--config', cfgPath]);
  if (stop()) process.exit(75);
  if (Date.now() < cfg.deadlineEpochMs && code !== 0) process.exit(code ?? 1); // crash: let the supervisor retry
}
if (!finalCfg) { process.exit(0); }

// Stage 2: freeze the best network and evaluate.
const state = await readJson(resolve(cfg.root, 'state.json'));
if (!state.finalStarted) {
  state.finalStarted = new Date().toISOString();
  state.finalCandidate = state.best;
  await writeJson(resolve(cfg.root, 'state.json'), state);
}
const cand = state.finalCandidate;
await mkdir(resolve(cfg.root, 'final'), { recursive: true });
await progress('RUNNING');
const ticker = setInterval(() => { progress('RUNNING').catch(() => {}); }, 20000);
log('final evaluation', JSON.stringify({ candidate: cand.label, sha: cand.sha256, netWeight: cand.netWeight }));
const jobs = finalCfg.opponents.map(opp => (async () => {
  const out = resolve(cfg.root, 'final', opp.label);
  await mkdir(out, { recursive: true });
  const config = { out, parallel: opp.parallel, maxPlies: 200,
    players: { A: { type: 'az', label: `AZ-${cand.label}`, net: cand.weights, netSha256: cand.sha256, netWeight: cand.netWeight,
      sims: finalCfg.sims, timeMs: finalCfg.timeMs, seed: 777 }, B: opp },
    openings: { count: finalCfg.openings, plies: finalCfg.plies, seed: finalCfg.seed } };
  await writeJson(resolve(out, 'config.json'), config);
  await run([resolve(here, 'az-arena.mjs'), '--config', resolve(out, 'config.json')]);
})());
// Arenas stop at a game boundary via STOP; the window deadline is enforced by the supervisor.
await Promise.all(jobs);
clearInterval(ticker);
const results = {};
for (const opp of finalCfg.opponents) results[opp.label] = await readJson(resolve(cfg.root, 'final', opp.label, 'summary.json'));
await writeJson(resolve(cfg.root, 'final', 'FINAL-SUMMARY.json'), { candidate: cand, sims: finalCfg.sims, timeMs: finalCfg.timeMs, results,
  finished: new Date().toISOString() });
const complete = finalCfg.opponents.every(o => results[o.label]?.completed === results[o.label]?.planned);
await progress(complete ? 'COMPLETE' : 'YIELDED');
log('final done', JSON.stringify(Object.fromEntries(Object.entries(results).map(([k, v]) => [k, { score: v?.scoreA, A: v?.A, B: v?.B, D: v?.DRAW, n: v?.natural }]))));
process.exit(complete ? 0 : 75);
