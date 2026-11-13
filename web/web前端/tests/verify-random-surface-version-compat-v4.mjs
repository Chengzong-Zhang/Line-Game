import assert from 'node:assert/strict';
import { generateBoard } from '../RandomBoard.js';
import { prepareTopologyNewMatchSettings } from '../TopologyStartingPoints.js';

// Baselines were independently regenerated from ba666b1b BoardPresets and
// RandomSurfaceBoard. Every generator-v4 category retains its original seed.
const frozen = [
  [0, 'annulus', 'acb67f502c87ffb3eb378690b68e5498256ed486ba8f2cdb4257625e51c335cc'],
  [1, 'disk', '63e04e78d5c6af040141a74b889b140ecf86516f2feefff2af4d85eebdb0042e'],
  [2, 'torus', '2ab0c9084dbea80644517dc30cb9f4f257c6829fbd40f277c40c6e5804b18b08'],
  [3, 'planar-two-holes', '9acabbe97bb0f520c4c4da89ccd75cc20c12d31f4882aa3a27addbdb7d7493fe'],
  [4, 'sphere', '841e0011ed651fd1134786e123ae0ccbf99c0dfe053b1adba492af42be9de487'],
  [8, 'mobius', 'ed80e02e912abdc18541ea3517343c1c443832703569f051ddcbb10a3b1ed2c2'],
  [9, 'cylinder', '4c2c3b162a69cc6d970dd9a5dd42fea51ae01727f7ff6a8c8fc4d2d40c1f6edc'],
  [17, 'double-torus', '5634957b803ac37ce28d1d2c56e0f0e9a00889b7b730bafa3256b6ccf0640af1'],
  [24, 'klein', 'ed96f207eccd6823d5593c1dd312cd59c5916496e14e298233185feaf96cd34b'],
];
for (const [index, category, hash] of frozen) {
  const generated = generateBoard({ gridSize: 5, playerCount: 2 }, `surface-${index}`);
  assert.equal(generated.ok, true);
  assert.equal(generated.stats.category, category);
  assert.equal(generated.boardHash, hash);
  assert.equal(generated.definition.topology.movementStrategy, 'simple-rays-v3');
  const before = structuredClone(generated);
  const settings = prepareTopologyNewMatchSettings({ boardDefinition: generated.definition });
  assert.deepEqual(generated, before);
  assert.equal(settings.boardDefinition.topology.movementStrategy, 'simple-rays-v4');
  assert.notEqual(settings.boardHash, hash);
}
console.log('PASS all nine generator-v4 categories preserve frozen seeds and upgrade only at a fresh match');
