// Run the installed action validator in isolated child processes, with no HTTP
// writes, accounts, rooms, storage or AI model promotion.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const [beforeRoot, afterRoot, fixturePath] = process.argv.slice(2);
assert.ok(beforeRoot && afterRoot && fixturePath, 'before after fixture paths are required');
const load = async root => {
  const enginePath = resolve(root, 'web/web前端/GameEngine.js');
  const { GameEngine } = await import(pathToFileURL(enginePath));
  const { serializeRuleState, canonicalize } = await import(pathToFileURL(resolve(root, 'web/web前端/ReplayCodec.js')));
  return { GameEngine, serializeRuleState, canonicalize,
    hash: createHash('sha256').update(await readFile(enginePath)).digest('hex') };
};
const before = await load(beforeRoot), after = await load(afterRoot);
const regression = JSON.parse(await readFile(fixturePath, 'utf8'));
const apply = (engine, action) => action.type === 'move' ? engine.playMove(action.point)
  : action.type === 'resign' ? engine.resignPlayer(action.player ?? engine.currentPlayer) : engine.skipTurn();
const view = (engine, module) => ({ ruleState: module.serializeRuleState(engine),
  territories: engine.activePlayers.map(player => engine._computeTerritory(player)),
  winner: engine.getSnapshot().winner });
const checks = [];
let stateComparisons = 0;
for (const playerCount of [2, 3]) for (const gridSize of [5, 9]) {
  const settings = { gridSize, playerCount, startPlayer: 'BLACK', rulesVersion: 'territory-v2' };
  const a = new before.GameEngine(settings), b = new after.GameEngine(settings), actions = [];
  for (let turn = 0; turn < 18 && !a.gameOver; turn++) {
    const moves = a.getLegalMoves();
    assert.deepEqual(b.getLegalMoves(), moves, 'legal ordered actions differ');
    const point = moves.length ? moves[(turn * 7 + playerCount) % moves.length].point : null;
    const action = point ? { type: 'move', point } : { type: 'skip' };
    const oldResult = apply(a, action), newResult = apply(b, action);
    assert.equal(oldResult.success, true);
    assert.equal(newResult.success, true);
    actions.push(action);
    assert.deepEqual(view(b, after), view(a, before), 'complete ordered rule/territory state differs');
    stateComparisons++;
  }
  checks.push({ name: `play-${playerCount}-${gridSize}`, payload: { settings, actions } });
  if (!a.gameOver) checks.push({ name: `resign-${playerCount}-${gridSize}`, payload: { settings, actions,
    action: { type: 'resign', player: a.currentPlayer } } });
}
checks.push({ name: 'third-party-reconnection', payload: regression });
checks.push({ name: 'invalid-point-rejected', payload: { settings: { gridSize: 9, playerCount: 2, startPlayer: 'BLACK', rulesVersion: 'territory-v2' }, actions: [], action: { type: 'move', point: [-1, 0] } }, reject: true });
const rows = [];
for (const check of checks) {
  const invoke = root => spawnSync(process.execPath, [resolve(root, 'wechat/minigame/tools/validate-action.mjs')],
    { input: JSON.stringify(check.payload), encoding: 'utf8', timeout: 15000, windowsHide: true });
  const a = invoke(beforeRoot), b = invoke(afterRoot);
  assert.equal(a.error, undefined, `${check.name}: old validator process failed`);
  assert.equal(b.error, undefined, `${check.name}: new validator process failed`);
  assert.equal(b.status, a.status, `${check.name}: validator exit code differs`);
  if (check.reject) assert.notEqual(b.status, 0);
  else {
    assert.equal(a.status, 0, `${check.name}: installed validator failed`);
    assert.deepEqual(JSON.parse(b.stdout), JSON.parse(a.stdout), `${check.name}: validator result differs`);
  }
  rows.push({ name: check.name, accepted: b.status === 0, exact: true });
}
console.log(JSON.stringify({ status: 'PASS_SERVICE_ENGINE_EXACT_COMPATIBILITY',
  beforeEngineSha256: before.hash, afterEngineSha256: after.hash, stateComparisons, validatorChecks: rows,
  scope: 'Installed 2/3-player validator module; no online protocol expansion or production writes' }));
