import assert from 'node:assert/strict';
import '../TopologyGameEngine.js';
import { GameEngine } from '../GameEngine.js';
import { createSurfacePreset } from '../BoardPresets.js';
import { compileBoardOrThrow } from '../BoardCompiler.js';
import { enumerateConnections, physicalPathKey } from '../BoardPaths.js';
import { createTopologyReplayDocument, validateTopologyReplayDocument } from '../ReplayCodec.js';
import { createTopologyStartingDefinition, prepareTopologyNewMatchSettings } from '../TopologyStartingPoints.js';
import { runTopologyAutoconnectChecks, TORUS_CROSSING_OPENING, TORUS_CROSSING_MOVE } from './fixtures/topology-autoconnect-v6-cases.mjs';

const rows = runTopologyAutoconnectChecks({ GameEngine, createSurfacePreset, enumerateConnections,
  physicalPathKey, compileBoardOrThrow, createTopologyStartingDefinition });
const definition = createSurfacePreset('torus', { gridSize: 7 });
definition.topology.movementStrategy = 'simple-rays-v6';
const actions = [...TORUS_CROSSING_OPENING, TORUS_CROSSING_MOVE].map(vertexId => ({ type: 'move', vertexId }));
const replay = await createTopologyReplayDocument({ boardDefinition: definition }, actions);
assert.equal((await validateTopologyReplayDocument(replay)).success, true,
  'the strict public replay entry point validates all crossing paths and the final commitment');
for (const movementStrategy of ['simple-rays-v1', 'simple-rays-v2', 'simple-rays-v3', 'simple-rays-v4', 'simple-rays-v5']) {
  const definition = createSurfacePreset('torus', { gridSize: 7 });
  definition.topology.movementStrategy = movementStrategy;
  const settings = { boardDefinition: definition, boardHash: compileBoardOrThrow(definition).boardHash };
  const before = structuredClone(settings);
  const fresh = prepareTopologyNewMatchSettings(settings);
  assert.equal(fresh.boardDefinition.topology.movementStrategy, 'simple-rays-v6');
  assert.notEqual(fresh.boardHash, settings.boardHash);
  assert.deepEqual(settings, before, 'fresh-match upgrade leaves historical settings immutable');
}
console.log(JSON.stringify({ status: 'PASS', rows, strictReplay: true }));
