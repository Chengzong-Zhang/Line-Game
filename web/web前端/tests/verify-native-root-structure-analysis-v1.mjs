import assert from 'node:assert/strict';
import {GameEngine, PointState} from '../GameEngine.js';
import {serializeEngineState} from '../AIStateProtocol.js';
import {analyzeRootStructure, StructureAnalysisBudgetError} from '../../tools/native-root-structure-analysis-v1.mjs';

// Construct explicit positions on a real engine. These fixtures test graph
// behavior, not reachability of every artificial position by legal play.
function fixture(edges, roots=[[0,0]], extraNodes=[]) {
 const e=new GameEngine({gridSize:7,playerCount:2,rulesVersion:'territory-v3',deferTerritoryUpdates:true});
 for(const p of e.validPositions)e._setState(p,PointState.EMPTY);
 e.roots.BLACK=roots.map(p=>[...p]);e.roots.WHITE=[[6,0]];
 for(const p of [...roots,...extraNodes,[6,0]])e._setState(p,p[0]===6&&p[1]===0?PointState.WHITE_NODE:PointState.BLACK_NODE);
 for(const [a,b] of edges){
  for(const p of [a,b])e._setState(p,PointState.BLACK_NODE);
  for(const p of e.getLinePoints(a,b))if(e._getState(p)===PointState.EMPTY)e._setState(p,PointState.BLACK_LINE);
  e.edges.BLACK.add(e._edgeKey(a,b));
 }
 return e;
}
const point=(r,p)=>r.players.BLACK.pointFailures.find(x=>x.point===p);
const edge=(r,e,a,b)=>r.players.BLACK.edgeFailures.find(x=>x.id===e._edgeKey(a,b));
const A=[0,0],B=[0,2],C=[2,2];
const chain=fixture([[A,B],[B,C]], [A], [[4,1]]);
chain.historyHashes.add('fixture-history');
const before=serializeEngineState(chain), beforeRoots=JSON.stringify(chain.roots), beforeEdges=[...chain.edges.BLACK], ownKeys=Reflect.ownKeys(chain);
let r=analyzeRootStructure(chain);
assert.deepEqual(serializeEngineState(chain),before);assert.equal(JSON.stringify(chain.roots),beforeRoots);assert.deepEqual([...chain.edges.BLACK],beforeEdges);assert.deepEqual(Reflect.ownKeys(chain),ownKeys);
assert.deepEqual(r.players.BLACK.alreadyDisconnectedNodes,['4,1']);
assert.deepEqual(edge(r,chain,A,B).disconnectedNodes,['0,2','2,2']);
assert.equal(point(r,'0,1').disconnectedNodeCount,2);
assert.equal(point(r,'0,2').isRootArticulation,true);assert.deepEqual(point(r,'0,2').disconnectedNodes,['2,2']);
assert.equal(point(r,'0,2').legality,'not-evaluated');assert.equal(r.players.WHITE.nodes.length,1);
assert.equal(edge(r,chain,A,B).alternateEndpointPath,false);
// Compare the same hypothetical line occupation to the engine's cleanup BFS
// on a separate fixture; this is not a claim that the move is legal.
const cut=fixture([[A,B],[B,C]]);cut._setState([0,1],PointState.WHITE_NODE);
const survives=cut._getOpponentConnectedPieces('BLACK');
assert.equal(survives.has('0,0'),true);assert.equal(survives.has('0,2'),false);assert.equal(survives.has('2,2'),false);
const multi=fixture([[A,B],[B,C]],[A,C]);r=analyzeRootStructure(multi);
assert.equal(edge(r,multi,A,B).disconnectedNodeCount,0);assert.equal(edge(r,multi,A,B).alternateEndpointPath,false);
assert.equal(point(r,'0,2').disconnectedNodeCount,0);
const D=[2,0];const loop=fixture([[A,B],[B,C],[C,D],[D,A]]);r=analyzeRootStructure(loop);
for(const v of r.players.BLACK.edgeFailures){assert.equal(v.isRootBridge,false);assert.equal(v.alternateEndpointPath,true);}
assert.equal(point(r,'0,2').isRootArticulation,false);
// Distinct endpoint paths form a cycle, but two graph edges share one physical
// LINE point. Removing that point removes both edges and breaks the cycle.
const U=[0,2],V=[4,2],W=[2,0],X=[2,4];
const shared=fixture([[U,V],[V,X],[X,W],[W,U]],[U]);r=analyzeRootStructure(shared);
assert.equal(edge(r,shared,U,V).isRootBridge,false);assert.equal(edge(r,shared,X,W).isRootBridge,false);
assert.equal(edge(r,shared,U,V).alternateEndpointPath,true);
assert.equal(point(r,'2,2').kind,'line');assert.equal(point(r,'2,2').removedPathIds.length,2);
assert.deepEqual(point(r,'2,2').disconnectedNodes,['2,4','4,2']);
// An opposing cell makes the explicit edge broken; the analyzer does not
// call cleanup or treat geometric proximity as an explicit connection.
const broken=fixture([[A,B],[B,C]]);broken._setState([0,1],PointState.WHITE_NODE);
const brokenBefore=serializeEngineState(broken);r=analyzeRootStructure(broken);
assert.deepEqual(r.players.BLACK.brokenPathIds,[broken._edgeKey(A,B)]);assert.deepEqual(r.players.BLACK.rootConnectedNodes,['0,0']);
assert.deepEqual(serializeEngineState(broken),brokenBefore);
assert.throws(()=>analyzeRootStructure(chain,{maxOperations:0}),e=>e instanceof StructureAnalysisBudgetError && e.reason==='operation-budget');
assert.throws(()=>analyzeRootStructure(chain,{shouldCancel:()=>true}),e=>e instanceof StructureAnalysisBudgetError && e.reason==='cancelled');
// Cancel once while scanning cells and once between constructing first and
// second path; both paths leave the entire rule state and roots unchanged.
let polls=0;const cancelBefore=serializeEngineState(chain),cancelRoots=JSON.stringify(chain.roots);
assert.throws(()=>analyzeRootStructure(chain,{shouldCancel:()=>++polls===3}),e=>e instanceof StructureAnalysisBudgetError && e.reason==='cancelled');
assert.deepEqual(serializeEngineState(chain),cancelBefore);assert.equal(JSON.stringify(chain.roots),cancelRoots);
let pathCalls=0;const originalLinePoints=chain.getLinePoints;
chain.getLinePoints=function(...args){pathCalls++;return originalLinePoints.apply(this,args);};
polls=0;
try {
 assert.throws(()=>analyzeRootStructure(chain,{shouldCancel:()=>++polls===chain.validPositions.length+3}),e=>e instanceof StructureAnalysisBudgetError && e.reason==='cancelled');
 assert.equal(pathCalls,1);assert.deepEqual(serializeEngineState(chain),cancelBefore);assert.equal(JSON.stringify(chain.roots),cancelRoots);
} finally {delete chain.getLinePoints;}
assert.throws(()=>analyzeRootStructure({isTopologyBoard:true,activePlayers:[],_getPlayerNodes(){},_getState(){}}),/Topology engines are not yet verified/);
const legal=new GameEngine({gridSize:5,playerCount:2,rulesVersion:'territory-v3',deferTerritoryUpdates:true});
for(const p of [[2,0],[3,1],[0,1],[0,4]])assert.equal(legal.playMove(p).success,true);
assert.equal(legal.skipTurn().success,true);const passBefore=serializeEngineState(legal);analyzeRootStructure(legal);assert.deepEqual(serializeEngineState(legal),passBefore);
console.log('PASS: rooted graph, failures, alternate paths, multi-root, broken paths, pass, immutability and budgets');
