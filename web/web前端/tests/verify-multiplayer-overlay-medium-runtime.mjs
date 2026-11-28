import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { GameEngine } from "../GameEngine.js";
import { restoreState } from "../AIEngine.js";
import { deserializeEngineEdges, serializeEngineState } from "../AIStateProtocol.js";
import { createMediumRuntime } from "../MultiplayerRuntime.js";

const [rootArg, outputFile] = process.argv.slice(2);
assert.ok(rootArg && outputFile);
const root = resolve(rootArg), repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const inputs = {};
async function read(path) { const bytes = await readFile(path); inputs[path] = hash(bytes); return JSON.parse(bytes); }
const protocol = await read(resolve(root, "protocol.json")), manifest = await read(resolve(root, "manifest.json"));
const sources = ["MultiplayerRuntime.js", "MultiplayerModel.js", "MultiplayerRollout.js", "MultiplayerSearch.js", "GameEngine.js",
  "AIEngine.js", "AIStateProtocol.js", "ThreePlayerRuntime.js", "ThreePlayerModels.js", "ThreePlayerAI.js",
  "ThreePlayerSearchAI.js", "ThreePlayerSearchOptions.js", "HexPlayerAI.js"];
for (const name of sources) {
  const path = resolve(repo, "web/web前端", name);
  inputs[path] = hash(await readFile(path));
  const frozen = protocol.frozen[resolve(root, "runtime", name)];
  if (frozen) assert.equal(inputs[path], frozen, `Teacher/runtime source: ${name}`);
}
const fetchOriginal = globalThis.fetch;
globalThis.fetch = async input => {
  const url = input instanceof URL ? input : new URL(input);
  assert.equal(url.protocol, "file:");
  const path = fileURLToPath(url), bytes = await readFile(path);
  assert.ok(path.startsWith(resolve(repo, "web/web前端/assets") + "\\"));
  inputs[path] = hash(bytes);
  const filename = path.split(/[\\/]/).at(-1);
  assert.equal(inputs[path], protocol.frozen[resolve(root, "runtime", filename)]);
  return new Response(bytes);
};
const episodes = new Map(), routes = {}, fallbackRows = [];
let maxScoreError = 0;
try {
  for (const selection of protocol.selected) {
    if (!episodes.has(selection.path)) episodes.set(selection.path, await read(resolve(protocol.baseRoot, selection.path)));
    const sample = episodes.get(selection.path).samples[selection.index], s = sample.state;
    const label = await read(resolve(root, "labels", `${selection.id}.json`));
    const engine = new GameEngine({ gridSize: s.gridSize, playerCount: s.playerCount, boardShape: s.boardShape,
      startPlayer: s.startPlayer, initialPositions: s.initialPositions, rulesVersion: s.rulesVersion, deferTerritoryUpdates: true });
    restoreState(engine, { grid: new Map(s.gridEntries), edges: deserializeEngineEdges(s, engine.activePlayers),
      historyHashes: new Set(s.historyHashes), resignedPlayers: new Set(s.resignedPlayers ?? []),
      currentPlayer: s.currentPlayer, gameOver: s.gameOver, turnCount: s.turnCount,
      consecutiveSkips: s.consecutiveSkips, positionRevision: s.positionRevision ?? 0,
      cachedTerritories: engine.cachedTerritories });
    const before = JSON.stringify(serializeEngineState(engine)), runtime = await createMediumRuntime(engine);
    assert.equal(runtime.modelInfo.id, label.mediumId, `${selection.id}: actual routing identity`);
    routes[label.mediumId] = (routes[label.mediumId] ?? 0) + 1;
    if (label.teacherSource === "medium-fallback") {
      const moves = runtime.ai.getTopMoves(engine, engine.currentPlayer, engine.validPositions.length + 1);
      assert.equal(moves.length, label.rawScores.length);
      moves.forEach((move, i) => {
        assert.deepEqual(move.point, label.rawScores[i].point, `${selection.id}: rank ${i}`);
        maxScoreError = Math.max(maxScoreError, Math.abs(move.score - label.rawScores[i].score));
      });
      assert.ok(maxScoreError < 1e-12);
      fallbackRows.push({ id: selection.id, mediumId: label.mediumId, actions: moves.length });
    }
    assert.equal(JSON.stringify(serializeEngineState(engine)), before);
  }
} finally { globalThis.fetch = fetchOriginal; }
assert.equal(fallbackRows.length, 148);
for (const [path, digest] of Object.entries(inputs)) assert.equal(hash(await readFile(path)), digest, `Drift: ${path}`);
const report = { status: "PASS_MULTIPLAYER_OVERLAY_MEDIUM_RUNTIME", createdAt: new Date().toISOString(),
  manifestSha256: inputs[resolve(root, "manifest.json")], identity: manifest.identity,
  selections: protocol.selected.length, routingIdentitiesMatched: true, routes,
  allFallbackLabelsRecomputedFromActualRuntime: true, fallbackLabels: fallbackRows.length,
  maxScoreError, callerStatePreserved: true, fallbackRows, inputHashes: inputs,
  verifierSha256: hash(await readFile(fileURLToPath(import.meta.url))), command: [process.execPath, ...process.argv.slice(1)],
  limitations: ["Read-only local asset-backed runtime inference; no browser UI or strength claim.",
    "Only fallback labels have medium scores; completed rollout labels are covered by the separate overlay audit."] };
await writeFile(outputFile, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ status: report.status, routes, fallbackLabels: fallbackRows.length, maxScoreError, outputFile }));
