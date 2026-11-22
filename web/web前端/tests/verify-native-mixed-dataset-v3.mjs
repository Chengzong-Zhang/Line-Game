import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { convertNativeArenaSearchV8 } from '../../tools/native-search-dataset-from-arena-v2.mjs';
import { convertNativeArenaMixedV8 } from '../../tools/native-mixed-dataset-from-arena-v3.mjs';
import { mergeNativePvReplay } from '../../tools/merge-native-pv-replay-v1.mjs';
import { sources as arenaSources } from '../../tools/run-native-pv-arena-v8.mjs';
import { prepareNativePvAssets } from '../../tools/native-pv-arena-adapter-v1.mjs';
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
const arr=(...d)=>d.length===1?Array(d[0]).fill(0):Array.from({length:d[0]},()=>arr(...d.slice(1)));
const weights={'input.weight':arr(64,13),'input.bias':arr(64),'point1.weight':arr(64,145),'point1.bias':arr(64),'point2.weight':arr(1,64),'point2.bias':arr(1),'pass1.weight':arr(64,81),'pass1.bias':arr(64),'pass2.weight':arr(1,64),'pass2.bias':arr(1),'value1.weight':arr(64,64),'value1.bias':arr(64),'value2.weight':arr(1,64),'value2.bias':arr(1)};
for(let i=0;i<2;i++){weights[`selfs.${i}.weight`]=arr(64,64);weights[`selfs.${i}.bias`]=arr(64);for(let r=0;r<3;r++)weights[`relations.${i}.${r}.weight`]=arr(64,64)}
const body={schema:'lifeline-native-relation-policy-value-trained-v1',status:'FIT_PENDING_STRENGTH_VERIFICATION',runtime_admitted:false,value_head_trained:true,size:5,identity:'b'.repeat(64),parent_candidate_sha256:'d'.repeat(64),dataset_manifest_sha256:'e'.repeat(64),prepared_index_sha256:'f'.repeat(64),step:1,config:{size:5,totalUpdates:1,testOnly:true,mode:'joint'},weights};
const bodyText=JSON.stringify(body), embedded=sha(bodyText),candidateRaw=Buffer.from('{\"body\":'+bodyText+',\"sha256\":\"'+embedded+'\"}');
await writeFile(pv.candidatePath,candidateRaw);pv.candidateSha256=sha(candidateRaw);
const config={schema:'lifeline-baseline-arena-v8-native-selfplay',fixture:true,maxPlies:2,settings,
  profiles:[pv,{strategy:'greedy',timeLimitMs:250}],
  dataPolicy:{selection:'root-visits-temperature-1',seed:7},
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
      forceRootCoverage:true,proveLeafPassWins:true,timedOut:false,depthLimited:0,nodeLimited:0,elapsedMs:1,clock:'performance.now',deadline:'cooperative; native operations can overrun'}};
  const actor=e.currentPlayer;
  const sampled=runSeed === null ? null : sampleNativeSearchAction({search,runSeed,gameId:plan.id,
    decisionIndex:steps.length,stateSha256:stateHash});
  const actual=sampled?.action ?? selected.action, action=apply({actor,...actual});
  const workerEvidence={requestId:plan.id+'-0',stateHash,actor,candidateSha256:pv.candidateSha256,
    candidateIdentity:'b'.repeat(64),embeddedBodySha256:embedded,searchSpec:spec,search};
  const modelSource={kind:'native-puct-policy-and-learned-value',candidateSha256:pv.candidateSha256,identity:body.identity,embeddedBodySha256:embedded,step:1,mode:'joint',testOnly:true,runtimeAdmitted:false,limitation:'Raw pin and embedded-byte integrity only; fit provenance and strength are not independently verified.'};
  const transport={schema:'lifeline-native-pv-persistent-transport-v2',sessionId:'fixture',requestId:plan.id+'-0',candidateSha256:pv.candidateSha256,stateHash,actor,coldRequest:true,timings:{sessionRequestMs:1,readyWaitMs:0,responseWaitMs:1,totalMs:1},runtimeAdmitted:false};
  const actions=[{...action,profileIndex:0,workerEvidence,modelSource,transport,searchStats:{source:search.decision_source,budget:search.budget},...(sampled ? {searchSampling:sampled.selection} : {})}];
  actions.push({...apply({actor:e.currentPlayer,type:'pass',point:null}),profileIndex:1});
  if(e.gameOver){e._updateTerritories();const area=Object.fromEntries(e.activePlayers.map(p=>[p,e.cachedTerritories[p].area]));const top=Math.max(...Object.values(area));return {id:plan.id,opening:openingProof,actions,result:{status:'terminal',outcome:{area,leaders:e.activePlayers.filter(p=>area[p]===top)}}};}
  return {id:plan.id,opening:openingProof,actions,result:{status:'truncated'}};
}

while(!config.schedule.map(p=>makeGame(p,config.dataPolicy.seed)).some(g=>g.result.status==='terminal'))config.dataPolicy.seed++;
const games=config.schedule.map(p=>makeGame(p,config.dataPolicy.seed)),cp={identity:'d'.repeat(64),units:games.reduce((n,g)=>n+g.actions.length+1,0),games};
const configRaw=bytes(config),configPath=resolve(work,'config.json'),checkpointPath=resolve(work,'checkpoint.json'),splitMapPath=resolve(work,'split.json');
await writeFile(configPath,configRaw);await writeFile(checkpointPath,bytes({...cp,integrity:digest(cp)}));
await writeFile(splitMapPath,bytes({schema:'lifeline-arena-opening-split-v1',splits:{one:'train',two:'validation'}}));
const sourceHashes=await arenaSources(config,null,await prepareNativePvAssets(config));
await writeFile(resolve(work,'summary.json'),bytes({identity:cp.identity,configHash:sha(configRaw),sourceHashes}));
const result=await convertNativeArenaMixedV8({configPath,checkpointPath,splitMapPath,outputRoot:resolve(work,'mixed')});
const m=JSON.parse(await readFile(result.manifest));assert.equal(m.lineage.arena_schema,config.schema);assert.equal(m.lineage.transport,'persistent-v2');assert.equal(m.lineage.counts.search_policy_units,2);assert.ok(m.lineage.counts.natural_value_units>0);assert.ok(m.records.some(r=>r.kind==='native_terminal_value'));assert.ok(games.some(g=>g.result.status==='terminal'));
const side=JSON.parse(await readFile(resolve(result.output_root,m.records[0].search.path)));assert.notEqual(side.decisions[0].selection.sampled_index,side.decisions[0].worker_evidence.search.selected_index);assert.equal(side.decisions[0].transport.schema,'lifeline-native-pv-persistent-transport-v2');
const merged=await mergeNativePvReplay({batches:[{id:'v8',manifestPath:result.manifest,sha256:result.manifest_sha256}],maxBatches:1,maxGames:2,outputRoot:resolve(work,'merged')});assert.equal(merged.status,'FROZEN_DATA_NOT_TRAINED');
const r=m.records[0],trRaw=await readFile(resolve(result.output_root,r.trajectory.path)),evRaw=await readFile(resolve(result.output_root,r.search.path));
const units=await prepareNativePolicyValueTargetUnits({kind:r.kind,trajectoryBytes:new Uint8Array(trRaw),trajectorySha256:sha(trRaw),searchBytes:new Uint8Array(evRaw),searchSha256:sha(evRaw),testOnly:true});assert.equal(units.units[0].policy_mask,true);assert.equal(units.units[0].value_mask,games[0].result.status==='terminal');
const forged=structuredClone(cp);forged.games[0].actions[0].transport.stateHash='f'.repeat(64);const forgedPath=resolve(work,'forged.json');await writeFile(forgedPath,bytes({...forged,integrity:digest(forged)}));
await assert.rejects(convertNativeArenaMixedV8({configPath,checkpointPath:forgedPath,splitMapPath,outputRoot:resolve(work,'bad')}),/transport/i);
const badSeed=structuredClone(cp);badSeed.games[0].actions[0].searchSampling.run_seed++;const badSeedPath=resolve(work,'bad-seed.json');await writeFile(badSeedPath,bytes({...badSeed,integrity:digest(badSeed)}));await assert.rejects(convertNativeArenaMixedV8({configPath,checkpointPath:badSeedPath,splitMapPath,outputRoot:resolve(work,'bad-seed')}),/sampling/i);
console.log(JSON.stringify({status:'PASS_V8_CONVERTER_FIXTURE',scope:'synthetic g5 rules, weights checked only; no model forward/search/training'}));
