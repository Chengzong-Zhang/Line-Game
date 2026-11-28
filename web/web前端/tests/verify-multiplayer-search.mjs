import assert from "node:assert/strict";
import { GameEngine } from "../GameEngine.js";
import { fastTerritoryBFS, saveState } from "../AIEngine.js";
import { hexPlayerCandidates } from "../HexPlayerAI.js";
import { threePlayerCandidates } from "../ThreePlayerAI.js";
import { potentialMoves, isolatedSearchEngine, multiplayerMetrics, fastPolicyCandidates, MultiplayerMinimaxAI } from "../MultiplayerSearch.js";

let seed = 0x203624;
const random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0);
const rows = [];
for (const playerCount of [3,4,5,6]) {
  for (const gridSize of [5,9,15]) {
    const e = new GameEngine({ gridSize, playerCount, rulesVersion:"territory-v2" });
    e._isReplayingBatch = true;
    for (let ply=0;ply<18&&!e.gameOver;ply++) {
      const legal=e.getLegalMoves(), fast=isolatedSearchEngine(e);
      assert.deepEqual(fast.getLegalMoves(),legal);
      const potential = new Set(potentialMoves(e).map(p=>p.join(",")));
      for(const m of legal) assert(potential.has(m.point.join(",")));
      const metrics=multiplayerMetrics(e);
      for(const p of e.activePlayers) assert.equal(metrics[p].reach,fastTerritoryBFS(e,p));
      if(!legal.length) { e.skipTurn(); continue; }
      assert(e.playMove(legal[random()%legal.length].point).success);
    }
    if(e.gameOver) continue;
    const snapshot=saveState(e), t=performance.now();
    const original = playerCount===3 ? threePlayerCandidates(e) : hexPlayerCandidates(e);
    const oldMs=performance.now()-t, start=performance.now();
    assert.deepEqual(fastPolicyCandidates(e),original);
    const newMs=performance.now()-start;
    assert.deepEqual(saveState(e),snapshot);
    const ai=new MultiplayerMinimaxAI({timeMs:650,depth:4});
    const moves=ai.getTopMoves(e);
    assert(moves.length);
    assert(moves[0].type==="pass"||e._evaluateMove(moves[0].point).legal);
    assert.deepEqual(saveState(e),snapshot);
    rows.push({playerCount,gridSize,legal:original.length,oldMs,newMs,...ai.lastSearch});
  }
}
for(const count of [3,4,5,6]) {
  const e=new GameEngine({gridSize:5,playerCount:count,rulesVersion:"territory-v2"});
  const a=new MultiplayerMinimaxAI({depth:3,timeMs:10000,pruning:true,exactScores:true});
  const b=new MultiplayerMinimaxAI({depth:3,timeMs:10000,pruning:false,exactScores:true});
  assert.deepEqual(a.getTopMoves(e, e.currentPlayer,1000),b.getTopMoves(e,e.currentPlayer,1000));
  assert.equal(a.lastSearch.completedDepth,3);
  const bounded=new MultiplayerMinimaxAI({depth:3,timeMs:10000});
  const best=bounded.getTopMoves(e)[0], exhaustive=b.getTopMoves(e,e.currentPlayer,1000);
  assert.equal(best.score,exhaustive[0].score);
  assert(exhaustive.some(m=>JSON.stringify(m.point)===JSON.stringify(best.point)&&m.score===best.score));
  // A board-identical position with a different history must mask the move.
  const legal=e.getLegalMoves(), copy=isolatedSearchEngine(e);
  assert(copy.playMove(legal[0].point).success);
  e.historyHashes.add([...copy.historyHashes].at(-1));
  assert(!isolatedSearchEngine(e).getLegalMoves().some(m=>m.point.join(",")===legal[0].point.join(",")));
  assert.deepEqual(isolatedSearchEngine(e).getLegalMoves(),e.getLegalMoves());
}
console.log(JSON.stringify({status:"PASS",checks:["all legal actions retained","reach equivalence","v1 features unchanged",
  "caller state unchanged","alpha-beta equals exhaustive minimax"],rows},null,2));
