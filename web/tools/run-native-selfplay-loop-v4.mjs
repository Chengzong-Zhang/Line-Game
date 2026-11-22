// Bounded, recoverable generations of program-played native policy/value learning.
// An internal development best is separate from product admission and publication.
import { spawn } from 'node:child_process';
import { open, readFile, mkdir, rename, realpath, stat, link, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { prepareNativeGeneration, nativeGenerationSourcePins, validateNativeV3Authorization } from './prepare-native-generation-v4.mjs';
import { mergeNativePvReplay } from './merge-native-pv-replay-v1.mjs';
import { convertNativeArenaMixedV8 } from './native-mixed-dataset-from-arena-v3.mjs';
import { sources as arenaSources } from './run-native-pv-arena-v8.mjs';
import { nativePolicyValueFitSourceHashes } from './train-native-policy-value-v2.mjs';
import { lease, sealed, unseal } from './neural-posttraining-data.mjs';

const self = fileURLToPath(import.meta.url), repo = resolve(dirname(self), '../..');
const hash = raw => createHash('sha256').update(raw).digest('hex');
const check = (ok, message) => { if (!ok) throw Error(message); };
const norm = p => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
const inside = (p, root) => norm(p).startsWith(norm(root) + sep);
const hex = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const pause = ms => new Promise(done => setTimeout(done, ms));
async function optional(path) { try { return await readFile(path); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
async function exists(path) { return (await optional(path)) !== null; }
async function exact(path, value) {
  const raw = Buffer.from(JSON.stringify(value, null, 2) + '\n'), old = await optional(path);
  if (old) check(old.equals(raw), `Existing frozen file differs: ${path}`);
  else {
    const temp = `${path}.${randomUUID()}.tmp`, file = await open(temp, 'wx');
    try {
      await file.writeFile(raw); await file.sync(); await file.close();
      try { await link(temp, path); } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        check((await readFile(path)).equals(raw), `Concurrent frozen file differs: ${path}`);
      }
    } finally { await file.close().catch(() => {}); await unlink(temp).catch(e => { if (e.code !== 'ENOENT') throw e; }); }
  }
  return hash(raw);
}
async function durable(path, value) {
  const temp = `${path}.${process.pid}.${Date.now()}.tmp`, file = await open(temp, 'wx');
  try { await file.writeFile(JSON.stringify(sealed(value)) + '\n'); await file.sync(); } finally { await file.close(); }
  for (let n = 0; ; n++) {
    try { await rename(temp, path); return; }
    catch (e) { if (!['EPERM', 'EACCES', 'EBUSY'].includes(e.code) || n >= 7) throw e; await pause(20 * (n + 1)); }
  }
}
async function command(executable, args) {
  const child = spawn(executable, args, { cwd: repo, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  child.stdout.on('data', b => { out += b; }); child.stderr.on('data', b => { err += b; });
  const code = await new Promise((done, fail) => { child.once('error', fail); child.once('exit', done); });
  check(code === 0, `Command failed (${code}): ${err.slice(0, 1000)}`);
  return out;
}
async function liveSupervisor(pid, jobPath) {
  if (!Number.isSafeInteger(pid) || pid < 1) return false;
  try {
    if (process.platform === 'win32') {
      const query = `(Get-CimInstance Win32_Process -Filter 'ProcessId = ${pid}').CommandLine`;
      const line = await command('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', query]);
      return line.toLowerCase().includes('supervise-three-player-job-v2.mjs')
        && line.toLowerCase().includes(resolve(jobPath).toLowerCase());
    }
    const line = (await readFile(`/proc/${pid}/cmdline`, 'utf8')).replaceAll('\0', ' ');
    return line.includes('supervise-three-player-job-v2.mjs') && line.includes(resolve(jobPath));
  } catch (error) {
    if(process.platform!=='win32'&&error.code==='ENOENT')return false;
    throw Error(`Cannot verify supervisor liveness: ${error.message}`);
  }
}

// V3 gates are intentionally separate from the frozen V2 all-natural gate.
// File/trajectory authenticity and target semantics are independently enforced by mixedV8 conversion.
export function assessNativeGenerationData(config, cp) {
  check(Array.isArray(config?.schedule) && config.schedule.length === 24 && Array.isArray(cp?.games)
    && cp.games.length === 24, 'Data requires all 24 scheduled results');
  const ids = new Set(); const counts = {terminal:0, timeout:0, truncated:0};
  for (let i=0; i<24; i++) {
    const p=config.schedule[i], g=cp.games[i];
    check(p && typeof p.id==='string' && !ids.has(p.id) && g?.id===p.id && g.opening?.id===p.openingId
      && Array.isArray(g.actions) && Object.hasOwn(counts,g.result?.status), 'Invalid schedule or failed evidence');
    ids.add(p.id); counts[g.result.status]++;
  }
  check(Number.isSafeInteger(cp.units) && cp.units===cp.games.reduce((n,g)=>n+g.actions.length+1,0), 'Invalid checkpoint units');
  check(counts.terminal>=8, 'Insufficient natural terminal games');
  return {schema:'native-data-quality-v3',planned_games:24,counts,minimum_natural_games:8,
    limitation:'timeout and truncated records are non-natural; converter must not create terminal values from them'};
}
export function assessNativeGenerationManifest(manifest) {
  check(manifest?.schema==='lifeline-native-policy-value-dataset-v1' && manifest.status==='FROZEN_DATA_NOT_TRAINED'
    && manifest.lineage?.generator_version==='native-mixed-dataset-from-arena-v3' && Array.isArray(manifest.records), 'Invalid mixed dataset');
  let count=0;
  for (const row of manifest.records) if (row.kind==='native_search_policy-v1') {
    check(Array.isArray(row.states), 'Invalid search policy states'); count+=row.states.length;
  }
  check(Number.isSafeInteger(count) && count===manifest.lineage?.counts?.search_policy_units && count>=128,
    'Insufficient new qualified policy targets');
  return {schema:'native-dataset-quality-v3',new_qualified_policy_targets:count,minimum_qualified_policy_targets:128};
}

// Development selection only; no partial or non-natural game can promote.
export function scoreNativeGenerationDev(config, checkpoint, { minimumScore, minimumIncumbentScore, minimumM3Score, minimumHistoryScore }) {
  const cp = unseal(checkpoint);
  check(config.openings?.length===2&&new Set(config.openings.map(o=>o.id)).size===2
    &&config.schedule?.length === 12 && cp.games?.length === 12, 'Development batch must contain all twelve games');
  check(minimumScore===8&&minimumIncumbentScore===2.5&&minimumM3Score===2&&minimumHistoryScore===2,
  'Invalid frozen development gate');
  let score = 0; const byOpponent = {}, seen=new Set(), openings=new Set(config.openings.map(o=>o.id));
  for (let i = 0; i < 12; i++) {
    const plan = config.schedule[i], game = cp.games[i];
    check(game.id === plan.id && game.result?.status === 'terminal'
      &&openings.has(plan.openingId)&&[plan.blackProfileIndex, plan.whiteProfileIndex].filter(x => x === 0).length === 1,
    'Incomplete or failed development game');
    const seat = plan.blackProfileIndex === 0 ? 'BLACK' : 'WHITE';
    const opponent = seat === 'BLACK' ? plan.whiteProfileIndex : plan.blackProfileIndex;
    const key=`${plan.openingId}:${opponent}:${seat}`;
    check([1,2,3].includes(opponent)&&!seen.has(key),'Invalid or duplicate opponent/opening/seat');seen.add(key);
    const area = game.result.outcome?.area, leaders = game.result.outcome?.leaders;
    check(area && ['BLACK', 'WHITE'].every(k => Number.isInteger(area[k]) && area[k] >= 0)
      && Array.isArray(leaders) && leaders.length >= 1 && leaders.length <= 2
      && new Set(leaders).size === leaders.length
      && JSON.stringify(leaders) === JSON.stringify(['BLACK', 'WHITE'].filter(k => area[k] === Math.max(area.BLACK, area.WHITE))),
    'Invalid native development result');
    const points = leaders.length === 2 ? .5 : leaders[0] === seat ? 1 : 0;
    if (!byOpponent[opponent]) byOpponent[opponent] = { games: 0, score: 0, seats: [] };
    const item = byOpponent[opponent];
    item.games++; item.score += points; item.seats.push({opening:plan.openingId,seat}); score += points;
  }
  check(seen.size===12&&[...openings].every(o=>[1,2,3].every(k=>['BLACK','WHITE'].every(s=>seen.has(`${o}:${k}:${s}`))))
    &&Object.keys(byOpponent).length === 3 && [1, 2, 3].every(k => byOpponent[k]?.games === 4),
    'Incomplete development opponent pool');
  return { planned_games: 12, natural_games: 12, score, incumbent_score: byOpponent[1].score, by_opponent: byOpponent,
    replace_internal_best: score >= minimumScore && byOpponent[1].score >= minimumIncumbentScore
      &&byOpponent[2].score>=minimumM3Score&&byOpponent[3].score>=minimumHistoryScore,
    runtime_admitted: false, limitation: 'Twelve development games are a selection heuristic, not independent strength or product admission.' };
}

export async function nativeSelfplayLoopSourcePins(config) {
  const sources = { ...await arenaSources(config.dataTemplates[0].config,{sourceHashes:{}},{sourceHashes:{}}),
    ...await nativePolicyValueFitSourceHashes(config.fit.python) };
  const result = {};
  for (const path of Object.keys(sources)) { const absolute = isAbsolute(path) ? path : resolve(repo, path); result[absolute] = hash(await readFile(absolute)); }
  for (const file of [self, 'prepare-native-generation-v4.mjs', 'merge-native-pv-replay-v1.mjs',
    'native-mixed-dataset-from-arena-v3.mjs', 'native-search-dataset-from-arena-v2.mjs',
    'supervise-ai-experiment-20261122.mjs', 'supervise-three-player-job-v2.mjs']) {
    const absolute = isAbsolute(file) ? file : resolve(dirname(self), file); result[absolute] = hash(await readFile(absolute));
  }
  return Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b)));
}

export async function runNativeSelfplayLoop({ configPath, expectedConfigSha256 }) {
  const raw = await readFile(configPath), config = JSON.parse(raw);
  check(hex(expectedConfigSha256) && hash(raw) === expectedConfigSha256, 'Loop config pin mismatch');
  check(config.schema === 'lifeline-native-selfplay-loop-v4' && isAbsolute(config.runRoot ?? '')
    && isAbsolute(config.windowPath ?? '') && hex(config.windowSha256)
    && config.maxGenerations === 2
    && Number.isSafeInteger(config.dataSeed) && config.dataSeed >= 0 && config.dataSeed <= 0xffffffff
    && config.best && isAbsolute(config.best.path ?? '') && hex(config.best.sha256)
    &&config.history&&isAbsolute(config.history.path??'')&&hex(config.history.sha256)
    &&config.recent&&isAbsolute(config.recent.path??'')&&hex(config.recent.sha256)
    &&isAbsolute(config.authorizationPath??'')&&hex(config.authorizationSha256)
    && Array.isArray(config.initialBatches) && config.initialBatches.length > 0
    && Number.isSafeInteger(config.replay?.maxBatches) && config.replay.maxBatches >= 1
    && Number.isSafeInteger(config.replay.maxGames) && config.replay.maxGames >= 1
    && config.fit && isAbsolute(config.fit.python ?? '') && config.dev
    &&Array.isArray(config.dataTemplates)&&config.dataTemplates.length===config.maxGenerations
    &&Array.isArray(config.dev.openingsByGeneration)&&config.dev.openingsByGeneration.length===config.maxGenerations,
  'Invalid native loop config');
  const run = resolve(config.runRoot), windowRaw = await readFile(config.windowPath), window = JSON.parse(windowRaw);
  const authorizationRaw=await readFile(config.authorizationPath);
  validateNativeV3Authorization({windowRaw,authorizationRaw,windowSha256:config.windowSha256,
    authorizationSha256:config.authorizationSha256,start:window.start_epoch_ms,deadline:window.deadline_epoch_ms});
  check(['working/tmp', 'working/local_artifacts'].some(base => inside(run, resolve(repo, base))), 'Loop root must be local scratch');
  await mkdir(run, { recursive: true }); check(norm(await realpath(run)) === norm(run), 'Loop root must be physical');
  const guard = await lease(run), statePath = resolve(run, 'cycle-checkpoint.json');
  try {
  // The outer guardian owns lifetime even during synchronous native conversion.
  // Refuse standalone execution rather than leaving unbounded/orphan compute.
  const outerJobPath = resolve(run, 'job.json');
  let outer;
  for (let i = 0; i < 30; i++) {
    const bytes = await optional(resolve(run, 'supervisor-state.json'));
    if (bytes) {
      const value = unseal(JSON.parse(bytes));
      if (value.status === 'RUNNING' && value.worker_pid === process.pid) { outer = value; break; }
    }
    await pause(100);
  }
  const outerJob = JSON.parse(await readFile(outerJobPath));
  check(outer && await liveSupervisor(outer.supervisor_pid, outerJobPath)
    && outerJob.absolute_deadline_epoch_ms === window.deadline_epoch_ms
    && outerJob.command.includes(self) && outerJob.command.includes(resolve(configPath))
    && outerJob.command.includes(expectedConfigSha256), 'Run the loop under its frozen independent supervisor job');
  const identity = hash(JSON.stringify({ config_sha256: expectedConfigSha256, source_pins: config.source_pins }));
  let state;
  const saved = await optional(statePath);
  if (saved) { state = unseal(JSON.parse(saved)); check(state.identity === identity, 'Loop resume identity mismatch'); }
  else {
    const recovery=config.recovery;check(recovery && hex(recovery.receipt_sha256) && isAbsolute(recovery.receipt_path??''), 'Missing continuation receipt');
    const receiptRaw=await readFile(recovery.receipt_path);check(hash(receiptRaw)===recovery.receipt_sha256,'Recovery receipt drift');
    const receipt=JSON.parse(receiptRaw);
    check(receipt.schema==='native-loop-v4-recovery-receipt-v1' && receipt.completed_updates===0
      && receipt.generation===1 && receipt.max_generations===2 && receipt.phase==='fit'
      && receipt.best.sha256===config.best.sha256 && JSON.stringify(receipt.batches)===JSON.stringify(config.initialBatches), 'Invalid continuation state');
    for (const key of ['dataset','replay']) check(receipt.artifact_commits[key].path===receipt.artifacts[key]
      && hash(await readFile(resolve(receipt.artifacts[key],'manifest.json')))===receipt.artifact_commits[key].sha256,'Recovery artifact changed');
    state={ schema:'lifeline-native-selfplay-cycle-state-v4',identity,generation:1,phase:'fit',completed_generations:0,
      progress_units:0,best:config.best,batches:config.initialBatches,artifacts:receipt.artifacts,
      artifact_commits:receipt.artifact_commits,decisions:[],status:'RUNNING',active_job:null };
  }
  const priorUpdate = state.updated_epoch_ms ?? 0;
  const eventsRaw = await optional(resolve(run, 'supervisor-events.jsonl'));
  const eventLines = eventsRaw?.toString('utf8').split('\n') ?? [];
  const events = eventLines.flatMap((line, i) => {
    if (!line.trim()) return [];
    try { return [JSON.parse(line)]; } catch (e) { if (i === eventLines.length - 1) return []; throw e; }
  });
  const resumeEvent = events.filter(e => e.type === 'EXPLICIT_RESUME' && e.time_epoch_ms >= priorUpdate).at(-1);
  if (resumeEvent && state.active_job)
    state.pending_resume = { job: state.active_job, event_epoch_ms: resumeEvent.time_epoch_ms };
  async function verify() {
    check(hash(await readFile(configPath)) === expectedConfigSha256 && hash(await readFile(config.windowPath)) === config.windowSha256
      &&hash(await readFile(config.authorizationPath))===config.authorizationSha256,
      'Loop input changed');
    for (const [path, expected] of Object.entries(config.source_pins)) check(hash(await readFile(path)) === expected, `Loop source changed: ${path}`);
    for (const [key, pin] of Object.entries(state.artifact_commits ?? {})) {
      check(state.artifacts[key] === pin.path && hash(await readFile(resolve(pin.path, 'manifest.json'))) === pin.sha256,
        'Committed artifact changed');
    }
  }
  async function save() {
    state.updated_epoch_ms = Date.now();
    await durable(statePath, state);
    const status = ['STOPPING', 'PAUSING'].includes(state.status) ? 'RUNNING'
      : state.status === 'YIELDED_DEADLINE' ? 'YIELDED' : state.status;
    await durable(resolve(run, 'progress.json'), { identity, status, progress_units: state.progress_units,
      completed_generations: state.completed_generations, planned_generations: config.maxGenerations,
      generation: state.generation, phase: state.phase, active_job: state.active_job, best_sha256: state.best.sha256 });
  }
  async function control() {
    const marker = await exists(resolve(run, 'STOP')) ? 'STOP' : await exists(resolve(run, 'PAUSE')) ? 'PAUSE' : null;
    if (marker && state.active_job) {
      const root = dirname(state.active_job); if (!await exists(resolve(root, marker))) await exact(resolve(root, marker), { source: 'native-selfplay-loop', identity });
    }
    if (marker || Date.now() >= window.deadline_epoch_ms - 2000) {
      state.status = marker === 'STOP' ? 'STOPPING' : marker === 'PAUSE' ? 'PAUSING' : 'YIELDED_DEADLINE'; await save();
      let confirmed = !state.active_job;
      if (state.active_job) {
        const root = dirname(state.active_job), until = Math.min(Date.now() + 4500, window.deadline_epoch_ms);
        if (!marker && !await exists(resolve(root, 'STOP')))
          await exact(resolve(root, 'STOP'), { source: 'native-selfplay-loop', identity, reason: 'authorized-deadline' });
        while (Date.now() < until) {
          const raw = await optional(resolve(root, 'supervisor-state.json'));
          if (raw) {
            const child = unseal(JSON.parse(raw));
            if (['STOPPED', 'PAUSED', 'COMPLETE', 'FATAL', 'RETRY_EXHAUSTED', 'BUDGET_EXHAUSTED'].includes(child.status)
              && child.worker_pid == null && !await liveSupervisor(child.supervisor_pid, state.active_job)) { confirmed = true; break; }
          }
          await pause(100);
        }
      }
      if (confirmed && marker) { state.status = marker === 'STOP' ? 'STOPPED' : 'PAUSED'; await save(); }
      // Wait without computation: exit75/YIELDED before the real deadline would
      // make the generic supervisor retry a normally exhausted compute window.
      if (!marker) while (Date.now() < window.deadline_epoch_ms) await pause(Math.min(100, window.deadline_epoch_ms - Date.now()));
      return false;
    }
    return true;
  }
  async function advance(phase) { state.phase = phase; state.progress_units++; state.active_job = null; await save(); }
  async function v8Pins(datasetRoot, generationDataRoot) {
    const manifest=JSON.parse(await readFile(resolve(datasetRoot,'manifest.json'))), needed=new Set();
    for(const row of manifest.records??[]) if(row.search) {
      const trajectory=JSON.parse(await readFile(resolve(datasetRoot,...row.trajectory.path.split('/'))));
      if(trajectory.source?.generator==='native_arena_search_converter_v8') {
        const search=JSON.parse(await readFile(resolve(datasetRoot,...row.search.path.split('/'))));
        check(hex(search.source?.config_sha256),'Missing V8 search config identity');needed.add(search.source.config_sha256);
      }
    }
    const candidates=[...(config.recovery.v8_config_paths??[]),resolve(generationDataRoot,'config.json')], found=new Map();
    for(const path of candidates){const raw=await optional(path);if(raw){const digest=hash(raw);if(needed.has(digest))found.set(digest,{path:resolve(path),sha256:digest});}}
    check(found.size===needed.size,'Missing frozen V8 source config for replay');
    return [...found.values()].sort((a,b)=>a.sha256.localeCompare(b.sha256));
  }
  async function freezeSpec(path, spec, stage) {
    spec.window_sha256 = config.windowSha256;
    spec.source_pins = await nativeGenerationSourcePins({ stage, spec });
    await exact(path, spec); return prepareNativeGeneration({ stage, specPath: path, windowPath: config.windowPath, mode: config.fit.mode??'joint' });
  }
  async function job(plan) {
    state.active_job = plan.job; await save(); await verify();
    let started = false, nextLivenessCheck = 0, resumingUntil = 0;
    while (await control()) {
      const stateRaw = await optional(resolve(plan.run_root, 'supervisor-state.json'));
      const summary = stateRaw ? unseal(JSON.parse(stateRaw)) : null;
      if (summary && Number.isSafeInteger(summary.progress_units) && summary.progress_units >= 0) {
        state.child_units_seen ??= {};
        const seen = state.child_units_seen[plan.job] ?? 0;
        if (summary.progress_units > seen) {
          state.progress_units += summary.progress_units - seen; state.child_units_seen[plan.job] = summary.progress_units; await save();
        }
      }
      if (summary?.status === 'COMPLETE') {
        if (state.pending_resume?.job === plan.job) state.pending_resume = null;
        state.active_job = null; await save(); return true;
      }
      if (summary?.status === 'RUNNING' && state.pending_resume?.job === plan.job
        && !await exists(resolve(plan.run_root, 'PAUSE')) && !await exists(resolve(plan.run_root, 'STOP'))) {
        state.pending_resume = null; await save();
      }
      const paused = summary && ['STOPPED', 'PAUSED'].includes(summary.status);
      if (paused && state.pending_resume?.job === plan.job) {
        if (resumingUntil && Date.now() < resumingUntil) { await pause(100); continue; }
        check(!resumingUntil, 'Child explicit resume did not start');
        const markerName = summary.status === 'STOPPED' ? 'STOP' : 'PAUSE';
        const raw = await optional(resolve(plan.run_root, markerName));
        let marker; try { marker = raw && JSON.parse(raw); } catch { marker = null; }
        const owned = marker?.source === 'native-selfplay-loop' && marker.identity === identity;
        check(owned, 'A separately paused child requires its own explicit resume');
        await command(process.execPath, [resolve(dirname(self), 'supervise-ai-experiment-20261122.mjs'), '--job', plan.job, '--resume', '--detach']);
        started = true; nextLivenessCheck = Date.now() + 15000; resumingUntil = Date.now() + 5000; await pause(100); continue;
      }
      check(!summary || !['FATAL', 'FAILED', 'RETRY_EXHAUSTED', 'DATA_INCOMPLETE', 'STOPPED', 'PAUSED', 'BUDGET_EXHAUSTED'].includes(summary.status),
        `Stage stopped: ${summary?.status}`);
      if (!started || Date.now() >= nextLivenessCheck) {
        const live = summary && await liveSupervisor(summary.supervisor_pid, plan.job);
        if (!live) {
          state.supervisor_recoveries ??= {};
          if (summary) state.supervisor_recoveries[plan.job] = (state.supervisor_recoveries[plan.job] ?? 0) + 1;
          check((state.supervisor_recoveries[plan.job] ?? 0) <= 3, 'Bounded child-supervisor recovery exhausted');
          await save();
          await command(process.execPath, [resolve(dirname(self), 'supervise-ai-experiment-20261122.mjs'),
            '--job', plan.job, '--detach']);
        }
        started = true; nextLivenessCheck = Date.now() + 15000;
      }
      await pause(1000);
    }
    return false;
  }
  async function artifact(base, key, generate) {
    let path = state.artifacts[key];
    const committed = state.artifact_commits?.[key];
    if (committed) {
      check(path === committed.path && hash(await readFile(resolve(path, 'manifest.json'))) === committed.sha256,
        'Committed artifact changed');
      return path;
    }
    // An interrupted converter never overwrites evidence; use a fresh attempt.
    for (let attempt = 1; ; attempt++) {
      const next = resolve(base, `${key}-${attempt}`);
      try { await stat(next); } catch (e) {
        if (e.code !== 'ENOENT') throw e;
        path = next; break;
      }
    }
    state.artifacts[key] = path; await save(); await generate(path);
    const raw = await readFile(resolve(path, 'manifest.json')), manifest = JSON.parse(raw);
    check(manifest.schema === 'lifeline-native-policy-value-dataset-v1' && manifest.status === 'FROZEN_DATA_NOT_TRAINED',
      'Artifact did not finish a complete dataset manifest');
    state.artifact_commits ??= {}; state.artifact_commits[key] = { path, sha256: hash(raw) }; await save(); return path;
  }
    check(config.source_pins && JSON.stringify(await nativeSelfplayLoopSourcePins(config)) === JSON.stringify(config.source_pins),
      'Loop source closure differs from frozen pins');
    await verify();
    if (state.completed_generations < config.maxGenerations) state.status = 'RUNNING';
    await save();
    while (state.generation <= config.maxGenerations && await control()) {
      await verify();
      const id = `g${String(state.generation).padStart(3, '0')}`, base = resolve(run, id);
      await mkdir(base, { recursive: true });
      const roots = { data: resolve(base, 'data'), fit: resolve(base, 'fit'), dev: resolve(base, 'dev') };
      const data = structuredClone(config.dataTemplates[state.generation-1]);
      check(data.config?.schema === 'lifeline-baseline-arena-v8-native-selfplay'
        && data.config.profiles?.length >= 2 && data.config.profiles.slice(0, 2).every(p => p.strategy === 'native-pv-puct-v1'),
      'Data template must start with two native self-play seats');
      for (const profile of data.config.profiles.slice(0, 2)) { profile.candidatePath = state.best.path; profile.candidateSha256 = state.best.sha256; }
      data.config.dataPolicy.seed = (config.dataSeed + state.generation - 1) >>> 0;
      const common = { schema: 'native-generation-v4', generation_id: id, start_epoch_ms: window.start_epoch_ms,
        deadline_epoch_ms: window.deadline_epoch_ms, roots, best: state.best, history:config.history, recent:config.recent,
        authorization_path:config.authorizationPath,authorization_sha256:config.authorizationSha256,data };
      if (state.phase === 'data') {
        const plan = await freezeSpec(resolve(base, 'data-spec.json'), common, 'data');
        if (!await job(plan)) break;
        const checkpointBytes=await readFile(resolve(roots.data,'checkpoint.json'));
        const checkpoint=unseal(JSON.parse(checkpointBytes));
        const quality = {...assessNativeGenerationData(data.config, checkpoint),checkpoint_sha256:hash(checkpointBytes)};
        await exact(resolve(base, 'data-quality-v3.json'), quality);
        await advance('convert');
      }
      if (state.phase === 'convert' && await control()) {
        const dataset = await artifact(base, 'dataset', outputRoot => convertNativeArenaMixedV8({ configPath: resolve(roots.data, 'config.json'),
          checkpointPath: resolve(roots.data, 'checkpoint.json'), splitMapPath: resolve(roots.data, 'split-map.json'), outputRoot }));
        const manifestPath = resolve(dataset, 'manifest.json'), bytes = await readFile(manifestPath);
        const quality = {...assessNativeGenerationManifest(JSON.parse(bytes)),manifest_sha256:hash(bytes)};
        await exact(resolve(base, 'dataset-quality-v3.json'), quality);
        state.batches.push({ id, manifestPath, sha256: hash(bytes) }); await advance('replay');
      }
      if (state.phase === 'replay' && await control()) {
        await artifact(base, 'replay', outputRoot => mergeNativePvReplay({ batches: state.batches,
          maxBatches: config.replay.maxBatches, maxGames: config.replay.maxGames, outputRoot }));
        await advance('fit');
      }
      if (state.phase === 'fit' && await control()) {
        const newManifestRaw=await readFile(resolve(state.artifacts.dataset, 'manifest.json'));
        check(hash(newManifestRaw)===state.artifact_commits?.dataset?.sha256, 'New dataset changed before fit');
        assessNativeGenerationManifest(JSON.parse(newManifestRaw));
        const datasetRoot = state.artifacts.replay, manifestSha256 = hash(await readFile(resolve(datasetRoot, 'manifest.json')));
        const fit = { ...config.fit, datasetRoot, manifestSha256, seed: (config.fit.seed + state.generation - 1) >>> 0,
          v8SourceConfigs:await v8Pins(datasetRoot,roots.data) };
        const plan = await freezeSpec(resolve(base, 'fit-spec.json'), { ...common, fit }, 'fit');
        if (!await job(plan)) break; await advance('dev');
      }
      if (state.phase === 'dev' && await control()) {
        const receipt = JSON.parse(await readFile(resolve(roots.fit, 'fit-receipt.json')));
        const candidate = { path: resolve(roots.fit, 'candidate.json'), sha256: receipt.candidate_sha256 };
        check(receipt.status === 'FIT_COMPLETE_NOT_ADMITTED' && hex(candidate.sha256)
          && hash(await readFile(candidate.path)) === candidate.sha256, 'Incomplete generation fit');
        const datasetRoot = state.artifacts.replay, manifestSha256 = hash(await readFile(resolve(datasetRoot, 'manifest.json')));
        const fit = { ...config.fit, datasetRoot, manifestSha256, seed: (config.fit.seed + state.generation - 1) >>> 0,
          v8SourceConfigs:await v8Pins(datasetRoot,roots.data) };
        const plan = await freezeSpec(resolve(base, 'dev-spec.json'), { ...common, fit,
          dev: { ...config.dev, openings:config.dev.openingsByGeneration[state.generation-1], candidate } }, 'dev');
        if (!await job(plan)) break; await advance('decision');
      }
      if (state.phase === 'decision' && await control()) {
        const arena = JSON.parse(await readFile(resolve(roots.dev, 'config.json'))), checkpointRaw = await readFile(resolve(roots.dev, 'checkpoint.json'));
        const result = scoreNativeGenerationDev(arena, JSON.parse(checkpointRaw), config.dev.selection);
        const receipt = JSON.parse(await readFile(resolve(roots.fit, 'fit-receipt.json')));
        const candidate = { path: resolve(roots.fit, 'candidate.json'), sha256: receipt.candidate_sha256 };
        const decision = { generation_id: id, incumbent: state.best, candidate, ...result, checkpoint_sha256: hash(checkpointRaw),
          replay_manifest_sha256: hash(await readFile(resolve(state.artifacts.replay, 'manifest.json'))) };
        await exact(resolve(base, 'development-decision.json'), decision);
        if (result.replace_internal_best) state.best = candidate;
        state.decisions.push(decision); state.completed_generations++; state.generation++; state.artifacts = {}; state.artifact_commits = {};
        await advance('data');
      }
    }
    if (state.generation > config.maxGenerations) { state.status = 'COMPLETE'; state.phase = 'complete'; await save(); }
    return { status: state.status, completed_generations: state.completed_generations, best: state.best,
      runtime_admitted: false, deadline_epoch_ms: window.deadline_epoch_ms };
  } finally { await new Promise(done => guard.close(done)); }
}

if (process.argv[1] && resolve(process.argv[1]) === self) {
  try {
    const args = process.argv.slice(2);
    check(args.length === 4 && args[0] === '--config' && args[2] === '--config-sha256',
      'Usage: --config ABSOLUTE_JSON --config-sha256 SHA256');
    const result = await runNativeSelfplayLoop({ configPath: args[1], expectedConfigSha256: args[3] });
    console.log(JSON.stringify(result)); process.exitCode = result.status === 'COMPLETE' ? 0 : 75;
  } catch (e) { console.error(e.message); process.exitCode = e.code === 'EADDRINUSE' ? 76 : 78; }
}
