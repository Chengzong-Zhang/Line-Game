import { GameEngine } from "../GameEngine.js";
import { restoreState,saveState } from "../AIEngine.js";
import { serializeEngineState,deserializeEngineEdges } from "../AIStateProtocol.js";
const status=document.querySelector("#status"), report=document.querySelector("#report");
const check=(value,message)=>{if(!value)throw new Error(message);};
const sourceFiles=["GameEngine.js","AIEngine.js","AIStateProtocol.js","AIWorker.js","MultiplayerRuntime.js","MultiplayerModel.js","MultiplayerSearch.js","MultiplayerRollout.js","ThreePlayerRuntime.js","ThreePlayerModels.js","ThreePlayerSearchOptions.js","ThreePlayerSearchAI.js","ThreePlayerAI.js","HexPlayerAI.js","ResearchAI.js",
  "assets/research-ai/three-player-policy-v1.json","assets/research-ai/three-player-search-v4-round12.json","assets/research-ai/hex-player-policy-v1.json"];
const sourceHashes=async(tiers)=>Object.fromEntries(await Promise.all([
  ...sourceFiles,"tests/multiplayer-browser-diagnostic.mjs",
  ...(tiers.includes("easy")||tiers.includes("ultimate") ? ["assets/research-ai/multiplayer-v1/manifest.json"] : []),
  ...(tiers.includes("ultimate") ? ["assets/research-ai/multiplayer-v1/multiplayer-ultimate-v1.f32"] : []),
].map(async name=>{
  const response=await fetch(new URL(`../${name}`,import.meta.url),{cache:"no-store"});
  check(response.ok,`Missing verification source: ${name}`);
  const bytes=await response.arrayBuffer();
  const hash=await crypto.subtle.digest("SHA-256",bytes);
  return [name,[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,"0")).join("")];
})));
const restore=state=>{
  const e=new GameEngine({...state,deferTerritoryUpdates:true});
  restoreState(e,{...state,grid:new Map(state.gridEntries),edges:deserializeEngineEdges(state,e.activePlayers),
    historyHashes:new Set(state.historyHashes),resignedPlayers:new Set(state.resignedPlayers),cachedTerritories:e.cachedTerritories});
  return e;
};
async function run(tiers,coldWorkers=false){
  document.querySelectorAll("button").forEach(b=>b.disabled=true);
  const newWorker=()=>new Worker(new URL("../AIWorker.js?v=20261022-multiplayer1",import.meta.url),{type:"module"});
  let worker=coldWorkers?null:newWorker();
  const rows=[],errors=[],longTasks=[],visibilityChanges=[];
  let id=0,sources={},activeRequest=null,failedRequest=null,observer=null;
  const visibility=()=>visibilityChanges.push({atMs:performance.now(),state:document.visibilityState});
  document.addEventListener("visibilitychange",visibility);visibility();
  if(typeof PerformanceObserver==="function"&&PerformanceObserver.supportedEntryTypes?.includes("longtask")){
    observer=new PerformanceObserver(list=>{for(const entry of list.getEntries())longTasks.push({startMs:entry.startTime,durationMs:entry.duration});});
    observer.observe({entryTypes:["longtask"]});
  }
  report.textContent="正在诊断，完整记录会保存在本地。";
  const compute=(state,tier)=>new Promise((resolve,reject)=>{
    const requestId=++id,started=performance.now();let readyElapsedMs=null;
    activeRequest={requestId,tier,playerCount:state.playerCount,gridSize:state.gridSize,turn:state.turnCount,
      startMs:started,visibilityStart:document.visibilityState,workerCreateMs:null,messages:[]};
    if(coldWorkers){worker?.terminate();const createStarted=performance.now();worker=newWorker();activeRequest.workerCreateMs=performance.now()-createStarted;}
    const timer=setTimeout(()=>{
      failedRequest={...activeRequest,elapsedMs:performance.now()-started,readyElapsedMs,visibilityAtTimeout:document.visibilityState,
        stage:readyElapsedMs===null?"before-validated-ready":"after-validated-ready"};
      reject(new Error(`Worker exceeded 3000ms: ${tier}/${state.playerCount}/${state.gridSize}`));
    },3000);
    worker.onmessage=({data})=>{
      if(data.requestId!==requestId)return;
      activeRequest.messages.push({type:data.type,elapsedMs:performance.now()-started});
      if(data.type==="READY"){
        if(readyElapsedMs===null&&data.strategy==="multiplayer"&&data.modelInfo?.id===`multiplayer-${tier}-v1`
          &&data.currentPlayer===state.currentPlayer&&data.positionRevision===state.positionRevision&&data.rulesVersion===state.rulesVersion)
          readyElapsedMs=performance.now()-started;
        return;
      }
      if(data.type!=="RESULT"&&data.type!=="ERROR")return;
      clearTimeout(timer);resolve({data,elapsedMs:performance.now()-started,readyElapsedMs,diagnostic:{...activeRequest,visibilityEnd:document.visibilityState}});
    };
    worker.onerror=e=>{clearTimeout(timer);reject(new Error(e.message));};
    worker.postMessage({type:"COMPUTE",requestId,serializedState:state,aiPlayer:state.currentPlayer,topN:1,
      strategy:"multiplayer",modelId:`multiplayer-${tier}-v1`});
  });
  try{
    sources=await sourceHashes(tiers);
    const cases=[];
    for(const count of [3,4,5,6])for(const size of [5,9,15]){
      if(coldWorkers&&size!==15)continue;
      cases.push({name:`initial-${count}-${size}`,state:serializeEngineState(new GameEngine({gridSize:size,playerCount:count,rulesVersion:"territory-v2"}))});
    }
    const fixtures=await(await fetch("/__multiplayer/fixtures")).json();
    fixtures.filter(f=>!coldWorkers||f.state.turnCount===128).forEach((f,i)=>cases.push({name:`complex-${f.state.playerCount}-${f.state.turnCount}`,state:f.state}));
    // A voluntary pass may reach a terminal leaf on a large, crowded board.
    // Exercise the canonical scorer as well as ordinary nonterminal search.
    for(const f of fixtures.filter(f=>f.state.turnCount===128)){
      const e=restore(f.state);e._isReplayingBatch=true;
      for(let i=0;i<e.playerCount-1&&!e.gameOver;i++)check(e.skipTurn().success,"Invalid terminal-threat fixture");
      if(!e.gameOver)cases.push({name:`terminal-threat-${e.playerCount}-15`,state:serializeEngineState(e)});
    }
    for(const c of cases)for(const tier of tiers){
      status.textContent=`检查 ${c.name} / ${tier}（${rows.length+1}/${cases.length*tiers.length}）`;
      const original=JSON.stringify(c.state),{data,elapsedMs,readyElapsedMs,diagnostic}=await compute(c.state,tier);
      check(data.type==="RESULT",data.message??"Worker failed");
      check(readyElapsedMs!==null,"Missing validated Worker READY");
      check(data.strategy==="multiplayer"&&data.modelInfo?.id===`multiplayer-${tier}-v1`,"Model identity mismatch");
      check(data.currentPlayer===c.state.currentPlayer&&data.positionRevision===c.state.positionRevision,"Stale response");
      const e=restore(c.state),m=data.moves[0];check(m,"Empty result");
      check(m.type==="pass"&&m.point===null||Array.isArray(m.point)&&e._evaluateMove(m.point).legal,"Illegal result");
      check(JSON.stringify(c.state)===original,"Input mutated");
      rows.push({case:c.name,tier,playerCount:e.playerCount,gridSize:e.gridSize,turn:e.turnCount,elapsedMs,readyElapsedMs,move:m.point,
        modelId:data.modelInfo.id,stats:data.searchStats??null,diagnostic});
      report.textContent=JSON.stringify({completed:rows.length,lastCase:c.name,tier,elapsedMs,readyElapsedMs},null,2);
    }
    status.textContent="验证通过";
    check(JSON.stringify(await sourceHashes(tiers))===JSON.stringify(sources),"Source changed during browser check");
  }catch(e){errors.push(e.message);status.textContent=`验证失败：${e.message}`;}
  finally{
    worker?.terminate();observer?.disconnect();document.removeEventListener("visibilitychange",visibility);document.querySelectorAll("button").forEach(b=>b.disabled=false);
    const receipt={schema:"lifeline-multiplayer-browser-v1",status:errors.length?"FAIL":"PASS",timestamp:new Date().toISOString(),
      userAgent:navigator.userAgent,sourceHashes:sources,tiers,coldWorkers,rows,errors,diagnostic:{version:1,failedRequest,longTasks,visibilityChanges,redundantInitialColdWorkerRemoved:true,compactDomReport:true},underOneSecond:errors.length===0&&rows.length>0&&rows.every(r=>r.elapsedMs<1000),
      maximumMs:Math.max(0,...rows.map(r=>r.elapsedMs)),limitation:"Measured desktop fixtures; no universal hardware/state bound or playing-strength claim."};
    await fetch("/__multiplayer/report",{method:"POST",body:JSON.stringify(receipt)});
    report.textContent=JSON.stringify({...receipt,sourceHashes:"记录于本地报告",rows:`${rows.length} 条，完整记录于本地报告`},null,2);
  }
}
document.querySelector("#search").onclick=()=>run(["medium","hard"]);
document.querySelector("#all").onclick=()=>run(["easy","medium","hard","ultimate"]);
document.querySelector("#cold").onclick=()=>run(["hard","ultimate"],true);
