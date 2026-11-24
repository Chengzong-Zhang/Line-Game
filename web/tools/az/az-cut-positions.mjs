// Counterexample set from recorded games: positions where a target player moved and the
// opponent's very next placement removed >= minLoss of its nodes (native replay).
// Then evaluate a candidate on those positions: after the candidate's move, can the
// opponent immediately cut >= minLoss nodes? (one-ply exposure; not a long-term safety proof)
// Usage:
//   node az-cut-positions.mjs extract --checkpoints A/checkpoint.json,B/checkpoint.json --profile 0 --out positions.json
//   node az-cut-positions.mjs eval --positions positions.json [--net W.json --net-weight 1] --sims 800
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { newProductEngine, geometry, encodePosition } from './az-features.mjs';
import { applyIndex, azSearch, createEvaluator, mulberry32, cloneEngine } from './az-mcts.mjs';
import { loadAzNet } from './az-players.mjs';

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const minLoss = Number(opt('--min-loss', 3));
const nodes = (e, p) => { const st = e._getPlayerStates(p).node; let c = 0; for (const v of e.grid.values()) if (v === st) c++; return c; };
const toIndex = (e, a) => a.type === 'pass' ? geometry(e).n : geometry(e).keyToIdx.get(`${a.point[0]},${a.point[1]}`);

// Largest number of `victim` nodes the side to move can remove with one native placement.
function bestImmediateCut(e) {
  const mover = e.currentPlayer, victim = e.activePlayers.find(p => p !== mover), before = nodes(e, victim);
  let best = 0;
  for (const m of e.getLegalMoves()) {
    if (!m.isAttack) continue;
    const c = cloneEngine(e);
    if (!c.playMove(m.point)?.success) continue;
    best = Math.max(best, before - nodes(c, victim));
  }
  return best;
}

if (args[0] === 'extract') {
  const profile = Number(opt('--profile', 0));
  const out = [];
  for (const path of opt('--checkpoints').split(',')) {
    // Each batch checkpoint is paired with the config.json in its own directory.
    const config = JSON.parse(await readFile(resolve(dirname(path), 'config.json'), 'utf8'));
    const openings = Object.fromEntries(config.openings.map(o => [o.id, o.actions]));
    const sched = Object.fromEntries(config.schedule.map(s => [s.id, s]));
    const cp = JSON.parse(await readFile(path, 'utf8'));
    for (const game of cp.games) {
      const s = sched[game.id];
      const targetColor = s.blackProfileIndex === profile ? 'BLACK' : s.whiteProfileIndex === profile ? 'WHITE' : null;
      if (!targetColor) continue;
      const e = newProductEngine(), history = [];
      for (const a of openings[s.openingId] ?? []) { const i = toIndex(e, a); applyIndex(e, i); history.push(i); }
      let pending = null;
      for (const a of game.actions) {
        if (e.gameOver) break;
        const i = toIndex(e, a), mover = e.currentPlayer;
        if (mover === targetColor) pending = { history: [...history], ply: history.length };
        const victim = e.activePlayers.find(p => p !== mover), before = nodes(e, victim);
        applyIndex(e, i); history.push(i);
        const loss = before - nodes(e, victim);
        if (mover !== targetColor && victim === targetColor && loss >= minLoss && pending) {
          out.push({ game: game.id, color: targetColor, ...pending, lossAfter: loss });
          pending = null;
        }
      }
    }
  }
  await writeFile(opt('--out'), JSON.stringify({ minLoss, profile, positions: out }, null, 1));
  console.log(JSON.stringify({ positions: out.length, games: new Set(out.map(p => p.game)).size }));
}

if (args[0] === 'eval') {
  const fx = JSON.parse(await readFile(opt('--positions'), 'utf8'));
  const net = opt('--net') ? await loadAzNet(opt('--net')) : null;
  const evaluator = createEvaluator({ net, netWeight: net ? Number(opt('--net-weight', 1)) : 0 });
  const sims = Number(opt('--sims', 800));
  let exposed = 0, done = 0, unchanged = 0;
  const rows = [];
  for (const p of fx.positions) {
    const e = newProductEngine();
    for (const i of p.history) applyIndex(e, i);
    const s = azSearch(e, evaluator, { sims, timeMs: 60000, rootCoverage: true, rng: mulberry32(p.ply) });
    const c = cloneEngine(e); applyIndex(c, s.best);
    const cut = c.gameOver ? 0 : bestImmediateCut(c);
    done++; if (cut >= fx.minLoss) exposed++;
    rows.push({ game: p.game, ply: p.ply, chosen: s.best, opponentBestCut: cut, recordedLoss: p.lossAfter });
  }
  console.log(JSON.stringify({ model: net?.fileSha256 ?? 'heuristic', sims, positions: done, exposedAfterMove: exposed,
    exposedRate: +(exposed / Math.max(1, done)).toFixed(3), rows }, null, 0));
}
