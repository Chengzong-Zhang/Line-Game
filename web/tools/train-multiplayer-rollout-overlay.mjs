import { rejectRetiredTrainingEntry } from "./training-policy-v1.mjs";
// Append explicitly weighted, transactionally committed policy labels to an
// immutable trajectory dataset. Never consumes arena/evaluation trajectories.
import { readFile, writeFile, mkdir, copyFile, readdir, rename } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { sha, seal, unseal, json, atomic, immutable, lease, loadRuntime, restoreEngine, softmax } from './multiplayer-data-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SELF = fileURLToPath(import.meta.url);
const LIB = resolve(ROOT, 'web/tools/multiplayer-data-lib.mjs');
const SOURCES = ['GameEngine.js','AIEngine.js','MultiplayerSearch.js','ResearchAI.js','AIStateProtocol.js',
  'MultiplayerRollout.js','ThreePlayerSearchAI.js','ThreePlayerAI.js','ThreePlayerSearchOptions.js'];
const ASSETS = ['three-player-policy-v1.json','three-player-search-v4-round12.json','hex-player-policy-v1.json'];
const exists = async p => (await readFile(p).catch(e => e.code === 'ENOENT' ? null : Promise.reject(e))) !== null;
const hashFile = async p => sha(await readFile(p));
const check = (condition, message) => { if (!condition) throw new Error(message); };
const pointKey = point => point === null ? 'PASS' : point.join(',');
const options = Object.fromEntries(process.argv.slice(3).reduce((a,v,i,all) => i % 2 ? a : [...a,[v.replace(/^--/,''),all[i+1]]], []));

async function prepare() {
  rejectRetiredTrainingEntry("multiplayer-rollout-overlay-v1");
  const baseRoot=resolve(options.base), root=resolve(options.root), base=await json(resolve(baseRoot,'manifest.json'));
  check(root!==baseRoot && base.status==='COMPLETE','Invalid immutable base');
  check(!await exists(resolve(root,'protocol.json')),'Preparation needs a fresh directory');
  await mkdir(resolve(root,'runtime'),{recursive:true});
  const frozen={};
  for(const name of SOURCES){
    const target=resolve(root,'runtime',name); await copyFile(resolve(ROOT,'web/web前端',name),target); frozen[target]=await hashFile(target);
  }
  await writeFile(resolve(root,'runtime/package.json'),'{"type":"module"}\n');
  frozen[resolve(root,'runtime/package.json')]=await hashFile(resolve(root,'runtime/package.json'));
  for(const name of ASSETS){
    const target=resolve(root,'runtime',name);await copyFile(resolve(ROOT,'web/web前端/assets/research-ai',name),target);frozen[target]=await hashFile(target);
  }
  const baseFiles={[resolve(baseRoot,'manifest.json')]:await hashFile(resolve(baseRoot,'manifest.json'))};
  const selected=[],seen=new Set();
  for(const record of base.episodes){
    const path=resolve(baseRoot,record.path); check(await hashFile(path)===record.sha256,'Base episode drift');baseFiles[path]=record.sha256;
    if(record.playerCount<3)continue;
    if(options.fixture==='1' && !(record.playerCount===3&&record.gridSize===5)) continue;
    const episode=await json(path);
    for(const index of [...new Set([Math.floor(episode.samples.length/2),episode.samples.length-1])]){
      const sample=episode.samples[index],stateSha=sha(JSON.stringify(sample.state));
      if(!sample.legal.length)continue;
      if(seen.has(stateSha))continue;seen.add(stateSha);
      selected.push({id:`${record.id}-${index}`,episodeId:record.id,index,stateSha,split:record.split,
        playerCount:record.playerCount,gridSize:record.gridSize,path:record.path,episodeSha256:record.sha256});
    }
  }
  const protocol={schema:'lifeline-multiplayer-rollout-overlay-v1',baseRoot,baseIdentity:base.identity,
    baseManifestSha256:baseFiles[resolve(baseRoot,'manifest.json')],baseFiles,frozen,
    implementation:{[SELF]:await hashFile(SELF),[LIB]:await hashFile(LIB)},selected,
    teacher:{plies:options.fixture==='1'?0:24,timeMs:options.fixture==='1'?10000:650,temperature:0.12,
      label:'Complete all-root 24-ply canonical-area selfish rollout value softmax; incomplete phase uses medium score softmax',
      pass:'Excluded and remaining probabilities renormalized; excluded PASS mass recorded'},
    copies:8,selection:'Each original multiplayer episode midpoint and last sampled state; exact serialized-state dedup; inherited whole-trajectory split',
    scope:'Development labels only; no evaluation positions; completed labels survive resume unchanged; incomplete timed searches are not deterministic',
    fixture:options.fixture==='1'};
  await atomic(resolve(root,'protocol.json'),seal(protocol));
  console.log(JSON.stringify({status:'PREPARED',root,uniqueLabels:selected.length,identity:sha(JSON.stringify(protocol))}));
}

async function context(root){
  const protocol=unseal(await json(resolve(root,'protocol.json'))),identity=sha(JSON.stringify(protocol));
  for(const [path,hash] of Object.entries({...protocol.baseFiles,...protocol.frozen,...protocol.implementation}))
    check(await hashFile(path)===hash,`Frozen input drift: ${path}`);
  return {protocol,identity};
}

async function teacherRuntime(root){
  const runtime=await loadRuntime(resolve(root,'runtime'));
  const {MultiplayerRolloutAI}=await import(pathToFileURL(resolve(root,'runtime/MultiplayerRollout.js')).href);
  const {ThreePlayerSearchAI}=await import(pathToFileURL(resolve(root,'runtime/ThreePlayerSearchAI.js')).href);
  const specs={};for(const name of ASSETS)specs[name]=await json(resolve(root,'runtime',name));
  class FastPolicy{
    constructor(spec){this.spec=spec;}
    getTopMoves(engine,player,n){
      const moves=runtime.fastPolicyCandidates(engine,player).map(m=>({point:m.point,score:m.features.reduce((v,x,i)=>v+x*this.spec.weights[i],0)/(this.spec.temperature??1)}));
      return moves.sort((a,b)=>b.score-a.score||a.point[1]-b.point[1]||a.point[0]-b.point[0]).slice(0,n);
    }
  }
  function medium(engine){
    const v4=engine.playerCount===3&&[5,7,9].includes(engine.gridSize);
    const spec=specs[engine.playerCount===3?(v4?'three-player-search-v4-round12.json':'three-player-policy-v1.json'):'hex-player-policy-v1.json'];
    if(!v4)return {spec,ai:new FastPolicy(spec)};
    const ai=new ThreePlayerSearchAI(spec);ai.base=new FastPolicy(spec);ai.responses=spec.search.opponents.map(s=>new FastPolicy(s));
    return {spec,ai};
  }
  return {...runtime,MultiplayerRolloutAI,medium};
}

async function generateLabel(ctx,runtime,selection){
  const {protocol,identity}=ctx,episode=await json(resolve(protocol.baseRoot,selection.path)),sample=episode.samples[selection.index];
  check(sha(JSON.stringify(sample.state))===selection.stateSha,'Selected state drift');
  const engine=restoreEngine(runtime,sample.state),before=JSON.stringify(runtime.serializeEngineState(engine));
  const medium=runtime.medium(engine),started=performance.now();
  // Full medium ranking is a label source. Pass through its best move so rollout
  // does not pay for the medium twice; total 650 ms includes this medium call.
  const mediumMoves=medium.ai.getTopMoves(runtime.isolatedSearchEngine(engine),engine.currentPlayer,engine.validPositions.length+1);
  const mediumMs=performance.now()-started;
  const fallback=mediumMoves[0]??{point:null,score:0};
  const ai=new runtime.MultiplayerRolloutAI({basePolicy:medium.spec,responsePolicies:[medium.spec],
    fallbackMove:fallback,timeMs:Math.max(1,protocol.teacher.timeMs-mediumMs),rolloutPlies:protocol.teacher.plies});
  const ranked=ai.getTopMoves(engine,engine.currentPlayer,engine.validPositions.length+1),stats=ai.lastSearch;
  const completed=stats.completedPhases.some(p=>p.rolloutPlies===protocol.teacher.plies&&p.responsePolicies===1&&p.roots===sample.legal.length+1);
  const moves=completed?ranked:mediumMoves;
  check(moves.length>0,'Missing teacher actions');
  const probabilities=softmax(moves.map(m=>m.score),completed?protocol.teacher.temperature:1);
  const target=Array(sample.target.length).fill(0);let discardedPassMass=0;
  for(let i=0;i<moves.length;i++){
    if(moves[i].point===null){discardedPassMass+=probabilities[i];continue;}
    const index=engine._keyToIdx.get(pointKey(moves[i].point));check(sample.legal.includes(index),'Teacher illegal placement');target[index]+=probabilities[i];
  }
  const sum=target.reduce((a,b)=>a+b,0);check(sum>0,'Teacher assigned no placement mass');
  for(const index of sample.legal)target[index]/=sum;
  check(JSON.stringify(runtime.serializeEngineState(engine))===before,'Teacher mutated original state');
  return seal({schema:'lifeline-multiplayer-rollout-label-v1',identity,selection,target,teacherSource:completed?'rollout24-complete':'medium-fallback',
    mediumId:medium.spec.id,mediumMs,elapsedMs:performance.now()-started,discardedPassMass,teacherSelectedPass:moves[0].point===null,stats,
    rawScores:moves.map(m=>({point:m.point,score:m.score})),temperature:completed?protocol.teacher.temperature:1});
}

async function validateLabel(root,ctx,selection){
  const label=unseal(await json(resolve(root,'labels',`${selection.id}.json`)));
  check(label.identity===ctx.identity&&JSON.stringify(label.selection)===JSON.stringify(selection),'Label identity mismatch');
  const sample=(await json(resolve(ctx.protocol.baseRoot,selection.path))).samples[selection.index];
  check(label.target.length===sample.target.length&&label.target.every((v,i)=>Number.isFinite(v)&&v>=0&&(sample.legal.includes(i)||v===0)),'Invalid target mask');
  check(Math.abs(label.target.reduce((a,b)=>a+b,0)-1)<1e-8,'Unnormalized target');
  const complete=label.stats.completedPhases.some(p=>p.rolloutPlies===ctx.protocol.teacher.plies&&p.responsePolicies===1&&p.roots===sample.legal.length+1);
  check((label.teacherSource==='rollout24-complete')===complete,'Partial phase used as teacher');
  const scores=label.rawScores,prob=softmax(scores.map(m=>m.score),label.temperature),expected=Array(label.target.length).fill(0);
  const runtime=await loadRuntime(resolve(root,'runtime')),engine=restoreEngine(runtime,sample.state);let pass=0;
  for(let i=0;i<scores.length;i++)if(scores[i].point===null)pass+=prob[i];else expected[engine._keyToIdx.get(pointKey(scores[i].point))]+=prob[i];
  const total=expected.reduce((a,b)=>a+b,0);check(Math.abs(pass-label.discardedPassMass)<1e-12,'PASS accounting mismatch');
  check(expected.every((v,i)=>Math.abs(v/total-label.target[i])<1e-12),'Root softmax mismatch');
  return label;
}

async function assemble(root,ctx){
  const {protocol,identity}=ctx,base=await json(resolve(protocol.baseRoot,'manifest.json')),records=[],counts={};let additions=0,teacherSelectedPass=0;
  for(const record of base.episodes){
    const raw=await readFile(resolve(protocol.baseRoot,record.path)),original=JSON.parse(raw),episode=structuredClone(original);
    const selected=protocol.selected.filter(s=>s.episodeId===record.id);
    for(const item of selected){
      const label=await validateLabel(root,ctx,item),key=`${item.playerCount}/${item.gridSize}/${label.teacherSource}`;counts[key]=(counts[key]??0)+1;
      teacherSelectedPass+=Number(label.teacherSelectedPass);
      for(let repetition=0;repetition<protocol.copies;repetition++){
        episode.samples.push({...structuredClone(original.samples[item.index]),target:label.target,
          rolloutTeacher:{labelId:item.id,stateSha:item.stateSha,source:label.teacherSource,repetition,explicitWeight:protocol.copies}});additions++;
      }
    }
    const target=resolve(root,record.path);
    if(selected.length){delete episode.integrity;episode.rolloutOverlay={identity,baseSamples:original.samples.length,uniqueLabels:selected.length,copies:protocol.copies};await immutable(target,seal(episode));}
    else if(await exists(target))check(await hashFile(target)===record.sha256,'Unmodified base differs');else {await mkdir(dirname(target),{recursive:true});await writeFile(target,raw);}
    records.push({...record,base_sha256:record.sha256,sha256:await hashFile(target),samples:episode.samples.length});
  }
  const {integrity,...baseBody}=base;
  await immutable(resolve(root,'manifest.json'),seal({...baseBody,identity,episodes:records,rolloutOverlay:{protocolSha256:await hashFile(resolve(root,'protocol.json')),uniqueLabels:protocol.selected.length,additions,copies:protocol.copies},base_manifest_path:resolve(protocol.baseRoot,'manifest.json')}));
  const report={status:'PASS_ROLLOUT_TARGET_OVERLAY',identity,manifestSha256:await hashFile(resolve(root,'manifest.json')),protocolSha256:await hashFile(resolve(root,'protocol.json')),
    uniqueLabels:protocol.selected.length,uniqueTrajectories:new Set(protocol.selected.map(s=>s.episodeId)).size,additionalWeightedSamples:additions,byPlayersSizeSource:counts,teacherSelectedPass,
    originalSamples:base.episodes.reduce((n,r)=>n+r.samples,0),wholeTrajectorySplitsPreserved:true,allOriginalSamplesPreserved:true,
    completedRollout: Object.entries(counts).filter(([k])=>k.endsWith('/rollout24-complete')).reduce((n,[,v])=>n+v,0),
    limitations:['Whole-trajectory split only; original shared states remain.','Only completed all-root phases are rollout teachers.','Most large states may use medium fallback.','Eight copies are sample weights, not eight independent observations.']};
  await immutable(resolve(root,'overlay-verification.json'),seal(report));return report;
}

async function run(){
  rejectRetiredTrainingEntry("multiplayer-rollout-overlay-v1");
  const root=resolve(options.root);await mkdir(resolve(root,'labels'),{recursive:true});const release=await lease(root);
  try{
    const ctx=await context(root),runtime=await teacherRuntime(root);let done=0;
    const progress=async status=>atomic(resolve(root,'progress.json'),seal({status,identity:ctx.identity,progress_units:done,total_units:ctx.protocol.selected.length}));
    for(const name of await readdir(resolve(root,'labels')))if(name.endsWith('.tmp')){
      await mkdir(resolve(root,'interrupted-writes'),{recursive:true});await rename(resolve(root,'labels',name),resolve(root,'interrupted-writes',`${Date.now()}-${name}`));
    }
    for(const selection of ctx.protocol.selected){
      const path=resolve(root,'labels',`${selection.id}.json`);
      if(await exists(path)){await validateLabel(root,ctx,selection);done++;continue;}
      for(const [marker,status] of [['STOP','STOPPED'],['PAUSE','PAUSED']])if(await exists(resolve(root,marker))){await progress(status);return;}
      const label=await generateLabel(ctx,runtime,selection);await immutable(path,label);done++;await progress('RUNNING');
      if(ctx.protocol.fixture&&options['test-crash-after']===String(done)&&!await exists(resolve(root,'test-crashed'))){await writeFile(resolve(root,'test-crashed'),'one controlled unexpected exit\n');process.exit(71);}
      if(ctx.protocol.fixture&&options['test-delay'])await new Promise(r=>setTimeout(r,Number(options['test-delay'])));
    }
    const report=await assemble(root,ctx);await progress('COMPLETE');console.log(JSON.stringify(report));
  }finally{await release();}
}

try{
  if(process.argv[2]==='prepare')await prepare();
  else if(process.argv[2]==='run')await run();
  else if(process.argv[2]==='verify'){const root=resolve(options.root),ctx=await context(root);console.log(JSON.stringify(await assemble(root,ctx)));}
  else throw new Error('Expected prepare, run or verify');
}catch(error){console.error(error.stack);process.exitCode=error.code==='EADDRINUSE'?76:78;}
