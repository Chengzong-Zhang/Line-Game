// Execute only after the V2 closure is frozen and the bounded run is scheduled.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isMainThread,parentPort } from 'node:worker_threads';
import { ROOT,FIXTURE,FIXTURE_SHA,sha,bounded } from './metrics-loop-v2-verification-common.mjs';

async function prepare() {
  const [{GameEngine},protocol]=await Promise.all([import('../../web前端/GameEngine.js'),import('../../web前端/AIStateProtocol.js')]);
  const bytes=await readFile(resolve(ROOT,FIXTURE)); assert.equal(sha(bytes),FIXTURE_SHA);
  const old=JSON.parse(bytes); assert.equal(old.length,12); let actionsReplayed=0;
  for (const players of [3,4,5,6]) {
    const group=old.filter(row=>row.state.playerCount===players).sort((a,b)=>a.state.turnCount-b.state.turnCount);
    assert.deepEqual(group.map(row=>row.state.turnCount),[32,96,128]);
    const longest=group[2], initial=longest.state;
    assert.equal(initial.gridSize,15); assert.equal(initial.rulesVersion,'territory-v2'); assert.equal(longest.actions.length,128);
    for (const row of group) assert.deepEqual(row.actions,longest.actions.slice(0,row.state.turnCount));
    const engine=new GameEngine({gridSize:initial.gridSize,playerCount:players,boardShape:initial.boardShape,
      startPlayer:initial.startPlayer,initialPositions:initial.initialPositions,rulesVersion:'territory-v3',deferTerritoryUpdates:true});
    engine._isReplayingBatch=true; const rows=[];
    for (const [index,point] of longest.actions.entries()) {
      assert(!engine.gameOver,`Unexpected terminal before action ${index+1}`);
      assert(point===null || Array.isArray(point)&&point.length===2&&point.every(Number.isInteger));
      if (point!==null) assert.equal(engine._evaluateMove(point).legal,true,`V3 illegal action ${index+1}`);
      const outcome=point===null?engine.skipTurn():engine.playMove(point); assert.equal(outcome.success,true);
      actionsReplayed++;
      const sourceRow=group.find(row=>row.actions.length===index+1);
      if (sourceRow) {
        const state=protocol.serializeEngineState(engine);
        // Expected state is an oracle only: engine state came from 128 native
        // actions, never restoreState or a version-tagged V2 snapshot.
        assert.deepEqual(state,{...sourceRow.state,rulesVersion:'territory-v3'},'Native V3 physical/history/termination state differs');
        assert.equal(state.gameOver,false); assert.equal(state.turnCount,index+1);
        rows.push({state,actions:longest.actions.slice(0,index+1),provenance:'native-v3-replay-of-frozen-v2-actions',
          sourceFixtureSha256:FIXTURE_SHA,sourceStateSha256:sha(JSON.stringify(sourceRow.state)),actionsSha256:sha(JSON.stringify(sourceRow.actions))});
      }
    }
    parentPort.postMessage({kind:'CASE',row:{name:`p${players}-native-v3-complete-prefix-replay`,pass:true,players,
      actionsReplayed:128,snapshots:3,raw:rows}});
  }
  parentPort.postMessage({kind:'DONE',summary:{actionsReplayed,snapshots:12,playerCounts:4}});
}
if (!isMainThread) {
  try { await prepare(); } catch(error) { parentPort.postMessage({kind:'FAIL',error:{message:error.message,stack:error.stack}}); }
} else {
  assert(process.argv[2]&&process.argv[3],'Fresh fixture receipt and raw directory required');
  await bounded(import.meta.url,{output:resolve(process.argv[2]),rawDir:resolve(process.argv[3]),
    schema:'lifeline-metrics-loop-v3-native-fixtures-v2',successStatus:'PASS_NATIVE_V3_FIXTURES',timeoutMs:55000,
    extra:{inputFixtureSha256:FIXTURE_SHA,inputFixturePath:FIXTURE,limits:['Native legal replay of existing actions under V3; no training or strength evaluation.',
      'Batch mode suppresses display snapshots/scoring only; native legality, Superko, auto-skips and terminal fields remain active.']},
    evaluate:report=>report.rows.length===4&&report.workerSummary?.actionsReplayed===512&&report.workerSummary?.snapshots===12});
}
