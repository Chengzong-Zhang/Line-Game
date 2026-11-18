import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {GameEngine} from '../GameEngine.js';
import {serializeEngineState} from '../AIStateProtocol.js';
import {searchNativePolicyValue} from '../../tools/native-policy-value-search-v1.mjs';
const hash=e=>createHash('sha256').update(JSON.stringify(serializeEngineState(e))).digest('hex');
const settings={gridSize:5,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',rootMode:'classic',
 rootRulesVersion:'root-v1',protectionRule:'duel-first-unprotected-v1',startPlayer:'BLACK',deferTerritoryUpdates:true};
const clone=e=>{const copy=new GameEngine(settings);copy._restoreReplayState(e._captureReplayState());copy._isReplayingBatch=true;
 assert.equal(hash(copy),hash(e));return copy;};
const root=new GameEngine(settings),sourceHash=hash(root),sourceState=serializeEngineState(root);
// Construct a real native two-ply branch; keep only nonterminal continuations
// which return control to BLACK so their value convention is unambiguous.
let chosen=null;
for(const first of root.getLegalMoves()){
 const white=clone(root);assert.equal(white.playMove(first.point).success,true);
 if(white.gameOver||white.currentPlayer!=='WHITE')continue;
 const continuations=[];
 for(const second of white.getLegalMoves()){
  const leaf=clone(white);assert.equal(leaf.playMove(second.point).success,true);
  if(!leaf.gameOver&&leaf.currentPlayer==='BLACK')continuations.push({point:second.point,hash:hash(leaf)});
  if(continuations.length===2)break;
 }
 if(continuations.length===2){chosen={first:first.point,whiteHash:hash(white),continuations};break;}
}
assert.ok(chosen,'Expected a two-action opponent choice in g5 fixture');
const [a,b]=chosen.continuations,leafCalls=[];
const evaluate=e=>{
 const identity=hash(e),n=e.validPositions.length,mask=Array(n+1).fill(false);
 for(const move of e.getLegalMoves())mask[e._keyToIdx.get(move.point.join(','))]=true;mask[n]=true;
 const probabilities=Array(n+1).fill(0);let value=0;
 if(identity===sourceHash)probabilities[e._keyToIdx.get(chosen.first.join(','))]=1;
 else if(identity===chosen.whiteHash){
  probabilities[e._keyToIdx.get(a.point.join(','))]=.5;
  probabilities[e._keyToIdx.get(b.point.join(','))]=.5;
 }else{
  assert.ok(identity===a.hash||identity===b.hash,'Unexpected leaf history');leafCalls.push(identity);
  value=identity===a.hash?1:-1;
  const count=mask.filter(Boolean).length;mask.forEach((legal,i)=>{if(legal)probabilities[i]=1/count;});
 }
 return {actor:e.currentPlayer,state_sha256:identity,legal_mask:mask,probabilities,value,source:'NETWORK_PREDICTION'};
};
const result=searchNativePolicyValue(root,evaluate,{testOnly:true,maxSimulations:4,maxNodes:8,maxDepth:2,
 timeMs:60000,proofTimeMs:0,cPuct:100,priorMix:0,clock:()=>0});
// Simulation 1 expands WHITE with value 0, then WHITE tries a(+1 to BLACK),
// b(-1 to BLACK), and must revisit b. Maximizing the root's Q at WHITE picks a.
assert.deepEqual(leafCalls,[a.hash,b.hash,b.hash]);
assert.equal(result.budget.simulations,4);
const edge=result.roots.find(row=>row.index===root._keyToIdx.get(chosen.first.join(',')));
assert.equal(edge.visits,4);assert.equal(edge.valueSum,-1);
assert.equal(edge.network_leaves,4);assert.equal(edge.terminal_leaves,0);
assert.equal(result.policy_mask,false);assert.equal(result.policy_target,null);
assert.equal(hash(root),sourceHash);assert.deepEqual(serializeEngineState(root),sourceState);
console.log(JSON.stringify({status:'PASS_NATIVE_PV_OPPONENT_NODE_SELECTION',
 simulations:4,opponent_leaf_root_values:[1,-1,-1],
 scope:'Constructed g5 two-ply branch with controlled predictions; not independent rules, calibrated network or strength'}));
