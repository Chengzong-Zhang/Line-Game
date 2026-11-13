export const CURRENT_REPLAY_CONNECTION_RULES = "all-player-crawl-v2";
export const LEGACY_REPLAY_CONNECTION_RULES = "actor-only-crawl-v1";

// The historical Web engine rebuilt only the acting player's connections
// after a cut. This adapter is used on isolated historical validation
// candidates and on read-only review engines after full-chain verification.
export function applyReplayConnectionRules(engine, version) {
  if (version == null || version === CURRENT_REPLAY_CONNECTION_RULES) return engine;
  if (version !== LEGACY_REPLAY_CONNECTION_RULES || engine.isTopologyBoard) {
    throw new Error("Unsupported replay connection rules.");
  }
  if (engine.replayConnectionRulesVersion === version) return engine;
  const crawl = engine._connectAllCrawl;
  if (typeof crawl !== "function") throw new Error("Replay connection adapter requires the coordinate engine.");
  engine._connectAllCrawl = function (player, ...args) {
    if (player === this.currentPlayer) return crawl.call(this, player, ...args);
  };
  Object.defineProperty(engine, "replayConnectionRulesVersion", { value: version });
  return engine;
}
