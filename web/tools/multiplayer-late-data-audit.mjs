import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { json, seal, unseal, sha, rng, encode, atomic, lease } from './multiplayer-data-lib.mjs';
import { loadLateRuntime, normalizedState, digest, sampleSignatures, tasksFor, quarantineLateTemps } from './multiplayer-late-data-lib.mjs';
const run = resolve(process.argv[2]), output = resolve(process.argv[3]);
const manifestRaw = await readFile(resolve(run, 'manifest.json')), manifest = unseal(JSON.parse(manifestRaw));
assert.equal(manifest.status, 'COMPLETE');
for (const [file, hash] of Object.entries(manifest.sourceHashes)) assert.equal(sha(await readFile(file)), hash, `Source changed: ${file}`);
const { runtime } = await loadLateRuntime(run), config = manifest.config;
const exclusion = unseal(await json(resolve(run, 'exclusion-index.json')));
for (const [file, hash] of Object.entries(exclusion.sourceHashes)) assert.equal(sha(await readFile(file)), hash, `Exclusion evidence changed: ${file}`);
const forbiddenStates = new Map(exclusion.stateHashes), forbiddenObservations = new Map(exclusion.modelObservationHashes);
const auditRoot = resolve(process.argv.includes('--audit-root') ? process.argv[process.argv.indexOf('--audit-root') + 1] : resolve(run, 'canonical-audit'));
await mkdir(auditRoot, { recursive: true }); const unlock = await lease(auditRoot);
await quarantineLateTemps(auditRoot);
const budgetRaw = await json(resolve(auditRoot, 'absolute-budget.json'), true), budget = budgetRaw ? unseal(budgetRaw) : null;
if (config.evidenceTier !== 'RECOVERY-FIXTURE') assert(budget && process.env.LIFELINE_SUPERVISOR_ATTEMPT, 'Real canonical audit requires independent supervision and original budget');
if (budget) {
  assert.equal(budget.schema, 'lifeline-absolute-budget-v1'); assert.equal(budget.noResumeBudgetExtension, true);
  assert.equal(budget.manifestSha256, sha(manifestRaw));
  assert.equal(budget.jobSha256, sha(await readFile(resolve(auditRoot, 'supervised-job.json'))));
  assert(Number.isSafeInteger(budget.originalDeadlineEpochMs) && Date.now() < budget.originalDeadlineEpochMs, 'Original audit budget exhausted');
}
const verifierSha256 = sha(await readFile(fileURLToPath(import.meta.url)));
const identity = digest({ manifestSha256: sha(manifestRaw), verifierSha256, budgetSha256: budgetRaw ? digest(budgetRaw) : null });
const priorRaw = await json(resolve(auditRoot, 'checkpoint.json'), true), prior = priorRaw ? unseal(priorRaw) : null;
if (prior) assert.equal(prior.identity, identity, 'Audit identity drift');
const seenStates = new Map(prior?.seenStates ?? []), seenObservations = new Map(prior?.seenObservations ?? []);
const counts = prior?.counts ?? {}, coverage = prior?.coverage ?? [], behaviors = prior?.behaviors ?? {};
let actions = prior?.actions ?? 0, accepted = prior?.accepted ?? 0, excluded = prior?.excluded ?? 0, canonicalLegalSetChecks = prior?.canonicalLegalSetChecks ?? 0;
const progress = status => atomic(resolve(auditRoot, 'progress.json'), { status, identity, progress_units: coverage.length, actions });
const control = async () => {
  if (budget && Date.now() >= budget.originalDeadlineEpochMs) await writeFile(resolve(auditRoot, 'STOP'), 'Original audit budget exhausted.\n', { flag: 'a' });
  for (const marker of ['STOP', 'PAUSE']) if (await readFile(resolve(auditRoot, marker)).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error))) {
    await progress(marker === 'STOP' ? 'STOPPED' : 'PAUSED'); process.exit(75);
  }
};
const tasks = tasksFor(config); assert.equal(manifest.episodes.length, tasks.length);
try {
await progress('RUNNING');
for (const done of coverage) {
  const ref = manifest.episodes.find(row => row.id === done.id); assert(ref); assert.equal(sha(await readFile(resolve(run, ref.path))), ref.sha256);
}
if (prior?.status === 'COMPLETE') {
  assert.equal(sha(await readFile(output)), prior.reportSha256); await progress('COMPLETE');
  console.log(JSON.stringify({ status: 'ALREADY_VERIFIED_COMPLETE', identity, trajectories: coverage.length }));
} else {
for (const task of tasks) {
  if (coverage.some(row => row.id === task.id)) continue;
  await control();
  const ref = manifest.episodes.find(e => e.id === task.id); assert(ref);
  const bytes = await readFile(resolve(run, ref.path)); assert.equal(sha(bytes), ref.sha256);
  const episode = unseal(JSON.parse(bytes)); assert.equal(episode.split, task.split); assert.equal(episode.seed, task.seed);
  const engine = new runtime.GameEngine({ gridSize: task.gridSize, playerCount: task.playerCount,
    initialPositions: episode.finalState.initialPositions, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
  engine._isReplayingBatch = true; const random = rng(task.seed);
  let prefixHash = digest(normalizedState(runtime.serializeEngineState(engine))), sampleCount = 0;
  for (let ordinal = 0; ordinal < episode.actions.length; ordinal++) {
    await control();
    const sealed = await json(resolve(run, 'steps', task.id, `${String(ordinal).padStart(5, '0')}.json`)), step = unseal(sealed);
    assert.equal(step.id, task.id); assert.equal(step.ordinal, ordinal); assert.equal(step.prefixHash, prefixHash);
    const { sample, sampleSlot, after, ...action } = step; assert.deepEqual(action, episode.actions[ordinal]);
    assert.equal(step.player, engine.currentPlayer); assert.equal(step.beforeHash, digest(normalizedState(runtime.serializeEngineState(engine))));
    assert.equal(step.rngBefore, random.state); assert.equal(step.mixtureDraw, random.next());
    if (step.policy.kind === 'uniform-placement') random.next();
    assert.equal(step.rngAfter, random.state);
    if (step.policy.kind !== 'forced-pass') {
      const expected = step.mixtureDraw < config.behavior.fastMedium ? 'fast-medium'
        : step.mixtureDraw < config.behavior.fastMedium + config.behavior.gnnPlacement ? 'gnn-placement' : 'uniform-placement';
      assert.equal(step.policy.kind, expected); assert(Array.isArray(step.point));
    } else { assert.equal(step.point, null); assert.equal(engine.getLegalMoves().length, 0); }
    if (config.samplePlies.includes(ordinal)) {
      assert(sampleSlot); const legal = engine.getLegalMoves(); canonicalLegalSetChecks++;
      const encoded = encode(engine, legal.map(move => ({ point: move.point, features: [] })));
      const current = runtime.serializeEngineState(engine), hashes = sampleSignatures(current, encoded);
      for (const [name, hash] of Object.entries(hashes)) assert.equal(sampleSlot[name], hash);
      const externalReason = forbiddenStates.get(hashes.stateHash) ?? forbiddenObservations.get(hashes.modelObservationHash);
      const duplicate = seenStates.get(hashes.stateHash) ?? seenObservations.get(hashes.modelObservationHash);
      const reason = externalReason ? `excluded:${externalReason}` : duplicate ? `duplicate:${duplicate.split}` : null;
      assert.equal(sampleSlot.reason, reason);
      if (reason) { assert.equal(sample, null); excluded++; counts[reason] = (counts[reason] ?? 0) + 1; }
      else {
        assert(sample); assert.equal(sampleSlot.status, 'ACCEPTED');
        assert.equal(sample.trajectoryId, task.id); assert.equal(sample.split, task.split); assert.equal(sample.ply, ordinal);
        assert.equal(sample.actor, engine.currentPlayer); assert.equal(sample.currentPlayer, engine.currentPlayer);
        assert.deepEqual(normalizedState(sample.state), normalizedState(current)); assert.deepEqual(sample.validPositions, engine.validPositions);
        const sorted = values => [...values].sort((a, b) => a - b);
        assert.deepEqual(sorted(sample.legalPlacementIndices), sorted(encoded.legal)); assert.deepEqual(sorted(sample.legal), sorted(encoded.legal));
        assert.deepEqual(sample.legalPlacementMask, engine.validPositions.map((_, index) => +encoded.legal.includes(index)));
        const modelInput = runtime.encodeMultiplayerPosition(engine);
        assert.deepEqual(sample.features.flat().map(Math.fround), [...modelInput.features]);
        assert.deepEqual(sample.relations, encoded.relations);
        for (const [name, hash] of Object.entries(hashes)) assert.equal(sample[name], hash);
        assert.deepEqual(sample.behavior.point, step.point); assert.deepEqual(sample.behavior.policy, step.policy);
        assert.equal(sample.prefixHash, prefixHash); assert.equal(sample.policyTarget, null); assert.equal(sample.labelStatus, 'UNLABELED');
        assert.deepEqual(sample, episode.samples[sampleCount]); sampleCount++; accepted++;
        const origin = { sampleId: sample.sampleId, split: sample.split }; seenStates.set(hashes.stateHash, origin); seenObservations.set(hashes.modelObservationHash, origin);
      }
    } else { assert.equal(sample, null); assert.equal(sampleSlot, null); }
    assert((step.point === null ? engine.skipTurn() : engine.playMove(step.point)).success, `Illegal committed action ${task.id}/${ordinal}`);
    assert.deepEqual(normalizedState(runtime.serializeEngineState(engine)), normalizedState(step.after));
    prefixHash = sealed.integrity; actions++; behaviors[step.policy.kind] = (behaviors[step.policy.kind] ?? 0) + 1;
  }
  assert.equal(sampleCount, episode.samples.length); assert.equal(prefixHash, episode.finalPrefixHash);
  assert.deepEqual(normalizedState(runtime.serializeEngineState(engine)), normalizedState(episode.finalState));
  assert.equal(engine.gameOver, episode.terminal); assert.equal(episode.truncated, !engine.gameOver); assert.equal(episode.terminalReward, null);
  assert(engine.gameOver || episode.actions.length === config.maxSteps);
  for (const slot of episode.sampleSlots) {
    if (slot.status === 'NOT_REACHED') { assert(slot.ply >= episode.actions.length); counts[`not-reached:${slot.reason}`] = (counts[`not-reached:${slot.reason}`] ?? 0) + 1; }
  }
  coverage.push({ id: task.id, playerCount: task.playerCount, split: task.split, actions: episode.actions.length,
    samples: sampleCount, samplePlies: episode.samples.map(s => s.ply), terminal: episode.terminal, truncated: episode.truncated });
  await atomic(resolve(auditRoot, 'checkpoint.json'), seal({ identity, status: 'RUNNING', actions, accepted, excluded, canonicalLegalSetChecks,
    seenStates: [...seenStates], seenObservations: [...seenObservations], counts, coverage, behaviors }));
  await progress('RUNNING');
  if (process.argv.includes('--crash-after-episode') && coverage.length === Number(process.argv[process.argv.indexOf('--crash-after-episode') + 1])
    && !await json(resolve(auditRoot, 'crash-injected.json'), true)) {
    await atomic(resolve(auditRoot, 'crash-injected.json'), { episodes: coverage.length }); process.exit(86);
  }
}
assert.equal(actions, manifest.actions); assert.equal(accepted, manifest.samples);
const report = { status: 'PASS_LATE_DATA_CANONICAL_REPLAY_AND_DISJOINT_INPUTS', evidenceTier: manifest.config.evidenceTier,
  manifestSha256: sha(manifestRaw), identity: manifest.identity, trajectories: manifest.episodes.length, actions,
  acceptedSamples: accepted, excludedSampleSlots: excluded, counts, behaviorCounts: behaviors, canonicalLegalSetChecks,
  wholeTrajectorySplits: true, observationInputsDisjointAcrossAllAcceptedSamples: true,
  oldTrainingAndEvaluationInputsExcluded: true, terminal: coverage.filter(row => row.terminal).length,
  truncated: coverage.filter(row => row.truncated).length, coverage,
  command: [process.execPath, fileURLToPath(import.meta.url), run, output, '--audit-root', auditRoot], verifierSha256,
  exclusionSourceFiles: Object.keys(exclusion.sourceHashes).length, exclusionIndexCounts: exclusion.counts,
  boundaries: ['Complete canonical action replay, full history/RNG/prefix continuity, input parity and negative-filter checks.',
    'CandidateFeatures16 and each behavior argmax are source-bound but not independently recalculated by this audit.',
    'No labels, terminal reward fitting, teacher strength or playing-strength claim.',
    'Conservative observation exclusion ignores legal masks; it may exclude extra states but cannot permit a duplicate visible observation.'] };
const previousReport = await json(output, true);
if (previousReport) assert.deepEqual(previousReport, report, 'Conflicting final audit receipt');
else await atomic(output, report);
console.log(JSON.stringify(report));
await atomic(resolve(auditRoot, 'checkpoint.json'), seal({ identity, status: 'COMPLETE', actions, accepted, excluded, canonicalLegalSetChecks,
  seenStates: [...seenStates], seenObservations: [...seenObservations], counts, coverage, behaviors, reportSha256: sha(await readFile(output)) }));
await progress('COMPLETE');
}
} catch (error) { await progress('FATAL'); throw error; } finally { await unlock(); }
