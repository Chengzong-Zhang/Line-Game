// Read-only, bounded probes of completed pilot games. Never edits the frozen run.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { loadRuntime, restoreEngine, unseal, sha } from './multiplayer-data-lib.mjs';

const run=resolve(process.argv[2]),output=resolve(process.argv[3]),frozen=resolve(run,'frozen');
const runtime=await loadRuntime(frozen), hashes=unseal(JSON.parse(await readFile(resolve(run,'frozen-files.json'),'utf8')));
globalThis.fetch=async input=>{
  const url=new URL(input),path=fileURLToPath(url),name=relative(frozen,path),bytes=await readFile(path);
  if(url.protocol!=='file:'||hashes[name]!==sha(bytes))throw new Error('Unbound frozen asset');
  return new Response(bytes,{status:200});
};
const {loadMultiplayerRuntime}=await import(pathToFileURL(resolve(frozen,'MultiplayerRuntime.js')));
const sources={};for(const name of ['GameEngine.js','MultiplayerSearch.js','MultiplayerRuntime.js'])sources[name]=sha(await readFile(resolve(frozen,name)));
async function readBound(path){const bytes=await readFile(path);return {body:unseal(JSON.parse(bytes)),sha256:sha(bytes)};}
const pointKey=p=>p===null?'PASS':p.join(',');
const serialize=engine=>runtime.serializeEngineState(engine);
const clone=engine=>restoreEngine(runtime,serialize(engine));
function score(engine){
  engine._updateTerritories();
  const areas=Object.fromEntries(engine.activePlayers.map(p=>[p,engine.cachedTerritories[p].area]));
  const alive=engine.activePlayers.filter(p=>!engine.resignedPlayers.has(p)),best=Math.max(...alive.map(p=>areas[p]));
  const winners=alive.filter(p=>areas[p]===best);
  return {areas,winners,shares:Object.fromEntries(alive.map(p=>[p,winners.includes(p)?1/winners.length:0]))};
}
function metrics(engine,player){const m=runtime.multiplayerMetrics(engine);return {all:m,utility:runtime.relativeUtility(engine,player,m)};}
async function stateAt(id,ordinal){
  const receipt=await readBound(resolve(run,'games',id+'.json'));
  const previous=ordinal?await readBound(resolve(run,'steps',id,`${String(ordinal-1).padStart(5,'0')}.json`)):null;
  const engine=previous?restoreEngine(runtime,previous.body.after):new runtime.GameEngine({gridSize:receipt.body.gridSize,playerCount:receipt.body.players,rulesVersion:'territory-v2',deferTerritoryUpdates:true});
  return {engine,game:receipt.body,gameSha256:receipt.sha256,previousStepSha256:previous?.sha256??null};
}

const cases=[['hard-vs-medium-p6-seat5',74],['ultimate-vs-medium-p5-seat4',56],['hard-vs-medium-p4-seat0',0],['hard-vs-medium-p4-seat3',3],['ultimate-vs-medium-p3-seat0',0]];
const probes=[];
for(const [id,ordinal]of cases){
  const {engine,game,gameSha256,previousStepSha256}=await stateAt(id,ordinal),player=engine.currentPlayer;
  const actions=[...engine.getLegalMoves().map(m=>m.point),null],candidates=[];
  for(const point of actions){
    const next=clone(engine);if(!(point===null?next.skipTurn():next.playMove(point)).success)throw new Error('Illegal diagnostic action');
    const observed=score(next),m=metrics(next,player);
    candidates.push({point,terminal:next.gameOver,nextPlayer:next.currentPlayer,...observed,metrics:m.all,heuristic:m.utility,
      terminalUtility:next.gameOver?(observed.winners.includes(player)?100000/observed.winners.length:-100000):null});
  }
  const search=new runtime.MultiplayerMinimaxAI({depth:Math.min(engine.playerCount+1,6),timeMs:1500,exactScores:true});
  const ranked=search.getTopMoves(engine,player,99);
  const medium=await loadMultiplayerRuntime('multiplayer-medium-v1',engine);
  const mediumRanked=medium.ai.getTopMoves(engine,player,99);
  probes.push({id,ordinal,player,recorded:game.actions[ordinal],gameSha256,previousStepSha256,before:score(engine),metricsBefore:metrics(engine,player),candidates,ranked,search:search.lastSearch,mediumRanked,mediumSearch:medium.ai.lastSearch});
}
const allGames=[];
for(const name of (await readdir(resolve(run,'games'))).filter(n=>n.endsWith('.json')).sort()){
 const {body:g,sha256}=await readBound(resolve(run,'games',name));
 const a=g.actions.filter(x=>x.tier===g.challenger);
 allGames.push({id:g.id,sha256,terminal:g.terminal,challengerScore:g.challengerScore,actions:g.actions.length,challengerMoves:a.length,
   passes:a.filter(x=>x.point===null).map(x=>x.ordinal),depths:a.map(x=>x.search?.completedDepth??null),timeouts:a.filter(x=>x.search?.timedOut).length,outcome:g.outcome});
}
const report={schema:'lifeline-read-only-pilot-diagnosis-v1',evidenceTier:'DIAGNOSTIC_ONLY',sources,allGames,probes,
  command:process.argv.join(' '),limitations:['Fixed selected cases; no strength estimate or promotion claim.','Additional probe timing and depth can differ from recorded run.','Immediate area is not by itself a proof of a better final outcome.']};
await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({report:output,sha256:sha(await readFile(output)),cases:probes.map(p=>({id:p.id,ordinal:p.ordinal,recorded:p.recorded.point,ranked:p.ranked,search:p.search,medium:p.mediumRanked[0],children:p.candidates.map(c=>({point:c.point,heuristic:c.heuristic,areas:c.areas,terminal:c.terminal}))}))},null,2));
