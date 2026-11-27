// Isolated NEW ALGORITHM experiment. Not a production difficulty/model route.
import { createMediumRuntime } from "../../web前端/MultiplayerRuntime.js";
import { MultiplayerRolloutAI as Oracle } from "./MultiplayerHardHeuristicOracle.generated.mjs";
import { MultiplayerRolloutAI as Candidate } from "./MultiplayerHardHeuristicRollout.generated.mjs";
export const HARD_EXPERIMENT_OPTIONS = Object.freeze({ timeMs: 650, rolloutPlies: Object.freeze([12, 24]),
  minimumImprovement: 0.02, candidateCap: null, allowPass: true, rootPriors: null });
export async function loadHardExperimentRuntime(variant, engine) {
  if (!["baseline-hard", "candidate-hard"].includes(variant) || ![3,4,5,6].includes(engine.playerCount)
      || !Number.isInteger(engine.gridSize) || engine.gridSize < 5 || engine.gridSize > 15
      || engine.rulesVersion !== "territory-v2" || engine.boardShape !== (engine.playerCount === 3 ? "triangle" : "hexagon"))
    throw new Error("Unsupported isolated Hard experiment configuration");
  const medium = await createMediumRuntime(engine), candidate = variant === "candidate-hard";
  const ai = new (candidate ? Candidate : Oracle)({ basePolicy: medium.policySpec, responsePolicies: [medium.policySpec],
    fallbackPolicy: medium.ai, timeMs: 650, rolloutPlies: [12,24], publishCompletedComparisons: candidate });
  return { ai, modelInfo: { id: candidate ? "multiplayer-hard-heuristic-v2-experiment" : "multiplayer-hard-canonical-v1-oracle",
    evidenceTier: "unqualified-isolated-algorithm-candidate", lineage: medium.modelInfo.id,
    nonterminalEvaluation: candidate ? "multiplayer-heuristic-value-v2" : "canonical-area-plus-graph",
    terminalEvaluation: "native-territory-v2", publicationMode: candidate ? "completed-comparisons" : "complete-phase",
    rootOrder: "unchanged-prior-base-y-x-PASS-last", evaluationOrder: candidate ? "phase-entry-incumbent-first-then-existing-root-order" : "existing-root-order" } };
}
