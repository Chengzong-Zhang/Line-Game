// Real Worker delivery/resource lifecycle, separate from all latency gate batches.
const button=document.querySelector('#lifecycle'),status=document.querySelector('#lifecycle-status');
const check=(condition,message)=>{if(!condition)throw new Error(message);};
button.onclick=async()=>{
 button.disabled=true;let worker=null;const messages=[],checks=[];let preparationIdentity=null;
 const receipt={schema:'lifeline-hard-v2-startup-native-lifecycle-v1',mode:'lifecycle',batchIndex:0,
  modelId:'multiplayer-hard-heuristic-deadline-v2-experiment',requestedTopN:5,startedAt:new Date().toISOString()};
 try{
  const catalogue=await(await fetch('/__hard_v2/sources',{cache:'no-store'})).json();preparationIdentity=catalogue.identity;
  const fixtures=await(await fetch('/__hard_v2/fixtures')).json();const state=fixtures.find(row=>row.state.playerCount===4&&row.state.turnCount===128).state;
  const original=JSON.stringify(state),waiters=[];
  const waitFor=(predicate,timeout=5000)=>new Promise((resolve,reject)=>{
    const existing=messages.find(predicate);if(existing)return resolve(existing);
    const row={predicate,resolve,reject};row.timer=setTimeout(()=>{waiters.splice(waiters.indexOf(row),1);reject(new Error('Lifecycle message timeout'));},timeout);waiters.push(row);});
  worker=new Worker('/isolated/web/tools/experiments/HardV2StartupWorkerV1.mjs?v=startup1',{type:'module'});
  worker.onmessage=({data})=>{messages.push(data);for(const row of[...waiters])if(row.predicate(data)){clearTimeout(row.timer);waiters.splice(waiters.indexOf(row),1);row.resolve(data);}};
  worker.onerror=event=>{for(const row of waiters.splice(0)){clearTimeout(row.timer);row.reject(new Error(event.message));}};
  // Immediately deliver both types, before waiting for any module/READY signal.
  worker.postMessage({type:'WARMUP',strategy:'multiplayer',modelId:receipt.modelId,context:state});
  worker.postMessage({type:'COMPUTE',strategy:'multiplayer',modelId:receipt.modelId,requestId:9001,serializedState:state,aiPlayer:state.currentPlayer,topN:1});
  const result=await waitFor(row=>row.requestId===9001&&['RESULT','ERROR'].includes(row.type));check(result.type==='RESULT','Early COMPUTE failed');
  check(result.startupStats.formalDispatchCount===1,'Duplicated COMPUTE dispatch');
  check(result.modelInfo.id===receipt.modelId&&result.positionRevision===state.positionRevision&&result.rulesVersion===state.rulesVersion&&result.currentPlayer===state.currentPlayer,'Formal identity');
  check(messages.filter(row=>row.requestId===9001&&row.type==='READY').length===1,'READY count');
  checks.push('fresh-worker-immediate-compute-result-once','formal-request-position-model-identity');
  const context={playerCount:5,gridSize:9,boardShape:'hexagon',rulesVersion:'territory-v2'},formalBefore=messages.filter(row=>['READY','RESULT'].includes(row.type)).length;
  for(const resourceRequestId of[9011,9012])worker.postMessage({type:'PREPARE_HARD_RESOURCES',resourceRequestId,context});
  const resource=await Promise.all([9011,9012].map(id=>waitFor(row=>row.resourceRequestId===id)));
  check(resource.every(row=>row.type==='HARD_RESOURCES_READY'),'Resource preparation failed');
  check(resource[0].resourcePromiseReused===false&&resource[1].resourcePromiseReused===true,'Native context promise reuse');
  check(messages.filter(row=>['READY','RESULT'].includes(row.type)).length===formalBefore,'PREPARE emitted formal result');
  checks.push('native-same-context-resource-reuse','prepare-emits-no-formal-ready-result');
  worker.postMessage({type:'COMPUTE',strategy:'multiplayer',modelId:'unsupported-experiment-model',requestId:9002,serializedState:state,aiPlayer:state.currentPlayer,topN:1});
  const error=await waitFor(row=>row.requestId===9002&&['ERROR','RESULT'].includes(row.type));check(error.type==='ERROR','Wrong model did not fail');
  check(!messages.some(row=>row.requestId===9002&&row.type==='READY'),'Error request emitted READY');check(error.startupStats.formalDispatchCount===1,'Error dispatch duplicated');
  checks.push('original-error-path-no-ready-no-result');
  worker.postMessage({type:'GET_HARD_STARTUP_DIAGNOSTICS',diagnosticRequestId:9020});
  const diagnostic=await waitFor(row=>row.diagnosticRequestId===9020);check(diagnostic.pendingCount===0,'Messages left pending');
  check(diagnostic.forwarded.length===3&&diagnostic.forwarded.every(row=>row.dispatchCount===1),'Early/later forwarding loss or duplicate');
  check(diagnostic.forwarded.map(row=>row.type).join(',')==='WARMUP,COMPUTE,COMPUTE','Wrong delivery order');
  checks.push('native-early-warmup-forwarded-once','native-queue-empty-after-completion');
  const {GameEngine}=await import('/isolated/web/web前端/GameEngine.js');
  const {restoreState}=await import('/isolated/web/web前端/AIEngine.js');
  const {deserializeEngineEdges}=await import('/isolated/web/web前端/AIStateProtocol.js');
  const engine=new GameEngine({...state,deferTerritoryUpdates:true});restoreState(engine,{...state,grid:new Map(state.gridEntries),edges:deserializeEngineEdges(state,engine.activePlayers),historyHashes:new Set(state.historyHashes),resignedPlayers:new Set(state.resignedPlayers),cachedTerritories:engine.cachedTerritories});
  check(result.moves.length===1,'Wrong requested topN');const move=result.moves[0];check(move.point===null?engine.skipTurn().success:engine.playMove(move.point).success,'Illegal native result');
  check(JSON.stringify(state)===original,'Serialized source changed');checks.push('native-history-aware-result-legality','serialized-source-unchanged');
  Object.assign(receipt,{status:'PASS_NATIVE_WORKER_STARTUP_LIFECYCLE',checks,historyHashes:state.historyHashes.length,diagnostic});
 }catch(error){Object.assign(receipt,{status:'FAIL_NATIVE_WORKER_STARTUP_LIFECYCLE',checks,error:error.stack??String(error)});}
 finally{
  worker?.terminate();Object.assign(receipt,{preparationIdentity,messages,allWorkersTerminated:true,
   limitation:'Lifecycle only. Legacy WARMUP uses unsupported experimental model and is forwarded then ignored; successful resource preparation is PREPARE_HARD_RESOURCES. No timing gate claim.'});
  try{const response=await fetch('/__hard_v2/report',{method:'POST',body:JSON.stringify(receipt)});check(response.ok,'Saving lifecycle failed');}
  catch(error){receipt.saveError=String(error);}
  window.hardV2StartupLifecycleReceipt=receipt;status.textContent=JSON.stringify(receipt,null,2);
 }
};
