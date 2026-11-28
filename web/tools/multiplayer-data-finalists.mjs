import { readFile,mkdir } from 'node:fs/promises';
import { resolve,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json,seal,unseal,sha,atomic,immutable,lease,loadRuntime,identityFiles,sourceNames,modelCatalog,modelFromSpec,restoreEngine,outcome } from './multiplayer-data-lib.mjs';
const self=fileURLToPath(import.meta.url),root=resolve(dirname(self),'../..'),option=(k,f)=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:f;
const run=resolve(option('--run-root','local_artifacts/multiplayer-20261022/parent-finalists')),configPath=resolve(option('--config','web/tools/configs/multiplayer-data-finalists.json'));
let cp,identity,unlock;
const progress=async status=>atomic(resolve(run,'progress.json'),{status,identity,progress_units:cp?.steps??0});
try {
  await mkdir(run,{recursive:true});unlock=await lease(run);
  const config=await json(configPath),sources=resolve(root,config.sources),runtime=await loadRuntime(sources),catalog=await modelCatalog(resolve(root,'web/web前端/assets/research-ai'));
  const models=await Promise.all(config.models.map(id=>modelFromSpec(runtime,catalog.find(m=>m.id===id))));
  const files=await identityFiles([self,resolve(dirname(self),'multiplayer-data-lib.mjs'),configPath,...sourceNames.map(n=>resolve(sources,n)),...config.models.map(id=>catalog.find(m=>m.id===id).assetPath)]);identity=sha(JSON.stringify(files));
  const previous=await json(resolve(run,'checkpoint.json'),true);cp=previous?unseal(previous):{identity,steps:0,completed:[],current:null};assert(cp.identity===identity,'Identity drift');
  for(const record of cp.completed){const bytes=await readFile(resolve(run,record.path));assert(sha(bytes)===record.sha256,'Receipt changed');unseal(JSON.parse(bytes));}
  const tasks=[];for(let a=0;a<models.length;a++)for(let b=a+1;b<models.length;b++)for(const size of config.sizes)for(const seat of [0,1])tasks.push({id:`${a}-${b}-s${size}-seat${seat}`,a,b,size,seat});
  for(const task of tasks) {
    if(cp.completed.some(g=>g.id===task.id))continue;
    if(!cp.current)cp.current={id:task.id,actions:[],state:runtime.serializeEngineState(new runtime.GameEngine({gridSize:task.size,playerCount:2,rulesVersion:'territory-v2',deferTerritoryUpdates:true}))};
    assert(cp.current.id===task.id,'Task order drift');
    const engine=restoreEngine(runtime,cp.current.state),agents=models.map(m=>new runtime.NeuralPUCTAI(m,{simulations:config.simulations,cPuct:1.5}));
    while(!engine.gameOver&&cp.current.actions.length<config.maxSteps) {
      const marker=await readFile(resolve(run,'STOP')).catch(()=>null)?'STOPPED':await readFile(resolve(run,'PAUSE')).catch(()=>null)?'PAUSED':null;
      if(marker){await progress(marker);process.exitCode=75;break;}
      const player=engine.currentPlayer,index=engine.activePlayers[task.seat]===player?task.a:task.b,move=agents[index].getTopMoves(engine,player,1)[0];
      const point=move?.point??null;assert((point===null?engine.skipTurn():engine.playMove(point)).success,'Illegal action');
      cp.current.actions.push({player,point});cp.current.state=runtime.serializeEngineState(engine);cp.steps++;
      await atomic(resolve(run,'checkpoint.json'),seal(cp));await progress('RUNNING');
      if(cp.steps===Number(option('--crash-after','-1'))&&!await json(resolve(run,'crash.json'),true)){await atomic(resolve(run,'crash.json'),{steps:cp.steps});process.exit(86);}
    }
    if(process.exitCode===75)break;
    const result=outcome(engine),game=seal({...task,actions:cp.current.actions,terminal:engine.gameOver,outcome:result,modelA:models[task.a].spec.id,modelB:models[task.b].spec.id,scoreA:result?.shares[engine.activePlayers[task.seat]]??null});
    const path=`games/${task.id}.json`;await immutable(resolve(run,path),game);cp.completed.push({id:task.id,path,sha256:sha(await readFile(resolve(run,path))),a:game.modelA,b:game.modelB,scoreA:game.scoreA,terminal:game.terminal});cp.current=null;await atomic(resolve(run,'checkpoint.json'),seal(cp));
  }
  if(process.exitCode!==75) {
    const ranking=config.models.map(id=>{const games=cp.completed.filter(g=>g.terminal&&(g.a===id||g.b===id)),points=games.reduce((s,g)=>s+(g.a===id?g.scoreA:1-g.scoreA),0);return{id,games:games.length,points,score:points/games.length};}).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
    await immutable(resolve(run,'manifest.json'),seal({status:'COMPLETE',evidenceTier:'PILOT-ONLY',identity,source_hashes:files,config,games:cp.completed,ranking,selected:ranking[0].id,boundaries:'Development tie-break between the three screening leaders only; not a global strength proof.'}));await progress('COMPLETE');
  }
}catch(error){if(identity)await progress('FATAL').catch(()=>{});console.error(error.stack);process.exitCode=error.code==='EADDRINUSE'?76:78;}finally{if(unlock)await unlock();}
function assert(value,message){if(!value)throw new Error(message);}
