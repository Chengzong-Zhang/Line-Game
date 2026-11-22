import { createHash } from 'node:crypto';
import { mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { convertNativeArenaSearchV8 } from './native-search-dataset-from-arena-v2.mjs';
import { extractTerminalTargets } from './terminal-selfplay-targets-v1.mjs';
import { nativeTargetSourceHashes } from './prepare-native-policy-value-data-v1.mjs';

const self=fileURLToPath(import.meta.url), repo=resolve(dirname(self),'../..');
const sha=x=>createHash('sha256').update(x).digest('hex');
const check=(ok,message)=>{if(!ok)throw Error(message);};
const norm=p=>process.platform==='win32'?resolve(p).toLowerCase():resolve(p);
const inside=(p,root)=>norm(p).startsWith(norm(root)+sep);
const label=x=>typeof x==='string'&&/^[-a-zA-Z0-9_]{1,100}$/.test(x);
async function writeNew(path,body){const raw=Buffer.from(JSON.stringify(body)+'\n'),f=await open(path,'wx');
 try{await f.writeFile(raw);await f.sync();}finally{await f.close();}return sha(raw);}

// Retains canonical source bytes and adds terminal-only, non-overlapping values.
export async function convertNativeArenaMixedV8({configPath,checkpointPath,splitMapPath,outputRoot,includeSetupValues=false}) {
 check([configPath,checkpointPath,splitMapPath,outputRoot].every(isAbsolute),'All paths must be absolute');
 check(typeof includeSetupValues==='boolean','includeSetupValues must be boolean');
 const inputs=[configPath,checkpointPath,splitMapPath].map(p=>resolve(p)),raw=await Promise.all(inputs.map(p=>readFile(p)));
 const inputHashes=raw.map(sha),[config,checkpoint,split]=raw.map(b=>JSON.parse(b.toString('utf8')));
 const out=resolve(outputRoot),parent=await realpath(dirname(out));
 const roots=await Promise.all(['working/tmp','working/local_artifacts'].map(p=>realpath(resolve(repo,p))));
 check(norm(parent)===norm(dirname(out))&&roots.some(p=>norm(parent)===norm(p)||inside(parent,p)), 'Output parent must be physical local scratch');
 const byOpening=new Map(), groups=new Map();
 check(Array.isArray(config.openings)&&config.openings.length>0&&split?.splits,'Missing opening groups');
 for(const opening of config.openings){
  check(label(opening.id)&&Array.isArray(opening.actions)&&['train','validation'].includes(split.splits[opening.id]),'Invalid opening/split');
  const first=opening.actions[0]??null, group='first_'+sha(JSON.stringify(first)).slice(0,32),s=split.splits[opening.id];
  check(!groups.has(group)||groups.get(group).split===s,'First-action group crosses splits');
  if(!groups.has(group))groups.set(group,{split:s,first_action:first,opening_ids:[]});
  groups.get(group).opening_ids.push(opening.id);byOpening.set(opening.id,group);
 }
 const converterHash=sha(await readFile(self)),sourceHashes=await nativeTargetSourceHashes();
 await mkdir(out);check(norm(await realpath(out))===norm(out),'Redirected output root');
 const inner=await convertNativeArenaSearchV8({configPath:inputs[0],checkpointPath:inputs[1],splitMapPath:inputs[2],outputRoot:resolve(out,'source')});
 const innerRaw=await readFile(inner.manifest),innerManifest=JSON.parse(innerRaw);
 check(sha(innerRaw)===inner.manifest_sha256&&isDeepStrictEqual(innerManifest.source_hashes,sourceHashes),'Inner manifest or source closure drift');
 const schedule=config.schedule??config.openings.flatMap(o=>[0,1].map(seat=>({id:`opening-${o.id}-seat-${seat}`,openingId:o.id,
  blackProfileIndex:seat,whiteProfileIndex:1-seat})));
 check(Array.isArray(schedule)&&Array.isArray(checkpoint.games)&&schedule.length===checkpoint.games.length,'Schedule mismatch');
 const byGame=new Map(innerManifest.records.map(row=>[row.game_group,row]));
 check(byGame.size===innerManifest.records.length,'Duplicate search game');
 const records=[],allStates=new Map(),recordStates=new Map(),counts={search_records:0,terminal_records:0,search_policy_units:0,
  natural_value_units:0,terminal_value_units:0,by_actor:{BLACK:{search:0,value:0},WHITE:{search:0,value:0}}};
 for(const [i,game] of checkpoint.games.entries()){
  const plan=schedule[i],openingGroup=byOpening.get(plan.openingId),splitName=split.splits[plan.openingId];
  check(game.id===plan.id&&openingGroup,'Game/opening mismatch');
  const path=`trajectories/${String(i).padStart(8,'0')}.json`,bytes=await readFile(resolve(out,'source',path)),trajectory=JSON.parse(bytes);
  const trajectoryHash=sha(bytes),extracted=extractTerminalTargets(trajectory),search=byGame.get(game.id);
  check(trajectory.game_id===game.id&&extracted.records.length===trajectory.actions.length,'Trajectory identity mismatch');
  const searchIndices=new Set();
  if(search){
   check(search.split===splitName&&search.opening_group===plan.openingId&&search.trajectory.path===path
     &&search.trajectory.sha256===trajectoryHash,'Search game source mismatch');
   for(const state of search.states){const row=extracted.records[state.decision_index];
    check(row&&!searchIndices.has(state.decision_index)&&row.actor===state.actor&&row.state_sha256===state.source_state_sha256,
     'Search decision index/actor/state mismatch');searchIndices.add(state.decision_index);}
   const id=game.id+'_search';check(label(id),'Search record id too long');
   records.push({...search,id,opening_group:openingGroup,trajectory:{...search.trajectory,path:'source/'+search.trajectory.path},
    search:{...search.search,path:'source/'+search.search.path}});
   counts.search_records++;counts.search_policy_units+=search.states.length;
   for(const state of search.states){counts.by_actor[state.actor].search++;if(extracted.outcome.kind==='natural_terminal'){
    counts.natural_value_units++;counts.by_actor[state.actor].value++;}}
  }
  const firstDecision=includeSetupValues?0:game.opening.steps.length;
  check(Number.isSafeInteger(firstDecision)&&firstDecision>=0&&firstDecision<=extracted.records.length,'Invalid opening offset');
  for(const row of extracted.records.filter(row=>row.step>=firstDecision)){
   const prior=allStates.get(row.state_sha256);
   if(prior&&prior.split!==splitName)check(prior.allInitial&&row.step===0&&row.state_sha256===trajectory.initial_state_sha256,
    'Non-genesis complete state occurs across splits');
   if(!prior)allStates.set(row.state_sha256,{split:splitName,allInitial:row.step===0,games:new Set([game.id]),occurrences:1});
   else{prior.allInitial&&=row.step===0;prior.games.add(game.id);prior.occurrences++;}
  }
  if(extracted.outcome.kind==='natural_terminal'){
   const remainder=extracted.records.filter(row=>row.step>=firstDecision&&!searchIndices.has(row.step));
   if(remainder.length){const id=game.id+'_value';check(label(id),'Value record id too long');
    records.push({id,split:splitName,game_group:game.id,opening_group:openingGroup,kind:'native_terminal_value',
     trajectory:{path:'source/'+path,sha256:trajectoryHash},terminal_decision_indices:remainder.map(row=>row.step),
     states:remainder.map(row=>({decision_index:row.step,source_state_sha256:row.state_sha256,actor:row.actor}))});
    counts.terminal_records++;counts.terminal_value_units+=remainder.length;counts.natural_value_units+=remainder.length;
    for(const row of remainder)counts.by_actor[row.actor].value++;
   }
   check(extracted.records.length-firstDecision===searchIndices.size+remainder.length,'Natural value coverage mismatch');
  }
 }
 check(records.length>0,'No qualified records');
 for(const record of records)for(const state of record.states){
  const original=allStates.get(state.source_state_sha256);check(original,'Unknown recorded state');
  let item=recordStates.get(state.source_state_sha256);
  if(!item){item={splits:new Set(),allInitial:true};recordStates.set(state.source_state_sha256,item);}
  item.splits.add(record.split);item.allInitial&&=state.decision_index===0;
 }
 const shared=[...recordStates].filter(([,v])=>v.splits.size>1&&v.allInitial).map(([h])=>h).sort();
 const duplicates=[...allStates.values()].filter(v=>v.games.size>1);
 const duplicateSummary={states_across_games:duplicates.length,occurrences_in_cross_game_states:duplicates.reduce((n,v)=>n+v.occurrences,0),
  excess_occurrences:duplicates.reduce((n,v)=>n+v.occurrences-1,0),definition:'Complete state hash repeated across distinct physical games; not independent states.'};
 for(let i=0;i<inputs.length;i++)check(sha(await readFile(inputs[i]))===inputHashes[i],'Input changed');
 check(sha(await readFile(self))===converterHash&&sha(await readFile(inner.manifest))===sha(innerRaw)
  &&isDeepStrictEqual(await nativeTargetSourceHashes(),sourceHashes),'Source or inner manifest changed');
 const manifest={schema:'lifeline-native-policy-value-dataset-v1',status:'FROZEN_DATA_NOT_TRAINED',test_only:innerManifest.test_only,
  domain:innerManifest.domain,source_hashes:sourceHashes,shared_initial_states:shared,records,
  lineage:{schema:'lifeline-native-mixed-dataset-v2',inner_manifest_sha256:sha(innerRaw),inner_manifest_path:'source/manifest.json',
   generator_version:'native-mixed-dataset-from-arena-v3', arena_schema:config.schema, transport:'persistent-v2',
   search_source_hashes:innerManifest.lineage.search_source_hashes, runner_sha256:innerManifest.lineage.current_arena_runner_sha256,
   converter_sha256:converterHash,config_sha256:inputHashes[0],arena_checkpoint_sha256:inputHashes[1],split_map_sha256:inputHashes[2],
   arena_summary_sha256:innerManifest.lineage.arena_summary_sha256,
   search_quality:innerManifest.lineage.search_quality,results_by_status:innerManifest.lineage.results_by_status,
   include_setup_values:includeSetupValues,first_action_groups:Object.fromEntries(groups),counts,duplicate_states_across_games:duplicateSummary,
   limitation:'Search visits are approximate; values are natural terminal outcomes, not exact teacher actions; repeated states across games are not independent.'}};
 const manifestPath=resolve(out,'manifest.json'),hash=await writeNew(manifestPath,manifest);
 return {status:'FROZEN_DATA_NOT_TRAINED',output_root:out,manifest:manifestPath,manifest_sha256:hash,counts,shared_initial_states:shared.length};
}
if(process.argv[1]&&resolve(process.argv[1])===self){
 const args=process.argv.slice(2),flags=['--config','--checkpoint','--split-map','--output-root'];
 check((args.length===8||args.length===9)&&flags.every(f=>args.filter(a=>a===f).length===1)
  &&args.filter(a=>a==='--include-setup-values').length===args.length-8,'Required --config --checkpoint --split-map --output-root [--include-setup-values]');
 const get=f=>args[args.indexOf(f)+1];console.log(JSON.stringify(await convertNativeArenaMixedV8({configPath:get('--config'),
  checkpointPath:get('--checkpoint'),splitMapPath:get('--split-map'),outputRoot:get('--output-root'),
  includeSetupValues:args.includes('--include-setup-values')})));
}
