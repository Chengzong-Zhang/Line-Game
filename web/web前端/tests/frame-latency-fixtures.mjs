import { TERRITORY_V2_HOT_PATH_FIXTURES } from "./territory-v2-fixtures.mjs";

export const FRAME_CASES = [
  { name: "triangle-15-two", gridSize: 15, playerCount: 2, fixture: "two-player-15-midgame" },
  { name: "triangle-15-three", gridSize: 15, playerCount: 3, fixture: "three-player-15-midgame" },
  { name: "hexagon-9-six", gridSize: 9, playerCount: 6, plies: 72 },
  { name: "hexagon-15-six", gridSize: 15, playerCount: 6, plies: 72 },
];

export function makeFrameFixture(Engine, spec, actions = []) {
  const engine = new Engine({ ...spec, rulesVersion: spec.rulesVersion ?? "territory-v2", deferTerritoryUpdates: true });
  const fixture = TERRITORY_V2_HOT_PATH_FIXTURES.find(item => item.name === spec.fixture);
  let seed = 0x51a7;
  // Setup only: never spend time constructing unused UI snapshots.
  engine._isReplayingBatch = true;
  try {
    if (fixture) {
      for (const point of fixture.moves) {
        if (!engine.playMove(point).success) throw new Error(`Invalid fixture ${spec.name}`);
        actions.push({ type: "player_move", point: [...point] });
      }
    } else {
      for (let i = 0; i < spec.plies && !engine.gameOver; i++) {
        const root = engine.initialPositions[engine.currentPlayer];
        const distance = p => Math.max(Math.abs(p[0] - root[0]), Math.abs(p[1] - root[1]),
          Math.abs(p[0] + p[1] - root[0] - root[1]));
        const moves = engine.getLegalMoves().sort((a, b) => distance(a.point) - distance(b.point));
        if (!moves.length) { engine.skipTurn(); actions.push({ type: "player_skip" }); continue; }
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const point = moves[seed % Math.min(8, moves.length)].point;
        if (!engine.playMove(point).success) {
          throw new Error(`Invalid generated fixture ${spec.name}`);
        }
        actions.push({ type: "player_move", point: [...point] });
      }
    }
  } finally { engine._isReplayingBatch = false; }
  return engine;
}

export const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

// Isolate each change against the frozen engine, with no production flags.
export function applyFrameMethod(engine, Current, method) {
  const methods = {
    "snapshot-cache": ["getSnapshot", "_getSnapshotLegalMoves"],
    "local-neighbors": ["_checkThreePointLimitation", "_isInProtectionZone"],
    "probe-undo": ["_setState", "_evaluateMove"],
    "scan-reuse": ["_evaluateMove", "_setState", "_addNode", "getLegalMoves", "_hasValidMoves", "_getStateHashOrder"],
    "geometry-reuse": ["_getCrawlRays", "_connectAllCrawl", "canConnectWithBlocking", "_getStateHashOrder", "_computeStateHash"],
  }[method] ?? [];
  for (const name of methods) engine[name] = Current.prototype[name];
  return engine;
}
