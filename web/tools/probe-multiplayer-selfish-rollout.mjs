// Bounded diagnostic counterfactuals, not a tournament or promotion gate.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadRuntime, restoreEngine, unseal, sha, outcome } from './multiplayer-data-lib.mjs';
import { MultiplayerRolloutAI } from '../web前端/MultiplayerRollout.js';
import { FastMultiplayerPolicy } from '../web前端/MultiplayerRuntime.js';

const [pilotArg, outputArg] = process.argv.slice(2);
assert.ok(pilotArg && outputArg, 'Supply frozen pilot root and new diagnostic report path');
const run=resolve(pilotArg), output=resolve(outputArg), source=resolve('web/web前端');
const runtime=await loadRuntime(source);
const files=['GameEngine.js','AIEngine.js','AIStateProtocol.js','MultiplayerSearch.js','MultiplayerRollout.js','MultiplayerRuntime.js',
  'assets/research-ai/hex-player-policy-v1.json'];
const sourceHashes=Object.fromEntries(await Promise.all(files.map(async name=>[name,sha(await readFile(resolve(source,name)))])));
const spec=JSON.parse(await readFile(resolve(source,'assets/research-ai/hex-player-policy-v1.json'),'utf8'));
const medium=new FastMultiplayerPolicy(spec);
const clone=engine=>restoreEngine(runtime,runtime.serializeEngineState(engine));
const rootKey=p=>p===null?'PASS':p.join(',');
const cases=[];
for(const [id,ordinal]of [['hard-vs-medium-p6-seat5',74],['ultimate-vs-medium-p5-seat4',56]]){
  const stepRaw=await readFile(resolve(run,'steps',id,`${String(ordinal-1).padStart(5,'0')}.json`));
  const gameRaw=await readFile(resolve(run,'games',id+'.json'));
  const state=unseal(JSON.parse(stepRaw)).after,game=unseal(JSON.parse(gameRaw));
  const engine=restoreEngine(runtime,state),player=engine.currentPlayer,before=JSON.stringify(runtime.serializeEngineState(engine));
  const base=medium.getTopMoves(engine,player,99),common={basePolicy:spec,responsePolicies:[spec],fallbackMove:base[0],rolloutPlies:12};
  const deterministic=new MultiplayerRolloutAI({...common,timeMs:Infinity,nodeBudget:50000});
  const ranked=deterministic.getTopMoves(engine,player,99),stats=structuredClone(deterministic.lastSearch);
  assert.ok(stats.completedPhases.length===1,'Fixed budget must complete the full root phase');
  const repeat=new MultiplayerRolloutAI({...common,timeMs:Infinity,nodeBudget:50000});
  assert.deepEqual(repeat.getTopMoves(engine,player,99),ranked,'Deterministic rerun changed ranking');
  const timed=new MultiplayerRolloutAI({...common,timeMs:650});
  const timedRanked=timed.getTopMoves(engine,player,99);
  assert.equal(JSON.stringify(runtime.serializeEngineState(engine)),before,'Caller rule state mutated');
  const candidates=new Map([[rootKey(game.actions[ordinal].point),{point:game.actions[ordinal].point,label:'recorded-challenger'}],
    [rootKey(base[0].point),{point:base[0].point,label:'medium'}],[rootKey(ranked[0].point),{point:ranked[0].point,label:'rollout-12'}]]);
  const branches=[];
  for(const candidate of candidates.values()){
    const next=clone(engine);assert.ok((candidate.point===null?next.skipTurn():next.playMove(candidate.point)).success);
    const actions=[];
    while(!next.gameOver&&actions.length<64){
      const actor=next.currentPlayer,best=medium.getTopMoves(next,actor,1)[0]?.point??null;
      assert.ok((best===null?next.skipTurn():next.playMove(best)).success);
      actions.push({actor,point:best});
    }
    branches.push({...candidate,terminal:next.gameOver,continuation:'all seats original medium linear policy',
      actions:actions.length,outcome:outcome(next)});
  }
  const row={id,ordinal,player,gameSha256:sha(gameRaw),stepSha256:sha(stepRaw),recorded:game.actions[ordinal].point,
    medium:base[0].point,deterministicRanking:ranked,deterministicStats:stats,timedRanking:timedRanked,timedStats:timed.lastSearch,branches};
  cases.push(row);
  console.log(JSON.stringify({id,medium:base[0].point,rollout:ranked[0].point,timed:timedRanked[0]?.point,
    elapsedMs:timed.lastSearch.elapsedMs,completed:timed.lastSearch.completedPhases,branches}));
}
for(const [name,hash]of Object.entries(sourceHashes))assert.equal(sha(await readFile(resolve(source,name))),hash,'Source drift during diagnostic');
const report={status:'PASS_BOUNDED_SELFISH_ROLLOUT_DIAGNOSTICS',evidenceTier:'DIAGNOSTIC_ONLY',sourceHashes,cases,
  command:process.argv.join(' '),limitations:['Two selected failure positions; no win-rate or promotion claim.',
    'Counterfactuals use fixed medium continuation, not the original challenger.',
    'Finite playouts and opponent assumptions do not prove optimal play. All legal roots are retained.',
    '650ms checks are cooperative; this report is not a universal wall-clock bound.']};
await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({report:output,sha256:sha(await readFile(output))}));
