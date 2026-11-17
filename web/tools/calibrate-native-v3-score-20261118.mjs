// Bounded diagnostic only; incomplete searches yield no root values.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, mkdtemp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { engineFromTrainingState } from './defensive-training-data-v1.mjs';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { nativeV3Areas } from '../web前端/NativeV3Score.js';

const sha = x => createHash('sha256').update(x).digest('hex');
const digest = x => sha(JSON.stringify(x));
const selectedPath = resolve('working/tmp/high-level-ai-20261117/endgame-g11/eligibility-U4pmlv/selected-states.json');
const selectedBytes = await readFile(selectedPath), selected = JSON.parse(selectedBytes);
assert.equal(sha(selectedBytes), 'b9b3c7f678060d949db7b6c6409e88e843815bcbaF635210286bb4f1089f79af'.toLowerCase());
assert.equal(selected.length, 4);
const solverPath = resolve('web/web前端/ExactEndgame.js');
const original = await readFile(solverPath, 'utf8');
assert.equal(sha(original), 'aec4f7444bed85d3b0612adbf158416ed044df4b50aba27febf56acff5507463');
const gate = 'source.validPositions.length <= 55';
const oldTerminal = `native(() => engine._updateTerritories());
      const other = engine.activePlayers.find(p => p !== player);
      const a = engine.cachedTerritories[player].area, b = engine.cachedTerritories[other].area;`;
assert.equal(original.split(gate).length, 2);
assert.equal(original.split(oldTerminal).length, 2);
const helperUrl = pathToFileURL(resolve('web/web前端/NativeV3Score.js')).href;
const engineUrl = pathToFileURL(resolve('web/web前端/GameEngine.js')).href + '?v=20261029-unified-r1';
const derived = `import { nativeV3Areas } from ${JSON.stringify(helperUrl)};\n` + original
  .replace(gate, 'source.validPositions.length <= 66')
  .replace(oldTerminal, `const areas = native(() => nativeV3Areas(engine));
      const other = engine.activePlayers.find(p => p !== player);
      const a = areas[player], b = areas[other];`)
  .replace("'./GameEngine.js?v=20261029-unified-r1'", JSON.stringify(engineUrl));
const { solveExactEndgame } = await import('data:text/javascript;base64,' + Buffer.from(derived).toString('base64'));
const stop = Symbol('reference-budget');
function reference(state) {
  const e = engineFromTrainingState(state), actor = e.currentPlayer;
  const end = performance.now() + 500, limit = 15000;
  let nodes = 0;
  const check = () => { if (performance.now() >= end || nodes >= limit) throw stop; };
  const actions = () => { check(); return [...e.getLegalMoves().map(m => m.point), null]; };
  const apply = p => { check(); assert.equal((p === null ? e.skipTurn() : e.playMove(p)).success, true); check(); };
  const visit = ply => {
    check(); nodes++; if (ply >= 256) throw stop;
    if (e.gameOver) {
      e._updateTerritories(); check();
      const other = e.activePlayers.find(p => p !== actor);
      return Math.sign(e.cachedTerritories[actor].area - e.cachedTerritories[other].area);
    }
    const maximizing = e.currentPlayer === actor;
    let best = maximizing ? -Infinity : Infinity;
    for (const p of actions()) {
      const saved = e._captureReplayState();
      try { apply(p); const v = visit(ply + 1); best = maximizing ? Math.max(best, v) : Math.min(best, v); }
      finally { e._restoreReplayState(saved); }
    }
    return best;
  };
  try {
    const roots = [];
    for (const point of actions()) {
      const saved = e._captureReplayState(); let value;
      try { apply(point); value = visit(1); } finally { e._restoreReplayState(saved); }
      roots.push({ point, value });
    }
    check(); return { status: 'complete', nodes, roots };
  } catch (error) { if (error !== stop) throw error; return { status: 'unknown', nodes, roots: [] }; }
}
const rows = [];
for (const item of selected) {
  assert.equal(digest(item.state), item.stateHash);
  const e = engineFromTrainingState(item.state);
  assert.equal(digest(serializeEngineState(e)), item.stateHash);
  assert.equal(e.currentPlayer, item.actor);
  assert.equal(e.getLegalMoves().length + 1, item.roots);
  const before = e._captureReplayState();
  const areas = nativeV3Areas(e);
  assert.deepEqual(e._captureReplayState(), before);
  e._updateTerritories();
  for (const p of e.activePlayers) assert.equal(areas[p], e.cachedTerritories[p].area);
  const saved = e._captureReplayState();
  const candidate = solveExactEndgame(e, { timeMs: 100, maxNodes: 5000 });
  assert.deepEqual(e._captureReplayState(), saved);
  const independent = reference(item.state);
  if (candidate.status === 'complete' && independent.status === 'complete') {
    assert.deepEqual(candidate.roots.map(({ point, value }) => ({ point, value })), independent.roots);
  }
  rows.push({ gameId: item.gameId, workerPly: item.workerPly, actor: item.actor,
    stateHash: item.stateHash, areas, candidate, independent });
}
const files = ['web/web前端/GameEngine.js', 'web/web前端/ExactEndgame.js',
  'web/web前端/NativeV3Score.js', 'web/web前端/AIStateProtocol.js',
  'web/tools/defensive-training-data-v1.mjs', 'web/tools/calibrate-native-v3-score-20261118.mjs'];
const hashes = Object.fromEntries(await Promise.all(files.map(async p => [p, sha(await readFile(resolve(p)))])));
const base = resolve('working/tmp/high-level-ai-20261117/endgame-g11');
await mkdir(base, { recursive: true });
const run = await mkdtemp(resolve(base, 'native-score-'));
const result = { scope: 'Four preselected native replay states; diagnostic, not strength or device evidence',
  observedUtc: new Date().toISOString(), selectedPath, selectedSha256: sha(selectedBytes), hashes,
  derivedModuleSha256: sha(derived), rows,
  limits: ['Independent unpruned search uses the same native rules engine.',
    'Incomplete and unknown results have no root values.', 'No product routing or performance improvement is established.'] };
await writeFile(resolve(run, 'result.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ run, rows }));
