// Inspect a bounded set of recorded states; exact area is diagnostic only.
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {loadRuntime,restoreEngine,unseal,sha} from './multiplayer-data-lib.mjs';
const run=resolve(process.argv[2]),output=resolve(process.argv[3]),runtime=await loadRuntime(resolve(run,'frozen'));
const rows=[],started=performance.now();
for(const name of (await readdir(resolve(run,'games'))).filter(n=>n.startsWith('hard-vs-medium')&&n.endsWith('.json')).sort()){
 const game=unseal(JSON.parse(await readFile(resolve(run,'games',name),'utf8')));
 for(const action of game.actions.filter(a=>a.tier==='hard')){
  if(performance.now()-started>20000)throw new Error('Bounded diagnostic exceeded 20s; reduce sample');
  const path=resolve(run,'steps',game.id,`${String(action.ordinal).padStart(5,'0')}.json`),bytes=await readFile(path),step=unseal(JSON.parse(bytes)),engine=restoreEngine(runtime,step.after);
  const metrics=runtime.multiplayerMetrics(engine),utility=runtime.relativeUtility(engine,action.player,metrics);
  engine._updateTerritories();
  const areas=Object.fromEntries(engine.activePlayers.map(p=>[p,engine.cachedTerritories[p].area]));
  const others=engine.activePlayers.filter(p=>p!==action.player),margin=areas[action.player]-Math.max(...others.map(p=>areas[p]));
  rows.push({id:game.id,ordinal:action.ordinal,player:action.player,point:action.point,terminal:engine.gameOver,utility,areaMargin:margin,areas,metrics,sourceStepSha256:sha(bytes)});
 }
}
const report={schema:'lifeline-recorded-leaf-ranking-v1',rows,limitations:['Current exact area is not necessarily eventual territory.','Positive heuristic and negative current area margin are a representational mismatch, not sufficient proof of a bad move.']};
await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({rows:rows.length,sha256:sha(await readFile(output)),positiveHeuristicLosingArea:rows.filter(r=>r.utility>0&&r.areaMargin<0).sort((a,b)=>b.utility-a.utility).slice(0,12),negativeHeuristicLeadingArea:rows.filter(r=>r.utility<0&&r.areaMargin>0).slice(0,5)},null,2));
