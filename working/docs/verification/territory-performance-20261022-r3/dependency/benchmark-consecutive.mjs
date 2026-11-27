import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { FRAME_CASES, makeFrameFixture, median } from '../../../../web/web前端/tests/frame-latency-fixtures.mjs';
Error.stackTraceLimit = 0;
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const hash = value => createHash('sha256').update(value).digest('hex');
const option = (name, fallback) => { const i=process.argv.indexOf(name);return i<0?fallback:process.argv[i+1]; };
const load = async file => { const source=await fs.readFile(file);return { Engine:(await import(`data:text/javascript;base64,${source.toString('base64')}`)).default,sha256:hash(source) }; };
if (!isMainThread) {
  const {Engine}=await load(workerData.file);
  parentPort.on('message',({settings,state,points})=>{
    try {
      const engine=new Engine(settings);engine._restoreReplayState(state);
      for(const player of engine.activePlayers)engine._computeTerritory(player);
      const steps=[];
      for(const point of points) {
        assert.equal(engine.playMove(point).success,true);
        const before=engine._getTerritoryDependencyStats?.();
        const start=performance.now();
        const territories=engine.activePlayers.map(player=>engine._computeTerritory(player));
        const ms=performance.now()-start;
        steps.push({ms,territories,before,after:engine._getTerritoryDependencyStats?.(),
          stateHash:engine._computeStateHash(engine.currentPlayer),historyHash:hash(JSON.stringify([...engine.historyHashes]))});
      }
      parentPort.postMessage({ok:true,steps});
    }catch(error){parentPort.postMessage({ok:false,error:String(error)});}
  });
} else {
  const baselinePath=path.join(repo,'local_artifacts/territory-performance-20261022-r3/baseline/web/GameEngine.js');
  const candidatePath=path.resolve(repo,option('--candidate','local_artifacts/territory-performance-20261022-r3/candidates/dependency/GameEngine.js'));
  const target=path.resolve(repo,option('--output','docs/verification/territory-performance-20261022-r3/dependency/consecutive.json'));
  await assert.rejects(fs.access(target),{code:'ENOENT'});
  const baseline=await load(baselinePath),candidate=await load(candidatePath);
  const fixturesBytes=await fs.readFile(path.join(repo,'docs/verification/territory-performance-20261022-r3/dependency/targeted-final.json'));
  const fixtures=JSON.parse(fixturesBytes);
  assert.equal(baseline.sha256,fixtures.hashes.baseline);
  const samples=Number(option('--samples','7')),warmups=Number(option('--warmups','2'));
  assert.ok(Number.isInteger(samples)&&samples>0&&samples<=15&&Number.isInteger(warmups)&&warmups>=0&&warmups<=3);
  const runner=file=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{file}});let pending=null;
    const finish=(error,result)=>{if(!pending)return;const task=pending;pending=null;clearTimeout(task.timer);error?task.reject(error):task.resolve(result);};
    worker.on('message',result=>finish(result.ok?null:Error(result.error),result));worker.on('error',error=>finish(error));
    worker.on('exit',code=>finish(Error(`Worker exited ${code}`)));
    return {run:data=>new Promise((resolve,reject)=>{assert.equal(pending,null);pending={resolve,reject,timer:setTimeout(()=>{finish(Error('60 second limit'));worker.terminate();},60000)};worker.postMessage(data);}),close:()=>worker.terminate()};
  };
  const runners={baseline:runner(baselinePath),candidate:runner(candidatePath)};
  const report={status:'RUNNING',hashes:{baseline:baseline.sha256,current:candidate.sha256},
    fixtureReportSha256:hash(fixturesBytes),verifierSha256:hash(await fs.readFile(fileURLToPath(import.meta.url))),node:process.version,samples,warmups,
    scope:'Node exact territory computation immediately after each actual legal move; initial identical query warms the preceding position but is not timed. Fresh engine per four-move sequence; two persistent variant Workers; sequential alternating runs. No repeat-position timings, browser or device claim.',cases:[]};
  try {
    for(const spec of FRAME_CASES) {
      const settings={...spec,rulesVersion:'territory-v2',deferTerritoryUpdates:true};
      const fixture=makeFrameFixture(baseline.Engine,spec),state=fixture._captureReplayState();
      const points=fixtures.actualMoveReuse.filter(row=>row.fixture===spec.name).map(row=>row.point);
      assert.equal(points.length,4);
      const times={baseline:[],candidate:[]};let expected=null,stats;
      for(let round=-warmups;round<samples;round++)for(const variant of (round+warmups)%2?['candidate','baseline']:['baseline','candidate']) {
        const result=await runners[variant].run({settings,state,points});
        const values=result.steps.map(step=>({territories:step.territories,stateHash:step.stateHash,historyHash:step.historyHash}));
        if(!expected)expected=values;else assert.deepEqual(values,expected,`${spec.name}/${variant}/${round}`);
        if(round>=0)times[variant].push(result.steps.map(step=>step.ms));
        if(variant==='candidate')stats=result.steps.map(step=>({before:step.before,after:step.after}));
      }
      const row={fixture:spec.name,points,resultSha256:hash(JSON.stringify(expected)),times,
        totalMedianMs:Object.fromEntries(Object.entries(times).map(([name,rows])=>[name,median(rows.map(row=>row.reduce((sum,n)=>sum+n,0)))])),
        stepMedianMs:points.map((point,i)=>({point,baseline:median(times.baseline.map(row=>row[i])),candidate:median(times.candidate.map(row=>row[i]))})),stats};
      report.cases.push(row);console.log(JSON.stringify({fixture:row.fixture,totalMedianMs:row.totalMedianMs,stepMedianMs:row.stepMedianMs}));
    }
    report.status='PASS_EXACT_CONSECUTIVE_MOVE_COMPARISON';
    await fs.writeFile(target,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  }finally{await Promise.all(Object.values(runners).map(item=>item.close()));}
}
