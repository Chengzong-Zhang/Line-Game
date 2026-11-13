import test from 'node:test';
import { GameEngine, createSurfacePreset, compileBoardOrThrow } from '../src/core.js';
import { enumerateConnections, physicalPathKey } from '../src/topology/BoardPaths.js';
import { createTopologyStartingDefinition } from '../src/topology/TopologyStartingPoints.js';
import { runTopologyAutoconnectChecks } from '../../../web/web前端/tests/fixtures/topology-autoconnect-v6-cases.mjs';

test('native v6 connects every friendly crossing ray and retains v5 history, cuts and exact restore', () => {
  runTopologyAutoconnectChecks({ GameEngine, createSurfacePreset, enumerateConnections,
    physicalPathKey, compileBoardOrThrow, createTopologyStartingDefinition });
});
