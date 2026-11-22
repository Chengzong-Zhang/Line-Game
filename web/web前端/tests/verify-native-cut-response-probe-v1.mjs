import assert from 'node:assert/strict';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { probeCutResponses, probeAfterCandidate } from '../../tools/native-cut-response-probe-v1.mjs';
const settings = size => ({gridSize:size, playerCount:2, boardShape:'triangle', rulesVersion:'territory-v3', rootMode:'classic', rootRulesVersion:'root-v1', protectionRule:'duel-first-unprotected-v1', deferTerritoryUpdates:true});
const make = (size,moves=[]) => { const e=new GameEngine(settings(size)); e._isReplayingBatch=true;
  for (const p of moves) assert.equal(e.playMove(p).success,true, `prefix ${p}`); return e; };
const capture = e => ({ state:serializeEngineState(e), replay:e._captureReplayState(), batch:e._isReplayingBatch,
  scratch:['_bfsQueue','_bfsWall','_bfsWater','_bfsRequired'].map(k=>Array.from(e[k])), epoch:e._bfsEpoch,
  cacheOwn:Object.hasOwn(e,'_snapshotLegalCache'),cache:structuredClone(e._snapshotLegalCache),
  undoOwn:Object.hasOwn(e,'_moveProbeUndo'),undo:structuredClone(e._moveProbeUndo) });
const options={timeMs:60000}, key=a=>a.point?.join(',');
const wrongRules=new GameEngine({...settings(5),rulesVersion:'territory-v2'});
assert.throws(()=>probeCutResponses(wrongRules,options),/Unsupported/);
const wrongShape=new GameEngine({...settings(5),boardShape:'diamond'});
assert.throws(()=>probeCutResponses(wrongShape,options),/Unsupported/);
const opening=make(5), original=capture(opening), result=probeCutResponses(opening,options);
assert.equal(result.status,'COMPLETE'); assert.equal(result.rows.length,result.totalLegal);
assert.equal(result.replyActor,opening.currentPlayer);
assert.deepEqual(result.rows.filter(r=>r.action.type==='move').map(r=>key(r.action)).sort(),opening.getLegalMoves().map(m=>key(m)).sort());
assert.equal(result.rows.filter(r=>r.action.type==='pass').length,1);
// Capture baseline again because the independent native enumeration above may populate cache.
const baseline=capture(opening); assert.equal(probeCutResponses(opening,options).status,'COMPLETE'); assert.deepEqual(capture(opening),baseline);
assert.deepEqual(original.state,baseline.state);
const protectedPoint=opening.validPositions.find(p=>opening._getState(p)===0 && opening._isInProtectionZone(p,opening.currentPlayer));
assert(protectedPoint); assert(!result.rows.some(r=>key(r.action)===protectedPoint.join(',')));
assert.throws(()=>probeAfterCandidate(opening,{type:'move',point:protectedPoint},options),/Illegal native action/); assert.deepEqual(capture(opening),baseline);
const passed=make(5); assert(passed.skipTurn().success); const beforePass=capture(passed), pass=probeCutResponses(passed,options).rows.find(r=>r.action.type==='pass');
assert(pass.terminal); assert(['BLACK','WHITE','DRAW'].includes(pass.terminal.winner));
assert(Object.values(pass.terminal.area).every(Number.isFinite)); assert.deepEqual(capture(passed),beforePass);
const terminal=probeAfterCandidate(passed,{type:'pass',point:null},options); assert.equal(terminal.status,'CANDIDATE_TERMINAL'); assert(terminal.candidateTerminal); assert.deepEqual(capture(passed),beforePass);
// Real v3 game with two distinct explicit edges crossing the same attacked line point.
const shared=make(9,[[0,7],[4,4],[5,0],[0,8]]), beforeShared=capture(shared);
const sharedResult=probeCutResponses(shared,options), cut=sharedResult.rows.find(r=>key(r.action)==='5,3');
assert.equal(sharedResult.status,'COMPLETE'); assert(cut); assert(cut.perPlayer.WHITE.intactEdges.removed.includes('4,4|8,0'));
assert(cut.perPlayer.WHITE.intactEdges.removed.includes('0,8|8,0'));
assert.deepEqual(cut.perPlayer.WHITE.nodes.removed,['0,8','4,4']); assert.deepEqual(cut.perPlayer.WHITE.rootedNodes.removed,['0,8','4,4']);
assert.deepEqual(capture(shared),beforeShared);
// A legal cut breaks two edges while an alternate rooted route preserves all nodes.
const redundant=make(9,[[0,1],[6,2],[0,3],[1,2],[2,0],[4,2],[4,1],[3,2],[1,3],[3,4],[3,1],[3,5]]), beforeRedundant=capture(redundant);
const rc=probeCutResponses(redundant,options).rows.find(r=>key(r.action)==='3,3');
assert(rc); assert.deepEqual(rc.perPlayer.WHITE.nodes.removed,[]); assert.deepEqual(rc.perPlayer.WHITE.rootedNodes.removed,[]);
assert(rc.perPlayer.WHITE.intactEdges.removed.includes('3,2|3,4')); assert(rc.perPlayer.WHITE.intactEdges.removed.includes('3,2|3,5'));
assert.deepEqual(capture(redundant),beforeRedundant);
// Real rooted cut-chain fixture; a preventive alternative leaves both threatened nodes alive for every immediate reply.
const chain=make(9,[[0,3],[4,0],[0,7],[7,0],[5,3],[5,0],[2,6],[1,3],[6,1],[1,2],[3,0]]), beforeChain=capture(chain);
const exposed=probeAfterCandidate(chain,{type:'move',point:[0,5]},options), safe=probeAfterCandidate(chain,{type:'move',point:[5,2]},options);
assert.equal(exposed.status,'COMPLETE'); assert.equal(safe.status,'COMPLETE');
const attack=exposed.rows.find(r=>key(r.action)==='3,1'); assert.deepEqual(attack.perPlayer.WHITE.nodes.removed,['1,2','1,3']);
assert(safe.rows.every(r=>r.perPlayer.WHITE.nodes.removed.length===0)); assert.deepEqual(capture(chain),beforeChain);
// Actual native automatic skip: no artificial turn override and no fabricated history.
const auto=make(11,[[1,0],[9,0],[0,9],[2,8],[3,6],[2,7],[1,8],[2,0],[0,5],[1,1],[2,5]]), beforeAuto=capture(auto);
assert.equal(auto.currentPlayer,'WHITE'); const autoResult=probeAfterCandidate(auto,{type:'move',point:[0,1]},options);
assert.equal(autoResult.status,'COMPLETE'); assert.equal(autoResult.replyActor,'WHITE'); assert(autoResult.rows.every(r=>r.actor==='WHITE')); assert.deepEqual(capture(auto),beforeAuto);
assert.equal(probeCutResponses(opening,{timeMs:0,clock:()=>0}).status,'TIMEOUT');
assert.equal(probeCutResponses(opening,{timeMs:60000,shouldCancel:()=>true}).status,'CANCELLED');
let ticks=0; const timed=probeCutResponses(opening,{timeMs:6,clock:()=>ticks++});
assert.equal(timed.status,'TIMEOUT'); assert(timed.rows.length<timed.totalLegal); assert.deepEqual(capture(opening),baseline);
let calls=0; const partial=probeCutResponses(opening,{timeMs:60000,shouldCancel:()=>++calls>4});
assert.equal(partial.status,'CANCELLED'); assert(partial.rows.length<partial.totalLegal); assert.deepEqual(capture(opening),baseline);
let cb=0; assert.throws(()=>probeCutResponses(opening,{timeMs:60000,shouldCancel:()=>{if(++cb===5) throw Error('cancel callback failure');return false;}}),/cancel callback failure/);
assert.throws(()=>probeCutResponses(opening,{timeMs:10,clock:()=>{throw Error('clock failure');}}),/clock failure/); assert.deepEqual(capture(opening),baseline);
console.log('PASS_NATIVE_CUT_RESPONSE_PROBE_V1');
