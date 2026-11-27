export function renderScenarios(source) {
  const clone = value => JSON.parse(JSON.stringify(value));
  const snapshot = clone(source);
  const cases = [];
  const add = name => cases.push({ name, snapshot: clone(snapshot) });
  snapshot.territoryPending = true;
  snapshot.renderTerritories = {};
  add("pending-empty");
  for (const [player, territory] of Object.entries(snapshot.territories)) {
    snapshot.renderTerritories[player] = territory;
    add(`preview-${player}`);
  }
  snapshot.territoryPending = false;
  add("settled");
  add("cloned-identical");
  snapshot.lastAction = { type: "move", player: "BLACK", point: [1, 0] };
  snapshot.inspectionOverlay = { addedEdges: [{ player: "BLACK", edge: "0,0|1,0" }], removedEdges: [{ player: "WHITE", edge: "1,0|2,0" }], changedPoints: [[1, 0]] };
  add("inspection");
  snapshot.inspectionOverlay.tutorial = true;
  add("tutorial");
  snapshot.legalMoves = [{ point: [1, 0] }, [2, 0], null, { point: [1] }];
  add("same-revision-legal");
  snapshot.boardMatrix[0][1] = 1;
  snapshot.edges = { ...snapshot.edges, BLACK: ["0,0|1,0"] };
  add("same-revision-board-edge");
  // Explicit overlap preserves player order and repeated alpha composition.
  const polygon = [[0, 0], [3, 0], [0, 3]];
  snapshot.territories.BLACK = { area: 9, displayArea: 9, polygon };
  snapshot.territories.WHITE = { area: 9, displayArea: 9, polygon };
  add("overlapping-transparency");
  snapshot.territoryPending = true;
  snapshot.renderTerritories = { BLACK: snapshot.territories.BLACK };
  add("remove-other-previews");
  snapshot.renderTerritories = null;
  add("new-pending-empty");
  delete snapshot.edges;
  add("legacy-inferred-lines");
  return cases;
}
