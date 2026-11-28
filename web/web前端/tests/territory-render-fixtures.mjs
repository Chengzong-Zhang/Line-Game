import GameEngine from "../GameEngine.js?v=20261021-boardshapes1";
import { TERRITORY_V2_HOT_PATH_FIXTURES } from "./territory-v2-fixtures.mjs";

export const RENDER_CASES = [
  { name: "triangle-15-two", gridSize: 15, playerCount: 2, fixture: "two-player-15-midgame" },
  { name: "triangle-15-three", gridSize: 15, playerCount: 3, fixture: "three-player-15-midgame" },
  { name: "hexagon-9-four", gridSize: 9, playerCount: 4, plies: 48 },
  { name: "hexagon-9-five", gridSize: 9, playerCount: 5, plies: 60 },
  { name: "hexagon-9-six", gridSize: 9, playerCount: 6, plies: 72 },
  { name: "hexagon-15-six", gridSize: 15, playerCount: 6, plies: 72 },
];

export function makeRenderFixture(spec) {
  const engine = new GameEngine({ ...spec, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
  let seed = 0x51a7;
  const actions = [];
  const fixture = TERRITORY_V2_HOT_PATH_FIXTURES.find(item => item.name === spec.fixture);
  if (fixture) {
    for (const point of fixture.moves) {
      const result = engine.playMove(point);
      if (!result.success) throw new Error(`Fixture ${spec.name}: ${result.reason}`);
      actions.push(point);
    }
  } else {
    for (let i = 0; i < spec.plies && !engine.gameOver; i += 1) {
      const root = engine.initialPositions[engine.currentPlayer];
      const distance = point => Math.max(Math.abs(point[0] - root[0]), Math.abs(point[1] - root[1]),
        Math.abs(point[0] + point[1] - root[0] - root[1]));
      const moves = engine.getLegalMoves().sort((a, b) => distance(a.point) - distance(b.point));
      if (!moves.length) { engine.skipTurn(); actions.push(null); continue; }
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const point = moves[seed % Math.min(8, moves.length)].point;
      const result = engine.playMove(point);
      if (!result.success) throw new Error(`Fixture ${spec.name}: ${result.reason}`);
      actions.push(point);
    }
  }
  return { engine, actions };
}
