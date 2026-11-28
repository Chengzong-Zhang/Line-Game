// GENERATED ISOLATED ORDER-ONLY RUNTIME; original SHA256 a8fdbd6038a5a0c9782b3d91f792f302796d13ccf24353a2b4eff2803a5d4322.
// Hard V2 application factory. Registration and qualification remain external.
import { MultiplayerRolloutAI as Candidate } from "./MultiplayerHardAnchorOrderRolloutV1.mjs";
import { HardDeadlineFallbackV2 } from "../../web前端/MultiplayerHardFallback.js?v=20261023-hard2";

export const HARD_EXPERIMENT_OPTIONS = Object.freeze({ timeMs: 650, rolloutPlies: Object.freeze([12,24]),
  minimumImprovement: .02, candidateCap: null, allowPass: true, rootPriors: null });
export function createHardAnchorOrderSearchV1(engine, medium, { rootOrderResolver = null } = {}) {
  if (![3,4,5,6].includes(engine.playerCount)
    || !Number.isInteger(engine.gridSize) || engine.gridSize < 5 || engine.gridSize > 15
    || engine.rulesVersion !== "territory-v2" || engine.boardShape !== (engine.playerCount === 3 ? "triangle" : "hexagon"))
    throw new Error("Unsupported isolated Hard v2 experiment configuration");
  const fallback = new HardDeadlineFallbackV2(medium.policySpec, {
    searchV4: medium.modelInfo.id === "three-player-search-v4-round12",
  });
  const ai = {
    ...HARD_EXPERIMENT_OPTIONS, lastSearch: null, fallbackPolicy: fallback,
    getTopMoves(source, player = source.currentPlayer, topN = 5) {
      const started = performance.now(), deadline = this.absoluteDeadline ?? (started + this.timeMs);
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
          fallbackPolicy: readyFallback, timeMs: this.timeMs, rolloutPlies: [12,24], publishCompletedComparisons: true, rootOrderResolver });
        search.absoluteDeadline = deadline;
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
  return { ai, modelInfo: { implementationId: "multiplayer-hard-heuristic-deadline-v2", sourceManifestSha256: "8d89b9074be7a79b706a345eedfeda2d174337061e9424ebe8ff526ba41668bc",
    evidenceTier: "unqualified-application-algorithm-candidate", lineage: medium.modelInfo.id,
    nonterminalEvaluation: "multiplayer-heuristic-value-v2", terminalEvaluation: "native-territory-v2",
    publicationMode: "completed-comparisons", absoluteDeadlineMs: 650,
    fallbackPolicy: "interruptible-original-v4-or-linear; explicit-partial-linear-or-deadline-pass",
    strengthPreservationClaim: false } };
}
