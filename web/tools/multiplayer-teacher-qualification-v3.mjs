// Fixed training-state teacher qualification. No label generation or model fitting.
// Real jobs cannot be prepared until the separately reviewed label protocol exists.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, unseal, seal, sha, atomic, immutable, lease, restoreEngine } from './multiplayer-data-lib.mjs';
import { freezeLateSnapshot, loadLateRuntime, quarantineLateTemps } from './multiplayer-late-data-lib.mjs';
import { LEAF_EVALUATION_CONTRACT, leafContractIdentity, PROPOSAL_STRATEGY, proposalStrategyIdentity } from './multiplayer-fixed-teacher-v3.mjs';
import { qualificationDataContract, selectQualificationSamples, hashValue, pointKey, rankLinear,
  canonicalEngine, terminalOutcome, qualificationSummary, variants, responses } from './multiplayer-teacher-qualification-lib.mjs';
const SELF = fileURLToPath(import.meta.url), ROOT = resolve(dirname(SELF), '../..');
const option = (name, fallback) => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback;
const run = resolve(option('--root', 'local_artifacts/multiplayer-20261023/teacher-qualification-v3'));
const hashFile = async file => sha(await readFile(file));
const marker = async name => Boolean(await readFile(resolve(run, name)).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error)));
class ControlStop extends Error { constructor(status) { super(status); this.status = status; } }

async function prepare() {
  assert(option('--config'), 'An explicit reviewed --config is required');
  const configPath = resolve(option('--config')), config = await json(configPath);
  assert.equal(config.schema, 'lifeline-teacher-qualification-config-v3');
  assert(!config.recoveryFixture, 'Real preparation cannot use recovery-fixture metadata');
  assert.equal(config.maxContinuedPlies, 256, 'The frozen continuation cap cannot be lowered');
  assert(Number.isInteger(config.maxWallSeconds) && config.maxWallSeconds > 0 && config.maxWallSeconds <= 3600,
    'Qualification wall budget must be explicitly reviewed; no default budget');
  assert(Number.isInteger(config.workerWallSeconds) && config.workerWallSeconds >= 30 && config.workerWallSeconds <= 300);
  assert(config.expectedTeacherProtocolSha256 && config.expectedTeacherVerificationSha256,
    'Future label identities are mandatory; cost calibration is not a label protocol');
  assert(!await json(resolve(run, 'protocol.json'), true), 'Qualification preparation requires a fresh directory');
  const selectionPath = resolve(config.selectionPath), selectionRaw = await readFile(selectionPath), selection = unseal(JSON.parse(selectionRaw));
  assert.equal(selection.schema, 'lifeline-teacher-trial-and-qualification-selection-v1');
  for (const [file, expected] of Object.entries({ ...selection.inputFiles, ...selection.sourceHashes })) assert.equal(await hashFile(file), expected);
  const contract = await qualificationDataContract(selection), fixed = selectQualificationSamples(contract);
  assert.deepEqual(fixed.trial, selection.trial); assert.deepEqual(fixed.qualification, selection.qualification);
  const teacherRoot = resolve(config.teacherRoot), teacherProtocolPath = resolve(teacherRoot, 'protocol.json');
  const teacherVerificationPath = resolve(teacherRoot, 'verification.json'), teacherProtocolRaw = await readFile(teacherProtocolPath);
  assert.equal(sha(teacherProtocolRaw), config.expectedTeacherProtocolSha256);
  assert.equal(await hashFile(teacherVerificationPath), config.expectedTeacherVerificationSha256);
  const teacherProtocol = unseal(JSON.parse(teacherProtocolRaw)), teacherVerification = unseal(await json(teacherVerificationPath));
  assert.equal(teacherProtocol.schema, 'lifeline-fixed-teacher-protocol-v3');
  assert.equal(teacherProtocol.config.mode, 'labels'); assert(!teacherProtocol.config.singleRoot);
  assert.equal(teacherProtocol.config.labelScope, 'trial'); assert(!teacherProtocol.config.fixture);
  assert.equal(teacherProtocol.leafContractIdentity, leafContractIdentity);
  assert.deepEqual(teacherProtocol.leafEvaluationContract, LEAF_EVALUATION_CONTRACT);
  assert.deepEqual(teacherProtocol.proposalStrategy, PROPOSAL_STRATEGY); assert.equal(teacherProtocol.proposalStrategyIdentity, proposalStrategyIdentity);
  assert.equal(teacherProtocol.teacherCore.path, resolve(ROOT, 'web/tools/multiplayer-fixed-teacher-v3.mjs'));
  assert.equal(teacherProtocol.teacherCore.sha256, teacherProtocol.implementations[teacherProtocol.teacherCore.path]);
  assert.equal(teacherProtocol.selectionSha256, sha(selectionRaw));
  assert.equal(teacherVerification.schema, 'lifeline-fixed-teacher-verification-v3');
  assert.equal(teacherVerification.evidenceTier, 'TRAIN-TRIAL-LABELS');
  assert.equal(teacherVerification.leafContractIdentity, leafContractIdentity);
  assert.deepEqual(teacherVerification.teacherCore, teacherProtocol.teacherCore);
  assert.deepEqual(teacherVerification.proposalStrategy, PROPOSAL_STRATEGY);
  assert.equal(teacherVerification.proposalStrategyIdentity, proposalStrategyIdentity);
  assert.equal(teacherVerification.status, 'COMPLETE_FIXED_TEACHER_V3_JOB'); assert.equal(teacherVerification.mode, 'labels');
  const teacherIdentity = hashValue(teacherProtocol); assert.equal(teacherVerification.identity, teacherIdentity);
  assert(Array.isArray(teacherVerification.artifactRefs) && teacherVerification.artifactRefs.length > 0);
  for (const ref of teacherVerification.artifactRefs) assert.equal(await hashFile(resolve(teacherRoot, ref.path)), ref.sha256,
    'Teacher proposal/cell/label artifact differs from completed trial verification');
  assert.deepEqual(teacherProtocol.selections.map(row => row.sampleId).sort(), selection.trial.map(row => row.sampleId).sort(),
    'The fixed sixteen trial states may not be replaced after seeing labels');
  const files = { ...contract.files, [configPath]: await hashFile(configPath), [selectionPath]: sha(selectionRaw),
    [teacherProtocolPath]: sha(teacherProtocolRaw), [teacherVerificationPath]: await hashFile(teacherVerificationPath) };
  for (const [file, expected] of Object.entries({ ...teacherProtocol.files, ...teacherProtocol.implementations })) {
    assert.equal(await hashFile(file), expected, `Frozen teacher source/input drift: ${file}`); files[file] = expected;
  }
  const labels = new Map(), proposals = new Map(), trialCoverage = [];
  for (const selected of selection.trial) {
    const labelPath = resolve(teacherRoot, 'units', selected.sampleId, 'label.json');
    const proposalPath = resolve(teacherRoot, 'units', selected.sampleId, 'proposal.json');
    const proposalRaw = await readFile(proposalPath), proposalRecord = unseal(JSON.parse(proposalRaw));
    assert.equal(proposalRecord.schema, 'lifeline-fixed-teacher-proposal-record-v3');
    assert.equal(proposalRecord.leafContractIdentity, leafContractIdentity);
    assert.equal(proposalRecord.identity, teacherIdentity); files[proposalPath] = sha(proposalRaw);
    const proposal = proposalRecord.proposal; proposals.set(selected.sampleId, proposal);
    assert.equal(proposal.schema, 'lifeline-fixed-candidate-proposals-v3');
    assert.equal(proposal.leafContractIdentity, leafContractIdentity);
    assert.equal(proposal.proposalStrategyIdentity, proposalStrategyIdentity); assert.deepEqual(proposal.proposalStrategy, PROPOSAL_STRATEGY);
    assert.equal(proposal.sourceIdentity, selected.sourceStateSha256);
    const record = await json(labelPath, true), label = record ? unseal(record).label : null;
    if (record) {
      assert.equal(unseal(record).schema, 'lifeline-fixed-teacher-label-record-v3');
      assert.equal(unseal(record).leafContractIdentity, leafContractIdentity);
      assert.equal(unseal(record).identity, teacherIdentity); assert.equal(unseal(record).calibrationOnly, false);
      assert.equal(label.schema, 'lifeline-fixed-candidate-label-v3'); assert.equal(label.teacherIdentity, proposal.teacherIdentity);
      assert.equal(label.leafContractIdentity, leafContractIdentity);
      assert.equal(label.proposalStrategyIdentity, proposalStrategyIdentity);
      assert.equal(label.sourceIdentity, proposal.sourceIdentity);
      assert.deepEqual(label.horizons, teacherProtocol.config.horizons); assert.deepEqual(label.responses, teacherProtocol.config.responses);
      files[labelPath] = await hashFile(labelPath);
    }
    const eligible = Boolean(label?.complete && label.eligible && !label.selectedPass && Array.isArray(label.selectedPoint));
    trialCoverage.push({ sampleId: selected.sampleId, playerCount: selected.playerCount, complete: label?.complete ?? false,
      eligible, selectedPass: label?.selectedPass ?? null, ineligibleReason: label ? label.ineligibleReason : 'missing-complete-label' });
    if (eligible) labels.set(selected.sampleId, label);
  }
  assert(labels.size >= 12, 'At least twelve eligible complete trial labels required; missing labels are not medium fallbacks');
  for (const count of [3, 4, 5, 6]) assert(trialCoverage.filter(row => row.playerCount === count && row.eligible).length >= 2);
  assert(selection.qualification.every(row => labels.has(row.sampleId)),
    'All eight fixed qualification states require eligible placement labels; PASS/incomplete labels cannot trigger replacement');
  await mkdir(run, { recursive: true });
  const frozen = await freezeLateSnapshot(teacherRoot, run);
  assert.equal(frozen['GameEngine.js'], contract.manifest.config.expectedGameEngineSha256, 'Qualification and data must use the same rules');
  const { runtime } = await loadLateRuntime(run), selections = [];
  for (const selected of selection.qualification) {
    const episode = contract.train.find(row => row.episode.id === selected.trajectoryId).episode;
    const sample = episode.samples.find(sample => sample.sampleId === selected.sampleId); assert.equal(hashValue(sample), selected.sampleSha256);
    const engine = restoreEngine(runtime, sample.state), proposal = proposals.get(selected.sampleId), label = labels.get(selected.sampleId);
    assert.equal(hashValue(runtime.serializeEngineState(engine)), proposal.sourceIdentity);
    assert.equal(proposal.actor, sample.actor); assert.equal(sample.actor, engine.currentPlayer);
    const medium = proposal.suggestions.find(row => row.origin === 'medium-linear');
    const gnn = proposal.suggestions.find(row => row.origin === 'gnn-v4-placement-argmax'); assert(medium && gnn);
    const firstChoices = { teacher: label.selectedPoint, medium: medium.point, gnn: gnn.point };
    const legal = new Set(engine.getLegalMoves().map(row => pointKey(row.point)));
    for (const point of Object.values(firstChoices)) assert(point === null ? legal.size === 0 : legal.has(pointKey(point)), 'First choice must be legal; missing answers cannot imply PASS');
    selections.push({ ...selected, actor: sample.actor, firstChoices, teacherIdentity: proposal.teacherIdentity,
      teacherLabelSha256: files[resolve(teacherRoot, 'units', selected.sampleId, 'label.json')],
      proposalSha256: files[resolve(teacherRoot, 'units', selected.sampleId, 'proposal.json')] });
  }
  const implementations = {};
  for (const file of [SELF, resolve(ROOT, 'web/tools/multiplayer-teacher-qualification-lib.mjs'),
    resolve(ROOT, 'web/tools/multiplayer-data-lib.mjs'), resolve(ROOT, 'web/tools/multiplayer-late-data-lib.mjs'),
    resolve(ROOT, 'web/tools/multiplayer-teacher-qualification-launch-v3.mjs'), resolve(ROOT, 'web/tools/supervise-three-player-job.mjs'),
    resolve(ROOT, 'web/tools/multiplayer-fixed-teacher-launch-v1.mjs'), resolve(ROOT, 'web/tools/multiplayer-data-deadline-guard.mjs')]) implementations[file] = await hashFile(file);
  const protocol = { schema: 'lifeline-teacher-qualification-protocol-v3', config, selectionSha256: sha(selectionRaw),
    dataRoot: resolve(selection.dataRoot), dataIdentity: contract.manifest.identity, canonicalContract: selection.expected,
    teacherRoot, teacherProtocolIdentity: teacherIdentity, teacherLabelHorizons: teacherProtocol.config.horizons,
    teacherLeafContractIdentity: leafContractIdentity, teacherLeafEvaluationContract: LEAF_EVALUATION_CONTRACT,
    teacherLeafSettings: teacherProtocol.config.leafSettings,
    teacherCore: teacherProtocol.teacherCore, proposalStrategy: PROPOSAL_STRATEGY, proposalStrategyIdentity,
    teacherLabelResponses: teacherProtocol.config.responses, selections, trialCoverage, files, implementations, frozen,
    responseContract: 'After the forced first choice, the source actor always uses medium-linear. Other seats use the selected medium-linear or simple300-linear response. Placement-only argmax; PASS only if no legal placement.',
    units: selections.flatMap(selected => responses.flatMap(response => variants.map(variant => ({
      id: `${selected.sampleId}--${response}--${variant}`, sampleId: selected.sampleId, playerCount: selected.playerCount,
      response, variant, point: selected.firstChoices[variant], actor: selected.actor })))) };
  assert.equal(protocol.units.length, 48);
  await immutable(resolve(run, 'protocol.json'), seal(protocol));
  await writeFile(resolve(run, 'supervised-job.json'), JSON.stringify({ schema: 'lifeline-supervised-job-v1',
    command: [process.execPath, SELF, 'run', '--root', run], cwd: ROOT, run_root: run,
    identity_files: [resolve(run, 'protocol.json'), ...Object.keys(implementations), ...Object.keys(files),
      ...Object.keys(frozen).map(file => resolve(run, 'frozen', file))], max_wall_seconds: config.maxWallSeconds,
    worker_wall_seconds: config.workerWallSeconds, stop_grace_seconds: 3, poll_ms: 200,
    max_restarts: 3, max_no_progress_exits: 3 }, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: 'PREPARED_48_QUALIFICATION_CONTINUATIONS_NOT_RUN', run, identity: hashValue(protocol), units: 48 }));
}

async function worker() {
  const release = await lease(run), started = performance.now(); let identity, protocol, actions = 0, completed = 0, audited = 0;
  const progress = status => atomic(resolve(run, 'progress.json'), { status, identity, progress_units: actions + completed + audited, actions, completed, audited });
  try {
    protocol = unseal(await json(resolve(run, 'protocol.json'))); assert.equal(protocol.schema, 'lifeline-teacher-qualification-protocol-v3'); identity = hashValue(protocol);
    assert.equal(protocol.teacherLeafContractIdentity, leafContractIdentity);
    assert.deepEqual(protocol.teacherLeafEvaluationContract, LEAF_EVALUATION_CONTRACT);
    assert.deepEqual(protocol.proposalStrategy, PROPOSAL_STRATEGY); assert.equal(protocol.proposalStrategyIdentity, proposalStrategyIdentity);
    assert.equal(protocol.teacherCore.sha256, await hashFile(protocol.teacherCore.path));
    for (const [file, expected] of Object.entries({ ...protocol.files, ...protocol.implementations })) assert.equal(await hashFile(file), expected, `Frozen qualification input drift: ${file}`);
    assert(process.env.LIFELINE_SUPERVISOR_ATTEMPT, 'Real qualification requires independent supervision');
    const budget = unseal(await json(resolve(run, 'absolute-budget.json')));
    assert.equal(budget.noResumeBudgetExtension, true); assert.equal(budget.jobSha256, await hashFile(resolve(run, 'supervised-job.json')));
    assert.equal(budget.protocolSha256, await hashFile(resolve(run, 'protocol.json')));
    assert(Number.isSafeInteger(budget.originalDeadlineEpochMs) && Date.now() < budget.originalDeadlineEpochMs, 'Original qualification budget exhausted');
    await quarantineLateTemps(run);
    assert.deepEqual(unseal(await json(resolve(run, 'frozen-files.json'))), protocol.frozen,
      'Frozen runtime index differs from the reviewed qualification protocol');
    const { runtime, source } = await loadLateRuntime(run);
    const manifest = await json(resolve(source, 'assets/research-ai/multiplayer-v1/manifest.json'));
    const simple = manifest.models.find(row => row.id === 'multiplayer-easy-v1'); assert(simple);
    // Reconstruct every durable counter before publishing any progress. Starting
    // at zero on recovery would violate the supervisor's monotonic contract.
    for (const unit of protocol.units) {
      const directory = resolve(run, 'units', unit.id), resultPath = resolve(directory, 'result.json');
      const rawResult = await json(resultPath, true), rawCheckpoint = await json(resolve(directory, 'checkpoint.json'), true);
      const expectedUnitIdentity = hashValue({ identity, unit });
      if (rawResult) {
        const result = unseal(rawResult); assert.equal(result.unitIdentity, expectedUnitIdentity);
        assert.equal(result.schema, 'lifeline-teacher-qualification-unit-v3', 'Qualification result schema mismatch');
        assert.equal(result.identity, identity); assert.equal(result.id, unit.id); actions += result.actions.length; completed++;
      } else if (rawCheckpoint) {
        const checkpoint = unseal(rawCheckpoint); assert.equal(checkpoint.unitIdentity, expectedUnitIdentity);
        assert.equal(checkpoint.schema, 'lifeline-teacher-qualification-unit-checkpoint-v3', 'Qualification checkpoint schema mismatch');
        assert.equal(checkpoint.identity, identity); actions += checkpoint.actions.length;
      }
      const proof = await json(resolve(directory, 'canonical-audit.json'), true);
      if (proof) {
        assert(rawResult); assert.equal(unseal(proof).identity, identity);
        assert.equal(unseal(proof).resultSha256, await hashFile(resultPath)); audited++;
      }
    }
    const control = async () => {
      if (Date.now() >= budget.originalDeadlineEpochMs) await writeFile(resolve(run, 'STOP'), 'Original qualification deadline reached.\n', { flag: 'a' });
      for (const [name, status] of [['STOP', 'STOPPED'], ['PAUSE', 'PAUSED']]) if (await marker(name)) throw new ControlStop(status);
      if (performance.now() - started >= protocol.config.workerWallSeconds * 1000 - 5000) throw new ControlStop('YIELDED');
    };
    const fixtureCrash = async (stage, count) => {
      if (!protocol.config.recoveryFixture || Number(option(`--crash-after-${stage}`, -1)) !== count || await marker(`test-crashed-${stage}`)) return;
      await writeFile(resolve(run, `test-crashed-${stage}`), `after durable ${stage}\n`); process.exit(86);
    };
    const resultRows = [], resultRefs = [], auditRefs = [];
    await progress('RUNNING');
    for (const unit of protocol.units) {
      const directory = resolve(run, 'units', unit.id); await mkdir(directory, { recursive: true });
      const resultPath = resolve(directory, 'result.json'), checkpointPath = resolve(directory, 'checkpoint.json');
      const unitIdentity = hashValue({ identity, unit }), priorResult = await json(resultPath, true);
      let result;
      if (priorResult) {
        result = unseal(priorResult); assert.equal(result.unitIdentity, unitIdentity);
        assert.equal(result.schema, 'lifeline-teacher-qualification-unit-v3', 'Qualification result schema mismatch');
      }
      else {
        await control();
        const selected = protocol.selections.find(row => row.sampleId === unit.sampleId);
        const episode = unseal(await json(resolve(protocol.dataRoot, selected.path))), sample = episode.samples.find(row => row.sampleId === unit.sampleId);
        assert.equal(hashValue(sample), selected.sampleSha256);
        let engine = restoreEngine(runtime, sample.state); const medium = await runtime.createMediumRuntime(engine);
        const raw = await json(checkpointPath, true), cp = raw ? unseal(raw) : null, prefix = cp?.actions ?? [];
        if (cp) {
          assert.equal(cp.schema, 'lifeline-teacher-qualification-unit-checkpoint-v3', 'Qualification checkpoint schema mismatch');
          assert.equal(cp.unitIdentity, unitIdentity); assert.equal(cp.sourceStateSha256, selected.sourceStateSha256);
          assert(prefix.length <= protocol.config.maxContinuedPlies + 1);
          for (const [index, action] of prefix.entries()) {
            assert.equal(action.beforeHash, hashValue(runtime.serializeEngineState(engine))); assert.equal(action.actor, engine.currentPlayer);
            if (!index) assert.equal(pointKey(action.point), pointKey(unit.point));
            assert((action.point === null ? engine.skipTurn() : engine.playMove(action.point)).success);
            assert.equal(action.afterHash, hashValue(runtime.serializeEngineState(engine)));
          }
          assert.equal(hashValue(runtime.serializeEngineState(engine)), hashValue(cp.state));
        }
        while (!engine.gameOver && prefix.length < protocol.config.maxContinuedPlies + 1) {
          await control(); const actor = engine.currentPlayer, beforeHash = hashValue(runtime.serializeEngineState(engine));
          const point = !prefix.length ? unit.point : rankLinear(runtime, engine, actor === unit.actor || unit.response === 'medium' ? medium.policySpec : simple);
          if (point === null) assert.equal(engine.getLegalMoves().length, 0, 'Continuation PASS must be forced');
          assert((point === null ? engine.skipTurn() : engine.playMove(point)).success);
          const state = runtime.serializeEngineState(engine); prefix.push({ actor, point, beforeHash, afterHash: hashValue(state) });
          await atomic(checkpointPath, seal({ schema: 'lifeline-teacher-qualification-unit-checkpoint-v3', identity, unitIdentity,
            sourceStateSha256: selected.sourceStateSha256, actions: prefix, state })); actions++; await progress('RUNNING');
          await fixtureCrash('actions', actions);
          if (protocol.config.recoveryFixture && protocol.config.fixtureActionDelayMs) await new Promise(done => setTimeout(done, protocol.config.fixtureActionDelayMs));
        }
        await control(); const outcome = terminalOutcome(runtime, engine, unit.actor);
        result = { schema: 'lifeline-teacher-qualification-unit-v3', identity, unitIdentity, ...unit,
          sourceStateSha256: selected.sourceStateSha256, actions: prefix, continuedPlies: Math.max(0, prefix.length - 1),
          terminal: engine.gameOver, truncated: !engine.gameOver, outcome, finalState: runtime.serializeEngineState(engine) };
        assert(result.terminal || result.continuedPlies === protocol.config.maxContinuedPlies); assert(result.terminal || result.outcome === null);
        await immutable(resultPath, seal(result));
        completed++;
        await fixtureCrash('results', completed);
      }
      resultRows.push(result); resultRefs.push({ id: unit.id, path: `units/${unit.id}/result.json`, sha256: await hashFile(resultPath) });
      await progress('RUNNING');
    }
    // A separate native-engine replay path validates every committed transition and terminal score.
    // Results remain provisional until these durable audit units also complete.
    for (const result of resultRows) {
      const auditPath = resolve(run, 'units', result.id, 'canonical-audit.json'), resultRef = resultRefs.find(row => row.id === result.id);
      const prior = await json(auditPath, true);
      if (prior) { const proof = unseal(prior); assert.equal(proof.identity, identity); assert.equal(proof.resultSha256, resultRef.sha256); }
      else {
        await control(); const selected = protocol.selections.find(row => row.sampleId === result.sampleId);
        const episode = unseal(await json(resolve(protocol.dataRoot, selected.path))), sample = episode.samples.find(row => row.sampleId === result.sampleId);
        const engine = canonicalEngine(runtime, sample.state);
        assert.equal(result.actions.length, result.continuedPlies + 1); assert(result.actions.length <= 257);
        for (const [index, action] of result.actions.entries()) {
          await control(); assert(!engine.gameOver); assert.equal(action.actor, engine.currentPlayer);
          assert.equal(action.beforeHash, hashValue(runtime.serializeEngineState(engine)));
          if (!index) assert.equal(pointKey(action.point), pointKey(result.point));
          if (action.point === null) assert.equal(engine.getLegalMoves().length, 0);
          assert((action.point === null ? engine.skipTurn() : engine.playMove(action.point)).success);
          assert.equal(action.afterHash, hashValue(runtime.serializeEngineState(engine)));
        }
        assert.equal(engine.gameOver, result.terminal); assert.equal(result.truncated, !engine.gameOver);
        assert.deepEqual(runtime.serializeEngineState(engine), result.finalState);
        assert.deepEqual(terminalOutcome(runtime, engine, result.actor), result.outcome);
        await immutable(auditPath, seal({ status: 'PASS_NATIVE_QUALIFICATION_UNIT_REPLAY', identity, resultSha256: resultRef.sha256,
          actions: result.actions.length, terminal: result.terminal, actorShare: result.outcome?.actorShare ?? null }));
        audited++;
        await fixtureCrash('audits', audited);
      }
      auditRefs.push({ id: result.id, path: `units/${result.id}/canonical-audit.json`, sha256: await hashFile(auditPath) }); await progress('RUNNING');
    }
    await control(); const summary = qualificationSummary(resultRows);
    await immutable(resolve(run, 'verification.json'), seal({ schema: 'lifeline-teacher-qualification-verification-v3',
      status: protocol.config.recoveryFixture ? 'COMPLETE_RECOVERY_FIXTURE_CONTINUATIONS_AND_NATIVE_REPLAY' : 'COMPLETE_48_QUALIFICATION_CONTINUATIONS_AND_NATIVE_REPLAY',
      evidenceTier: protocol.config.recoveryFixture ? 'RECOVERY-FIXTURE' : 'TRAIN_DEVELOPMENT_QUALIFICATION', identity, dataIdentity: protocol.dataIdentity,
      selectionSha256: protocol.selectionSha256, teacherProtocolIdentity: protocol.teacherProtocolIdentity,
      teacherLeafContractIdentity: protocol.teacherLeafContractIdentity,
      teacherLeafSettings: protocol.teacherLeafSettings,
      teacherCore: protocol.teacherCore, proposalStrategy: protocol.proposalStrategy, proposalStrategyIdentity,
      trialCoverage: protocol.trialCoverage,
      completed, audited, actions, resultRefs, auditRefs, qualificationGate: { status: summary.passed ? 'PASS_DEVELOPMENT_TEACHER_QUALIFICATION' : 'FAIL_DEVELOPMENT_TEACHER_QUALIFICATION', ...summary },
      boundary: 'Native replay checks legality, history, actor and exact terminal shares; response-policy argmax is source-bound, not independently recomputed. No fitting or mature-strength promotion.' }));
    await progress('COMPLETE'); console.log(JSON.stringify({ status: protocol.config.recoveryFixture ? 'COMPLETE_RECOVERY_FIXTURE_CONTINUATIONS_AND_NATIVE_REPLAY' : 'COMPLETE_48_QUALIFICATION_CONTINUATIONS_AND_NATIVE_REPLAY', completed, audited, actions, passed: summary.passed }));
  } catch (error) {
    if (error instanceof ControlStop) { await progress(error.status); process.exitCode = 75; }
    else { if (identity) await progress('FATAL').catch(() => {}); throw error; }
  } finally { await release(); }
}

try {
  if (process.argv[2] === 'prepare') await prepare();
  else if (process.argv[2] === 'run') await worker();
  else throw new Error('Expected prepare or run. No real qualification has a default configuration.');
} catch (error) { console.error(error.stack); process.exitCode = error.code === 'EADDRINUSE' ? 76 : 78; }
