// Exact node enumeration during ONE native candidate enumeration, not a board
// transposition cache. Native _addNode can only add the acting candidate node;
// attacks can remove other nodes. Every indexed node is rechecked in live grid.
import { GameEngine } from '../../web前端/GameEngine.js';

export function installNativeProbeNodeIndex(engine, actor, currentProbe) {
  const original = engine._getPlayerNodes;
  if (original !== GameEngine.prototype._getPlayerNodes) return () => {};
  const descriptor = Object.getOwnPropertyDescriptor(engine, '_getPlayerNodes');
  const states = new Map(engine.activePlayers.map(p => [engine._getPlayerStates(p).node,p]));
  const nodeState = new Map(engine.activePlayers.map(p => [p,engine._getPlayerStates(p).node]));
  const roots = new Map(engine.activePlayers.map(p => [p,[]])), indices = new Map();
  for (let i=0;i<engine.validPositions.length;i++) {
    const point=engine.validPositions[i],key=`${point[0]},${point[1]}`,player=states.get(engine.grid.get(key));
    indices.set(key,i);
    if (player !== undefined) roots.get(player).push({point,key,index:i});
  }
  engine._getPlayerNodes = function(player) {
    const point=currentProbe();
    if(this!==engine||!point||!roots.has(player))return original.call(this,player);
    const expected=nodeState.get(player),nodes=roots.get(player).filter(entry=>this.grid.get(entry.key)===expected);
    if(player===actor) {
      const key=`${point[0]},${point[1]}`,index=indices.get(key);
      if(this.grid.get(key)===expected&&!nodes.some(entry=>entry.key===key)) {
        if(index===undefined)throw new Error('Probe added a node outside original geometry');
        let at=0;while(at<nodes.length&&nodes[at].index<index)at++;
        nodes.splice(at,0,{point,key,index});
      }
    }
    return nodes.map(entry=>[...entry.point]);
  };
  return () => {
    if(descriptor)Object.defineProperty(engine,'_getPlayerNodes',descriptor);
    else delete engine._getPlayerNodes;
  };
}
