// Independent native replay; never imports the arena worker or its policies.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve, dirname, relative, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { json, unseal, seal, sha, immutable } from '../multiplayer-data-lib.mjs';
import { createReader } from '../multiplayer-conditional-io-v2.mjs';
const hash=value=>sha(JSON.stringify(value)),hashFile=async path=>sha(await readFile(path));
const FLAGS={teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true};
const EXPERIMENT_ID='multiplayer-ultimate-hard-anchor-gnn-order-v1-experiment',ALGORITHM='hard-anchor-gnn-order-v1';
const MATCHUPS=[['easy','medium'],['hard','medium'],['ultimate','medium'],['ultimate','hard']];
const flags=value=>{for(const[name,expected]of Object.entries(FLAGS))assert.equal(value?.[name],expected);};
const modelId=(role,fixture)=>fixture?`fixture-${role}`:role==='ultimate'?EXPERIMENT_ID:`multiplayer-${role}-v1`;
const inside=(root,name)=>{const path=resolve(root,name),child=relative(root,path);assert(child&&!child.startsWith('..')&&!isAbsolute(child));return path;};
export async function auditHeuristicStrength(run,reportPath){
  const protocol=unseal(await json(resolve(run,'protocol.json'))),proof=unseal(await json(resolve(run,'manifest.json'))),identity=hash(protocol),fixture=protocol.config.recoveryFixture===true;
  assert.equal(protocol.schema,'lifeline-heuristic-strength-protocol-v3');assert.equal(proof.schema,'lifeline-heuristic-strength-manifest-v3');assert.equal(proof.identity,identity);flags(protocol);flags(proof);
  assert.equal(proof.fixture,fixture);assert.equal(proof.status,fixture?'COMPLETE_HEURISTIC_STRENGTH_RECOVERY_FIXTURE':'COMPLETE_ISOLATED_HEURISTIC_STRENGTH_GAMES_V3');
  assert.equal(proof.protocolSha256,await hashFile(resolve(run,'protocol.json')));assert.deepEqual(proof.candidateIdentity,protocol.candidateIdentity);
  assert.equal(protocol.algorithmVersion,ALGORITHM);assert.equal(proof.algorithmVersion,ALGORITHM);assert.equal(protocol.config.algorithm,ALGORITHM);
  assert.equal(protocol.config.seed,null);assert.equal(protocol.seed,null);assert.equal(protocol.config.initialPosition,'native-empty-board');assert.equal(protocol.config.gridSize,5);
  assert.equal(protocol.config.seats,'first-and-last');assert.equal(protocol.config.developmentGate,'four-tier-development-screen-v2');assert.deepEqual(protocol.config.matchups,MATCHUPS);
  assert.deepEqual(protocol.config.playerCounts,fixture?[3]:[3,4,5,6]);assert.equal(protocol.config.maxSteps,fixture?5:200);
  for(const[path,expected]of Object.entries({...protocol.files,...protocol.implementations,...protocol.runtimeSourceHashes}))assert.equal(await hashFile(path),expected,'Source/input drift before native audit');
  for(const[name,expected]of Object.entries(protocol.frozen))assert.equal(await hashFile(inside(resolve(run,'frozen'),name)),expected,'Frozen source drift before native audit');
  if(!fixture){
    const configPath=resolve(dirname(fileURLToPath(import.meta.url)),'heuristic-strength-v3.config.json');assert.deepEqual(protocol.config,await json(configPath));assert.equal(protocol.files[configPath],await hashFile(configPath));
    const reader=createReader(),candidateRoot=resolve(run,'frozen/candidate'),numerical=await reader.readPath(resolve(candidateRoot,'numerical-verification.json')),manifest=await reader.readPath(resolve(candidateRoot,'manifest.json'));
    assert.equal(numerical.schema,'lifeline-unqualified-heuristic-numerical-verification-v2');assert.equal(numerical.status,'PASS_UNQUALIFIED_HEURISTIC_V2_NUMERICS');assert.equal(numerical.fixture,false);flags(numerical);flags(manifest);
    assert.deepEqual(manifest.schema,{name:'lifeline-multiplayer-runtime',version:1});assert.equal(manifest.models.length,1);const spec=manifest.models[0];flags(spec);assert.equal(spec.id,'multiplayer-ultimate-heuristic-unqualified-v2-candidate');
    assert.equal(spec.training.identity,numerical.trainingIdentity);assert.equal(spec.training.updates,numerical.selectedStep);assert.equal(spec.asset_sha256,numerical.assetSha256);
    assert.equal(await hashFile(inside(candidateRoot,spec.asset)),numerical.assetSha256);assert.equal(await hashFile(resolve(candidateRoot,'manifest.json')),numerical.outputManifestSha256);
    assert.deepEqual(protocol.candidateIdentity,{sourceModelId:spec.id,assetSha256:spec.asset_sha256,trainingIdentity:numerical.trainingIdentity,selectedStep:numerical.selectedStep,
      numericalVerificationSha256:await hashFile(resolve(candidateRoot,'numerical-verification.json')),outputManifestSha256:numerical.outputManifestSha256,numericalStatus:numerical.status,...FLAGS});
  }else assert.equal(protocol.candidateIdentity,null);
  const {GameEngine}=await import(pathToFileURL(resolve(run,'frozen/web/web前端/GameEngine.js')));
  const {serializeEngineState}=await import(pathToFileURL(resolve(run,'frozen/web/web前端/AIStateProtocol.js')));
  const expectedTasks=MATCHUPS.flatMap(([challenger,opponent])=>protocol.config.playerCounts.flatMap(players=>[0,players-1].map(seat=>({id:`${challenger}-vs-${opponent}-p${players}-seat${seat}`,players,seat,challenger,opponent,gridSize:5}))));
  assert.deepEqual(protocol.tasks,expectedTasks);assert.equal(proof.completed,expectedTasks.length);assert.deepEqual(proof.gameRefs.map(row=>row.id),expectedTasks.map(row=>row.id));
  const rows=[],timings={},diagnostics={};let actions=0;
  for(const task of expectedTasks){
    const ref=proof.gameRefs.find(row=>row.id===task.id);assert.equal(ref.path,`games/${task.id}/result.json`);const gamePath=inside(run,ref.path);assert.equal(await hashFile(gamePath),ref.sha256);const game=unseal(await json(gamePath));
    assert.equal(game.schema,'lifeline-heuristic-strength-game-v3');assert.equal(game.identity,identity);assert.deepEqual(game.task,task);flags(game);const unitIdentity=hash({identity,task});assert.equal(game.unitIdentity,unitIdentity);
    for(const role of [task.challenger,task.opponent]){assert.equal(game.models[role].id,modelId(role,fixture));if(!fixture&&role==='ultimate')assert.deepEqual(game.models[role].candidateIdentity,protocol.candidateIdentity);}
    if(!fixture&&game.models.medium)assert.equal(game.models.medium.lineage,task.players===3?'three-player-search-v4-round12':'hex-player-policy-v1');
    const engine=new GameEngine({gridSize:5,playerCount:task.players,rulesVersion:'territory-v2',deferTerritoryUpdates:true});engine._isReplayingBatch=true;
    assert.equal(game.initialStateSha256,hash(serializeEngineState(engine)));assert.equal(game.actions,game.stepRefs.length);assert(game.actions<=protocol.config.maxSteps);
    for(const[ordinal,stepRef]of game.stepRefs.entries()){
      assert.equal(stepRef.path,`steps/${String(ordinal).padStart(5,'0')}.json`);const path=inside(dirname(gamePath),stepRef.path);assert.equal(await hashFile(path),stepRef.sha256);const step=unseal(await json(path));
      assert.equal(step.schema,'lifeline-heuristic-strength-action-v3');assert.equal(step.identity,identity);assert.equal(step.unitIdentity,unitIdentity);assert.equal(step.taskId,task.id);assert.equal(step.ordinal,ordinal);
      assert(!engine.gameOver);assert.equal(step.actor,engine.currentPlayer);assert.equal(step.beforeStateSha256,hash(serializeEngineState(engine)));
      const role=engine.activePlayers[task.seat]===engine.currentPlayer?task.challenger:task.opponent;assert.equal(step.role,role);assert.equal(step.modelId,modelId(role,fixture));
      assert.deepEqual(step.candidateIdentity,!fixture&&role==='ultimate'?protocol.candidateIdentity:null);assert(Number.isFinite(step.elapsedMs)&&step.elapsedMs>=0);
      assert((step.point===null?engine.skipTurn():engine.playMove(step.point)).success,'Independent native replay rejected action');assert.equal(step.afterStateSha256,hash(serializeEngineState(engine)));assert.deepEqual(step.afterState,serializeEngineState(engine));actions++;
      (timings[role]??=[]).push(step.elapsedMs);const d=diagnostics[role]??={decisions:0,zeroCompletedComparisons:0,completedComparisons:0,deadlinePass:0,partialLinear:0};d.decisions++;
      if(['hard','ultimate'].includes(role)&&!fixture){d.completedComparisons+=step.search?.completedRootComparisons??0;d.zeroCompletedComparisons+=Number(!(step.search?.completedRootComparisons>0));d.deadlinePass+=Number(step.search?.decisionSource==='deadline-pass');d.partialLinear+=Number(step.search?.decisionSource==='partial-linear');}}
    assert.equal(game.terminal,engine.gameOver);assert.equal(game.truncated,!engine.gameOver);assert.deepEqual(game.finalState,serializeEngineState(engine));let score=null,share=null;
    if(engine.gameOver){engine.getWinner();const scores=Object.fromEntries(engine.activePlayers.map(p=>[p,engine.cachedTerritories[p].area])),alive=engine.activePlayers.filter(p=>!engine.resignedPlayers.has(p));
      const maximum=Math.max(...alive.map(p=>scores[p])),leaders=alive.filter(p=>scores[p]===maximum);score={scores,leaders,shares:Object.fromEntries(engine.activePlayers.map(p=>[p,leaders.includes(p)?1/leaders.length:0]))};share=score.shares[engine.activePlayers[task.seat]];
    }else assert.equal(game.actions,protocol.config.maxSteps);
    assert.deepEqual(game.outcome,score);assert.equal(game.challengerShare,share);rows.push({...task,terminal:game.terminal,truncated:game.truncated,initialStateSha256:game.initialStateSha256,share,actions:game.actions,reference:1/task.players});}
  assert.equal(actions,proof.actions);
  const summarize=group=>{const terminal=group.filter(row=>row.terminal),points=terminal.reduce((sum,row)=>sum+row.share,0);return{games:group.length,naturalTerminals:terminal.length,truncated:group.length-terminal.length,
    points,meanShare:terminal.length?points/terminal.length:null,referenceMean:group.length?group.reduce((sum,row)=>sum+row.reference,0)/group.length:null};};
  const matchups=MATCHUPS.map(([challenger,opponent])=>{const group=rows.filter(row=>row.challenger===challenger&&row.opponent===opponent);return{challenger,opponent,...summarize(group),
    byPlayerCount:protocol.config.playerCounts.map(players=>({players,...summarize(group.filter(row=>row.players===players))})),bySeat:['first','last'].map(seat=>({seat,...summarize(group.filter(row=>(row.seat===0?'first':'last')===seat))}))};});
  const find=(challenger,opponent)=>matchups.find(row=>row.challenger===challenger&&row.opponent===opponent),um=find('ultimate','medium'),hm=find('hard','medium'),uh=find('ultimate','hard');
  // These are the exact original four-tier-development-screen-v2 comparisons.
  const checks={all32NaturalTerminals:!fixture&&rows.length===32&&rows.every(row=>row.terminal),allActionsLegalAndIdentityMatched:true,
    ultimateVsMediumAboveBaseline:um.meanShare!==null&&um.meanShare>um.referenceMean+1e-12,ultimateVsMediumNotBelowHard:um.meanShare!==null&&hm.meanShare!==null&&um.meanShare+1e-12>=hm.meanShare,
    ultimateVsHardAtLeastBaseline:uh.meanShare!==null&&uh.meanShare+1e-12>=uh.referenceMean,hardVsMediumAboveBaseline:hm.meanShare!==null&&hm.meanShare>hm.referenceMean+1e-12};
  const report={schema:'lifeline-heuristic-strength-native-audit-v3',status:fixture?'PASS_HEURISTIC_STRENGTH_RECOVERY_FIXTURE_NATIVE_REPLAY':'PASS_ISOLATED_HEURISTIC_STRENGTH_NATIVE_REPLAY_V3',fixture,...FLAGS,
    identity,protocolSha256:proof.protocolSha256,manifestSha256:await hashFile(resolve(run,'manifest.json')),candidateIdentity:protocol.candidateIdentity,algorithmVersion:ALGORITHM,games:rows.length,actions,
    terminal:rows.filter(row=>row.terminal).length,truncated:rows.filter(row=>row.truncated).length,matchups,
    developmentGate:{id:'four-tier-development-screen-v2',status:fixture?'NOT_APPLICABLE_RECOVERY_FIXTURE':Object.values(checks).every(Boolean)?'PASS-DEVELOPMENT-SCREEN':'FAIL-DEVELOPMENT-SCREEN',checks,
      baselineDefinition:'Arithmetic mean of 1/playerCount over eight games = 0.2375; canonical tied winners split one point.'},
    latency:Object.fromEntries(Object.entries(timings).map(([role,values])=>{const sorted=[...values].sort((a,b)=>a-b);return[role,{moves:values.length,p50:sorted[Math.floor((values.length-1)*.5)],p95:sorted[Math.floor((values.length-1)*.95)],max:sorted.at(-1),over1s:values.filter(v=>v>1000).length}];})),
    diagnostics,outcomes:rows,verifierSha256:await hashFile(fileURLToPath(import.meta.url)),
    limits:['Original 32-game development screen only; not formal strength or a statistically established monotone hierarchy.','Native replay PASS is separate from development gate PASS. Truncated games have null outcomes.','Hard-anchored GNN root visit ordering is a new algorithm; no strength-equivalence or single-factor causal claim.','No production admission, browser/device or universal one-second claim.']};
  await immutable(reportPath,seal(report));return report;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){assert(process.argv[2]&&process.argv[3],'Explicit run and fresh report paths required');
  const report=await auditHeuristicStrength(resolve(process.argv[2]),resolve(process.argv[3]));console.log(JSON.stringify({status:report.status,games:report.games,actions:report.actions,developmentGate:report.developmentGate.status}));}
