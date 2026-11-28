import { readFile, open, mkdir, rename } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { canonical, randomGenerator, seedFor, sha256, checked } from './three-player-arena-lib.mjs';
export { sha256, canonical, checked, validateChecked, readChecked, exists, randomGenerator, seedFor } from './three-player-arena-lib.mjs';
// Windows readers/scanners can briefly hold a rename target. Keep the complete
// fsynced temporary write and retry with a bounded backoff; never delete evidence.
export async function atomic(path,value){
  await mkdir(dirname(path),{recursive:true});
  const temporary=`${path}.tmp-${process.pid}`, file=await open(temporary,'w');
  try{await file.writeFile(`${JSON.stringify(checked(value),null,2)}\n`);await file.sync();}
  finally{await file.close();}
  for(let attempt=0;;attempt++){
    try{await rename(temporary,path);break;}
    catch(error){
      if(attempt>=15||!['EPERM','EBUSY','EACCES'].includes(error.code))throw error;
      await new Promise(done=>setTimeout(done,Math.min(250,25*2**attempt)));
    }
  }
}
export const PLAYERS = ['BLACK','WHITE','PURPLE','GREEN','ORANGE','CYAN'];
export function validateCandidateParent(candidateBytes, baselineBytes){
  const candidate=JSON.parse(candidateBytes),baseline=JSON.parse(baselineBytes);
  if(candidate.parent?.id!==baseline.id || candidate.parent?.sha256!==sha256(baselineBytes)
    ||candidate.parent?.payload_sha256!==baseline.integrity?.payload_sha256
    ||canonical(candidate.weights)!==canonical(baseline.weights)||canonical(candidate.features)!==canonical(baseline.features)
    ||candidate.temperature!==baseline.temperature)throw new Error('INVALID candidate parent binding');
}
export function validateConfig(c) {
  if(c.schema!=='lifeline-hex-search-arena-v4'||c.version!==1||!['CALIBRATION','DEVELOPMENT','FINAL','RECOVERY_TEST'].includes(c.stage)
    ||!Array.isArray(c.sizes)||!c.sizes.length||c.sizes.some(n=>![5,7].includes(n))||new Set(c.sizes).size!==c.sizes.length
    ||!Array.isArray(c.counts)||!c.counts.length||c.counts.some(n=>![4,5,6].includes(n))||new Set(c.counts).size!==c.counts.length
    ||!(c.starters==='all'||Array.isArray(c.starters)&&c.starters.length&&new Set(c.starters).size===c.starters.length&&c.starters.every(p=>PLAYERS.slice(0,Math.min(...c.counts)).includes(p)))
    ||!Number.isInteger(c.prefixesPerCell)||c.prefixesPerCell<1||c.prefixesPerCell>10
    ||!Number.isInteger(c.prefixMoves)||c.prefixMoves<0||c.prefixMoves>30
    ||!Number.isInteger(c.maxActions)||c.maxActions<1||c.maxActions>3000
    ||!Number.isFinite(c.maxGameSeconds)||c.maxGameSeconds<=0||c.maxGameSeconds>900
    ||!Number.isFinite(c.totalBudgetSeconds)||c.totalBudgetSeconds<=0||c.totalBudgetSeconds>14400
    ||!['control','paired'].includes(c.lineups)||typeof c.seedNamespace!=='string'||!c.seedNamespace)
    throw new Error('INVALID hex v4 config');
  if(c.stage==='FINAL'&&(canonical(c.sizes)!=='[5,7]'||canonical(c.counts)!=='[4,5,6]'||c.starters!=='all'
    ||c.prefixesPerCell!==1||c.prefixMoves!==12||c.lineups!=='paired'
    ||c.promotion?.minimumMeanDelta!==0.04||c.promotion?.minimumGroupDelta!==-0.05||c.promotion?.bootstrapReplicates!==10000))
    throw new Error('INVALID preregistered hex v4 FINAL');
  return c;
}
export function buildUnits(c){
  const units=[];
  for(const size of c.sizes)for(const count of c.counts){
    const players=PLAYERS.slice(0,count);
    for(const startPlayer of c.starters==='all'?players:c.starters)for(let repetition=0;repetition<c.prefixesPerCell;repetition++){
      const cluster=`n${size}-c${count}-${startPlayer.toLowerCase()}-p${repetition}`;
      const base={cluster,size,count,startPlayer,repetition,seed:seedFor(`${c.seedNamespace}/${cluster}`)};
      units.push({...base,id:`${cluster}-control`,lineup:'control',candidateSeats:[]});
      if(c.lineups==='paired'){
        units.push({...base,id:`${cluster}-single`,lineup:'single',candidateSeats:[startPlayer]});
        units.push({...base,id:`${cluster}-multi`,lineup:'multi',candidateSeats:players.filter(p=>p!==startPlayer)});
      }
    }
  }
  return units;
}
export async function loadRuntime(directory){
  const moduleUrl=s=>`data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
  const engine=moduleUrl(await readFile(resolve(directory,'GameEngine.js'),'utf8'));
  const ai=moduleUrl((await readFile(resolve(directory,'AIEngine.js'),'utf8')).replace(/(["'])\.\/GameEngine\.js(?:\?[^"']*)?\1/g,JSON.stringify(engine)));
  const policy=moduleUrl((await readFile(resolve(directory,'HexPlayerAI.js'),'utf8'))
    .replace(/(["'])\.\/AIEngine\.js(?:\?[^"']*)?\1/g,JSON.stringify(ai))
    .replaceAll('import.meta.url',JSON.stringify('file:///frozen-hex-v4/HexPlayerAI.js')));
  const search=moduleUrl((await readFile(resolve(directory,'HexSearchAI.js'),'utf8'))
    .replace(/(["'])\.\/AIEngine\.js(?:\?[^"']*)?\1/g,JSON.stringify(ai))
    .replace(/(["'])\.\/GameEngine\.js(?:\?[^"']*)?\1/g,JSON.stringify(engine))
    .replace(/(["'])\.\/HexPlayerAI\.js(?:\?[^"']*)?\1/g,JSON.stringify(policy)));
  return {...await import(engine),...await import(policy),...await import(search)};
}
export function newEngine(runtime,unit){
  const engine=new runtime.GameEngine({gridSize:unit.size,playerCount:unit.count,rulesVersion:'territory-v2',startPlayer:unit.startPlayer});
  engine._isReplayingBatch=true;
  return engine;
}
export function validActionShape(action){
  return action!==null && typeof action==='object' && PLAYERS.includes(action.actor)
    && (action.type==='skip'||action.type==='move'&&Array.isArray(action.point)
      &&action.point.length===2&&action.point.every(Number.isInteger));
}
export function applyAction(engine,action){
  if(!validActionShape(action))throw new Error('INVALID action shape');
  if(action.actor!==engine.currentPlayer||engine.gameOver)throw new Error('INVALID actor/terminal');
  if(action.type==='skip'&&engine.getLegalMoves().length)throw new Error('INVALID non-forced skip');
  const result=action.type==='move'?engine.playMove(action.point):action.type==='skip'?engine.skipTurn():{success:false};
  if(!result.success)throw new Error(`INVALID action ${result.reason??action.type}`);
}
export function createPrefix(runtime,unit,config){
  const engine=newEngine(runtime,unit),random=randomGenerator(unit.seed),actions=[];
  for(let i=0;i<config.prefixMoves&&!engine.gameOver;i++){
    const legal=engine.getLegalMoves(),point=legal.length?legal[Math.floor(random()*legal.length)].point:null;
    const action={actor:engine.currentPlayer,type:point?'move':'skip',...(point?{point:[...point]}:{})};
    applyAction(engine,action);actions.push(action);
  }
  return actions;
}
export function terminalMetrics(engine){
  if(!engine.gameOver)return null;
  // This forces canonical area even if a production Worker suppressed its instance updater.
  Object.getPrototypeOf(engine)._updateTerritories.call(engine);
  const players=engine.activePlayers;
  const areas=Object.fromEntries(players.map(p=>[p,engine.cachedTerritories[p].area]));
  const winners=players.filter(p=>areas[p]===Math.max(...Object.values(areas)));
  return {areas,winners,sharedWin:Object.fromEntries(players.map(p=>[p,winners.includes(p)?1/winners.length:0])),
    pairwise:Object.fromEntries(players.map(p=>[p,players.filter(q=>q!==p).reduce((sum,q)=>sum+(areas[p]>areas[q]?1:areas[p]===areas[q]?0.5:0),0)/(players.length-1)]))};
}
const mean=xs=>xs.reduce((s,x)=>s+x,0)/(xs.length||1);
export function summarize(records,c){
  records=[...records].sort((a,b)=>a.unit.id.localeCompare(b.unit.id,'en'));
  const controls=new Map(records.filter(r=>r.unit.lineup==='control').map(r=>[r.unit.cluster,r]));
  const rows=records.filter(r=>r.unit.lineup!=='control'&&r.terminal&&controls.get(r.unit.cluster)?.terminal).map(r=>({
    cluster:r.unit.cluster,size:r.unit.size,count:r.unit.count,lineup:r.unit.lineup,startPlayer:r.unit.startPlayer,
    delta:mean(r.unit.candidateSeats.map(p=>r.metrics.sharedWin[p]-controls.get(r.unit.cluster).metrics.sharedWin[p]))}));
  const clusters=[...new Set(rows.map(r=>r.cluster))].map(cluster=>{
    const rs=rows.filter(r=>r.cluster===cluster);return {cluster,size:rs[0].size,count:rs[0].count,meanDelta:mean(rs.map(r=>r.delta)),games:rs.length};
  });
  const cells=c.sizes.flatMap(size=>c.counts.map(count=>({size,count,rows:clusters.filter(r=>r.size===size&&r.count===count)})));
  // Size x player-count cells have equal weight; 6-seat cells are not given more weight merely because they have more starters.
  const delta=mean(cells.map(cell=>mean(cell.rows.map(r=>r.meanDelta))));
  const random=randomGenerator(seedFor(`${c.seedNamespace}/cluster-bootstrap`)),bootstrap=[];
  for(let b=0;b<(c.promotion?.bootstrapReplicates??1000)&&clusters.length;b++){
    bootstrap.push(mean(cells.map(cell=>mean(cell.rows.map(()=>cell.rows[Math.floor(random()*cell.rows.length)].meanDelta)))));
  }
  bootstrap.sort((a,b)=>a-b);
  const ci=bootstrap.length?[bootstrap[Math.floor(.025*bootstrap.length)],bootstrap[Math.min(bootstrap.length-1,Math.floor(.975*bootstrap.length))]]:null;
  const group=(field,values)=>Object.fromEntries(values.map(value=>{
    const cellMeans=c.sizes.flatMap(size=>c.counts.map(count=>rows.filter(r=>r.size===size&&r.count===count&&String(r[field])===String(value))))
      .filter(rs=>rs.length).map(rs=>mean(rs.map(r=>r.delta)));
    return [value,{games:rows.filter(r=>String(r[field])===String(value)).length,meanDelta:mean(cellMeans)}];
  }));
  const bySize=group('size',c.sizes),byCount=group('count',c.counts),byLineup=group('lineup',['single','multi']);
  const planned=buildUnits(c).length,complete=records.length===planned&&records.every(r=>r.terminal);
  const checks={allTerminal:complete,minimumMean:delta>=(c.promotion?.minimumMeanDelta??.04),positiveLower95:ci?.[0]>0,
    eachSize:Object.values(bySize).every(r=>r.meanDelta>=(c.promotion?.minimumGroupDelta??-.05)),
    eachCount:Object.values(byCount).every(r=>r.meanDelta>=(c.promotion?.minimumGroupDelta??-.05)),
    eachLineup:Object.values(byLineup).every(r=>r.meanDelta>=0)};
  return {stage:c.stage,plannedGames:planned,completedGames:records.length,terminalGames:records.filter(r=>r.terminal).length,
    truncatedGames:records.filter(r=>!r.terminal).length,complete,clusters:clusters.length,clusterResults:clusters,
    meanDelta:delta,clusterBootstrap95:ci,bySize,byCount,byLineup,checks,
    promotionPass:c.stage==='FINAL'&&clusters.length===30&&clusters.every(r=>r.games===2)&&Object.values(checks).every(Boolean),
    statisticalUnit:'Paired random-prefix cluster; control/single/multi share prefix; bootstrap within size x count, six cells weighted equally',
    evidenceTier:'Application evaluation, bounded to frozen candidate/opponent/seeds/sizes'};
}
