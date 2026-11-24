// Differential check: fast AZ features vs native engine scoring / structure analysis.
// Usage: node web/tools/az/tests/verify-az-features.mjs [games=40]
import { serializeEngineState } from '../../../web前端/AIStateProtocol.js';
import { analyzeRootStructure } from '../../native-root-structure-analysis-v1.mjs';
import { newProductEngine, geometry, readStates, v3Area, structure, encodePosition, finalOwnership } from '../az-features.mjs';

const games = Number(process.argv[2] ?? 40);
let seed = 20261124;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const fail = m => { console.error('FAIL', m); process.exit(1); };
let positions = 0, legalChecked = 0, terminalChecked = 0;
for (let game = 0; game < games; game++) {
  const e = newProductEngine();
  let plies = 0;
  while (!e.gameOver && plies < 200) {
    const g = geometry(e), states = readStates(e, g);
    const before = JSON.stringify(serializeEngineState(e));
    const enc = encodePosition(e);
    if (JSON.stringify(serializeEngineState(e)) !== before) fail('encodePosition mutated engine');
    for (const p of e.activePlayers) {
      const other = e.activePlayers.find(q => q !== p);
      const fast = v3Area(g, states, e._getPlayerStates(p), e._getPlayerStates(other));
      const nat = e._computeTerritory(p);
      if (fast.area !== nat.area) fail(`area mismatch ${p} fast=${fast.area} native=${nat.area} ply=${plies}`);
      const natSet = new Set(nat.renderPoints.map(q => g.keyToIdx.get(`${q[0]},${q[1]}`)));
      for (let i = 0; i < g.n; i++) if (Boolean(fast.inArea[i]) !== natSet.has(i)) fail(`area set mismatch ${p} idx=${i}`);
    }
    const ref = analyzeRootStructure(e);
    for (const p of e.activePlayers) {
      const st = structure(e, g, states, p);
      const failures = new Map(ref.players[p].pointFailures.map(f => [g.keyToIdx.get(f.point), f]));
      for (let i = 0; i < g.n; i++) {
        const f = failures.get(i);
        const refLoss = f ? f.disconnectedNodeCount : 0, refPaths = f ? f.removedPathIds.length : 0;
        if (st.loss[i] !== refLoss || st.pathCount[i] !== refPaths) fail(`structure mismatch ${p} idx=${i} loss ${st.loss[i]}/${refLoss} paths ${st.pathCount[i]}/${refPaths}`);
      }
      if (st.paths.length !== ref.players[p].intactPaths.length) fail('intact path count mismatch');
    }
    const legal = e.getLegalMoves();
    for (const m of legal) {
      const i = g.keyToIdx.get(`${m.point[0]},${m.point[1]}`);
      if (!enc.legalMe[i]) fail(`legal move not pseudo-legal idx=${i} ply=${plies}`);
      legalChecked++;
    }
    positions++;
    if (!legal.length || rnd() < 0.03) e.skipTurn();
    else e.playMove(legal[Math.floor(rnd() * legal.length)].point);
    plies++;
  }
  if (e.gameOver) {
    const winner = e.getWinner(), own = finalOwnership(e);
    for (const p of e.activePlayers) if (own.areas[p] !== e.cachedTerritories[p].area) fail('terminal ownership area mismatch');
    const [a, b] = e.activePlayers;
    const expect = own.areas[a] > own.areas[b] ? a : own.areas[b] > own.areas[a] ? b : 'DRAW';
    if (expect !== winner) fail('terminal winner mismatch');
    terminalChecked++;
  }
}
console.log(JSON.stringify({ status: 'PASS', games, positions, legalChecked, terminalChecked }));
