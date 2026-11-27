// Cheap cycle-aware area diagnostics. These estimates never replace rule scores.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadRuntime, restoreEngine, unseal, sha } from './multiplayer-data-lib.mjs';

const [pilotArg,outArg]=process.argv.slice(2);assert.ok(pilotArg&&outArg);
const run=resolve(pilotArg),out=resolve(outArg),source=resolve('web/web前端');
const runtime=await loadRuntime(source),rows=[],sources={};
for(const name of ['GameEngine.js','MultiplayerSearch.js'])sources[name]=sha(await readFile(resolve(source,name)));
function hull(points){
 const p=points.map(x=>[...x]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const half=items=>{const h=[];for(const v of items){while(h.length>1&&cross(h.at(-2),h.at(-1),v)<=0)h.pop();h.push(v);}return h;};
 return [...half(p).slice(0,-1),...half([...p].reverse()).slice(0,-1)];
}
function inside(p,h){return h.length>=3&&h.every((a,i)=>{const b=h[(i+1)%h.length];return(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>=0;});}
function estimates(e,p){
 const contour=e._getOuterContour(p),cycle=e._hasBoundaryCycle(contour);
 if(!cycle)return {enclosure:0,nodeHull:0,cycle:false};
 const covered=e._getCoveredPoints(contour);
 const enemies=e._getOpponents(p).flatMap(x=>[...e._getPlayerNodes(x),...e._getPlayerLines(x)]);
 const nodeHull=hull(e._getPlayerNodes(p));
 return {enclosure:enemies.some(x=>covered.has(x.join(',')))?0:covered.size,
   nodeHull:enemies.some(x=>inside(x,nodeHull))?0:e.validPositions.filter(x=>inside(x,nodeHull)).length,cycle:true};
}
const TIMEOUT=Symbol('bounded diagnostic scoring');let skipped=0;
for(const players of [3,4,5,6])for(const seat of [0,players-1]){
 const id=`hard-vs-medium-p${players}-seat${seat}`;
 const gameRaw=await readFile(resolve(run,'games',id+'.json')),game=unseal(JSON.parse(gameRaw));
 for(const fraction of [0.5,0.75]){
  const ordinal=Math.floor(game.actions.length*fraction);
  const stepRaw=await readFile(resolve(run,'steps',id,`${String(ordinal-1).padStart(5,'0')}.json`));
  const state=unseal(JSON.parse(stepRaw)).after,e=restoreEngine(runtime,state);
  const actions=e.getLegalMoves().map(m=>m.point),selected=actions.filter((_,i)=>i<3||i>=actions.length-3);
  for(const point of selected){
   const next=restoreEngine(runtime,state);assert.ok(next.playMove(point).success);
   const heuristic=runtime.multiplayerMetrics(next),cheap={};let started=performance.now();
   for(const p of next.activePlayers)cheap[p]=estimates(next,p);
   const cheapMs=performance.now()-started,index=next._keyToIdx,original=index.get;
   const deadline=performance.now()+100;let calls=0;
   index.get=function(k){if((++calls&63)===0&&performance.now()>=deadline)throw TIMEOUT;return original.call(this,k);};
   started=performance.now();let exact;
   try{next._updateTerritories();exact=Object.fromEntries(next.activePlayers.map(p=>[p,next.cachedTerritories[p].area]));}
   catch(error){if(error!==TIMEOUT)throw error;skipped++;continue;}
   finally{delete index.get;}
   rows.push({id,ordinal,point,gameSha256:sha(gameRaw),stepSha256:sha(stepRaw),cheapMs,canonicalMs:performance.now()-started,
     players:next.activePlayers.map(p=>({player:p,exact:exact[p],reach:heuristic[p].reach,coverage:heuristic[p].coverage,...cheap[p]}))});
  }
 }
}
const values=rows.flatMap(r=>r.players),metrics={};
for(const field of ['reach','coverage','enclosure','nodeHull']){
 const a=values.map(v=>v[field]),b=values.map(v=>v.exact),ma=a.reduce((s,v)=>s+v,0)/a.length,mb=b.reduce((s,v)=>s+v,0)/b.length;
 const covariance=a.reduce((s,v,i)=>s+(v-ma)*(b[i]-mb),0),varianceA=a.reduce((s,v)=>s+(v-ma)**2,0),varianceB=b.reduce((s,v)=>s+(v-mb)**2,0);
 metrics[field]={mae:a.reduce((s,v,i)=>s+Math.abs(v-b[i]),0)/a.length,exactMatch:a.filter((v,i)=>v===b[i]).length/a.length,
  pearson:covariance/Math.sqrt(varianceA*varianceB)};
}
const percentile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.min(values.length-1,Math.floor(values.length*p))];
for(const[name,hash]of Object.entries(sources))assert.equal(sha(await readFile(resolve(source,name))),hash);
const report={status:'PASS_BOUNDED_AREA_SURROGATE_DIAGNOSTIC',evidenceTier:'DIAGNOSTIC_ONLY',sourceHashes:sources,
 states:rows.length,playerAreas:values.length,canonicalTimeoutStates:skipped,metrics,
 timing:{cheapP50Ms:percentile(rows.map(r=>r.cheapMs),0.5),cheapP95Ms:percentile(rows.map(r=>r.cheapMs),0.95),
  canonicalP50Ms:percentile(rows.map(r=>r.canonicalMs),0.5),canonicalP95Ms:percentile(rows.map(r=>r.canonicalMs),0.95)},rows,
 command:process.argv.join(' '),limitations:['Selected size-5 pilot states and at most first/last three legal actions per state.',
  'Enclosure and nodeHull are heuristic estimates, not exact canonical area or safe pruning bounds.',
  'Area correlation is not evidence of winning strength. Terminal outcome labels must retain canonical scoring.']};
await writeFile(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({out,sha256:sha(await readFile(out)),states:rows.length,playerAreas:values.length,skipped,metrics,timing:report.timing},null,2));
