import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { resolve,dirname } from 'node:path';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { json,seal,unseal,sha,atomic,immutable,lease,loadRuntime,identityFiles,sourceNames,modelCatalog,modelFromSpec,restoreEngine,outcome } from './multiplayer-data-lib.mjs';
import { requireExplicitMove } from './multiplayer-data-eval-actions.mjs';
const self=fileURLToPath(import.meta.url),root=resolve(dirname(self),'../..'),option=(k,f)=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:f,run=resolve(option('--run-root','local_artifacts/multiplayer-20261022/remaining-screen')),configPath=resolve(option('--config','web/tools/configs/multiplayer-data-complete-screen.json'));
let cp,identity,unlock;const progress=async status=>atomic(resolve(run,'progress.json'),{status,identity,progress_units:cp?.steps??0,games:cp?.completed.length??0});
try {
  await mkdir(run,{recursive:true});unlock=await lease(run);const config=await json(configPath),source=resolve(root,config.sources),runtime=await loadRuntime(source),assets=resolve(root,'web/web前端/assets/research-ai');
  const manifestPaths=['manifest.json','transfer-v1/manifest.json','model-free-manifest.json'].map(p=>resolve(assets,p));
  const mlpManifest=await json(manifestPaths[2]);let selected=[...(await modelCatalog(assets)).filter(m=>m.model_kind==='padded_cnn'),...mlpManifest.models.map(m=>({...m,assetPath:resolve(assets,m.asset)}))];
  if(config.fixture)selected=selected.filter(m=>m.model_family==='dqn');
  const mlpSource=resolve(run,'frozen/ModelFreeAI.js');await mkdir(dirname(mlpSource),{recursive:true});
  if(!await readFile(mlpSource).catch(()=>null))await writeFile(mlpSource,await readFile(resolve(root,'web/web前端/ModelFreeAI.js')));
  await writeFile(resolve(run,'frozen/package.json'),'{"type":"module"}\n');
  const files=await identityFiles([self,resolve(dirname(self),'multiplayer-data-lib.mjs'),resolve(dirname(self),'multiplayer-data-eval-actions.mjs'),configPath,mlpSource,...manifestPaths,...sourceNames.map(n=>resolve(source,n)),...selected.map(m=>m.assetPath)]);identity=sha(JSON.stringify(files));
  const blobs=new Map();for(const spec of selected){const bytes=await readFile(spec.assetPath);if(sha(bytes)!==spec.asset_sha256)throw new Error('Model asset changed');blobs.set(new URL(`./assets/research-ai/${spec.asset}`,pathToFileURL(mlpSource)).href,bytes);}
  const manifestURL=new URL('./assets/research-ai/model-free-manifest.json',pathToFileURL(mlpSource)).href;
  globalThis.fetch=async input=>{const url=String(input);if(url===manifestURL)return new Response(JSON.stringify(mlpManifest));const bytes=blobs.get(url);if(!bytes)throw new Error('Fetch outside frozen model whitelist');return new Response(bytes);};
  const mlp=await import(pathToFileURL(mlpSource).href),policies=new Map();for(const spec of selected)policies.set(spec.id,spec.model_kind?new runtime.NeuralPUCTAI(await modelFromSpec(runtime,spec),{simulations:config.neuralSimulations,cPuct:1.5}):new mlp.ModelFreeAI(await mlp.loadModelFreeModel(spec.id)));
  const old=await json(resolve(run,'checkpoint.json'),true);cp=old?unseal(old):{identity,steps:0,completed:[],current:null};if(cp.identity!==identity)throw new Error('Screen identity drift');
  for(const record of cp.completed){const bytes=await readFile(resolve(run,record.path));if(sha(bytes)!==record.sha256)throw new Error('Completed game changed');unseal(JSON.parse(bytes));}
  const tasks=selected.flatMap((model,index)=>config.sizes.flatMap(size=>[0,1].map(seat=>({id:`extra-${index}-s${size}-seat${seat}`,modelId:model.id,gridSize:size,playerCount:2,seat}))));
  for(const task of tasks) {
    if(cp.completed.some(g=>g.id===task.id))continue;
    if(!cp.current)cp.current={id:task.id,actions:[],state:runtime.serializeEngineState(new runtime.GameEngine({gridSize:task.gridSize,playerCount:2,rulesVersion:'territory-v2',deferTerritoryUpdates:true}))};
    if(cp.current.id!==task.id)throw new Error('Task order drift');const engine=restoreEngine(runtime,cp.current.state),teacher=new runtime.MultiplayerMinimaxAI({depth:config.teacherDepth,timeMs:Infinity,nodeBudget:config.teacherNodes,exactScores:true});
    while(!engine.gameOver&&cp.current.actions.length<config.maxSteps) {
      const marker=await readFile(resolve(run,'STOP')).catch(()=>null)?'STOPPED':await readFile(resolve(run,'PAUSE')).catch(()=>null)?'PAUSED':null;if(marker){await progress(marker);process.exitCode=75;break;}
      const player=engine.currentPlayer,candidate=engine.activePlayers[task.seat]===player,legal=engine.getLegalMoves(player);
      const move=legal.length?requireExplicitMove((candidate?policies.get(task.modelId):teacher).getTopMoves(engine,player,1),engine):{type:'pass',point:null};
      if(!(move.point===null?engine.skipTurn():engine.playMove(move.point)).success)throw new Error('Illegal screen action');
      cp.current.actions.push({player,point:move.point});cp.current.state=runtime.serializeEngineState(engine);cp.steps++;await atomic(resolve(run,'checkpoint.json'),seal(cp));await progress('RUNNING');
      if(cp.steps===Number(option('--crash-after','-1'))&&!await json(resolve(run,'crash.json'),true)){await atomic(resolve(run,'crash.json'),{steps:cp.steps});process.exit(86);}
    }
    if(process.exitCode===75)break;
    const result=outcome(engine),game=seal({...task,actions:cp.current.actions,terminal:engine.gameOver,truncated:!engine.gameOver,outcome:result,modelScore:result?.shares[engine.activePlayers[task.seat]]??null}),path=`games/${task.id}.json`;
    await immutable(resolve(run,path),game);cp.completed.push({id:task.id,path,sha256:sha(await readFile(resolve(run,path))),modelId:task.modelId,terminal:game.terminal,modelScore:game.modelScore});cp.current=null;await atomic(resolve(run,'checkpoint.json'),seal(cp));
  }
  if(process.exitCode!==75) {
    const ranking=selected.map(m=>{const games=cp.completed.filter(g=>g.modelId===m.id),terminal=games.filter(g=>g.terminal);return{id:m.id,model_kind:m.model_kind??m.model_family,asset_sha256:m.asset_sha256,games:terminal.length,truncated:games.length-terminal.length,score:terminal.length?terminal.reduce((s,g)=>s+g.modelScore,0)/terminal.length:null};}).sort((a,b)=>(b.score??-1)-(a.score??-1)||a.id.localeCompare(b.id));
    await immutable(resolve(run,'manifest.json'),seal({status:'COMPLETE',evidenceTier:'PILOT-ONLY',identity,source_hashes:files,config,games:cp.completed,ranking,boundaries:'Additional four CNN and five model-free shipped models under the original GNN screening rule/search protocol. Neural PUCT uses four simulations; model-free uses its shipped greedy adapter and does not acquire fictitious PUCT search. Small development screen only.'}));await progress('COMPLETE');
  }
}catch(error){if(identity)await progress('FATAL').catch(()=>{});console.error(error.stack);process.exitCode=error.code==='EADDRINUSE'?76:78;}finally{if(unlock)await unlock();}
