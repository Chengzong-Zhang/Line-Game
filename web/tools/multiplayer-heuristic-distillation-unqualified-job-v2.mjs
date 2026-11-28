import { rejectRetiredTrainingEntry } from "./training-policy-v1.mjs";
// Explicit new label experiment. V1 artifacts and deadlines are read-only.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sha, seal, unseal, json, atomic, immutable, lease, restoreEngine } from './multiplayer-data-lib.mjs';
import { freezeLateSnapshot, loadLateRuntime, quarantineLateTemps } from './multiplayer-late-data-lib.mjs';
import { createFixedCandidateTeacher, FixedTeacherBudgetError } from './multiplayer-fixed-teacher-v3.mjs';
import { boundedMap } from './multiplayer-verified-io-v2.mjs';
import { FLAGS, TIER, PREFIX, checkFlags, schema, hashValue, computationIdentity, executionIdentity,
  verifiedReader, buildInheritance, validateBudget, validateCell, ControlStop, segmentController,
  RECOVERY_CHECKS, implementationPaths } from './multiplayer-heuristic-distillation-unqualified-lib-v2.mjs';

const SELF = fileURLToPath(import.meta.url), ROOT = resolve(dirname(SELF), '../..');
const hashFile = async path => sha(await readFile(path));
const exists = async path => { try { await readFile(path); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; } };
const sourceRef = async path => ({ path: resolve(path), sha256: await hashFile(path) });

export async function prepareV2(root, configPath, recoveryPath, { preflightOnly = false } = {}) {
  if (!preflightOnly) rejectRetiredTrainingEntry("multiplayer-heuristic-distillation-v2");
  root = resolve(root); configPath = resolve(configPath);
  assert(!await exists(resolve(root, 'protocol.json')), 'Preparation requires a new directory');
  const reader = verifiedReader(), config = await reader.read(configPath, false);
  checkFlags(config); assert.equal(config.schema, schema('job'));
  assert(Number.isInteger(config.maxWallSeconds) && config.maxWallSeconds > 0 && config.maxWallSeconds <= 7200);
  assert(Number.isInteger(config.workerWallSeconds) && config.workerWallSeconds > 0 && config.workerWallSeconds <= 60);
  assert(config.segmentSafetyMs > 0 && config.cellStartMarginMs > 0);
  if (!config.fixture) { assert.equal(config.workerWallSeconds, 60); assert(config.segmentSafetyMs >= 1000 && config.cellStartMarginMs >= 1000); }
  const { parent, inheritanceLedger, failureLedger } = await buildInheritance(config, reader);
  assert(config.workerWallSeconds * 1000 > parent.config.cellTimeMs + config.segmentSafetyMs + config.cellStartMarginMs);
  let recoveryRef = null, costRef = null;
  if (!config.fixture) {
    assert(recoveryPath && (preflightOnly || config.restoreCostRef), 'Real v2 requires current recovery and actual inheritance restoration cost evidence');
    recoveryRef = await reader.ref(resolve(recoveryPath)); const recovery = await reader.read(recoveryRef, false);
    assert.equal(recovery.schema, schema('recovery-verification')); assert.equal(recovery.status, 'PASS_UNQUALIFIED_HEURISTIC_LABEL_ENTRY_RECOVERY_V2');
    checkFlags(recovery); for (const check of RECOVERY_CHECKS) assert(recovery.checks.includes(check));
    for (const [path, hash] of Object.entries(recovery.sourceHashes)) assert.equal(await hashFile(path), hash);
    for (const path of [...implementationPaths(ROOT), resolve(ROOT, 'web/tools/verify-multiplayer-heuristic-distillation-unqualified-recovery-v2.mjs')])
      assert.equal(recovery.sourceHashes[path], await hashFile(path));
    if (!preflightOnly) { costRef = config.restoreCostRef; const cost = await reader.read(costRef, false);
    assert.equal(cost.status, 'PASS_ACTUAL_V1_INHERITANCE_RESTORE_V2'); assert.equal(cost.parentProtocolIdentity, config.parentProtocolRef.identity);
    assert.equal(cost.inheritedV1CompleteCells, 1363); assert(cost.maximumRestoreMs < 15000);
    for (const [path, hash] of Object.entries(cost.sourceHashes)) assert.equal(await hashFile(path), hash);
    assert(cost.approvedTotalBudgetSeconds === config.maxWallSeconds, 'New total budget must match explicit cost evidence'); }
  }
  await mkdir(root, { recursive: true });
  const oldFailureLedgerPath = resolve(root, 'old-failure-ledger.json'); await immutable(oldFailureLedgerPath, seal(failureLedger));
  const oldFailureLedgerRef = await sourceRef(oldFailureLedgerPath);
  inheritanceLedger.oldFailureLedgerRef = oldFailureLedgerRef;
  const inheritancePath = resolve(root, 'inheritance-ledger.json'); await immutable(inheritancePath, seal(inheritanceLedger));
  const inheritanceLedgerRef = await sourceRef(inheritancePath);
  const frozen = await freezeLateSnapshot(resolve(config.parentProtocolRef.path, '..'), root);
  assert.deepEqual(frozen, parent.frozen);
  const implementations = Object.fromEntries(await Promise.all(implementationPaths(ROOT).map(async path => [path, await hashFile(path)])));
  const protocol = { schema: schema('protocol'), ...FLAGS, evidenceTier: TIER, config, runRoot: root, preflightOnly,
    dataRoot: parent.dataRoot, inventory: parent.inventory, selections: parent.inventory.selections,
    teacherSettings: Object.fromEntries(['horizons', 'responses', 'cellTimeMs', 'minimaxNodes', 'temperature', 'leafSettings'].map(key => [key, parent.config[key]])),
    teacherCore: parent.teacherCore, proposalStrategy: parent.proposalStrategy, proposalStrategyIdentity: parent.proposalStrategyIdentity,
    leafEvaluationContract: parent.leafEvaluationContract, leafContractIdentity: parent.leafContractIdentity,
    exhaustiveSelectionRef: parent.exhaustiveSelectionRef, oldFailureLedgerRef, inheritanceLedgerRef, recoveryRef, restoreCostRef: costRef,
    files: { ...reader.files, [oldFailureLedgerPath]: oldFailureLedgerRef.sha256, [inheritancePath]: inheritanceLedgerRef.sha256 },
    frozen, implementations, boundary: 'Explicit new experiment; old failed executions remain failed. Original successful artifacts are reused byte for byte.' };
  await immutable(resolve(root, 'protocol.json'), seal(protocol));
  const job = { schema: 'lifeline-supervised-job-v1', run_root: root, cwd: ROOT,
    command: [process.execPath, SELF, preflightOnly ? 'restore-cost' : 'run', '--root', root],
    identity_files: [resolve(root, 'protocol.json'), ...Object.keys(implementations), ...Object.keys(protocol.files),
      ...Object.keys(frozen).map(name => resolve(root, 'frozen', name))],
    max_wall_seconds: config.maxWallSeconds, worker_wall_seconds: config.workerWallSeconds,
    stop_grace_seconds: 3, poll_ms: 200, max_restarts: 3, max_no_progress_exits: 3 };
  await writeFile(resolve(root, 'supervised-job.json'), JSON.stringify(job, null, 2) + '\n', { flag: 'wx' });
  return { status: 'PREPARED_UNQUALIFIED_HEURISTIC_LABELS_V2_NOT_RUN', root, reusedCells: inheritanceLedger.reusedCells, reusedLabels: inheritanceLedger.reusedLabels };
}

export async function contextV2(root) {
  const reader = verifiedReader(), protocolPath = resolve(root, 'protocol.json'), protocol = await reader.read(protocolPath);
  checkFlags(protocol); assert.equal(protocol.schema, schema('protocol')); assert.equal(protocol.runRoot, resolve(root));
  const manifest = await reader.read(protocol.inventory.sourceManifestRef);
  await reader.block(manifest.episodes.filter(row => row.split === 'heldout').map(row => resolve(protocol.dataRoot, row.path)));
  await boundedMap(Object.entries({ ...protocol.files, ...protocol.implementations }), async ([path, expected]) => reader.bytes({ path, sha256: expected }));
  await boundedMap(Object.entries(protocol.frozen), async ([name, expected]) => reader.bytes({ path: resolve(root, 'frozen', name), sha256: expected }));
  assert.deepEqual(await reader.read(resolve(root, 'frozen-files.json')), protocol.frozen);
  const ledger = await reader.read(protocol.inheritanceLedgerRef), failures = await reader.read(protocol.oldFailureLedgerRef);
  checkFlags(ledger); checkFlags(failures); assert.equal(ledger.schema, schema('inheritance-ledger')); assert.equal(failures.schema, schema('failure-ledger'));
  assert.deepEqual(ledger.oldFailureLedgerRef, protocol.oldFailureLedgerRef);
  assert.deepEqual(ledger.entries.map(row => row.sampleRef), protocol.selections);
  for (const entry of ledger.entries) for (const failure of entry.oldFailures) assert(failures.failures.some(row => hashValue(row) === hashValue(failure)));
  return { reader, protocol, ledger, failures, identity: hashValue(protocol), protocolRef: { path: protocolPath, sha256: await hashFile(protocolPath), identity: hashValue(protocol) } };
}

export async function runV2(root, options = {}) {
  if (!options.verifyOnly && !options.preflightOnly) rejectRetiredTrainingEntry("multiplayer-heuristic-distillation-v2");
  root = resolve(root); const release = await lease(root), started = performance.now();
  try {
    const { reader, protocol, ledger, identity, protocolRef } = await contextV2(root), settings = protocol.teacherSettings, contextFinished = performance.now();
    assert.equal(protocol.preflightOnly, Boolean(options.preflightOnly), 'Cost-only protocol cannot generate labels and ordinary protocols cannot bypass execution as cost-only');
    assert(options.verifyOnly || protocol.config.fixture || process.env.LIFELINE_SUPERVISOR_ATTEMPT, 'Real v2 requires independent supervision');
    let absoluteBudget = null;
    if (!options.verifyOnly && !options.preflightOnly && (!protocol.config.fixture || protocol.config.requireAbsoluteBudget)) {
      absoluteBudget = unseal(await json(resolve(root, 'absolute-budget.json')));
      assert.equal(absoluteBudget.protocolSha256, protocolRef.sha256); assert.equal(absoluteBudget.jobSha256, await hashFile(resolve(root, 'supervised-job.json')));
      assert.equal(absoluteBudget.noResumeBudgetExtension, true); assert(Date.now() < absoluteBudget.originalDeadlineEpochMs, 'Original v2 global deadline exhausted');
    }
    await quarantineLateTemps(root);
    const states = [], artifactRefs = []; let progressUnits = 0, newCompletedCells = 0, newExhaustedCells = 0, newLabels = 0;
    const counters = () => ({ progress_units: progressUnits, reusedCells: ledger.reusedCells, reusedLabels: ledger.reusedLabels,
      newCompletedCells, newExhaustedCells, newLabels, plannedUnionStates: protocol.selections.length });
    const progress = async status => atomic(resolve(root, 'progress.json'), seal({ schema: schema('progress'), ...FLAGS, identity, status, ...counters() }));
    // One verified metadata pass. Completed states do not construct engines,
    // repeat native leaf validation, or evaluate their already saved actions.
    for (const inherited of ledger.entries) {
      const directory = resolve(root, 'units', inherited.sampleRef.sampleId), state = { inherited, directory,
        proposalOrigin: inherited.proposalOrigin, labelOrigin: inherited.labelOrigin, cellOrigins: new Map(inherited.cellOrigins.map(row => [row.computationCellIdentity, row])), newCells: new Map() };
      if (!state.proposalOrigin) {
        const saved = await reader.optional(resolve(directory, 'proposal.json'));
        if (saved) { assert.equal(saved.schema, schema('proposal-record')); assert.equal(saved.identity, identity);
          state.proposalOrigin = { protocolRef, proposalRef: await reader.ref(resolve(directory, 'proposal.json')) }; }
      }
      if (state.proposalOrigin) {
        state.proposal = (await reader.read(state.proposalOrigin.proposalRef)).proposal;
        for (let ci = 0; ci < state.proposal.candidates.length; ci++) for (const horizon of settings.horizons) for (const response of settings.responses) {
          const candidate = state.proposal.candidates[ci], computationCellIdentity = computationIdentity(state.proposal.teacherIdentity, state.proposal.sourceIdentity, candidate.point, response, horizon);
          if (state.cellOrigins.has(computationCellIdentity)) continue;
          const stem = `candidate-${ci}-h${horizon}-${response}`, budgetPath = resolve(directory, `${stem}.budget.json`), cellPath = resolve(directory, `${stem}.json`), checkpointPath = resolve(directory, `${stem}.checkpoint.json`);
          const budget = await reader.optional(budgetPath), cell = await reader.optional(cellPath), rawCheckpoint = await json(checkpointPath, true);
          // Active v2 checkpoints are mutable progress, not immutable input
          // refs. Revalidate their seal now without caching an obsolete hash.
          const checkpoint = rawCheckpoint ? unseal(rawCheckpoint) : null;
          assert(!cell && !checkpoint || budget, 'V2 result/checkpoint without its original execution budget');
          if (budget) validateBudget(budget, protocolRef, computationCellIdentity, settings.cellTimeMs, true);
          if (checkpoint) { assert.equal(checkpoint.schema, schema('checkpoint-record')); assert.equal(checkpoint.identity, identity);
            assert.equal(checkpoint.computationCellIdentity, computationCellIdentity); assert.equal(checkpoint.executionCellIdentity, executionIdentity(identity, computationCellIdentity));
            assert.equal(checkpoint.checkpoint.cellIdentity, computationCellIdentity); assert.equal(checkpoint.cellBudgetSha256, await hashFile(budgetPath)); }
          const saved = { budget, cell, checkpoint, budgetPath, cellPath, checkpointPath }; state.newCells.set(computationCellIdentity, saved);
          if (cell) {
            validateCell(cell, protocolRef, state.proposal, candidate, horizon, response, await reader.ref(budgetPath), true);
            progressUnits += cell.actions + 1;
            if (cell.status === 'COMPLETE') newCompletedCells++; else newExhaustedCells++;
            state.cellOrigins.set(computationCellIdentity, { computationCellIdentity, protocolRef, cellRef: await reader.ref(cellPath), budgetRef: await reader.ref(budgetPath),
              supersededFailureRefs: inherited.oldFailures.filter(row => row.computationCellIdentity === computationCellIdentity) });
          } else if (checkpoint) progressUnits += checkpoint.checkpoint.actions.length;
        }
      }
      if (!state.labelOrigin) { const saved = await reader.optional(resolve(directory, 'label.json'));
        if (saved) { assert.equal(saved.schema, schema('label-record')); assert.equal(saved.identity, identity);
          state.labelOrigin = { protocolRef, labelRef: await reader.ref(resolve(directory, 'label.json')) }; newLabels++; } }
      states.push(state);
    }
    await progress('RUNNING'); const metadataFinished = performance.now();
    const external = async () => {
      for (const marker of ['STOP', 'PAUSE']) if (await exists(resolve(root, marker))) throw new ControlStop(marker === 'STOP' ? 'STOPPED' : 'PAUSED');
      if (absoluteBudget && Date.now() >= absoluteBudget.originalDeadlineEpochMs) {
        await writeFile(resolve(root, 'STOP'), 'Original v2 global deadline reached.\n', { flag: 'a' }); throw new ControlStop('STOPPED'); }
    };
    const control = segmentController({ started, segmentMs: protocol.config.workerWallSeconds * 1000, cellTimeMs: settings.cellTimeMs,
      safetyMs: protocol.config.segmentSafetyMs, startMarginMs: protocol.config.cellStartMarginMs, checkExternal: external });
    let loaded, simple; const teacherCache = new Map();
    async function sourceAndTeacher(state) {
      loaded ??= await loadLateRuntime(root);
      simple ??= (await json(resolve(loaded.source, 'assets/research-ai/multiplayer-v1/manifest.json'))).models.find(row => row.id === 'multiplayer-easy-v1');
      const { sampleRef } = state.inherited, episode = await reader.read({ path: sampleRef.path, sha256: sampleRef.episodeSha256 }), sample = episode.samples.find(row => row.sampleId === sampleRef.sampleId);
      assert.equal(hashValue(sample), sampleRef.sampleSha256); const engine = restoreEngine(loaded.runtime, sample.state);
      const medium = await loaded.runtime.createMediumRuntime(engine), key = hashValue({ frozen: protocol.frozen, model: loaded.model.spec,
        medium: medium.policySpec, simple, settings, sourceRules: { rulesVersion: engine.rulesVersion, gridSize: engine.gridSize, activePlayers: engine.activePlayers } });
      if (!teacherCache.has(key)) teacherCache.set(key, createFixedCandidateTeacher(loaded.runtime, { gnn: loaded.model, medium: medium.policySpec, simple, minimaxNodes: settings.minimaxNodes, ...settings.leafSettings }));
      return { engine, teacher: teacherCache.get(key) };
    }
    try {
      await external();
      for (const state of states) {
        if (state.labelOrigin) continue;
        await control.beforeNewCell(); const { engine, teacher } = await sourceAndTeacher(state);
        if (!state.proposalOrigin) {
          assert(!options.verifyOnly, 'Missing v2 proposal'); await control.beforeNewCell();
          await mkdir(state.directory, { recursive: true });
          const proposal = teacher.propose(engine), path = resolve(state.directory, 'proposal.json');
          await immutable(path, seal({ schema: schema('proposal-record'), identity, leafContractIdentity: protocol.leafContractIdentity, proposal }));
          state.proposalOrigin = { protocolRef, proposalRef: await sourceRef(path) }; state.proposal = proposal;
        }
        const proposal = state.proposal; assert.equal(proposal.teacherIdentity, teacher.identity);
        assert.equal(proposal.sourceIdentity, hashValue(loaded.runtime.serializeEngineState(engine)));
        assert.equal(proposal.proposalStrategyIdentity, protocol.proposalStrategyIdentity);
        for (let ci = 0; ci < proposal.candidates.length; ci++) for (const horizon of settings.horizons) for (const response of settings.responses) {
          const candidate = proposal.candidates[ci], computationCellIdentity = computationIdentity(teacher.identity, proposal.sourceIdentity, candidate.point, response, horizon);
          if (state.cellOrigins.has(computationCellIdentity)) continue;
          if (options.preflightOnly) {
            await control.beforeNewCell();
            const report = { schema: schema('restoration-cost'), status: 'PREFLIGHT_FIRST_MISSING_CELL_ADMISSIBLE_NO_COMPUTATION',
              ...FLAGS, fixture: protocol.config.fixture, identity, parentProtocolIdentity: protocol.config.parentProtocolRef.identity,
              inheritedV1CompleteCells: ledger.entries.reduce((count, entry) => count + entry.cellOrigins.filter(row => row.protocolRef.identity === protocol.config.parentProtocolRef.identity).length, 0),
              reusedCells: ledger.reusedCells, reusedLabels: ledger.reusedLabels, firstSampleId: state.inherited.sampleRef.sampleId,
              computationCellIdentity, candidateIndex: ci, horizon, response, teacherIdentity: teacher.identity,
              workerProcessUptimeMs: process.uptime() * 1000, workerEntryToAdmissionMs: performance.now() - started,
              contextMs: contextFinished - started, metadataMs: metadataFinished - contextFinished,
              runtimeAndFirstStateMs: performance.now() - metadataFinished, newCellBudgetsCreated: 0, newCellsComputed: 0,
              sourceHashes: Object.fromEntries(Object.entries(reader.files).sort(([a], [b]) => a.localeCompare(b))) };
            await immutable(resolve(root, 'restoration-cost.json'), seal(report)); await progress('COMPLETE'); return report;
          }
          assert(!options.verifyOnly, 'Missing v2 cell');
          const stem = `candidate-${ci}-h${horizon}-${response}`, saved = state.newCells.get(computationCellIdentity) ?? {
            budgetPath: resolve(state.directory, `${stem}.budget.json`), cellPath: resolve(state.directory, `${stem}.json`), checkpointPath: resolve(state.directory, `${stem}.checkpoint.json`) };
          const executionCellIdentity = executionIdentity(identity, computationCellIdentity);
          if (!saved.budget) {
            await control.beforeNewCell(); const createdEpochMs = Date.now();
            saved.budget = { schema: schema('cell-absolute-budget'), identity, computationCellIdentity, executionCellIdentity,
              cellIdentity: executionCellIdentity, createdEpochMs, timeMs: settings.cellTimeMs,
              originalDeadlineEpochMs: createdEpochMs + settings.cellTimeMs, noResumeBudgetExtension: true };
            await immutable(saved.budgetPath, seal(saved.budget));
          } else await control.withinCell();
          const budgetRef = await sourceRef(saved.budgetPath), elapsedPrior = saved.checkpoint?.checkpoint.elapsedMs ?? 0;
          let latest = saved.checkpoint?.checkpoint ?? null, priorActions = latest?.actions.length ?? 0; const evaluationStarted = performance.now();
          try {
            const remaining = saved.budget.originalDeadlineEpochMs - Date.now(); if (remaining <= 0) throw new FixedTeacherBudgetError();
            const cell = await teacher.evaluateCell(engine, candidate, { response, horizon, timeMs: elapsedPrior + remaining, resume: latest,
              beforeStep: async () => { await control.withinCell(); if (Date.now() >= saved.budget.originalDeadlineEpochMs) throw new FixedTeacherBudgetError(); },
              onStep: async checkpoint => { latest = checkpoint;
                await atomic(saved.checkpointPath, seal({ schema: schema('checkpoint-record'), identity, computationCellIdentity, executionCellIdentity,
                  leafContractIdentity: protocol.leafContractIdentity, cellBudgetSha256: budgetRef.sha256, checkpoint }));
                progressUnits += checkpoint.actions.length - priorActions; priorActions = checkpoint.actions.length; await progress('RUNNING');
                if (protocol.config.fixture && Number(options.crashAfterActions) === progressUnits && !await exists(resolve(root, 'test-crashed-actions'))) {
                  await writeFile(resolve(root, 'test-crashed-actions'), 'Expected fixture crash\n'); process.exit(71); }
                if (protocol.config.fixture && options.delayMs) await new Promise(done => setTimeout(done, Number(options.delayMs)));
              } });
            const completedEpochMs = Date.now();
            if (completedEpochMs > saved.budget.originalDeadlineEpochMs) throw new FixedTeacherBudgetError();
            saved.cell = { schema: schema('cell-record'), identity, computationCellIdentity, executionCellIdentity, leafContractIdentity: protocol.leafContractIdentity,
              cellBudgetSha256: budgetRef.sha256, elapsedWallMs: completedEpochMs - saved.budget.createdEpochMs, status: 'COMPLETE', actions: cell.actions.length, cell };
            await immutable(saved.cellPath, seal(saved.cell)); newCompletedCells++;
          } catch (error) {
            if (!(error instanceof FixedTeacherBudgetError)) throw error;
            saved.cell = { schema: schema('cell-record'), identity, computationCellIdentity, executionCellIdentity, leafContractIdentity: protocol.leafContractIdentity,
              cellBudgetSha256: budgetRef.sha256, elapsedWallMs: Date.now() - saved.budget.createdEpochMs, status: 'BUDGET_EXHAUSTED', actions: latest?.actions.length ?? 0,
              point: candidate.point, horizon, response, elapsedMs: elapsedPrior + performance.now() - evaluationStarted, eligible: false };
            await immutable(saved.cellPath, seal(saved.cell)); newExhaustedCells++;
          }
          progressUnits++; await progress('RUNNING');
          state.cellOrigins.set(computationCellIdentity, { computationCellIdentity, protocolRef, cellRef: await sourceRef(saved.cellPath), budgetRef,
            supersededFailureRefs: state.inherited.oldFailures.filter(row => row.computationCellIdentity === computationCellIdentity) });
          if (protocol.config.fixture && Number(options.crashAfterCells) === newCompletedCells && !await exists(resolve(root, 'test-crashed-cells'))) {
            await writeFile(resolve(root, 'test-crashed-cells'), 'Expected fixture crash after immutable result\n'); process.exit(72); }
        }
        const rows = await Promise.all([...state.cellOrigins.values()].map(origin => reader.read(origin.cellRef)));
        if (rows.every(row => row.status === 'COMPLETE')) {
          const label = teacher.assemble(proposal, rows.map(row => row.cell), settings), path = resolve(state.directory, 'label.json');
          await immutable(path, seal({ schema: schema('label-record'), identity, leafContractIdentity: protocol.leafContractIdentity, label, calibrationOnly: false }));
          state.labelOrigin = { protocolRef, labelRef: await sourceRef(path) }; newLabels++; await progress('RUNNING');
        }
      }
      assert(!options.preflightOnly, 'Cost-only run found no missing cell; it cannot write a successful data union');
      const entries = [], teacherIdentitiesByPlayerCount = {};
      for (const state of states) {
        assert(state.proposalOrigin); const proposal = state.proposal ?? (await reader.read(state.proposalOrigin.proposalRef)).proposal;
        const prior = teacherIdentitiesByPlayerCount[state.inherited.sampleRef.playerCount]; if (prior) assert.equal(prior, proposal.teacherIdentity);
        teacherIdentitiesByPlayerCount[state.inherited.sampleRef.playerCount] = proposal.teacherIdentity;
        const cellOrigins = [];
        artifactRefs.push(state.proposalOrigin.proposalRef);
        if (state.labelOrigin) artifactRefs.push(state.labelOrigin.labelRef);
        for (const candidate of proposal.candidates) for (const horizon of settings.horizons) for (const response of settings.responses) {
          const computationCellIdentity = computationIdentity(proposal.teacherIdentity, proposal.sourceIdentity, candidate.point, response, horizon);
          const origin = state.cellOrigins.get(computationCellIdentity); assert(origin, 'Incomplete comparison cannot produce a union'); cellOrigins.push(origin);
          for (const ref of [origin.cellRef, origin.budgetRef]) artifactRefs.push(ref);
        }
        const rows = await Promise.all(cellOrigins.map(origin => reader.read(origin.cellRef))), exhausted = rows.some(row => row.status === 'BUDGET_EXHAUSTED');
        assert(!exhausted || !state.labelOrigin); let fitEligible = false;
        if (!exhausted) { assert(state.labelOrigin); fitEligible = (await reader.read(state.labelOrigin.labelRef)).label.eligible; }
        entries.push({ sampleRef: state.inherited.sampleRef, origin: { proposalOrigin: state.proposalOrigin, cellOrigins, labelOrigin: state.labelOrigin },
          status: exhausted ? 'budget-exhausted' : fitEligible ? 'complete-eligible' : 'complete-ineligible', fitEligible });
      }
      const inventory = protocol.inventory;
      const manifest = { schema: schema('manifest'), status: 'COMPLETE', ...FLAGS, evidenceTier: TIER, fixture: protocol.config.fixture,
        sourceLateDatasetIdentity: inventory.sourceLateDatasetIdentity, sourceManifestRef: inventory.sourceManifestRef, canonicalAuditRef: inventory.canonicalAuditRef,
        selectionRef: inventory.selectionRef, exhaustiveSelectionRef: protocol.exhaustiveSelectionRef, costExclusionsRef: inventory.costExclusionsRef,
        trialProtocolRef: inventory.trialProtocolRef, trialVerificationRef: inventory.trialVerificationRef, protocolRef, teacherIdentitiesByPlayerCount,
        teacherCore: protocol.teacherCore, proposalStrategy: protocol.proposalStrategy, proposalStrategyIdentity: protocol.proposalStrategyIdentity,
        teacherLeafContractIdentity: protocol.leafContractIdentity, teacherLeafSettings: settings.leafSettings, qualificationFailureRefs: inventory.qualificationFailureRefs,
        oldFailureLedgerRef: protocol.oldFailureLedgerRef, inheritanceLedgerRef: protocol.inheritanceLedgerRef, heldoutBodiesRead: 0, entries };
      for (const ref of artifactRefs) await reader.bytes(ref);
      await reader.checkUnchanged();
      const manifestPath = resolve(root, 'union-manifest.json'); await immutable(manifestPath, seal(manifest));
      const proof = { schema: schema('verification'), ...FLAGS, identity, leafContractIdentity: protocol.leafContractIdentity, fixture: protocol.config.fixture,
        teacherCore: protocol.teacherCore, proposalStrategy: protocol.proposalStrategy, proposalStrategyIdentity: protocol.proposalStrategyIdentity,
        status: protocol.config.fixture ? 'COMPLETE_UNQUALIFIED_HEURISTIC_LABELS_FIXTURE_V2' : 'COMPLETE_UNQUALIFIED_HEURISTIC_LABELS_V2', evidenceTier: TIER,
        complete: true, heldoutBodiesRead: 0, manifestRef: await sourceRef(manifestPath), manifestIdentity: hashValue(manifest),
        selectionCount: entries.length, entryCount: entries.length, inheritedEntries: ledger.inheritedEntries, newEntries: ledger.newEntries,
        ...counters(), eligibleLabels: entries.filter(row => row.fitEligible).length, oldFailureLedgerRef: protocol.oldFailureLedgerRef,
        inheritanceLedgerRef: protocol.inheritanceLedgerRef, sourceHashes: Object.fromEntries(Object.entries(reader.files).sort(([a], [b]) => a.localeCompare(b))), verifierSha256: await hashFile(SELF),
        verifierRole: 'producer-completion-integrity-only', independentAuditRequired: true, artifactRefs };
      await immutable(resolve(root, 'verification.json'), seal(proof)); await progress('COMPLETE'); return proof;
    } catch (error) {
      if (!(error instanceof ControlStop)) throw error; await progress(error.status);
      return { status: error.status, ...counters() };
    }
  } finally { await release(); }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(3), options = Object.fromEntries(args.reduce((pairs, word, i) => i % 2 ? pairs : [...pairs, [word.replace(/^--/, ''), args[i + 1]]], []));
  try {
    let result;
    if (process.argv[2] === 'prepare' || process.argv[2] === 'prepare-cost') result = await prepareV2(options.root, options.config, options['recovery-verification'], { preflightOnly: process.argv[2] === 'prepare-cost' });
    else if (['run', 'verify', 'restore-cost'].includes(process.argv[2])) result = await runV2(options.root, { verifyOnly: process.argv[2] === 'verify', preflightOnly: process.argv[2] === 'restore-cost',
      crashAfterActions: options['test-crash-after-actions'], crashAfterCells: options['test-crash-after-cells'], delayMs: options['test-delay-ms'] });
    else throw new Error('Expected prepare, run or verify');
    console.log(JSON.stringify({ status: result.status, progress_units: result.progress_units, reusedCells: result.reusedCells, newCompletedCells: result.newCompletedCells }));
    if (result.status === 'YIELDED') process.exitCode = 75;
  } catch (error) { console.error(error.stack); process.exitCode = error.code === 'EADDRINUSE' ? 76 : 78; }
}
