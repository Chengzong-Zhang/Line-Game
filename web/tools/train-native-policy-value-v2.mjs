import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { open, readFile, realpath, rename, stat } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { isDeepStrictEqual as same } from 'node:util';
import { prepareNativePolicyValueDataset } from './prepare-native-policy-value-data-v1.mjs';
import { parsePythonCandidateEnvelope } from './python-candidate-envelope-v1.mjs';
import { createPinnedTrainedNativePolicyValueReference } from './native-policy-value-trained-inference-v1.mjs';
import { createPinnedNativePolicyValueReference } from './pinned-native-policy-value-reference-v1.mjs';

const self = fileURLToPath(import.meta.url), repo = resolve(dirname(self), '../..');
const check = (ok, message) => { if (!ok) throw new Error(message); };
const hex = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const norm = p => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
const inside = (p, base) => norm(p).startsWith(norm(base) + sep);
const scalarBytes = obj => Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(obj).sort().map(k=>[k,obj[k]]))));
async function optional(path) { try { return await readFile(path); } catch (e) { if (e.code==='ENOENT') return null; throw e; } }
async function atomic(path, obj) {
  const bytes = Buffer.from(JSON.stringify(obj)+'\n'), temp = `${path}.${randomUUID()}.tmp`;
  const file = await open(temp,'wx');
  try { await file.writeFile(bytes); await file.sync(); } finally { await file.close(); }
  await rename(temp,path);
}
async function controllerLease(runRoot) {
  const server=createServer(socket=>socket.destroy());
  // Distinct from the inner preparer/Python physical-run-root lease.
  const port=10000+parseInt(sha(norm(runRoot)+'|native-pv-controller').slice(0,8),16)%5000;
  await new Promise((yes,no)=>{server.once('error',no);server.listen({host:'127.0.0.1',port,exclusive:true},yes);});
  return server;
}
async function physical(path) {
  check(isAbsolute(path) && norm(await realpath(path))===norm(path) && (await stat(path)).isFile(), 'Expected physical absolute input file');
  return resolve(path);
}
// Weights-only migration keeps the fitted value head. The parent manifest
// supplies the rule domain absent from the compact fitted-candidate schema.
export async function inspectNativePolicyValueParentEvidence(candidatePath, expectedSha256, { size, testOnly }) {
  await physical(candidatePath);
  const raw = await readFile(candidatePath), body = parsePythonCandidateEnvelope(raw, expectedSha256).body;
  check(body.schema === 'lifeline-native-relation-policy-value-trained-v1'
    && body.status === 'FIT_PENDING_STRENGTH_VERIFICATION' && body.runtime_admitted === false
    && body.value_head_trained === true && body.size === size && body.config?.testOnly === testOnly,
  'Expected fitted parent in the configured scope');
  const folder = dirname(candidatePath), configPath = resolve(folder, 'config.json'), receiptPath = resolve(folder, 'fit-receipt.json');
  await physical(configPath); await physical(receiptPath);
  const configRaw = await readFile(configPath), config = JSON.parse(configRaw), receipt = JSON.parse(await readFile(receiptPath));
  check(receipt.schema === 'lifeline-native-policy-value-fit-receipt-v1' && receipt.status === 'FIT_COMPLETE_NOT_ADMITTED'
    && receipt.candidate_sha256 === expectedSha256 && receipt.identity === body.identity
    && receipt.config_sha256 === sha(configRaw) && receipt.manifest_sha256 === body.dataset_manifest_sha256
    && config.schema === 'lifeline-native-policy-value-fit-config-v1'
    && config.manifestSha256 === body.dataset_manifest_sha256 && same(config.fit, body.config), 'Parent fit evidence mismatch');
  await physical(config.manifestPath);
  const manifestRaw = await readFile(config.manifestPath), manifest = JSON.parse(manifestRaw);
  const domain = { playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3', rootMode: 'classic',
    rootRulesVersion: 'root-v1', protectionRule: 'duel-first-unprotected-v1', gridSize: size };
  check(sha(manifestRaw) === body.dataset_manifest_sha256 && manifest.schema === 'lifeline-native-policy-value-dataset-v1'
    && manifest.test_only === testOnly && same(manifest.domain, domain), 'Parent training domain mismatch');
  return { body, domain, files: [configPath, receiptPath, config.manifestPath] };
}
export async function nativePolicyValueFitSourceHashes(python) {
  const pending=[self], seen=new Set(), files=new Set();
  while(pending.length) {
    const path=resolve(pending.pop()); if(seen.has(path))continue; seen.add(path);
    check(inside(path,repo),'JavaScript dependency outside repository'); files.add(path);
    const text=await readFile(path,'utf8');
    check(!/\bimport\s*\((?!\s*["'])/.test(text),'Nonliteral imports are unsupported');
    const pattern=/\b(?:import|export)\s+(?:[^;"']*?\s+from\s*)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/gs;
    for(const match of text.matchAll(pattern)) {
      const name=match[1]??match[2]; if(name.startsWith('node:'))continue;
      check(name.startsWith('.'),'Unpinned external dependency');
      const url=new URL(name,pathToFileURL(path));url.search='';url.hash='';
      pending.push(fileURLToPath(url));
    }
    for(let folder=dirname(path); folder===repo||inside(folder,repo); folder=dirname(folder)) {
      const pkg=resolve(folder,'package.json');if(await optional(pkg))files.add(pkg);if(folder===repo)break;
    }
  }
  for(const p of ['web/tools/train_native_policy_value_v1.py','web/tools/train_native_policy_value_v2.py',
    'web/tools/native_pv_v8_evidence_v2.py','web/tools/native_policy_value_core_v1.py',
    'web/tools/train_defensive_neural_v1.py'])files.add(resolve(repo,p));
  files.add(python);files.add(process.execPath);
  const result={};
  for(const path of [...files].sort())result[inside(path,repo)?relative(repo,path).split(sep).join('/'):path]=sha(await readFile(path));
  return result;
}
async function verifySources(sources) {
  for(const [name,hash] of Object.entries(sources))
    check(sha(await readFile(isAbsolute(name)?name:resolve(repo,name)))===hash,`Source/runtime drift: ${name}`);
}
function validateConfig(config) {
  const keys=['schema','datasetRoot','manifestPath','manifestSha256','runRoot','parentCandidatePath',
    'parentCandidateSha256','pythonExecutable','fit',...(Object.hasOwn(config??{},'v8SourceConfigs')?['v8SourceConfigs']:[])];
  check(config && Object.keys(config).sort().join('|')===keys.sort().join('|')
    && config.schema==='lifeline-native-policy-value-fit-config-v1'
    && [config.datasetRoot,config.manifestPath,config.runRoot,config.parentCandidatePath,config.pythonExecutable].every(isAbsolute)
    && hex(config.manifestSha256)&&hex(config.parentCandidateSha256),'Invalid fit run config');
  const v8Configs=config.v8SourceConfigs??[];
  check(Array.isArray(v8Configs)&&v8Configs.length<=16&&v8Configs.every(x=>x&&Object.keys(x).sort().join('|')==='path|sha256'
    &&isAbsolute(x.path??'')&&hex(x.sha256))&&new Set(v8Configs.map(x=>x.sha256)).size===v8Configs.length,
    'Invalid V8 source config pins');
  const f=config.fit, fitKeys=['testOnly','size','mode','device','seed','batchSize','learningRate',
    'policyWeight','valueWeight','totalUpdates','absoluteDeadlineEpochMs'];
  check(f&&Object.keys(f).sort().join('|')===fitKeys.sort().join('|')&&typeof f.testOnly==='boolean'
    &&f.size===(f.testOnly?5:11)&&['head_only','joint'].includes(f.mode)&&['cpu','cuda'].includes(f.device)
    &&Number.isSafeInteger(f.seed)&&f.seed>=0&&f.seed<=2147483646
    &&Number.isSafeInteger(f.batchSize)&&f.batchSize>=1&&f.batchSize<=256
    &&Number.isFinite(f.learningRate)&&f.learningRate>0&&f.learningRate<=1
    &&Number.isFinite(f.policyWeight)&&f.policyWeight>=0&&Number.isFinite(f.valueWeight)&&f.valueWeight>0
    &&Number.isSafeInteger(f.totalUpdates)&&f.totalUpdates>0
    &&Number.isSafeInteger(f.absoluteDeadlineEpochMs)&&f.absoluteDeadlineEpochMs>0,'Invalid immutable fit parameters');
}
async function progress(path) {
  const raw=await optional(path);if(!raw)return null;
  const {integrity,...body}=JSON.parse(raw);
  check(integrity===sha(scalarBytes(body)),'Controller progress integrity mismatch');return body;
}
async function mirrorPreparation(runRoot, prepared, totalUpdates) {
  const path=resolve(runRoot,'progress.json'), old=await progress(path);
  if(old?.stage==='train') {
    check(old.identity===prepared.identity&&prepared.completedRecords===prepared.totalRecords
      &&old.total_samples===prepared.totalRecords,'Preparation/training progress disagreement');
    return;
  }
  const status=['PAUSED','STOPPED'].includes(prepared.status)?prepared.status:'YIELDED';
  const body={schema:'lifeline-native-policy-value-progress-v1',identity:prepared.identity,stage:'prepare',status,
    progress_units:prepared.completedRecords,completed_samples:prepared.completedRecords,total_samples:prepared.totalRecords,
    completed_updates:0,total_updates:totalUpdates};
  check(!old||(old.identity===body.identity&&old.progress_units<=body.progress_units
    &&old.total_updates===totalUpdates),'Preparation mirror would drift or regress');
  await atomic(path,{...body,integrity:sha(scalarBytes(body))});
}
async function pythonWorker(executable, request) {
  const child=spawn(executable,[resolve(repo,'web/tools/train_native_policy_value_v2.py')],
    {cwd:repo,windowsHide:true,stdio:['pipe','pipe','pipe']});
  let stdout='',stderr='',overflow=false;
  for(const [stream,field] of [[child.stdout,'out'],[child.stderr,'err']])stream.on('data',data=>{
    if(field==='out')stdout+=data.toString('utf8');else stderr+=data.toString('utf8');
    if(stdout.length+stderr.length>1048576){overflow=true;child.kill();}
  });
  child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify(request));
  const result=await new Promise((yes,no)=>{child.once('error',no);child.once('close',(code,signal)=>yes({code,signal}));});
  check(!overflow,'Python output exceeded bounded receipt size');
  return {...result,stdout,stderr};
}
async function cachedPreparedEvidence(config, expectedIndexHash) {
  const runRoot=resolve(config.runRoot), indexPath=await physical(resolve(runRoot,'prepared-index.json'));
  const raw=await readFile(indexPath);check(sha(raw)===expectedIndexHash,'Cached prepared index hash mismatch');
  const index=JSON.parse(raw), manifestRaw=await readFile(config.manifestPath), manifest=JSON.parse(manifestRaw);
  check(sha(manifestRaw)===config.manifestSha256&&index.schema==='lifeline-native-policy-value-prepared-index-v1'
    &&index.status==='PREPARED_NOT_TRAINED'&&index.manifest_sha256===config.manifestSha256
    &&index.test_only===config.fit.testOnly&&index.domain.gridSize===config.fit.size&&hex(index.identity)
    &&same(index.source_hashes,manifest.source_hashes)&&Array.isArray(index.records)
    &&index.records.length===manifest.records.length,'Cached dataset identity mismatch');
  const cp=JSON.parse(await readFile(resolve(runRoot,'prepare-checkpoint.json'))),{integrity,...body}=cp;
  check(integrity===sha(JSON.stringify(body))&&body.identity===index.identity
    &&same(body.completed,index.records),'Cached prepared prefix/checkpoint mismatch');
  for(let i=0;i<index.records.length;i++) {
    const row=index.records[i], original=manifest.records[i];
    const hasSelection=Object.hasOwn(original,'terminal_decision_indices');
    const selection=original.terminal_decision_indices;
    check(row.index===i&&row.path===`prepared/${String(i).padStart(8,'0')}.json`
      &&row.id===original.id&&row.split===original.split&&row.kind===original.kind
      &&row.game_group===original.game_group&&row.opening_group===original.opening_group
      &&row.trajectory_sha256===original.trajectory.sha256&&row.proof_sha256===(original.proof?.sha256??null)
      &&Object.hasOwn(row,'terminal_decision_indices')===hasSelection
      &&(!hasSelection||(original.kind==='native_terminal_value'&&Array.isArray(selection)&&selection.length>0
        &&selection.every((n,j)=>Number.isSafeInteger(n)&&n>=0&&(j===0||n>selection[j-1]))
        &&same(row.terminal_decision_indices,selection)&&Array.isArray(original.states)
        &&same(original.states.map(s=>s.decision_index),selection)))
      &&(row.search_sha256??null)===(original.search?.sha256??null),
    'Cached prepared record metadata mismatch');
    const file=await physical(resolve(runRoot,row.path)), bytes=await readFile(file);
    check(sha(bytes)===row.sha256,'Cached prepared record bytes changed');
    const value=JSON.parse(bytes);
    check(value.identity===index.identity&&value.index===i&&value.id===row.id
      &&Object.hasOwn(value,'terminal_decision_indices')===hasSelection
      &&(!hasSelection||same(value.terminal_decision_indices,selection))
      &&Array.isArray(value.units)&&value.units.length===row.unit_count,'Cached prepared unit count mismatch');
    if(hasSelection)check(same(value.units.map(unit=>unit.decision_index),selection),
      'Cached terminal unit selection mismatch');
    for(const source of [original.trajectory,original.proof,original.search].filter(Boolean)) {
      check(typeof source.path==='string'&&!isAbsolute(source.path)&&!source.path.includes('\\')
        &&source.path.split('/').every(p=>p&&p!=='.'&&p!=='..'),'Invalid frozen data reference');
      const dataFile=resolve(config.datasetRoot,source.path);
      check(inside(dataFile,config.datasetRoot),'Frozen source escaped dataset');await physical(dataFile);
      const data=await readFile(dataFile);
      check(sha(data)===source.sha256,'Frozen source bytes changed after fitting');
      if(hasSelection&&source===original.trajectory) {
        const trajectory=JSON.parse(data);
        check(Array.isArray(trajectory.actions)&&trajectory.result?.kind==='natural_terminal'
          &&selection.every(n=>n<trajectory.actions.length),'Cached terminal selection outside natural trajectory');
      }
    }
  }
  return {index,indexPath,indexSha256:expectedIndexHash,identity:index.identity,
    completedRecords:index.records.length,totalRecords:index.records.length,status:'PREPARED_NOT_TRAINED'};
}
function checkpointEnvelope(raw, expectedHash, identity, step) {
  const body=parsePythonCandidateEnvelope(raw,expectedHash).body;
  check(body.schema==='lifeline-native-policy-value-checkpoint-v1'&&body.identity===identity&&body.step===step
    &&hex(body.payload_sha256)&&typeof body.payload==='string','Completed checkpoint identity mismatch');
  const payload=Buffer.from(body.payload,'base64');
  check(payload.toString('base64')===body.payload&&sha(payload)===body.payload_sha256,'Checkpoint payload integrity mismatch');
}
export async function runNativePolicyValueFit(options) {
  check(options&&Object.keys(options).every(k=>['configPath','expectedConfigSha256','resume',
    'maxNewPrepareRecords','maxNewUpdates','maxSeconds','prepareOnly'].includes(k))
    &&isAbsolute(options.configPath)&&hex(options.expectedConfigSha256)&&typeof options.resume==='boolean'
    &&Number.isSafeInteger(options.maxNewPrepareRecords)&&options.maxNewPrepareRecords>=0
    &&Number.isSafeInteger(options.maxNewUpdates)&&options.maxNewUpdates>=0
    &&Number.isFinite(options.maxSeconds)&&options.maxSeconds>0
    &&(options.prepareOnly===undefined||typeof options.prepareOnly==='boolean'),'Invalid controller limits');
  const configPath=await physical(options.configPath), configRaw=await readFile(configPath);
  check(sha(configRaw)===options.expectedConfigSha256,'Fit config byte hash mismatch');
  const config=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(configRaw));validateConfig(config);
  // The supervisor repeats the same command, incrementing only its attempt
  // environment. Source/config identity is still checked by both components.
  const attemptText=process.env.LIFELINE_SUPERVISOR_ATTEMPT??'';
  const attempt=Number(attemptText);
  const resume=options.resume||(/^[1-9][0-9]*$/.test(attemptText)&&Number.isSafeInteger(attempt)&&attempt>1);
  const runRoot=resolve(config.runRoot), progressPath=resolve(runRoot,'progress.json');
  const allowed=['working/tmp','working/local_artifacts'].map(p=>resolve(repo,p));
  check(allowed.some(p=>inside(runRoot,p)),'Run root must stay within local artifacts');
  check(norm(await realpath(config.datasetRoot))===norm(config.datasetRoot),'Dataset root redirected');
  await physical(config.pythonExecutable);await physical(config.parentCandidatePath);
  const parent=await readFile(config.parentCandidatePath);
  const parsedParent=parsePythonCandidateEnvelope(parent,config.parentCandidateSha256);
  const initialParent=parsedParent.body.schema==='lifeline-native-relation-policy-value-v1'
    &&parsedParent.body.status==='UNTRAINED_VALUE_HEAD'&&parsedParent.body.value_head_trained===false;
  const trainedParent=parsedParent.body.schema==='lifeline-native-relation-policy-value-trained-v1'
    &&parsedParent.body.status==='FIT_PENDING_STRENGTH_VERIFICATION'&&parsedParent.body.value_head_trained===true;
  check((initialParent||trainedParent)&&parsedParent.body.runtime_admitted===false
    &&(!trainedParent||parsedParent.body.config?.testOnly===config.fit.testOnly)&&parsedParent.body.size===config.fit.size,
  'Expected isolated native C parent in the configured domain');
  if(trainedParent) await createPinnedTrainedNativePolicyValueReference(new Uint8Array(parent),config.parentCandidateSha256);
  else await createPinnedNativePolicyValueReference(new Uint8Array(parent),config.parentCandidateSha256);
  const parentEvidence=trainedParent ? await inspectNativePolicyValueParentEvidence(config.parentCandidatePath,
    config.parentCandidateSha256,{size:config.fit.size,testOnly:config.fit.testOnly}) : null;
  const sources=await nativePolicyValueFitSourceHashes(config.pythonExecutable);
  for(const path of parentEvidence?.files??[]) sources[inside(path,repo)?relative(repo,path).split(sep).join('/'):path]=sha(await readFile(path));
  for(const item of config.v8SourceConfigs??[]) {const path=await physical(item.path);
    check(sha(await readFile(path))===item.sha256,'V8 source config drift');sources[path]=item.sha256;}
  const guard=await controllerLease(runRoot), started=performance.now();
  async function verifyInputs() {
    check(sha(await readFile(configPath))===options.expectedConfigSha256,'Fit config drift');
    check(sha(await readFile(config.parentCandidatePath))===config.parentCandidateSha256,'Parent byte drift');
    check(sha(await readFile(config.manifestPath))===config.manifestSha256,'Manifest byte drift');
    await verifySources(sources);
  }
  try {
    await verifyInputs();
    const receiptPath=resolve(runRoot,'fit-receipt.json'), oldReceiptRaw=await optional(receiptPath);
    if(oldReceiptRaw) {
      const receipt=JSON.parse(oldReceiptRaw);
      check(receipt.schema==='lifeline-native-policy-value-fit-receipt-v1'&&receipt.status==='FIT_COMPLETE_NOT_ADMITTED'
        &&receipt.config_sha256===options.expectedConfigSha256&&receipt.manifest_sha256===config.manifestSha256
        &&receipt.parent_candidate_sha256===config.parentCandidateSha256&&same(receipt.source_hashes,sources)
        &&receipt.runtime_admitted===false&&receipt.strength_verified===false,'Completed receipt drift');
      const prepared=await cachedPreparedEvidence(config,receipt.prepared_index_sha256);
      const bytes=await readFile(resolve(runRoot,'candidate.json'));
      const body=parsePythonCandidateEnvelope(bytes,receipt.candidate_sha256).body;
      await createPinnedTrainedNativePolicyValueReference(new Uint8Array(bytes),receipt.candidate_sha256);
      check(body.identity===receipt.identity&&body.step===config.fit.totalUpdates&&receipt.completed_updates===body.step
        &&body.parent_candidate_sha256===config.parentCandidateSha256&&body.dataset_manifest_sha256===config.manifestSha256
        &&body.prepared_index_sha256===receipt.prepared_index_sha256&&same(body.config,config.fit)
        &&same(body.validation,receipt.validation),'Completed candidate/receipt mismatch');
      const cp=await readFile(resolve(runRoot,'native-pv-checkpoint.json'));
      checkpointEnvelope(cp,receipt.checkpoint_sha256,body.identity,body.step);
      const state=await progress(progressPath);
      check(state.status==='COMPLETE'&&state.stage==='train'&&state.identity===prepared.identity
        &&state.training_identity===body.identity&&state.completed_updates===body.step
        &&state.total_updates===body.step&&state.completed_samples===prepared.totalRecords
        &&state.total_samples===prepared.totalRecords&&state.progress_units===prepared.totalRecords+body.step,
      'Completed progress mismatch');
      await verifyInputs();
      return{status:receipt.status,exitCode:0,candidate_sha256:receipt.candidate_sha256,receipt:receiptPath,
        verification:'Read-only pinned artifact validation; no worker, optimizer or checkpoint rewrite'};
    }
    const previous=await progress(progressPath);
    const completedWithoutReceipt=previous?.stage==='train'&&previous.status==='COMPLETE';
    let prepared;
    if(completedWithoutReceipt) {
      const raw=await readFile(resolve(runRoot,'candidate.json'));
      const body=parsePythonCandidateEnvelope(raw,sha(raw)).body;
      prepared=await cachedPreparedEvidence(config,body.prepared_index_sha256);
    } else {
      check(config.fit.testOnly||/^\d+$/.test(process.env.LIFELINE_SUPERVISOR_ATTEMPT??''),
        'Production fitting requires the existing independent supervisor; marker alone is not proof of its gates');
      if(Date.now()>=config.fit.absoluteDeadlineEpochMs)return{status:'YIELDED_DEADLINE',exitCode:75};
      prepared=await prepareNativePolicyValueDataset({datasetRoot:resolve(config.datasetRoot),manifestPath:resolve(config.manifestPath),
        expectedManifestSha256:config.manifestSha256,runRoot,resume,
        deadlineEpochMs:config.fit.absoluteDeadlineEpochMs,maxNewUnits:options.maxNewPrepareRecords});
      await mirrorPreparation(runRoot,prepared,config.fit.totalUpdates);await verifyInputs();
    }
    if(prepared.status!=='PREPARED_NOT_TRAINED'||options.prepareOnly)
      return{...prepared,exitCode:75,scope:'Preparation only; not fitting or admission'};
    const remaining=Math.max(0,Math.min(options.maxSeconds-(performance.now()-started)/1000,
      (config.fit.absoluteDeadlineEpochMs-Date.now())/1000));
    if(remaining===0&&!completedWithoutReceipt)return{status:'YIELDED',exitCode:75};
    const indexRaw=await readFile(prepared.indexPath), index=JSON.parse(indexRaw);
    check(sha(indexRaw)===prepared.indexSha256,'Prepared index drift before worker');
    const request={schema:'lifeline-native-policy-value-train-request-v1',runRoot,datasetRoot:resolve(config.datasetRoot),
      manifestPath:resolve(config.manifestPath),manifestSha256:config.manifestSha256,
      preparedIndexPath:prepared.indexPath,preparedIndexSha256:prepared.indexSha256,
      parentCandidatePath:resolve(config.parentCandidatePath),parentCandidateSha256:config.parentCandidateSha256,
      sourceHashes:Object.fromEntries(Object.entries(sources).filter(([path])=>!isAbsolute(path))),
      v8SourceConfigs:config.v8SourceConfigs??[],config:config.fit,resume,maxNewUpdates:completedWithoutReceipt?0:options.maxNewUpdates,
      maxSeconds:completedWithoutReceipt?0:remaining};
    const outcome=await pythonWorker(config.pythonExecutable,request);await verifyInputs();
    check(outcome.signal===null,'Python worker terminated by signal');
    if(outcome.code===77 && outcome.stdout.length===0
      && /^TransientCheckpointIOError:/.test(outcome.stderr.split(/\r?\n/,1)[0]))
      return {status:'RETRYABLE_IO',exitCode:77};
    if(outcome.code!==0){check([75,76].includes(outcome.code),`Python rejected run: ${outcome.stderr.slice(0,2000)}`);
      return{status:(await progress(progressPath))?.status??'YIELDED',exitCode:outcome.code};}
    const lines=outcome.stdout.trim().split(/\r?\n/), summary=JSON.parse(lines[0]);
    check(lines.length===1&&summary.status==='COMPLETE_FIT_NOT_ADMITTED'&&hex(summary.candidate_sha256),
      'Missing exact completed candidate byte receipt');
    const candidateRaw=await readFile(resolve(runRoot,'candidate.json'));
    const parsed=parsePythonCandidateEnvelope(candidateRaw,summary.candidate_sha256), body=parsed.body;
    const reference=await createPinnedTrainedNativePolicyValueReference(new Uint8Array(candidateRaw),summary.candidate_sha256);
    const cp=await readFile(resolve(runRoot,'native-pv-checkpoint.json'));
    checkpointEnvelope(cp,sha(cp),body.identity,body.step);
    check(body.identity===summary.identity&&body.step===summary.step&&body.step===config.fit.totalUpdates
      &&body.parent_candidate_sha256===config.parentCandidateSha256&&body.dataset_manifest_sha256===config.manifestSha256
      &&body.prepared_index_sha256===prepared.indexSha256&&reference.metadata.runtime_admitted===false,
    'Candidate source/update identity mismatch');
    check(sha(await readFile(prepared.indexPath))===prepared.indexSha256,'Prepared index drift after worker');
    for(const row of index.records)check(sha(await readFile(resolve(runRoot,row.path)))===row.sha256,'Prepared record drift');
    const finalProgress=await progress(progressPath);
    check(finalProgress.status==='COMPLETE'&&finalProgress.identity===prepared.identity
      &&finalProgress.training_identity===body.identity&&finalProgress.completed_updates===body.step,
    'Incomplete or mismatched training progress');
    const receipt={schema:'lifeline-native-policy-value-fit-receipt-v1',status:'FIT_COMPLETE_NOT_ADMITTED',
      config_sha256:options.expectedConfigSha256,manifest_sha256:config.manifestSha256,
      prepared_index_sha256:prepared.indexSha256,parent_candidate_sha256:config.parentCandidateSha256,
      candidate_sha256:summary.candidate_sha256,checkpoint_sha256:sha(cp),identity:body.identity,
      completed_updates:body.step,prepared_records:index.records.length,
      prepared_rows:index.records.reduce((n,r)=>n+r.unit_count,0),split_audit:index.split_audit,
      validation:body.validation,primary_validation:body.primary_validation,source_hashes:sources,
      runtime_admitted:false,strength_verified:false,
      limitations:['Native qualification cache and hashes are integrity evidence, not external source authentication.',
        'C supervisor process-kill and checkpoint recovery gates must be verified separately before long runs.',
        'Fitting and validation losses are not independent strength or device acceptance.']};
    const path=resolve(runRoot,'fit-receipt.json'), old=await optional(path), bytes=Buffer.from(JSON.stringify(receipt)+'\n');
    if(old)check(old.equals(bytes),'Existing fit receipt differs');else await atomic(path,receipt);
    return{status:receipt.status,exitCode:0,candidate_sha256:summary.candidate_sha256,receipt:path};
  } finally { await new Promise(done=>guard.close(done)); }
}

async function main(args) {
  const values=new Map(),flags=new Set();
  for(let i=0;i<args.length;i++) {
    const key=args[i];check(!values.has(key)&&!flags.has(key),'Duplicate CLI option');
    if(['--resume','--prepare-only'].includes(key))flags.add(key);
    else {check(['--config','--config-sha256','--max-new-prepare-records','--max-new-updates','--max-seconds'].includes(key)
      &&args[i+1]!==undefined,'Unknown or missing CLI option');values.set(key,args[++i]);}
  }
  const result=await runNativePolicyValueFit({configPath:values.get('--config'),expectedConfigSha256:values.get('--config-sha256'),
    resume:flags.has('--resume'),prepareOnly:flags.has('--prepare-only'),
    maxNewPrepareRecords:Number(values.get('--max-new-prepare-records')??1),
    maxNewUpdates:Number(values.get('--max-new-updates')??1),maxSeconds:Number(values.get('--max-seconds')??30)});
  console.log(JSON.stringify(result));return result.exitCode;
}
if(process.argv[1]&&resolve(process.argv[1])===self) {
  try {process.exitCode=await main(process.argv.slice(2));}
  catch(error){console.error(error.message);process.exitCode=error.code==='EADDRINUSE'?76:78;}
}
