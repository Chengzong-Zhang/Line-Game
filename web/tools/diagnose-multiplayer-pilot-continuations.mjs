// Short read-only counterfactual probes; all models/sources come from frozen pilot.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { loadRuntime, restoreEngine, unseal, sha, outcome } from './multiplayer-data-lib.mjs';
const run=resolve(process.argv[2]),output=resolve(process.argv[3]),frozen=resolve(run,'frozen');
const runtime=await loadRuntime(frozen),hashes=unseal(JSON.parse(await readFile(resolve(run,'frozen-files.json'),'utf8')));
globalThis.fetch=async input=>{const url=new URL(input),path=fileURLToPath(url),bytes=await readFile(path);if(url.protocol!=='file:'||hashes[relative(frozen,path)]!==sha(bytes))throw new Error('Unbound asset');return new Response(bytes,{status:200});};
const {loadMultiplayerRuntime}=await import(pathToFileURL(resolve(frozen,'MultiplayerRuntime.js')));
const report={schema:'lifeline-pilot-root-counterfactual-v1',evidenceTier:'DIAGNOSTIC_ONLY',cases:[],limitations:['Selected diagnostic counterfactuals, not a strength tournament.','Both branches use the same named continuation policy; medium-self continuations do not reproduce the original challenger.','Wall-clock bounded original runtime searches can vary under machine load.']};
for(const [id,ordinal,alternative]of [['hard-vs-medium-p6-seat5',74,[6,1]],['ultimate-vs-medium-p5-seat4',56,[1,6]]]){
  const gameBytes=await readFile(resolve(run,'games',id+'.json')),game=unseal(JSON.parse(gameBytes));
  const stateBytes=await readFile(resolve(run,'steps',id,`${String(ordinal-1).padStart(5,'0')}.json`));
  const state=unseal(JSON.parse(stateBytes)).after,player=state.currentPlayer;
  const medium=await loadMultiplayerRuntime('multiplayer-medium-v1',restoreEngine(runtime,state));
  const challenger=await loadMultiplayerRuntime(`multiplayer-${game.challenger}-v1`,restoreEngine(runtime,state));
  const row={id,ordinal,player,gameSha256:sha(gameBytes),stateStepSha256:sha(stateBytes),branches:[]};
  for(const continuation of ['medium-all','original-tiers'])for(const first of [null,alternative]){
    const started=performance.now(),engine=restoreEngine(runtime,state),actions=[];
    if(!(first===null?engine.skipTurn():engine.playMove(first)).success)throw new Error('Illegal first action');
    while(!engine.gameOver&&actions.length<40&&performance.now()-started<12000){
      const actor=engine.currentPlayer,agent=continuation==='original-tiers'&&actor===player?challenger:medium;
      const best=agent.ai.getTopMoves(engine,actor,1)[0];
      if(!best)throw new Error('Missing action');
      if(!(best.point===null?engine.skipTurn():engine.playMove(best.point)).success)throw new Error('Illegal continuation');
      actions.push({actor,point:best.point,search:agent.ai.lastSearch});
    }
    row.branches.push({continuation,first,terminal:engine.gameOver,steps:actions.length+1,outcome:outcome(engine),elapsedMs:performance.now()-started,actions});
    console.log(JSON.stringify({id,ordinal,continuation,first,terminal:engine.gameOver,steps:actions.length+1,outcome:outcome(engine)}));
  }
  report.cases.push(row);
}
await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({output,sha256:sha(await readFile(output))}));
