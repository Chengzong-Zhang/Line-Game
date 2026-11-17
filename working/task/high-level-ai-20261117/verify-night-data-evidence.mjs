import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import assert from 'node:assert/strict';

const base=resolve('working/tmp/high-level-ai-20261117/night-standard-g11-20261118-v2');
assert.ok(process.argv.length===3 && process.argv[2], 'Supply a new output JSON path; frozen reports are never overwritten');
const output=resolve(process.argv[2]);
const sha=x=>createHash('sha256').update(x).digest('hex'), digest=x=>sha(JSON.stringify(x));
const read=async p=>readFile(p), obj=async p=>JSON.parse(await read(p)), at=p=>resolve(base,p);
const canon=x=>Array.isArray(x)?x.map(canon):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b), sameCanon=(a,b)=>same(canon(a),canon(b));
const seal=x=>{const {integrity,...body}=x;assert.equal(integrity,digest(body));return body;};
const [prep,launch,state,cp,progress,plan,job,inputs,ready,manifest,workerLaunch,workerExit]=await Promise.all([
  obj(at('preparation.json')).then(seal),obj(at('launch-identity.json')).then(seal),obj(at('supervisor-state.json')).then(seal),
  obj(at('campaign-checkpoint.json')).then(seal),obj(at('progress.json')),obj(at('plan.json')),obj(at('job.json')),
  obj(at('input.json')),obj(at('frozen-ready.json')),obj(at('dataset/manifest.json')),obj(at('worker-1.launch.json')),obj(at('worker-1.exit.json'))]);
assert.equal(state.identity,launch.expected_supervisor_identity);assert.equal(state.status,'COMPLETE');
assert.equal(state.worker_identity,cp.identity);assert.equal(state.attempts,1);assert.equal(state.abnormal_exits,0);
assert.equal(workerLaunch.identity,state.identity);assert.equal(workerExit.identity,state.identity);assert.equal(workerExit.exit_code,0);assert.equal(workerExit.cancelled,null);
assert.equal(workerLaunch.worker_pid,workerExit.worker_pid);assert.equal(workerLaunch.attempt,1);assert.equal(workerExit.attempt,1);
assert.equal(progress.identity,cp.identity);assert.equal(progress.status,'COMPLETE');assert.equal(cp.active,null);
assert.equal(cp.outcomes.length,75);assert.equal(progress.progress_units,75);assert.equal(inputs.length,389);assert.equal(prep.mapping.length,389);
for(const p of ['input','job','plan']){let h=sha(await read(at(`${p}.json`)));assert.equal(h,prep[`${p}_sha256`]);assert.equal(h,ready[`${p}_sha256`]);}
assert.equal(sha(await read(at('preparation.json'))),ready.preparation_sha256);
assert.equal(sha(await read(at('dataset/manifest.json'))),cp.dataset.manifest_sha256);assert.equal(manifest.identity,cp.dataset.identity);assert.equal(manifest.input_sha256,prep.input_sha256);
const sourceMismatch=[];for(const [p,h] of Object.entries(prep.source_hashes))if(sha(await read(p))!==h)sourceMismatch.push(p);assert.deepEqual(sourceMismatch,[]);
for(const [p,h] of Object.entries(launch.expected_identity_files))assert.equal(sha(await read(p)),h,`identity ${p}`);
assert.equal(digest({raw_job_sha256:sha(await read(at('job.json'))),identity_files:launch.expected_identity_files}),launch.expected_supervisor_identity);
for(const [p,h] of Object.entries(manifest.source_hashes))assert.equal(sha(await read(resolve(p))),h,`manifest source ${p}`);
let canonicalStates=new Set();
for(let i=0;i<inputs.length;i++){let row=inputs[i],m=prep.mapping[i];assert.equal(m.index,i);assert.equal(m.id,row.id);assert.equal(m.split,row.split);assert.equal(m.actor,row.state.currentPlayer);assert.equal(m.state_sha256,digest(row.state));let h=digest(canon(row.state));assert.equal(m.canonical_state_sha256,h);assert.ok(!canonicalStates.has(h));canonicalStates.add(h);}
const selected=cp.outcomes.filter(o=>o.kind==='QUALIFIED');assert.equal(selected.length,40);assert.equal(manifest.samples.length,40);assert.equal(manifest.campaign_provenance.lineage.length,40);
let tally={},dims={},details=[],ledger=[],met={train:0,validation:0},allSizes=[],allDepths=[],allNodes=[],allElapsed=[],proofMethods={},failNodes=[],failElapsed=[],failReached=[];
const count=(o,k)=>o[k]=(o[k]??0)+1;
function compare(a,b){for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i];return 0;}
for(const [i,row] of cp.outcomes.entries()){
 const input=inputs[i], map=prep.mapping[i], idx=String(i).padStart(6,'0'),shard=at(`shards/${idx}`),receiptBytes=await read(at(`receipts/${idx}.json`));
 const receipt=seal(JSON.parse(receiptBytes)),{receipt_sha256,...expected}=row;
 assert.equal(sha(receiptBytes),receipt_sha256);assert.ok(same(receipt,expected));assert.equal(row.index,i);assert.equal(row.id,input.id);assert.equal(row.split,input.split);assert.equal(row.source_sha256,digest(input.state));assert.equal(row.campaign_identity,cp.identity);
 assert.equal(row.attempt_history.length,row.attempts);count(tally,row.kind);ledger.push({index:i,id:row.id,split:row.split,group:map.group,phase:map.phase,actor:map.actor,kind:row.kind,reason:row.reason??null,source_sha256:row.source_sha256,receipt_sha256,attempts:row.attempts});
 for(const [key,val] of Object.entries({split:row.split,phase:map.phase,actor:map.actor,group:map.group,opening:map.group.split('-')[0]})){dims[key]??={};dims[key][val]??={};count(dims[key][val],row.kind);}
 if(row.kind==='SKIPPED_QUOTA'){assert.equal(row.attempts,0);assert.ok(met[row.split]>=plan.targets[row.split]);assert.equal(row.reason,'SPLIT_TARGET_REACHED');continue;}
 assert.equal(row.attempts,1);assert.equal(row.attempt_history[0].attempt,1);assert.ok(row.attempt_history[0].finished_epoch_ms>=row.attempt_history[0].started_epoch_ms);
 let shardInputBytes=await read(resolve(shard,'input.json'));assert.equal(sha(shardInputBytes),row.shard_input_sha256);assert.ok(same(JSON.parse(shardInputBytes),[input]));
 if(row.kind==='NO_LABEL'){
  assert.equal(row.reason,'TIME_BUDGET');assert.equal(row.worker_status,'NO_LABEL_INCOMPLETE_SEARCH');assert.equal(row.attempt_history[0].outcome,'PRODUCER_EXIT_78');
  for(const [key,file] of [['incomplete_sha256','incomplete-search.json'],['checkpoint_sha256','checkpoint.json'],['progress_sha256','progress.json']])assert.equal(sha(await read(resolve(shard,file))),row[key]);
  const inc=await obj(resolve(shard,'incomplete-search.json')),p=await obj(resolve(shard,'progress.json')),c=seal(await obj(resolve(shard,'checkpoint.json')));
  assert.equal(inc.identity,row.shard_identity);assert.equal(inc.sampleId,row.id);assert.equal(inc.label,null);assert.equal(inc.search.incompleteReason,'TIME_BUDGET');assert.equal(inc.search.complete,false);assert.equal(inc.search.completedDepth,0);assert.equal(inc.search.timedOut,true);
  assert.equal(p.status,'NO_LABEL_INCOMPLETE_SEARCH');assert.equal(p.identity,row.shard_identity);assert.equal(p.progress_units,0);assert.equal(c.identity,row.shard_identity);assert.equal(c.units,0);assert.deepEqual(c.completed,[]);
  failNodes.push(inc.search.nodes);failElapsed.push(inc.search.elapsedMs);failReached.push(inc.search.maxReachedPly);continue;
 }
 assert.equal(row.kind,'QUALIFIED');assert.equal(row.attempt_history[0].outcome,'PRODUCER_EXIT_0');met[row.split]++;count(proofMethods,row.qualification.method);
 const j=selected.indexOf(row),rec=manifest.samples[j],line=manifest.campaign_provenance.lineage[j];assert.equal(rec.id,row.id);assert.equal(rec.split,row.split);assert.equal(rec.path,`samples/${row.id}.json`);
 assert.equal(line.id,row.id);assert.equal(line.source_sha256,row.source_sha256);assert.equal(line.shard_identity,row.shard_identity);assert.equal(line.shard_input_sha256,row.shard_input_sha256);assert.equal(line.original_sample_sha256,row.sample_sha256);assert.equal(line.output_sample_sha256,rec.sha256);assert.ok(same(line.qualification,row.qualification));
 const originalBytes=await read(resolve(shard,rec.path)),outBytes=await read(resolve(at('dataset'),rec.path));assert.equal(sha(originalBytes),row.sample_sha256);assert.equal(sha(outBytes),rec.sha256);
 const original=seal(JSON.parse(originalBytes)),out=seal(JSON.parse(outBytes));assert.equal(original.identity,row.shard_identity);assert.equal(original.sourceStateHash,row.source_sha256);assert.ok(same(original.sourceState,input.state));assert.ok(same(out,{...original,identity:manifest.identity}));
 assert.equal(row.qualification.method,'frozen_producer_completed_source_bound_check');
 for(const [key,file] of [['manifest_sha256','manifest.json'],['checkpoint_sha256','checkpoint.json'],['progress_sha256','progress.json']])assert.equal(sha(await read(resolve(shard,file))),row.qualification[key]);
 const sm=await obj(resolve(shard,'manifest.json')),sc=seal(await obj(resolve(shard,'checkpoint.json'))),sp=await obj(resolve(shard,'progress.json'));
 assert.equal(sm.identity,row.shard_identity);assert.equal(sm.input_sha256,row.shard_input_sha256);assert.equal(sm.samples.length,1);assert.equal(sm.samples[0].sha256,row.sample_sha256);assert.ok(same(sm.source_hashes,manifest.source_hashes));
 assert.equal(sc.identity,row.shard_identity);assert.equal(sc.units,1);assert.equal(sc.completed.length,1);assert.equal(sc.completed[0].sha256,row.sample_sha256);assert.equal(sp.identity,row.shard_identity);assert.equal(sp.status,'COMPLETE');assert.equal(sp.progress_units,1);
 const l=original.label,s=l.search,v=s.visited;assert.ok(same(l.contract,manifest.contract));assert.equal(l.actor,input.state.currentPlayer);assert.equal(l.rulesVersion,'territory-v3');assert.equal(l.playerCount,2);
 assert.equal(s.complete,true);assert.equal(s.timedOut,false);assert.equal(s.incompleteReason,null);assert.equal(s.requiredDepth,4);assert.ok(s.completedDepth>=4);assert.ok(s.maxReachedPly>=s.completedDepth);assert.equal(s.candidateCap,null);assert.equal(s.includesPass,true);assert.equal(s.allRootScoresExact,true);
 assert.equal(s.rootActionsCompleted,l.moves.length);assert.equal(l.legalActionKeys.length,l.moves.length);assert.equal(new Set(l.legalActionKeys).size,l.moves.length);assert.ok(l.legalActionKeys.includes('PASS'));
 let keys=l.moves.map(x=>x.point===null?'PASS':x.point.join(','));assert.equal(new Set(keys).size,keys.length);assert.ok(keys.every(k=>l.legalActionKeys.includes(k)));assert.ok(l.moves.every(x=>x.value.length===9&&x.value.every(Number.isFinite)&&x.features.length===17&&x.features.every(Number.isFinite)&&x.features[16]===Number(x.point===null)));
 let best=l.moves.reduce((a,x)=>compare(x.value,a)>0?x.value:a,l.moves[0].value),w=l.moves.filter(x=>compare(x.value,best)===0).length;assert.ok(l.moves.every(x=>Math.abs(x.target-(compare(x.value,best)===0?1/w:0))<1e-12));
 assert.equal(v.scope,'visited-leaves-and-pruned-bounds');assert.ok(s.nodes>0&&s.nodes<=plan.limits.maxNodes);assert.ok(v.nonterminalLeaves+v.terminalLeaves>0);if(v.nonterminalLeaves){for(const p of l.survivingPlayers.filter(p=>p!==l.actor))assert.ok(v.nonterminalMinActions[p]>=2);assert.ok(v.twoRoundWitness);assert.equal(v.twoRoundWitness.actions[0].actor,l.actor);for(const p of l.survivingPlayers){assert.equal(v.twoRoundWitness.counts[p],v.twoRoundWitness.actions.filter(a=>a.actor===p).length);if(p!==l.actor)assert.ok(v.twoRoundWitness.counts[p]>=2);}}if(v.terminalLeaves){assert.ok(v.minTerminalPly>=1&&v.minTerminalPly<=s.maxReachedPly);for(const p of l.survivingPlayers)assert.ok(Number.isInteger(v.terminalMinActions[p])&&v.terminalMinActions[p]>=0);}
 allSizes.push(l.moves.length);allDepths.push(s.completedDepth);allNodes.push(s.nodes);allElapsed.push(s.elapsedMs);
 details.push({index:i,id:row.id,split:row.split,group:map.group,phase:map.phase,actor:map.actor,root_count:l.moves.length,completed_depth:s.completedDepth,max_reached_ply:s.maxReachedPly,nodes:s.nodes,search_ms:s.elapsedMs,terminal_leaves:v.terminalLeaves,nonterminal_leaves:v.nonterminalLeaves,original_sha256:row.sample_sha256,dataset_sha256:rec.sha256,receipt_sha256});
}
assert.deepEqual(tally,{QUALIFIED:40,NO_LABEL:25,SKIPPED_QUOTA:10});assert.deepEqual(met,{train:32,validation:8});assert.equal(progress.unprocessed_inputs,314);assert.equal(progress.attempted_inputs,65);
let range=a=>({min:Math.min(...a),max:Math.max(...a),mean:a.reduce((x,y)=>x+y,0)/a.length});
let splitGroup={};for(const x of details){splitGroup[x.group]??={};count(splitGroup[x.group],x.split);}
const hashes={};for(const p of ['preparation.json','launch-identity.json','supervisor-state.json','worker-1.launch.json','worker-1.exit.json','campaign-checkpoint.json','progress.json','plan.json','job.json','input.json','dataset/manifest.json'])hashes[p]=sha(await read(at(p)));
const result={schema:'night-data-independent-review-v1',status:'PASS_METADATA_AND_HASH_CHECKS',observed_utc:new Date().toISOString(),run_root:base,scope:'read-only metadata and hash checks; no teacher, search, model or training rerun',counts:tally,attempted:65,processed:75,unprocessed:314,total:389,qualified_splits:met,proof_methods:proofMethods,dimensions:dims,qualified_group_by_split:splitGroup,canonical_distinct_input_states:canonicalStates.size,source_files_checked:Object.keys(prep.source_hashes).length,identity_files_checked:Object.keys(launch.expected_identity_files).length,producer_source_files_checked:Object.keys(manifest.source_hashes).length,qualification_metadata:{root_count:range(allSizes),completed_depth:range(allDepths),nodes:range(allNodes),initial_search_ms:range(allElapsed)},no_label_metadata:{reason:'TIME_BUDGET',nodes:range(failNodes),elapsed_ms:range(failElapsed),max_reached_ply:range(failReached)},time:{preparation_start_epoch_ms:prep.start_epoch_ms,worker_start_epoch_ms:workerLaunch.started_epoch_ms,worker_finish_epoch_ms:workerExit.finished_epoch_ms,supervisor_update_epoch_ms:state.updated_epoch_ms,worker_wall_ms:workerExit.finished_epoch_ms-workerLaunch.started_epoch_ms,prep_to_worker_exit_ms:workerExit.finished_epoch_ms-prep.start_epoch_ms},processes:{supervisor_pid:state.supervisor_pid,host_pid:workerLaunch.host_pid,guardian_pid:workerLaunch.guardian_pid,worker_pid:workerLaunch.worker_pid},hashes,qualified_samples:details,limitations:['Metadata and sealed evidence checked; native search and action legality not independently recomputed.','Counts reflect ordered development positions and split quotas, not a random or representative sample.','Actual worker timings include search, producer verification, persistence and overhead; they are not pure search times.']};
result.processes.observed_at='2026-11-18T06:33:04+08:00';result.processes.pid_observation={'57492':'absent','48028':'reused: conhost started 2026-11-18T06:32:57+08:00 after worker exit','33872':'absent','54428':'absent'};result.processes.observation_limit='PID snapshot; prior host is distinguished from present conhost by image and later creation time; not a full descendant scan.';result.processed_ledger=ledger;
result.processes.observation_kind='archived_snapshot_not_new_query';
await writeFile(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,counts:result.counts,dimensions:result.dimensions,qualified_group_by_split:splitGroup,qualification_metadata:result.qualification_metadata,no_label_metadata:result.no_label_metadata,time:result.time,source_files_checked:result.source_files_checked}));
