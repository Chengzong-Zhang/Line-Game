// Read-only diagnostics of already recorded actions, not search or training.
import {createHash} from 'node:crypto';
import {open,readFile,realpath} from 'node:fs/promises';
import {dirname,isAbsolute,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {GameEngine} from '../../../web/web前端/GameEngine.js';
import {serializeEngineState} from '../../../web/web前端/AIStateProtocol.js';
const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../../..');
const sha=x=>createHash('sha256').update(x).digest('hex'),digest=x=>sha(JSON.stringify(x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),check=(v,m)=>{if(!v)throw Error(m);};
const norm=p=>process.platform==='win32'?resolve(p).toLowerCase():resolve(p),inside=(p,r)=>norm(p).startsWith(norm(r)+sep);
const args=process.argv.slice(2),flags=['--config','--config-sha256','--checkpoint','--checkpoint-sha256','--output','--deadline-epoch-ms','--max-seconds'];
check(args.length===flags.length*2&&flags.every(f=>args.filter(x=>x===f).length===1),
 'Use --config ABS --config-sha256 HEX --checkpoint ABS --checkpoint-sha256 HEX --output NEW_ABS --deadline-epoch-ms INT --max-seconds N');
const get=f=>args[args.indexOf(f)+1],configPath=get('--config'),checkpointPath=get('--checkpoint'),output=get('--output');
const configHash=get('--config-sha256'),checkpointHash=get('--checkpoint-sha256'),deadline=Number(get('--deadline-epoch-ms')),
 maxSeconds=Number(get('--max-seconds')),started=Date.now(),end=Math.min(deadline,started+maxSeconds*1000);
check([configPath,checkpointPath,output].every(isAbsolute)&&hex(configHash)&&hex(checkpointHash)
 &&Number.isSafeInteger(deadline)&&deadline<=1795034400277&&Number.isFinite(maxSeconds)&&maxSeconds>0&&maxSeconds<=120
 &&end>started,'Invalid pinned inputs or budget');
const guard=()=>check(Date.now()<end,'Diagnostic deadline reached; no final report written');
const outParent=await realpath(dirname(output)),roots=await Promise.all(['working/tmp','working/local_artifacts'].map(p=>realpath(resolve(repo,p))));
check(norm(outParent)===norm(dirname(output))&&roots.some(r=>norm(r)===norm(outParent)||inside(outParent,r)), 'Output parent must be physical scratch');
const tracked=[self,resolve(repo,'web/web前端/GameEngine.js'),resolve(repo,'web/web前端/AIStateProtocol.js'),resolve(repo,'web/package.json')];
const sourceHashes={};for(const path of tracked)sourceHashes[path]=sha(await readFile(path));
const configRaw=await readFile(configPath),cpRaw=await readFile(checkpointPath);check(sha(configRaw)===configHash&&sha(cpRaw)===checkpointHash,'Input pin mismatch');
const config=JSON.parse(configRaw),envelope=JSON.parse(cpRaw),{integrity,...cp}=envelope;
check(integrity===digest(cp)&&config.schema==='lifeline-baseline-arena-v6-native-pv'
 &&Array.isArray(config.schedule)&&Array.isArray(cp.games)&&cp.games.length===config.schedule.length
 &&config.profiles?.[0]?.strategy==='native-pv-puct-v1','Invalid sealed completed development batch');
check(cp.units===cp.games.reduce((n,g)=>n+g.actions.length+(g.result?1:0),0),'Checkpoint unit mismatch');
const playerNames=['BLACK','WHITE'];
function counts(engine){return Object.fromEntries(playerNames.map(p=>{const s=engine._getPlayerStates(p);let nodes=0,lines=0;
 for(const point of engine.validPositions){const value=engine._getState(point);if(value===s.node)nodes++;else if(value===s.line)lines++;}
 return [p,{nodes,lines,coverage:nodes+lines}];}));}
function replay(engine,row,where){guard();check(!engine.gameOver&&row.actor===engine.currentPlayer
 &&row.before===digest(serializeEngineState(engine)),`Invalid actor/history before ${where}`);
 const result=row.type==='pass'?engine.skipTurn():row.type==='move'?engine.playMove(row.point):null;
 check(result?.success&&row.after===digest(serializeEngineState(engine)),`Invalid native action/history after ${where}`);}
const losses=[],resultCounts={},errors=[];let actionsChecked=0,openingChecked=0;
for(const [index,game] of cp.games.entries()){
 guard();const plan=config.schedule[index],opening=config.openings.find(x=>x.id===plan.openingId);
 check(game.id===plan.id&&opening&&Array.isArray(game.actions)&&game.result,`Game/schedule mismatch ${index}`);
 const engine=new GameEngine(config.settings);engine._isReplayingBatch=true;
 check(Array.isArray(game.opening?.steps)&&game.opening.steps.length===opening.actions.length,'Opening length mismatch');
 for(const [i,row] of game.opening.steps.entries()){
  const expected=opening.actions[i];check(expected&&row.actor===expected.actor&&row.type===expected.type
   &&isDeepStrictEqual(row.point,expected.point),'Opening/config mismatch');replay(engine,row,`${game.id}/opening/${i}`);openingChecked++;
 }
 check(digest(serializeEngineState(engine))===game.opening.stateHash
  &&isDeepStrictEqual(serializeEngineState(engine),game.opening.state),'Opening complete-state mismatch');
 const candidateSeat=plan.blackProfileIndex===0?'BLACK':plan.whiteProfileIndex===0?'WHITE':null;
 check(candidateSeat&&Number(plan.blackProfileIndex===0)+Number(plan.whiteProfileIndex===0)===1,'Expected one candidate seat');
 const isLoss=game.result.status==='terminal'&&Array.isArray(game.result.outcome?.leaders)
  &&game.result.outcome.leaders.length===1&&game.result.outcome.leaders[0]!==candidateSeat;
 const events=[];let priorCandidate=null;const opponent=candidateSeat==='BLACK'?'WHITE':'BLACK';
 for(const [i,action] of game.actions.entries()){
  const expectedProfile=action.actor==='BLACK'?plan.blackProfileIndex:plan.whiteProfileIndex;
  check(action.profileIndex===expectedProfile,'Action profile/seat mismatch');
  const before=counts(engine),pointState=action.type==='move'?engine._getState(action.point):null;
  replay(engine,action,`${game.id}/${i}`);actionsChecked++;const after=counts(engine);
  if(action.actor===candidateSeat){
   const stats=action.searchStats,evidence=action.workerEvidence?.search;
   const source=stats?.source??evidence?.decision_source,budget=stats?.budget??evidence?.budget;
   check(typeof source==='string'&&source.length>0&&budget&&Number.isSafeInteger(budget.simulations)
    &&budget.simulations>=0&&Number.isSafeInteger(budget.rootLegalActions)&&budget.rootLegalActions>0
    &&Number.isSafeInteger(budget.rootVisitedActions)&&budget.rootVisitedActions>=0
    &&typeof budget.rootCoverageComplete==='boolean'&&Number.isFinite(budget.elapsedMs)&&budget.elapsedMs>=0
    &&Number.isFinite(budget.timeMs)&&budget.timeMs>=0,'Missing or invalid candidate search evidence');
   if(stats&&evidence)check(stats.source===evidence.decision_source&&isDeepStrictEqual(stats.budget,evidence.budget),
    'Candidate search statistics disagree with worker evidence');
   priorCandidate={arena_action_index:i,trajectory_action_index:opening.actions.length+i,type:action.type,point:action.point,
    decision_source:source,simulations:budget.simulations,legal_roots:budget.rootLegalActions,
    visited_roots:budget.rootVisitedActions,root_coverage_complete:budget.rootCoverageComplete,
    search_elapsed_ms:budget.elapsedMs,search_budget_ms:budget.timeMs,
    returned_ms:action.returnedMs??null,accepted_ms:action.acceptedActionMs??null};
  }else if(isLoss){
   const nodeLoss=before[candidateSeat].nodes-after[candidateSeat].nodes,
    coverageLoss=before[candidateSeat].coverage-after[candidateSeat].coverage;
   if(nodeLoss>0||coverageLoss>0)events.push({arena_action_index:i,trajectory_action_index:opening.actions.length+i,
    actor:action.actor,type:action.type,point:action.point,opponent_played_on_candidate_line:pointState===engine._getPlayerStates(candidateSeat).line,
    before,after,candidate_nodes_delta:-nodeLoss,candidate_coverage_delta:-coverageLoss,
    candidate_nodes_lost:Math.max(0,nodeLoss),candidate_coverage_lost:Math.max(0,coverageLoss),
    preceding_candidate_action:priorCandidate,intervening_actions:priorCandidate?i-priorCandidate.arena_action_index-1:null});
  }
 }
 const status=game.result.status;resultCounts[status]=(resultCounts[status]??0)+1;
 if(status==='terminal'){
  check(engine.gameOver&&engine.resignedPlayers.size===0,'Claimed natural terminal not reached');
  GameEngine.prototype._updateTerritories.call(engine);const area=Object.fromEntries(playerNames.map(p=>[p,engine.cachedTerritories[p].area]));
  const maximum=Math.max(...Object.values(area)),leaders=playerNames.filter(p=>area[p]===maximum);
  check(isDeepStrictEqual({area,leaders},game.result.outcome),'Terminal area/leaders mismatch');
 }else check(!engine.gameOver,'Incomplete result claimed after terminal');
 if(isLoss)losses.push({id:game.id,opening_id:plan.openingId,candidate_seat:candidateSeat,opponent,
  opponent_strategy:config.profiles[candidateSeat==='BLACK'?plan.whiteProfileIndex:plan.blackProfileIndex]?.strategy??null,
  outcome:game.result.outcome,actions:game.actions.length,opponent_loss_events:events,
  repeated_loss_events:events.length>=2,node_loss_event_count:events.filter(e=>e.candidate_nodes_lost>0).length,
  coverage_loss_event_count:events.filter(e=>e.candidate_coverage_lost>0).length,
  observed_opponent_moves_on_candidate_line_with_loss:events.filter(e=>e.opponent_played_on_candidate_line).length});
}
guard();for(const [path,hash] of Object.entries(sourceHashes))check(sha(await readFile(path))===hash,'Replay source changed');
check(sha(await readFile(configPath))===configHash&&sha(await readFile(checkpointPath))===checkpointHash,'Input changed during replay');
const result={schema:'lifeline-final-observed-cut-losses-v1',status:'OBSERVED_NATIVE_LOSS_EVENTS',config_sha256:configHash,
 checkpoint_sha256:checkpointHash,checkpoint_identity:cp.identity,source_hashes:sourceHashes,actual_command:process.argv,
 elapsed_ms:Date.now()-started,max_seconds:maxSeconds,deadline_epoch_ms:deadline,games:cp.games.length,checkpoint_units:cp.units,
 opening_actions_checked:openingChecked,autonomous_actions_checked:actionsChecked,result_counts:resultCounts,
 candidate_natural_losses:losses.length,losses,
 conclusion:'Recorded opponent moves and resulting own node/line-coverage changes are observations, not proof of forced defeat, avoidability, cause or a better action.',
 limitations:['Same native game engine as original play; no independent rule implementation.',
 'No model forward, alternative search, action recommendation or training labels.',
 'Node and line coverage are occupied-point counts, not discrete area score.',
 'Search depth and opponent reply coverage cannot be inferred from requested budget alone.',
 'Clock checks between native operations are cooperative; one synchronous operation can overrun.']};
guard();const raw=Buffer.from(JSON.stringify(result,null,2)+'\n'),f=await open(output,'wx');try{await f.writeFile(raw);await f.sync();}finally{await f.close();}
console.log(JSON.stringify({status:result.status,output,sha256:sha(raw),games:result.games,losses:losses.length,
 repeated_loss_games:losses.filter(g=>g.repeated_loss_events).length,elapsed_ms:result.elapsed_ms,conclusion:result.conclusion}));
