import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { convertNativeArenaSearch } from '../../tools/native-search-dataset-from-arena-v1.mjs';
import { qualifyNativeSearchPolicy } from '../../tools/qualify-native-search-policy-v1.mjs';
import { prepareNativePolicyValueTargetUnits } from '../../tools/native-policy-value-target-unit-v1.mjs';
import { prepareNativePolicyValueDataset } from '../../tools/prepare-native-policy-value-data-v1.mjs';
import { sampleNativeSearchAction } from '../../tools/native-search-sampling-v1.mjs';

const sha = x => createHash('sha256').update(x).digest('hex'), digest=x=>sha(JSON.stringify(x));
const bytes=x=>Buffer.from(JSON.stringify(x)+'\n'), repo=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const work=await mkdtemp(resolve(repo,'working/tmp/native-search-data-fixture-'));
const settings={gridSize:5,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',rootMode:'classic',
  protectionRule:'duel-first-unprotected-v1',deferTerritoryUpdates:true};
const pv={strategy:'native-pv-puct-v1',candidatePath:resolve(work,'unused-candidate.json'),candidateSha256:'a'.repeat(64),
  testOnly:true,timeLimitMs:3000,searchTimeMs:2500,maxSimulations:64,maxNodes:64,maxDepth:12,cPuct:1.4,priorMix:0.05,proofTimeMs:75};
const config={schema:'lifeline-baseline-arena-v6-native-pv',fixture:true,maxPlies:1,settings,
  profiles:[pv,{strategy:'greedy',timeLimitMs:250}],
  openings:[{id:'one',actions:[{actor:'BLACK',type:'move',point:[0,1]}]},
    {id:'two',actions:[{actor:'BLACK',type:'move',point:[1,0]}]}],
  schedule:[{id:'game_one',openingId:'one',blackProfileIndex:1,whiteProfileIndex:0},
    {id:'game_two',openingId:'two',blackProfileIndex:1,whiteProfileIndex:0}]};
function makeGame(plan, runSeed = null) {
  const e=new GameEngine(settings);e._isReplayingBatch=true;
  const opening=config.openings.find(o=>o.id===plan.openingId),steps=[];
  function apply(action){assert.equal(e.currentPlayer,action.actor);const before=digest(serializeEngineState(e));
    const r=action.type==='pass'?e.skipTurn():e.playMove(action.point);assert.equal(r.success,true);
    return {...action,before,after:digest(serializeEngineState(e))};}
  for(const a of opening.actions)steps.push(apply(a));
  const st=serializeEngineState(e), openingProof={id:opening.id,steps,state:st,stateHash:digest(st)};
  const before=serializeEngineState(e), stateHash=digest(before), n=e.validPositions.length, legal=Array(n+1).fill(false);
  for(const move of e.getLegalMoves())legal[e._keyToIdx.get(move.point.join(','))]=true;legal[n]=true;
  const indices=legal.flatMap((ok,i)=>ok?[i]:[]), total=indices.length;
  assert.ok(total<64&&indices[0]!==n);
  const roots=indices.map(index=>({index,action:index===n?{type:'pass',point:null}:{type:'move',point:[...e.validPositions[index]]},
    visits:1,valueSum:0,prior:1/total,network_leaves:1,terminal_leaves:0,proven_leaves:0}));
  const selected=roots[0], spec=Object.fromEntries(['searchTimeMs','maxSimulations','maxNodes','maxDepth','cPuct','priorMix','proofTimeMs'].map(k=>[k,pv[k]]));
  const search={schema:'lifeline-native-policy-value-search-v1',root_state_sha256:stateHash,root_player:e.currentPlayer,
    legal_mask:legal,selected_index:selected.index,selected_action:selected.action,decision_source:'PUCT_APPROX_VISITS',
    policy_mask:false,policy_target:null,test_only:true,runtime_admitted:false,roots,
    budget:{maxSimulations:64,maxNodes:64,maxDepth:12,cPuct:1.4,priorMix:0.05,timeMs:2500,proofTimeMs:75,
      simulations:total,nodes:1,rootLegalActions:total,rootVisitedActions:total,rootCoverageComplete:true,
      forceRootCoverage:true,proveLeafPassWins:true,timedOut:false}};
  const actor=e.currentPlayer;
  const sampled=runSeed === null ? null : sampleNativeSearchAction({search,runSeed,gameId:plan.id,
    decisionIndex:steps.length,stateSha256:stateHash});
  const actual=sampled?.action ?? selected.action, action=apply({actor,...actual});
  const workerEvidence={requestId:plan.id+'-0',stateHash,actor,candidateSha256:pv.candidateSha256,
    candidateIdentity:'b'.repeat(64),embeddedBodySha256:'c'.repeat(64),searchSpec:spec,search};
  const actions=[{...action,profileIndex:0,workerEvidence,...(sampled ? {searchSampling:sampled.selection} : {})}];
  for(let i=0;i<2&&!e.gameOver;i++){const a=e.currentPlayer;actions.push({...apply({actor:a,type:'pass',point:null}),profileIndex:a==='BLACK'?1:0});}
  assert.equal(e.gameOver,true);e._updateTerritories();
  const area=Object.fromEntries(e.activePlayers.map(p=>[p,e.cachedTerritories[p].area]));
  const high=Math.max(...Object.values(area)),leaders=e.activePlayers.filter(p=>area[p]===high);
  return {id:plan.id,opening:openingProof,actions,result:{status:'terminal',outcome:{area,leaders}}};
}
const games=config.schedule.map(makeGame), cp={identity:'d'.repeat(64),units:games.reduce((n,g)=>n+g.actions.length+1,0),games};
const configRaw=bytes(config), checkpointRaw=bytes({...cp,integrity:digest(cp)});
const configPath=resolve(work,'config.json'),checkpointPath=resolve(work,'checkpoint.json'),splitMapPath=resolve(work,'split.json');
await writeFile(configPath,configRaw);await writeFile(checkpointPath,checkpointRaw);
await writeFile(splitMapPath,bytes({schema:'lifeline-arena-opening-split-v1',splits:{one:'train',two:'validation'}}));
const sourcePaths=['web/tools/native-policy-value-search-v1.mjs','web/tools/native-pv-arena-worker-v1.mjs',
 'web/tools/native-policy-value-search-evaluator-v1.mjs','web/web前端/GameEngine.js','web/web前端/AIStateProtocol.js'];
const sourceHashes={};for(const name of sourcePaths){const path=resolve(repo,name);sourceHashes[path]=sha(await readFile(path));}
await writeFile(resolve(work,'summary.json'),bytes({identity:cp.identity,configHash:sha(configRaw),sourceHashes}));
const params={configPath,checkpointPath,splitMapPath,outputRoot:resolve(work,'dataset')};
const result=await convertNativeArenaSearch(params);
assert.equal(result.records,2);assert.equal(result.decisions,2);
assert.equal(result.search_quality.eligible,2);assert.equal(result.search_quality.visits_per_root_min,1);
assert.equal(result.search_quality.visits_per_root_median,1);assert.equal(result.search_quality.excess_visits,0);
assert.ok(result.search_quality.mean_policy_entropy_nats>0);
const manifest=JSON.parse(await readFile(result.manifest));
assert.deepEqual(manifest.records.map(r=>r.kind),['native_search_policy-v1','native_search_policy-v1']);
for(const r of manifest.records){
  assert.equal(r.states.length,1);assert.equal(r.states[0].decision_index,1); // opening is not a policy label
  const trRaw=await readFile(resolve(result.output_root,r.trajectory.path)), evRaw=await readFile(resolve(result.output_root,r.search.path));
  const tr=JSON.parse(trRaw), ev=JSON.parse(evRaw); assert.equal(ev.decisions.length,1);
  const qualified=qualifyNativeSearchPolicy(tr,ev,{trajectorySha256:sha(trRaw)});
  assert.equal(qualified.records.length,1);assert.equal(qualified.records[0].value_mask,true);
  assert.equal(qualified.records[0].search_target.approximate,true);
  const prepared=await prepareNativePolicyValueTargetUnits({kind:'native_search_policy-v1',
    trajectoryBytes:new Uint8Array(trRaw),trajectorySha256:sha(trRaw),searchBytes:new Uint8Array(evRaw),searchSha256:sha(evRaw),testOnly:true});
  assert.equal(prepared.units.length,1);assert.equal(prepared.units[0].policy_mask,true);
}
// Policy remains valid on a truncated prefix, but value is unknown, not zero.
const first=manifest.records[0], tr=JSON.parse(await readFile(resolve(result.output_root,first.trajectory.path))),
  ev=JSON.parse(await readFile(resolve(result.output_root,first.search.path)));
const truncated=structuredClone(tr);truncated.actions=truncated.actions.slice(0,2);
truncated.result={kind:'truncated',final_state_sha256:truncated.actions.at(-1).after_sha256,reason:'fixture'};
const trRaw=bytes(truncated),ev2=structuredClone(ev);ev2.trajectory_sha256=sha(trRaw);const evRaw=bytes(ev2);
const truncatedUnits=await prepareNativePolicyValueTargetUnits({kind:'native_search_policy-v1',trajectoryBytes:new Uint8Array(trRaw),
  trajectorySha256:sha(trRaw),searchBytes:new Uint8Array(evRaw),searchSha256:sha(evRaw),testOnly:true});
assert.equal(truncatedUnits.units.length,1);assert.equal(truncatedUnits.units[0].value_mask,false);assert.equal(truncatedUnits.units[0].value_target,null);
// No full coverage means no search target; accounting remains internally consistent.
const partial=structuredClone(ev2),s=partial.decisions[0].worker_evidence.search,last=s.roots.at(-1);
last.visits=0;last.network_leaves=0;s.budget.simulations--;s.budget.rootVisitedActions--;s.budget.rootCoverageComplete=false;
assert.equal(qualifyNativeSearchPolicy(truncated,partial,{trajectorySha256:sha(trRaw)}).records.length,0);
for(const mutate of [
  x=>{x.decisions[0].worker_evidence.actor='BLACK';},
  x=>{x.decisions[0].worker_evidence.stateHash='f'.repeat(64);},
  x=>{x.decisions[0].worker_evidence.search.roots[0].visits++;},
  x=>{x.trajectory_sha256='e'.repeat(64);},
]){const bad=structuredClone(ev2);mutate(bad);assert.throws(()=>qualifyNativeSearchPolicy(truncated,bad,{trajectorySha256:sha(trRaw)}));}
const prepArgs={datasetRoot:result.output_root,manifestPath:result.manifest,expectedManifestSha256:result.manifest_sha256,
 runRoot:resolve(work,'prepared-run'),resume:false,deadlineEpochMs:Date.now()+600000,maxNewUnits:1};
await assert.rejects(prepareNativePolicyValueDataset({...prepArgs,faultAfterUnit:true}),/Injected interruption/);
const resumed=await prepareNativePolicyValueDataset({...prepArgs,resume:true});
assert.equal(resumed.completedRecords,1);
assert.equal((await prepareNativePolicyValueDataset({...prepArgs,resume:true})).status,'PREPARED_NOT_TRAINED');
// A finished arena may contain a legally truncated prefix. Converter,
// target preparation and dataset preparation retain its policy without value.
const partialDir=resolve(work,'partial-input');await mkdir(partialDir);
const partialGame=structuredClone(games[0]);partialGame.actions=partialGame.actions.slice(0,1);
partialGame.result={status:'truncated'};
const partialGames=[partialGame,games[1]],partialCp={...cp,games:partialGames,
  units:partialGames.reduce((n,g)=>n+g.actions.length+1,0)};
await writeFile(resolve(partialDir,'config.json'),configRaw);
await writeFile(resolve(partialDir,'checkpoint.json'),bytes({...partialCp,integrity:digest(partialCp)}));
await writeFile(resolve(partialDir,'summary.json'),bytes({identity:cp.identity,configHash:sha(configRaw),sourceHashes}));
const partialArgs={configPath:resolve(partialDir,'config.json'),checkpointPath:resolve(partialDir,'checkpoint.json'),
  splitMapPath,outputRoot:resolve(work,'dataset-partial')};
const partialResult=await convertNativeArenaSearch(partialArgs);
assert.equal(partialResult.results_by_status.truncated,1);assert.equal(partialResult.results_by_status.terminal,1);
const partialManifest=JSON.parse(await readFile(partialResult.manifest)),partialRecord=partialManifest.records[0];
const ptr=await readFile(resolve(partialResult.output_root,partialRecord.trajectory.path));
const pev=await readFile(resolve(partialResult.output_root,partialRecord.search.path));
assert.equal(JSON.parse(ptr).result.kind,'truncated');
const pu=await prepareNativePolicyValueTargetUnits({kind:'native_search_policy-v1',trajectoryBytes:new Uint8Array(ptr),
  trajectorySha256:sha(ptr),searchBytes:new Uint8Array(pev),searchSha256:sha(pev),testOnly:true});
assert.equal(pu.units[0].policy_mask,true);assert.equal(pu.units[0].value_mask,false);assert.equal(pu.units[0].value_target,null);
const partialPrepared=await prepareNativePolicyValueDataset({datasetRoot:partialResult.output_root,manifestPath:partialResult.manifest,
  expectedManifestSha256:partialResult.manifest_sha256,runRoot:resolve(work,'prepared-partial'),resume:false,
  deadlineEpochMs:Date.now()+600000,maxNewUnits:2});
assert.equal(partialPrepared.status,'PREPARED_NOT_TRAINED');
const forged=structuredClone(partialCp);forged.games[0].result=structuredClone(games[0].result);
const forgedPath=resolve(partialDir,'forged.json');await writeFile(forgedPath,bytes({...forged,integrity:digest(forged)}));
await assert.rejects(convertNativeArenaSearch({...partialArgs,checkpointPath:forgedPath,outputRoot:resolve(work,'dataset-forged')}),
  /Result disagrees with native replay/);
// v7 samples actual moves from visits while the worker evidence preserves
// its argmax action. Seed selection is synthetic and exercises the distinction.
let seed=0,firstSample;
for(;seed<1000;seed++) {
  firstSample=makeGame(config.schedule[0],seed);
  if(firstSample.actions[0].searchSampling.sampled_index!==firstSample.actions[0].workerEvidence.search.selected_index) break;
}
assert.ok(seed<1000);
const v7Games=[firstSample,makeGame(config.schedule[1],seed)],v7Dir=resolve(work,'v7-input');await mkdir(v7Dir);
const v7Config={...config,schema:'lifeline-baseline-arena-v7-native-selfplay',dataPolicy:{selection:'root-visits-temperature-1',seed}};
const v7ConfigRaw=bytes(v7Config),v7cp={identity:'e'.repeat(64),units:v7Games.reduce((n,g)=>n+g.actions.length+1,0),games:v7Games};
const v7Source={...sourceHashes},samplerPath=resolve(repo,'web/tools/native-search-sampling-v1.mjs');
v7Source[samplerPath]=sha(await readFile(samplerPath));
await writeFile(resolve(v7Dir,'config.json'),v7ConfigRaw);
await writeFile(resolve(v7Dir,'checkpoint.json'),bytes({...v7cp,integrity:digest(v7cp)}));
await writeFile(resolve(v7Dir,'summary.json'),bytes({identity:v7cp.identity,configHash:sha(v7ConfigRaw),sourceHashes:v7Source}));
const v7=await convertNativeArenaSearch({configPath:resolve(v7Dir,'config.json'),checkpointPath:resolve(v7Dir,'checkpoint.json'),
 splitMapPath,outputRoot:resolve(work,'dataset-v7')});
assert.equal(v7.records,2);assert.equal(v7.decisions,2);
const v7Manifest=JSON.parse(await readFile(v7.manifest)),v7side=JSON.parse(await readFile(resolve(v7.output_root,v7Manifest.records[0].search.path)));
assert.equal(v7side.decisions[0].selection.decision_index,1);
assert.notEqual(v7side.decisions[0].selection.sampled_index,v7side.decisions[0].worker_evidence.search.selected_index);
assert.equal(v7side.source.search_source_hashes['web/tools/native-search-sampling-v1.mjs'],v7Source[samplerPath]);

// A self-consistent sampling proof for a different seed must not override the
// seed frozen in the arena configuration.
const wrongSeedGames=[makeGame(config.schedule[0],seed+1),makeGame(config.schedule[1],seed+1)];
const wrongSeedCp={...v7cp,games:wrongSeedGames,units:wrongSeedGames.reduce((n,g)=>n+g.actions.length+1,0)};
const wrongSeedPath=resolve(v7Dir,'wrong-seed.json');
await writeFile(wrongSeedPath,bytes({...wrongSeedCp,integrity:digest(wrongSeedCp)}));
await assert.rejects(convertNativeArenaSearch({configPath:resolve(v7Dir,'config.json'),checkpointPath:wrongSeedPath,
 splitMapPath,outputRoot:resolve(work,'dataset-wrong-seed')}),/mismatched sampling seed/);

console.log(JSON.stringify({status:'PASS_NATIVE_SEARCH_DATASET_FIXTURE',fixture_root:work,
  scope:'synthetic g5 visit counts; native replay only, no model, search, training or strength evidence'}));
