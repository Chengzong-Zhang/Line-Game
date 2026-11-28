// Experimental-only route, served at /isolated/web/web前端/MultiplayerRuntime.js.
// Reuses the already reverse-derived Hard factory without importing the general
// Runtime, GNN, V1 oracle or obsolete rollout implementation.
import { createHardRuntimeV2 } from './MultiplayerHardRuntime.js?v=20261023-hard2';
import { threePlayerModelIdForBoard } from './ThreePlayerSearchOptions.js';

export const EXPERIMENT_MODEL_ID = 'multiplayer-hard-heuristic-deadline-v2-experiment';
const prepared = new Map();
function checkedContext(source) {
  const { playerCount, gridSize, boardShape, rulesVersion } = source ?? {};
  if (![3,4,5,6].includes(playerCount) || !Number.isInteger(gridSize) || gridSize < 5 || gridSize > 15
      || boardShape !== (playerCount === 3 ? 'triangle' : 'hexagon') || rulesVersion !== 'territory-v2')
    throw new Error('Unsupported isolated Hard startup context');
  return { playerCount, gridSize, boardShape, rulesVersion };
}
export async function prepareHardResources(source) {
  const context = checkedContext(source), key = JSON.stringify(context), started = performance.now();
  const reused = prepared.has(key);
  if (!reused) {
    const promise = (async () => {
      if (context.playerCount === 3) {
        const { loadThreePlayerRuntime } = await import('./ThreePlayerRuntime.js');
        const id = threePlayerModelIdForBoard(context.gridSize);
        const runtime = await loadThreePlayerRuntime(id, context);
        if (runtime.modelInfo.id !== id) throw new Error('Three-player resource identity changed');
        // Mirrors exactly the two createMediumRuntime policySpec branches.
        return { policySpec: runtime.ai.base ? runtime.ai.spec : runtime.ai.model.spec,
          modelInfo: { id: runtime.modelInfo.id } };
      }
      const { loadHexPlayerModel } = await import('./HexPlayerAI.js');
      const model = await loadHexPlayerModel();
      if (model.spec.id !== 'hex-player-policy-v1') throw new Error('Hex resource identity changed');
      return { policySpec: model.spec, modelInfo: { id: model.spec.id } };
    })().catch(error => { prepared.delete(key); throw error; });
    prepared.set(key, promise);
  }
  // Share only loaded immutable parameters, never a search engine or AI object.
  const medium = structuredClone(await prepared.get(key));
  return { medium, context, resourceWaitMs: performance.now() - started, resourcePromiseReused: reused };
}
export async function loadMultiplayerRuntime(id, engine) {
  const loaderEnteredMs = performance.now();
  if (id !== EXPERIMENT_MODEL_ID) throw new Error('Isolated Hard startup route only');
  const loaded = await prepareHardResources(engine), started = performance.now();
  const runtime = createHardRuntimeV2(engine, loaded.medium);
  return { ai: runtime.ai, modelInfo: { ...runtime.modelInfo, id,
    evidenceTier: 'unqualified-isolated-algorithm-candidate',
    startup: { loaderEnteredMs, resourceWaitMs: loaded.resourceWaitMs, resourcePromiseReused: loaded.resourcePromiseReused,
      factoryMs: performance.now() - started, mediumPolicyId: loaded.medium.modelInfo.id,
      implementation: 'isolated-minimal-dependencies-and-resource-prefetch-v1' } } };
}
