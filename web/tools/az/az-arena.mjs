// AZ arena: paired games (each opening played with both seat assignments).
// Resumable: completed games are appended (one JSON line each) per slot file;
// a restart skips completed game ids and never rewrites finished results.
// Usage:
//   node az-arena.mjs --config ABS.json            (spawns `parallel` slot workers, then summarizes)
//   node az-arena.mjs --config ABS.json --slot k   (internal worker)
//   node az-arena.mjs --config ABS.json --summary
// Config: { out, players: {A: spec, B: spec}, openings: {count, plies, seed} | [[idx...]], parallel, maxPlies }
import { readFile, appendFile, mkdir, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { newProductEngine, geometry, finalOwnership } from './az-features.mjs';
import { applyIndex, mulberry32 } from './az-mcts.mjs';
import { createPlayer } from './az-players.mjs';
import { acquireLockWait } from './az-lock.mjs';

const self = fileURLToPath(import.meta.url);
const arg = name => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : null; };

export function makeOpenings({ count, plies, seed }) {
  const rng = mulberry32(seed), out = [], seen = new Set();
  let guard = 0;
  while (out.length < count && guard++ < count * 50) {
    const e = newProductEngine(), g = geometry(e), seq = [];
    for (let k = 0; k < plies && !e.gameOver; k++) {
      const legal = e.getLegalMoves();
      if (!legal.length) break;
      const m = legal[Math.floor(rng() * legal.length)];
      const idx = g.keyToIdx.get(`${m.point[0]},${m.point[1]}`);
      applyIndex(e, idx); seq.push(idx);
    }
    const key = seq.join(',');
    if (e.gameOver || seq.length !== plies || seen.has(key)) continue;
    seen.add(key); out.push(seq);
  }
  return out;
}

function schedule(config, openings) {
  const games = [];
  openings.forEach((seq, i) => {
    games.push({ id: `o${i}-A-black`, opening: seq, black: 'A', white: 'B' });
    games.push({ id: `o${i}-B-black`, opening: seq, black: 'B', white: 'A' });
  });
  return games;
}

async function loadConfig() {
  const path = resolve(arg('--config'));
  const config = JSON.parse(await readFile(path, 'utf8'));
  const openings = Array.isArray(config.openings) ? config.openings : makeOpenings(config.openings);
  return { path, config, openings, games: schedule(config, openings), out: resolve(config.out) };
}

async function completedIds(out) {
  const done = new Map();
  if (!existsSync(out)) return done;
  for (const name of await readdir(out)) {
    if (!/^games-slot-\d+\.jsonl$/.test(name)) continue;
    const text = await readFile(resolve(out, name), 'utf8');
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try { const r = JSON.parse(line); done.set(r.id, r); } catch { /* torn tail: ignored, game replays */ }
    }
  }
  return done;
}

async function runSlot(slot) {
  const { config, games, out } = await loadConfig();
  const parallel = config.parallel ?? 1, maxPlies = config.maxPlies ?? 200;
  const done = await completedIds(out);
  const players = { A: await createPlayer(config.players.A), B: await createPlayer(config.players.B) };
  const file = resolve(out, `games-slot-${slot}.jsonl`);
  await acquireLockWait(file);
  for (let gi = slot; gi < games.length; gi += parallel) {
    const game = games[gi];
    if (done.has(game.id)) continue;
    if (existsSync(resolve(out, 'STOP'))) break;
    const e = newProductEngine(), g = geometry(e);
    for (const idx of game.opening) applyIndex(e, idx);
    const moves = [], seat = { BLACK: game.black, WHITE: game.white };
    let status = 'natural', error = null;
    const t0 = Date.now();
    while (!e.gameOver) {
      if (moves.length >= maxPlies) { status = 'truncated'; break; }
      const who = seat[e.currentPlayer];
      try {
        const d = await players[who].decide(e);
        if (!Number.isInteger(d.index) || d.index < 0 || d.index > g.n) throw new Error(`bad index ${d.index}`);
        applyIndex(e, d.index);
        moves.push([d.index, who, d.meta]);
      } catch (err) { status = 'error'; error = `${who}: ${err.message}`; break; }
    }
    const record = { id: game.id, black: game.black, white: game.white, opening: game.opening, status, error,
      plies: moves.length, seconds: Math.round((Date.now() - t0) / 1000), moves,
      players: { A: players.A.identity, B: players.B.identity } };
    if (status === 'natural') {
      const winner = e.getWinner(), own = finalOwnership(e);
      record.winnerColor = winner; record.areas = own.areas;
      record.winner = winner === 'DRAW' ? 'DRAW' : seat[winner];
    }
    await appendFile(file, JSON.stringify(record) + '\n');
    console.log(JSON.stringify({ slot, id: game.id, status, winner: record.winner ?? null, areas: record.areas ?? null, plies: record.plies, seconds: record.seconds }));
  }
  for (const p of Object.values(players)) await p.close();
}

export function wilson(p, n, z = 1.96) {
  if (!n) return [0, 1];
  const d = 1 + z * z / n, c = p + z * z / (2 * n), r = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [(c - r) / d, (c + r) / d];
}

export async function summarize(out, games, config) {
  const done = await completedIds(out);
  const s = { planned: games.length, completed: 0, natural: 0, error: 0, truncated: 0, A: 0, B: 0, DRAW: 0,
    A_as_black: { w: 0, n: 0 }, A_as_white: { w: 0, n: 0 } };
  for (const game of games) {
    const r = done.get(game.id);
    if (!r) continue;
    s.completed++;
    if (r.status !== 'natural') { s[r.status === 'error' ? 'error' : 'truncated']++; continue; }
    s.natural++; s[r.winner]++;
    const side = r.black === 'A' ? s.A_as_black : s.A_as_white;
    side.n++; if (r.winner === 'A') side.w++;
  }
  const scoreA = s.natural ? (s.A + 0.5 * s.DRAW) / s.natural : null;
  s.scoreA = scoreA; s.wilson95A = scoreA == null ? null : wilson(scoreA, s.natural);
  s.players = { A: config.players.A.label ?? config.players.A.type, B: config.players.B.label ?? config.players.B.type };
  await writeFile(resolve(out, 'summary.json'), JSON.stringify(s, null, 1));
  return s;
}

async function main() {
  const slot = arg('--slot');
  if (slot !== null) return runSlot(Number(slot));
  const { path, config, games, out } = await loadConfig();
  await mkdir(out, { recursive: true });
  if (!process.argv.includes('--summary')) {
    await writeFile(resolve(out, 'schedule.json'), JSON.stringify({ config: path, games: games.map(g => ({ id: g.id, opening: g.opening })) }));
    const parallel = config.parallel ?? 1;
    await Promise.all(Array.from({ length: parallel }, (_, k) => new Promise((done) => {
      const child = spawn(process.execPath, [self, '--config', path, '--slot', String(k)], { stdio: ['ignore', 'inherit', 'inherit'] });
      child.on('exit', code => done(code));
    })));
  }
  console.log(JSON.stringify(await summarize(out, games, config)));
}

if (process.argv[1] && resolve(process.argv[1]) === self) await main();
