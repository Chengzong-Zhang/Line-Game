import { readFile,writeFile,mkdir,readdir,rename } from 'node:fs/promises';
import { resolve,dirname,relative,sep } from 'node:path';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { json,seal,unseal,sha,atomic,immutable,lease,loadRuntime,identityFiles,restoreEngine,outcome } from './multiplayer-data-lib.mjs';
import { requireExplicitMove } from './multiplayer-data-eval-actions.mjs';
const self=fileURLToPath(import.meta.url),root=resolve(dirname(self),'../..'),option=(k,f)=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:f;
const run=resolve(option('--run-root','local_artifacts/multiplayer-20261022/runtime-pilot-v2')),configPath=resolve(option('--config','web/tools/configs/multiplayer-data-runtime-pilot-v2.json')),source=resolve(run,'frozen');
const names=['GameEngine.js','AIEngine.js','AIStateProtocol.js','ResearchAI.js','MultiplayerSearch.js','MultiplayerModel.js','MultiplayerRuntime.js','ThreePlayerRuntime.js','ThreePlayerModels.js','ThreePlayerAI.js','ThreePlayerSearchAI.js','ThreePlayerSearchOptions.js','HexPlayerAI.js','MultiplayerRollout.js'];
let cp,identity,unlock;
const progress=async status=>atomic(resolve(run,'progress.json'),{status,identity,progress_units:cp?.steps??0,games:cp?.completed.length??0});
async function freeze(config) {
  await mkdir(source,{recursive:true});const files={};
  async function copy(from,to){const bytes=await readFile(from),old=await readFile(to).catch(e=>e.code==='ENOENT'?null:Promise.reject(e));if(old&&sha(old)!==sha(bytes))throw new Error('Do not overwrite a frozen runtime');await mkdir(dirname(to),{recursive:true});if(!old)await writeFile(to,bytes);files[relative(source,to)]=sha(bytes);}
  for(const name of names)await copy(resolve(root,'web/web前端',name),resolve(source,name));
  await writeFile(resolve(source,'package.json'),'{"type":"module"}\n');
  if(!config.fixture) {
    const assets=resolve(root,'web/web前端/assets/research-ai');
    for(const name of await readdir(assets))if(name.endsWith('.json'))await copy(resolve(assets,name),resolve(source,'assets/research-ai',name));
    for(const name of await readdir(resolve(assets,'multiplayer-v1')))if(/\.(json|f32)$/.test(name))await copy(resolve(assets,'multiplayer-v1',name),resolve(source,'assets/research-ai/multiplayer-v1',name));
  }
  await immutable(resolve(run,'frozen-files.json'),seal(files));return files;
}
function percentile(values,p){return values.length?[...values].sort((a,b)=>a-b)[Math.min(values.length-1,Math.floor(p*(values.length-1)))]:null;}
async function isolateIncompleteWrites(directory=run) {
  for(const entry of await readdir(directory,{withFileTypes:true})) {
    if(entry.name==='interrupted-writes'||entry.name==='frozen')continue;
    const path=resolve(directory,entry.name);
    if(entry.isDirectory())await isolateIncompleteWrites(path);
    else if(entry.isFile()&&entry.name.endsWith('.tmp')) {
      const destination=resolve(run,'interrupted-writes',`${Date.now()}-${relative(run,path).replaceAll(sep,'_')}`);
      if(relative(run,path).startsWith('..')||relative(run,destination).startsWith('..'))throw new Error('Temporary evidence outside run root');
      await mkdir(dirname(destination),{recursive:true});await rename(path,destination);
    }
  }
}
try {
  await mkdir(run,{recursive:true});unlock=await lease(run);await isolateIncompleteWrites();const config=await json(configPath);
  const frozen=process.argv.includes('--freeze')?await freeze(config):unseal(await json(resolve(run,'frozen-files.json')));
  if(process.argv.includes('--prepare-only')){console.log(JSON.stringify({runRoot:run,frozenFiles:Object.keys(frozen).length}));process.exit(0);}
  for(const [name,hash]of Object.entries(frozen))if(sha(await readFile(resolve(source,name)))!==hash)throw new Error('Frozen runtime drift');
  const files=await identityFiles([self,resolve(dirname(self),'multiplayer-data-lib.mjs'),resolve(dirname(self),'multiplayer-data-eval-actions.mjs'),configPath,...Object.keys(frozen).map(n=>resolve(source,n))]);identity=sha(JSON.stringify(files));
  const runtime=await loadRuntime(source),previous=await json(resolve(run,'checkpoint.json'),true);cp=previous?unseal(previous):{identity,steps:0,completed:[],current:null};if(cp.identity!==identity)throw new Error('Evaluation identity drift');
  for(const g of cp.completed){const bytes=await readFile(resolve(run,g.path));if(sha(bytes)!==g.sha256)throw new Error('Changed completed game');unseal(JSON.parse(bytes));}
  let module;
  if(!config.fixture) {
    globalThis.fetch=async input=>{
      const url=new URL(input),path=fileURLToPath(url),key=relative(source,path),under=relative(resolve(source,'assets/research-ai'),path);
      if(url.protocol!=='file:'||under.startsWith('..')||under.startsWith(sep)||!Object.hasOwn(frozen,key))throw new Error('Fetch outside frozen asset whitelist');
      const bytes=await readFile(path);if(sha(bytes)!==frozen[key])throw new Error('Frozen asset hash changed');return new Response(bytes,{status:200});
    };
    module=await import(pathToFileURL(resolve(source,'MultiplayerRuntime.js')).href);
  }
  const sizes=config.gridSizes??[config.gridSize];
  const tasks=config.matchups.flatMap(([challenger,opponent])=>sizes.flatMap(gridSize=>config.playerCounts.flatMap(players=>[0,players-1].map(seat=>({id:`${challenger}-vs-${opponent}-${config.gridSizes?`s${gridSize}-`:''}p${players}-seat${seat}`,challenger,opponent,gridSize,players,seat})))));
  for(const task of tasks) {
    if(cp.completed.some(g=>g.id===task.id))continue;
    if(!cp.current)cp.current={id:task.id,count:0,state:runtime.serializeEngineState(new runtime.GameEngine({gridSize:task.gridSize,playerCount:task.players,rulesVersion:'territory-v2',deferTerritoryUpdates:true}))};
    if(cp.current.id!==task.id)throw new Error('Game order drift');let engine=restoreEngine(runtime,cp.current.state);
    const agents={};for(const tier of new Set([task.challenger,task.opponent])){
      agents[tier]=config.fixture?{modelInfo:{id:`fixture-${tier}`},ai:{getTopMoves:e=>{const point=e.getLegalMoves()[0]?.point??null;return[{type:point===null?'pass':'move',point}];}}}:await module.loadMultiplayerRuntime(`multiplayer-${tier}-v1`,engine);
      if(agents[tier].modelInfo?.id!==(config.fixture?`fixture-${tier}`:`multiplayer-${tier}-v1`))throw new Error('Runtime model identity mismatch');
    }
    while(!engine.gameOver&&cp.current.count<config.maxSteps) {
      const marker=await readFile(resolve(run,'STOP')).catch(()=>null)?'STOPPED':await readFile(resolve(run,'PAUSE')).catch(()=>null)?'PAUSED':null;
      if(marker){await progress(marker);process.exitCode=75;break;}
      const ordinal=cp.current.count,path=resolve(run,'steps',task.id,`${String(ordinal).padStart(5,'0')}.json`),orphan=await json(path,true);let step;
      if(orphan){step=unseal(orphan);if(step.id!==task.id||step.ordinal!==ordinal)throw new Error('Step identity');engine=restoreEngine(runtime,step.after);}
      else {
        const player=engine.currentPlayer,tier=engine.activePlayers[task.seat]===player?task.challenger:task.opponent,before=runtime.serializeEngineState(engine),start=performance.now();
        const move=requireExplicitMove(agents[tier].ai.getTopMoves(engine,player,1),engine),elapsed=config.fixture?0:performance.now()-start;
        if(JSON.stringify(before)!==JSON.stringify(runtime.serializeEngineState(engine)))throw new Error('Runtime changed caller state');
        const point=move.point;if(!(point===null?engine.skipTurn():engine.playMove(point)).success)throw new Error('Runtime action illegal');
        step={id:task.id,ordinal,player,tier,modelId:agents[tier].modelInfo.id,point,elapsedMs:elapsed,search:config.fixture?null:agents[tier].ai.lastSearch??null,after:runtime.serializeEngineState(engine)};await immutable(path,seal(step));
      }
      cp.current.count++;cp.current.state=step.after;cp.steps++;await atomic(resolve(run,'checkpoint.json'),seal(cp));await progress('RUNNING');
      if(cp.steps===Number(option('--crash-after','-1'))&&!await json(resolve(run,'crash.json'),true)){await atomic(resolve(run,'crash.json'),{steps:cp.steps});process.exit(86);}
    }
    if(process.exitCode===75)break;
    const steps=[];for(let i=0;i<cp.current.count;i++)steps.push(unseal(await json(resolve(run,'steps',task.id,`${String(i).padStart(5,'0')}.json`))));
    const result=outcome(engine),game=seal({...task,models:Object.fromEntries(Object.entries(agents).map(([tier,runtime])=>[tier,runtime.modelInfo])),actions:steps.map(({after,...step})=>step),terminal:engine.gameOver,truncated:!engine.gameOver,outcome:result,challengerScore:result?.shares[engine.activePlayers[task.seat]]??null});
    const path=`games/${task.id}.json`;await immutable(resolve(run,path),game);cp.completed.push({id:task.id,path,sha256:sha(await readFile(resolve(run,path))),terminal:game.terminal,challenger:task.challenger,opponent:task.opponent,players:task.players,seat:task.seat,challengerScore:game.challengerScore});cp.current=null;await atomic(resolve(run,'checkpoint.json'),seal(cp));
  }
  if(process.exitCode!==75) {
    const timings={};for(const g of cp.completed)for(const action of (await json(resolve(run,g.path))).actions)(timings[action.tier]??=[]).push(action.elapsedMs);
    const summary={status:'COMPLETE',evidenceTier:'PILOT-ONLY',identity,source_hashes:files,config,games:cp.completed,latency:Object.fromEntries(Object.entries(timings).map(([tier,times])=>[tier,{moves:times.length,p50:percentile(times,.5),p95:percentile(times,.95),max:Math.max(...times),over1s:times.filter(t=>t>1000).length}])),matchups:config.matchups.map(([challenger,opponent])=>{const all=cp.completed.filter(g=>g.challenger===challenger&&g.opponent===opponent),terminal=all.filter(g=>g.terminal);return{challenger,opponent,terminal:terminal.length,truncated:all.length-terminal.length,points:terminal.reduce((s,g)=>s+g.challengerScore,0),meanShare:terminal.length?terminal.reduce((s,g)=>s+g.challengerScore,0)/terminal.length:null};}),boundaries:'Production runtime budgets on the configured board sizes only. Time-limited searches can vary with machine load. Truncated games are excluded from strength denominators. This pilot does not establish all-board/seat strength or a one-second worst-case guarantee.'};
    await immutable(resolve(run,'manifest.json'),seal(summary));await progress('COMPLETE');
  }
}catch(error){if(identity)await progress('FATAL').catch(()=>{});console.error(error.stack);process.exitCode=error.code==='EADDRINUSE'?76:78;}finally{if(unlock)await unlock();}
