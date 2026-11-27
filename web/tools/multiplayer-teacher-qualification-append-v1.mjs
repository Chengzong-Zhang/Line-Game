// A new bounded continuation protocol. Never edits or extends the parent run.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, unseal, seal, sha, atomic, immutable, lease, restoreEngine } from './multiplayer-data-lib.mjs';
import { freezeLateSnapshot, loadLateRuntime, quarantineLateTemps } from './multiplayer-late-data-lib.mjs';
import { hashValue, pointKey, rankLinear, canonicalEngine, terminalOutcome, qualificationSummary } from './multiplayer-teacher-qualification-lib.mjs';
import { leafContractIdentity, LEAF_EVALUATION_CONTRACT, PROPOSAL_STRATEGY, proposalStrategyIdentity } from './multiplayer-fixed-teacher-v3.mjs';
const SELF = fileURLToPath(import.meta.url), ROOT = resolve(dirname(SELF), '../..');
const option = (name, fallback) => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback;
assert(option('--root'), 'Explicit --root required'); const run = resolve(option('--root'));
const hashFile = async file => sha(await readFile(file));
const marker = async name => Boolean(await readFile(resolve(run, name)).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error)));
const PREFIX = 'lifeline-teacher-qualification-append';
const STATUS = 'COMPLETE_48_APPEND_QUALIFICATION_UNITS_AND_NATIVE_PROVENANCE';
const FIXTURE_STATUS = 'COMPLETE_APPEND_RECOVERY_FIXTURE_UNITS_AND_NATIVE_PROVENANCE';
class ControlStop extends Error { constructor(status) { super(status); this.status = status; } }
function parentIdentityMatches(value, protocol) {
  assert.equal(value.teacherProtocolIdentity, protocol.teacherProtocolIdentity);
  for (const key of ['dataIdentity', 'selectionSha256', 'teacherLeafContractIdentity', 'proposalStrategyIdentity']) assert.equal(value[key], protocol[key]);
  assert.deepEqual(value.teacherCore, protocol.teacherCore);
}
function checkParentResult(result, parentProtocol, unit, parentIdentity, fixture) {
  assert.equal(result.schema, 'lifeline-teacher-qualification-unit-v3'); assert.equal(result.identity, parentIdentity);
  assert.equal(result.unitIdentity, hashValue({ identity: parentIdentity, unit }));
  for (const key of ['id','sampleId','playerCount','response','variant','point','actor']) assert.deepEqual(result[key], unit[key]);
  assert(Array.isArray(result.actions) && result.actions.length > 0);
  assert.equal(pointKey(result.actions[0].point), pointKey(unit.point)); assert.equal(result.actions[0].actor, unit.actor);
  assert.equal(result.actions.length, result.continuedPlies + 1);
  assert(result.continuedPlies <= parentProtocol.config.maxContinuedPlies);
  assert.equal(result.terminal, result.finalState.gameOver); assert.equal(result.truncated, !result.terminal);
  if (result.truncated) {
    assert.equal(result.outcome, null); assert.equal(result.continuedPlies, parentProtocol.config.maxContinuedPlies);
    if (!fixture) assert.equal(result.continuedPlies, 256);
  } else assert(result.outcome && Number.isFinite(result.outcome.actorShare));
}
function checkResult(result, protocol, unit, identity) {
  assert.equal(result.schema, `${PREFIX}-unit-v1`); assert.equal(result.identity, identity);
  assert.equal(result.unitIdentity, hashValue({ identity, unit }));
  for (const key of ['id','sampleId','playerCount','response','variant','point','actor','sourceStateSha256','parentResult','parentAudit','parentFinalStateSha256','parentActionsSha256','inheritedTerminal']) assert.deepEqual(result[key], unit[key]);
  assert.equal(result.parentContinuedPlies, unit.parentContinuedPlies);
  assert.equal(result.appendedPlies, result.suffixActions.length);
  assert.equal(result.continuedPlies, result.parentContinuedPlies + result.appendedPlies);
  assert(result.appendedPlies <= protocol.config.maxAdditionalPlies && result.continuedPlies <= protocol.config.maxTotalContinuedPlies);
  assert.equal(result.terminal, result.finalState.gameOver); assert.equal(result.truncated, !result.terminal);
  if (unit.inheritedTerminal) { assert.equal(result.appendedPlies, 0); assert(result.terminal); }
  else if (result.truncated) { assert.equal(result.outcome, null); assert.equal(result.appendedPlies, protocol.config.maxAdditionalPlies); }
}
function checkAppendAudit(audit, unit, identity, result, resultSha256) {
  assert.equal(audit.schema, `${PREFIX}-native-audit-v1`);
  assert.equal(audit.status, 'PASS_NATIVE_APPEND_QUALIFICATION_UNIT_PROVENANCE', 'Append audit status mismatch');
  assert.equal(audit.identity, identity); assert.equal(audit.unitIdentity, hashValue({ identity, unit }), 'Append audit unit identity mismatch');
  assert.equal(audit.kind, unit.inheritedTerminal ? 'inherited-parent-native-audit' : 'replayed-suffix-from-parent-native-audit', 'Append audit kind mismatch');
  assert.equal(audit.parentResultSha256, unit.parentResult.sha256); assert.equal(audit.parentAuditSha256, unit.parentAudit.sha256);
  assert.equal(audit.parentFinalStateSha256, unit.parentFinalStateSha256); assert.equal(audit.parentActionsSha256, unit.parentActionsSha256);
  assert.equal(audit.resultSha256, resultSha256); assert.equal(audit.prefixActions, unit.prefixActions);
  assert.equal(audit.suffixActions, result.suffixActions.length, 'Append audit suffix count mismatch');
  assert.equal(audit.terminal, result.terminal); assert.equal(audit.actorShare, result.outcome?.actorShare ?? null);
}
async function prepare() {
  assert(option('--config'), 'An explicit --config is required');
  const configPath = resolve(option('--config')), config = await json(configPath), fixture = config.recoveryFixture === true;
  assert.equal(config.schema, `${PREFIX}-config-v1`);
  assert(Number.isInteger(config.maxAdditionalPlies) && config.maxAdditionalPlies > 0 && config.maxAdditionalPlies <= 512);
  assert.equal(config.maxTotalContinuedPlies, (fixture ? config.fixtureParentMaximumPlies : 256) + config.maxAdditionalPlies);
  assert(config.maxTotalContinuedPlies <= 768);
  assert(Number.isInteger(config.maxWallSeconds) && config.maxWallSeconds > 0 && config.maxWallSeconds <= 3600);
  assert(Number.isInteger(config.workerWallSeconds) && config.workerWallSeconds >= 10 && config.workerWallSeconds <= 300);
  if (!fixture) assert.equal(config.workerWallSeconds, 60);
  assert(config.expectedParentProtocolSha256 && config.expectedParentVerificationSha256);
  assert(!await json(resolve(run, 'protocol.json'), true), 'Append preparation requires a fresh directory');
  const parentRoot = resolve(config.parentRoot), protocolPath = resolve(parentRoot, 'protocol.json'), verificationPath = resolve(parentRoot, 'verification.json');
  assert.equal(await hashFile(protocolPath), config.expectedParentProtocolSha256);
  assert.equal(await hashFile(verificationPath), config.expectedParentVerificationSha256);
  const parent = unseal(await json(protocolPath)), proof = unseal(await json(verificationPath)), parentIdentity = hashValue(parent);
  assert.equal(parent.schema, 'lifeline-teacher-qualification-protocol-v3');
  assert.equal(Boolean(parent.config.recoveryFixture), fixture, 'Parent fixture marker mismatch'); assert.equal(parent.config.maxContinuedPlies, fixture ? config.fixtureParentMaximumPlies : 256);
  assert.equal(proof.schema, 'lifeline-teacher-qualification-verification-v3'); assert.equal(proof.identity, parentIdentity);
  assert.equal(proof.status, fixture ? 'COMPLETE_RECOVERY_FIXTURE_CONTINUATIONS_AND_NATIVE_REPLAY' : 'COMPLETE_48_QUALIFICATION_CONTINUATIONS_AND_NATIVE_REPLAY');
  assert.equal(proof.evidenceTier, fixture ? 'RECOVERY-FIXTURE' : 'TRAIN_DEVELOPMENT_QUALIFICATION');
  assert.equal(proof.completed, 48); assert.equal(proof.audited, 48); assert.equal(proof.qualificationGate.passed, false);
  assert.equal(parent.units.length, 48); assert.equal(parent.selections.length, 8);
  parentIdentityMatches(proof, parent);
  assert.equal(parent.teacherLeafContractIdentity, leafContractIdentity); assert.deepEqual(parent.teacherLeafEvaluationContract, LEAF_EVALUATION_CONTRACT);
  assert.equal(parent.proposalStrategyIdentity, proposalStrategyIdentity); assert.deepEqual(parent.proposalStrategy, PROPOSAL_STRATEGY);
  assert.equal(await hashFile(parent.teacherCore.path), parent.teacherCore.sha256);
  const files = { [configPath]: await hashFile(configPath), [protocolPath]: config.expectedParentProtocolSha256, [verificationPath]: config.expectedParentVerificationSha256 };
  let recoveryVerification = null;
  if (!fixture) {
    assert(option('--recovery-verification'), 'Real append preparation requires a current passed recovery verification');
    const path = resolve(option('--recovery-verification')), receipt = await json(path);
    assert.equal(receipt.schema, 'lifeline-teacher-qualification-append-recovery-verification-v1');
    assert.equal(receipt.status, 'PASS_BOUNDED_APPEND_QUALIFICATION_RECOVERY'); assert.equal(receipt.evidenceTier, 'RECOVERY-FIXTURE');
    assert.equal(receipt.sourceHashesUnchanged, true);
    assert(Number.isFinite(receipt.elapsedMs) && receipt.elapsedMs >= 0 && receipt.elapsedMs <= receipt.maximumFixtureWallMs && receipt.maximumFixtureWallMs <= 180000);
    assert.equal(receipt.completed, 48); assert.equal(receipt.audited, 48);
    assert(Number.isInteger(receipt.inheritedTerminals) && receipt.inheritedTerminals > 0);
    assert(Number.isInteger(receipt.continuedUnits) && receipt.continuedUnits > 0); assert.equal(receipt.inheritedTerminals + receipt.continuedUnits, 48);
    const expectedRecoverySources = [SELF, ...['multiplayer-teacher-qualification-append-launch-v1.mjs',
      'supervise-three-player-job.mjs', 'multiplayer-data-deadline-guard.mjs', 'multiplayer-fixed-teacher-launch-v1.mjs',
      'multiplayer-data-lib.mjs', 'multiplayer-late-data-lib.mjs', 'multiplayer-teacher-qualification-lib.mjs',
      'multiplayer-fixed-teacher-v3.mjs', 'multiplayer-heuristic-value-v2.mjs',
      'verify-multiplayer-teacher-qualification-append-recovery-v1.mjs'].map(name => resolve(ROOT, 'web/tools', name))].sort();
    const recoverySources = Object.entries(receipt.sourceHashes).map(([sourcePath, expected]) => [resolve(sourcePath.startsWith('file:') ? fileURLToPath(sourcePath) : sourcePath), expected]);
    assert.deepEqual(recoverySources.map(([path]) => path).sort(), expectedRecoverySources, 'Incomplete append recovery source coverage');
    for (const [sourcePath, expected] of recoverySources) assert.equal(await hashFile(sourcePath), expected, 'Append recovery source drift');
    const requiredChecks = ['occupied-host-port-rejected-before-new-budget', 'duplicate-launch-no-stop', 'pause-resume-new-original-budget-identical',
      'durable-inherited-result-crash-recovery', 'durable-suffix-action-crash-recovery', 'durable-audit-crash-recovery', 'monotonic-counters',
      'partial-write-quarantined', 'clean-and-recovered-results-byte-identical', 'completed-rerun-preserves-bytes', 'inherited-terminals-have-zero-suffix-actions',
      'resealed-invalid-append-audit-status-rejected', 'resealed-invalid-append-audit-unit-identity-rejected',
      'resealed-invalid-append-audit-kind-rejected', 'resealed-invalid-append-audit-suffix-count-rejected', 'old-checkpoint-schema-rejected',
      'resealed-invalid-suffix-actor-rejected', 'parent-result-drift-rejected', 'parent-audit-drift-rejected', 'expired-new-original-budget-rejected',
      'explicit-stop-before-inheritance-or-suffix', 'transport-dispatched-without-pid-ack-fails-closed-with-stop',
      'supervisor-death-reaps-child-and-resumes-suffix', 'all-parent-protocol-results-audits-byte-identical', 'fixture-marker-cannot-masquerade-as-real-qualification'];
    assert(Array.isArray(receipt.checks)); for (const check of requiredChecks) assert(receipt.checks.includes(check), `Missing append recovery check: ${check}`);
    files[path] = await hashFile(path); recoveryVerification = { path, sha256: files[path] };
  }
  for (const [path, expected] of Object.entries({ ...parent.files, ...parent.implementations })) { assert.equal(await hashFile(path), expected, `Parent source/input drift: ${path}`); files[path] = expected; }
  for (const [path, expected] of Object.entries(parent.frozen)) assert.equal(await hashFile(resolve(parentRoot, 'frozen', path)), expected);
  assert.equal(proof.resultRefs.length, 48); assert.equal(proof.auditRefs.length, 48);
  assert.equal(new Set(proof.resultRefs.map(row => row.id)).size, 48); assert.equal(new Set(proof.auditRefs.map(row => row.id)).size, 48);
  const units = [], results = [];
  for (const unit of parent.units) {
    const resultRef = proof.resultRefs.find(row => row.id === unit.id), auditRef = proof.auditRefs.find(row => row.id === unit.id); assert(resultRef && auditRef);
    const resultPath = resolve(parentRoot, resultRef.path), auditPath = resolve(parentRoot, auditRef.path);
    assert.equal(await hashFile(resultPath), resultRef.sha256); assert.equal(await hashFile(auditPath), auditRef.sha256);
    const result = unseal(await json(resultPath)), audit = unseal(await json(auditPath)); checkParentResult(result, parent, unit, parentIdentity, fixture);
    const sourceSelection = parent.selections.find(selected => selected.sampleId === unit.sampleId); assert(sourceSelection);
    assert.equal(result.sourceStateSha256, sourceSelection.sourceStateSha256);
    assert.equal(audit.status, 'PASS_NATIVE_QUALIFICATION_UNIT_REPLAY'); assert.equal(audit.identity, parentIdentity);
    assert.equal(audit.resultSha256, resultRef.sha256); assert.equal(audit.actions, result.actions.length);
    assert.equal(audit.terminal, result.terminal); assert.equal(audit.actorShare, result.outcome?.actorShare ?? null);
    files[resultPath] = resultRef.sha256; files[auditPath] = auditRef.sha256; results.push(result);
    units.push({ ...unit, sourceStateSha256: result.sourceStateSha256, parentResult: { path: resultPath, sha256: resultRef.sha256 }, parentAudit: { path: auditPath, sha256: auditRef.sha256 },
      parentFinalStateSha256: hashValue(result.finalState), parentActionsSha256: hashValue(result.actions), parentContinuedPlies: result.continuedPlies,
      prefixActions: result.actions.length, inheritedTerminal: result.terminal });
  }
  assert.deepEqual(qualificationSummary(results), Object.fromEntries(Object.entries(proof.qualificationGate).filter(([key]) => key !== 'status')));
  assert(units.some(unit => !unit.inheritedTerminal), 'No truncated parent unit requires append');
  await mkdir(run, { recursive: true }); const frozen = await freezeLateSnapshot(parentRoot, run); assert.deepEqual(frozen, parent.frozen);
  const implementations = {};
  for (const path of [SELF, resolve(ROOT, 'web/tools/multiplayer-teacher-qualification-append-launch-v1.mjs'), resolve(ROOT, 'web/tools/multiplayer-teacher-qualification-lib.mjs'),
    resolve(ROOT, 'web/tools/multiplayer-fixed-teacher-v3.mjs'), resolve(ROOT, 'web/tools/multiplayer-heuristic-value-v2.mjs'), resolve(ROOT, 'web/tools/multiplayer-data-lib.mjs'),
    resolve(ROOT, 'web/tools/multiplayer-late-data-lib.mjs'), resolve(ROOT, 'web/tools/multiplayer-fixed-teacher-launch-v1.mjs'), resolve(ROOT, 'web/tools/supervise-three-player-job.mjs'), resolve(ROOT, 'web/tools/multiplayer-data-deadline-guard.mjs')]) implementations[path] = await hashFile(path);
  const protocol = { schema: `${PREFIX}-protocol-v1`, config, dataRoot: parent.dataRoot, dataIdentity: parent.dataIdentity,
    selectionSha256: parent.selectionSha256, selections: parent.selections, units, teacherProtocolIdentity: parent.teacherProtocolIdentity,
    teacherCore: parent.teacherCore, teacherLeafContractIdentity: parent.teacherLeafContractIdentity, teacherLeafEvaluationContract: parent.teacherLeafEvaluationContract,
    teacherLeafSettings: parent.teacherLeafSettings, proposalStrategy: parent.proposalStrategy, proposalStrategyIdentity: parent.proposalStrategyIdentity,
    parentQualification: { root: parentRoot, protocolPath, protocolSha256: config.expectedParentProtocolSha256, protocolIdentity: parentIdentity,
      verificationPath, verificationSha256: config.expectedParentVerificationSha256 },
    responseContract: parent.responseContract, recoveryVerification, files, implementations, frozen,
    continuationContract: 'The same 48 units and first choices. Inherit immutable natural-terminal parent proofs; only continue parent-native-audited truncated final states. No old policy decision is repeated. New absolute budget belongs only to this append protocol.',
    auditContract: 'Parent native audit proves the unchanged prefix. New native audit replays only newly appended suffix from the audited parent finalState, then checks exact native terminal outcome. Inherited terminals are provenance-checked, not rescored.' };
  await immutable(resolve(run, 'protocol.json'), seal(protocol));
  await writeFile(resolve(run, 'supervised-job.json'), JSON.stringify({ schema: 'lifeline-supervised-job-v1',
    command: [process.execPath, SELF, 'run', '--root', run], cwd: ROOT, run_root: run,
    identity_files: [resolve(run, 'protocol.json'), ...Object.keys(implementations), ...Object.keys(files), ...Object.keys(frozen).map(path => resolve(run, 'frozen', path))],
    max_wall_seconds: config.maxWallSeconds, worker_wall_seconds: config.workerWallSeconds, stop_grace_seconds: 3, poll_ms: 200, max_restarts: 3, max_no_progress_exits: 3 }, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: 'PREPARED_APPEND_QUALIFICATION_NOT_RUN', run, identity: hashValue(protocol), inherited: units.filter(unit => unit.inheritedTerminal).length, toContinue: units.filter(unit => !unit.inheritedTerminal).length }));
}
async function worker() {
  const release = await lease(run), started = performance.now(); let identity, protocol, actions = 0, completed = 0, audited = 0;
  const progress = status => atomic(resolve(run, 'progress.json'), { status, identity, progress_units: actions + completed + audited, actions, completed, audited });
  try {
    protocol = unseal(await json(resolve(run, 'protocol.json'))); assert.equal(protocol.schema, `${PREFIX}-protocol-v1`); identity = hashValue(protocol);
    assert.equal(protocol.teacherLeafContractIdentity, leafContractIdentity); assert.equal(protocol.proposalStrategyIdentity, proposalStrategyIdentity);
    for (const [path, expected] of Object.entries({ ...protocol.files, ...protocol.implementations })) assert.equal(await hashFile(path), expected, `Append parent/source/input drift: ${path}`);
    assert(process.env.LIFELINE_SUPERVISOR_ATTEMPT, 'Append qualification requires independent supervision');
    const budget = unseal(await json(resolve(run, 'absolute-budget.json')));
    assert.equal(budget.noResumeBudgetExtension, true); assert.equal(budget.jobSha256, await hashFile(resolve(run, 'supervised-job.json')));
    assert.equal(budget.protocolSha256, await hashFile(resolve(run, 'protocol.json')));
    assert(Number.isSafeInteger(budget.originalDeadlineEpochMs) && Date.now() < budget.originalDeadlineEpochMs, 'Original append budget exhausted');
    await quarantineLateTemps(run); assert.deepEqual(unseal(await json(resolve(run, 'frozen-files.json'))), protocol.frozen);
    // Restore every durable count before publishing readiness, then load runtime.
    for (const unit of protocol.units) {
      const directory = resolve(run, 'units', unit.id), resultPath = resolve(directory, 'result.json'), rawResult = await json(resultPath, true);
      if (rawResult) { const result = unseal(rawResult); checkResult(result, protocol, unit, identity); actions += result.suffixActions.length; completed++; }
      else {
        const raw = await json(resolve(directory, 'checkpoint.json'), true);
        if (raw) {
          const cp = unseal(raw); assert(!unit.inheritedTerminal); assert.equal(cp.schema, `${PREFIX}-unit-checkpoint-v1`);
          assert.equal(cp.identity, identity); assert.equal(cp.unitIdentity, hashValue({ identity, unit }));
          assert.equal(cp.parentFinalStateSha256, unit.parentFinalStateSha256); assert.equal(cp.parentActionsSha256, unit.parentActionsSha256);
          assert(Array.isArray(cp.suffixActions) && cp.suffixActions.length <= protocol.config.maxAdditionalPlies); actions += cp.suffixActions.length;
        }
      }
      const rawAudit = await json(resolve(directory, 'canonical-audit.json'), true);
      if (rawAudit) { assert(rawResult); checkAppendAudit(unseal(rawAudit), unit, identity, unseal(rawResult), await hashFile(resultPath)); audited++; }
    }
    await progress('RUNNING');
    const { runtime, source } = await loadLateRuntime(run), manifest = await json(resolve(source, 'assets/research-ai/multiplayer-v1/manifest.json'));
    const simple = manifest.models.find(row => row.id === 'multiplayer-easy-v1'); assert(simple);
    const control = async () => {
      if (Date.now() >= budget.originalDeadlineEpochMs) await writeFile(resolve(run, 'STOP'), 'Original append deadline reached.\n', { flag: 'a' });
      for (const [name, status] of [['STOP','STOPPED'],['PAUSE','PAUSED']]) if (await marker(name)) throw new ControlStop(status);
      if (performance.now() - started >= protocol.config.workerWallSeconds * 1000 - 5000) throw new ControlStop('YIELDED');
    };
    const fixtureCrash = async (stage, count) => {
      if (!protocol.config.recoveryFixture || Number(option(`--crash-after-${stage}`, -1)) !== count || await marker(`test-crashed-${stage}`)) return;
      await writeFile(resolve(run, `test-crashed-${stage}`), `after durable ${stage}\n`); process.exit(86);
    };
    const resultRows = [], resultRefs = [], auditRefs = [];
    for (const unit of protocol.units) {
      const directory = resolve(run, 'units', unit.id); await mkdir(directory, { recursive: true });
      const resultPath = resolve(directory, 'result.json'), cpPath = resolve(directory, 'checkpoint.json'), unitIdentity = hashValue({ identity, unit });
      const parent = unseal(await json(unit.parentResult.path));
      assert.equal(hashValue(parent.finalState), unit.parentFinalStateSha256); assert.equal(hashValue(parent.actions), unit.parentActionsSha256);
      const prior = await json(resultPath, true); let result;
      if (prior) { result = unseal(prior); checkResult(result, protocol, unit, identity); }
      else {
        await control(); let engine = null, suffix = [], finalState, outcome, terminal;
        if (unit.inheritedTerminal) { finalState = parent.finalState; outcome = parent.outcome; terminal = true; }
        else {
          engine = restoreEngine(runtime, parent.finalState); assert.equal(hashValue(runtime.serializeEngineState(engine)), unit.parentFinalStateSha256);
          const medium = await runtime.createMediumRuntime(engine), raw = await json(cpPath, true), cp = raw ? unseal(raw) : null;
          if (cp) {
            assert.equal(cp.schema, `${PREFIX}-unit-checkpoint-v1`); assert.equal(cp.identity, identity); assert.equal(cp.unitIdentity, unitIdentity);
            assert.equal(cp.parentFinalStateSha256, unit.parentFinalStateSha256); assert.equal(cp.parentActionsSha256, unit.parentActionsSha256);
            suffix = cp.suffixActions; assert(suffix.length <= protocol.config.maxAdditionalPlies);
            for (const action of suffix) {
              await control();
              assert(!engine.gameOver); assert.equal(action.actor, engine.currentPlayer); assert.equal(action.beforeHash, hashValue(runtime.serializeEngineState(engine)));
              if (action.point === null) assert.equal(engine.getLegalMoves().length, 0);
              assert((action.point === null ? engine.skipTurn() : engine.playMove(action.point)).success);
              assert.equal(action.afterHash, hashValue(runtime.serializeEngineState(engine)));
            }
            assert.deepEqual(runtime.serializeEngineState(engine), cp.state);
          }
          while (!engine.gameOver && suffix.length < protocol.config.maxAdditionalPlies) {
            await control(); const actor = engine.currentPlayer, beforeHash = hashValue(runtime.serializeEngineState(engine));
            const point = rankLinear(runtime, engine, actor === unit.actor || unit.response === 'medium' ? medium.policySpec : simple);
            if (point === null) assert.equal(engine.getLegalMoves().length, 0);
            assert((point === null ? engine.skipTurn() : engine.playMove(point)).success);
            const state = runtime.serializeEngineState(engine); suffix.push({ actor, point, beforeHash, afterHash: hashValue(state) });
            await atomic(cpPath, seal({ schema: `${PREFIX}-unit-checkpoint-v1`, identity, unitIdentity,
              parentFinalStateSha256: unit.parentFinalStateSha256, parentActionsSha256: unit.parentActionsSha256, suffixActions: suffix, state }));
            actions++; await progress('RUNNING'); await fixtureCrash('actions', actions);
            if (protocol.config.recoveryFixture && protocol.config.fixtureActionDelayMs) await new Promise(done => setTimeout(done, protocol.config.fixtureActionDelayMs));
          }
          await control(); finalState = runtime.serializeEngineState(engine); terminal = engine.gameOver; outcome = terminalOutcome(runtime, engine, unit.actor);
        }
        result = { schema: `${PREFIX}-unit-v1`, identity, unitIdentity, ...unit, suffixActions: suffix,
          appendedPlies: suffix.length, continuedPlies: unit.parentContinuedPlies + suffix.length, terminal, truncated: !terminal, outcome, finalState };
        checkResult(result, protocol, unit, identity); await immutable(resultPath, seal(result)); completed++; await fixtureCrash('results', completed);
      }
      resultRows.push(result); resultRefs.push({ id: unit.id, path: `units/${unit.id}/result.json`, sha256: await hashFile(resultPath) }); await progress('RUNNING');
    }
    for (const result of resultRows) {
      const unit = protocol.units.find(unit => unit.id === result.id), auditPath = resolve(run, 'units', result.id, 'canonical-audit.json');
      const resultRef = resultRefs.find(row => row.id === result.id), prior = await json(auditPath, true);
      if (prior) {
        checkAppendAudit(unseal(prior), unit, identity, result, resultRef.sha256);
      } else {
        await control(); const parent = unseal(await json(unit.parentResult.path)), parentAudit = unseal(await json(unit.parentAudit.path));
        assert.equal(parentAudit.resultSha256, unit.parentResult.sha256);
        if (unit.inheritedTerminal) { assert.deepEqual(result.finalState, parent.finalState); assert.deepEqual(result.outcome, parent.outcome); assert.equal(result.suffixActions.length, 0); }
        else {
          const engine = canonicalEngine(runtime, parent.finalState); assert.equal(hashValue(runtime.serializeEngineState(engine)), unit.parentFinalStateSha256);
          for (const action of result.suffixActions) {
            await control(); assert(!engine.gameOver); assert.equal(action.actor, engine.currentPlayer); assert.equal(action.beforeHash, hashValue(runtime.serializeEngineState(engine)));
            if (action.point === null) assert.equal(engine.getLegalMoves().length, 0);
            assert((action.point === null ? engine.skipTurn() : engine.playMove(action.point)).success);
            assert.equal(action.afterHash, hashValue(runtime.serializeEngineState(engine)));
          }
          assert.deepEqual(runtime.serializeEngineState(engine), result.finalState); assert.equal(engine.gameOver, result.terminal);
          assert.deepEqual(terminalOutcome(runtime, engine, unit.actor), result.outcome);
        }
        await immutable(auditPath, seal({ schema: `${PREFIX}-native-audit-v1`, status: 'PASS_NATIVE_APPEND_QUALIFICATION_UNIT_PROVENANCE', identity,
          unitIdentity: result.unitIdentity, kind: unit.inheritedTerminal ? 'inherited-parent-native-audit' : 'replayed-suffix-from-parent-native-audit',
          parentResultSha256: unit.parentResult.sha256, parentAuditSha256: unit.parentAudit.sha256, parentFinalStateSha256: unit.parentFinalStateSha256,
          parentActionsSha256: unit.parentActionsSha256, resultSha256: resultRef.sha256, prefixActions: unit.prefixActions,
          suffixActions: result.suffixActions.length, terminal: result.terminal, actorShare: result.outcome?.actorShare ?? null }));
        audited++; await fixtureCrash('audits', audited);
      }
      auditRefs.push({ id: result.id, path: `units/${result.id}/canonical-audit.json`, sha256: await hashFile(auditPath) }); await progress('RUNNING');
    }
    await control(); const summary = qualificationSummary(resultRows), inheritedTerminals = protocol.units.filter(unit => unit.inheritedTerminal).length;
    await immutable(resolve(run, 'verification.json'), seal({ schema: `${PREFIX}-verification-v1`, identity,
      status: protocol.config.recoveryFixture ? FIXTURE_STATUS : STATUS, evidenceTier: protocol.config.recoveryFixture ? 'RECOVERY-FIXTURE' : 'TRAIN_DEVELOPMENT_APPEND_QUALIFICATION',
      dataIdentity: protocol.dataIdentity, selectionSha256: protocol.selectionSha256, teacherProtocolIdentity: protocol.teacherProtocolIdentity,
      teacherCore: protocol.teacherCore, teacherLeafContractIdentity: protocol.teacherLeafContractIdentity, teacherLeafSettings: protocol.teacherLeafSettings,
      proposalStrategy: protocol.proposalStrategy, proposalStrategyIdentity: protocol.proposalStrategyIdentity, parentQualification: protocol.parentQualification,
      completed, audited, actions, inheritedTerminals, continuedUnits: 48 - inheritedTerminals, suffixReplayedUnits: 48 - inheritedTerminals, resultRefs, auditRefs,
      qualificationGate: { status: summary.passed ? 'PASS_DEVELOPMENT_TEACHER_QUALIFICATION' : 'FAIL_DEVELOPMENT_TEACHER_QUALIFICATION', ...summary },
      boundary: 'New append protocol with immutable failed parent proof. Native prefix evidence inherited; only suffix replayed here. Same original 48 units and first choices. No independent heldout strength, fitting or promotion.' }));
    await progress('COMPLETE'); console.log(JSON.stringify({ status: protocol.config.recoveryFixture ? FIXTURE_STATUS : STATUS, completed, audited, actions, inheritedTerminals, passed: summary.passed }));
  } catch (error) { if (error instanceof ControlStop) { await progress(error.status); process.exitCode = 75; } else { if (identity) await progress('FATAL').catch(() => {}); throw error; } }
  finally { await release(); }
}
try { if (process.argv[2] === 'prepare') await prepare(); else if (process.argv[2] === 'run') await worker(); else throw new Error('Expected prepare or run'); }
catch (error) { console.error(error.stack); process.exitCode = error.code === 'EADDRINUSE' ? 76 : 78; }
