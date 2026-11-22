// Read-only graph diagnostics; no move legality, minimax, or capture claim.
export const ROOT_STRUCTURE_ANALYSIS_VERSION = 'native-root-structure-analysis-v1';
export class StructureAnalysisBudgetError extends Error {
  constructor(reason) { super(`Root structure analysis stopped: ${reason}`); this.name = 'StructureAnalysisBudgetError'; this.reason = reason; }
}
const key = p => Array.isArray(p) ? `${p[0]},${p[1]}` : String(p);
const sorted = xs => [...xs].sort();

/** Analyze every active seat from an actual engine. No engine mutation or partial result on budget exhaustion.
 * maxOperations counts cooperative work units, not a hard time or CPU limit.
 * shouldCancel is polled at each unit; an individual engine method cannot be interrupted.
 * Legacy coordinate engines only; topology engines are rejected pending independent path tests.
 * A point failure deletes every explicit path containing that point. A path failure deletes only that path.
 * Disconnected node counts exclude the directly removed node; all failures are hypothetical, not legal moves.
 */
export function analyzeRootStructure(engine, { maxOperations = 1000000, shouldCancel = () => false } = {}) {
  if (!Number.isSafeInteger(maxOperations) || maxOperations < 0 || typeof shouldCancel !== 'function') throw new TypeError('Invalid analysis budget');
  if (!engine || !Array.isArray(engine.activePlayers) || typeof engine._getPlayerNodes !== 'function' || typeof engine._getState !== 'function') throw new TypeError('Expected a complete live engine');
  if (engine.isTopologyBoard || engine.topologyPaths) throw new TypeError('Topology engines are not yet verified');
  let operations = 0;
  const spend = () => { if (shouldCancel()) throw new StructureAnalysisBudgetError('cancelled'); if (++operations > maxOperations) throw new StructureAnalysisBudgetError('operation-budget'); };
  const result = {};
  for (const player of engine.activePlayers) {
    spend();
    const states = engine._getPlayerStates(player);
    if (!Array.isArray(engine.validPositions)) throw new TypeError('Missing valid positions');
    const nodes = new Set();
    for (const position of engine.validPositions) { spend(); if (engine._getState(position) === states.node) nodes.add(key(position)); }
    const rawRoots = engine.roots?.[player] ?? engine.initialRoots?.[player];
    if (!Array.isArray(rawRoots)) throw new TypeError('Missing current roots');
    const roots = new Set(rawRoots.map(key).filter(x => nodes.has(x)));
    const rawPaths = [];
    for (const id of engine._getEdges(player)) {
        spend();
        if (typeof id !== 'string' || id.split('|').length !== 2) throw new TypeError('Invalid logical edge');
        const [a,b] = id.split('|'); const parse = x => { const p=x.split(',').map(Number); if(p.length!==2 || !p.every(Number.isInteger)) throw new TypeError('Invalid edge point'); return p; };
        const from=parse(a), to=parse(b); rawPaths.push({id, from, to, vertices:engine.getLinePoints(from,to)});
    }
    const paths=[], broken=[];
    for (const p of rawPaths) {
      spend(); const from=key(p.from), to=key(p.to);
      if (!Array.isArray(p.vertices) || p.vertices.length < 2) { broken.push(p.id); continue; }
      const vertices=p.vertices.map(key);
      if (!((vertices[0]===from && vertices.at(-1)===to) || (vertices[0]===to && vertices.at(-1)===from))) { broken.push(p.id); continue; }
      let intact=nodes.has(from) && nodes.has(to) && from!==to;
      for (const v of p.vertices) { spend(); const s=engine._getState(v); if(s!==states.node && s!==states.line) intact=false; }
      if (!intact) { broken.push(p.id); continue; }
      paths.push({id:p.id, from, to, vertices});
    }
    const adj=new Map([...nodes].map(n=>[n,[]]));
    for (const p of paths) { spend(); adj.get(p.from).push(p); adj.get(p.to).push(p); }
    function reachable(start, removedNode=null, removedPaths=new Set()) {
      const found=new Set(), queue=[];
      for (const n of start) if (n!==removedNode && nodes.has(n) && !found.has(n)) {found.add(n); queue.push(n);}
      for(let i=0;i<queue.length;i++) for(const p of adj.get(queue[i]) ?? []) {
        spend(); if(removedPaths.has(p.id)) continue;
        const next=p.from===queue[i]?p.to:p.from;
        if(next!==removedNode && !found.has(next)) {found.add(next); queue.push(next);}
      }
      return found;
    }
    const base=reachable(roots);
    const loss = (reach, removedNode=null) => sorted([...base].filter(n=>n!==removedNode && !reach.has(n)));
    const edgeFailures=[];
    for(const p of paths) {
      spend(); const removed=new Set([p.id]); const after=reachable(roots,null,removed); const lost=loss(after);
      const alternate=reachable([p.from],null,removed).has(p.to);
      edgeFailures.push({id:p.id, from:p.from, to:p.to, vertices:[...p.vertices], disconnectedNodes:lost,
        disconnectedNodeCount:lost.length, isRootBridge:lost.length>0, alternateEndpointPath:alternate});
    }
    const pointToPaths=new Map();
    for(const p of paths) for(const v of new Set(p.vertices)) {spend(); if(!pointToPaths.has(v))pointToPaths.set(v,new Set());pointToPaths.get(v).add(p.id);}
    for(const n of nodes) if(!pointToPaths.has(n))pointToPaths.set(n,new Set());
    const pointFailures=[];
    for(const [point,removed] of pointToPaths) {
      spend(); const isNode=nodes.has(point); const after=reachable(roots,isNode?point:null,removed); const lost=loss(after,isNode?point:null);
      pointFailures.push({point,kind:isNode?'node':'line',isRoot:roots.has(point),removedPathIds:sorted(removed),
        disconnectedNodes:lost,disconnectedNodeCount:lost.length,isRootArticulation:isNode && lost.length>0,
        legality:'not-evaluated'});
    }
    result[player]={roots:sorted(roots),nodes:sorted(nodes),rootConnectedNodes:sorted(base),alreadyDisconnectedNodes:sorted([...nodes].filter(n=>!base.has(n))),
      intactPaths:paths,brokenPathIds:sorted(broken),edgeFailures,pointFailures};
  }
  return {version:ROOT_STRUCTURE_ANALYSIS_VERSION,kind:'hypothetical-topology-only',operations,players:result};
}
