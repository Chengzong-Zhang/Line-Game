// Only served by the separate loopback experiment host. Production source is
// untouched; the real AIWorker imports this adapter at its ordinary runtime URL.
export { createMediumRuntime } from './MultiplayerRuntime.oracle.js';
import { loadHardExperimentRuntime } from '../../tools/experiments/MultiplayerHardHeuristicRuntimeV2.generated.mjs';

export async function loadMultiplayerRuntime(id, engine) {
  if (id !== 'multiplayer-hard-heuristic-deadline-v2-experiment')
    throw new Error('The isolated browser route accepts only the frozen Hard V2 candidate');
  return loadHardExperimentRuntime('candidate-hard', engine);
}
