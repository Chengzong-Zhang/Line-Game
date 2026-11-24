// AZ self-play worker. Appends one JSON line per finished game to its own file.
// Restart-safe: completed lines are kept; a torn trailing line is moved aside.
// Usage: node az-selfplay.mjs --config ABS.json --worker K
// Config: { out, gen, games (per worker), deadlineEpochMs, net|null, netSha256, netWeight, scoreWeight,
//           fullSims, fastSims, pFull, dirichletAlpha, dirichletEps, tempPlies, cPuct, maxPlies, seed }
import { readFile, appendFile, writeFile, rename } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { newProductEngine, geometry, finalOwnership } from './az-features.mjs';
import { azSearch, createEvaluator, chooseAction, applyIndex, mulberry32 } from './az-mcts.mjs';
import { loadAzNet } from './az-players.mjs';
import { acquireLockWait } from './az-lock.mjs';

const arg = name => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : null; };

export function recoverJsonl(file) {
  // Returns the number of complete JSON lines; moves a torn tail aside.
  if (!existsSync(file)) return { count: 0, torn: false, text: '' };
  const text = readFileSync(file, 'utf8');
  const lines = text.split('\n');
  const tail = lines.pop(); // '' when the file ends with a newline
  let count = 0;
  for (const line of lines) { if (line.trim()) { JSON.parse(line); count++; } }
  return { count, torn: tail.length > 0, text, goodLength: text.length - tail.length };
}

async function main() {
  const config = JSON.parse(await readFile(resolve(arg('--config')), 'utf8'));
  const worker = Number(arg('--worker'));
  const file = resolve(config.out, `sp-g${config.gen}-w${worker}.jsonl`);
  await acquireLockWait(file, { deadlineEpochMs: config.deadlineEpochMs });
  const state = recoverJsonl(file);
  if (state.torn) {
    await writeFile(`${file}.torn-${Date.now()}`, state.text.slice(state.goodLength));
    await writeFile(`${file}.tmp`, state.text.slice(0, state.goodLength));
    await rename(`${file}.tmp`, file);
  }
  const net = config.net ? await loadAzNet(config.net, config.netSha256 ?? null) : null;
  const evaluator = createEvaluator({ net, netWeight: net ? (config.netWeight ?? 1) : 0, scoreWeight: config.scoreWeight ?? 0.2 });
  const stopFile = resolve(config.out, 'STOP');
  for (let game = state.count; game < config.games; game++) {
    if (existsSync(stopFile) || Date.now() >= config.deadlineEpochMs) break;
    const seed = (config.seed ?? 1) * 1000003 + config.gen * 7919 + worker * 104729 + game * 13;
    const rng = mulberry32(seed);
    const e = newProductEngine(), g = geometry(e);
    const moves = [];
    const t0 = Date.now();
    let status = 'natural';
    while (!e.gameOver) {
      if (moves.length >= (config.maxPlies ?? 200)) { status = 'truncated'; break; }
      const full = rng() < (config.pFull ?? 0.25);
      const s = azSearch(e, evaluator, { sims: full ? config.fullSims : config.fastSims, cPuct: config.cPuct ?? 1.5,
        dirichletAlpha: full ? (config.dirichletAlpha ?? 0.3) : 0, dirichletEps: config.dirichletEps ?? 0.25, rng });
      const temperature = moves.length < (config.tempPlies ?? 10) ? 1 : 0;
      const index = chooseAction(s, temperature, rng);
      const policy = full ? s.rows.filter(r => r.n > 0).map(r => [r.idx, r.n]) : 0;
      moves.push([index, full ? 1 : 0, +s.rootValue.toFixed(3), policy]);
      applyIndex(e, index);
    }
    const record = { v: 'az-selfplay-v1', gen: config.gen, worker, game, seed, net: net?.fileSha256 ?? null,
      netWeight: net ? (config.netWeight ?? 1) : 0, status, plies: moves.length, sec: Math.round((Date.now() - t0) / 1000), moves };
    if (status === 'natural') {
      const own = finalOwnership(e);
      record.winner = e.getWinner(); record.areas = own.areas; record.own = own.code;
    }
    await appendFile(file, JSON.stringify(record) + '\n');
  }
}

if (process.argv.includes('--worker')) await main();
