// Synthetic parent-prefix + new-suffix recovery. Never opens real late episodes.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json, unseal, seal, sha, atomic, immutable, restoreEngine } from './multiplayer-data-lib.mjs';
import { freezeLateSnapshot, loadLateRuntime } from './multiplayer-late-data-lib.mjs';
import { LEAF_EVALUATION_CONTRACT, leafContractIdentity, PROPOSAL_STRATEGY, proposalStrategyIdentity } from './multiplayer-fixed-teacher-v3.mjs';
import { hashValue, rankLinear, canonicalEngine, terminalOutcome, qualificationSummary, variants, responses } from './multiplayer-teacher-qualification-lib.mjs';
const started = Date.now(), deadline = started + 180000, children = new Set(), supervised = new Set();
const ROOT = resolve('.'), source = resolve(process.argv[2]), output = resolve(process.argv[3]);
const base = resolve('local_artifacts/multiplayer-20261023'); await mkdir(base, { recursive: true });
const root = await mkdtemp(resolve(base, 'qualification-append-recovery-'));
const worker = resolve('web/tools/multiplayer-teacher-qualification-append-v1.mjs'), launcher = resolve('web/tools/multiplayer-teacher-qualification-append-launch-v1.mjs');
const supervisor = resolve('web/tools/supervise-three-player-job.mjs'), guard = resolve('web/tools/multiplayer-data-deadline-guard.mjs');
const hashFile = async file => sha(await readFile(file)), sleep = ms => new Promise(done => setTimeout(done, ms));
const exists = async path => readFile(path).then(() => true, error => error.code === 'ENOENT' ? false : Promise.reject(error));
const sourceFiles=[worker,launcher,supervisor,guard,resolve('web/tools/multiplayer-fixed-teacher-launch-v1.mjs'),resolve('web/tools/multiplayer-data-lib.mjs'),resolve('web/tools/multiplayer-late-data-lib.mjs'),resolve('web/tools/multiplayer-teacher-qualification-lib.mjs'),resolve('web/tools/multiplayer-fixed-teacher-v3.mjs'),resolve('web/tools/multiplayer-heuristic-value-v2.mjs'),new URL(import.meta.url)];
const sourceHashes=Object.fromEntries(await Promise.all(sourceFiles.map(async path=>[String(path),await hashFile(path)])));
function start(args, env = {}) {
  assert(Date.now() < deadline, 'Append recovery absolute cap exhausted');
  const child = spawn(process.execPath, args, { windowsHide: true, env: { ...process.env, ...env } }); children.add(child);
  let stdout = '', stderr = ''; child.stdout.on('data', bytes => stdout += bytes); child.stderr.on('data', bytes => stderr += bytes);
  const timer = setTimeout(() => child.kill(), Math.min(45000, deadline - Date.now()));
  const completed = new Promise((done, reject) => {
    child.once('error', error => { clearTimeout(timer); children.delete(child); reject(error); });
    child.once('exit', code => { clearTimeout(timer); children.delete(child); done({ code, stdout, stderr }); });
  }); return { child, completed };
}
const execute = async (args, env) => start(args, env).completed;
async function until(test, maximum = 30000) {
  const end = Math.min(deadline, Date.now() + maximum);
  while (!await test()) { assert(Date.now() < end, 'Bounded append fixture wait exhausted'); await sleep(50); }
}
const watchdog = setTimeout(async () => {
  for (const run of supervised) await writeFile(resolve(run, 'STOP'), 'Append recovery 180-second cap.\n').catch(() => {});
  for (const child of children) child.kill();
}, 180000);
const checks = [];
try {
  const parentRoot = resolve(root, 'parent'); await mkdir(parentRoot, { recursive: true });
  const frozen = await freezeLateSnapshot(source, parentRoot), { runtime, source: runtimeSource } = await loadLateRuntime(parentRoot);
  const manifest = await json(resolve(runtimeSource, 'assets/research-ai/multiplayer-v1/manifest.json'));
  const simple = manifest.models.find(row => row.id === 'multiplayer-easy-v1'); assert(simple);
  const selections = [], units = [], files = {}, parentStates = new Map();
  const sentinel = resolve(root, 'parent-identity.txt'); await writeFile(sentinel, 'append-fixture-parent\n'); files[sentinel] = await hashFile(sentinel);
  for (const playerCount of [3,4,5,6]) {
    const engine = runtime.isolatedSearchEngine(new runtime.GameEngine({ gridSize: 7, playerCount, boardShape: playerCount === 3 ? 'triangle' : 'hexagon', rulesVersion: 'territory-v2', deferTerritoryUpdates: true }));
    const states = [];
    for (let ply = 0; ply < 30 && !engine.gameOver && states.length < 12; ply++) {
      const legal = engine.getLegalMoves(); if (legal.length) states.push(runtime.serializeEngineState(engine));
      const point = legal[ply % legal.length]?.point ?? null; assert((point === null ? engine.skipTurn() : engine.playMove(point)).success);
    }
    assert(states.length >= 12, `Twelve reachable placement states required for the bounded parent fixture: p${playerCount} has ${states.length}`);
    for (const replica of [0,1]) {
      const state = states[replica ? 0 : 11], restored = restoreEngine(runtime, state), point = restored.getLegalMoves()[0].point;
      const sampleId = `APPEND-FIXTURE-p${playerCount}-r${replica}`, sample = { sampleId, actor: restored.currentPlayer, state };
      const path = `${sampleId}.json`, episodePath = resolve(parentRoot, path); await immutable(episodePath, seal({ id: sampleId, samples: [sample] }));
      files[episodePath] = await hashFile(episodePath); parentStates.set(sampleId, state);
      selections.push({ sampleId, playerCount, trajectoryId: sampleId, path, sampleSha256: hashValue(sample), sourceStateSha256: hashValue(state) });
      units.push(...responses.flatMap(response => variants.map(variant => ({ id: `${sampleId}--${response}--${variant}`, sampleId, playerCount, response, variant, point, actor: sample.actor }))));
    }
  }
  const corePath = resolve('web/tools/multiplayer-fixed-teacher-v3.mjs');
  const fixtureParentContract = 'Synthetic reachable placement prefixes only: replica 0 takes its fixed first placement then legal native PASS actions until gameOver; replica 1 uses the source-actor-medium / opponent response policy for six continued plies. PASS termination tests inheritance and exact native scoring, not real-policy natural exhaustion. All appended suffixes use the unchanged production continuation policy.';
  const parentProtocol = { schema: 'lifeline-teacher-qualification-protocol-v3', config: { recoveryFixture: true, maxContinuedPlies: 6 },
    dataRoot: parentRoot, dataIdentity: 'APPEND-RECOVERY-FIXTURE-NOT-A-DATASET', selectionSha256: 'APPEND-RECOVERY-FIXTURE-NOT-A-SELECTION',
    teacherProtocolIdentity: 'APPEND-RECOVERY-FIXTURE-NO-TEACHER-LABELS', teacherCore: { path: corePath, sha256: await hashFile(corePath) },
    teacherLeafContractIdentity: leafContractIdentity, teacherLeafEvaluationContract: LEAF_EVALUATION_CONTRACT,
    teacherLeafSettings: { nodeWeight: 15/43, coverageWeight: 8/43, reachWeight: 20/43, valueTemperature: .12 },
    proposalStrategy: PROPOSAL_STRATEGY, proposalStrategyIdentity, selections, units, files,
    responseContract: fixtureParentContract, implementations: { [corePath]: await hashFile(corePath) }, frozen };
  const parentIdentity = hashValue(parentProtocol); await immutable(resolve(parentRoot, 'protocol.json'), seal(parentProtocol));
  const resultRefs = [], auditRefs = [], parentResults = [];
  for (const unit of units) {
    const state = parentStates.get(unit.sampleId), engine = restoreEngine(runtime, state), medium = await runtime.createMediumRuntime(engine), actions = [];
    const inheritedFixture = unit.sampleId.endsWith('-r0');
    while (!engine.gameOver && actions.length < 7) {
      const actor = engine.currentPlayer, beforeHash = hashValue(runtime.serializeEngineState(engine));
      const point = actions.length ? inheritedFixture ? null : rankLinear(runtime, engine, actor === unit.actor || unit.response === 'medium' ? medium.policySpec : simple) : unit.point;
      if (point === null && !inheritedFixture) assert.equal(engine.getLegalMoves().length, 0);
      assert((point === null ? engine.skipTurn() : engine.playMove(point)).success);
      actions.push({ actor, point, beforeHash, afterHash: hashValue(runtime.serializeEngineState(engine)) });
    }
    const result = { schema: 'lifeline-teacher-qualification-unit-v3', identity: parentIdentity, unitIdentity: hashValue({ identity: parentIdentity, unit }), ...unit,
      sourceStateSha256: hashValue(state), actions, continuedPlies: actions.length - 1, terminal: engine.gameOver, truncated: !engine.gameOver,
      outcome: terminalOutcome(runtime, engine, unit.actor), finalState: runtime.serializeEngineState(engine) };
    const native = canonicalEngine(runtime, state);
    for (const action of actions) {
      assert.equal(action.beforeHash, hashValue(runtime.serializeEngineState(native))); assert.equal(action.actor, native.currentPlayer);
      assert((action.point === null ? native.skipTurn() : native.playMove(action.point)).success); assert.equal(action.afterHash, hashValue(runtime.serializeEngineState(native)));
    }
    assert.deepEqual(runtime.serializeEngineState(native), result.finalState); assert.deepEqual(terminalOutcome(runtime, native, unit.actor), result.outcome);
    const directory = resolve(parentRoot, 'units', unit.id); await mkdir(directory, { recursive: true });
    const resultPath = `units/${unit.id}/result.json`, auditPath = `units/${unit.id}/canonical-audit.json`;
    await immutable(resolve(parentRoot, resultPath), seal(result)); const resultSha256 = await hashFile(resolve(parentRoot, resultPath));
    await immutable(resolve(parentRoot, auditPath), seal({ status: 'PASS_NATIVE_QUALIFICATION_UNIT_REPLAY', identity: parentIdentity,
      resultSha256, actions: actions.length, terminal: result.terminal, actorShare: result.outcome?.actorShare ?? null }));
    resultRefs.push({ id: unit.id, path: resultPath, sha256: resultSha256 }); auditRefs.push({ id: unit.id, path: auditPath, sha256: await hashFile(resolve(parentRoot, auditPath)) }); parentResults.push(result);
  }
  const parentSummary = qualificationSummary(parentResults); assert(!parentSummary.passed);
  assert(parentSummary.naturalTerminals > 0 && parentSummary.truncated > 0, 'Fixture must exercise both inherited terminal and continued suffix branches');
  const parentProof = { schema: 'lifeline-teacher-qualification-verification-v3', identity: parentIdentity,
    status: 'COMPLETE_RECOVERY_FIXTURE_CONTINUATIONS_AND_NATIVE_REPLAY', evidenceTier: 'RECOVERY-FIXTURE', completed: 48, audited: 48,
    dataIdentity: parentProtocol.dataIdentity, selectionSha256: parentProtocol.selectionSha256, teacherProtocolIdentity: parentProtocol.teacherProtocolIdentity,
    teacherCore: parentProtocol.teacherCore, teacherLeafContractIdentity: leafContractIdentity, proposalStrategy: PROPOSAL_STRATEGY, proposalStrategyIdentity,
    resultRefs, auditRefs, qualificationGate: { status: 'FAIL_DEVELOPMENT_TEACHER_QUALIFICATION', ...parentSummary } };
  await immutable(resolve(parentRoot, 'verification.json'), seal(parentProof));
  const parentHashes = Object.fromEntries(await Promise.all(['protocol.json','verification.json', ...resultRefs.map(row => row.path), ...auditRefs.map(row => row.path)].map(async path => [path, await hashFile(resolve(parentRoot, path))])));
  if(process.argv.includes('--parent-only')){console.log(JSON.stringify({status:'APPEND_PARENT_CONSTRUCTION_ONLY',root,naturalTerminals:parentSummary.naturalTerminals,truncated:parentSummary.truncated,elapsedMs:Date.now()-started,fixtureParentContract}));process.exit(0);}
  const config = { schema: 'lifeline-teacher-qualification-append-config-v1', recoveryFixture: true, fixtureParentMaximumPlies: 6,
    parentRoot, expectedParentProtocolSha256: parentHashes['protocol.json'], expectedParentVerificationSha256: parentHashes['verification.json'],
    maxAdditionalPlies: 8, maxTotalContinuedPlies: 14, maxWallSeconds: 120, workerWallSeconds: 30, fixtureActionDelayMs: 5 };
  const configPath = resolve(root, 'append-fixture-config.json'); await atomic(configPath, config);
  const masqueradePath=resolve(root,'masquerade-real-config.json');await atomic(masqueradePath,{...config,recoveryFixture:false,maxTotalContinuedPlies:264,workerWallSeconds:60});
  const masquerade=await execute([worker,'prepare','--root',resolve(root,'masquerade-real'),'--config',masqueradePath]);
  assert.equal(masquerade.code,78);assert.match(masquerade.stderr,/Parent fixture marker mismatch/);
  async function prepare(name, changes = null, crashes = false) {
    const run = resolve(root, name), file = changes ? resolve(root, `${name}-config.json`) : configPath;
    if (changes) await atomic(file, { ...config, ...changes });
    const done = await execute([worker, 'prepare', '--root', run, '--config', file]); assert.equal(done.code, 0, done.stderr);
    if (crashes) { const path = resolve(run, 'supervised-job.json'), job = await json(path); job.command.push('--crash-after-actions','1','--crash-after-results','1','--crash-after-audits','1'); await atomic(path, job); }
    return run;
  }
  async function directBudget(run, milliseconds = 120000) {
    const createdEpochMs = Date.now(); await immutable(resolve(run, 'absolute-budget.json'), seal({ schema: 'lifeline-absolute-budget-v1', createdEpochMs,
      originalDeadlineEpochMs: createdEpochMs + milliseconds, noResumeBudgetExtension: true, protocolSha256: await hashFile(resolve(run, 'protocol.json')), jobSha256: await hashFile(resolve(run, 'supervised-job.json')) }));
  }
  const direct = (run, extra = []) => [worker, 'run', '--root', run, ...extra], environment = { LIFELINE_SUPERVISOR_ATTEMPT: 'append-fixture-direct' };
  const run = await prepare('supervised', null, true), clean = await prepare('clean'); supervised.add(run);
  const port = 40000 + parseInt(sha(`worker-host:${run.toLowerCase()}`).slice(0,8),16) % 20000, blocker = createServer(socket => socket.destroy());
  await new Promise((done,reject) => { blocker.once('error', reject); blocker.listen({ host:'127.0.0.1',port,exclusive:true },done); });
  let collision; try { collision = await execute([launcher,'--root',run]); } finally { await new Promise(done => blocker.close(done)); }
  assert.notEqual(collision.code,0); assert.match(collision.stderr,/Preflight workerHost lease port/); assert(!await exists(resolve(run,'absolute-budget.json')));
  checks.push('occupied-host-port-rejected-before-new-budget');
  const launch = await execute([launcher,'--root',run]); assert.equal(launch.code,0,launch.stderr); const dispatch = JSON.parse(launch.stdout.trim());
  const originalBudget = await readFile(resolve(run,'absolute-budget.json'));
  const duplicate = await execute([launcher,'--root',run]); assert.notEqual(duplicate.code,0); assert(!await exists(resolve(run,'STOP')));
  await writeFile(resolve(run,'PAUSE'),'Append recovery explicit pause.\n');
  await until(async () => unseal(await json(resolve(run,'supervisor-state.json'))).status === 'PAUSED');
  const progressAtPause = unseal(await json(resolve(run,'supervisor-state.json'))).progress_units; assert(progressAtPause > 0);
  await writeFile(resolve(run,'units',units[0].id,'checkpoint.json.interrupted.tmp'),'{');
  const resume = await execute([launcher,'--root',run,'--resume']); assert.equal(resume.code,0,resume.stderr);
  assert.notEqual(JSON.parse(resume.stdout.trim()).supervisorPid,dispatch.supervisorPid); assert.equal(await hashFile(resolve(run,'absolute-budget.json')),sha(originalBudget));
  await until(async () => { const state=unseal(await json(resolve(run,'supervisor-state.json'))); assert(!['FATAL','RETRY_EXHAUSTED','BUDGET_EXHAUSTED'].includes(state.status),JSON.stringify(state)); return state.status==='COMPLETE'; },45000);
  await until(async () => unseal(await json(resolve(run,'original-deadline-guard.json'))).status==='COMPLETE_BEFORE_ORIGINAL_DEADLINE');
  const supervisedState=unseal(await json(resolve(run,'supervisor-state.json'))); assert.equal(supervisedState.abnormal_exits,3);
  assert((await readdir(resolve(run,'interrupted-writes'))).length>0);
  const final=unseal(await json(resolve(run,'verification.json'))); assert.equal(final.status,'COMPLETE_APPEND_RECOVERY_FIXTURE_UNITS_AND_NATIVE_PROVENANCE');
  assert.equal(final.completed,48); assert.equal(final.audited,48); assert.equal(final.inheritedTerminals,parentSummary.naturalTerminals);
  assert.equal(final.continuedUnits,parentSummary.truncated); assert.equal(final.suffixReplayedUnits,parentSummary.truncated);
  await directBudget(clean); const control=await execute(direct(clean),environment); assert.equal(control.code,0,control.stderr);
  assert.deepEqual(unseal(await json(resolve(clean,'verification.json'))),final);
  for(const ref of [...final.resultRefs,...final.auditRefs]) assert.equal(await hashFile(resolve(clean,ref.path)),ref.sha256);
  const again=await execute([launcher,'--root',run]); assert.equal(again.code,0,again.stderr); assert.equal(JSON.parse(again.stdout.trim()).status,'ALREADY_COMPLETE_VERIFIED');
  for(const ref of [...final.resultRefs,...final.auditRefs]) assert.equal(await hashFile(resolve(run,ref.path)),ref.sha256);
  for(const ref of final.resultRefs){const row=unseal(await json(resolve(run,ref.path))); if(row.inheritedTerminal){assert.equal(row.suffixActions.length,0);assert.equal(row.appendedPlies,0);} }
  checks.push('duplicate-launch-no-stop','pause-resume-new-original-budget-identical','durable-inherited-result-crash-recovery','durable-suffix-action-crash-recovery','durable-audit-crash-recovery','monotonic-counters','partial-write-quarantined','clean-and-recovered-results-byte-identical','completed-rerun-preserves-bytes','inherited-terminals-have-zero-suffix-actions');
  const auditPath=resolve(clean,final.auditRefs[0].path), auditBytes=await readFile(auditPath), validAudit=unseal(JSON.parse(auditBytes));
  for(const [name,alter]of [['status',row=>{row.status='NOT_VERIFIED';}],['unit-identity',row=>{row.unitIdentity='WRONG';}],['kind',row=>{row.kind='WRONG';}],['suffix-count',row=>{row.suffixActions++;}]]){
    const row=structuredClone(validAudit);alter(row);await atomic(auditPath,seal(row));
    const rejected=await execute(direct(clean),environment);assert.equal(rejected.code,78);assert.match(rejected.stderr,/Append audit/);await writeFile(auditPath,auditBytes);
    checks.push(`resealed-invalid-append-audit-${name}-rejected`);
  }
  const corrupt=await prepare('corrupt-suffix'); await directBudget(corrupt);
  const interrupted=await execute(direct(corrupt,['--crash-after-actions','1']),environment); assert.equal(interrupted.code,86,interrupted.stderr);
  const continuedId=units.find(unit=>!parentResults.find(row=>row.id===unit.id).terminal).id, cpPath=resolve(corrupt,'units',continuedId,'checkpoint.json');
  const originalCp=unseal(await json(cpPath));
  await atomic(cpPath,seal({...originalCp,schema:'lifeline-teacher-qualification-unit-checkpoint-v3'}));
  assert.equal((await execute(direct(corrupt),environment)).code,78);
  const invalidCp=structuredClone(originalCp); invalidCp.suffixActions[0].actor='INVALID'; await atomic(cpPath,seal(invalidCp));
  assert.equal((await execute(direct(corrupt),environment)).code,78); checks.push('old-checkpoint-schema-rejected','resealed-invalid-suffix-actor-rejected');
  for(const [name,path] of [['result',resolve(parentRoot,resultRefs[0].path)],['audit',resolve(parentRoot,auditRefs[0].path)]]){
    const bytes=await readFile(path), altered=unseal(JSON.parse(bytes)); altered.fixtureCorruption=true; await atomic(path,seal(altered));
    const rejected=await execute(direct(clean),environment); assert.equal(rejected.code,78); assert.match(rejected.stderr,/Append parent\/source\/input drift/); await writeFile(path,bytes);
    checks.push(`parent-${name}-drift-rejected`);
  }
  const expired=await prepare('expired'); await directBudget(expired,-1); const expiry=await execute(direct(expired),environment);
  assert.equal(expiry.code,78); assert.match(expiry.stderr,/Original append budget exhausted/); checks.push('expired-new-original-budget-rejected');
  const stopped=await prepare('explicit-stop'); await directBudget(stopped); await writeFile(resolve(stopped,'STOP'),'fixture stop\n');
  assert.equal((await execute(direct(stopped),environment)).code,75); assert.equal((await json(resolve(stopped,'progress.json'))).actions,0); checks.push('explicit-stop-before-inheritance-or-suffix');
  const lostAck=await prepare('lost-transport-ack');supervised.add(lostAck);
  const ack=await execute([launcher,'--root',lostAck,'--test-drop-transport-ack']);assert.equal(ack.code,1);assert(await exists(resolve(lostAck,'STOP')));
  await until(async()=>{const raw=await json(resolve(lostAck,'supervisor-state.json'),true);return raw&&['STOPPED','COMPLETE'].includes(unseal(raw).status)&&unseal(raw).worker_pid===null;});
  checks.push('transport-dispatched-without-pid-ack-fails-closed-with-stop');
  const restart=await prepare('supervisor-restart',{fixtureActionDelayMs:30}); supervised.add(restart); await directBudget(restart);
  const active=start([supervisor,'--job',resolve(restart,'supervised-job.json')]);
  await until(async()=>{const value=await json(resolve(restart,'progress.json'),true);return value?.actions>=1;});
  active.child.kill('SIGKILL'); await active.completed; await sleep(500);
  const restarted=await execute([supervisor,'--job',resolve(restart,'supervised-job.json')]); assert.equal(restarted.code,0,restarted.stderr);
  const restartedProof=unseal(await json(resolve(restart,'verification.json')));
  for(const ref of restartedProof.resultRefs){const row=unseal(await json(resolve(restart,ref.path))), expected=unseal(await json(resolve(clean,ref.path)));
    for(const key of ['suffixActions','finalState','outcome','continuedPlies','inheritedTerminal'])assert.deepEqual(row[key],expected[key]);}
  checks.push('supervisor-death-reaps-child-and-resumes-suffix');
  for(const [path,expected]of Object.entries(parentHashes))assert.equal(await hashFile(resolve(parentRoot,path)),expected,'Parent evidence must remain byte-identical');
  checks.push('all-parent-protocol-results-audits-byte-identical','fixture-marker-cannot-masquerade-as-real-qualification');
  for(const path of sourceFiles)assert.equal(await hashFile(path),sourceHashes[String(path)],`Append recovery source changed: ${String(path)}`);
  assert(Date.now()-started<=180000,'Append recovery fixture exceeded its absolute cap');
  const report={schema:'lifeline-teacher-qualification-append-recovery-verification-v1',status:'PASS_BOUNDED_APPEND_QUALIFICATION_RECOVERY',evidenceTier:'RECOVERY-FIXTURE',checks,
    completed:48,audited:48,inheritedTerminals:final.inheritedTerminals,continuedUnits:final.continuedUnits,newActions:final.actions,parentActions:parentResults.reduce((sum,row)=>sum+row.actions.length,0),
    abnormalExits:supervisedState.abnormal_exits,progressAtPause,maximumFixtureWallMs:180000,elapsedMs:Date.now()-started,localFixtureRoot:root,
    parentProofSha256:parentHashes['verification.json'],originalBudgetSha256:sha(originalBudget),originalDeadlineEpochMs:unseal(JSON.parse(originalBudget)).originalDeadlineEpochMs,
    sourceHashes,sourceHashesUnchanged:true,command:process.argv,fixtureParentContract,
    boundary:'Synthetic small-board parent proof and append only. No real append continuation, real qualification, model fitting or strength claim.'};
  await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'}); console.log(JSON.stringify({status:report.status,checks:checks.length,inherited:final.inheritedTerminals,continued:final.continuedUnits,elapsedMs:report.elapsedMs}));
}finally{
  clearTimeout(watchdog);for(const run of supervised){const raw=await json(resolve(run,'supervisor-state.json'),true).catch(()=>null);if(raw&&!['COMPLETE','STOPPED','FATAL','RETRY_EXHAUSTED','BUDGET_EXHAUSTED'].includes(unseal(raw).status))await writeFile(resolve(run,'STOP'),'Append recovery fixture closed.\n').catch(()=>{});}
  for(const child of children)child.kill();
}
