// Windows-only integration fixture. Copies the current loop and the real
// supervisor/guardian into scratch; every game/training stage is synthetic.
// No training, searches, product data, or production source is modified.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, readdir, writeFile, appendFile, rename } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const sha = data => createHash('sha256').update(data).digest('hex');
const sleep = ms => new Promise(done => setTimeout(done, ms));
let fixtureDeadline = Infinity;
const json = async p => JSON.parse(await readFile(p, 'utf8'));
const save = (p, v) => writeFile(p, JSON.stringify(v, null, 2) + '\n', { flag: 'wx' });
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { if (e.code === 'ESRCH') return false; throw e; } };
async function until(fn, predicate, label, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < Math.min(end, fixtureDeadline)) {
    try { const v = await fn(); if (predicate(v)) return v; }
    catch (e) { if (!['ENOENT', 'EBUSY', 'EPERM', 'EACCES'].includes(e.code) && !(e instanceof SyntaxError)) throw e; }
    await sleep(75);
  }
  throw Error(`Timed out waiting for ${label}`);
}
function launch(job, resume = false) {
  const child = spawn(process.execPath, [job.supervisor, '--job', job.outerJob, ...(resume ? ['--resume'] : [])],
    { cwd: job.repo, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', b => { output += b; }); child.stderr.on('data', b => { output += b; });
  const result = new Promise((done, fail) => { child.once('error', fail); child.once('close', (code, signal) => done({ code, signal, output })); });
  return { child, result };
}
async function finished(proc, limit = 180000) {
  let timer;
  try {
    return await Promise.race([proc.result, new Promise((_, reject) => {
      const remaining = Math.max(1, fixtureDeadline - Date.now());
      timer = setTimeout(() => { proc.child.kill('SIGKILL'); reject(Error('Fixture supervisor exceeded bounded wall time')); }, Math.min(limit, remaining));
    })]);
  } finally { clearTimeout(timer); }
}
function injectOnce(source, needle, addition) {
  const first = source.indexOf(needle);
  assert.ok(first >= 0 && source.indexOf(needle, first + needle.length) < 0, `Loop hook anchor changed: ${needle}`);
  return source.slice(0, first) + addition + source.slice(first);
}

// Replacements provide the loop's existing module interfaces. Fixtures emit
// identity-bound, sealed synthetic evidence and record each committed unit.
const util = String.raw`
import { createHash } from 'node:crypto';
import { createServer } from 'node:net';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
export const sha=x=>createHash('sha256').update(x).digest('hex');
export const sealed=body=>({...body,integrity:sha(JSON.stringify(body))});
export function unseal(v){const {integrity,...body}=v;if(integrity!==sha(JSON.stringify(body)))throw Error('Corrupt evidence integrity');return body;}
export async function lease(path){const s=createServer(x=>x.destroy()),port=40000+parseInt(sha(resolve(path).toLowerCase()).slice(0,8),16)%20000;await new Promise((ok,no)=>{s.once('error',no);s.listen({host:'127.0.0.1',port,exclusive:true},ok);});s.unref();return s;}
export async function put(path,value){await mkdir(resolve(path,'..'),{recursive:true});const tmp=path+'.'+process.pid+'.tmp';await writeFile(tmp,JSON.stringify(value)+'\n');for(let i=0;;i++){try{await rename(tmp,path);break;}catch(e){if(!['EPERM','EACCES','EBUSY'].includes(e.code)||i>=12)throw e;await new Promise(r=>setTimeout(r,20*(i+1)));}}}
export async function hook(run,name){let c;try{c=JSON.parse(await readFile(resolve(run,'fixture-control.json'),'utf8'));}catch(e){if(e.code==='ENOENT')return;throw e;}if(c.hook!==name)return;await put(resolve(run,'fixture-reached.json'),{hook:name,pid:process.pid});for(;;){try{await readFile(resolve(run,'fixture-release'));return;}catch(e){if(e.code!=='ENOENT')throw e;}await new Promise(r=>setTimeout(r,100));}}
`;
const prep = String.raw`
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir=dirname(fileURLToPath(import.meta.url)),repo=resolve(dir,'../..');
async function exact(path,v){const text=JSON.stringify(v,null,2)+'\n';try{await writeFile(path,text,{flag:'wx'});}catch(e){if(e.code!=='EEXIST'||await readFile(path,'utf8')!==text)throw e;}}
export async function nativeGenerationSourcePins(){return {};}
export function validateNativeV3Authorization(){return {};}
export async function prepareNativeGeneration({stage,specPath}){
 const spec=JSON.parse(await readFile(specPath,'utf8')),root=spec.roots[stage];await mkdir(root,{recursive:true});
 const worker=resolve(dir,'fixture-worker.mjs'),entry=resolve(dir,'supervise-ai-experiment-20261122.mjs');
 const cfg=resolve(root,'config.json'),job=resolve(root,'job.json');
 const openings=[{id:'a'},{id:'b'}],schedule=[];
 if(stage==='data')schedule.push(...spec.data.config.schedule);
 else for(const {id} of openings)for(let opponent=1;opponent<=3;opponent++)for(const [b,w] of [[0,opponent],[opponent,0]])schedule.push({id:id+'-'+opponent+'-'+b,openingId:id,blackProfileIndex:b,whiteProfileIndex:w});
 await exact(cfg,{stage,run:resolve(root,'../..'),openings,schedule});
 await exact(job,{schema:'lifeline-supervised-job-v1',run_root:root,cwd:repo,command:[process.execPath,worker,stage,root],identity_files:[worker,cfg,entry],max_wall_seconds:180,worker_wall_seconds:120,max_restarts:3,max_no_progress_exits:3,poll_ms:100,stop_grace_seconds:1,absolute_deadline_epoch_ms:spec.deadline_epoch_ms});
 return {job,run_root:root};
}
`;
const worker = String.raw`
import { appendFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sha,sealed,unseal,put,hook } from './neural-posttraining-data.mjs';
const [stage,root]=process.argv.slice(2),cfg=JSON.parse(await readFile(resolve(root,'config.json'),'utf8')),identity=sha(JSON.stringify({stage,cfg}));
let units=[];try{const cp=unseal(JSON.parse(await readFile(resolve(root,'checkpoint.json'),'utf8')));if(cp.identity!==identity)throw Error('checkpoint identity drift');units=cp.fixtureUnits;}catch(e){if(e.code!=='ENOENT')throw e;}
async function progress(status){await put(resolve(root,'checkpoint.json'),sealed({identity,units:stage==='data'&&status==='COMPLETE'?24:units.length,fixtureUnits:units,games:(stage==='dev'||stage==='data'&&status==='COMPLETE')?cfg.schedule.map(p=>({id:p.id,opening:{id:p.openingId},actions:[],result:{status:'terminal',outcome:{area:p.blackProfileIndex===0?{BLACK:2,WHITE:1}:{BLACK:1,WHITE:2},leaders:[p.blackProfileIndex===0?'BLACK':'WHITE']}}})):[]}));await put(resolve(root,'progress.json'),{identity,status,progress_units:units.length});}
const count=stage==='data'?3:stage==='fit'?2:1;
for(let i=units.length;i<count;i++){units.push(i);await progress('RUNNING');await appendFile(resolve(root,'committed-units.jsonl'),JSON.stringify({unit:i})+'\n');if(stage==='data'&&i===0)await hook(cfg.run,'data-progress');}
if(stage==='fit'){const candidate=Buffer.from('{"synthetic":"fixture-candidate"}\n');await put(resolve(root,'candidate.json'),JSON.parse(candidate));const raw=await readFile(resolve(root,'candidate.json'));await put(resolve(root,'fit-receipt.json'),{status:'FIT_COMPLETE_NOT_ADMITTED',candidate_sha256:sha(raw)});}
await progress('COMPLETE');
`;
const converter = String.raw`
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { hook,put,sealed } from './neural-posttraining-data.mjs';
export async function convertNativeArenaMixedV8({outputRoot}){await mkdir(outputRoot,{recursive:true});await writeFile(resolve(outputRoot,'manifest.json'),'{"partial":');await hook(resolve(outputRoot,'../..'),'converter-partial');await put(resolve(outputRoot,'manifest.json'),sealed({schema:'lifeline-native-policy-value-dataset-v1',status:'FROZEN_DATA_NOT_TRAINED',id:'dataset',lineage:{generator_version:'native-mixed-dataset-from-arena-v3',counts:{search_policy_units:128}},records:[{kind:'native_search_policy-v1',states:Array.from({length:128},(_,i)=>({decision_index:i}))}]}));}
`;
const merger = String.raw`
import { readFile,mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sha,unseal,put,sealed } from './neural-posttraining-data.mjs';
export async function mergeNativePvReplay({batches,outputRoot}){for(const b of batches){const raw=await readFile(b.manifestPath);if(sha(raw)!==b.sha256)throw Error('Manifest hash mismatch');unseal(JSON.parse(raw));}await mkdir(outputRoot,{recursive:true});await put(resolve(outputRoot,'manifest.json'),sealed({schema:'lifeline-native-policy-value-dataset-v1',status:'FROZEN_DATA_NOT_TRAINED',id:'replay'}));}
`;

async function setup(base, name, hookName = '') {
  const fakeRepo = resolve(base, name), tools = resolve(fakeRepo, 'web/tools'), scratch = resolve(fakeRepo, 'working/tmp');
  const run = resolve(scratch, 'cycle'); await mkdir(tools, { recursive: true }); await mkdir(run, { recursive: true });
  for (const file of ['supervise-ai-experiment-20261122.mjs', 'supervise-three-player-job-v2.mjs', 'windows-job-guardian-20261117.ps1'])
    await copyFile(resolve(repo, 'web/tools', file), resolve(tools, file));
  const original = await readFile(resolve(repo, 'web/tools/run-native-selfplay-loop-v4.mjs'), 'utf8');
  let loop = injectOnce(original, "const self = fileURLToPath(import.meta.url)", "import { hook as fixtureHook } from './neural-posttraining-data.mjs';\n");
  loop = injectOnce(loop, "if (state.phase === 'dev' && await control())", "await fixtureHook(run, 'fit-before-dev');\n      ");
  loop = injectOnce(loop, "await exact(resolve(base, 'development-decision.json'), decision);", "await fixtureHook(run, 'decision-before');\n        ");
  loop = injectOnce(loop, "if (result.replace_internal_best) state.best = candidate;", "await fixtureHook(run, 'decision-after');\n        ");
  const replacements = {
    'run-native-selfplay-loop-v4.mjs': loop, 'neural-posttraining-data.mjs': util,
    'prepare-native-generation-v4.mjs': prep, 'fixture-worker.mjs': worker,
    'native-mixed-dataset-from-arena-v3.mjs': converter, 'merge-native-pv-replay-v1.mjs': merger,
    'native-search-dataset-from-arena-v2.mjs': '// fixture dependency\n',
    'run-native-pv-arena-v8.mjs': 'export async function sources(){return {}}\n',
    'train-native-policy-value-v2.mjs': 'export async function nativePolicyValueFitSourceHashes(){return {}}\n',
  };
  for (const [file, content] of Object.entries(replacements)) await writeFile(resolve(tools, file), content, { flag: 'wx' });
  const windowPath = resolve(scratch, 'window.json');
  await save(windowPath,{schema:'lifeline-authorized-compute-window-v1',start_epoch_ms:fixtureDeadline-600000,deadline_epoch_ms:fixtureDeadline,max_wall_ms:600000,scope:'native-pv-generalization-v3 SYNTHETIC_FIXTURE_ONLY'});
  const bestPath = resolve(scratch, 'initial-candidate.json'); await save(bestPath, { synthetic: 'initial-best' });
  const initial = resolve(scratch, 'initial-manifest.json');
  const { sealed } = await import(pathToFileURL(resolve(tools, 'neural-posttraining-data.mjs')).href);
  await save(initial, sealed({ schema: 'fixture-manifest-v1', status: 'COMPLETE', id: 'initial' }));
  const configPath = resolve(scratch, 'loop-config.json');
  const schedule=Array.from({length:24},(_,i)=>({id:'fixture-data-'+i,openingId:'o'+i,blackProfileIndex:0,whiteProfileIndex:1}));
  const authorizationPath=resolve(scratch,'synthetic-authorization.json');await save(authorizationPath,{schema:'SYNTHETIC_FIXTURE_ONLY',training_allowed:false});
  const config = { schema: 'lifeline-native-selfplay-loop-v4', runRoot: run, windowPath,
    windowSha256: sha(await readFile(windowPath)), maxGenerations: 2, dataSeed: 12,
    best: { path: bestPath, sha256: sha(await readFile(bestPath)) },
    history:{path:bestPath,sha256:sha(await readFile(bestPath))},recent:{path:bestPath,sha256:sha(await readFile(bestPath))},
    authorizationPath,authorizationSha256:sha(await readFile(authorizationPath)),
    initialBatches: [{ id: 'initial', manifestPath: initial, sha256: sha(await readFile(initial)) }],
    replay: { maxBatches: 2, maxGames: 10 }, fit: { python: process.execPath, seed: 99,mode:'joint' },
    dev: { openingsByGeneration:[[{id:'a'},{id:'b'}],[{id:'a'},{id:'b'}]],selection: { minimumScore: 8, minimumIncumbentScore: 2.5,minimumM3Score:2,minimumHistoryScore:2 } },
    dataTemplates: Array.from({length:2},()=>({ config: { schema: 'lifeline-baseline-arena-v8-native-selfplay', profiles: [{ strategy: 'native-pv-puct-v1' }, { strategy: 'native-pv-puct-v1' }], dataPolicy: { seed: 0 },schedule } })) };
  const recoveryData=resolve(run,'g001/dataset-inherited'),recoveryReplay=resolve(run,'g001/replay-inherited');await mkdir(recoveryData,{recursive:true});await mkdir(recoveryReplay,{recursive:true});
  const fakeManifest=sealed({schema:'lifeline-native-policy-value-dataset-v1',status:'FROZEN_DATA_NOT_TRAINED',lineage:{generator_version:'native-mixed-dataset-from-arena-v3',counts:{search_policy_units:128}},records:[{kind:'native_search_policy-v1',states:Array.from({length:128},(_,i)=>({decision_index:i}))}]});
  await save(resolve(recoveryData,'manifest.json'),fakeManifest);await save(resolve(recoveryReplay,'manifest.json'),fakeManifest);
  const commits={dataset:{path:recoveryData,sha256:sha(await readFile(resolve(recoveryData,'manifest.json')))},replay:{path:recoveryReplay,sha256:sha(await readFile(resolve(recoveryReplay,'manifest.json')))}};
  const receiptPath=resolve(run,'recovery-receipt.json');await save(receiptPath,{schema:'native-loop-v4-recovery-receipt-v1',completed_updates:0,generation:1,max_generations:2,phase:'fit',best:config.best,batches:config.initialBatches,artifacts:{dataset:recoveryData,replay:recoveryReplay},artifact_commits:commits});
  config.recovery={receipt_path:receiptPath,receipt_sha256:sha(await readFile(receiptPath)),v8_config_paths:[]};
  const loopModule = await import(pathToFileURL(resolve(tools, 'run-native-selfplay-loop-v4.mjs')).href);
  config.source_pins = await loopModule.nativeSelfplayLoopSourcePins(config); await save(configPath, config);
  await save(resolve(run, 'fixture-control.json'), { hook: hookName });
  const outerJob = resolve(run, 'job.json');
  await save(outerJob, { schema: 'lifeline-supervised-job-v1', run_root: run, cwd: fakeRepo,
    command: [process.execPath, resolve(tools, 'run-native-selfplay-loop-v4.mjs'), '--config', configPath, '--config-sha256', sha(await readFile(configPath))],
    identity_files: [resolve(tools, 'run-native-selfplay-loop-v4.mjs'), configPath, windowPath],
    max_wall_seconds: 300, worker_wall_seconds: 240, max_restarts: 3, max_no_progress_exits: 3,
    poll_ms: 100, stop_grace_seconds: 10, absolute_deadline_epoch_ms: fixtureDeadline });
  return { repo: fakeRepo, run, tools, outerJob, supervisor: resolve(tools, 'supervise-three-player-job-v2.mjs'), originalSha256: sha(original), configPath };
}

async function verifyCompleted(job) {
  const state = await json(resolve(job.run, 'cycle-checkpoint.json'));
  assert.equal(state.status, 'COMPLETE'); assert.equal(state.completed_generations, 2);
  assert.equal(state.decisions.length, 2); assert.equal(state.decisions[0].replace_internal_best, true);
  assert.equal(state.best.sha256, state.decisions[1].candidate.sha256);
  for (const [generation,stage, count] of [['g001','fit',2],['g001','dev',1],['g002','data',3],['g002','fit',2],['g002','dev',1]]) {
    const lines = (await readFile(resolve(job.run, generation, stage, 'committed-units.jsonl'), 'utf8')).trim().split(/\r?\n/).map(JSON.parse);
    assert.deepEqual(lines.map(x => x.unit), Array.from({ length: count }, (_, i) => i), `${stage}: committed unit rerun`);
  }
  return { best: state.best.sha256, score: state.decisions[0].score, incumbent_score: state.decisions[0].incumbent_score };
}

async function main() {
  assert.equal(process.platform, 'win32', 'This synthetic fixture requires Windows Job Objects');
  const options = process.argv.slice(2);
  assert.ok(options.length === 0 || (options.length === 1 && ['--quick','--controls-only','--corrupt-only'].includes(options[0])), 'Usage: fixture [--quick]');
  const quick = options.length === 1, controlsOnly = ['--controls-only','--corrupt-only'].includes(options[0]), corruptOnly=options[0]==='--corrupt-only';
  // Synthetic fixture window only; does not grant or run any real computation.
  // Stop initiating work ten seconds before the ten-minute engineering cap,
  // leaving time for guardian cleanup and a durable partial report.
  fixtureDeadline = Date.now() + (controlsOnly ? 120000 : 300000);
  const base = await mkdtemp(resolve(repo, 'working/tmp/native-loop-recovery-'));
  const results = [], active = new Set();
  const sourceFiles = [fileURLToPath(import.meta.url), resolve(repo, 'web/tools/run-native-selfplay-loop-v4.mjs'),
    resolve(repo, 'web/tools/supervise-three-player-job-v2.mjs'), resolve(repo, 'web/tools/supervise-ai-experiment-20261122.mjs'),
    resolve(repo, 'web/tools/windows-job-guardian-20261117.ps1')];
  const sourceHashes = Object.fromEntries(await Promise.all(sourceFiles.map(async p => [p, sha(await readFile(p))])));
  async function report(status, error = null) {
    const value = { status, operating_system: process.platform, node: process.version, mode: quick ? 'quick' : 'full',
      absolute_deadline_epoch_ms: fixtureDeadline, source_hashes: sourceHashes, results, scratch: base, error,
      limitation: 'Synthetic stage implementations and fixture-only synthetic window; real Windows nested supervisors and guardian; no actual authorization, model, search, training or strength.' };
    const dest = resolve(base, 'recovery-report.json'), tmp = dest + '.tmp';
    await writeFile(tmp, JSON.stringify(value, null, 2) + '\n');
    for (let i = 0; ; i++) {
      try { await rename(tmp, dest); break; }
      catch (e) { if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code) || i >= 7) throw e; await sleep(20 * (i + 1)); }
    }
    return value;
  }
  async function record(value) { results.push(value); await report('IN_PROGRESS'); }
  await report('IN_PROGRESS');
  console.log(JSON.stringify({ status: 'IN_PROGRESS', scratch: base, mode: quick ? 'quick' : 'full' }));
  try {
    let clean,proc,exit,expected;
    if(controlsOnly) {
      const prior=await json(resolve(repo,'working/tmp/native-loop-recovery-mJiS4D/recovery-report.json'));
      const entry=prior.results.find(r=>r.case==='clean');
      assert.ok(entry && prior.source_hashes[resolve(repo,'web/tools/run-native-selfplay-loop-v4.mjs')]===sourceHashes[resolve(repo,'web/tools/run-native-selfplay-loop-v4.mjs')], 'Prior clean evidence missing or source drift');
      expected={best:entry.best,score:entry.score,incumbent_score:entry.incumbent_score};clean={originalSha256:sourceHashes[resolve(repo,'web/tools/run-native-selfplay-loop-v4.mjs')]};
    } else {
      clean=await setup(base,'clean'); proc=launch(clean);active.add(proc.child);
      exit=await finished(proc);active.delete(proc.child);assert.equal(exit.code,0,exit.output);
      expected=await verifyCompleted(clean);await record({case:'clean',...expected});
    }
    for (const hookName of controlsOnly ? [] : quick ? ['data-progress', 'converter-partial', 'decision-after']
      : ['data-progress', 'converter-partial', 'fit-before-dev', 'decision-before', 'decision-after']) {
      const job = await setup(base, hookName, hookName); proc = launch(job); active.add(proc.child);
      const reached = await until(() => json(resolve(job.run, 'fixture-reached.json')), x => x.hook === hookName, hookName);
      const outer = await until(() => json(resolve(job.run, 'supervisor-state.json')), x => Number.isSafeInteger(x.worker_pid), 'outer worker');
      const pids = new Set([outer.worker_pid, reached.pid]);
      const nestedPath = resolve(job.run, 'g002/data/supervisor-state.json');
      if (hookName === 'data-progress') {
        const nested = await until(() => json(nestedPath), x => Number.isSafeInteger(x.worker_pid), 'nested worker');
        pids.add(nested.supervisor_pid); pids.add(nested.worker_pid);
      }
      assert.ok(proc.child.kill('SIGKILL'), 'outer supervisor kill failed'); await finished(proc); active.delete(proc.child);
      for (const pid of pids) await until(async () => alive(pid), x => !x, `reap pid ${pid}`, 30000);
      await writeFile(resolve(job.run, 'fixture-release'), 'release\n', { flag: 'wx' });
      proc = launch(job); active.add(proc.child); exit = await finished(proc); active.delete(proc.child);
      assert.equal(exit.code, 0, `${hookName}: ${exit.output}`); assert.deepEqual(await verifyCompleted(job), expected);
      if (hookName === 'converter-partial') {
        const names = await readdir(resolve(job.run, 'g002'));
        assert.ok(names.filter(x => x.startsWith('dataset-')).length >= 2, 'Incomplete converter evidence must be retained and isolated');
      }
      await record({ case: hookName, killed_outer: true, checked_reaped_pids: [...pids], result_matches_clean: true });
    }
    for (const marker of corruptOnly ? [] : quick ? ['PAUSE'] : ['PAUSE', 'STOP']) {
      const job = await setup(base, `control-${marker.toLowerCase()}`, 'data-progress');
      proc = launch(job); active.add(proc.child);
      await until(() => json(resolve(job.run, 'fixture-reached.json')), x => x.hook === 'data-progress', `${marker} data progress`);
      const nested = await until(() => json(resolve(job.run, 'g002/data/supervisor-state.json')),
        x => Number.isSafeInteger(x.worker_pid), `${marker} nested worker`);
      const duplicate = launch(job); active.add(duplicate.child);
      const duplicateExit = await finished(duplicate); active.delete(duplicate.child);
      assert.equal(duplicateExit.code, 76, `Duplicate not rejected: ${duplicateExit.output}`);
      await writeFile(resolve(job.run, marker), 'fixture\n', { flag: 'wx' });
      exit = await finished(proc); active.delete(proc.child); assert.equal(exit.code, 75, exit.output);
      await until(async () => alive(nested.worker_pid), x => !x, `${marker} child reaped`);
      const before = await json(resolve(job.run, 'cycle-checkpoint.json'));
      assert.equal(before.status, marker === 'PAUSE' ? 'PAUSED' : 'STOPPED');
      const blocked = launch(job); active.add(blocked.child); const blockedExit = await finished(blocked); active.delete(blocked.child);
      assert.equal(blockedExit.code, 75, `Marker did not block restart: ${blockedExit.output}`);
      await writeFile(resolve(job.run, 'fixture-release'), 'release\n', { flag: 'wx' });
      proc = launch(job, true); active.add(proc.child); exit = await finished(proc); active.delete(proc.child);
      assert.equal(exit.code, 0, exit.output); assert.deepEqual(await verifyCompleted(job), expected);
      await record({ case: marker, duplicate_rejected: true, nested_worker_reaped: nested.worker_pid, explicit_resume: true });
    }
    for (const mode of quick ? ['committed-manifest-corrupt'] : ['source-drift', 'committed-manifest-corrupt']) {
      const job = await setup(base, mode, 'fit-before-dev'); proc = launch(job); active.add(proc.child);
      await until(() => json(resolve(job.run, 'fixture-reached.json')), x => x.hook === 'fit-before-dev', `${mode} checkpoint`);
      const state = await json(resolve(job.run, 'cycle-checkpoint.json'));
      const workerPid = (await json(resolve(job.run, 'supervisor-state.json'))).worker_pid;
      assert.ok(proc.child.kill('SIGKILL')); await finished(proc); active.delete(proc.child);
      await until(async () => alive(workerPid), x => !x, `${mode} outer worker reaped`);
      if (mode === 'source-drift') await appendFile(resolve(job.tools, 'native-search-dataset-from-arena-v2.mjs'), '// changed\n');
      else {
        assert.ok(state.artifact_commits?.replay?.path, 'Replay must be durably committed before corruption');
        await appendFile(resolve(state.artifact_commits.replay.path, 'manifest.json'), 'changed\n');
      }
      await writeFile(resolve(job.run, 'fixture-release'), 'release\n', { flag: 'wx' });
      proc = launch(job, true); active.add(proc.child); exit = await finished(proc); active.delete(proc.child);
      assert.equal(exit.code, 78, `${mode} must fail closed: ${exit.output}`);
      const after = await json(resolve(job.run, 'cycle-checkpoint.json'));
      assert.equal(after.completed_generations, 0, `${mode} must not commit decision`);
      await record({ case: mode, rejected: true, exit_code: exit.code });
    }
    for (const path of sourceFiles) assert.equal(sha(await readFile(path)), sourceHashes[path], `Source changed during fixture: ${path}`);
    assert.equal(sourceHashes[resolve(repo, 'web/tools/run-native-selfplay-loop-v4.mjs')], clean.originalSha256,
      'Source loop changed while fixture was running; results cannot bind to one version');
    console.log(JSON.stringify(await report('PASS_SCOPED'), null, 2));
  } catch (error) {
    await report('PARTIAL_OR_FAILED', error.stack ?? String(error));
    throw error;
  } finally { for (const child of active) child.kill('SIGKILL'); }
}
try { await main(); } catch (error) { console.error(error.stack ?? error); process.exitCode = 1; }
