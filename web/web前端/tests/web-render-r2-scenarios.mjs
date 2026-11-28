import { renderScenarios as originalScenarios } from "./web-render-cache-scenarios.mjs";

export function renderScenarios(source) {
  const cases = originalScenarios(source);
  const snapshot = structuredClone(source);
  delete snapshot.initialPositions;
  snapshot.lastAction = { type: "move", player: "BLACK", point: [1, 0] };
  cases.push({ name: "no-starting-rings-current-path", snapshot: structuredClone(snapshot) });
  // Remove complete node groups in reverse draw order. The last nonempty group
  // changes, but must continue to supply exactly the original currentPath.
  for (const state of [11, 9, 7, 5, 3, 1]) {
    snapshot.boardMatrix = snapshot.boardMatrix.map(row => row.map(value => value === state ? 0 : value));
    cases.push({ name: `node-group-${state}-removed`, snapshot: structuredClone(snapshot) });
  }
  snapshot.legalMoves = [];
  cases.push({ name: "no-nodes-or-legal-path-fallback", snapshot: structuredClone(snapshot) });
  snapshot.edges = {};
  snapshot.territories = {};
  cases.push({ name: "empty-legacy-current-path", snapshot: structuredClone(snapshot) });
  return cases;
}
