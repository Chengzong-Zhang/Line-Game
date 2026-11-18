// Read-only continuation evidence audit. No teacher, inference, or training imports.
import { readFile, writeFile, realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isAbsolute, resolve, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

assert.equal(process.argv.length, 4, 'Usage: node verify-continuation-data-evidence.mjs ABS_DATA_RUN ABS_NEW_OUTPUT_JSON');
assert.ok(isAbsolute(process.argv[2]) && isAbsolute(process.argv[3]), 'Both paths must be absolute');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..', '..');
const expectedRun = resolve(root, 'working/tmp/high-level-ai-20261117/continuation-standard-g11-20261118-data-v1');
const base = await realpath(process.argv[2]), output = resolve(process.argv[3]);
const norm = p => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
assert.equal(norm(base), norm(await realpath(expectedRun)), 'Wrong continuation campaign');
assert.ok(!norm(output).startsWith(`${norm(base)}${sep}`) && norm(output)!==norm(base), 'Output must be outside the campaign');
const realOutputDir = await realpath(dirname(output));
assert.ok(!norm(realOutputDir).startsWith(`${norm(base)}${sep}`) && norm(realOutputDir)!==norm(base), 'Output directory resolves inside campaign');
const sha = x => createHash('sha256').update(x).digest('hex');
const digest = x => sha(JSON.stringify(x));
const read = p => readFile(p), at = p => resolve(base, p), json = async p => JSON.parse(await read(p));
const same = (a, b) => assert.deepEqual(a, b);
const canonical = x => Array.isArray(x) ? x.map(canonical) : x && typeof x === 'object'
  ? Object.fromEntries(Object.keys(x).sort().map(k => [k, canonical(x[k])])) : x;
const unseal = x => { const { integrity, ...body } = x; assert.equal(integrity, digest(body), 'Evidence seal mismatch'); return body; };
const count = (o, k) => { o[String(k)] = (o[String(k)] ?? 0) + 1; };
const hashFile = async p => sha(await read(p));
const six = i => String(i).padStart(6, '0');
const [prepRaw, readyRaw, launchRaw, importRaw, planRaw, jobRaw, inputRaw, cpRaw, progressRaw, stateRaw] =
  await Promise.all(['preparation.json','frozen-ready.json','launch-identity.json','parent-import.json','plan.json','job.json',
    'input.json','campaign-checkpoint.json','progress.json','supervisor-state.json'].map(p => read(at(p))));
const prep = unseal(JSON.parse(prepRaw)), ready = JSON.parse(readyRaw), launch = unseal(JSON.parse(launchRaw));
const imported = unseal(JSON.parse(importRaw)), plan = JSON.parse(planRaw), job = JSON.parse(jobRaw), input = JSON.parse(inputRaw);
const cp = unseal(JSON.parse(cpRaw)), progress = JSON.parse(progressRaw), supervisor = unseal(JSON.parse(stateRaw));
assert.equal(prep.schema, 'lifeline-defensive-continuation-preparation-v1');
assert.equal(ready.schema, 'lifeline-defensive-continuation-ready-v1');
assert.equal(launch.schema, 'lifeline-defensive-continuation-launch-v1');
assert.equal(imported.schema, 'lifeline-continuation-parent-import-v1');
assert.equal(cp.schema, 'lifeline-defensive-campaign-checkpoint-v1');
for (const [key, raw] of [['input',inputRaw],['parent_import',importRaw],['plan',planRaw],['job',jobRaw]]) {
  assert.equal(prep[`${key}_sha256`], sha(raw), key); assert.equal(ready[`${key}_sha256`], sha(raw), key);
}
assert.equal(ready.preparation_sha256, sha(prepRaw)); assert.equal(launch.raw_job_sha256, sha(jobRaw));
assert.equal(supervisor.schema, 'lifeline-supervisor-state-v1');
assert.equal(supervisor.identity, launch.expected_supervisor_identity);
assert.equal(supervisor.worker_identity, cp.identity); assert.equal(progress.identity, cp.identity);
const completed = supervisor.status === 'COMPLETE' && progress.status === 'COMPLETE';
assert.ok(completed || (['STOPPED','PAUSED','BUDGET_EXHAUSTED','INTERRUPTED','RETRY_EXHAUSTED','FATAL'].includes(supervisor.status)
  && ['STOPPED','PAUSED','FAILED','FATAL'].includes(progress.status)), 'Both supervisor and progress must be terminal; do not inspect a live run');
assert.equal(plan.schema, 'lifeline-defensive-campaign-plan-v1'); assert.equal(plan.scope, 'g11-duel-v3');
assert.equal(job.schema, 'lifeline-supervised-job-v1'); assert.equal(norm(job.cwd), norm(root)); assert.equal(norm(job.run_root), norm(base));
same(job.command.map(norm), [process.execPath,resolve(root,'web/tools/defensive-data-campaign-v1.mjs'),'--plan',at('plan.json'),'--run-root',base].map(norm));
assert.equal(norm(plan.input), norm(at('input.json'))); assert.equal(norm(plan.supervisor_job), norm(at('job.json')));
same(plan.targets, {train:96, validation:24}); same(prep.targets, plan.targets);
same(plan.limits, {maxNodes:1000000,timeMs:30000,maxVerificationNodes:1000000,verificationTimeMs:45000});
assert.equal(prep.start_epoch_ms, 1794952388343); assert.equal(prep.deadline_epoch_ms, 1794966600000);
assert.equal(plan.deadline_epoch_ms, prep.deadline_epoch_ms); assert.equal(job.absolute_deadline_epoch_ms, prep.deadline_epoch_ms);
assert.equal(prep.total_deadline_epoch_ms, prep.start_epoch_ms + 8*3600000);
assert.equal(prep.adopted, 40); assert.equal(prep.eligible_new, 324); assert.equal(input.length, 364);
const protocol = resolve(root, 'working/docs/verification/high-level-ai-20261117/CONTINUATION-STANDARD-G11-PROTOCOL-v1-20261118.md');
assert.ok(prep.source_hashes[protocol], 'Protocol must be frozen');
for (const [path, expected] of Object.entries(prep.source_hashes)) assert.equal(await hashFile(path), expected, `Frozen source ${path}`);
for (const [path, expected] of Object.entries(launch.expected_identity_files)) assert.equal(await hashFile(path), expected, `Identity ${path}`);
assert.equal(digest({raw_job_sha256:sha(jobRaw),identity_files:launch.expected_identity_files}), launch.expected_supervisor_identity);
for (const p of [at('input.json'),at('plan.json'),at('parent-import.json'),at('frozen-ready.json'),protocol])
  assert.ok(Object.keys(launch.expected_identity_files).some(k => norm(k) === norm(p)), `Unbound identity file ${p}`);
const workerEvents = [];
for (let i=1; i<=supervisor.attempts; i++) {
  const start = await json(at(`worker-${i}.launch.json`)), end = await json(at(`worker-${i}.exit.json`));
  assert.equal(start.identity, supervisor.identity); assert.equal(end.identity, supervisor.identity);
  assert.equal(start.attempt, i); assert.equal(end.attempt, i); assert.equal(start.worker_pid, end.worker_pid);
  assert.ok(Number.isFinite(start.started_epoch_ms) && Number.isFinite(end.finished_epoch_ms) && end.finished_epoch_ms >= start.started_epoch_ms);
  workerEvents.push({attempt:i,started_epoch_ms:start.started_epoch_ms,finished_epoch_ms:end.finished_epoch_ms,exit_code:end.exit_code,cancelled:end.cancelled});
}
assert.ok(workerEvents.length > 0); if (completed) { assert.equal(workerEvents.at(-1).exit_code, 0); assert.equal(workerEvents.at(-1).cancelled, null); }
const parent = resolve(prep.parent); assert.equal(norm(imported.parent), norm(parent));
assert.equal(norm(parent), norm(resolve(root, 'working/tmp/high-level-ai-20261117/night-standard-g11-20261118-v2')));
const oldCpRaw = await read(resolve(parent,'campaign-checkpoint.json')), oldCp = unseal(JSON.parse(oldCpRaw));
const oldManifestRaw = await read(resolve(parent,'dataset/manifest.json')), oldManifest = JSON.parse(oldManifestRaw);
const oldPrep = unseal(await json(resolve(parent,'preparation.json'))), oldInput = await json(resolve(parent,'input.json'));
const oldProgress = await json(resolve(parent,'progress.json')), oldSupervisor = unseal(await json(resolve(parent,'supervisor-state.json')));
assert.equal(sha(oldCpRaw), imported.parent_checkpoint_sha256); assert.equal(sha(oldManifestRaw), imported.parent_manifest_sha256);
assert.equal(oldSupervisor.status, 'COMPLETE'); assert.equal(oldProgress.status, 'COMPLETE');
assert.equal(oldProgress.identity, oldCp.identity); assert.equal(oldSupervisor.worker_identity, oldCp.identity);
assert.equal(oldCp.dataset.manifest_sha256, sha(oldManifestRaw)); assert.equal(oldManifest.identity, oldCp.dataset.identity);
assert.equal(oldManifest.samples.length, 40); assert.equal(imported.adopted.length, 40); assert.equal(imported.new_candidates.length, 324);
const seen = new Set(), oldIndexes = new Set(), metadata = [];
for (let i=0;i<input.length;i++) {
  const row=input[i], mapping = i<40 ? imported.adopted[i] : imported.new_candidates[i-40];
  assert.equal(mapping.index,i); assert.equal(mapping.id,row.id); assert.equal(mapping.split,row.split);
  assert.ok(Number.isInteger(mapping.old_index) && mapping.old_index>=0 && mapping.old_index<oldInput.length && !oldIndexes.has(mapping.old_index));
  oldIndexes.add(mapping.old_index); same(row,oldInput[mapping.old_index]);
  const meta=oldPrep.mapping[mapping.old_index]; assert.equal(meta.index,mapping.old_index); assert.equal(meta.id,row.id);
  assert.equal(meta.split,row.split); assert.equal(meta.actor,row.state.currentPlayer); assert.equal(meta.state_sha256,digest(row.state));
  assert.equal(meta.canonical_state_sha256,digest(canonical(row.state))); assert.ok(!seen.has(meta.canonical_state_sha256)); seen.add(meta.canonical_state_sha256);
  if(i>=40) {
    for(const key of ['group','phase','actor']) assert.equal(mapping[key],meta[key]);
    const prior=oldCp.outcomes[mapping.old_index];
    if(mapping.reason==='prior_quota_skip') assert.equal(prior?.kind,'SKIPPED_QUOTA');
    else { assert.equal(mapping.reason,'unprocessed'); assert.equal(prior,undefined); }
  }
  const s=row.state;
  assert.equal(s.gridSize,11); assert.equal(s.playerCount,2); assert.equal(s.boardShape,'triangle'); assert.equal(s.rulesVersion,'territory-v3');
  assert.equal(s.protectionRule,'duel-first-unprotected-v1'); assert.equal(s.rootMode,'classic'); assert.equal(s.gameOver,false);
  assert.ok(['BLACK','WHITE'].includes(s.currentPlayer)); assert.ok(Array.isArray(s.gridEntries)&&s.gridEntries.length===66);
  assert.equal(new Set(s.gridEntries.map(x=>x[0])).size,66); assert.ok(Array.isArray(s.historyHashes)&&s.historyHashes.length>0);
  assert.ok(s.initialRoots && s.roots && s.edges && Array.isArray(s.activePlayers) && Array.isArray(s.resignedPlayers));
  assert.ok(Number.isInteger(s.consecutiveSkips)&&s.consecutiveSkips>=0 && Number.isInteger(s.positionRevision) && Number.isInteger(s.turnCount));
  metadata.push(meta);
}
const names = id => ['input.json','manifest.json','checkpoint.json','progress.json',`samples/${id}.json`];
for(let i=0;i<40;i++) {
  const m=imported.adopted[i], old=oldCp.outcomes[m.old_index], fresh=cp.outcomes[i];
  assert.equal(old.kind,'QUALIFIED'); assert.equal(old.id,m.id); assert.equal(old.split,m.split); assert.equal(old.receipt_sha256,m.parent_receipt_sha256);
  const raw=await read(resolve(parent,`receipts/${six(m.old_index)}.json`)), {receipt_sha256,...rec}=old;
  assert.equal(sha(raw),receipt_sha256); same(unseal(JSON.parse(raw)),rec);
  assert.equal(fresh?.kind,'QUALIFIED'); assert.equal(fresh.id,m.id); assert.equal(fresh.shard_identity,m.shard_identity);
  assert.equal(fresh.attempt_history?.[0]?.outcome,'RECOVERED_SAMPLE'); assert.equal(old.shard_identity,m.shard_identity);
  assert.equal(fresh.sample_sha256,old.sample_sha256); assert.equal(fresh.shard_input_sha256,old.shard_input_sha256); same(fresh.qualification,old.qualification);
  same(Object.keys(m.file_hashes),names(m.id));
  for(const name of names(m.id)) {
    const original=await read(resolve(parent,'shards',six(m.old_index),name)), copy=await read(at(`shards/${six(i)}/${name}`));
    assert.equal(sha(original),m.file_hashes[name]); assert.ok(original.equals(copy),`Adopted bytes ${i}/${name}`);
  }
}
assert.ok(Array.isArray(cp.outcomes) && cp.outcomes.length<=input.length);
if(completed) assert.equal(cp.active,null);
else if(cp.active) { assert.equal(cp.active.index,cp.outcomes.length); assert.equal(cp.active.history.length,cp.active.starts); }
const tally={QUALIFIED:0,NO_LABEL:0,VERIFY_BUDGET_UNKNOWN:0,SKIPPED_QUOTA:0}, splits={train:0,validation:0};
const strata={}, pass={old:{positive:0,zero:0},new:{positive:0,zero:0}}, skips={old:{},new:{}}, searchTimes={old:[],new:[]}, qualified=[];
const teacherInformation={old:{},new:{}};
const qualifiedDistributions={old:{},new:{}};
const addStrata=(cohort,stage,meta,kind) => { for(const [k,v] of Object.entries({group:meta.group,opening:meta.group.split('-')[0],phase:meta.phase,actor:meta.actor,split:meta.split})) {
  strata[cohort] ??= {}; strata[cohort][stage] ??= {}; strata[cohort][stage][k] ??= {}; strata[cohort][stage][k][v] ??= {}; count(strata[cohort][stage][k][v],kind);
} };
for(let i=0;i<input.length;i++) addStrata(i<40?'old':'new','candidates',metadata[i],i<cp.outcomes.length?cp.outcomes[i].kind:'UNPROCESSED');
for(const [i,row] of cp.outcomes.entries()) {
  const source=input[i], meta=metadata[i], cohort=i<40?'old':'new', shard=at(`shards/${six(i)}`);
  assert.equal(row.index,i); assert.equal(row.id,source.id); assert.equal(row.split,source.split); assert.equal(row.source_sha256,digest(source.state));
  assert.equal(row.campaign_identity,cp.identity); assert.ok(Object.hasOwn(tally,row.kind)); tally[row.kind]++;
  assert.equal(row.attempts,row.attempt_history.length); const raw=await read(at(`receipts/${six(i)}.json`));
  const {receipt_sha256,...body}=row; assert.equal(sha(raw),receipt_sha256); same(unseal(JSON.parse(raw)),body);
  if(row.kind==='SKIPPED_QUOTA') { assert.equal(row.attempts,0); assert.ok(splits[row.split]>=plan.targets[row.split]); assert.equal(row.reason,'SPLIT_TARGET_REACHED'); continue; }
  assert.ok(row.attempts>=1); const shardInput=await read(resolve(shard,'input.json')); assert.equal(sha(shardInput),row.shard_input_sha256); same(JSON.parse(shardInput),[source]);
  if(row.kind==='NO_LABEL') {
    for(const [key,file] of [['incomplete_sha256','incomplete-search.json'],['checkpoint_sha256','checkpoint.json'],['progress_sha256','progress.json']]) assert.equal(await hashFile(resolve(shard,file)),row[key]);
    const incomplete=await json(resolve(shard,'incomplete-search.json')), state=unseal(await json(resolve(shard,'checkpoint.json'))), p=await json(resolve(shard,'progress.json'));
    assert.equal(incomplete.identity,row.shard_identity); assert.equal(incomplete.sampleId,row.id); assert.equal(incomplete.label,null);
    assert.equal(incomplete.search.complete,false); assert.equal(incomplete.search.completedDepth,0); assert.equal(incomplete.search.incompleteReason,row.reason);
    assert.equal(state.identity,row.shard_identity); assert.equal(state.units,0); same(state.completed,[]); assert.equal(p.identity,row.shard_identity); assert.equal(p.progress_units,0); continue;
  }
  if(row.kind==='VERIFY_BUDGET_UNKNOWN') {
    assert.equal(row.reason,'VERIFICATION_BUDGET_UNKNOWN');
    for(const [key,file] of [['sample_sha256',`samples/${row.id}.json`],['progress_sha256','progress.json'],['checkpoint_sha256','checkpoint.json'],['manifest_sha256','manifest.json']]) {
      if(Object.hasOwn(row,key) && row[key]!==null) assert.equal(await hashFile(resolve(shard,file)),row[key]);
      else if(Object.hasOwn(row,key)) await assert.rejects(read(resolve(shard,file)),{code:'ENOENT'});
    } continue;
  }
  splits[row.split]++; const sampleRaw=await read(resolve(shard,`samples/${row.id}.json`)); assert.equal(sha(sampleRaw),row.sample_sha256);
  const sample=unseal(JSON.parse(sampleRaw)), label=sample.label, search=label.search;
  assert.equal(sample.identity,row.shard_identity); assert.equal(sample.sourceStateHash,row.source_sha256); same(sample.sourceState,source.state);
  assert.equal(label.actor,source.state.currentPlayer); assert.equal(label.rulesVersion,'territory-v3'); assert.equal(label.playerCount,2);
  assert.equal(search.complete,true); assert.equal(search.timedOut,false); assert.equal(search.incompleteReason,null); assert.equal(search.requiredDepth,4);
  assert.ok(search.requestedDepth>=search.requiredDepth && search.completedDepth>=3 && search.maxReachedPly>=3
    && search.completedDepth===Math.min(search.requestedDepth,search.maxReachedPly) && search.nodes>0 && search.nodes<=plan.limits.maxNodes);
  assert.equal(search.includesPass,true); assert.equal(search.allRootScoresExact,true); assert.equal(search.candidateCap,null);
  assert.equal(search.rootActionsCompleted,label.moves.length); assert.equal(label.legalActionKeys.length,label.moves.length);
  assert.equal(new Set(label.legalActionKeys).size,label.moves.length); assert.ok(label.legalActionKeys.includes('PASS'));
  const keys=label.moves.map(x=>x.point===null?'PASS':x.point.join(',')); assert.equal(new Set(keys).size,keys.length);
  assert.ok(keys.every(k=>label.legalActionKeys.includes(k))); assert.ok(label.moves.every(x=>x.value.length===9 && x.value.every(Number.isFinite) && x.features.length===17 && x.features.every(Number.isFinite) && x.features[16]===Number(x.point===null)));
  const compare=(a,b)=>{for(let j=0;j<a.length;j++) if(a[j]!==b[j]) return a[j]-b[j];return 0;};
  const best=label.moves.reduce((a,x)=>compare(x.value,a)>0?x.value:a,label.moves[0].value), winners=label.moves.filter(x=>compare(x.value,best)===0).length;
  assert.ok(label.moves.every(x=>Math.abs(x.target-(compare(x.value,best)===0?1/winners:0))<1e-12));
  assert.ok([-1,0,1].includes(best[0]));
  const info=teacherInformation[cohort][row.split] ??= {count:0,best_first_dimension:{},all_roots_equal:0,different_first_dimension_roots:0,best_root_counts:{},target_entropy_sum:0,target_entropy_min_nats:null,target_entropy_max_nats:null,pass_positive_tied_all_roots:0};
  info.count++; count(info.best_first_dimension,best[0]); count(info.best_root_counts,winners);
  if(winners===label.moves.length) info.all_roots_equal++;
  if(new Set(label.moves.map(x=>x.value[0])).size>1) info.different_first_dimension_roots++;
  const entropy=label.moves.reduce((n,x)=>n+(x.target>0?-x.target*Math.log(x.target):0),0);
  info.target_entropy_sum+=entropy; info.target_entropy_min_nats=info.target_entropy_min_nats===null?entropy:Math.min(info.target_entropy_min_nats,entropy);
  info.target_entropy_max_nats=info.target_entropy_max_nats===null?entropy:Math.max(info.target_entropy_max_nats,entropy);
  if(winners===label.moves.length && label.moves.some(x=>x.point===null && x.target>0)) info.pass_positive_tied_all_roots++;
  const visit=search.visited; assert.equal(visit.scope,'visited-leaves-and-pruned-bounds'); assert.ok(visit.nonterminalLeaves+visit.terminalLeaves>0);
  if(visit.nonterminalLeaves) { for(const p of label.survivingPlayers.filter(p=>p!==label.actor)) assert.ok(visit.nonterminalMinActions[p]>=2); assert.ok(visit.twoRoundWitness); assert.equal(visit.twoRoundWitness.actions[0].actor,label.actor); for(const p of label.survivingPlayers) { assert.equal(visit.twoRoundWitness.counts[p],visit.twoRoundWitness.actions.filter(a=>a.actor===p).length); if(p!==label.actor) assert.ok(visit.twoRoundWitness.counts[p]>=2); } }
  if(visit.terminalLeaves) { assert.ok(visit.minTerminalPly>=1 && visit.minTerminalPly<=search.maxReachedPly); for(const p of label.survivingPlayers) assert.ok(Number.isInteger(visit.terminalMinActions[p])&&visit.terminalMinActions[p]>=0); }
  if(row.qualification.method==='frozen_producer_completed_source_bound_check') {
    for(const [key,file] of [['manifest_sha256','manifest.json'],['checkpoint_sha256','checkpoint.json'],['progress_sha256','progress.json']]) assert.equal(await hashFile(resolve(shard,file)),row.qualification[key]);
    const m=await json(resolve(shard,'manifest.json')), c=unseal(await json(resolve(shard,'checkpoint.json'))), p=await json(resolve(shard,'progress.json'));
    assert.equal(row.qualification.producer_progress,'COMPLETE'); assert.equal(m.identity,row.shard_identity); assert.equal(m.input_sha256,row.shard_input_sha256);
    assert.equal(m.samples.length,1); assert.equal(m.samples[0].id,row.id); assert.equal(m.samples[0].split,row.split); assert.equal(m.samples[0].sha256,row.sample_sha256);
    for(const [path,h] of Object.entries(m.source_hashes)) assert.equal(await hashFile(resolve(root,path)),h);
    assert.equal(m.identity,digest({source_hashes:m.source_hashes,input_sha256:row.shard_input_sha256,settings:{maxNodes:plan.limits.maxNodes,timeMs:plan.limits.timeMs},contract:m.contract}));
    same(label.contract,m.contract);
    assert.equal(c.identity,row.shard_identity); assert.equal(c.units,1); assert.equal(c.completed.length,1); assert.equal(c.completed[0].id,row.id); assert.equal(c.completed[0].sha256,row.sample_sha256);
    assert.equal(p.identity,row.shard_identity); assert.equal(p.status,'COMPLETE'); assert.equal(p.progress_units,1); assert.equal(p.completed_samples,1); assert.equal(p.total_samples,1);
  } else { assert.equal(row.qualification.method,'source_bound_replay_for_unindexed_sample'); assert.ok(i>=40); }
  const passMove=label.moves.find(x=>x.point===null); count(pass[cohort],passMove.target>0?'positive':'zero'); count(skips[cohort],source.state.consecutiveSkips);
  const distribution=qualifiedDistributions[cohort][row.split] ??= {count:0,pass_target:{},consecutive_skips:{}};
  distribution.count++; count(distribution.pass_target,passMove.target); count(distribution.consecutive_skips,source.state.consecutiveSkips);
  assert.ok(Number.isFinite(search.elapsedMs) && search.elapsedMs>=0); searchTimes[cohort].push(search.elapsedMs); qualified.push({row,sample,meta});
}
same(progress.outcome_counts,tally); same(progress.qualified_samples,splits); assert.equal(progress.progress_units,cp.outcomes.length);
assert.equal(progress.processed_inputs,cp.outcomes.length); assert.equal(progress.total_inputs,input.length);
assert.equal(progress.unprocessed_inputs,input.length-cp.outcomes.length); assert.equal(progress.skipped_quota,tally.SKIPPED_QUOTA);
assert.equal(progress.attempted_inputs,cp.outcomes.length-tally.SKIPPED_QUOTA);
assert.equal(progress.attempt_starts,cp.outcomes.reduce((n,r)=>n+r.attempts,0)+(cp.active?.starts??0));
if(completed) {
  same(splits,{train:96,validation:24}); assert.equal(qualified.length,120); assert.equal(progress.campaign_outcome,'TARGET_MET_DATASET_READY_NOT_TRAINED');
  const manifestRaw=await read(at('dataset/manifest.json')), manifest=JSON.parse(manifestRaw);
  assert.equal(cp.dataset.count,120); assert.equal(cp.dataset.manifest_sha256,sha(manifestRaw)); assert.equal(cp.dataset.identity,manifest.identity);
  assert.equal(manifest.schema,'lifeline-defensive-training-dataset-v1'); assert.equal(manifest.status,'COMPLETE_DATA_NOT_TRAINED');
  assert.equal(manifest.input_sha256,sha(inputRaw)); assert.equal(manifest.campaign_provenance.campaign_identity,cp.identity);
  assert.equal(manifest.samples.length,120); assert.equal(manifest.campaign_provenance.lineage.length,120);
  assert.equal(manifest.identity,digest({schema:'lifeline-defensive-campaign-dataset-v1',campaign_identity:cp.identity,selected:qualified.map(({row})=>({id:row.id,split:row.split,sample_sha256:row.sample_sha256}))}));
  for(const [path,h] of Object.entries(manifest.source_hashes)) assert.equal(await hashFile(resolve(root,path)),h);
  for(const [i,{row,sample}] of qualified.entries()) {
    const rec=manifest.samples[i], line=manifest.campaign_provenance.lineage[i]; assert.equal(rec.id,row.id); assert.equal(rec.split,row.split); assert.equal(rec.path,`samples/${row.id}.json`);
    assert.equal(line.id,row.id); assert.equal(line.source_sha256,row.source_sha256); assert.equal(line.shard_identity,row.shard_identity); assert.equal(line.shard_input_sha256,row.shard_input_sha256);
    assert.equal(line.original_sample_sha256,row.sample_sha256); assert.equal(line.output_sample_sha256,rec.sha256); same(line.qualification,row.qualification);
    const data=await read(at(`dataset/${rec.path}`)); assert.equal(sha(data),rec.sha256); same(unseal(JSON.parse(data)),{...sample,identity:manifest.identity}); same(sample.label.contract,manifest.contract);
    if(row.qualification.method==='frozen_producer_completed_source_bound_check') {
      const producer=await json(at(`shards/${six(row.index)}/manifest.json`)); same(producer.source_hashes,manifest.source_hashes); same(producer.contract,manifest.contract);
    }
  }
} else assert.notEqual(progress.campaign_outcome,'TARGET_MET_DATASET_READY_NOT_TRAINED');
const range=a=>a.length?{min:Math.min(...a),max:Math.max(...a),mean:a.reduce((x,y)=>x+y,0)/a.length,count:a.length}:null;
for(const cohorts of Object.values(teacherInformation)) for(const info of Object.values(cohorts)) {
  info.target_entropy_mean_nats=info.target_entropy_sum/info.count; delete info.target_entropy_sum;
}
const result={schema:'continuation-data-independent-review-v1',status:completed?'PASS_METADATA_AND_HASH_CHECKS':'PARTIAL_NO_FIT',observed_utc:new Date().toISOString(),run_root:base,
 scope:'Read-only evidence and metadata verification; no teacher, inference or training rerun. Output contains no full states or trajectories.',
 supervisor_status:supervisor.status,progress_status:progress.status,campaign_outcome:progress.campaign_outcome,counts:tally,
 denominator:{total_candidates:input.length,adopted_old:40,new_candidates:324,processed:cp.outcomes.length,unprocessed:input.length-cp.outcomes.length,attempted:progress.attempted_inputs,qualified:splits},
 dimensions:strata,qualified_pass_target:pass,qualified_consecutive_skips:skips,qualified_distributions_by_cohort_and_split:qualifiedDistributions,teacher_information_by_cohort_and_split:teacherInformation,original_search_elapsed_ms:{old:range(searchTimes.old),new:range(searchTimes.new)},
 times:{preparation_start_epoch_ms:prep.start_epoch_ms,deadline_epoch_ms:prep.deadline_epoch_ms,supervisor_updated_epoch_ms:supervisor.updated_epoch_ms,worker_attempts:workerEvents},
 hashes:{preparation:sha(prepRaw),ready:sha(readyRaw),launch:sha(launchRaw),parent_import:sha(importRaw),plan:sha(planRaw),job:sha(jobRaw),input:sha(inputRaw),checkpoint:sha(cpRaw),progress:sha(progressRaw),supervisor:sha(stateRaw),parent_checkpoint:sha(oldCpRaw),parent_manifest:sha(oldManifestRaw),protocol:prep.source_hashes[protocol],ordered_candidate_state_hashes:digest(input.map(x=>digest(x.state))),ordered_qualified_state_hashes:digest(qualified.map(x=>x.row.source_sha256))},
 frozen_source_hashes:prep.source_hashes,identity_file_count:Object.keys(launch.expected_identity_files).length,
 limitations:['Sealed source-bound producer metadata is checked without independently recomputing native legality or teacher search.','Selected ordered development positions and quotas are not a random or representative sample.','Old recovered samples are not new teacher searches; timing is the original recorded search elapsed time.','Positive PASS target means tied optimal under the recorded lexicographic values, not a favorable PASS; first dimension zero combines nonterminal and terminal draws.','Partial evidence does not authorize fitting or establish a completed dataset.']};
for(const [path,prior] of [['campaign-checkpoint.json',cpRaw],['progress.json',progressRaw],['supervisor-state.json',stateRaw]])
  assert.equal(await hashFile(at(path)),sha(prior),`Terminal evidence changed while auditing: ${path}`);
await writeFile(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:result.status,denominator:result.denominator,counts:result.counts,output}));
