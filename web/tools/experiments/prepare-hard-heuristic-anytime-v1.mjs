// Static generation only: never loads an engine/model or runs a search.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const pinned = {
  "../../web前端/MultiplayerRollout.js": "645356436f1900c69837e867e702ee63c5ff04a8494d3069faa9508b4202d805",
  "../../web前端/MultiplayerRuntime.js": "f75b52b07bfded228413de9ff8f02259e6c0b393f7b29ee9f58f9cb9478c1914",
  "../../web前端/MultiplayerSearch.js": "90f10d80fac4a8210d063eeecd0b48335bd9e80cf29df5f0c8ce1e91717195c5",
  "../../web前端/GameEngine.js": "469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238",
  "../../web前端/AIEngine.js": "6738fe3a98a616dfd6c060636f5d2684fd49ebc561c95a96247db28c7170ccc3",
  "../multiplayer-heuristic-value-v2.mjs": "53f1f6f6d515538d73e31393e814b7b2e02c0fde8093d30142c1aaa1222247fb",
};
const sources = {};
for (const [name, expected] of Object.entries(pinned)) {
  const bytes = await readFile(new URL(name, import.meta.url)); assert.equal(sha(bytes), expected, name);
  sources[name] = bytes.toString("utf8");
}
const writeFrozen = async (name, text) => {
  const url = new URL(name, import.meta.url), old = await readFile(url).catch(error => error.code === "ENOENT" ? null : Promise.reject(error));
  if (old) assert.equal(sha(old), sha(text), `Frozen output differs: ${name}`);
  else await writeFile(url, text, { flag: "wx" });
};
const replaceOne = (text, before, after) => {
  assert.equal(text.split(before).length, 2, "Expected exactly one replacement anchor"); return text.replace(before, after);
};
const original = sources["../../web前端/MultiplayerRollout.js"];
const oracle = original.replaceAll('from "./GameEngine.js"', 'from "../../web前端/GameEngine.js"')
  .replaceAll('from "./AIEngine.js"', 'from "../../web前端/AIEngine.js"')
  .replaceAll('from "./MultiplayerSearch.js"', 'from "../../web前端/MultiplayerSearch.js"');
assert.equal(oracle.replaceAll('from "../../web前端/GameEngine.js"', 'from "./GameEngine.js"')
  .replaceAll('from "../../web前端/AIEngine.js"', 'from "./AIEngine.js"')
  .replaceAll('from "../../web前端/MultiplayerSearch.js"', 'from "./MultiplayerSearch.js"'), original);
const start = oracle.indexOf("    const leaf = () => {"), end = oracle.indexOf("    let fallback =", start);
assert(start >= 0 && end > start);
const leaf = `    const leaf = () => {
      const alive = engine.activePlayers.filter(p => !engine.resignedPlayers.has(p));
      if (!engine.gameOver) {
        check();
        const metrics = multiplayerMetrics(engine);
        check();
        const evaluated = evaluateNonterminalTeacher(metrics, player, alive, engine.validPositions.length, {
          nodeWeight: 15 / 43, coverageWeight: 8 / 43, reachWeight: 20 / 43, valueTemperature: 0.12,
        });
        check();
        stats.evaluatedLeaves++; stats.heuristicLeaves++;
        return { value: evaluated.heuristicValue, margin: evaluated.heuristicMargin, terminal: false };
      }
      const areas = canonicalAreas();
      const best = Math.max(...alive.map(p => areas[p])), winners = alive.filter(p => areas[p] === best);
      const margin = (areas[player] - Math.max(0, ...alive.filter(p => p !== player).map(p => areas[p]))) / engine.validPositions.length;
      stats.evaluatedLeaves++; stats.terminalLeaves++;
      return { value: winners.includes(player) ? 1 / winners.length : 0, margin, terminal: true };
    };
`;
let candidate = oracle.slice(0, start) + leaf + oracle.slice(end);
candidate = '// NEW ALGORITHM: heuristic-v2 nonterminal values; exact native natural terminals. Not production.\n'
  + 'import { evaluateNonterminalTeacher } from "./MultiplayerHardHeuristicValue.generated.mjs";\n' + candidate;
candidate = replaceOne(candidate, 'algorithm: "selfish-policy-rollout-canonical-area"',
  'algorithm: "selfish-policy-rollout-heuristic-v2-natural-terminal-area"');
candidate = replaceOne(candidate, "canonicalScoreCalls: 0, canonicalCacheHits: 0,", `canonicalScoreCalls: 0, canonicalCacheHits: 0,
      heuristicLeaves: 0, nonterminalEvaluation: "multiplayer-heuristic-value-v2", terminalEvaluation: "native-territory-v2",
      heuristicSourceSha256: "${pinned["../multiplayer-heuristic-value-v2.mjs"]}",
      heuristicWeights: { nodes: 15 / 43, coverage: 8 / 43, reach: 20 / 43, temperature: 0.12 },`);
// No candidate traversal/sort or canonical scorer edits are permitted here.
assert.equal(candidate.slice(candidate.indexOf("    const canonicalCache"), candidate.indexOf("    const leaf")),
  oracle.slice(oracle.indexOf("    const canonicalCache"), oracle.indexOf("    const leaf")));
assert.equal(candidate.slice(candidate.indexOf("    let fallback =")), oracle.slice(oracle.indexOf("    let fallback =")));
const adapter = `// Isolated NEW ALGORITHM experiment. Not a production difficulty/model route.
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
`;
const outputs = {
  "./MultiplayerHardHeuristicOracle.generated.mjs": oracle,
  "./MultiplayerHardHeuristicRollout.generated.mjs": candidate,
  "./MultiplayerHardHeuristicValue.generated.mjs": sources["../multiplayer-heuristic-value-v2.mjs"],
  "./MultiplayerHardHeuristicRuntime.generated.mjs": adapter,
};
for (const [name, text] of Object.entries(outputs)) await writeFrozen(name, text);
const sourceHashes = { ...pinned };
for (const name of ["AIStateProtocol.js", "ResearchAI.js", "MultiplayerModel.js", "ThreePlayerRuntime.js", "ThreePlayerModels.js",
  "ThreePlayerAI.js", "ThreePlayerSearchAI.js", "ThreePlayerSearchOptions.js", "HexPlayerAI.js",
  "assets/research-ai/three-player-search-v4-round12.json", "assets/research-ai/three-player-policy-v1.json", "assets/research-ai/hex-player-policy-v1.json"]) {
  const path = "../../web前端/" + name; sourceHashes[path] = sha(await readFile(new URL(path, import.meta.url)));
}
for (const name of ["./prepare-hard-heuristic-anytime-v1.mjs", "./verify-hard-heuristic-anytime-v1.mjs"])
  sourceHashes[name] = sha(await readFile(new URL(name, import.meta.url)));
for (const [name, text] of Object.entries(outputs)) sourceHashes[name] = sha(text);
const manifest = { schema: "lifeline-hard-heuristic-anytime-experiment-v1", status: "STATIC_PREPARED_NOT_RUN",
  sourceHashes, algorithmChange: true, productionEdited: false, teacherQualificationStatus: "WAITING_NOT_ESTABLISHED",
  options: { timeMs: 650, rolloutPlies: [12,24], responsePolicies: "unchanged-single-medium", legalRoots: "all-native-legal-placements-plus-existing-PASS",
    rootOrdering: "byte-identical", executionOrdering: "existing-anytime-incumbent-first-then-original-order", candidateCap: null },
  scope: "Native 3–6 players only; helper-v2 nonterminal preference, exact natural-terminal scoring; existing completed-comparison publication",
  limits: ["New algorithm, not equivalent pruning or a strength-preserving acceleration", "Prepared verification is unexecuted; no timing, strength, qualification or integration PASS"] };
await writeFrozen("./hard-heuristic-anytime-v1.manifest.json", JSON.stringify(manifest, null, 2) + "\n");
console.log(JSON.stringify({ status: manifest.status, generatedFiles: Object.keys(outputs), sourceHashes }));
