// Independent native action/state/outcome audit. Does not import the arena
// worker, adapter, policies, or worker validation functions.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { json, unseal, seal, sha, immutable } from '../multiplayer-data-lib.mjs';
const hash=value=>sha(JSON.stringify(value)),hashFile=async path=>sha(await readFile(path));
const MANIFEST_HASH='8d89b9074be7a79b706a345eedfeda2d174337061e9424ebe8ff526ba41668bc';
const modelId=(role,players,fixture)=>fixture?`fixture-${role}`:role==='candidate-hard'?'multiplayer-hard-heuristic-deadline-v2-experiment':role==='baseline-hard'?'multiplayer-hard-canonical-v1-oracle':'multiplayer-medium-v1';
const inside=(root,name)=>{const path=resolve(root,name);assert(relative(root,path)&&!relative(root,path).startsWith('..'));return path;};
export async function auditHardStrength(run,reportPath){
  const protocol=unseal(await json(resolve(run,'protocol.json'))),proof=unseal(await json(resolve(run,'manifest.json'))),identity=hash(protocol),fixture=protocol.config.recoveryFixture===true;
  assert.equal(protocol.schema,'lifeline-hard-strength-protocol-v2');assert.equal(proof.schema,'lifeline-hard-strength-manifest-v2');assert.equal(proof.identity,identity);
  assert.equal(proof.fixture,fixture);assert.equal(proof.status,fixture?'COMPLETE_HARD_STRENGTH_RECOVERY_FIXTURE':'COMPLETE_ISOLATED_HARD_STRENGTH_GAMES_V2');
  assert.equal(proof.protocolSha256,await hashFile(resolve(run,'protocol.json')));assert.equal(proof.hardManifestSha256,MANIFEST_HASH);assert.equal(protocol.hardManifestSha256,MANIFEST_HASH);
  assert.equal(protocol.config.seed,null);assert.equal(protocol.seed,null);assert.equal(protocol.config.initialPosition,'native-empty-board');assert.equal(protocol.config.gridSize,5);
  assert.equal(protocol.config.seats,'first-and-last');assert.equal(protocol.config.developmentGate,'hard-only-development-screen-v1');
  assert.equal(protocol.config.freshPairedGate,'same-eight-opening-nonnegative-share-v1');
  assert.deepEqual(protocol.config.playerCounts,fixture?[3]:[3,4,5,6]);assert.equal(protocol.config.maxSteps,fixture?5:200);
  if(!fixture){const configs=Object.entries(protocol.files).filter(([,digest])=>digest==='2e309498d10918000a6447f7253d87fffe4e260da103291947b95eb17f2d887d');
    assert.equal(configs.length,1,'Frozen real configuration is missing');assert.deepEqual(protocol.config,await json(configs[0][0]));}
  for(const[path,expected]of Object.entries({...protocol.files,...protocol.implementations}))assert.equal(await hashFile(path),expected,'Source/input drift before native audit');
  for(const[name,expected]of Object.entries(protocol.frozen))assert.equal(await hashFile(inside(resolve(run,'frozen'),name)),expected,'Frozen source drift before native audit');
  const {GameEngine}=await import(pathToFileURL(resolve(run,'frozen/web/web前端/GameEngine.js')));
  const {serializeEngineState}=await import(pathToFileURL(resolve(run,'frozen/web/web前端/AIStateProtocol.js')));
  const expectedTasks=protocol.config.playerCounts.flatMap(players=>[0,players-1].flatMap((seat,index)=>(index?['baseline-hard','candidate-hard']:['candidate-hard','baseline-hard']).map(variant=>({
    id:`${variant}-vs-medium-p${players}-seat${seat}`,pairId:`s5-p${players}-seat${seat}`,players,seat,variant,gridSize:5}))));
  assert.deepEqual(protocol.tasks,expectedTasks);assert.equal(proof.completed,expectedTasks.length);
  assert.deepEqual(proof.gameRefs.map(row=>row.id),expectedTasks.map(row=>row.id));
  const rows=[],timings={},diagnostics={};let actions=0;
  for(const task of expectedTasks){
    const ref=proof.gameRefs.find(row=>row.id===task.id);assert.equal(ref.path,`games/${task.id}/result.json`);
    const gamePath=inside(run,ref.path);assert.equal(await hashFile(gamePath),ref.sha256);const game=unseal(await json(gamePath));
    assert.equal(game.schema,'lifeline-hard-strength-game-v2');assert.equal(game.identity,identity);assert.deepEqual(game.task,task);const unitIdentity=hash({identity,task});assert.equal(game.unitIdentity,unitIdentity);
    for(const role of[task.variant,'medium'])assert.equal(game.models[role].id,modelId(role,task.players,fixture));
    if(!fixture)assert.equal(game.models.medium.lineage,task.players===3?'three-player-search-v4-round12':'hex-player-policy-v1');
    const engine=new GameEngine({gridSize:5,playerCount:task.players,rulesVersion:'territory-v2',deferTerritoryUpdates:true});engine._isReplayingBatch=true;
    assert.equal(game.initialStateSha256,hash(serializeEngineState(engine)));assert.equal(game.actions,game.stepRefs.length);assert(game.actions<=protocol.config.maxSteps);
    for(const[ordinal,stepRef]of game.stepRefs.entries()){
      assert.equal(stepRef.path,`steps/${String(ordinal).padStart(5,'0')}.json`);const path=inside(dirname(gamePath),stepRef.path);assert.equal(await hashFile(path),stepRef.sha256);
      const step=unseal(await json(path));assert.equal(step.schema,'lifeline-hard-strength-action-v2');assert.equal(step.identity,identity);assert.equal(step.unitIdentity,unitIdentity);assert.equal(step.taskId,task.id);assert.equal(step.ordinal,ordinal);
      assert(!engine.gameOver);assert.equal(step.actor,engine.currentPlayer);assert.equal(step.beforeStateSha256,hash(serializeEngineState(engine)));
      const role=engine.activePlayers[task.seat]===engine.currentPlayer?task.variant:'medium';assert.equal(step.role,role);assert.equal(step.modelId,modelId(role,task.players,fixture));
      assert(Number.isFinite(step.elapsedMs)&&step.elapsedMs>=0);assert((step.point===null?engine.skipTurn():engine.playMove(step.point)).success,'Independent native replay rejected action');
      assert.equal(step.afterStateSha256,hash(serializeEngineState(engine)));assert.deepEqual(step.afterState,serializeEngineState(engine));actions++;
      (timings[role]??=[]).push(step.elapsedMs);
      const d=diagnostics[role]??={decisions:0,zeroCompletedComparisons:0,completedComparisons:0,deadlinePass:0,partialLinear:0};d.decisions++;
      if(role!=='medium'&&!fixture){d.completedComparisons+=step.search?.completedRootComparisons??0;d.zeroCompletedComparisons+=Number(!(step.search?.completedRootComparisons>0));d.deadlinePass+=Number(step.search?.decisionSource==='deadline-pass');d.partialLinear+=Number(step.search?.decisionSource==='partial-linear');}
    }
    assert.equal(game.terminal,engine.gameOver);assert.equal(game.truncated,!engine.gameOver);assert.deepEqual(game.finalState,serializeEngineState(engine));
    let score=null,share=null;
    if(engine.gameOver){engine.getWinner();const scores=Object.fromEntries(engine.activePlayers.map(p=>[p,engine.cachedTerritories[p].area])),alive=engine.activePlayers.filter(p=>!engine.resignedPlayers.has(p));
      const maximum=Math.max(...alive.map(p=>scores[p])),leaders=alive.filter(p=>scores[p]===maximum);score={scores,leaders,shares:Object.fromEntries(engine.activePlayers.map(p=>[p,leaders.includes(p)?1/leaders.length:0]))};share=score.shares[engine.activePlayers[task.seat]];
    }else assert.equal(game.actions,protocol.config.maxSteps);
    assert.deepEqual(game.outcome,score);assert.equal(game.challengerShare,share);
    rows.push({...task,terminal:game.terminal,truncated:game.truncated,initialStateSha256:game.initialStateSha256,share,actions:game.actions,reference:1/task.players});
  }
  assert.equal(actions,proof.actions);
  const summary=variant=>{const group=rows.filter(row=>row.variant===variant),terminal=group.filter(row=>row.terminal),points=terminal.reduce((sum,row)=>sum+row.share,0);
    return{games:group.length,naturalTerminals:terminal.length,truncated:group.length-terminal.length,points,meanShare:terminal.length?points/terminal.length:null,referenceMean:group.reduce((sum,row)=>sum+row.reference,0)/group.length};};
  const candidate=summary('candidate-hard'),baseline=summary('baseline-hard'),pairs=[];
  for(const candidateRow of rows.filter(row=>row.variant==='candidate-hard')){const baselineRow=rows.find(row=>row.variant==='baseline-hard'&&row.pairId===candidateRow.pairId);assert(baselineRow);assert.equal(candidateRow.initialStateSha256,baselineRow.initialStateSha256);
    pairs.push({pairId:candidateRow.pairId,players:candidateRow.players,seat:candidateRow.seat,candidateShare:candidateRow.share,baselineShare:baselineRow.share,
      bothNaturalTerminals:candidateRow.terminal&&baselineRow.terminal,delta:candidateRow.terminal&&baselineRow.terminal?candidateRow.share-baselineRow.share:null});}
  const checks={all8NaturalTerminals:!fixture&&candidate.games===8&&candidate.naturalTerminals===8,allActionsLegalAndIdentityMatched:true,
    hardVsMediumAboveBaseline:candidate.meanShare!==null&&candidate.meanShare>candidate.referenceMean+1e-12};
  const pairedTotalDelta=pairs.every(row=>row.bothNaturalTerminals)?pairs.reduce((sum,row)=>sum+row.delta,0):null;
  const pairedChecks={all8PairsNaturalTerminals:!fixture&&pairs.length===8&&pairs.every(row=>row.bothNaturalTerminals),
    candidateMinusBaselineTotalShareNonnegative:pairedTotalDelta!==null&&pairedTotalDelta>=-1e-12};
  const report={schema:'lifeline-hard-strength-native-audit-v2',status:fixture?'PASS_HARD_STRENGTH_RECOVERY_FIXTURE_NATIVE_REPLAY':'PASS_ISOLATED_HARD_STRENGTH_NATIVE_REPLAY_V2',fixture,
    identity,protocolSha256:proof.protocolSha256,manifestSha256:await hashFile(resolve(run,'manifest.json')),hardManifestSha256:MANIFEST_HASH,
    games:rows.length,actions,candidate,baseline,pairs,all16NaturalTerminals:!fixture&&rows.length===16&&rows.every(row=>row.terminal),
    pairedTotalDelta,pairedMeanDelta:pairedTotalDelta===null?null:pairedTotalDelta/pairs.length,
    candidateDevelopmentGate:{id:'hard-only-development-screen-v1',status:fixture?'NOT_APPLICABLE_RECOVERY_FIXTURE':Object.values(checks).every(Boolean)?'PASS-DEVELOPMENT-SCREEN':'FAIL-DEVELOPMENT-SCREEN',checks},
    freshPairedDevelopmentGate:{id:'same-eight-opening-nonnegative-share-v1',status:fixture?'NOT_APPLICABLE_RECOVERY_FIXTURE':Object.values(pairedChecks).every(Boolean)?'PASS-FIXED-OPENING-PAIRED-SCREEN':'FAIL-FIXED-OPENING-PAIRED-SCREEN',checks:pairedChecks},
    combinedDevelopmentGate:fixture?'NOT_APPLICABLE_RECOVERY_FIXTURE':Object.values(checks).every(Boolean)&&Object.values(pairedChecks).every(Boolean)?'PASS-HARD-FIXED-OPENING-DEVELOPMENT-GATES':'FAIL-HARD-FIXED-OPENING-DEVELOPMENT-GATES',
    latency:Object.fromEntries(Object.entries(timings).map(([role,values])=>{const sorted=[...values].sort((a,b)=>a-b);return[role,{moves:values.length,p50:sorted[Math.floor((values.length-1)*.5)],p95:sorted[Math.floor((values.length-1)*.95)],max:sorted.at(-1),over1s:values.filter(v=>v>1000).length}];})),
    diagnostics,outcomes:rows,verifierSha256:await hashFile(fileURLToPath(import.meta.url)),
    limits:['Native replay is separate from both development gates. Truncated games receive no surrogate score.','Both unchanged candidate gate and fresh nonnegative paired total are required; neither establishes statistical noninferiority or mature four-tier strength.','No production, browser or universal one-second guarantee.']};
  await immutable(reportPath,seal(report));return report;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const[run,output]=process.argv.slice(2);assert(run&&output);auditHardStrength(resolve(run),resolve(output)).then(r=>console.log(JSON.stringify({status:r.status,gate:r.candidateDevelopmentGate.status,games:r.games,pairedMeanDelta:r.pairedMeanDelta}))).catch(error=>{console.error(error.stack);process.exitCode=78;});
}
