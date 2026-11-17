// Independent, read-only replay of the frozen g11 pilot. Never starts an AI.
// Run only after both supervised jobs have stopped. JSON goes to stdout.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState, captureWorkerRequest, isWorkerResultForRequest } from '../web前端/AIStateProtocol.js';

const started = performance.now(), root = process.cwd();
const protocolPath = resolve(root, 'working/docs/verification/high-level-ai-20261117/NEURAL-PILOT-PROTOCOL-v1.json');
const hash = value => createHash('sha256').update(value).digest('hex');
const digest = value => hash(JSON.stringify(value));
const bytes = path => readFile(path);
const hashCache = new Map();
const fileHash = async path => { if (!hashCache.has(path)) hashCache.set(path,hash(await bytes(path))); return hashCache.get(path); };
const json = async path => JSON.parse(await bytes(path));
const optional = async path => { try { return await bytes(path); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const unseal = value => { const { integrity, ...body } = value; assert.equal(integrity, digest(body), 'sealed data mismatch'); return body; };
const eq = (a, b, message) => assert.deepEqual(a, b, message);
const count = (table, key) => { table[key] = (table[key] ?? 0) + 1; };
const sourcePath = fileURLToPath(import.meta.url);
const pRaw = await bytes(protocolPath), protocol = JSON.parse(pRaw);
assert.equal(protocol.schema, 'lifeline-neural-g11-pilot-protocol-v1');
eq(protocol.launch_order, ['gail', 'topology']);
assert.equal(protocol.maximum_concurrent_jobs, 1);
assert.equal(protocol.planned_games, 4);
assert.equal(Date.parse(protocol.deadline), protocol.absolute_deadline_epoch_ms);
assert.equal(protocol.absolute_deadline_epoch_ms - Date.parse(protocol.prepared_at), 900000);
const settings = { gridSize:11, playerCount:2, boardShape:'triangle', rulesVersion:'territory-v3', rootMode:'classic', deferTerritoryUpdates:true };
const expectedProfiles = {
  gail: [{ strategy:'model-free', modelId:'gail-all-sizes', timeLimitMs:5000 }, { strategy:'minimax', depth:3, timeLimitMs:5000 }],
  topology: [{ strategy:'neural-puct', modelId:'topology-gnn-transfer-v1-seed2026092201', simulations:16, cPuct:1.5, timeLimitMs:5000 }, { strategy:'minimax', depth:3, timeLimitMs:5000 }],
};
const expectedRuntime = { nodeVersion:process.version, nodeExecPath:process.execPath, nodeExecArgv:[], platform:process.platform, arch:process.arch, environment:{NODE_OPTIONS:null,NODE_PATH:null} };
assert.ok(!process.env.NODE_OPTIONS && !process.env.NODE_PATH);
assert.equal(process.execArgv.length, 0);
const allRuns = [], timings = [], evidenceHashes = {};
for (const [order, name] of protocol.launch_order.entries()) {
  const entry = protocol.entries.find(e => e.name === name);
  assert.ok(entry, `missing ${name} protocol entry`);
  const jobRaw = await bytes(entry.job_path), job = JSON.parse(jobRaw), dir = job.run_root;
  assert.equal(hash(jobRaw), entry.job_sha256, `${name} job hash`); eq(job, entry.job, `${name} job`);
  assert.equal(resolve(job.cwd), root); assert.equal(job.absolute_deadline_epoch_ms, protocol.absolute_deadline_epoch_ms);
  assert.equal(job.max_wall_seconds, 900); assert.equal(job.worker_wall_seconds, 900);
  assert.equal(job.command.length, 6); assert.equal(job.command[0], process.execPath);
  assert.equal(job.command[1], resolve(root, 'web/tools/run-ai-baseline-arena-20261117.mjs'));
  eq(job.command.slice(2,5), ['--run-root', dir, '--config']);
  const configRaw = await bytes(job.command[5]), config = JSON.parse(configRaw);
  assert.equal(hash(configRaw), entry.config_sha256); eq(config, entry.config);
  assert.equal(config.schema, 'lifeline-baseline-arena-v2'); eq(config.settings, settings); eq(config.profiles, expectedProfiles[name]);
  assert.equal(config.timeoutMs, 10000); assert.equal(config.maxPlies, 200);
  for (const [path, expected] of Object.entries(entry.source_hashes)) {
    assert.equal(await fileHash(path), expected, `source drift ${path}`);
    assert.ok(job.identity_files.includes(path), `identity omission ${path}`);
  }
  for (const path of [job.command[5], resolve(root,'web/tools/supervise-ai-experiment-20261117.mjs')]) assert.ok(job.identity_files.includes(path));
  const supervisorFiles = [resolve(root,'web/tools/supervise-three-player-job.mjs'),
    ...(process.platform === 'win32' ? [resolve(root,'web/tools/windows-job-guardian-20261117.ps1'),resolve(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),process.execPath] : []),
    ...job.identity_files.map(path => resolve(job.cwd,path))];
  const identities = {};
  for (const path of supervisorFiles) identities[path] = await fileHash(path);
  const expectedSupervisorId = digest({ raw_job_sha256:hash(jobRaw), identity_files:identities });
  const get = filename => resolve(dir, filename);
  const [cpRaw, progressRaw, summaryRaw, supervisorRaw, eventsRaw] = await Promise.all(['checkpoint.json','progress.json','summary.json','supervisor-state.json','supervisor-events.jsonl'].map(f => optional(get(f))));
  const row = { name, operational_status:'NOT_STARTED', attempts:[], games:[], action_count:0, completed_games:0,
    decision_sources:{}, tactical_statuses:{}, progress_reasons:{}, response_ms:null, accepted_ms:null,
    profile_metadata:config.profiles.map(profile=>({profile,actions:0,search_partial:{},search_algorithms:{},decision_sources:{},tactical_statuses:{},progress_reasons:{},completed_simulations:{}})),
    after_response_budget:0, anomalies:[], identity:{supervisor:expectedSupervisorId}, evidence_sha256:{job:hash(jobRaw),config:hash(configRaw)} };
  if (!supervisorRaw) {
    assert.equal(cpRaw, null, `${name} checkpoint without supervisor`);
    assert.equal(progressRaw, null, `${name} progress without supervisor`);
    assert.equal(summaryRaw, null, `${name} summary without supervisor`);
    assert.equal(eventsRaw, null, `${name} events without supervisor`);
    allRuns.push(row); continue;
  }
  const supervisor = unseal(JSON.parse(supervisorRaw));
  assert.equal(supervisor.identity, expectedSupervisorId, `${name} supervisor identity`);
  assert.equal(supervisor.active_attempt, null, `${name} still active`);
  assert.notEqual(supervisor.status, 'RUNNING', `${name} still running`);
  assert.equal(supervisor.deadline_epoch_ms, protocol.absolute_deadline_epoch_ms);
  const events = eventsRaw ? eventsRaw.toString('utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse) : [];
  assert.ok(events.length > 0, `${name} missing supervisor events`);
  const terminalEvent = events.at(-1);
  assert.equal(terminalEvent.type,supervisor.status,`${name} terminal supervisor event`);
  const firstStartEvent = events.find(e=>e.type==='WORKER_START');
  const launchTimes = [], exitTimes = [];
  for (let attempt=1; attempt<=supervisor.attempts; attempt++) {
    const launchRaw = await optional(get(`worker-${attempt}.launch.json`));
    const exitRaw = await optional(get(`worker-${attempt}.exit.json`));
    if (!launchRaw || !exitRaw) { row.anomalies.push(`attempt ${attempt} missing launch or exit receipt`); continue; }
    const launch = JSON.parse(launchRaw), exit = JSON.parse(exitRaw);
    for (const key of ['attempt','host_pid','guardian_pid','worker_pid','identity']) assert.equal(launch[key],exit[key],`${name} attempt ${attempt} ${key}`);
    assert.equal(launch.identity, supervisor.identity); assert.equal(launch.attempt,attempt);
    assert.ok(launch.started_epoch_ms <= exit.finished_epoch_ms);
    const starts = events.filter(e => e.type === 'WORKER_START' && e.attempt === attempt);
    const exits = events.filter(e => e.type === 'WORKER_EXIT' && e.attempt === attempt);
    assert.equal(starts.length,1); assert.equal(exits.length,1);
    assert.equal(exits[0].code,exit.exit_code); assert.equal(exits[0].cancellation,exit.cancelled);
    launchTimes.push(launch.started_epoch_ms); exitTimes.push(exit.finished_epoch_ms);
    if (launch.started_epoch_ms >= protocol.absolute_deadline_epoch_ms) row.anomalies.push(`attempt ${attempt} started after deadline`);
    if (exit.finished_epoch_ms > protocol.absolute_deadline_epoch_ms) row.anomalies.push(`attempt ${attempt} finished after deadline`);
    row.attempts.push({attempt,exit_code:exit.exit_code,signal:exit.signal,cancelled:exit.cancelled,started_epoch_ms:launch.started_epoch_ms,finished_epoch_ms:exit.finished_epoch_ms,
      launch_sha256:hash(launchRaw),exit_sha256:hash(exitRaw)});
  }
  row.operational_status = supervisor.status;
  row.abnormal_exits = supervisor.abnormal_exits;
  row.attempt_count = supervisor.attempts;
  row.identity.supervisor = supervisor.identity;
  row.evidence_sha256.supervisor = hash(supervisorRaw);
  if (eventsRaw) row.evidence_sha256.events = hash(eventsRaw);
  if (!cpRaw) {
    assert.equal(progressRaw,null,`${name} progress without checkpoint`);
    assert.equal(summaryRaw,null,`${name} summary without checkpoint`);
    row.anomalies.push('no durable checkpoint');
    timings.push({name,launchTimes,exitTimes,firstStart:firstStartEvent?.time_epoch_ms,supervisorFinished:terminalEvent.time_epoch_ms}); allRuns.push(row); continue;
  }
  const cp = unseal(JSON.parse(cpRaw));
  const expectedWorkerId = digest({configHash:entry.config_sha256,sourceHashes:entry.source_hashes,runtime:expectedRuntime});
  assert.equal(cp.identity,expectedWorkerId,`${name} worker identity`);
  assert.equal(supervisor.worker_identity,cp.identity);
  assert.ok(progressRaw,`${name} missing progress`);
  const progress = JSON.parse(progressRaw);
  assert.equal(progress.identity,cp.identity); assert.equal(progress.planned_games,2);
  assert.ok(Array.isArray(cp.games) && cp.games.length <= 2);
  const model = config.profiles[0], manifestsBase = resolve(root,'web/web前端/assets/research-ai');
  const manifestPath = resolve(manifestsBase,name==='gail' ? 'model-free-manifest.json' : 'transfer-v1/manifest.json');
  const manifest = await json(manifestPath), specs = manifest.models.filter(s=>s.id===model.modelId);
  assert.equal(specs.length,1); const spec=specs[0], assetPath=resolve(manifestsBase,spec.asset);
  assert.equal(await fileHash(assetPath),spec.asset_sha256);
  const manifestUrl=pathToFileURL(manifestPath).href, assetUrl=pathToFileURL(assetPath).href;
  const manifestHash=await fileHash(manifestPath);
  const needed = name==='gail' ? [manifestUrl,assetUrl] : [pathToFileURL(resolve(manifestsBase,'manifest.json')).href,manifestUrl,assetUrl];
  const neededHashes = new Map();
  for (const url of needed) neededHashes.set(url,await fileHash(fileURLToPath(url)));
  const responses=[], accepted=[];
  let units=0;
  for (const [i, record] of cp.games.entries()) {
    assert.equal(record.id,`paired-${i}`); assert.ok(Array.isArray(record.actions));
    assert.ok(record.actions.length <= config.maxPlies);
    const game = new GameEngine(settings);
    for (const [n, action] of record.actions.entries()) {
      assert.equal(game.gameOver,false); assert.equal(action.actor,game.currentPlayer);
      assert.equal(action.profileIndex,action.actor==='BLACK'?i:1-i);
      const profile=config.profiles[action.profileIndex], state=serializeEngineState(game), requestId=`${record.id}-${n}`;
      const meta=row.profile_metadata[action.profileIndex]; meta.actions++;
      assert.equal(digest(state),action.before); eq(state.historyHashes,[...game.historyHashes]);
      const evidence=action.workerEvidence; assert.ok(evidence?.request && evidence.ready && evidence.result);
      const req=evidence.request, request=captureWorkerRequest(game,requestId), result=evidence.result;
      assert.equal(req.type,'COMPUTE'); assert.equal(req.requestId,requestId); assert.equal(req.aiPlayer,game.currentPlayer);
      assert.equal(req.topN,1); assert.equal(req.enableProgress,true); eq(req.serializedState,state);
      for (const [key,value] of Object.entries(profile)) assert.equal(req[key],value);
      for (const [type,message] of [['READY',evidence.ready],['RESULT',result]]) {
        assert.equal(message.type,type); assert.equal(message.strategy,profile.strategy);
        assert.ok(isWorkerResultForRequest(game,request,message),`${name} ${requestId} ${type} identity`);
      }
      if(evidence.lastProgress) {
        const progressMessage=evidence.lastProgress;
        assert.equal(progressMessage.type,'PROGRESS'); assert.equal(progressMessage.strategy,profile.strategy);
        assert.ok(isWorkerResultForRequest(game,request,progressMessage));
        const reason=progressMessage.searchInfo?.fallbackReason ?? 'unspecified';
        count(row.progress_reasons,reason); count(meta.progress_reasons,reason);
      }
      eq(action.modelInfo,result.modelInfo ?? null); eq(action.searchStats,result.searchStats ?? null); eq(action.tacticalInfo,result.tacticalInfo ?? null);
      const move=result.moves?.[0]; assert.ok(move); eq(move.point,action.point);
      if (profile.modelId) {
        const m=action.modelSource; assert.ok(m); const selected=m.selected;
        eq(selected,{id:model.modelId,strategy:model.strategy,manifestUrl,manifestSha256:manifestHash,assetUrl,assetSha256:spec.asset_sha256});
        for (const url of needed) assert.ok(m.fetched.some(item=>item.url===url && item.sha256===neededHashes.get(url)),`${name} missing fetch ${url}`);
        for (const item of m.fetched) assert.equal(item.sha256,neededHashes.get(item.url),`${name} unexpected fetch`);
        if(name==='gail') assert.equal(result.modelInfo,null);
        else assert.equal(result.modelInfo?.id,model.modelId);
      }
      const decisionSource=action.searchStats?.decisionSource ?? (action.searchStats?.algorithm==='native-terminal-winning-pass' ? 'native-terminal-winning-pass' : 'worker-result-unspecified');
      const tacticalStatus=action.tacticalInfo?.status ?? 'unspecified';
      count(row.decision_sources,decisionSource); count(meta.decision_sources,decisionSource);
      count(row.tactical_statuses,tacticalStatus); count(meta.tactical_statuses,tacticalStatus);
      count(meta.search_algorithms,action.searchStats?.algorithm ?? 'not-reported');
      count(meta.search_partial,action.searchStats?.partial === true ? 'partial' : action.searchStats?.partial === false ? 'complete' : 'not-reported');
      if(Number.isInteger(action.searchStats?.completedSimulations)) count(meta.completed_simulations,String(action.searchStats.completedSimulations));
      for (const key of ['preparationMs','returnedMs','workerMs','validationMs','executionMs','postStateMs','acceptedActionMs']) assert.ok(Number.isFinite(action[key]) && action[key]>=0,`${name} bad ${key}`);
      assert.equal(action.acceptedWithinResponseBudget,action.acceptedActionMs<=config.timeoutMs);
      responses.push(action.returnedMs); accepted.push(action.acceptedActionMs);
      if(!action.acceptedWithinResponseBudget) row.after_response_budget++;
      let applied;
      if(action.type==='pass') { assert.equal(action.point,null); assert.equal(move.type,'pass'); applied=game.skipTurn(); }
      else { assert.equal(action.type,'move'); assert.ok(game.getLegalMoves().some(x=>JSON.stringify(x.point)===JSON.stringify(action.point))); applied=game.playMove(action.point); }
      assert.equal(applied.success,true); const after=serializeEngineState(game);
      eq(after.historyHashes,[...game.historyHashes]); assert.equal(digest(after),action.after);
    }
    const result=record.result;
    if(result?.status==='terminal') {
      assert.equal(game.gameOver,true); GameEngine.prototype._updateTerritories.call(game);
      const area=Object.fromEntries(['BLACK','WHITE'].map(p=>[p,game.cachedTerritories[p].area]));
      const best=Math.max(...Object.values(area)), leaders=Object.keys(area).filter(p=>area[p]===best);
      eq(result.outcome,{area,leaders});
    } else if(result?.status==='truncated') {
      assert.equal(game.gameOver,false); assert.equal(record.actions.length,config.maxPlies);
    } else if(result) {
      assert.ok(['timeout','error','identity-error','no-result','illegal'].includes(result.status));
      assert.equal(game.gameOver,false); assert.ok(record.actions.length<config.maxPlies);
      assert.equal(result.actor,game.currentPlayer); assert.equal(result.timeoutForfeit,result.status==='timeout');
      assert.equal(result.winner,result.status==='timeout' ? (game.currentPlayer==='BLACK'?'WHITE':'BLACK') : null);
    } else assert.equal(i,cp.games.length-1,'only final game may be incomplete');
    if(i<cp.games.length-1) assert.ok(result,'later game requires previous result');
    units+=record.actions.length+(result?1:0);
    row.games.push({id:record.id,actions:record.actions.length,status:result?.status ?? 'INCOMPLETE',
      ...(result?.status==='terminal'?{outcome:result.outcome}:{}),
      seats:{BLACK:config.profiles[i],WHITE:config.profiles[1-i]}});
  }
  assert.equal(cp.units,units); assert.equal(progress.progress_units,units); assert.equal(supervisor.progress_units,units);
  assert.equal(progress.completed_games,cp.games.filter(g=>g.result).length);
  if(summaryRaw) {
    const summary=JSON.parse(summaryRaw); assert.equal(summary.fixture,false); assert.equal(summary.identity,cp.identity);
    assert.equal(summary.configHash,entry.config_sha256); eq(summary.sourceHashes,entry.source_hashes); eq(summary.runtime,expectedRuntime);
    eq(summary.profiles,config.profiles); assert.equal(summary.responseTimeoutMs,config.timeoutMs);
    eq(summary.games,cp.games.map(g=>({id:g.id,actions:g.actions.length,result:g.result})));
    const counts=Object.fromEntries(['terminal','truncated','timeout','error','identity-error','no-result','illegal'].map(status=>[status,cp.games.filter(g=>g.result?.status===status).length]));
    eq(summary.counts,counts);
    assert.equal(summary.actionsAcceptedAfterResponseBudget,row.after_response_budget);
    row.evidence_sha256.summary=hash(summaryRaw);
  }
  if(supervisor.status==='COMPLETE') { assert.ok(summaryRaw); assert.equal(progress.status,'COMPLETE'); assert.equal(cp.games.length,2); assert.ok(cp.games.every(g=>g.result)); }
  const stats = values => { if(!values.length)return null; const a=[...values].sort((x,y)=>x-y); return {n:a.length,p50:a[Math.ceil(.5*a.length)-1],p95:a[Math.ceil(.95*a.length)-1],max:a.at(-1),method:'nearest-rank'}; };
  row.action_count=responses.length; row.completed_games=cp.games.filter(g=>g.result).length; row.durable_units=units;
  row.response_ms=stats(responses); row.accepted_ms=stats(accepted);
  row.identity.worker=cp.identity; row.evidence_sha256.checkpoint=hash(cpRaw); row.evidence_sha256.progress=hash(progressRaw);
  timings.push({name,launchTimes,exitTimes,firstStart:firstStartEvent?.time_epoch_ms,supervisorFinished:terminalEvent.time_epoch_ms}); allRuns.push(row);
}
const first=timings.find(x=>x.name==='gail'), second=timings.find(x=>x.name==='topology');
let serial='not-applicable';
if(second?.launchTimes.length) {
  assert.ok(first?.exitTimes.length,'topology started without recorded gail exit');
  assert.ok(Number.isFinite(first.supervisorFinished) && Number.isFinite(second.firstStart));
  serial=Math.max(...first.exitTimes)<=Math.min(...second.launchTimes) && first.supervisorFinished<=second.firstStart?'verified':'overlap';
}
const allTerminal=allRuns.length===2 && allRuns.every(r=>r.operational_status==='COMPLETE' && r.games.length===2 && r.games.every(g=>g.status==='terminal'));
const anomalies=allRuns.flatMap(r=>r.anomalies.map(a=>`${r.name}: ${a}`));
if(serial==='overlap') anomalies.push('supervised job windows overlap');
const report={schema:'lifeline-neural-g11-pilot-independent-verification-v1',status:anomalies.length?'ANOMALY':allTerminal?'VERIFIED_FOUR_TERMINAL':'VERIFIED_PARTIAL',
  checked_at:new Date().toISOString(),elapsed_ms:performance.now()-started,scope:'Web Worker g11 compatibility and cost pilot; no strength admission or training claim',
  protocol_sha256:hash(pRaw),verifier_sha256:hash(await bytes(sourcePath)),source_commit:protocol.source_commit,
  serial_timing:serial,deadline:protocol.deadline,planned_games:4,terminal_games:allRuns.flatMap(r=>r.games).filter(g=>g.status==='terminal').length,
  completed_game_results:allRuns.reduce((n,r)=>n+r.completed_games,0),durable_units:allRuns.reduce((n,r)=>n+(r.durable_units ?? 0),0),runs:allRuns,anomalies,
  limitations:['Repeated same-opening seat swap is not independent training seeds or generalization evidence','Worker includes terminal PASS, possible partial/fallback and tactical overlay','Model-free identity is a controlled loading-chain receipt, not a Worker modelInfo echo','Current-model numerical parity uses Web-captured inputs; historical checkpoint training source and independent encoder parity remain unverified','Browser/device latency, WeChat compatibility and product admission are outside this trial']};
process.stdout.write(JSON.stringify(report,null,2)+'\n');
process.exitCode=anomalies.length?2:0;
