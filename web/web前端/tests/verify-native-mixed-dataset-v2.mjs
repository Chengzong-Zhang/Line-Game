import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { convertNativeArenaMixed } from '../../tools/native-mixed-dataset-from-arena-v2.mjs';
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
    {id:'two',actions:[{actor:'BLACK',type:'move',point:[0,2]}]}],
  schedule:[{id:'game_one',openingId:'one',blackProfileIndex:1,whiteProfileIndex:0},
    {id:'game_two',openingId:'two',blackProfileIndex:1,whiteProfileIndex:0}]};
function makeGame(plan, runSeed = null, forcePass = false) {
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
  if(forcePass){roots.at(-1).visits=2;roots.at(-1).network_leaves=2;}
  const selected=forcePass?roots.at(-1):roots[0], spec=Object.fromEntries(['searchTimeMs','maxSimulations','maxNodes','maxDepth','cPuct','priorMix','proofTimeMs'].map(k=>[k,pv[k]]));
  const search={schema:'lifeline-native-policy-value-search-v1',root_state_sha256:stateHash,root_player:e.currentPlayer,
    legal_mask:legal,selected_index:selected.index,selected_action:selected.action,decision_source:'PUCT_APPROX_VISITS',
    policy_mask:false,policy_target:null,test_only:true,runtime_admitted:false,roots,
    budget:{maxSimulations:64,maxNodes:64,maxDepth:12,cPuct:1.4,priorMix:0.05,timeMs:2500,proofTimeMs:75,
      simulations:total+(forcePass?1:0),nodes:1,rootLegalActions:total,rootVisitedActions:total,rootCoverageComplete:true,
      forceRootCoverage:true,proveLeafPassWins:true,timedOut:false}};
  const actor=e.currentPlayer;
  const sampled=runSeed === null ? null : sampleNativeSearchAction({search,runSeed,gameId:plan.id,
    decisionIndex:steps.length,stateSha256:stateHash});
  const actual=sampled?.action ?? selected.action, action=apply({actor,...actual});
  const workerEvidence={requestId:plan.id+'-0',stateHash,actor,candidateSha256:pv.candidateSha256,
    candidateIdentity:'b'.repeat(64),embeddedBodySha256:'c'.repeat(64),searchSpec:spec,search};
  const actions=[{...action,profileIndex:0,workerEvidence,...(sampled ? {searchSampling:sampled.selection} : {})}];
  for(let i=0;i<2&&!e.gameOver;i++){const a=e.currentPlayer;actions.push({...apply({actor:a,type:'pass',point:null}),profileIndex:a==='BLACK'?plan.blackProfileIndex:plan.whiteProfileIndex});}
  assert.equal(e.gameOver,true);e._updateTerritories();
  const area=Object.fromEntries(e.activePlayers.map(p=>[p,e.cachedTerritories[p].area]));
  const high=Math.max(...Object.values(area)),leaders=e.activePlayers.filter(p=>area[p]===high);
  return {id:plan.id,opening:openingProof,actions,result:{status:'terminal',outcome:{area,leaders}}};
}
config.openings.push({id:'genesis',actions:[]});
config.schedule.push({id:'game_three',openingId:'one',blackProfileIndex:1,whiteProfileIndex:0},
 {id:'game_genesis',openingId:'genesis',blackProfileIndex:0,whiteProfileIndex:1});
const games=config.schedule.map((p,i)=>makeGame(p,null,i===0));
const partial=games[2];partial.actions=partial.actions.slice(0,1);partial.result={status:'truncated'};
const cp={identity:'d'.repeat(64),units:games.reduce((n,g)=>n+g.actions.length+1,0),games};
const configRaw=bytes(config),configPath=resolve(work,'config.json'),checkpointPath=resolve(work,'checkpoint.json'),splitMapPath=resolve(work,'split.json');
await writeFile(configPath,configRaw);await writeFile(checkpointPath,bytes({...cp,integrity:digest(cp)}));
await writeFile(splitMapPath,bytes({schema:'lifeline-arena-opening-split-v1',splits:{one:'train',two:'validation',genesis:'train'}}));
const sourcePaths=['web/tools/native-policy-value-search-v1.mjs','web/tools/native-pv-arena-worker-v1.mjs',
 'web/tools/native-policy-value-search-evaluator-v1.mjs','web/web前端/GameEngine.js','web/web前端/AIStateProtocol.js'];
const sourceHashes={};for(const name of sourcePaths){const path=resolve(repo,name);sourceHashes[path]=sha(await readFile(path));}
await writeFile(resolve(work,'summary.json'),bytes({identity:cp.identity,configHash:sha(configRaw),sourceHashes}));
const params={configPath,checkpointPath,splitMapPath,outputRoot:resolve(work,'mixed')},result=await convertNativeArenaMixed(params);
const raw=await readFile(result.manifest),manifest=JSON.parse(raw);
assert.equal(result.counts.search_policy_units,4);assert.equal(result.counts.terminal_records,3);
assert.equal(result.counts.natural_value_units,8);assert.equal(result.counts.terminal_value_units,5);
assert.equal(manifest.lineage.include_setup_values,false);
assert.equal(manifest.records.filter(x=>x.game_group==='game_three').length,1);
assert.equal(manifest.records.find(x=>x.game_group==='game_three').kind,'native_search_policy-v1');
assert.deepEqual(manifest.records.find(r=>r.id==='game_genesis_search').states.map(x=>x.decision_index),[0]);
assert.deepEqual(manifest.records.find(r=>r.id==='game_genesis_value').terminal_decision_indices,[1,2]);
for(const game of ['game_one','game_two']) {
 const search=manifest.records.find(x=>x.game_group===game&&x.kind==='native_search_policy-v1');
 const value=manifest.records.find(x=>x.game_group===game&&x.kind==='native_terminal_value');
 assert.deepEqual(search.states.map(x=>x.decision_index),[1]);
 const expected=game==='game_one'?[2]:[2,3];
 assert.deepEqual(value.terminal_decision_indices,expected);
 assert.ok(!value.terminal_decision_indices.includes(1));
 const tr=await readFile(resolve(result.output_root,value.trajectory.path));
 const prepared=await prepareNativePolicyValueTargetUnits({kind:'native_terminal_value',trajectoryBytes:new Uint8Array(tr),
  trajectorySha256:sha(tr),terminalDecisionIndices:value.terminal_decision_indices,testOnly:true});
 assert.deepEqual(prepared.units.map(x=>x.decision_index),expected);
 const trajectory=JSON.parse(tr),winner=trajectory.result.leaders;
 if(game==='game_one') {assert.deepEqual(winner,['BLACK']);
  assert.ok(prepared.units.some(x=>x.decision_index===2&&x.actor==='BLACK'&&x.value_target===1),
   'Winning non-native opponent decision must receive positive value');}
}
assert.equal(manifest.shared_initial_states.length,0);
const setup=await convertNativeArenaMixed({...params,includeSetupValues:true,outputRoot:resolve(work,'mixed-include-setup')});
const setupManifest=JSON.parse(await readFile(setup.manifest));
assert.equal(setupManifest.lineage.include_setup_values,true);assert.equal(setupManifest.shared_initial_states.length,1);
assert.deepEqual(setupManifest.records.find(r=>r.id==='game_one_value').terminal_decision_indices,[0,2]);
assert.deepEqual(setupManifest.records.find(r=>r.id==='game_two_value').terminal_decision_indices,[0,2,3]);
const prepBase={datasetRoot:result.output_root,manifestPath:result.manifest,expectedManifestSha256:sha(raw),
 runRoot:resolve(work,'mixed-prepared'),resume:false,deadlineEpochMs:Date.now()+600000,maxNewUnits:100};
const prepared=await prepareNativePolicyValueDataset(prepBase);assert.equal(prepared.status,'PREPARED_NOT_TRAINED');
for(const [name,mutate] of [
 ['index',x=>{x.records.find(r=>r.kind==='native_terminal_value').terminal_decision_indices[0]=99;}],
 ['actor',x=>{const a=x.records.find(r=>r.kind==='native_terminal_value').states[0];a.actor=a.actor==='BLACK'?'WHITE':'BLACK';}],
 ['split',x=>{x.records.find(r=>r.game_group==='game_one'&&r.kind==='native_terminal_value').split='validation';}],
]){
 const bad=structuredClone(manifest);mutate(bad);const badRaw=bytes(bad);await writeFile(result.manifest,badRaw);
 await assert.rejects(prepareNativePolicyValueDataset({...prepBase,expectedManifestSha256:sha(badRaw),runRoot:resolve(work,'bad-'+name)}));
}
await writeFile(result.manifest,raw);
// When an autonomous genesis move reaches the very same full state as the
// first validation decision, it is a genuine cross-split collision.
const collisionDir=resolve(work,'collision-input');await mkdir(collisionDir);
const originalVal=config.openings[1].actions[0].point;
config.openings[1].actions[0].point=[...games[3].actions[0].point];
const collisionGame=makeGame(config.schedule[1]);
const collisionGames=[games[0],collisionGame,games[2],games[3]],collisionCp={...cp,games:collisionGames,
 units:collisionGames.reduce((n,g)=>n+g.actions.length+1,0)};
const collisionConfigRaw=bytes(config);config.openings[1].actions[0].point=originalVal;
await writeFile(resolve(collisionDir,'config.json'),collisionConfigRaw);
await writeFile(resolve(collisionDir,'checkpoint.json'),bytes({...collisionCp,integrity:digest(collisionCp)}));
await writeFile(resolve(collisionDir,'summary.json'),bytes({identity:cp.identity,configHash:sha(collisionConfigRaw),sourceHashes}));
await assert.rejects(convertNativeArenaMixed({configPath:resolve(collisionDir,'config.json'),
 checkpointPath:resolve(collisionDir,'checkpoint.json'),splitMapPath,outputRoot:resolve(work,'collision-output')}),
 /Non-genesis complete state occurs across splits/);
// First-action related openings cannot be separated even when later prefixes differ.
const badConfig=structuredClone(config);badConfig.openings[1].actions[0]=structuredClone(badConfig.openings[0].actions[0]);
const badConfigPath=resolve(work,'bad-config.json');await writeFile(badConfigPath,bytes(badConfig));
await assert.rejects(convertNativeArenaMixed({...params,configPath:badConfigPath,outputRoot:resolve(work,'bad-first-group')}),/First-action group crosses splits/);
console.log(JSON.stringify({status:'PASS_NATIVE_MIXED_DATASET_FIXTURE',fixture_root:work,
 scope:'synthetic g5 visit counts and native replay; no model, search, training or strength evidence'}));
