import { rejectRetiredTrainingEntry } from "./training-policy-v1.mjs";
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, seal, unseal, sha, atomic, immutable, lease, rng, choose, encode, restoreEngine, identityFiles } from './multiplayer-data-lib.mjs';
import { loadLateRuntime, quarantineLateTemps, tasksFor, sampleSignatures, normalizedState, digest } from './multiplayer-late-data-lib.mjs';
const self = fileURLToPath(import.meta.url), here = dirname(self);
const option = (name, fallback) => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback;
const run = resolve(option('--run-root', 'local_artifacts/multiplayer-20261023/late-data-v1'));
const configPath = resolve(option('--config', 'web/tools/configs/multiplayer-late-data-v1.json'));
const checkpointPath = resolve(run, 'checkpoint.json'); let cp, identity, unlock;
const progress = status => atomic(resolve(run, 'progress.json'), { status, identity, progress_units: cp?.steps ?? 0,
  episodes: cp?.completed.length ?? 0, acceptedSamples: Object.keys(cp?.seenObservations ?? {}).length });
const stepPath = (id, ordinal) => resolve(run, 'steps', id, `${String(ordinal).padStart(5, '0')}.json`);
const stateHash = state => digest(normalizedState(state));
const marker = async name => Boolean(await readFile(resolve(run, name)).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error)));
async function inject(point, unit) {
  if (point === option('--crash-point', '') && unit === Number(option('--crash-at', '-1')) && !await json(resolve(run, 'crash-injected.json'), true)) {
    await atomic(resolve(run, 'crash-injected.json'), { point, unit }); process.exit(86);
  }
}
async function main() {
  rejectRetiredTrainingEntry("multiplayer-late-data-run-v1");
  await mkdir(run, { recursive: true }); unlock = await lease(run); await quarantineLateTemps(run);
  const config = await json(configPath), preparation = unseal(await json(resolve(run, 'preparation.json')));
  assert.equal(config.schema, 'lifeline-multiplayer-late-data-config-v1');
  assert.equal(sha(await readFile(configPath)), preparation.configSha256, 'Prepared config drift');
  const budgetPath = resolve(run, 'absolute-budget.json'), budgetRaw = await json(budgetPath, true);
  assert(config.evidenceTier === 'RECOVERY-FIXTURE' || process.env.LIFELINE_SUPERVISOR_ATTEMPT, 'Real data generation requires independent supervision');
  assert(budgetRaw || config.evidenceTier === 'RECOVERY-FIXTURE' && !config.requireAbsoluteBudget, 'Real data generation requires an absolute budget');
  const budget = budgetRaw ? unseal(budgetRaw) : null;
  if (budget) {
    assert.equal(budget.schema, 'lifeline-absolute-budget-v1');
    assert.equal(budget.noResumeBudgetExtension, true);
    assert.equal(budget.configSha256, preparation.configSha256, 'Absolute budget config mismatch');
    assert.equal(budget.jobSha256, sha(await readFile(resolve(run, 'supervised-job.json'))), 'Absolute budget job mismatch');
    const job = await json(resolve(run, 'supervised-job.json'));
    assert.equal(resolve(job.run_root), run); assert(job.command.includes(self) && job.command.includes(configPath));
    assert(Number.isSafeInteger(budget.originalDeadlineEpochMs) && Number.isSafeInteger(budget.createdEpochMs));
    assert(budget.originalDeadlineEpochMs > budget.createdEpochMs && budget.originalDeadlineEpochMs - budget.createdEpochMs <= config.budgetMinutes * 60000 + 1);
    assert(Date.now() < budget.originalDeadlineEpochMs, 'Original absolute data budget exhausted');
  }
  const expired = async () => {
    if (!budget || Date.now() < budget.originalDeadlineEpochMs) return false;
    await writeFile(resolve(run, 'STOP'), 'Worker reached original absolute data budget.\n', { flag: 'a' });
    await progress('STOPPED'); return true;
  };
  const exclusionRaw = await readFile(resolve(run, 'exclusion-index.json'));
  assert.equal(sha(exclusionRaw), preparation.exclusionIndexSha256);
  const exclusion = unseal(JSON.parse(exclusionRaw)), excludedStates = new Map(exclusion.stateHashes), excludedObservations = new Map(exclusion.modelObservationHashes);
  const { runtime, frozen, source, model, modelSpec } = await loadLateRuntime(run);
  const sourceHashes = await identityFiles([self, resolve(here, 'multiplayer-data-lib.mjs'), resolve(here, 'multiplayer-late-data-lib.mjs'), configPath,
    resolve(run, 'preparation.json'), resolve(run, 'exclusion-index.json'), resolve(run, 'frozen-files.json'),
    ...(budget ? [budgetPath] : []), ...Object.keys(frozen).map(name => resolve(source, name))]);
  identity = sha(JSON.stringify(sourceHashes));
  const tasks = tasksFor(config); assert.deepEqual(tasks, preparation.tasks);
  assert(Math.abs(Object.values(config.behavior).reduce((a, b) => a + b, 0) - 1) < 1e-12);
  const previous = await json(checkpointPath, true);
  cp = previous ? unseal(previous) : { schema: 'lifeline-multiplayer-late-checkpoint-v1', identity, steps: 0,
    current: null, completed: [], seenStates: {}, seenObservations: {}, sourceHashes };
  assert.equal(cp.identity, identity, 'Frozen source/config/evidence identity drift');
  for (const ref of cp.completed) {
    const bytes = await readFile(resolve(run, ref.path)); assert.equal(sha(bytes), ref.sha256); unseal(JSON.parse(bytes));
  }
  for (const task of tasks) {
    if (await expired()) return 75;
    if (cp.completed.some(ref => ref.id === task.id)) continue;
    if (!cp.current) {
      const fresh = runtime.isolatedSearchEngine(new runtime.GameEngine({ gridSize: task.gridSize, playerCount: task.playerCount, rulesVersion: 'territory-v2', deferTerritoryUpdates: true }));
      const state = runtime.serializeEngineState(fresh);
      cp.current = { id: task.id, count: 0, state, rngState: task.seed >>> 0, prefixHash: stateHash(state), initialStateHash: stateHash(state) };
      await atomic(checkpointPath, seal(cp));
    }
    assert.equal(cp.current.id, task.id, 'Trajectory order drift');
    let priorHash = cp.current.initialStateHash;
    for (let ordinal = 0; ordinal < cp.current.count; ordinal++) {
      const raw = await json(stepPath(task.id, ordinal)), step = unseal(raw); assert.equal(step.id, task.id); assert.equal(step.ordinal, ordinal);
      assert.equal(step.prefixHash, priorHash);
      priorHash = raw.integrity;
      if (ordinal === cp.current.count - 1) {
        assert.equal(stateHash(step.after), stateHash(cp.current.state)); assert.equal(step.rngAfter, cp.current.rngState); assert.equal(priorHash, cp.current.prefixHash);
      }
    }
    let engine = restoreEngine(runtime, cp.current.state), random = rng(cp.current.rngState);
    const medium = await runtime.createMediumRuntime(engine), fastMedium = new runtime.FastMultiplayerPolicy(medium.policySpec);
    while (!engine.gameOver && cp.current.count < config.maxSteps) {
      if (await expired()) return 75;
      if (await marker('STOP') || await marker('PAUSE')) { await progress(await marker('STOP') ? 'STOPPED' : 'PAUSED'); return 75; }
      const ordinal = cp.current.count, path = stepPath(task.id, ordinal), orphan = await json(path, true);
      let step, sealedStep;
      const before = runtime.serializeEngineState(engine);
      if (orphan) {
        step = unseal(orphan); sealedStep = orphan;
        assert.equal(step.id, task.id); assert.equal(step.ordinal, ordinal);
        assert.equal(step.beforeHash, stateHash(before)); assert.equal(step.prefixHash, cp.current.prefixHash); assert.equal(step.rngBefore, random.state);
        assert((step.point === null ? engine.skipTurn() : engine.playMove(step.point)).success);
        assert.equal(stateHash(runtime.serializeEngineState(engine)), stateHash(step.after)); random.state = step.rngAfter;
      } else {
        const player = engine.currentPlayer, rngBefore = random.state, draw = random.next();
        let point = null, policy, slot = null, sample = null;
        if (config.samplePlies.includes(ordinal)) {
          const candidates = runtime.fastPolicyCandidates(engine), encoded = encode(engine, candidates), hashes = sampleSignatures(before, encoded);
          const externalReason = excludedStates.get(hashes.stateHash) ?? excludedObservations.get(hashes.modelObservationHash);
          const duplicate = cp.seenStates[hashes.stateHash] ?? cp.seenObservations[hashes.modelObservationHash];
          const reason = externalReason ? `excluded:${externalReason}` : duplicate ? `duplicate:${duplicate.split}` : null;
          slot = { ply: ordinal, ...hashes, status: reason ? 'EXCLUDED' : 'ACCEPTED', reason, duplicateOf: duplicate?.sampleId ?? null };
          if (!reason) {
            sample = { schema: 'lifeline-multiplayer-late-state-v1', schemaVersion: 1,
              sampleId: `${task.id}-ply${ordinal}`, trajectoryId: task.id, seed: task.seed, split: task.split,
              playerCount: task.playerCount, gridSize: task.gridSize, boardShape: engine.boardShape, ruleVersion: engine.rulesVersion,
              ply: ordinal, actor: player, currentPlayer: player, state: before, ...hashes,
              validPositions: engine.validPositions.map(p => [...p]), legalPlacementIndices: [...encoded.legal],
              legalPlacementMask: engine.validPositions.map((_, index) => +encoded.legal.includes(index)),
              ...encoded, prefixHash: cp.current.prefixHash, policyTarget: null, labelStatus: 'UNLABELED' };
          }
        }
        const legal = engine.getLegalMoves(player);
        if (!legal.length) policy = { kind: 'forced-pass', modelId: null, assetSha256: null };
        else if (draw < config.behavior.fastMedium) {
          point = fastMedium.getTopMoves(engine, player, 1)[0]?.point;
          assert(Array.isArray(point));
          policy = { kind: 'fast-medium', modelId: medium.modelInfo.id, specHash: digest(medium.policySpec), assetSha256: null };
        } else if (draw < config.behavior.fastMedium + config.behavior.gnnPlacement) {
          const output = model.evaluate(engine), best = [...output.priors].sort((a, b) => b.prior - a.prior || a.point[1] - b.point[1] || a.point[0] - b.point[0])[0];
          assert(best); point = best.point;
          policy = { kind: 'gnn-placement', modelId: modelSpec.id, assetSha256: modelSpec.asset_sha256 };
        } else {
          point = choose(legal, random).point; policy = { kind: 'uniform-placement', modelId: null, assetSha256: null };
        }
        policy.sourceHashes = { GameEngine: frozen['GameEngine.js'], MultiplayerRuntime: frozen['MultiplayerRuntime.js'],
          MultiplayerModel: frozen['MultiplayerModel.js'], MultiplayerSearch: frozen['MultiplayerSearch.js'] };
        assert.equal(stateHash(runtime.serializeEngineState(engine)), stateHash(before), 'Behavior or encoder changed the original state');
        if (sample) sample.behavior = { point, policy, mixtureDraw: draw };
        assert((point === null ? engine.skipTurn() : engine.playMove(point)).success, 'Behavior action illegal');
        step = { schema: 'lifeline-multiplayer-late-step-v1', id: task.id, ordinal, player, point, policy,
          mixtureDraw: draw, rngBefore, rngAfter: random.state, prefixHash: cp.current.prefixHash,
          beforeHash: stateHash(before), sampleSlot: slot, sample, after: runtime.serializeEngineState(engine) };
        sealedStep = seal(step); await immutable(path, sealedStep); await inject('after-step', cp.steps + 1);
      }
      if (step.sample) {
        const ref = { sampleId: step.sample.sampleId, split: task.split, trajectoryId: task.id };
        assert(!cp.seenStates[step.sample.stateHash]); assert(!cp.seenObservations[step.sample.modelObservationHash]);
        cp.seenStates[step.sample.stateHash] = ref; cp.seenObservations[step.sample.modelObservationHash] = ref;
      }
      cp.current = { ...cp.current, count: ordinal + 1, state: step.after, rngState: step.rngAfter, prefixHash: sealedStep.integrity };
      cp.steps++; await atomic(checkpointPath, seal(cp)); await progress('RUNNING'); await inject('after-checkpoint', cp.steps);
      if (cp.steps === Number(option('--yield-after', '-1'))) { await progress('YIELDED'); return 75; }
    }
    const steps = []; for (let ordinal = 0; ordinal < cp.current.count; ordinal++) steps.push(unseal(await json(stepPath(task.id, ordinal))));
    const slots = config.samplePlies.map(ply => steps.find(step => step.ordinal === ply)?.sampleSlot ?? {
      ply, status: 'NOT_REACHED', reason: engine.gameOver ? 'natural-terminal' : 'action-cap' });
    const episode = seal({ schema: 'lifeline-multiplayer-late-episode-v1', ...task, boardShape: engine.boardShape,
      rulesVersion: engine.rulesVersion, actions: steps.map(({ sample, sampleSlot, after, ...action }) => action),
      samples: steps.flatMap(step => step.sample ? [step.sample] : []), sampleSlots: slots,
      finalState: runtime.serializeEngineState(engine), finalPrefixHash: cp.current.prefixHash,
      terminal: engine.gameOver, truncated: !engine.gameOver, terminalReward: null,
      boundary: 'Unlabeled states only; terminal scores and heuristic rewards are not invented. No training/strength claim.' });
    const path = `episodes/${task.id}.json`; await immutable(resolve(run, path), episode); await inject('after-episode', cp.steps);
    cp.completed.push({ id: task.id, path, sha256: sha(await readFile(resolve(run, path))), split: task.split,
      playerCount: task.playerCount, gridSize: task.gridSize, actions: steps.length, samples: episode.samples.length,
      terminal: episode.terminal, truncated: episode.truncated }); cp.current = null;
    await atomic(checkpointPath, seal(cp)); await progress('RUNNING');
  }
  if (await expired()) return 75;
  await immutable(resolve(run, 'manifest.json'), seal({ schema: 'lifeline-multiplayer-late-dataset-v1', status: 'COMPLETE',
    identity, sourceHashes, config, episodes: cp.completed, actions: cp.steps, samples: Object.keys(cp.seenObservations).length,
    wholeTrajectorySplits: true, conservativeObservationDeduplication: true, labels: null,
    boundary: 'Development states, at most 24 independent trajectory seeds. No terminal reward for truncation, no evaluation-trajectory replay or label reuse, no strength claim.' }));
  await progress('COMPLETE'); return 0;
}
try { process.exitCode = await main(); }
catch (error) { if (identity) await progress('FATAL').catch(() => {}); console.error(error.stack); process.exitCode = error.code === 'EADDRINUSE' ? 76 : 78; }
finally { if (unlock) await unlock(); }
