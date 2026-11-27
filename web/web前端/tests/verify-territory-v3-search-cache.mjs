import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GameEngine } from "../GameEngine.js";
import { GameEngine as SearchGameEngine } from "../GameEngine.js?v=20261025-territory-render1";
import { saveState } from "../AIEngine.js";
import { HexSearchAI } from "../HexSearchAI.js";
import { HexFastSearchAI, evaluateHexFastLeafV5 } from "../HexFastSearchAI.js";

const v4 = JSON.parse(await readFile(
  new URL("../../tools/configs/hex-search-v4-candidate.json", import.meta.url), "utf8",
));
const v5 = JSON.parse(await readFile(
  new URL("../../tools/configs/hex-search-v5-candidate.json", import.meta.url), "utf8",
));

function game() {
  return new GameEngine({
    gridSize: 5,
    playerCount: 4,
    boardShape: "hexagon",
    rulesVersion: "territory-v3",
  });
}

// AIEngine snapshots own both levels of the v3 render-point arrays.
{
  const engine = game();
  const snapshot = saveState(engine);
  const before = structuredClone(engine.cachedTerritories.BLACK.renderPoints);
  snapshot.cachedTerritories.BLACK.renderPoints[0][0] += 100;
  snapshot.cachedTerritories.BLACK.renderPoints.push([1, 1]);
  assert.deepEqual(engine.cachedTerritories.BLACK.renderPoints, before);
}

const nativeUpdate = SearchGameEngine.prototype._updateTerritories;
let mutationCalls = 0;
SearchGameEngine.prototype._updateTerritories = function mutateSearchCacheOnly() {
  mutationCalls += 1;
  for (const territory of Object.values(this.cachedTerritories)) {
    if (territory.renderPoints?.length) territory.renderPoints[0][0] += 100;
  }
};

try {
  // HexSearchAI repeatedly restores one snapshot. A leaf mutation must not leak
  // into that snapshot or the finally-restored source state.
  const searchEngine = game();
  searchEngine._updateTerritories = () => {};
  const originalCache = searchEngine.cachedTerritories;
  const originalCacheValue = structuredClone(originalCache);
  const before = structuredClone(saveState(searchEngine));
  const forced = structuredClone(v4);
  forced.search.priorWindow = 1_000_000;
  forced.search.lowLegalThreshold = 631;
  new HexSearchAI(forced).getTopMoves(searchEngine, searchEngine.currentPlayer, 1);
  assert.ok(mutationCalls > 0, "HexSearchAI fixture must evaluate at least one exact leaf");
  assert.deepEqual(saveState(searchEngine), before);
  assert.deepEqual(originalCache, originalCacheValue);

  // HexFastSearchAI uses the same clone helper before exact terminal scoring.
  const terminal = game();
  for (const player of terminal.activePlayers.slice(0, -1)) {
    assert.equal(terminal.resignPlayer(player).success, true);
  }
  const terminalOriginalCache = terminal.cachedTerritories;
  const terminalOriginalValue = structuredClone(terminalOriginalCache);
  const callsBefore = mutationCalls;
  evaluateHexFastLeafV5(terminal, terminal.activePlayers.at(-1), v5.search);
  assert.ok(mutationCalls > callsBefore, "HexFastSearchAI fixture must refresh terminal area");
  assert.deepEqual(terminalOriginalCache, terminalOriginalValue);
} finally {
  SearchGameEngine.prototype._updateTerritories = nativeUpdate;
}

console.log("territory-v3 AI/search cache isolation: PASS");
