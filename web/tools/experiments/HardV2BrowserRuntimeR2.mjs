// R2 changes only the shim's relative route at /isolated/web/web前端/MultiplayerRuntime.js.
// The frozen algorithm, original AIWorker bytes, budgets and case pool are unchanged.
export { createMediumRuntime } from './MultiplayerRuntime.oracle.js';
import { loadHardExperimentRuntime } from '../tools/experiments/MultiplayerHardHeuristicRuntimeV2.generated.mjs';

export async function loadMultiplayerRuntime(id, engine) {
  if (id !== 'multiplayer-hard-heuristic-deadline-v2-experiment')
    throw new Error('The isolated browser route accepts only the frozen Hard V2 candidate');
  return loadHardExperimentRuntime('candidate-hard', engine);
}
