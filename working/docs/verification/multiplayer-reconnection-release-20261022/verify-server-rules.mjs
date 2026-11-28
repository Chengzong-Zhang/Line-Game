// Executes the regression from staged/live server files. No accounts or DB writes.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const [frontend, receipt, validator] = process.argv.slice(2);
const { GameEngine } = await import(pathToFileURL(resolve(frontend, 'GameEngine.js')));
const { canonicalize, serializeRuleState } = await import(pathToFileURL(resolve(frontend, 'ReplayCodec.js')));
const { serverProbes } = JSON.parse(await readFile(receipt, 'utf8'));
for (const probe of serverProbes) {
  const { settings, actions, action } = probe.payload;
  const game = new GameEngine(settings);
  for (const item of [...actions, action]) {
    assert.equal((item.type === 'move' ? game.playMove(item.point) : game.skipTurn()).success, true);
  }
  assert.equal(game.getStateAt([4,4]), 2);
  assert.equal(game.getStateAt([6,4]), 1);
  assert.ok(game.edges.BLACK.has('2,4|6,4'));
  const hash = 'sha256:' + createHash('sha256').update(canonicalize(serializeRuleState(game))).digest('hex');
  assert.equal(hash, probe.expectedStateHash);
  if (validator) {
    const child = spawnSync(process.execPath, [validator], {
      input: JSON.stringify(probe.payload), encoding: 'utf8', timeout: 15000,
    });
    assert.equal(child.status, 0, 'Installed action validator must accept the regression');
    assert.equal(JSON.parse(child.stdout).stateHash, hash, 'Installed server validator uses the corrected shared engine');
  }
}
console.log(JSON.stringify({ status: 'PASS_SERVER_RECONNECTION_RULES', probes: serverProbes.length,
  installedValidatorChecked: Boolean(validator) }));
