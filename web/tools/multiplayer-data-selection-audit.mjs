import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json,unseal,sha,loadRuntime,outcome,atomic } from './multiplayer-data-lib.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),base=resolve(root,'local_artifacts/multiplayer-20261022');
const selection=unseal(await json(resolve(base,'selection-v2/manifest.json'))),finalists=unseal(await json(resolve(base,'parent-finalists/manifest.json')));
const runtime=await loadRuntime(resolve(base,'selection/frozen'));
const archives=['selection/frozen/data-worker-v1.mjs','selection/frozen/data-lib-v1.mjs','data/frozen/data-worker-v1.mjs','data/frozen/data-lib-v1.mjs'].map(p=>resolve(base,p));
const archivedSources={};
for(const manifest of [selection,finalists])for(const [path,hash] of Object.entries(manifest.source_hashes)) {
  if(sha(await readFile(path))===hash)continue;
  let archive=null;for(const p of archives)if(sha(await readFile(p))===hash){archive=p;break;}
  assert(archive,`Unrecoverable source drift ${path}`);archivedSources[hash]=archive;
}
let games=0,actions=0;
for(const [name,records] of [['selection-v2',selection.episodes],['parent-finalists',finalists.games]])for(const record of records) {
  const raw=await readFile(resolve(base,name,record.path));assert.equal(sha(raw),record.sha256);
  const game=unseal(JSON.parse(raw));const engine=new runtime.GameEngine({gridSize:game.gridSize??game.size,playerCount:2,rulesVersion:'territory-v2',deferTerritoryUpdates:true});engine._isReplayingBatch=true;
  for(const action of game.actions){assert.equal(action.player,engine.currentPlayer);assert((action.point===null?engine.skipTurn():engine.playMove(action.point)).success);actions++;}
  assert(engine.gameOver);assert.deepEqual(outcome(engine),game.outcome);games++;
}
const report={status:'PASS-44-TERMINAL-GAME-REPLAYS',evidenceTier:'PILOT-ONLY',games,actions,selected:finalists.selected,screening:selection.ranking,finalists:finalists.ranking,screening_manifest_sha256:sha(await readFile(resolve(base,'selection-v2/manifest.json'))),finalists_manifest_sha256:sha(await readFile(resolve(base,'parent-finalists/manifest.json'))),archivedSources,protocol:{screening:'8 GNNs, same depth-2 minimax opponent at 1500 nodes; sizes 5 and 7; both seats; PUCT 4 simulations per neural action',tieBreak:'The three equal screening leaders play each other on sizes 5 and 7 in both seats, PUCT 4 for both sides.'},command:'node web/tools/multiplayer-data-selection-audit.mjs',boundaries:'Bounded development selection of a transferable parent. Four screening games per model and eight finalist games per model do not establish a global champion; CNN and model-free entries are outside this screen.'};
await atomic(resolve(root,'docs/verification/multiplayer-20261022/parent-selection.json'),report);console.log(JSON.stringify(report));
