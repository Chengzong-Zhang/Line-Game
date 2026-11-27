// Small deterministic scoring contract. No model training or strength screen.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../GameEngine.js';
import { saveState, restoreState } from '../AIEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { isolatedSearchEngine } from '../MultiplayerSearch.js';
import { MultiplayerRolloutAI } from '../MultiplayerHardRollout.js';
import { positionUtilityV4 } from '../ThreePlayerSearchAI.js';

const [outName] = process.argv.slice(2); assert(outName, 'Expected a new receipt path');
const sha = value => createHash('sha256').update(value).digest('hex');
const files = ['GameEngine.js', 'AIEngine.js', 'AIStateProtocol.js', 'MultiplayerSearch.js',
  'MultiplayerNativeGeometry.js', 'MultiplayerHardRollout.js', 'MultiplayerHardValue.js',
  'ThreePlayerSearchAI.js', 'ThreePlayerAI.js'];
const hashes = async () => Object.fromEntries(await Promise.all(files.map(async name =>
  [name, sha(await readFile(new URL('../' + name, import.meta.url)))])));
const sourceHashes = await hashes(), cases = [];
const copy = source => {
  const target = new GameEngine({ gridSize: source.gridSize, playerCount: source.playerCount,
    boardShape: source.boardShape, initialPositions: source.initialPositions,
    rulesVersion: source.rulesVersion, startPlayer: source.startPlayer, deferTerritoryUpdates: true });
  restoreState(target, saveState(source)); target._isReplayingBatch = true; return target;
};
const nativeUpdate = GameEngine.prototype._updateTerritories;
const linear = { weights: Array(16).fill(0), temperature: 1 };
for (const rulesVersion of ['territory-v2', 'territory-v3']) for (const playerCount of [3, 4, 5, 6]) {
  const engine = new GameEngine({ rulesVersion, playerCount, gridSize: 5, deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  const actor = engine.currentPlayer;
  const legal = engine.getLegalMoves().sort((a, b) => a.point[1] - b.point[1] || a.point[0] - b.point[0]);
  assert(legal.length); assert.equal(engine.playMove(legal[0].point).success, true);
  for (let index = 1; index < playerCount; index++) assert.equal(engine.skipTurn().success, true);
  assert.equal(engine.gameOver, false); assert.equal(engine.currentPlayer, actor);
  const terminal = copy(engine); assert.equal(terminal.skipTurn().success, true); assert.equal(terminal.gameOver, true);
  nativeUpdate.call(terminal);
  const areas = Object.fromEntries(terminal.activePlayers.map(player => [player, terminal.cachedTerritories[player].area]));
  if (rulesVersion === 'territory-v2') assert(Object.values(areas).every(area => area === 0));
  else {
    for (const player of terminal.activePlayers) assert.equal(areas[player],
      terminal._getPlayerNodes(player).length + terminal._getPlayerLines(player).length);
    assert(areas[actor] > 1);
  }
  const winners = terminal.activePlayers.filter(player => areas[player] === Math.max(...Object.values(areas)));
  const value = winners.includes(actor) ? 1 / winners.length : 0;
  const margin = (areas[actor] - Math.max(...terminal.activePlayers.filter(player => player !== actor).map(player => areas[player]))) / terminal.validPositions.length;
  // Both instance no-op and deliberately stale display cache must be bypassed.
  const v4Trial = copy(terminal); v4Trial._updateTerritories = () => { throw new Error('Instance updater must be bypassed'); };
  v4Trial.cachedTerritories = Object.fromEntries(v4Trial.activePlayers.map(player => [player, { area: 999999 }]));
  const leaf = positionUtilityV4(v4Trial, actor, { coverageWeight: .3, reachWeight: .05, valueTemperature: .12 });
  assert.deepEqual(leaf.areas, areas); assert.equal(leaf.value, value); assert.equal(leaf.margin, margin); assert.equal(leaf.terminal, true);
  assert.equal(isolatedSearchEngine(engine).rulesVersion, rulesVersion);
  const before = serializeEngineState(engine), cacheBefore = saveState(engine), seen = [];
  GameEngine.prototype._updateTerritories = function(...args) {
    const result = nativeUpdate.apply(this, args);
    if (this.gameOver) seen.push({ rulesVersion: this.rulesVersion,
      areas: Object.fromEntries(this.activePlayers.map(player => [player, this.cachedTerritories[player].area])) });
    return result;
  };
  let ai, moves;
  try {
    // Zero continuation isolates the root PASS terminal. This test budget is
    // separate from the unchanged application Hard 650 ms / 12,24 settings.
    ai = new MultiplayerRolloutAI({ basePolicy: linear, responsePolicies: [linear],
      timeMs: 10000, nodeBudget: 50000, rolloutPlies: [0], allowPass: true, publishCompletedComparisons: true });
    moves = ai.getTopMoves(engine, actor, Infinity);
  } finally { GameEngine.prototype._updateTerritories = nativeUpdate; }
  assert.equal(ai.lastSearch.timedOut, false); assert.equal(ai.lastSearch.completedPhases.length, 1);
  assert.equal(ai.lastSearch.terminalEvaluation, `native-${rulesVersion}`);
  assert.equal(ai.lastSearch.terminalLeaves, 1); assert.equal(seen.length, 1);
  assert.deepEqual(seen[0], { rulesVersion, areas });
  const pass = moves.find(move => move.point === null); assert(pass);
  assert.equal(pass.score, value); assert.equal(pass.margin, margin);
  assert.deepEqual(serializeEngineState(engine), before); assert.deepEqual(saveState(engine), cacheBefore);
  cases.push({ rulesVersion, playerCount, gridSize: 5, openingMove: legal[0].point,
    genuinePassesBeforeSearch: playerCount - 1, areas, passUtility: value, passMargin: margin,
    evaluatedRoots: ai.lastSearch.legalRoots, terminalLeaves: ai.lastSearch.terminalLeaves });
}
assert.deepEqual(await hashes(), sourceHashes, 'Source changed during scoring contract');
const report = { schema: 'lifeline-hard-dual-rules-scoring-contract-v1', status: 'PASS_DUAL_RULES_SCORING_CONTRACT',
  cases, sourceHashes, command: process.argv, verifierSha256: sha(await readFile(fileURLToPath(import.meta.url))),
  limits: ['Eight size-5 open-chain terminal contracts; source helpers, not a browser or actual emitted bundle timing.',
    'Zero continuation isolates native terminal scoring and does not claim application horizon equivalence, trained V3 strength or latency.'] };
await writeFile(resolve(outName), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, cases: cases.length }));
