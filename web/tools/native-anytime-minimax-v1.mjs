import { GameEngine } from '../web前端/GameEngine.js';
import { MinimaxAI } from '../web前端/AIEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';

export const ANYTIME_MINIMAX_VERSION = 'native-anytime-minimax-v1';
function checkedClock(clock) {
  let last=-Infinity;
  return () => {const t=clock();if(!Number.isFinite(t) || t<last)throw new Error('Invalid/nonmonotonic clock');last=t;return t;};
}

// The iteration callback must return {moves, stats:{partial, completedDepth}}.
// Completed rankings are committed atomically; incomplete rankings are never returned.
export function runAnytimeIterations({ requestedDepth, deadline, clock = () => performance.now(), shouldCancel = () => false, runIteration }) {
  if (!Number.isInteger(requestedDepth) || requestedDepth < 1 || !Number.isFinite(deadline) ||
      typeof clock !== 'function' || typeof shouldCancel !== 'function' || typeof runIteration !== 'function') throw new TypeError('Invalid anytime options');
  clock=checkedClock(clock);
  const started=clock();
  let moves=[], completedDepth=0, stopReason=null;
  const iterations=[];
  const stoppedClock=()=>shouldCancel() ? Infinity : clock();
  for(let depth=1;depth<=requestedDepth;depth++){
    if(shouldCancel()){stopReason='cancelled';break;}
    const begin=clock(); if(begin>=deadline){stopReason='deadline';break;}
    const value=runIteration({depth,deadline,clock:stoppedClock});
    const end=clock();
    if(!value || !Array.isArray(value.moves) || !value.stats || typeof value.stats.partial !== 'boolean') throw new TypeError('Invalid iteration result');
    const cancelled=shouldCancel(), completed=!cancelled && end<deadline && value.stats.partial===false && value.stats.completedDepth===depth;
    iterations.push({depth,elapsedMs:Math.max(0,end-begin),complete:completed,evaluatedRoots:value.stats.evaluatedRoots ?? null});
    if(!completed){stopReason=cancelled?'cancelled':end>=deadline?'deadline':'incomplete';break;}
    // A complete empty ranking can occur in unsupported/terminal state; no
    // fictitious move is manufactured by this controller.
    moves=value.moves.map(m=>({...m,point:Array.isArray(m.point)?[...m.point]:m.point}));completedDepth=depth;
  }
  const ended=clock();
  return {version:ANYTIME_MINIMAX_VERSION,moves,requestedDepth,completedDepth,
    returnedCompleteIteration:completedDepth>0,partial:completedDepth<requestedDepth,
    stopReason,iterations,started,deadline,elapsedMs:Math.max(0,ended-started),
    budgetSemantics:'cooperative; a single engine operation cannot be interrupted; not a hard CPU or wall-time limit'};
}

/** Isolated classic two-player triangle v3 only. No partial-root fallback is returned. */
export function nativeAnytimeMinimax(source, {requestedDepth,deadline,clock=()=>performance.now(),shouldCancel=()=>false,topN=1}={}) {
  if (!(source instanceof GameEngine) || source.isTopologyBoard || source.playerCount!==2 || source.boardShape!=='triangle' ||
      source.rulesVersion!=='territory-v3' || source.rootMode!=='classic' || source.rootRulesVersion!=='root-v1' || source.gameOver)
    throw new TypeError('Only nonterminal classic two-player triangle territory-v3 is supported');
  if(source._moveProbeUndo != null || !Array.isArray(source.activePlayers) || source.activePlayers.length!==2 ||
     !source.activePlayers.includes(source.currentPlayer) || !(source.grid instanceof Map) || !Array.isArray(source.validPositions) ||
     source.grid.size!==source.validPositions.length || !source.validPositions.every(p=>source.grid.has(p.join(','))) ||
     typeof source.hasCustomInitialPositions!=='boolean' || typeof source.hasCustomInitialRoots!=='boolean' ||
     !(source.historyHashes instanceof Set) || source.historyHashes.size===0 || ![...source.historyHashes].every(x=>typeof x==='string' && x.length>0) ||
     !(source.resignedPlayers instanceof Set) || source.resignedPlayers.size!==0 || !Number.isInteger(source.positionRevision) || source.positionRevision<0 ||
     !Number.isInteger(source.turnCount) || source.turnCount<0 || !Number.isInteger(source.consecutiveSkips) || source.consecutiveSkips<0 || source.consecutiveSkips>=2 ||
     !source.activePlayers.every(p=>source.edges[p] instanceof Set && Array.isArray(source.roots[p]) && source.roots[p].length===1 &&
       source._getState(source.roots[p][0])===source._getPlayerStates(p).node &&
       source.rootActionsRemaining[p]?.add===0 && source.rootActionsRemaining[p]?.relocate===0)) throw new TypeError('Incomplete or invalid native state');
  const states=new Set([0,...source.activePlayers.flatMap(p=>Object.values(source._getPlayerStates(p)))]);
  if(![...source.grid.values()].every(value=>states.has(value))) throw new TypeError('Incomplete or invalid native state');
  if (!Number.isInteger(topN) || topN<1 || !Number.isInteger(requestedDepth) || requestedDepth<1 ||
      !Number.isFinite(deadline) || typeof clock!=='function' || typeof shouldCancel!=='function') throw new TypeError('Invalid search options');
  clock=checkedClock(clock);
  const start=clock();
  const resultBase={root_candidate_scope:'legacy-orderMinimaxMoves: at most 20 legal placements plus PASS; same cap also applies inside the tree',
    legalPlacementRoots:null,selectedPlacementRoots:null,legalRootActionsIncludingPass:null,
    candidateWindowRootActionsIncludingPass:null,sourceActor:source.currentPlayer};
  const emptyResult=(reason,end)=>({...resultBase,version:ANYTIME_MINIMAX_VERSION,moves:[],requestedDepth,completedDepth:0,
    returnedCompleteIteration:false,partial:true,stopReason:reason,iterations:[],started:start,deadline,elapsedMs:Math.max(0,end-start),
    budgetSemantics:'cooperative; a single engine operation cannot be interrupted; not a hard CPU or wall-time limit'});
  if(shouldCancel()) return emptyResult('cancelled',start);
  if(start>=deadline) return emptyResult('deadline',start);
  const clone=new GameEngine({gridSize:source.gridSize,playerCount:source.playerCount,boardShape:source.boardShape,
    rulesVersion:source.rulesVersion,rootMode:source.rootMode,rootRulesVersion:source.rootRulesVersion,
    ...(source.hasCustomInitialPositions?{initialPositions:source.initialPositions}:{}),
    ...(source.hasCustomInitialRoots?{initialRoots:source.initialRoots}:{}),startPlayer:source.startPlayer,
    ...(source.explicitTurnOrder?{turnOrder:[...source.turnOrder]}:{}),protectionRule:source.protectionRule,deferTerritoryUpdates:true});
  clone._restoreReplayState(source._captureReplayState());clone._isReplayingBatch=true;
  if(JSON.stringify(serializeEngineState(clone))!==JSON.stringify(serializeEngineState(source)) ||
     clone.hasCustomInitialPositions!==source.hasCustomInitialPositions || clone.hasCustomInitialRoots!==source.hasCustomInitialRoots)
    throw new Error('Isolated engine identity mismatch');
  const afterClone=clock();
  if(shouldCancel()) return emptyResult('cancelled',afterClone);
  if(afterClone>=deadline) return emptyResult('deadline',afterClone);
  // Native enumeration is on the clone, includes actual history/Superko and
  // may consume remaining time. PASS is a separate canonical root action.
  const legal=clone.getLegalMoves(clone.currentPlayer).length;
  Object.assign(resultBase,{legalPlacementRoots:legal,selectedPlacementRoots:Math.min(20,legal),
    legalRootActionsIncludingPass:legal+1,candidateWindowRootActionsIncludingPass:Math.min(20,legal)+1});
  const result=runAnytimeIterations({requestedDepth,deadline,clock,shouldCancel,runIteration:({depth,deadline:limit,clock:iterationClock})=>{
    const ai=new MinimaxAI(depth);const moves=ai.searchAtDepth(clone,clone.currentPlayer,topN,{deadline:limit,clock:iterationClock});
    return {moves,stats:ai.lastSearch};
  }});
  return {...resultBase,...result,started:start,elapsedMs:Math.max(0,clock()-start)};
}
