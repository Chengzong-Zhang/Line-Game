// AZ generation loop: self-play -> native replay shard -> train -> gate -> promote.
// Every phase is idempotent and resumable from durable files; state.json is
// replaced atomically after each phase. A STOP file or the absolute deadline
// ends the loop cleanly (in-flight workers stop at their next game boundary).
// Usage: node az-loop.mjs --config ABS_LOOP.json
import { readFile, writeFile, rename, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const arg = name => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : null; };
const log = (...xs) => console.log(new Date().toISOString(), ...xs);

async function writeJson(path, obj) {
  const tmp = `${path}.tmp-${process.pid}`;
  await writeFile(tmp, JSON.stringify(obj, null, 1));
  await rename(tmp, path);
}
async function readJson(path, fallback = null) { return existsSync(path) ? JSON.parse(await readFile(path, 'utf8')) : fallback; }
const fileSha = async path => createHash('sha256').update(await readFile(path)).digest('hex');

function run(cmd, args, { cwd, logFile } = {}) {
  return new Promise((done) => {
    const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    child.stdout.on('data', d => { out += d; if (logFile) process.stdout.write(d); });
    child.stderr.on('data', d => { out += d; process.stderr.write(d); });
    child.on('exit', code => done({ code, out }));
  });
}

// Supervisor progress contract (supervise-three-player-job-v2.mjs): monotonic units.
const PHASES = ['selfplay', 'prepare', 'train', 'gate'];
async function countGames(cfg, g) {
  const dir = resolve(cfg.root, `gen-${g}`, 'selfplay');
  if (!existsSync(dir)) return 0;
  let count = 0;
  for (const f of await readdir(dir)) {
    if (!/^sp-g\d+-w\d+\.jsonl$/.test(f)) continue;
    const text = await readFile(resolve(dir, f), 'utf8');
    for (const line of text.split('\n')) if (line.endsWith('}')) count++;
  }
  return count;
}
async function writeProgress(cfg, state, status) {
  const games = await countGames(cfg, state.gen);
  const units = 1_000_000 * state.gen + 100_000 * PHASES.indexOf(state.phase) + Math.min(games, 99_999);
  await writeJson(resolve(cfg.root, 'progress.json'), { status, identity: cfg.identity ?? 'az-loop-v1', progress_units: units,
    gen: state.gen, phase: state.phase, games_in_gen: games, best: state.best.label ?? null, updated: new Date().toISOString() });
}

function stopRequested(cfg) { return existsSync(resolve(cfg.root, 'STOP')) || Date.now() >= cfg.deadlineEpochMs; }

async function phaseSelfplay(cfg, state, g) {
  const dir = resolve(cfg.root, `gen-${g}`, 'selfplay');
  await mkdir(dir, { recursive: true });
  const sp = cfg.selfplay, workers = cfg.workers;
  const best = state.best;
  const config = { out: dir, gen: g, games: Math.ceil(sp.gamesPerGen / workers), deadlineEpochMs: cfg.deadlineEpochMs,
    net: best.weights, netSha256: best.sha256, netWeight: best.netWeight, scoreWeight: sp.scoreWeight ?? 0.2,
    fullSims: sp.fullSims, fastSims: sp.fastSims, pFull: sp.pFull, dirichletAlpha: sp.dirichletAlpha, dirichletEps: sp.dirichletEps,
    tempPlies: sp.tempPlies, cPuct: sp.cPuct, maxPlies: 200, seed: cfg.seed };
  if (g === 0 && sp.gen0) Object.assign(config, sp.gen0, { games: Math.ceil(sp.gen0.gamesPerGen / workers) });
  await writeJson(resolve(dir, 'config.json'), config);
  log(`gen ${g} selfplay start`, JSON.stringify({ net: best.sha256?.slice(0, 12) ?? null, netWeight: best.netWeight, workers }));
  const results = await Promise.all(Array.from({ length: workers }, (_, k) =>
    run(process.execPath, [resolve(here, 'az-selfplay.mjs'), '--config', resolve(dir, 'config.json'), '--worker', String(k)])));
  const failed = results.filter(r => r.code !== 0);
  if (failed.length) throw new Error(`selfplay workers failed: ${failed.map(f => f.out.slice(-300)).join(' | ')}`);
  return dir;
}

async function phasePrepare(cfg, g) {
  const shard = resolve(cfg.root, `gen-${g}`, 'shard');
  if (existsSync(resolve(shard, 'meta.json'))) return shard;
  const dir = resolve(cfg.root, `gen-${g}`, 'selfplay');
  const inputs = (await readdir(dir)).filter(f => /^sp-g\d+-w\d+\.jsonl$/.test(f)).map(f => resolve(dir, f));
  const extra = (cfg.extraInputs?.[g] ?? []).filter(existsSync);
  const r = await run(process.execPath, [resolve(here, 'az-prepare.mjs'), '--out', shard, '--inputs', [...inputs, ...extra].join(',')]);
  if (r.code !== 0) throw new Error(`prepare failed: ${r.out.slice(-500)}`);
  log(`gen ${g} prepare`, r.out.trim().split('\n').pop());
  return shard;
}

async function phaseTrain(cfg, state, g) {
  const out = resolve(cfg.root, `gen-${g}`, 'train');
  if (existsSync(resolve(out, 'receipt.json'))) return out;
  const shards = [];
  for (let k = Math.max(0, g - cfg.train.window + 1); k <= g; k++) {
    const s = resolve(cfg.root, `gen-${k}`, 'shard');
    if (existsSync(resolve(s, 'meta.json'))) shards.push(s);
  }
  for (const s of cfg.train.extraShards ?? []) if (existsSync(resolve(s, 'meta.json'))) shards.push(s);
  const args = [resolve(here, 'train_az.py'), '--shards', shards.join(','), '--out-dir', out, '--steps', String(cfg.train.steps),
    '--batch', String(cfg.train.batch), '--lr', String(cfg.train.lr), '--H', String(cfg.train.H), '--L', String(cfg.train.L),
    '--seed', String(cfg.seed + g), '--log-every', '100', '--ckpt-every', '250'];
  if (state.best.weights && cfg.train.warmStart) args.push('--init', state.best.weights);
  log(`gen ${g} train start`, JSON.stringify({ shards: shards.length }));
  const r = await run(cfg.python, args);
  if (r.code !== 0) throw new Error(`train failed: ${r.out.slice(-800)}`);
  log(`gen ${g} train`, r.out.trim().split('\n').pop().slice(0, 600));
  return out;
}

async function gateOnce(cfg, g, candidate, best, tag) {
  const out = resolve(cfg.root, `gen-${g}`, `gate-${tag}`);
  await mkdir(out, { recursive: true });
  const player = (p, label, seed) => ({ type: 'az', label, net: p.weights, netSha256: p.sha256, netWeight: p.netWeight,
    sims: cfg.gate.sims, timeMs: 600000, seed });
  const config = { out, players: { A: player(candidate, `cand-g${g}-${tag}`, 100 + g), B: player(best, `best-g${best.gen}`, 200 + g) },
    openings: { count: cfg.gate.openings, plies: cfg.gate.plies, seed: cfg.seed * 31 + g * 977 + tag.length }, parallel: cfg.gate.parallel, maxPlies: 200 };
  await writeJson(resolve(out, 'config.json'), config);
  const r = await run(process.execPath, [resolve(here, 'az-arena.mjs'), '--config', resolve(out, 'config.json')]);
  if (r.code !== 0) throw new Error(`gate failed: ${r.out.slice(-500)}`);
  const summary = await readJson(resolve(out, 'summary.json'));
  log(`gen ${g} gate ${tag}`, JSON.stringify({ score: summary.scoreA, A: summary.A, B: summary.B, D: summary.DRAW, natural: summary.natural, planned: summary.planned }));
  return summary;
}

async function phaseGate(cfg, state, g) {
  const weights = resolve(cfg.root, `gen-${g}`, 'train', 'weights.json');
  const sha256 = await fileSha(weights);
  const tries = cfg.gate.netWeights ?? [1];
  const outcomes = [];
  for (const w of tries) {
    if (stopRequested(cfg)) break;
    const cand = { weights, sha256, netWeight: w, gen: g };
    const s = await gateOnce(cfg, g, cand, state.best, `w${w}`);
    outcomes.push({ netWeight: w, summary: s });
    if (s.completed < s.planned) break; // stopped mid-gate; resume later
    if (s.scoreA >= cfg.gate.threshold) return { promote: true, cand, outcomes };
  }
  return { promote: false, outcomes };
}

async function main() {
  const cfgPath = resolve(arg('--config'));
  const cfg = JSON.parse(await readFile(cfgPath, 'utf8'));
  await mkdir(cfg.root, { recursive: true });
  const statePath = resolve(cfg.root, 'state.json');
  let state = await readJson(statePath, null);
  if (!state) {
    state = { schema: 'az-loop-v1', config: cfgPath, gen: 0, phase: 'selfplay', created: new Date().toISOString(),
      best: cfg.initialBest ?? { weights: null, sha256: null, netWeight: 0, gen: -1, label: 'heuristic' }, history: [] };
    await writeJson(statePath, state);
  }
  log('loop resume', JSON.stringify({ gen: state.gen, phase: state.phase, best: state.best.label ?? state.best.sha256?.slice(0, 12) }));
  await writeProgress(cfg, state, 'RUNNING');
  const ticker = setInterval(() => { writeProgress(cfg, state, 'RUNNING').catch(() => {}); }, 20000);
  while (state.gen < cfg.maxGens && !stopRequested(cfg)) {
    const g = state.gen;
    if (state.phase === 'selfplay') {
      await phaseSelfplay(cfg, state, g);
      if (stopRequested(cfg)) break;
      state.phase = 'prepare'; await writeJson(statePath, state); await writeProgress(cfg, state, 'RUNNING');
    }
    if (state.phase === 'prepare') {
      await phasePrepare(cfg, g);
      state.phase = 'train'; await writeJson(statePath, state); await writeProgress(cfg, state, 'RUNNING');
    }
    if (state.phase === 'train') {
      await phaseTrain(cfg, state, g);
      state.phase = 'gate'; await writeJson(statePath, state); await writeProgress(cfg, state, 'RUNNING');
    }
    if (state.phase === 'gate') {
      if (stopRequested(cfg)) break;
      const result = await phaseGate(cfg, state, g);
      const incomplete = result.outcomes.some(o => o.summary.completed < o.summary.planned) && !result.promote;
      if (incomplete) break;
      const receipt = await readJson(resolve(cfg.root, `gen-${g}`, 'train', 'receipt.json'));
      state.history.push({ gen: g, promoted: result.promote, gate: result.outcomes.map(o => ({ netWeight: o.netWeight,
        score: o.summary.scoreA, A: o.summary.A, B: o.summary.B, D: o.summary.DRAW, natural: o.summary.natural })),
        val: receipt?.final_val ?? null, samples: receipt?.samples ?? null, at: new Date().toISOString() });
      if (result.promote) state.best = { ...result.cand, label: `gen-${g}` };
      state.gen = g + 1; state.phase = 'selfplay';
      await writeJson(statePath, state); await writeProgress(cfg, state, 'RUNNING');
      log(`gen ${g} done`, JSON.stringify({ promoted: result.promote, best: state.best.label }));
    }
  }
  clearInterval(ticker);
  const finished = state.gen >= cfg.maxGens;
  await writeProgress(cfg, state, finished ? 'COMPLETE' : existsSync(resolve(cfg.root, 'STOP')) ? 'STOPPED' : 'YIELDED');
  log('loop exit', JSON.stringify({ gen: state.gen, phase: state.phase, best: state.best.label, stop: existsSync(resolve(cfg.root, 'STOP')),
    deadlinePassed: Date.now() >= cfg.deadlineEpochMs }));
  if (!finished) process.exitCode = 75;
}

await main();
