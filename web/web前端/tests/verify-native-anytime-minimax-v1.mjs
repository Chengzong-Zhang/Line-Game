import assert from 'node:assert/strict';
import {GameEngine} from '../GameEngine.js';
import {serializeEngineState} from '../AIStateProtocol.js';
import {MinimaxAI, saveState} from '../AIEngine.js';
import {nativeAnytimeMinimax,runAnytimeIterations} from '../../tools/native-anytime-minimax-v1.mjs';

let now=0, calls=[];
const run=runAnytimeIterations({requestedDepth:4,deadline:100,clock:()=>now,runIteration:({depth,deadline,clock})=>{
 calls.push([depth,deadline,clock()]);now+=10;
 return {moves:[{point:[depth,0],score:depth}],stats:{partial:depth===3,completedDepth:depth===3?0:depth,evaluatedRoots:depth}};
}});
assert.deepEqual(calls.map(x=>x[0]),[1,2,3]);assert.equal(run.completedDepth,2);assert.deepEqual(run.moves[0].point,[2,0]);
assert.equal(run.returnedCompleteIteration,true);assert.equal(run.partial,true);assert.equal(run.stopReason,'incomplete');
assert.deepEqual(run.iterations.map(x=>x.complete),[true,true,false]);
assert(!JSON.stringify(run).includes('"point":[3,0]'));
now=0;const expired=runAnytimeIterations({requestedDepth:2,deadline:0,clock:()=>now,runIteration:()=>{throw Error('must not run');}});
assert.deepEqual(expired.moves,[]);assert.equal(expired.returnedCompleteIteration,false);assert.equal(expired.stopReason,'deadline');
let cancelled=false;now=0;
const cancel=runAnytimeIterations({requestedDepth:2,deadline:100,clock:()=>now,shouldCancel:()=>cancelled,runIteration:({depth,clock})=>{
 if(depth===2){cancelled=true;assert.equal(clock(),Infinity);}
 return {moves:[{point:[depth,0]}],stats:{partial:false,completedDepth:depth}};
}});
assert.equal(cancel.stopReason,'cancelled');assert.equal(cancel.completedDepth,1);assert.deepEqual(cancel.moves[0].point,[1,0]);
assert.throws(()=>runAnytimeIterations({requestedDepth:1,deadline:10,clock:()=>0,runIteration:()=>{throw Error('fixture exception');}}),/fixture exception/);
assert.throws(()=>runAnytimeIterations({requestedDepth:1,deadline:10,clock:()=>NaN,runIteration:()=>{}}),/Invalid\/nonmonotonic clock/);
let ticks=0;assert.throws(()=>runAnytimeIterations({requestedDepth:1,deadline:10,clock:()=>ticks++===0?1:0,runIteration:()=>{}}),/Invalid\/nonmonotonic clock/);
now=0;const timed=runAnytimeIterations({requestedDepth:2,deadline:10,clock:()=>now,runIteration:({depth})=>{
 now=depth===1?1:10;return {moves:[{point:[depth,0]}],stats:{partial:false,completedDepth:depth}};
}});
assert.equal(timed.stopReason,'deadline');assert.equal(timed.completedDepth,1);assert.deepEqual(timed.moves[0].point,[1,0]);

const settings={gridSize:5,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',deferTerritoryUpdates:true};
const e=new GameEngine(settings);for(const p of [[1,0],[0,4],[1,2],[3,0]])assert.equal(e.playMove(p).success,true);
const snap=serializeEngineState(e),cache=saveState(e),ownKeys=Reflect.ownKeys(e),actor=e.currentPlayer;
// This action forces an automatic skip back to the same actor on a separate
// engine, as in the native leaf-transition regression.
const auto=new GameEngine(settings);for(const p of [[1,0],[0,4],[1,2],[3,0]])assert(auto.playMove(p).success);
assert(auto.playMove([2,2]).success);assert.equal(auto.currentPlayer,actor);assert.equal(auto.consecutiveSkips,1);
const result=nativeAnytimeMinimax(e,{requestedDepth:1,deadline:performance.now()+30000,topN:3});
assert.equal(result.completedDepth,1);assert.equal(result.returnedCompleteIteration,true);assert.equal(result.partial,false);
assert.equal(result.sourceActor,actor);assert.equal(result.candidateWindowRootActionsIncludingPass,result.selectedPlacementRoots+1);
assert.equal(result.iterations[0].evaluatedRoots,result.candidateWindowRootActionsIncludingPass);
assert.match(result.root_candidate_scope,/20 legal placements plus PASS/);
const baseline=new GameEngine(settings);for(const p of [[1,0],[0,4],[1,2],[3,0]])assert(baseline.playMove(p).success);
assert.deepEqual(result.moves,new MinimaxAI(1).searchAtDepth(baseline,baseline.currentPlayer,3));
assert.deepEqual(serializeEngineState(e),snap);assert.deepEqual(saveState(e),cache);assert.deepEqual(Reflect.ownKeys(e),ownKeys);
const pass=new GameEngine(settings);assert(pass.skipTurn().success);const passBefore=serializeEngineState(pass);
const passResult=nativeAnytimeMinimax(pass,{requestedDepth:1,deadline:performance.now()+30000,topN:2});
assert.equal(passResult.completedDepth,1);assert.equal(passResult.iterations[0].evaluatedRoots,passResult.candidateWindowRootActionsIncludingPass);
assert.deepEqual(serializeEngineState(pass),passBefore);
const noTime=nativeAnytimeMinimax(e,{requestedDepth:2,deadline:performance.now()-1});assert.equal(noTime.completedDepth,0);assert.deepEqual(noTime.moves,[]);
const noTimeCancel=nativeAnytimeMinimax(e,{requestedDepth:2,deadline:performance.now()+100,shouldCancel:()=>true});assert.equal(noTimeCancel.stopReason,'cancelled');
assert.deepEqual(serializeEngineState(e),snap);
const originalSearch=MinimaxAI.prototype.searchAtDepth;
try {
 MinimaxAI.prototype.searchAtDepth=function(){throw Error('synthetic isolated search failure');};
 assert.throws(()=>nativeAnytimeMinimax(e,{requestedDepth:1,deadline:performance.now()+30000}),/synthetic isolated search failure/);
 assert.deepEqual(serializeEngineState(e),snap);assert.deepEqual(saveState(e),cache);assert.deepEqual(Reflect.ownKeys(e),ownKeys);
} finally {MinimaxAI.prototype.searchAtDepth=originalSearch;}
assert.throws(()=>nativeAnytimeMinimax({...e,isTopologyBoard:true},{requestedDepth:1,deadline:100}),/Only nonterminal/);
assert.throws(()=>nativeAnytimeMinimax({...e,rootRulesVersion:'root-v2'},{requestedDepth:1,deadline:100}),/Only nonterminal/);
assert.throws(()=>nativeAnytimeMinimax({...e,playerCount:3},{requestedDepth:1,deadline:100}),/Only nonterminal/);
assert.throws(()=>nativeAnytimeMinimax(e,{requestedDepth:1,deadline:100,clock:()=>NaN}),/Invalid\/nonmonotonic clock/);
let nativeTicks=0;assert.throws(()=>nativeAnytimeMinimax(e,{requestedDepth:1,deadline:100,clock:()=>nativeTicks++===0?1:0}),/Invalid\/nonmonotonic clock/);
const incomplete=new GameEngine(settings);incomplete.historyHashes.clear();assert.throws(()=>nativeAnytimeMinimax(incomplete,{requestedDepth:1,deadline:100}),/Incomplete or invalid/);
const mismatch=new GameEngine(settings);mismatch.initialRoots={...mismatch.initialRoots,BLACK:[[1,0]]};
assert.throws(()=>nativeAnytimeMinimax(mismatch,{requestedDepth:1,deadline:performance.now()+30000}),/Isolated engine identity mismatch/);
// Observe the isolated clone at the actual search boundary without running a
// search. Exact serialized state and constructor identity flags must match.
const inputs=[new GameEngine(settings),
 new GameEngine({...settings,initialRoots:{BLACK:[[0,4]],WHITE:[[4,0]]}}),
 new GameEngine({...settings,initialPositions:{BLACK:[0,4],WHITE:[4,0]}})];
const previousSearch=MinimaxAI.prototype.searchAtDepth;
try {
 let expected;
 MinimaxAI.prototype.searchAtDepth=function(clone,player){
  assert.deepEqual(serializeEngineState(clone),expected.state);
  assert.equal(clone.hasCustomInitialPositions,expected.positions);assert.equal(clone.hasCustomInitialRoots,expected.roots);
  assert.equal(player,expected.state.currentPlayer);this.lastSearch={partial:false,completedDepth:this.depth,evaluatedRoots:1};return [{type:'pass',point:null,score:0}];
 };
 for(const source of inputs){
  const inputState=serializeEngineState(source),replay=source._captureReplayState(),keys=Reflect.ownKeys(source);
  expected={state:inputState,positions:source.hasCustomInitialPositions,roots:source.hasCustomInitialRoots};
  assert.equal(nativeAnytimeMinimax(source,{requestedDepth:1,deadline:performance.now()+30000}).completedDepth,1);
  assert.deepEqual(serializeEngineState(source),inputState);assert.deepEqual(source._captureReplayState(),replay);assert.deepEqual(Reflect.ownKeys(source),keys);
 }
} finally {MinimaxAI.prototype.searchAtDepth=previousSearch;}
console.log('PASS: atomic iterations, timeout, cancel, exception, classic native PASS/auto-skip and state isolation');
