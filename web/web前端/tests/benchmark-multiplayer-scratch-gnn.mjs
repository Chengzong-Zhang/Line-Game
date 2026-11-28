import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { unseal, restoreEngine } from '../../tools/multiplayer-data-lib.mjs';
import { forwardScratchGnn, createScratchMultiplayerModel } from '../../tools/experiments/MultiplayerScratchGnn.mjs';

const SELF = fileURLToPath(import.meta.url), hash = bytes => createHash('sha256').update(bytes).digest('hex');
const [outputArg, workerFlag] = process.argv.slice(2), output = resolve(outputArg ?? '');
assert(outputArg, 'A fresh output JSON path is required');
const partial = `${output}.partial.json`, MAX_MS = 40000;
const oracle = resolve('local_artifacts/multiplayer-20261023/teacher-runtime-v5/frozen');
const summary = values => { const sorted = [...values].sort((a,b)=>a-b); return { count: sorted.length,
  min: sorted[0] ?? null, median: sorted[Math.floor(sorted.length/2)] ?? null, max: sorted.at(-1) ?? null }; };

if (workerFlag !== '--worker') {
  assert(!existsSync(output) && !existsSync(partial), 'Benchmark evidence must use a fresh path');
  const start = performance.now();
  const child = spawn(process.execPath, [SELF, output, '--worker'], { windowsHide: true, stdio: ['ignore','pipe','pipe'] });
  let stdout = '', stderr = '', hardStopped = false;
  child.stdout.on('data', bytes => { stdout += bytes.toString(); });
  child.stderr.on('data', bytes => { stderr += bytes.toString(); });
  const timeout = setTimeout(() => { hardStopped = true; child.kill('SIGKILL'); }, MAX_MS);
  const ended = await new Promise((resolveDone, reject) => { child.once('error',reject); child.once('exit',(code,signal)=>resolveDone({code,signal})); });
  clearTimeout(timeout);
  const data = existsSync(partial) ? JSON.parse(await readFile(partial,'utf8')) : { rows: [], status: 'NO_COMPLETED_PAIR' };
  data.supervision = { maxMs: MAX_MS, elapsedMs: performance.now()-start, hardStopped, ...ended, stdout, stderr };
  data.status = ended.code === 0 && data.rows.length === 4 && data.rows.every(row=>row.pairs.length===5)
    ? 'COMPLETED_BOUNDED_SCRATCH_GNN_PAIRED_BENCHMARK' : 'INCOMPLETE_BOUNDED_SCRATCH_GNN_PAIRED_BENCHMARK';
  await writeFile(output,JSON.stringify(data,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({status:data.status,groups:data.rows.length,pairs:data.rows.reduce((n,row)=>n+row.pairs.length,0),supervision:data.supervision}));
} else {
  const indexPath = resolve(oracle,'../frozen-files.json'), indexBytes = readFileSync(indexPath), index = unseal(JSON.parse(indexBytes));
  assert.equal(hash(indexBytes),'2594770e7d2b1feb5f090bf5a5a0953677c41900f4256a653cca9baf1be95510');
  for(const [name,digest] of Object.entries(index)) assert.equal(hash(readFileSync(resolve(oracle,name))),digest);
  assert.equal(index['MultiplayerModel.js'],'7813e04ee2d580cd13513288fcdc30ac06bd73794ad106d1b631422ab6ffd79f');
  for(const name of ['ResearchAI.js','MultiplayerModel.js']) assert.equal(hash(readFileSync(resolve('web/web前端',name))),index[name]);
  const sourceFiles = [SELF,resolve('web/tools/experiments/MultiplayerScratchGnn.mjs'),
    resolve('web/web前端/MultiplayerModel.js'),resolve('web/web前端/ResearchAI.js')];
  const sourceHashes = Object.fromEntries(sourceFiles.map(file=>[file,hash(readFileSync(file))]));
  const [{GameEngine},{isolatedSearchEngine},modelModule,{createResearchModel}] = await Promise.all([
    import(pathToFileURL(resolve(oracle,'GameEngine.js')).href),import(pathToFileURL(resolve(oracle,'MultiplayerSearch.js')).href),
    import(pathToFileURL(resolve(oracle,'MultiplayerModel.js')).href),import(pathToFileURL(resolve(oracle,'ResearchAI.js')).href)]);
  const manifest=JSON.parse(readFileSync(resolve(oracle,'assets/research-ai/multiplayer-v1/manifest.json')));
  const spec=manifest.models.find(model=>model.id==='multiplayer-ultimate-v1');
  const bytes=readFileSync(resolve(oracle,'assets/research-ai/multiplayer-v1',spec.asset));assert.equal(hash(bytes),spec.asset_sha256);
  const raw=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength), inherited=createResearchModel(spec,raw);
  const models={reference:modelModule.createMultiplayerModel(spec,raw),scratch:createScratchMultiplayerModel(spec,raw)};
  const inputPath=resolve('local_artifacts/multiplayer-20261022/latency/fixtures.json'),inputBytes=readFileSync(inputPath);
  const fixtures=JSON.parse(inputBytes), selected=[3,4,5,6].map(players=>{
    const choices=fixtures.filter(row=>row.state.playerCount===players&&row.state.gridSize===15&&row.state.turnCount>=96);
    assert(choices.length);return choices.sort((a,b)=>a.state.turnCount-b.state.turnCount)[0];
  });
  const report={status:'RUNNING',createdAt:new Date().toISOString(),oracle,indexSha256:hash(indexBytes),
    inputPath,inputSha256:hash(inputBytes),sourceHashes,assetSha256:spec.asset_sha256,repetitions:5,warmupsPerImplementationPerPosition:1,rows:[],
    boundaries:['Four fixed existing size15 positions; no trajectory generation or 110-state correctness rerun.',
      'Alternate complete evaluate, shared encode/legal, then forward with all heads. Preserve every completed pair and report min/median/max.',
      'Node only: excludes browser scheduling, asset loading, Worker exchange and search. Not a universal one-second bound.',
      'External process supervision kills this worker at 40 seconds; incomplete raw pairs remain partial evidence.']};
  const persist=()=>{const temporary=`${partial}.${process.pid}.tmp`;writeFileSync(temporary,JSON.stringify(report,null,2)+'\n');renameSync(temporary,partial);};persist();
  const viewFor=(engine,player)=>{const view=Object.create(engine),union=new Set();
    for(const p of engine.activePlayers)if(p!==player)for(const edge of engine.edges[p])union.add(edge);
    view.edges={...engine.edges,ALL_OPPONENTS:union};view._getOpponents=()=>['ALL_OPPONENTS'];return view;};
  const measure=(name,engine)=>{
    let start=performance.now();models[name].evaluate(engine);const evaluateMs=performance.now()-start;
    start=performance.now();const encoded=modelModule.encodeMultiplayerPosition(engine);const encodeMs=performance.now()-start;
    const view=viewFor(engine,encoded.player);start=performance.now();
    if(name==='reference')modelModule.forwardMultiplayerGnn(inherited,view,encoded);else forwardScratchGnn(inherited,view,encoded);
    return {evaluateMs,encodeMs,forwardMs:performance.now()-start};};
  for(const fixture of selected){
    const engine=restoreEngine({GameEngine,isolatedSearchEngine},fixture.state),id=fixture.id??`p${engine.playerCount}-s15-t${engine.turnCount}`;
    assert.deepEqual(models.scratch.evaluate(engine),models.reference.evaluate(engine),'Warmup exact output');
    const row={id,players:engine.playerCount,turn:engine.turnCount,points:engine.validPositions.length,pairs:[],summary:{}};
    report.rows.push(row);persist();
    for(let i=0;i<5;i++){
      const order=i%2?['scratch','reference']:['reference','scratch'],pair={index:i,order};
      for(const name of order)pair[name]=measure(name,engine);row.pairs.push(pair);
      for(const metric of ['evaluateMs','encodeMs','forwardMs']){
        const reference=summary(row.pairs.map(pair=>pair.reference[metric])),scratch=summary(row.pairs.map(pair=>pair.scratch[metric]));
        row.summary[metric]={reference,scratch,medianSpeedup:reference.median/scratch.median};
      }persist();
    }
  }
  for(const [file,digest]of Object.entries(sourceHashes))assert.equal(hash(readFileSync(file)),digest,'Experiment source drift');
  assert.equal(hash(readFileSync(inputPath)),report.inputSha256,'Fixture drift');
  report.status='COMPLETE';persist();console.log('Four positions and twenty pairs complete.');
}
