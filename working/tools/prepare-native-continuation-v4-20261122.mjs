// Prepare a new continuation only. Does not start a model, worker, or supervisor.
import {createHash} from 'node:crypto';import{constants}from'node:fs';
import{readFile,writeFile,mkdir,copyFile,readdir,realpath}from'node:fs/promises';import{resolve,dirname}from'node:path';import{fileURLToPath}from'node:url';
import{nativeSelfplayLoopSourcePins}from'../../web/tools/run-native-selfplay-loop-v4.mjs';
import{validateNativeV3Authorization}from'../../web/tools/prepare-native-generation-v4.mjs';
import{prepareNativePolicyValueDataset}from'../../web/tools/prepare-native-policy-value-data-v1.mjs';
const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../..');
const master=resolve(repo,'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000'),old=resolve(master,'generalization-loop-v3'),root=resolve(master,'generalization-loop-v4-recovery'),fit=resolve(old,'g001/fit');
const sha=b=>createHash('sha256').update(b).digest('hex'),check=(v,m)=>{if(!v)throw Error(m);};
const read=async p=>readFile(p),json=async p=>JSON.parse(await read(p)),has=async p=>{try{await read(p);return true}catch(e){if(e.code==='ENOENT')return false;throw e}};
const unseal=x=>{const{integrity,...body}=x;check(integrity===sha(JSON.stringify(body)),'Evidence seal mismatch');return body;};
const unsealProgress=x=>{const{integrity,...body}=x;const ordered=Object.fromEntries(Object.keys(body).sort().map(k=>[k,body[k]]));check(integrity===sha(JSON.stringify(ordered)),'Fit progress seal mismatch');return body;};
const jbytes=x=>Buffer.from(JSON.stringify(x,null,2)+'\n');const put=async(p,b)=>writeFile(p,b,{flag:'wx'});
const cRaw=await read(resolve(old,'config.json')),c=JSON.parse(cRaw),cycleRaw=await read(resolve(old,'cycle-checkpoint.json')),cycle=unseal(JSON.parse(cycleRaw));
const outer=unseal(await json(resolve(old,'supervisor-state.json'))),inner=unseal(await json(resolve(fit,'supervisor-state.json'))),prog=unsealProgress(await json(resolve(fit,'progress.json')));
check(c.schema==='lifeline-native-selfplay-loop-v3'&&c.maxGenerations===2&&c.dataTemplates?.length===2&&c.dev?.openingsByGeneration?.length===2,'Old plan drift');
check(outer.status==='FATAL'&&inner.status==='FATAL'&&outer.worker_pid===null&&inner.worker_pid===null
 &&outer.worker_identity===cycle.identity&&cycle.phase==='fit'&&cycle.generation===1&&cycle.completed_generations===0,'Old task not at failed fit');
check(prog.stage==='prepare'&&prog.completed_updates===0&&prog.completed_samples===101&&prog.total_samples===101
 &&prog.total_updates===400&&prog.status==='YIELDED','Unexpected fit progress');
for(const n of ['native-pv-checkpoint.json','candidate.json','fit-receipt.json'])check(!await has(resolve(fit,n)),`Unexpected training evidence: ${n}`);
const indexRaw=await read(resolve(fit,'prepared-index.json')),index=JSON.parse(indexRaw),cpRaw=await read(resolve(fit,'prepare-checkpoint.json')),cp=unseal(JSON.parse(cpRaw));
check(index.schema==='lifeline-native-policy-value-prepared-index-v1'&&index.status==='PREPARED_NOT_TRAINED'
 &&index.records?.length===101&&cp.completed?.length===101&&cp.identity===index.identity&&index.identity===prog.identity
 &&JSON.stringify(cp.completed)===JSON.stringify(index.records),'Prepared index/checkpoint mismatch');
const replay=cycle.artifacts?.replay,dataset=cycle.artifacts?.dataset;
for(const key of ['replay','dataset']){const pin=cycle.artifact_commits[key];check(pin.path===cycle.artifacts[key]
 &&sha(await read(resolve(pin.path,'manifest.json')))===pin.sha256,`Old ${key} manifest changed`);}
check(index.manifest_sha256===cycle.artifact_commits.replay.sha256&&cycle.batches.length===2
 &&cycle.batches[1].sha256===cycle.artifact_commits.dataset.sha256,'Batch provenance mismatch');
const fc=await json(resolve(fit,'config.json'));check(fc.datasetRoot===replay&&fc.manifestSha256===index.manifest_sha256
 &&fc.parentCandidateSha256===c.best.sha256&&fc.fit.totalUpdates===400&&fc.fit.absoluteDeadlineEpochMs===1795365000000,'Old fit config mismatch');
const win=await read(c.windowPath),auth=await read(c.authorizationPath);validateNativeV3Authorization({windowRaw:win,authorizationRaw:auth,windowSha256:c.windowSha256,
 authorizationSha256:c.authorizationSha256,start:1795329000000,deadline:1795365000000});
const names=await readdir(resolve(fit,'prepared'));check(names.length===101,'Unexpected prepared file count');
const files=[];for(let i=0;i<101;i++){const row=index.records[i],name=String(i).padStart(8,'0')+'.json';check(names.includes(name)&&row.path===`prepared/${name}`&&row.index===i,'Unexpected record sequence');
 const raw=await read(resolve(fit,'prepared',name)),p=JSON.parse(raw);check(sha(raw)===row.sha256&&p.identity===index.identity&&p.index===i&&p.id===row.id,'Prepared bytes mismatch');files.push({name,sha256:sha(raw)});}
check((await realpath(master)).toLowerCase()===master.toLowerCase(),'Redirected master');
const config={...c,schema:'lifeline-native-selfplay-loop-v4',runRoot:root,initialBatches:cycle.batches};
config.source_pins=await nativeSelfplayLoopSourcePins(config);
// Exclusive new root; source records and old FATAL directories remain untouched.
await mkdir(root);await mkdir(resolve(root,'g001'));await mkdir(resolve(root,'g001/fit'));await mkdir(resolve(root,'g001/fit/prepared'));
for(const f of files){const source=resolve(fit,'prepared',f.name),dest=resolve(root,'g001/fit/prepared',f.name);await copyFile(source,dest,constants.COPYFILE_EXCL);check(sha(await read(dest))===f.sha256&&sha(await read(source))===f.sha256,'Record changed while copying');}
for(const [n,raw] of [['prepared-index.json',indexRaw],['prepare-checkpoint.json',cpRaw]]){await put(resolve(root,'g001/fit',n),raw);check(sha(await read(resolve(fit,n)))===sha(raw),'Old prep evidence changed');}
const checked=await prepareNativePolicyValueDataset({datasetRoot:fc.datasetRoot,manifestPath:fc.manifestPath,expectedManifestSha256:fc.manifestSha256,runRoot:resolve(root,'g001/fit'),resume:true,deadlineEpochMs:1795365000000,maxNewUnits:0});
check(checked.status==='PREPARED_NOT_TRAINED'&&checked.newRecords===0&&checked.completedRecords===101&&checked.identity===index.identity
 &&checked.indexSha256===sha(indexRaw),'Copied prefix failed independent revalidation');
const receipt={schema:'native-loop-v4-recovery-receipt-v1',status:'REVALIDATED_PREPARED_NOT_TRAINED',generation:1,phase:'fit',max_generations:2,completed_updates:0,
 best:c.best,batches:cycle.batches,artifacts:cycle.artifacts,artifact_commits:cycle.artifact_commits,old_cycle_path:resolve(old,'cycle-checkpoint.json'),old_cycle_sha256:sha(cycleRaw),
 old_fit_root:fit,new_fit_root:resolve(root,'g001/fit'),old_loop_config_sha256:sha(cRaw),prepared_identity:index.identity,prepared_index_sha256:sha(indexRaw),
 prepare_checkpoint_sha256:sha(cpRaw),prepared_records:files,window_sha256:c.windowSha256,deadline_epoch_ms:1795365000000,
 revalidation:{status:checked.status,new_records:checked.newRecords,completed_records:checked.completedRecords,index_sha256:checked.indexSha256,identity:checked.identity},
 limitation:'Prepared prefix was revalidated without computing new records; no training has occurred. Controller --resume repeats the identity checks before GPU updates.'};
const receiptRaw=jbytes(receipt),receiptPath=resolve(root,'recovery-receipt.json');await put(receiptPath,receiptRaw);
config.recovery={receipt_path:receiptPath,receipt_sha256:sha(receiptRaw),v8_config_paths:[resolve(old,'g001/data/config.json')]};const configPath=resolve(root,'config.json'),configRaw=jbytes(config);await put(configPath,configRaw);
const loop=resolve(repo,'web/tools/run-native-selfplay-loop-v4.mjs'),entry=resolve(repo,'web/tools/supervise-ai-experiment-20261122.mjs');
const loginGuard=resolve(repo,'working/tools/resume-native-generalization-login-v4-20261122.ps1');
await read(loginGuard);
const identity=[self,loop,entry,loginGuard,configPath,receiptPath,c.windowPath,c.authorizationPath,...Object.keys(config.source_pins),...cycle.batches.map(b=>b.manifestPath),resolve(replay,'manifest.json')];
const job={schema:'lifeline-supervised-job-v1',run_root:root,cwd:repo,command:[process.execPath,loop,'--config',configPath,'--config-sha256',sha(configRaw)],identity_files:[...new Set(identity)].sort(),
 max_wall_seconds:36000,worker_wall_seconds:36000,absolute_deadline_epoch_ms:1795365000000,max_restarts:2,max_no_progress_exits:2,poll_ms:1000,stop_grace_seconds:5};
const jobRaw=jbytes(job),jobPath=resolve(root,'job.json');await put(jobPath,jobRaw);
console.log(JSON.stringify({status:'PREPARED_NOT_STARTED',root,receipt_sha256:sha(receiptRaw),config_sha256:sha(configRaw),job_sha256:sha(jobRaw),
 prepared_records:files.length,completed_updates:0,deadline_epoch_ms:1795365000000,start_command:[process.execPath,entry,'--job',jobPath,'--detach']}));
