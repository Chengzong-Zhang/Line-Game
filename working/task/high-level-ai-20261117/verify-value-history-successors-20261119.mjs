// Bounded native one-step comparison of previously recorded candidate pairs.
// Does not evaluate a model, search for an optimal move or generate labels.
import {createHash} from 'node:crypto';
import {mkdir,open,readFile,realpath} from 'node:fs/promises';
import {dirname,isAbsolute,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import {GameEngine} from '../../../web/web前端/GameEngine.js';
import {serializeEngineState} from '../../../web/web前端/AIStateProtocol.js';
const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../../..');
const sha=x=>createHash('sha256').update(x).digest('hex'),digest=x=>sha(JSON.stringify(x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),check=(x,m)=>{if(!x)throw Error(m);};
const norm=x=>process.platform==='win32'?resolve(x).toLowerCase():resolve(x),inside=(p,r)=>norm(p).startsWith(norm(r)+sep);
const args=process.argv.slice(2),flags=['--fit-root','--pairs-report','--pairs-report-sha256','--output-root','--deadline-epoch-ms','--max-seconds'];
check(args.length===flags.length*2&&flags.every(f=>args.filter(x=>x===f).length===1),'Required --fit-root ABS --pairs-report ABS --pairs-report-sha256 HEX --output-root ABS_NEW --deadline-epoch-ms INT --max-seconds N');
const get=f=>args[args.indexOf(f)+1],fit=get('--fit-root'),pairsPath=get('--pairs-report'),pairsHash=get('--pairs-report-sha256'),out=get('--output-root');
const started=Date.now(),maxSeconds=Number(get('--max-seconds')),deadline=Number(get('--deadline-epoch-ms'));
check([fit,pairsPath,out].every(isAbsolute)&&hex(pairsHash)&&Number.isSafeInteger(deadline)&&deadline<=1795034400277
 &&Number.isFinite(maxSeconds)&&maxSeconds>0&&maxSeconds<=20,'Invalid bounded input');
const hardEnd=Math.min(deadline,started+maxSeconds*1000),computeEnd=hardEnd-350,EXPIRED=Symbol('deadline');
const guard=()=>{if(Date.now()>=computeEnd)throw EXPIRED;};guard();
const parent=await realpath(dirname(out)),roots=await Promise.all(['working/tmp','working/local_artifacts'].map(x=>realpath(resolve(repo,x))));
check(norm(parent)===norm(dirname(out))&&roots.some(r=>norm(parent)===norm(r)||inside(parent,r)),'Output parent must be physical scratch');
check(norm(await realpath(fit))===norm(fit),'Fit root redirected');
const tracked=[self,resolve(repo,'web/web前端/GameEngine.js'),resolve(repo,'web/web前端/AIStateProtocol.js'),resolve(repo,'web/package.json')];
const sourceHashes={};for(const path of tracked){guard();sourceHashes[path]=sha(await readFile(path));}
const read=async(p,expected)=>{guard();const b=await readFile(p);if(expected)check(sha(b)===expected,`Hash mismatch: ${p}`);return b;};
const pairsRaw=await read(pairsPath,pairsHash),input=JSON.parse(pairsRaw);
check(input.schema==='lifeline-prepared-value-input-alias-review-v1'&&input.status==='COMPLETE_JSON_ONLY', 'Unsupported pair report');
const examples=input.same_value_input_same_current_mask_different_history?.examples;
check(Array.isArray(examples)&&examples.length>=1&&examples.length<=3,'Expected one to three recorded pairs');
const indexRaw=await read(resolve(fit,'prepared-index.json'),input.prepared_index_sha256),index=JSON.parse(indexRaw);
const receiptRaw=await read(resolve(fit,'fit-receipt.json'),input.fit_receipt_sha256),receipt=JSON.parse(receiptRaw);
check(receipt.prepared_index_sha256===sha(indexRaw)&&Array.isArray(index.records),'Prepared index mismatch');
const fitConfigRaw=await read(resolve(fit,'config.json'),receipt.config_sha256),fitConfig=JSON.parse(fitConfigRaw);
check(isAbsolute(fitConfig.manifestPath??'')&&receipt.manifest_sha256===fitConfig.manifestSha256,'Missing dataset pin');
const manifestRaw=await read(fitConfig.manifestPath,fitConfig.manifestSha256),manifest=JSON.parse(manifestRaw),dataset=dirname(fitConfig.manifestPath);
check(manifest.schema==='lifeline-native-policy-value-dataset-v1'&&index.manifest_sha256===sha(manifestRaw),'Manifest identity mismatch');
function child(root,path){check(typeof path==='string'&&path&&!isAbsolute(path)&&!path.includes('\\')
 &&path.split('/').every(x=>x&&x!=='.'&&x!=='..'),'Invalid relative input path');const p=resolve(root,path);check(inside(p,root),'Input path escapes root');return p;}
function valueInputHash(observation){
 check(observation?.size===11&&observation.nodes?.length===66&&observation.relations?.length===3,'Invalid observation domain');
 const chunks=[Buffer.from('value-nodes-f32-sparse-adjacency-v1\0')];
 for(const row of observation.nodes){check(Array.isArray(row)&&row.length===13&&row.every(Number.isFinite),'Invalid node features');
  const b=Buffer.alloc(13*4);row.forEach((v,i)=>b.writeFloatLE(v,i*4));chunks.push(b);}
 for(const relation of observation.relations){check(Array.isArray(relation)&&relation.length===66,'Invalid relation');
  for(const [i,neighbors] of relation.entries()){
   check(Array.isArray(neighbors)&&new Set(neighbors).size===neighbors.length
    &&neighbors.every(j=>Number.isInteger(j)&&j>=0&&j<66&&j!==i),'Invalid adjacency');
   let bits=0n;for(const j of neighbors)bits|=1n<<BigInt(j);const b=Buffer.alloc(9);
   for(let k=0;k<9;k++)b[k]=Number((bits>>BigInt(k*8))&255n);chunks.push(b);
  }
 }
 return sha(Buffer.concat(chunks));
}
function legalMask(engine){const mask=Array(engine.validPositions.length+1).fill(false);
 for(const move of engine.getLegalMoves()){const i=engine._keyToIdx.get(move.point.join(','));check(Number.isInteger(i)&&!mask[i],'Invalid native legal point');mask[i]=true;}
 mask[mask.length-1]=true;return mask;}
async function loadSide(ref,expectedInput){
 guard();const i=ref.record_index,record=index.records[i],declared=manifest.records[i];
 check(record&&declared&&record.index===i&&record.id===ref.record_id&&declared.id===ref.record_id
  &&record.sha256===ref.record_sha256&&record.trajectory_sha256===ref.trajectory_sha256&&record.split===ref.split,
 'Prepared reference mismatch');
 const recordPath=child(fit,record.path);check(norm(recordPath)===norm(ref.record_path),'Prepared record path mismatch');
 const prepared=JSON.parse(await read(recordPath,record.sha256));
 const unit=prepared.units.find(x=>x.decision_index===ref.decision_index);
 check(unit&&unit.actor===ref.actor&&unit.source_state_sha256===ref.source_state_sha256
  &&unit.trajectory_sha256===record.trajectory_sha256&&valueInputHash(unit.observation)===expectedInput,
 'Prepared unit identity or value observation mismatch');
 const trajectoryPath=child(dataset,declared.trajectory.path),raw=await read(trajectoryPath,declared.trajectory.sha256),trajectory=JSON.parse(raw);
 check(declared.trajectory.sha256===record.trajectory_sha256&&trajectory.schema==='lifeline-native-terminal-trajectory-v1',
 'Trajectory identity mismatch');
 const e=new GameEngine({...trajectory.settings,deferTerritoryUpdates:true});e._isReplayingBatch=true;
 check(digest(serializeEngineState(e))===trajectory.initial_state_sha256&&same(serializeEngineState(e),trajectory.initial_state),
 'Native genesis mismatch');
 for(let j=0;j<ref.decision_index;j++){
  guard();const action=trajectory.actions[j];check(action&&action.actor===e.currentPlayer&&!e.gameOver
   &&digest(serializeEngineState(e))===action.before_sha256,`Invalid pre-state ${j}`);
  const applied=action.type==='pass'?e.skipTurn():action.type==='move'?e.playMove(action.point):null;
  check(applied?.success&&digest(serializeEngineState(e))===action.after_sha256,`Invalid action or post-state ${j}`);
 }
 const state=serializeEngineState(e);check(digest(state)===ref.source_state_sha256&&same(state,unit.state)
  &&e.currentPlayer===ref.actor&&!e.gameOver,'Recorded full state failed native replay');
 const mask=legalMask(e);check(same(mask,unit.legal_mask)&&same(mask,unit.observation.legal),'Recorded current legal mask differs from native');
 const history=[...new Set(state.historyHashes)].sort();
 check(sha(JSON.stringify(history))===ref.history_set_sha256,'History set digest mismatch');
 return {engine:e,state,mask,history,ref,trajectory_path:trajectoryPath,unit};
}
function clone(source){const e=new GameEngine({gridSize:source.gridSize,playerCount:source.playerCount,boardShape:source.boardShape,
 startPlayer:source.startPlayer,...(source.explicitTurnOrder?{turnOrder:[...source.turnOrder]}:{}),
 initialPositions:source.hasCustomInitialPositions?source.initialPositions:undefined,initialRoots:source.initialRoots,
 rootMode:source.rootMode,rootRulesVersion:source.rootRulesVersion,rulesVersion:source.rulesVersion,
 protectionRule:source.protectionRule,deferTerritoryUpdates:true});
 e._restoreReplayState(source._captureReplayState());e._isReplayingBatch=true;
 check(digest(serializeEngineState(e))===digest(serializeEngineState(source)),'Clone lost full state');return e;}
function successor(engine,index){guard();const next=clone(engine),n=next.validPositions.length;
 const action=index===n?{type:'pass',point:null}:{type:'move',point:[...next.validPositions[index]]};
 const applied=action.type==='pass'?next.skipTurn():next.playMove(action.point);check(applied?.success,'Common legal action failed');
 const state=serializeEngineState(next);let terminal=null;
 if(next.gameOver){GameEngine.prototype._updateTerritories.call(next);const area=Object.fromEntries(next.activePlayers.map(p=>[p,next.cachedTerritories[p].area]));
  const highest=Math.max(...Object.values(area)),leaders=next.activePlayers.filter(p=>area[p]===highest);terminal={area,leaders};}
 return {action,state,state_sha256:digest(state),actor:next.currentPlayer,game_over:next.gameOver,
  legal_mask:next.gameOver?null:legalMask(next),terminal};}
async function put(path,obj){const raw=Buffer.from(JSON.stringify(obj,null,2)+'\n'),f=await open(path,'wx');
 try{await f.writeFile(raw);await f.sync();}finally{await f.close();}return sha(raw);}
guard();await mkdir(out);check(norm(await realpath(out))===norm(out),'Redirected output');
const results=[],witnesses=[];let incomplete=null;
try{
 for(const [i,pair] of examples.entries()){
  guard();const result={pair:i,value_input_sha256:pair.value_input_sha256,status:'CHECKING',common_actions:0,checked_actions:0,divergent_actions:0};results.push(result);
  const left=await loadSide(pair.left,pair.value_input_sha256),right=await loadSide(pair.right,pair.value_input_sha256);
  check(same(left.mask,right.mask)&&!same(left.history,right.history),'Pair masks or history sets disagree with premise');
  check(valueInputHash(left.unit.observation)===valueInputHash(right.unit.observation),'Value inputs differ');
  const indices=left.mask.flatMap((legal,j)=>legal?[j]:[]);result.common_actions=indices.length;
  result.left={...pair.left,trajectory_path:left.trajectory_path};result.right={...pair.right,trajectory_path:right.trajectory_path};
  for(const index of indices){
   guard();const a=successor(left.engine,index),b=successor(right.engine,index);guard();result.checked_actions++;
   const fields={game_over:a.game_over!==b.game_over,actor:a.actor!==b.actor,
    legal_mask:!same(a.legal_mask,b.legal_mask),terminal:!same(a.terminal,b.terminal)};
   if(Object.values(fields).some(Boolean)){
    result.divergent_actions++;
    if(witnesses.length<3){const witness={schema:'lifeline-native-history-one-step-witness-v1',pair:i,index,fields,
      value_input_sha256:pair.value_input_sha256,left:{reference:pair.left,source_state:left.state,successor:a},
      right:{reference:pair.right,source_state:right.state,successor:b}};
     const path=resolve(out,`witness-${witnesses.length+1}.json`),hash=await put(path,witness);witnesses.push({path,sha256:hash,pair:i,action_index:index,fields});}
   }
  }
  result.status='COMPLETE';
 }
}catch(e){if(e===EXPIRED)incomplete='cooperative deadline reached';else{incomplete=`invalid or unverified evidence: ${e.message}`;}}
const complete=!incomplete&&results.length===examples.length&&results.every(r=>r.status==='COMPLETE');
const report={schema:'lifeline-native-history-one-step-audit-v1',status:complete?'COMPLETE_SINGLE_STEP_SCOPE':'PARTIAL_UNKNOWN',
 pairs_report_sha256:pairsHash,prepared_index_sha256:sha(indexRaw),fit_receipt_sha256:sha(receiptRaw),dataset_manifest_sha256:sha(manifestRaw),
 source_hashes:sourceHashes,actual_command:process.argv,max_seconds:maxSeconds,deadline_epoch_ms:deadline,elapsed_ms:Date.now()-started,
 pairs_requested:examples.length,pairs:results,witnesses,incomplete_reason:incomplete,
 limitations:['Finite common single-step actions only; no divergence found does not establish equivalence of longer continuations.',
  'Recorded value observation is compared as float32 nodes and adjacency; the encoder and model are not run.',
  'Native replays use the same game engine as original data; this is not an independent rule implementation.',
  'No optimal-action search, prediction, intervention, strength or causal claim.',
  'Deadline checks are cooperative and cannot preempt one synchronous native operation.']};
const reportPath=resolve(out,'report.json'),reportHash=await put(reportPath,report);
console.log(JSON.stringify({status:report.status,report:reportPath,report_sha256:reportHash,
 pairs_completed:results.filter(x=>x.status==='COMPLETE').length,checked_actions:results.reduce((n,x)=>n+x.checked_actions,0),
 divergent_actions:results.reduce((n,x)=>n+x.divergent_actions,0),witnesses:witnesses.length,incomplete_reason:incomplete}));
if(!complete)process.exitCode=75;
