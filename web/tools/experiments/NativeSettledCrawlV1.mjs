// A per-enumeration proof witness for redundant NON-ATTACK actor crawling.
// This is distinct from (and does not inherit) the rejected ray-dependency cache.
import { GameEngine } from '../../web前端/GameEngine.js';

export function withSettledNonattackCrawl(engine, callback, stats = {}) {
  const native = GameEngine.prototype, actor = engine.currentPlayer;
  for (const name of ['_addNode', '_connectAllCrawl', '_getCrawlRays', '_setState'])
    if (engine[name] !== native[name]) throw new Error(`Settled crawl requires native ${name}`);
  if (engine._moveProbeUndo) throw new Error('Settled crawl must begin outside a probe');
  const grid = engine.grid, revision = engine.positionRevision;
  const own = engine._getPlayerStates(actor).node;
  const opponents = engine._getOpponents(actor);
  const enemy = new Set(opponents.flatMap(p => Object.values(engine._getPlayerStates(p))));
  const attacks = new Set(opponents.map(p => engine._getPlayerStates(p).line));
  const edges = engine._getEdges(actor);
  let settled = true;
  // Precisely the native crawl's nearest-node edge condition. A missing edge
  // disables the shortcut for this entire enumeration; it is never repaired.
  outer: for (const node of engine._getPlayerNodes(actor))
    for (const ray of engine._getCrawlRays(node))
      for (const cell of ray) {
        const state = grid.get(cell.key);
        if (enemy.has(state)) break;
        if (state === own) {
          if (!edges.has(engine._edgeKey(node, cell.point))) { settled = false; break outer; }
          break;
        }
      }
  Object.assign(stats, { settled, skipped: 0, nativeCalls: 0, attacks: 0 });
  if (!settled) return callback();
  const addDescriptor = Object.getOwnPropertyDescriptor(engine, '_addNode');
  const crawlDescriptor = Object.getOwnPropertyDescriptor(engine, '_connectAllCrawl');
  let context = null;
  const guard = receiver => {
    if (receiver !== engine || engine.grid !== grid || engine.positionRevision !== revision
      || engine._setState !== native._setState || engine._getCrawlRays !== native._getCrawlRays)
      throw new Error('Settled crawl enumeration contract changed');
  };
  engine._addNode = function(point, sourceNodes = null) {
    guard(this);
    if (context) throw new Error('Nested native add is outside settled-crawl contract');
    // playMove itself remains untouched; only reversible native legality probes
    // can use the witness established at the beginning of this enumeration.
    const eligible = this._moveProbeUndo instanceof Map && this.currentPlayer === actor;
    const attack = attacks.has(this._getState(point));
    if (eligible && attack) stats.attacks++;
    context = { skip: eligible && !attack };
    try { return native._addNode.call(this, point, sourceNodes); }
    finally { context = null; }
  };
  engine._connectAllCrawl = function(player, knownNodes = null) {
    guard(this);
    if (context?.skip && player === actor) { stats.skipped++; return; }
    stats.nativeCalls++; return native._connectAllCrawl.call(this, player, knownNodes);
  };
  try { return callback(); }
  finally {
    if (addDescriptor) Object.defineProperty(engine, '_addNode', addDescriptor); else delete engine._addNode;
    if (crawlDescriptor) Object.defineProperty(engine, '_connectAllCrawl', crawlDescriptor); else delete engine._connectAllCrawl;
  }
}
