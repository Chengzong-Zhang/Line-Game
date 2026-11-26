// For each G2 counterexample position: can ANY legal move avoid an immediate opponent cut of >= minLoss nodes?
// Compares with the moves chosen by the evaluated models (cut-exposure.json rows). One-ply only.
// Usage: node web/tools/az/az-cut-avoidability.mjs POSITIONS.json CUT-EXPOSURE.json [more CUT-EXPOSURE.json ...]
import { readFile } from 'node:fs/promises';

const { newProductEngine, geometry } = await import('./az-features.mjs');
const { applyIndex, cloneEngine } = await import('./az-mcts.mjs');
const nodes = (e, p) => { const st = e._getPlayerStates(p).node; let c = 0; for (const v of e.grid.values()) if (v === st) c++; return c; };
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
const fx = JSON.parse(await readFile(process.argv[2], 'utf8'));
const exposures = await Promise.all(process.argv.slice(3).map(async p => JSON.parse(await readFile(p, 'utf8'))));
let avoidable = 0;
const rows = [];
for (const [k, p] of fx.positions.entries()) {
  const e = newProductEngine(); for (const i of p.history) applyIndex(e, i);
  const g = geometry(e);
  const cand = e.getLegalMoves().map(m => g.keyToIdx.get(`${m.point[0]},${m.point[1]}`));
  let safe = 0, minCut = Infinity;
  for (const idx of cand) {
    const c = cloneEngine(e); applyIndex(c, idx);
    const cut = c.gameOver ? 0 : bestImmediateCut(c);
    minCut = Math.min(minCut, cut); if (cut < fx.minLoss) safe++;
  }
  if (minCut < fx.minLoss) avoidable++;
  rows.push({ k, game: p.game, ply: p.ply, legal: cand.length, safeMoves: safe, minCut,
    chosen: exposures.map(x => Object.values(x).map(v => v.rows[k]?.opponentBestCut)) });
}
console.log(JSON.stringify({ positions: fx.positions.length, avoidable, minLoss: fx.minLoss, rows }, null, 0));
