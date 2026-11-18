import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, mkdir, open, readFile, realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';
import { nativeTargetSourceHashes } from './prepare-native-policy-value-data-v1.mjs';
import { prepareNativePolicyValueTargetUnits } from './native-policy-value-target-unit-v1.mjs';

const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../..');
const sha=x=>createHash('sha256').update(x).digest('hex'), hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const label=x=>typeof x==='string'&&/^[-a-zA-Z0-9_]{1,100}$/.test(x);
const norm=x=>process.platform==='win32'?resolve(x).toLowerCase():resolve(x);
const inside=(p,root)=>norm(p).startsWith(norm(root)+sep);
const check=(condition,message)=>{if(!condition)throw Error(message);};
const name=(prefix,x)=>prefix+'_'+sha(JSON.stringify(x)).slice(0,32);
async function physical(root,relative){
 check(typeof relative==='string'&&relative&&!isAbsolute(relative)&&!relative.includes('\\')
  &&relative.split('/').every(x=>x&&x!=='.'&&x!=='..'),'Invalid source reference');
 const path=resolve(root,relative),info=await stat(path);
 check(inside(path,root)&&norm(await realpath(path))===norm(path)&&info.isFile()&&info.nlink===1,'Source is not a physical file');return path;
}
async function put(path,obj){const bytes=Buffer.from(JSON.stringify(obj)+'\n'),f=await open(path,'wx');
 try{await f.writeFile(bytes);await f.sync();}finally{await f.close();}return sha(bytes);}

// Batches are ordered oldest to newest. Select newest whole games without
// editing the source manifests, native trajectories, or evidence sidecars.
export async function mergeNativePvReplay({batches,maxBatches,maxGames,outputRoot}){
 check(Array.isArray(batches)&&batches.length>0&&Number.isSafeInteger(maxBatches)&&maxBatches>0
  &&Number.isSafeInteger(maxGames)&&maxGames>0&&isAbsolute(outputRoot??''),'Invalid replay options');
 check(batches.every(x=>x&&label(x.id)&&isAbsolute(x.manifestPath??'')&&hex(x.sha256))
  &&new Set(batches.map(x=>x.id)).size===batches.length,'Invalid or duplicate batch id');
 const out=resolve(outputRoot),parent=await realpath(dirname(out));
 const roots=await Promise.all(['working/tmp','working/local_artifacts'].map(p=>realpath(resolve(repo,p))));
 check(norm(parent)===norm(dirname(out))&&roots.some(p=>norm(parent)===norm(p)||inside(parent,p)), 'Output parent must be physical scratch');
 const sourceHashes=await nativeTargetSourceHashes(),selfHash=sha(await readFile(self)),selected=batches.slice(-maxBatches);
 const loaded=[],games=[],physicalIds=new Set();let domain=null,testOnly=null;
 for(const b of selected){
  const path=resolve(b.manifestPath),root=dirname(path),info=await stat(path);
  check(norm(await realpath(path))===norm(path)&&info.isFile()&&info.nlink===1&&!inside(out,root)&&!inside(root,out), 'Invalid manifest path');
  const raw=await readFile(path);check(sha(raw)===b.sha256,'Batch manifest hash mismatch');const m=JSON.parse(raw);
  check(m.schema==='lifeline-native-policy-value-dataset-v1'&&m.status==='FROZEN_DATA_NOT_TRAINED'
   &&m.lineage?.schema==='lifeline-native-mixed-dataset-v2'&&m.lineage.include_setup_values===false
   &&typeof m.test_only==='boolean'&&Array.isArray(m.records)&&Array.isArray(m.shared_initial_states)
   &&same(m.source_hashes,sourceHashes),'Unsupported batch schema, semantics or target source drift');
  if(domain===null){domain=m.domain;testOnly=m.test_only;}else check(same(domain,m.domain)&&testOnly===m.test_only,'Mixed rule domain');
  const grouped=new Map(),ids=new Set();
  for(const r of m.records){
   check(label(r.id)&&!ids.has(r.id)&&label(r.game_group)&&label(r.opening_group)
    &&['train','validation'].includes(r.split)&&['native_search_policy-v1','native_terminal_value'].includes(r.kind), 'Invalid batch record');
   ids.add(r.id);if(!grouped.has(r.game_group))grouped.set(r.game_group,[]);grouped.get(r.game_group).push(r);
  }
  const batch={...b,path,root,raw,manifest:m};loaded.push(batch);
  for(const [group,rows] of grouped){
   check(rows.length<=2&&new Set(rows.map(r=>r.kind)).size===rows.length&&rows.every(r=>r.split===rows[0].split
    &&r.opening_group===rows[0].opening_group&&same(r.trajectory,rows[0].trajectory)), 'Inconsistent records for game');
   const sourcePath=await physical(root,rows[0].trajectory?.path),trRaw=await readFile(sourcePath);
   check(sha(trRaw)===rows[0].trajectory.sha256,'Trajectory hash mismatch');const tr=JSON.parse(trRaw);
   check(tr?.schema==='lifeline-native-terminal-trajectory-v1'&&label(tr.game_id)
    &&hex(tr.source?.arena_checkpoint_sha256),'Missing physical game provenance');
   const key=tr.source.arena_checkpoint_sha256+':'+tr.game_id;
   check(!physicalIds.has(key),'Duplicate physical game across batches');physicalIds.add(key);
   const meta=m.lineage.first_action_groups?.[rows[0].opening_group];
   check(meta&&meta.split===rows[0].split&&Array.isArray(meta.opening_ids)
    &&rows[0].opening_group===name('first',meta.first_action),'Invalid or inconsistent opening group');
   games.push({batch,group,rows,tr,trRaw,sourcePath,key});
  }
 }
 const keep=games.slice(-maxGames);check(keep.length>0,'No retained games');
 await mkdir(out);check(norm(await realpath(out))===norm(out),'Redirected output');
 const records=[],copied=new Map(),splitStates=new Map(),gameSplits=new Map(),openingSplits=new Map(),trajectorySplits=new Map();
 const distinctStates=new Map(), sourceFiles=new Map(),perBatch={};let units=0;
 const targetCounts={search:0,terminal_value:0,policy_units:0,value_units:0,policy_only_units:0,
  by_split:{train:{games:0,units:0},validation:{games:0,units:0}}};
 async function copyReference(batch,ref){
  check(ref&&hex(ref.sha256),'Invalid source digest');const source=await physical(batch.root,ref.path),raw=await readFile(source);
  check(sha(raw)===ref.sha256,'Source digest mismatch');const key=norm(source),old=sourceFiles.get(key);
  check(!old||old===ref.sha256,'Conflicting source hash');sourceFiles.set(key,ref.sha256);
  const destRelative=`batches/${batch.id}/${ref.path}`,dest=resolve(out,...destRelative.split('/'));
  if(copied.has(destRelative))check(copied.get(destRelative)===ref.sha256,'Output path conflict');
  else {await mkdir(dirname(dest),{recursive:true});await copyFile(source,dest,constants.COPYFILE_EXCL);
   check(sha(await readFile(dest))===ref.sha256&&(await stat(dest)).nlink===1,'Copied bytes mismatch');copied.set(destRelative,ref.sha256);}
  return {path:destRelative,sha256:ref.sha256};
 }
 for(const game of keep){
  const {batch,rows,tr,group}=game,covered=new Set();
  const newGroup=name('game',[batch.id,group]),split=rows[0].split;
  for(const [map,k] of [[gameSplits,newGroup],[openingSplits,rows[0].opening_group],[trajectorySplits,rows[0].trajectory.sha256]]){
   check(!map.has(k)||map.get(k)===split,'Game, opening group or trajectory spans splits');map.set(k,split);
  }
  for(const row of rows){
   const trajectory=await copyReference(batch,row.trajectory),args={kind:row.kind,trajectoryBytes:new Uint8Array(game.trRaw),
    trajectorySha256:row.trajectory.sha256,testOnly};let search;
   if(row.kind==='native_search_policy-v1'){
    search=await copyReference(batch,row.search);args.searchBytes=new Uint8Array(await readFile(resolve(batch.root,row.search.path)));
    args.searchSha256=row.search.sha256;
   }else if(Object.hasOwn(row,'terminal_decision_indices'))args.terminalDecisionIndices=[...row.terminal_decision_indices];
   const target=await prepareNativePolicyValueTargetUnits(args);
   targetCounts[row.kind==='native_search_policy-v1'?'search':'terminal_value']++;
   check(Array.isArray(row.states)&&same(row.states,target.units.map(u=>({decision_index:u.decision_index,
    source_state_sha256:u.source_state_sha256,actor:u.actor}))), 'Record states do not match native target');
   const record={...row,id:name('record',[batch.id,row.id]),game_group:newGroup,trajectory,...(search?{search}:{})};
   for(const u of target.units){
    check(!covered.has(u.decision_index),'Game decision double counted');covered.add(u.decision_index);units++;
    if(u.policy_mask)targetCounts.policy_units++;if(u.value_mask)targetCounts.value_units++;
    if(u.policy_mask&&!u.value_mask)targetCounts.policy_only_units++;targetCounts.by_split[split].units++;
    const hash=u.source_state_sha256,initial=u.decision_index===0&&hash===tr.initial_state_sha256;
    let prev=splitStates.get(hash);if(!prev){prev={splits:new Set(),allInitial:true};splitStates.set(hash,prev);}
    prev.splits.add(split);prev.allInitial&&=initial;
    check(prev.splits.size===1||prev.allInitial,'Cross-split state outside true genesis');
    let repeat=distinctStates.get(hash);if(!repeat){repeat={games:new Set(),occurrences:0};distinctStates.set(hash,repeat);}
    repeat.games.add(game.key);repeat.occurrences++;
   }
   records.push(record);
  }
  perBatch[batch.id]??={games:0,records:0,units:0};perBatch[batch.id].games++;
  perBatch[batch.id].records+=rows.length;perBatch[batch.id].units+=covered.size;targetCounts.by_split[split].games++;
 }
 const shared=[...splitStates].filter(([,v])=>v.splits.size>1&&v.allInitial).map(([h])=>h).sort();
 const duplicates=[...distinctStates.values()].filter(v=>v.games.size>1);
 const duplicateSummary={states_across_games:duplicates.length,occurrences:duplicates.reduce((n,x)=>n+x.occurrences,0),
  excess_occurrences:duplicates.reduce((n,x)=>n+x.occurrences-1,0)};
 for(const b of loaded)check(sha(await readFile(b.path))===b.sha256,'Source manifest changed');
 for(const [path,expected] of sourceFiles)check(sha(await readFile(path))===expected,'Source evidence changed');
 check(sha(await readFile(self))===selfHash&&same(await nativeTargetSourceHashes(),sourceHashes),'Merge source changed');
 const manifest={schema:'lifeline-native-policy-value-dataset-v1',status:'FROZEN_DATA_NOT_TRAINED',test_only:testOnly,
  domain,source_hashes:sourceHashes,shared_initial_states:shared,records,
  lineage:{schema:'lifeline-native-pv-replay-merge-v1',merge_source_sha256:selfHash,max_batches:maxBatches,max_games:maxGames,
   input_batches:loaded.map(b=>({id:b.id,manifest_sha256:b.sha256,manifest_path:b.path})),games_seen:games.length,
   games_retained:keep.length,records:records.length,units,target_counts:targetCounts,per_batch:perBatch,duplicate_states_across_games:duplicateSummary,
   limitation:'Targets and terminal outcomes are recorded mixed behavior evidence; repeated states across games are not independent.'}};
 const path=resolve(out,'manifest.json'),hash=await put(path,manifest);
 return {status:'FROZEN_DATA_NOT_TRAINED',output_root:out,manifest:path,manifest_sha256:hash,games:keep.length,records:records.length,units};
}
if(process.argv[1]&&resolve(process.argv[1])===self){
 const args=process.argv.slice(2);check(args.length===4&&args[0]==='--spec'&&isAbsolute(args[1])
  &&args[2]==='--output-root'&&isAbsolute(args[3]),'Usage: --spec ABS_JSON --output-root ABS_NEW');
 const options=JSON.parse(await readFile(args[1],'utf8'));console.log(JSON.stringify(await mergeNativePvReplay({...options,outputRoot:args[3]})));
}
