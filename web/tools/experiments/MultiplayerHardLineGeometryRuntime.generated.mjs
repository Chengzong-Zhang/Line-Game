// Isolated v2 adapter. No production registration or strength qualification.
import { createMediumRuntime } from "../../web前端/MultiplayerRuntime.js";
import { loadHardExperimentRuntime as loadV1 } from "./MultiplayerHardHeuristicRuntime.generated.mjs";
import { MultiplayerRolloutAI as Candidate } from "./MultiplayerHardLineGeometryRollout.generated.mjs";
import { HardDeadlineFallbackV2 } from "./HardLineGeometryFallback.generated.mjs";

export const HARD_EXPERIMENT_OPTIONS = Object.freeze({ timeMs: 650, rolloutPlies: Object.freeze([12,24]),
  minimumImprovement: .02, candidateCap: null, allowPass: true, rootPriors: null });
export async function loadHardExperimentRuntime(variant, engine) {
  if (!["baseline-hard", "candidate-hard"].includes(variant) || ![3,4,5,6].includes(engine.playerCount)
    || !Number.isInteger(engine.gridSize) || engine.gridSize < 5 || engine.gridSize > 15
    || engine.rulesVersion !== "territory-v2" || engine.boardShape !== (engine.playerCount === 3 ? "triangle" : "hexagon"))
    throw new Error("Unsupported isolated Hard v2 experiment configuration");
  if (variant === "baseline-hard") return loadV1(variant, engine);
  const medium = await createMediumRuntime(engine);
  const fallback = new HardDeadlineFallbackV2(medium.policySpec, {
    searchV4: medium.modelInfo.id === "three-player-search-v4-round12",
  });
  const ai = {
    ...HARD_EXPERIMENT_OPTIONS, lastSearch: null, fallbackPolicy: fallback,
    getTopMoves(source, player = source.currentPlayer, topN = 5) {
      const started = performance.now(), deadline = started + this.timeMs;
      this.lastSearch = { algorithm: "isolated-hard-heuristic-shared-deadline-v2", elapsedMs: 0,
        absoluteDeadline: deadline, fallbackChanged: false, partial: false, baselineComplete: false };
      if (source.gameOver || topN <= 0) return [];
      let search = null;
      try {
        const moves = fallback.getTopMoves(source, player, Math.max(1, topN), { deadline });
        const fallbackMs = performance.now() - started;
        if (performance.now() >= deadline) {
          this.lastSearch = { ...this.lastSearch, fallbackMs, usedFallback: true, timedOut: true,
            legalRoots: null, completedRootComparisons: 0, completedPhases: [],
            selectedEvaluation: "fallback-only", decisionSource: fallback.lastSearch.decisionSource };
          return moves;
        }
        const readyFallback = { getTopMoves: () => moves };
        // Reuse only the complete unchanged LINEAR ranking. A v4 shortlist or
        // interrupted enumeration must never claim the full-ranking contract.
        if (!fallback.searchV4 && fallback.lastSearch.baselineComplete) {
          readyFallback.fullRankingContract = { kind: "multiplayer-linear-full-ranking", version: 1, spec: medium.policySpec };
          readyFallback.getFullRanking = () => fallback.fullRanking;
        }
        search = new Candidate({ basePolicy: medium.policySpec, responsePolicies: [medium.policySpec],
          fallbackPolicy: readyFallback, timeMs: this.timeMs, rolloutPlies: [12,24], publishCompletedComparisons: true });
        search.absoluteDeadline = deadline;
        // This closure owns the complete result from this call; no external
        // policy or cached result can select the optimized validation path.
        search.nativeOnUseRootValidation = !fallback.searchV4 && fallback.lastSearch.baselineComplete;
        const result = search.getTopMoves(source, player, topN);
        this.lastSearch = { ...search.lastSearch, absoluteDeadline: deadline, fallbackMs,
          decisionSource: search.lastSearch.selectedEvaluation === "fallback-only"
            ? fallback.lastSearch.decisionSource : search.lastSearch.decisionSource };
        return result;
      } catch (error) {
        this.lastSearch.error = { name: error.name, message: error.message };
        throw error;
      } finally {
        const details = fallback.lastSearch;
        this.lastSearch = { ...this.lastSearch, algorithm: "isolated-hard-heuristic-shared-deadline-v2",
          elapsedMs: performance.now() - started, fallbackSearch: structuredClone(details),
          baselineComplete: details?.baselineComplete ?? false, fallbackChanged: details?.fallbackChanged ?? false,
          partial: Boolean(details?.partial || search?.lastSearch?.timedOut || this.lastSearch.timedOut),
          timedOut: Boolean(details?.timedOut || this.lastSearch.timedOut) };
      }
    },
  };
  return { ai, modelInfo: { id: "multiplayer-hard-line-geometry-v1-experiment",
    evidenceTier: "unqualified-isolated-algorithm-candidate", lineage: medium.modelInfo.id,
    nonterminalEvaluation: "multiplayer-heuristic-value-v2", terminalEvaluation: "native-territory-v2",
    publicationMode: "completed-comparisons", absoluteDeadlineMs: 650,
    fallbackPolicy: "interruptible-original-v4-or-linear; explicit-partial-linear-or-deadline-pass",
    strengthPreservationClaim: false } };
}
