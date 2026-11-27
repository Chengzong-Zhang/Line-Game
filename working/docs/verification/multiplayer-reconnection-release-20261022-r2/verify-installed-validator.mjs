// Probe the installed service's supported rules and the actual stdin validator.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
const [service, fixture] = process.argv.slice(2);
const { GameEngine } = await import(pathToFileURL(resolve(service, 'web/web前端/GameEngine.js')));
const { canonicalize, serializeRuleState } = await import(pathToFileURL(resolve(service, 'web/web前端/ReplayCodec.js')));
const regression = JSON.parse(await readFile(fixture, 'utf8'));
const baselinePath = process.argv[4];
const before = baselinePath ? (await import(pathToFileURL(resolve(baselinePath)))).GameEngine : null;
const checks = [];
const probes = [
  { name: 'third-party-edge-reconnected', payload: regression },
  { name: 'two-player-state', payload: { settings: { gridSize: 9, playerCount: 2, startPlayer: 'BLACK', rulesVersion: 'territory-v2' }, actions: [] } },
  { name: 'two-player-apply', payload: { settings: { gridSize: 9, playerCount: 2, startPlayer: 'BLACK', rulesVersion: 'territory-v2' }, actions: [{ type: 'move', point: [0,2] }], action: { type: 'move', point: [6,0] } } },
];
for (const { name, payload } of probes) {
  const game = new GameEngine(payload.settings);
  const apply = (target, action) => action.type === 'move' ? target.playMove(action.point) : target.skipTurn();
  for (const action of payload.actions) assert.equal(apply(game, action).success, true);
  if (name === 'third-party-edge-reconnected') assert.equal(game.edges.PURPLE.has('4,1|4,4'), false);
  if (payload.action) assert.equal(apply(game, payload.action).success, true);
  if (name === 'third-party-edge-reconnected') {
    assert.equal(game.edges.PURPLE.has('4,1|4,4'), true, 'The installed service must restore the third party edge');
    assert.equal(game.getStateAt([4,2]), 6);
    assert.equal(game.getStateAt([4,3]), 6);
    if (before) {
      const old = new before(payload.settings);
      for (const action of [...payload.actions, payload.action]) assert.equal(apply(old, action).success, true);
      assert.equal(old.edges.PURPLE.has('4,1|4,4'), false, 'The fixture must fail before the patch');
    }
  }
  const stateHash = 'sha256:' + createHash('sha256').update(canonicalize(serializeRuleState(game))).digest('hex');
  const child = spawnSync(process.execPath, [resolve(service, 'wechat/minigame/tools/validate-action.mjs')], {
    input: JSON.stringify(payload), encoding: 'utf8', timeout: 15000,
  });
  assert.equal(child.status, 0, `${name}: ${child.stderr}`);
  const result = JSON.parse(child.stdout);
  assert.equal(result.stateHash, stateHash, `${name}: installed validator must use the corrected engine`);
  assert.equal(result.currentPlayer, game.currentPlayer);
  checks.push({ name, stateHash, status: 'PASS' });
}
console.log(JSON.stringify({ status: 'PASS_INSTALLED_SERVICE_RECONNECTION_AND_VALIDATOR', checks,
  preFixCounterexampleVerified: Boolean(before), fourPlayerProtocolExpanded: false }));
