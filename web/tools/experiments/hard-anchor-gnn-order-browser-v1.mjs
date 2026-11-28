// Fixed first-attempt pool. Full-result timing includes reconstruction, loading
// and transport. Policy deadlines and original AIWorker bytes are unchanged.
const MODEL_ID = 'multiplayer-ultimate-hard-anchor-gnn-order-v1-experiment', ALGORITHM = 'hard-anchor-gnn-order-v1';
const TOP_N = 5, REQUEST_MS = 3000, BATCH_MS = 45000;
const check = (value, message) => { if (!value) throw new Error(message); };
const json = value => JSON.stringify(value, (_, v) => typeof v === 'number' && !Number.isFinite(v) ? { numberSentinel: String(v) } : v);
const sha = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v => v.toString(16).padStart(2,'0')).join('');
const button = document.querySelector('#start'), status = document.querySelector('#status'), output = document.querySelector('#report');
let worker = null, requestSerial = 0, workerOrdinal = 0, catalogue, budget, sourceHashes;
let GameEngine, restoreState, serializeEngineState, deserializeEngineEdges;
const terminate = () => { worker?.terminate(); worker = null; };
const remaining = reserve => budget.originalDeadlineEpochMs - Date.now() - reserve;
async function request(url, body, timeout = 5000) {
  const response = await fetch(url, { method: body === undefined ? 'GET' : 'POST', cache: 'no-store',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : json(body),
    signal: AbortSignal.timeout(Math.max(1,Math.min(timeout, budget ? remaining(2000) : timeout))) });
  check(response.ok, `Local evidence endpoint failed: ${url} (${response.status})`); return response.json();
}
async function snapshot() {
  const descriptor = await request('/__candidate/sources');
  check(descriptor.modelId === MODEL_ID, 'Wrong candidate source catalogue');
  if (catalogue) check(descriptor.identity === catalogue.identity, 'Preparation identity changed'); else catalogue = descriptor;
  const rows = await Promise.all(descriptor.sources.map(async row => {
    const response = await fetch(row.url, { cache: 'no-store', signal: AbortSignal.timeout(Math.max(1,Math.min(6000,remaining(2000)))) });
    check(response.ok, `Missing frozen source ${row.name}`); const bytes = await response.arrayBuffer();
    const hash = await sha(bytes); check(hash === row.sha256, `Source drift ${row.name}`); return [row.name,hash];
  })); return Object.fromEntries(rows);
}
function restore(state) {
  const engine = new GameEngine({ ...state, deferTerritoryUpdates: true });
  restoreState(engine, { ...state, grid: new Map(state.gridEntries), edges: deserializeEngineEdges(state,engine.activePlayers),
    historyHashes: new Set(state.historyHashes), resignedPlayers: new Set(state.resignedPlayers ?? []), cachedTerritories: engine.cachedTerritories });
  engine._isReplayingBatch = true; return engine;
}
function casesFor(fixtures, cold) {
  const cases = [];
  for (const players of [3,4,5,6]) for (const size of [5,9,15]) {
    if (cold && size !== 15) continue;
    cases.push({ name: `initial-${players}-${size}`, state: serializeEngineState(new GameEngine({ gridSize:size,
      playerCount:players, rulesVersion:'territory-v2', deferTerritoryUpdates:true })) });
  }
  for (const row of fixtures.filter(row => !cold || row.state.turnCount === 128))
    cases.push({ name:`complex-${row.state.playerCount}-${row.state.turnCount}`, state:row.state });
  for (const row of fixtures.filter(row => row.state.turnCount === 128)) {
    const engine = restore(row.state);
    for (let i=0; i<engine.playerCount-1 && !engine.gameOver; i++) check(engine.skipTurn().success,'Invalid terminal fixture');
    if (!engine.gameOver) cases.push({ name:`terminal-threat-${engine.playerCount}-15`,state:serializeEngineState(engine) });
  }
  check(cases.length === (cold ? 12 : 28) && new Set(cases.map(row=>row.name)).size === cases.length,'Original fixed pool changed');
  return cases;
}
function validate(result, state, requestId) {
  check(result.requestId === requestId && result.strategy === 'multiplayer' && result.modelInfo?.id === MODEL_ID,'Reply identity mismatch');
  check(result.modelInfo.algorithmVersion === ALGORITHM && result.modelInfo.experimentIdentity === catalogue.experimentIdentity,'Wrong algorithm or arena');
  check(json(result.modelInfo.candidateIdentity) === json(catalogue.candidateIdentity),'Wrong trained candidate identity');
  check(result.modelInfo.admission?.persistAsProductChoice === false,'Candidate lost isolation');
  for (const name of ['currentPlayer','positionRevision','rulesVersion']) check(result[name] === state[name],`Stale ${name}`);
}
function validateMoves(state, moves) {
  check(Array.isArray(moves) && moves.length > 0 && moves.length <= TOP_N,'Invalid candidate array');
  const seen = new Set();
  for (const move of moves) {
    const engine = restore(state), key = json(move.point); check(!seen.has(key),'Duplicate candidate'); seen.add(key);
    check(move.point === null ? move.type === 'pass' && engine.skipTurn().success
      : Array.isArray(move.point) && move.point.length === 2 && move.point.every(Number.isInteger) && engine.playMove(move.point).success,'Native replay rejected candidate');
  }
}
async function compute(entry, cold, batchStarted) {
  const requestId = ++requestSerial, started = performance.now(), startedEpochMs = Date.now();
  const detail = { requestId, startedEpochMs, startMs:started-batchStarted, visibilityStart:document.visibilityState,
    workerCreated:false, workerOrdinal:null, computeSentElapsedMs:null, resultReceivedElapsedMs:null, visibilityChanges:[], messages:[] };
  return new Promise(resolve => {
    let timer, settled = false, readyElapsedMs = null;
    const finish = (result,error = null) => {
      if (settled) return; settled = true; clearTimeout(timer);
      document.removeEventListener('visibilitychange',onRequestVisibility);
      if (worker) { worker.onmessage = null; worker.onerror = null; worker.onmessageerror = null; }
      const elapsedMs=performance.now()-started;
      if (!error && elapsedMs >= REQUEST_MS) error={kind:'REQUEST_TIMEOUT',message:'Complete Worker result validation exceeded the original 3000 ms request allowance'};
      if (!error && document.visibilityState !== 'visible') error={kind:'VISIBILITY_CHANGED',message:'Measurement page is hidden at result completion'};
      const row = { case:entry.name, requestId, stateIdentity:null, modelId:MODEL_ID, playerCount:entry.state.playerCount,
        gridSize:entry.state.gridSize, turn:entry.state.turnCount, requestedTopN:TOP_N, result,
        error, elapsedMs, readyElapsedMs, finishedEpochMs:Date.now(),
        diagnostic:{...detail,visibilityEnd:document.visibilityState} };
      if (error || cold) terminate(); resolve(row);
    };
    const onRequestVisibility = () => {
      detail.visibilityChanges.push({elapsedMs:performance.now()-started,state:document.visibilityState});
      if (document.visibilityState !== 'visible') finish(null,{kind:'VISIBILITY_CHANGED',message:'Measurement page became hidden during the request'});
    };
    try {
      check(document.visibilityState === 'visible','Measurement page is hidden');
      check(remaining(12000) >= REQUEST_MS,'Original browser deadline leaves no request allowance');
      document.addEventListener('visibilitychange',onRequestVisibility);
      timer=setTimeout(()=>finish(null,{kind:'REQUEST_TIMEOUT',message:'Complete Worker result exceeded 3000 ms'}),Math.max(1,REQUEST_MS-(performance.now()-started)));
      if (cold) terminate();
      if (!worker) { worker = new Worker('/isolated/web/web前端/AIWorker.js?v=hard-anchor-gnn-order-v1',{type:'module'}); detail.workerCreated=true; workerOrdinal++; }
      detail.workerOrdinal=workerOrdinal;
      worker.onmessage=({data})=>{
        const elapsedMs=performance.now()-started;
        detail.messages.push({type:data?.type,elapsedMs});
        if (data?.type === 'RESULT') detail.resultReceivedElapsedMs=elapsedMs;
        if (elapsedMs >= REQUEST_MS) { finish(data??null,{kind:'REQUEST_TIMEOUT',message:'Complete Worker result arrived after the original 3000 ms request allowance'}); return; }
        try {
          check(data?.requestId === requestId,'Unexpected request ID');
          if (data.type === 'ERROR') { finish(null,{kind:'WORKER_ERROR',message:data.message,raw:structuredClone(data)}); return; }
          check(['READY','RESULT'].includes(data.type),'Unexpected Worker message'); validate(data,entry.state,requestId);
          if (data.type === 'READY') { check(readyElapsedMs === null,'Duplicate READY'); readyElapsedMs=elapsedMs; return; }
          check(readyElapsedMs !== null,'RESULT without READY'); finish(structuredClone(data));
        } catch (error) { finish(data ?? null,{kind:'REPLY_VALIDATION',message:error.message}); }
      };
      worker.onerror=event=>finish(null,{kind:'WORKER_EXCEPTION',message:event.message});
      worker.onmessageerror=()=>finish(null,{kind:'DESERIALIZATION',message:'Worker message could not be deserialized'});
      detail.computeSentElapsedMs=performance.now()-started;
      worker.postMessage({type:'COMPUTE',requestId,serializedState:entry.state,aiPlayer:entry.state.currentPlayer,
        topN:TOP_N,strategy:'multiplayer',modelId:MODEL_ID});
    } catch (error) { finish(null,{kind:'REQUEST_SETUP',message:error.message}); }
  });
}
async function runBatch(mode,batchIndex,entries) {
  const batchId=`${mode}-${batchIndex}`, started=performance.now(), startedEpochMs=Date.now(), rows=[], errors=[];
  const longTasks=[], visibilityChanges=[], visibility=()=>visibilityChanges.push({atMs:performance.now()-started,state:document.visibilityState});
  let observer,endSourceHashes=null;
  document.addEventListener('visibilitychange',visibility); visibility();
  if (typeof PerformanceObserver==='function' && PerformanceObserver.supportedEntryTypes?.includes('longtask')) { observer=new PerformanceObserver(list=>longTasks.push(...list.getEntries().map(e=>({startMs:e.startTime-started,durationMs:e.duration})))); observer.observe({entryTypes:['longtask']}); }
  await request('/__candidate/begin',{preparationIdentity:catalogue.identity,batchId,mode,batchIndex,startedEpochMs,
    plannedCases:entries.map(row=>row.name),sourceHashes});
  try {
    for (const [index,entry] of entries.entries()) {
      check(performance.now()+REQUEST_MS < started+BATCH_MS,'Original 45-second batch allowance exhausted');
      status.textContent=`${batchId}：${index+1}/${entries.length}，${entry.name}`;
      const before=json(entry.state),row=await compute(entry,mode==='cold',started);
      row.stateIdentity=await sha(new TextEncoder().encode(before));
      const validationStarted=performance.now();
      try { if (!row.error) { validateMoves(entry.state,row.result.moves); check(json(entry.state)===before,'Input state mutated'); row.allCandidatesNativeLegal=true; } }
      catch(error) { row.error={kind:'NATIVE_VALIDATION',message:error.message}; }
      row.validationMs=performance.now()-validationStarted; rows.push(row);
      window.hardAnchorGnnOrderBrowserLastEvidence={batchId,rows:structuredClone(rows)};
      await request('/__candidate/step',{preparationIdentity:catalogue.identity,batchId,index,row});
      output.textContent=json({batchId,completed:rows.length,expected:entries.length,lastMs:row.elapsedMs,error:row.error});
      check(!row.error,row.error?.message??'Failed request');
    }
  } catch(error) { errors.push(error.message); }
  finally {
    terminate(); observer?.disconnect(); document.removeEventListener('visibilitychange',visibility);
    try { endSourceHashes=await snapshot(); check(json(endSourceHashes)===json(sourceHashes),'End source hash mismatch'); }
    catch(error) { errors.push(error.message); }
  }
  const complete=rows.length===entries.length && rows.every(row=>!row.error) && errors.length===0;
  const receipt={schema:'lifeline-hard-anchor-gnn-order-browser-batch-v1',preparationIdentity:catalogue.identity,
    modelId:MODEL_ID,candidateIdentity:catalogue.candidateIdentity,experimentIdentity:catalogue.experimentIdentity,
    batchId,mode,batchIndex,startedEpochMs,finishedEpochMs:Date.now(),complete,errors,sourceHashes,endSourceHashes,
    sourceHashesUnchanged:json(sourceHashes)===json(endSourceHashes),rows:rows.length,expected:entries.length,
    allWorkersTerminated:worker===null,elapsedMs:performance.now()-started,longTasks,visibilityChanges,userAgent:navigator.userAgent};
  window.hardAnchorGnnOrderBrowserLastEvidence={receipt,rows};
  await request('/__candidate/batch',{preparationIdentity:catalogue.identity,batchId,receipt});
  check(complete,'Fixed first-attempt batch failed or incomplete'); return receipt;
}
button.onclick=async()=>{
  button.disabled=true;const batches=[];let error=null,stopTimer;
  try {
    budget=await request('/__candidate/budget');check(remaining(15000)>0,'Original browser allocation expired');
    stopTimer=setTimeout(terminate,Math.max(1,remaining(10000)));
    sourceHashes=await snapshot();
    const [game,ai,state,fixtures]=await Promise.all([import('/isolated/web/web前端/GameEngine.js'),import('/isolated/web/web前端/AIEngine.js'),
      import('/isolated/web/web前端/AIStateProtocol.js'),request('/__candidate/fixtures')]);
    ({GameEngine}=game);({restoreState}=ai);({serializeEngineState,deserializeEngineEdges}=state);
    const resident=casesFor(fixtures,false),cold=casesFor(fixtures,true);
    for (const [mode,index,entries] of [['resident',0,resident.slice(0,24)],['resident',1,resident.slice(24)],['cold',0,cold]])
      batches.push(await runBatch(mode,index,entries));
  } catch(failure) { error=failure.message; }
  finally {
    terminate();clearTimeout(stopTimer);
    const summary={preparationIdentity:catalogue?.identity??null,complete:batches.length===3&&!error,error,
      finishedEpochMs:Date.now(),allWorkersTerminated:true,batches:batches.map(row=>row.batchId)};
    try { await request('/__candidate/finish',summary); status.textContent=summary.complete?'固定40请求已完成并保存；等待独立检查。':`已停止并保留首次尝试：${error}`; }
    catch(failure) { status.textContent=`保存或原始时间窗已结束：${failure.message}`; }
    window.hardAnchorGnnOrderBrowserFinalSummary=summary;output.textContent=json(summary);
  }
};
addEventListener('pagehide',terminate);
