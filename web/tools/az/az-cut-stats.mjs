// Replay arena records and measure the user's reported weaknesses per player label:
//  - cut events: an opponent placement that removes >= minLoss of my nodes (native replay);
//  - consecutive cuts: two of my turns in a row that each started right after such a cut;
//  - structure: largest number of my nodes connected to my root, at ply 20 and at the end.
// Usage: node az-cut-stats.mjs DIR [DIR...] [--min-loss 2]
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { newProductEngine, geometry, readStates, structure } from './az-features.mjs';
import { applyIndex } from './az-mcts.mjs';

const args = process.argv.slice(2);
const minLoss = args.includes('--min-loss') ? Number(args[args.indexOf('--min-loss') + 1]) : 2;
const dirs = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--min-loss');

const nodeCount = (e, p) => { const st = e._getPlayerStates(p).node; let c = 0; for (const v of e.grid.values()) if (v === st) c++; return c; };
const rooted = (e, p) => { const g = geometry(e); return structure(e, g, readStates(e, g), p).baseCount; };

const stats = {};
const bump = (label, key, by = 1) => { stats[label] ??= { games: 0, myTurns: 0, cutEvents: 0, nodesLostToCuts: 0, consecutiveCuts: 0,
  maxSingleLoss: 0, rootedAt20: [], rootedEnd: [], wins: 0 }; stats[label][key] += by; };

for (const dir of dirs) {
  const config = JSON.parse(await readFile(resolve(dir, 'config.json'), 'utf8'));
  const labels = { A: config.players.A.label ?? 'A', B: config.players.B.label ?? 'B' };
  for (const name of (await readdir(dir)).filter(f => /^games-slot-\d+\.jsonl$/.test(f))) {
    for (const line of (await readFile(resolve(dir, name), 'utf8')).split('\n')) {
      if (!line.trim()) continue;
      const r = JSON.parse(line);
      if (r.status !== 'natural') continue;
      const seat = { BLACK: r.black, WHITE: r.white };
      const e = newProductEngine();
      for (const i of r.opening) applyIndex(e, i);
      const lastCut = { BLACK: false, WHITE: false };
      for (const p of ['BLACK', 'WHITE']) bump(labels[seat[p]], 'games');
      if (r.winner === 'A' || r.winner === 'B') bump(labels[r.winner], 'wins');
      let ply = 0;
      for (const [index] of r.moves) {
        const mover = e.currentPlayer, victim = e.activePlayers.find(p => p !== mover);
        const lbl = labels[seat[mover]];
        bump(lbl, 'myTurns');
        if (lastCut[mover]) { /* my turn right after being cut */ }
        const before = nodeCount(e, victim);
        applyIndex(e, index);
        const loss = before - nodeCount(e, victim);
        const vl = labels[seat[victim]];
        if (loss >= minLoss) {
          bump(vl, 'cutEvents'); bump(vl, 'nodesLostToCuts', loss);
          stats[vl].maxSingleLoss = Math.max(stats[vl].maxSingleLoss, loss);
          if (lastCut[victim]) bump(vl, 'consecutiveCuts');
          lastCut[victim] = true;
        } else if (index !== 66) lastCut[victim] = false;
        ply++;
        if (ply === 20 && !e.gameOver) for (const p of ['BLACK', 'WHITE']) stats[labels[seat[p]]].rootedAt20.push(rooted(e, p));
      }
      for (const p of ['BLACK', 'WHITE']) stats[labels[seat[p]]].rootedEnd.push(rooted(e, p));
    }
  }
}
const mean = xs => xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2) : null;
const out = Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, { games: v.games, wins: v.wins,
  cutEventsPerGame: +(v.cutEvents / Math.max(1, v.games)).toFixed(2), nodesLostToCutsPerGame: +(v.nodesLostToCuts / Math.max(1, v.games)).toFixed(2),
  consecutiveCutsPerGame: +(v.consecutiveCuts / Math.max(1, v.games)).toFixed(2), maxSingleLoss: v.maxSingleLoss,
  meanRootedNodesAtPly20: mean(v.rootedAt20), meanRootedNodesAtEnd: mean(v.rootedEnd) }]));
console.log(JSON.stringify({ minLoss, players: out }, null, 1));
