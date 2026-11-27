import assert from 'node:assert/strict';
import {GameEngine, StartProtectionRule} from '../GameEngine.js';
import {serializeEngineState, captureWorkerRequest, isWorkerResultForRequest} from '../AIStateProtocol.js';

const savedSelf = globalThis.self;
const messages = [];
globalThis.self = {postMessage: message => messages.push(structuredClone(message))};
try {
  await import('../AIWorker.js?round4-protection-regression');
  const dispatch = globalThis.self.onmessage;
  for (const protectionRule of [StartProtectionRule.SYMMETRIC, StartProtectionRule.DUEL_FIRST_UNPROTECTED]) {
    const game = new GameEngine({gridSize:5,playerCount:2,boardShape:'triangle',startPlayer:'BLACK',
      rulesVersion:'territory-v3',protectionRule});
    assert.equal(game.playMove([0,1]).success,true);
    const state = serializeEngineState(game), before = structuredClone(state);
    const request = captureWorkerRequest(game, protectionRule);
    messages.length = 0;
    await dispatch({data:{type:'COMPUTE',requestId:protectionRule,serializedState:state,
      strategy:'greedy',aiPlayer:'WHITE',topN:100}});
    const result = messages.find(m => m.type === 'RESULT');
    assert.ok(result,JSON.stringify(messages));
    assert.deepEqual(state,before);
    assert.equal(result.protectionRule ?? StartProtectionRule.SYMMETRIC,protectionRule);
    assert.equal(isWorkerResultForRequest(game,request,result),true);
    assert.equal(isWorkerResultForRequest(game,request,{...result,protectionRule:
      protectionRule === StartProtectionRule.SYMMETRIC ? StartProtectionRule.DUEL_FIRST_UNPROTECTED : undefined}),false);
    const canInvade = result.moves.some(move => move.point?.[0] === 1 && move.point?.[1] === 0);
    assert.equal(canInvade, protectionRule === StartProtectionRule.DUEL_FIRST_UNPROTECTED,
      'real worker computes the legality of the selected version');
  }
  console.log('PASS: actual AI worker honors legacy/new protection, echoes identity and rejects stale rule replies');
} finally { globalThis.self = savedSelf; }
