import { rejectRetiredTrainingEntry } from "./training-policy-v1.mjs";
import { readFile, mkdir, copyFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha, seal, unseal, json, atomic, immutable, lease, rng, choose, softmax, freezeRuntime, loadRuntime, identityFiles, quarantineTemps, encode, restoreEngine, outcome, modelCatalog, modelFromSpec, sourceNames } from './multiplayer-data-lib.mjs';

const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'../..');
const option=(key,fallback)=>process.argv.includes(key)?process.argv[process.argv.indexOf(key)+1]:fallback;
const runRoot=resolve(option('--run-root','local_artifacts/multiplayer-20261022/data'));
const configPath=resolve(option('--config','web/tools/configs/multiplayer-data-pilot.json'));
const source=resolve(option('--sources',resolve(runRoot,'frozen')));
let cp,identity,release;
async function progress(status) { await atomic(resolve(runRoot,'progress.json'),{status,identity,progress_units:cp?.steps??0,episodes:cp?.completed.length??0}); }
const stepPath=(id,i)=>resolve(runRoot,'steps',id,`${String(i).padStart(5,'0')}.json`);
async function run() {
  rejectRetiredTrainingEntry("multiplayer-data-run-v1");
  await mkdir(runRoot,{recursive:true}); release=await lease(runRoot); await quarantineTemps(runRoot);
  const config=await json(configPath);
  if(config.schema!=='lifeline-multiplayer-data-config-v1') throw new Error('Unsupported data config');
  if(process.argv.includes('--freeze')) await freezeRuntime(resolve(root,'web/web前端'),source);
  const catalog=await modelCatalog(resolve(root,'web/web前端/assets/research-ai'));
  const selected=catalog.filter(x=>x.model_kind.endsWith('gnn'));
  const files=await identityFiles([configPath,fileURLToPath(import.meta.url),resolve(here,'multiplayer-data-lib.mjs'),...sourceNames.map(n=>resolve(source,n)),resolve(root,'web/web前端/assets/research-ai/three-player-policy-v1.json'),...(config.mode==='selection'?[resolve(root,'web/web前端/assets/research-ai/manifest.json'),resolve(root,'web/web前端/assets/research-ai/transfer-v1/manifest.json'),...selected.map(m=>m.assetPath)]:[])]);
  identity=sha(JSON.stringify(files));
  const runtime=await loadRuntime(source),weights=(await json(resolve(root,'web/web前端/assets/research-ai/three-player-policy-v1.json'))).weights;
  const tasks=config.mode==='selection'
    ?selected.flatMap((model,index)=>config.sizes.flatMap(size=>[0,1].map(seat=>({id:`select-${index}-s${size}-seat${seat}`,modelId:model.id,gridSize:size,playerCount:2,seat,split:'selection',seed:config.seed+size*100+seat}))))
    :config.playerCounts.flatMap(players=>config.sizes.flatMap(size=>Array.from({length:config.replicas},(_,replica)=>({id:`p${players}-s${size}-r${replica}`,gridSize:size,playerCount:players,replica,split:replica===config.replicas-1?'validation':'train',seed:config.seed+players*10000+size*100+replica}))));
  const old=await json(resolve(runRoot,'checkpoint.json'),true);
  cp=old?unseal(old):{schema:'lifeline-multiplayer-data-checkpoint-v1',identity,source_hashes:files,steps:0,completed:[],current:null};
  if(!old && option('--migrate-from',null)) {
    const previousRoot=resolve(option('--migrate-from')),previous=unseal(await json(resolve(previousRoot,'checkpoint.json')));
    const oldConfigHash=previous.source_hashes[configPath];
    if(oldConfigHash!==files[configPath])throw new Error('Migration may not change the data protocol');
    for(const record of previous.completed) {
      const bytes=await readFile(resolve(previousRoot,record.path));
      if(sha(bytes)!==record.sha256)throw new Error('Migration evidence corrupt');unseal(JSON.parse(bytes));
      await mkdir(dirname(resolve(runRoot,record.path)),{recursive:true});await copyFile(resolve(previousRoot,record.path),resolve(runRoot,record.path));
    }
    if(previous.current)for(let i=0;i<previous.current.count;i++) {
      const relative=`steps/${previous.current.id}/${String(i).padStart(5,'0')}.json`,bytes=await readFile(resolve(previousRoot,relative));unseal(JSON.parse(bytes));
      await mkdir(dirname(resolve(runRoot,relative)),{recursive:true});await copyFile(resolve(previousRoot,relative),resolve(runRoot,relative));
    }
    cp={...cp,steps:previous.steps,completed:previous.completed,current:previous.current,migration:{source:previousRoot,identity:previous.identity,reason:config.mode==='selection'?'Preserve completed games and action prefix after correcting neural voluntary-pass handling; previous evidence is unchanged.':'Preserve completed trajectories and action prefix after invalidating constructor territory caches on checkpoint restore; observations and actions are unchanged.'}};
    await atomic(resolve(runRoot,'checkpoint.json'),seal(cp));
  }
  if(cp.identity!==identity)throw new Error('Source/config identity drift');
  for(const record of cp.completed) {
    const bytes=await readFile(resolve(runRoot,record.path));
    if(sha(bytes)!==record.sha256)throw new Error('Completed episode changed');unseal(JSON.parse(bytes));
  }
  const modelCache=new Map();
  for(const task of tasks) {
    if(cp.completed.some(r=>r.id===task.id))continue;
    let engine,random;
    if(cp.current) {
      if(cp.current.id!==task.id)throw new Error('Task order drift');
      const last=cp.current.count?unseal(await json(stepPath(task.id,cp.current.count-1))):null;
      engine=last?restoreEngine(runtime,last.after):runtime.isolatedSearchEngine(new runtime.GameEngine({gridSize:task.gridSize,playerCount:task.playerCount,rulesVersion:'territory-v2',deferTerritoryUpdates:true}));
      random=rng(last?.rngAfter??task.seed);
      for(let i=0;i<cp.current.count;i++)unseal(await json(stepPath(task.id,i)));
    } else {
      engine=runtime.isolatedSearchEngine(new runtime.GameEngine({gridSize:task.gridSize,playerCount:task.playerCount,rulesVersion:'territory-v2',deferTerritoryUpdates:true}));
      random=rng(task.seed);cp.current={id:task.id,count:0};
      await atomic(resolve(runRoot,'checkpoint.json'),seal(cp));
    }
    let neural;
    if(config.mode==='selection') {
      if(!modelCache.has(task.modelId))modelCache.set(task.modelId,await modelFromSpec(runtime,catalog.find(m=>m.id===task.modelId)));
      neural=new runtime.NeuralPUCTAI(modelCache.get(task.modelId),{simulations:config.neuralSimulations,cPuct:1.5});
    }
    while(!engine.gameOver && cp.current.count<config.maxSteps) {
      const marker=(await readFile(resolve(runRoot,'STOP')).catch(()=>null))?'STOPPED':(await readFile(resolve(runRoot,'PAUSE')).catch(()=>null))?'PAUSED':null;
      if(marker){await progress(marker);return 75;}
      const ordinal=cp.current.count,path=stepPath(task.id,ordinal),orphan=await json(path,true);
      let record;
      if(orphan) { record=unseal(orphan); if(record.id!==task.id||record.ordinal!==ordinal)throw new Error('Orphan step identity'); engine=restoreEngine(runtime,record.after);random.state=record.rngAfter; }
      else {
        const state=runtime.serializeEngineState(engine),player=engine.currentPlayer;
        const candidates=runtime.fastPolicyCandidates(engine);
        let point=null,sample=null,behavior='forced-pass';
        if(candidates.length) {
          const teacher=new runtime.MultiplayerMinimaxAI({depth:config.teacherDepth,timeMs:Infinity,nodeBudget:config.teacherNodes,exactScores:config.targetMode!=='best-one-hot'});
          const moves=teacher.getTopMoves(engine,player,candidates.length);
          if(moves.length!==candidates.length)throw new Error('Teacher omitted legal candidates');
          const lightweight=candidates.map(c=>({...c,score:c.features.reduce((v,x,i)=>v+x*weights[i],0)})).sort((a,b)=>b.score-a.score||a.point[1]-b.point[1]||a.point[0]-b.point[0]);
          if(config.mode==='selection') {
            const isModel=engine.activePlayers[task.seat]===player;
            point=isModel?neural.getTopMoves(engine,player,1)[0].point:moves[0].point;
            behavior=isModel?'neural-puct':'minimax';
          } else {
            const draw=random.next();
            if(draw<config.exploration){point=choose(candidates,random).point;behavior='uniform-exploration';}
            else if(draw<(1+config.exploration)/2){point=moves[0].point;behavior='minimax';}
            else{point=lightweight[0].point;behavior='legacy-lightweight-v1';}
            const encoded=encode(engine,candidates),probabilities=config.targetMode==='best-one-hot'?moves.map((_,i)=>+(i===0)):softmax(moves.map(m=>m.score),config.temperature),target=Array(engine.validPositions.length).fill(0);
            moves.forEach((m,i)=>{target[engine._keyToIdx.get(m.point.join(','))]=probabilities[i];});
            const {elapsedMs,...teacherStats}=teacher.lastSearch;
            sample={...encoded,target,basicTarget:target,state,actionIndex:engine._keyToIdx.get(point.join(',')),teacher:{...teacherStats,depth:config.teacherDepth,nodeBudget:config.teacherNodes,scoreMeaning:config.targetMode==='best-one-hot'?'best minimax root; upper bounds are never converted into probabilities':'exact scores at last fully completed depth'},behavior};
          }
          if(!(point===null?engine.skipTurn():engine.playMove(point)).success)throw new Error('Generated action illegal');
        }else engine.skipTurn();
        record={id:task.id,ordinal,player,point,behavior,sample,after:runtime.serializeEngineState(engine),rngAfter:random.state};
        await immutable(path,seal(record));
      }
      cp.current.count++;cp.steps++;
      await atomic(resolve(runRoot,'checkpoint.json'),seal(cp));await progress('RUNNING');
      if(Number(option('--crash-after','-1'))===cp.steps && !await json(resolve(runRoot,'crash-injected.json'),true)) {
        await atomic(resolve(runRoot,'crash-injected.json'),{steps:cp.steps});process.exit(86);
      }
      if(Number(option('--yield-after','-1'))===cp.steps){await progress('YIELDED');return 75;}
    }
    const records=[];for(let i=0;i<cp.current.count;i++)records.push(unseal(await json(stepPath(task.id,i))));
    const result=outcome(engine);
    const episode=seal({schema:'lifeline-multiplayer-episode-v1',...task,boardShape:engine.boardShape,actions:records.map(r=>({player:r.player,point:r.point,behavior:r.behavior})),samples:records.flatMap(r=>r.sample?[r.sample]:[]),terminal:engine.gameOver,truncated:!engine.gameOver,outcome:result,modelScore:config.mode==='selection'&&result?result.shares[engine.activePlayers[task.seat]]:null});
    const path=`episodes/${task.id}.json`;await immutable(resolve(runRoot,path),episode);
    cp.completed.push({id:task.id,path,sha256:sha(await readFile(resolve(runRoot,path))),split:task.split,gridSize:task.gridSize,playerCount:task.playerCount,samples:episode.samples.length,terminal:episode.terminal,truncated:episode.truncated,...(task.modelId?{modelId:task.modelId,modelScore:episode.modelScore}: {})});cp.current=null;
    await atomic(resolve(runRoot,'checkpoint.json'),seal(cp));await progress('RUNNING');
  }
  const summary={schema:'lifeline-multiplayer-dataset-v1',status:'COMPLETE',identity,source_hashes:files,config,episodes:cp.completed,samples:cp.completed.reduce((s,e)=>s+e.samples,0),boundaries:'PILOT-ONLY. Labels are depth-limited minimax policy targets. Truncated trajectories do not receive terminal reward. Splits are whole trajectories.'};
  if(config.mode==='selection') {
    summary.ranking=selected.map(m=>{const games=cp.completed.filter(e=>e.modelId===m.id),complete=games.filter(e=>e.terminal);return{id:m.id,model_kind:m.model_kind,assetPath:m.assetPath,asset_sha256:m.asset_sha256,games:complete.length,truncated:games.length-complete.length,score:complete.length?complete.reduce((s,g)=>s+g.modelScore,0)/complete.length:null};}).sort((a,b)=>(b.score??-1)-(a.score??-1)||a.id.localeCompare(b.id));
    summary.selected=summary.ranking.find(x=>x.truncated===0)?.id??null;
    summary.boundaries='PILOT-ONLY: eight GNNs share the same opponent, sizes and both seats. Small-budget development selection is not a statistically established global champion, nor a comparison with all non-GNN models.';
  }
  await immutable(resolve(runRoot,'manifest.json'),seal(summary));await progress('COMPLETE');return 0;
}
try {process.exitCode=await run();}
catch(error){if(identity){await progress('FATAL').catch(()=>{});}process.stderr.write(`${error.stack}\n`);process.exitCode=error.code==='EADDRINUSE'?76:78;}
finally{if(release)await release();}
