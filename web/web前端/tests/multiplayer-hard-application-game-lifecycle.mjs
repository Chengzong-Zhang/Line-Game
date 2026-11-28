// Observe actual UI-generated requests and actual controller application.
// No injected search requests, game choices, altered deadlines or AI replies.
const check=(value,message)=>{if(!value)throw new Error(message);};
const count=document.querySelector('#hard-game-count'),output=document.querySelector('#hard-game-report'),save=document.querySelector('#hard-game-save');
const nativeWorker=globalThis.Worker,workers=[],rows=[],errors=[];
let delivery=null,catalogue;
const digest=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
async function snapshot(){
  const response=await fetch('/__hard_v2/sources',{cache:'no-store',signal:AbortSignal.timeout(8000)});check(response.ok,'Missing source catalogue');
  const descriptor=await response.json();check(descriptor.modelId==='multiplayer-hard-v1','Wrong application model');
  if(catalogue)check(catalogue.identity===descriptor.identity,'Source identity changed');else catalogue=descriptor;
  return Object.fromEntries(await Promise.all(descriptor.sources.map(async row=>{
    const response=await fetch(row.url,{cache:'no-store',signal:AbortSignal.timeout(8000)});check(response.ok,'Missing '+row.name);
    const hash=await digest(await response.arrayBuffer());check(hash===row.sha256,'Changed '+row.name);return[row.name,hash];
  })));
}
const sourceHashes=await snapshot();
const update=()=>{count.textContent=`${workers.length} Worker / ${rows.filter(row=>row.result).length} 结果 / ${rows.filter(row=>row.application).length} 已落子 / ${rows.filter(row=>row.cancelled).length} 取消`;
  save.disabled=!rows.length||workers.some(worker=>worker.terminatedMs===null)||rows.some(row=>!row.result&&!row.error&&!row.cancelled);};
globalThis.Worker=class ObservedWorker extends nativeWorker{
  constructor(url,options){const createdMs=performance.now();super(url,options);
    const file=new URL(url,location.href).pathname.split('/').at(-1);
    if(!['AIWorker.js','MultiplayerHardAIWorker.bundle.mjs'].includes(file))return;
    const record={id:workers.length+1,createdMs,url:String(url),warmups:[],messages:[],terminatedMs:null};this.record=record;workers.push(record);
    this.addEventListener('message',event=>{const now=performance.now(),message=event.data;
      record.messages.push({type:message.type,requestId:message.requestId??null,atMs:now});
      const row=rows.findLast(item=>item.workerId===record.id&&item.request.requestId===message.requestId);
      if(row&&message.type==='READY'){row.ready=structuredClone(message);row.readyMs=now-row.sentMs;}
      if(row&&['RESULT','ERROR'].includes(message.type)){row[message.type==='RESULT'?'result':'error']=structuredClone(message);
        row.receivedMs=now;
        row.computeToResultMs=now-row.sentMs;row.creationToResultMs=now-record.createdMs;
        row.elapsedMs=now-(row.firstUnwarmedRequest?record.createdMs:row.sentMs);}
      if(message.type==='WARMUP_FAILED')errors.push({workerId:record.id,type:message.type});update();
    });
    this.addEventListener('error',event=>{errors.push({workerId:record.id,type:'WORKER_ERROR',message:event.message});update();});update();
  }
  set onmessage(handler){
    super.onmessage=typeof handler==='function'?event=>{const prior=delivery;
      delivery=this.record&&event.data?.type==='RESULT'?rows.findLast(row=>row.workerId===this.record.id&&row.request.requestId===event.data.requestId):null;
      try{return handler.call(this,event);}finally{delivery=prior;update();}}:handler;
  }
  get onmessage(){return super.onmessage;}
  postMessage(message,...transfer){const record=this.record;
    if(record&&message.type==='WARMUP')record.warmups.push({atMs:performance.now(),message:structuredClone(message)});
    if(record&&message.type==='COMPUTE')rows.push({workerId:record.id,request:structuredClone(message),sentMs:performance.now(),
      firstUnwarmedRequest:record.warmups.length===0&&!rows.some(row=>row.workerId===record.id)});
    const value=super.postMessage(message,...transfer);update();return value;
  }
  terminate(){if(this.record){this.record.terminatedMs=performance.now();
    for(const row of rows.filter(row=>row.workerId===this.record.id&&!row.result&&!row.error))row.cancelled=true;}
    const value=super.terminate();update();return value;
  }
};
const [{default:GameController},{serializeEngineState}]=await Promise.all([
  import('../GameController.js?v=20261021-frame-latency2'),import('../AIStateProtocol.js?v=20261021-boardshapes1')]);
for(const method of['_applyMove','skipTurn']){
  const original=GameController.prototype[method];check(typeof original==='function','Missing controller method');
  GameController.prototype[method]=function(...args){const row=delivery,before=row?serializeEngineState(this.engine):null;
    const value=original.apply(this,args);
    if(row)row.application={method,args:structuredClone(args),before,after:serializeEngineState(this.engine),atMs:performance.now()};
    return value;
  };
}
const { observeApplicationLifecycle } = await import('./multiplayer-hard-application-lifecycle.mjs');
const lifecycle = observeApplicationLifecycle({ GameController, serializeEngineState, rows, workers });
await import('../main.js?v=20261024-ai-cut-pass3');
save.addEventListener('click',async()=>{
  save.disabled=true;
  const report={schema:'lifeline-hard-application-game-v1',preparationIdentity:catalogue.identity,modelId:'multiplayer-hard-v1',
    scenario:document.querySelector('#hard-game-scenario').value,startedAt:performance.timeOrigin,timestamp:new Date().toISOString(),
    sourceHashes,userAgent:navigator.userAgent,workers,rows,errors,lifecycle:lifecycle.captureReport(),status:'INCOMPLETE'};
  try{
    check(rows.length>0&&rows.every(row=>row.result||row.error||row.cancelled),'Unsettled request');
    check(workers.every(worker=>worker.terminatedMs!==null),'Pause all AI Workers before saving');
    check(errors.length===0,'Unexpected Worker failure');
    const [{GameEngine},{restoreState},{deserializeEngineEdges}]=await Promise.all([import('../GameEngine.js'),import('../AIEngine.js'),import('../AIStateProtocol.js')]);
    const restore=state=>{const engine=new GameEngine({...state,deferTerritoryUpdates:true});restoreState(engine,{...state,grid:new Map(state.gridEntries),
      edges:deserializeEngineEdges(state,engine.activePlayers),historyHashes:new Set(state.historyHashes),resignedPlayers:new Set(state.resignedPlayers),cachedTerritories:engine.cachedTerritories});
      engine._isReplayingBatch=true;return engine;};
    for(const row of rows){
      if(row.cancelled){check(!row.application,'Cancelled request applied a move');continue;}
      if(row.error){check(row.error.code==='ULTIMATE_NOT_QUALIFIED'&&!row.ready&&!row.application,'Unexpected formal error');continue;}
      const request=row.request,state=request.serializedState,result=row.result;
      check(result.requestId===request.requestId,'Wrong result request');
      for(const key of['currentPlayer','positionRevision','rulesVersion'])check(result[key]===state[key],'Wrong result position');
      if(request.strategy==='multiplayer'){
        check(row.ready&&row.readyMs<=row.computeToResultMs&&result.modelInfo?.id===request.modelId,'Wrong multiplayer handshake');
        check(row.ready.modelInfo?.id===request.modelId&&row.ready.requestId===request.requestId,'Wrong ready identity');
      }
      check(result.moves?.length>0&&result.moves.length<=request.topN,'Invalid candidates');
      const seen=new Set();
      for(const move of result.moves){const key=JSON.stringify(move.point);check(!seen.has(key),'Duplicate candidate');seen.add(key);
        const engine=restore(state);check(move.point===null?move.type==='pass'&&engine.skipTurn().success:engine.playMove(move.point).success,'Illegal candidate');}
      if(row.application){
        check(JSON.stringify(row.application.before)===JSON.stringify(state),'Applied to a different source position');
        const expected=restore(state),move=result.moves[0];
        check(move.point===null?expected.skipTurn().success:expected.playMove(move.point).success,'Invalid applied first candidate');
        check(JSON.stringify(serializeEngineState(expected))===JSON.stringify(row.application.after),'Actual controller applied a different result');
      }
    }
    report.endSourceHashes=await snapshot();check(JSON.stringify(sourceHashes)===JSON.stringify(report.endSourceHashes),'Sources changed');
    report.status='PASS_ACTUAL_APPLICATION_REQUESTS_CANCELLATION_AND_REPLAYED_MOVES';
  }catch(error){report.status='FAIL_APPLICATION_GAME_VERIFICATION';report.failure=error.message;}
  report.limits=['Only actual UI-generated messages and controller calls; no synthetic moves or changed search budget.',
    'Observed cancellation and application are recorded per request; controls used are also recorded by the operator scenario, not inferred.',
    'First unwarmed request timing starts before native Worker construction; resident/prewarmed timing starts at COMPUTE. Idle prewarm time is separately retained.',
    'Source hashing populates the HTTP cache; instrumentation adds overhead; no universal latency or strength claim.'];
  try{const response=await fetch('/__hard_application/game-report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report),signal:AbortSignal.timeout(5000)});
    check(response.ok&&(await response.json()).saved,'Save failed');output.textContent=JSON.stringify({status:report.status,failure:report.failure,requests:rows.length,
      results:rows.filter(row=>row.result).length,applied:rows.filter(row=>row.application).length,cancelled:rows.filter(row=>row.cancelled).length,saved:true},null,2);
  }catch(error){output.textContent='保存失败：'+error.message;}finally{update();}
});
