import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json,unseal,sha,loadRuntime,outcome,atomic } from './multiplayer-data-lib.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),base=resolve(root,'local_artifacts/multiplayer-20261022'),runtime=await loadRuntime(resolve(base,'selection/frozen'));
const original=unseal(await json(resolve(base,'selection-v2/manifest.json'))),oldFinalists=unseal(await json(resolve(base,'parent-finalists/manifest.json'))),remaining=unseal(await json(resolve(base,'remaining-screen/manifest.json'))),cross=unseal(await json(resolve(base,'cross-finalists/manifest.json')));
for(const m of [remaining,cross]){assert.equal(m.status,'COMPLETE');for(const [path,hash]of Object.entries(m.source_hashes))assert.equal(sha(await readFile(path)),hash);}
let replayed=0,actions=0;const observed=[];
for(const [directory,records]of [['remaining-screen',remaining.games],['cross-finalists',cross.games]])for(const ref of records){
  const raw=await readFile(resolve(base,directory,ref.path));assert.equal(sha(raw),ref.sha256);const game=unseal(JSON.parse(raw)),engine=new runtime.GameEngine({gridSize:game.gridSize,playerCount:2,rulesVersion:'territory-v2',deferTerritoryUpdates:true});engine._isReplayingBatch=true;
  for(const action of game.actions){assert.equal(action.player,engine.currentPlayer);assert((action.point===null?engine.skipTurn():engine.playMove(action.point)).success);actions++;}
  assert(engine.gameOver);assert.deepEqual(outcome(engine),game.outcome);assert.equal(game.modelScore??game.scoreA,game.outcome.shares[engine.activePlayers[game.seat]]);replayed++;observed.push(game);
}
const rounds=[...oldFinalists.games,...cross.games],ids=cross.config.models;
const finalists=ids.map(id=>{const games=rounds.filter(g=>g.a===id||g.b===id),points=games.reduce((s,g)=>s+(g.a===id?g.scoreA:1-g.scoreA),0);assert.equal(games.length,16);return{id,games:games.length,points,score:points/games.length};}).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
for(let a=0;a<ids.length;a++)for(let b=a+1;b<ids.length;b++)assert.equal(rounds.filter(g=>(g.a===ids[a]&&g.b===ids[b])||(g.b===ids[a]&&g.a===ids[b])).length,4);
const screening=[...original.ranking,...remaining.ranking].sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));assert.equal(screening.length,17);assert(screening.every(r=>r.games===4&&r.truncated===0));
assert.deepEqual(finalists,cross.ranking.map(({id,games,points,score})=>({id,games,points,score})));
const priorAuditPath=resolve(root,'docs/verification/multiplayer-20261022/parent-selection.json'),priorAudit=await json(priorAuditPath);assert.equal(priorAudit.status,'PASS-44-TERMINAL-GAME-REPLAYS');assert.equal(priorAudit.games,44);
assert.equal(priorAudit.screening_manifest_sha256,sha(await readFile(resolve(base,'selection-v2/manifest.json'))));assert.equal(priorAudit.finalists_manifest_sha256,sha(await readFile(resolve(base,'parent-finalists/manifest.json'))));
for(const [directory,records]of [['selection-v2',original.episodes],['parent-finalists',oldFinalists.games]])for(const ref of records){const raw=await readFile(resolve(base,directory,ref.path));assert.equal(sha(raw),ref.sha256);unseal(JSON.parse(raw));}
const leaders=finalists.filter(r=>r.score===finalists[0].score).map(r=>r.id);
const report={status:'PASS-ALL-17-MODEL-SCREEN-AND-FIVE-FINALIST-REPLAY',evidenceTier:'PILOT-ONLY',screeningModels:17,screeningGames:68,finalistModels:5,finalistGames:40,totalUniqueGames:108,allNaturalTerminals:true,newReplayedGames:replayed,newReplayedActions:actions,priorReplayedGames:priorAudit.games,priorReplayedActions:priorAudit.actions,screening,finalists,leaders,uniqueDevelopmentWinner:leaders.length===1?leaders[0]:null,manifestHashes:Object.fromEntries(['selection-v2','parent-finalists','remaining-screen','cross-finalists'].map(d=>[d,null])),protocol:'Same canonical source, same size 5/7 and both seats. Screen opponent is placement-only depth-2 minimax with 1500 nodes. All research networks use PUCT4. MLPs retain shipped greedy inference. The five tied screening leaders play a complete round robin.',boundaries:'Bounded current-asset development comparison, not a statistical all-size or all-opponent strength guarantee. Does not include unpromoted distillation candidates as new shipped defaults. Current multiplayer GNN training lineage remains unchanged.',command:'node web/tools/multiplayer-data-complete-selection-audit.mjs'};
for(const name of Object.keys(report.manifestHashes))report.manifestHashes[name]=sha(await readFile(resolve(base,name,'manifest.json')));
await atomic(resolve(root,'docs/verification/multiplayer-20261022/all-model-parent-selection.json'),report);console.log(JSON.stringify(report));
