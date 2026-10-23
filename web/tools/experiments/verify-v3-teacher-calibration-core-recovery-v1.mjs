// Independent real-core short recovery check. Importing this file starts no job.
// Execute only inside a separately approved bounded process. No cost/strength gate.
import assert from 'node:assert/strict';
import { readFile, open, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sha, seal, unseal, immutable, lease } from '../multiplayer-data-lib.mjs';
import { CORE, loadFrozenCore, verifyInputs, runtimeSourceHashes, hashFile } from './v3-teacher-calibration-probe-v1.mjs';

const SELF = fileURLToPath(import.meta.url);
const option = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null;
const clone = value => structuredClone(value);
const stateHash = value => sha(JSON.stringify(value));

// Replays saved actions through a fresh, unmodified, nonbatch GameEngine. This
// does not invoke the calibration core's restore or commit implementation.
function independentReplay(runtime, body) {
  const engine = new runtime.GameEngine({ playerCount: body.engine.state.playerCount,
    gridSize: 5, rulesVersion: 'territory-v3', deferTerritoryUpdates: true });
  const counts = Object.fromEntries(engine.activePlayers.map(player => [player, 0]));
  assert.equal(stateHash(runtime.serializeEngineState(engine)), body.initialStateSha256);
  for (const [index, action] of body.actions.entries()) {
    assert.equal(Object.getPrototypeOf(engine), runtime.GameEngine.prototype);
    for (const name of ['playMove', 'skipTurn', 'getLegalMoves', '_hasValidMoves', 'getSnapshot', '_checkAndAutoSkip'])
      assert.equal(engine[name], runtime.GameEngine.prototype[name]);
    assert.equal(engine._isReplayingBatch, false);
    assert.equal(engine.gameOver, false); assert.equal(action.ordinal, index + 1);
    const before = runtime.serializeEngineState(engine);
    assert.equal(stateHash(before), action.preStateSha256); assert.equal(before.currentPlayer, action.actor);
    const result = action.point === null ? engine.skipTurn() : engine.playMove(action.point);
    assert(result.success && result.snapshot, 'Saved action must be a real successful nonbatch submission');
    const after = runtime.serializeEngineState(engine);
    assert.equal(stateHash(after), action.postStateSha256);
    assert.equal(after.positionRevision, before.positionRevision + 1);
    assert.equal(after.turnCount, before.turnCount + Number(action.point !== null));
    assert.equal(action.native.automaticSkips, after.consecutiveSkips
      - (action.point === null ? before.consecutiveSkips + 1 : 0));
    assert.equal(action.native.currentPlayerAfter, after.currentPlayer);
    assert.equal(action.native.gameOver, after.gameOver);
    counts[action.actor]++;
  }
  assert.deepEqual(runtime.serializeEngineState(engine), body.engine.state);
  assert.deepEqual(counts, body.decisionCounts);
  const replay = engine._captureReplayState();
  assert.deepEqual({ territoryStateRevision: replay.territoryStateRevision,
    territoryCacheRevision: replay.territoryCacheRevision, cachedTerritories: replay.cachedTerritories }, body.engine.territoryCache);
  assert.deepEqual(engine._snapshotLegalCache ?? null, body.engine.snapshotLegalCache);
  return { stateSha256: stateHash(body.engine.state), actions: body.actions.length, decisionCounts: counts,
    nativeNonbatchReplay: true, fullTerritoryAndSnapshotLegalCacheEqual: true };
}

export async function verifyV3CoreRecovery(runRoot, outputPath) {
  const run = resolve(runRoot), out = resolve(outputPath), started = performance.now();
  const protocolPath = resolve(run, 'protocol.json'), protocolBytes = await readFile(protocolPath);
  const protocol = unseal(JSON.parse(protocolBytes));
  // A prepared synthetic-supervision directory supplies only the immutable
  // source snapshot. This verifier explicitly loads and exercises the real core.
  assert.equal(protocol.config.recoveryFixture, true);
  assert.equal(protocol.config.scope, 'synthetic-supervision-only');
  await verifyInputs(run, protocol);
  const sourcesBefore = await runtimeSourceHashes();
  assert.deepEqual(sourcesBefore, protocol.runtimeSourceHashes);
  const verifierSha256 = await hashFile(SELF), release = await lease(run);
  const artifacts = resolve(run, 'real-core-short-recovery');
  const report = { schema: 'lifeline-v3-calibration-core-recovery-verification-v1',
    status: 'RUNNING_REAL_V3_CORE_SHORT_RECOVERY', fixture: false, sourceHashesUnchanged: false,
    nodeVersion: process.version, verifierSha256, runtimeSourceHashes: sourcesBefore,
    implementationHashes: protocol.implementations,
    container: { recoveryFixture: true, purpose: 'frozen-source-container-only',
      protocolPath, protocolSha256: sha(protocolBytes), bindingIdentity: protocol.bindingIdentity },
    playerCounts: [], cases: [], artifactRefs: [],
    scope: 'Two real full-Medium root decisions per player count. Durable JSON restore in a fresh core; one uninterrupted control continuation and independent native nonbatch replay.',
    processKillRecoveryVerified: false, proposalRecoveryVerified: false, continuationRecoveryVerified: false,
    timingClaim: false, strengthClaim: false, calibrationComplete: false, teacherQualified: false,
    productionPromoted: false };
  let loaded;
  try {
    await mkdir(artifacts, { recursive: false });
    loaded = await loadFrozenCore(run, protocol);
    const { runtime, simpleSpec } = loaded;
    const coreModule = await import(pathToFileURL(resolve(run, 'frozen', CORE)).href);
    const makeCore = events => coreModule.createV3CalibrationCore({ runtime, simpleSpec,
      bindingIdentity: protocol.bindingIdentity,
      mediumProvider: async engine => {
        const medium = await runtime.createMediumRuntime(engine), actual = medium.ai;
        return { ...medium, ai: {
          get lastSearch() { return actual.lastSearch; },
          getTopMoves(source, actor, topN) {
            events.push({ actor, stateSha256: stateHash(runtime.serializeEngineState(source)), topN });
            return actual.getTopMoves(source, actor, topN);
          },
        } };
      } });
    const persist = async (name, value) => {
      const path = resolve(artifacts, name), bytes = JSON.stringify(value, null, 2) + '\n';
      const file = await open(path, 'wx');
      try { await file.writeFile(bytes); await file.sync(); } finally { await file.close(); }
      const readBack = await readFile(path); assert.equal(sha(readBack), sha(bytes));
      report.artifactRefs.push({ path, sha256: sha(readBack), bytes: readBack.length });
      return JSON.parse(readBack);
    };
    for (const players of [3, 4, 5, 6]) {
      const controlCalls = [], resumedCalls = [], control = makeCore(controlCalls);
      const initial = await control.createRoot(players), initialBody = control.validateCheckpoint(initial);
      assert.equal(initialBody.targetDecisions, 4 * players); assert.equal(initialBody.sequence, 0);
      assert.equal(initialBody.actions.length, 0); assert.equal(controlCalls.length, 0);
      const first = await control.stepRoot(initial), firstBody = control.validateCheckpoint(first);
      assert.equal(firstBody.phase, 'GENERATING', 'Fixed short recovery witness must permit a next root decision');
      assert.equal(firstBody.sequence, 1); assert.equal(firstBody.actions.length, 1);
      assert.equal(controlCalls.length, 1); independentReplay(runtime, firstBody);
      const diskFirst = await persist(`p${players}-after-one.json`, first);
      assert.deepEqual(diskFirst, first);
      // The completed first decision is shared by both paths; neither branch
      // selects it again. Only their next decision is independently recomputed.
      const uninterrupted = await control.stepRoot(first);
      assert.equal(controlCalls.length, 2);
      const resumed = makeCore(resumedCalls);
      assert.equal(resumed.identity, control.identity); assert.equal(resumedCalls.length, 0);
      const recoveredBody = resumed.validateCheckpoint(diskFirst);
      const recoveredEngine = resumed.restoreEngine(recoveredBody.engine);
      assert.deepEqual(runtime.serializeEngineState(recoveredEngine), firstBody.engine.state);
      assert.equal(resumedCalls.length, 0, 'Checkpoint validation/restore must not select a completed action');
      const continued = await resumed.stepRoot(diskFirst);
      assert.equal(resumedCalls.length, 1, 'Resume must select exactly the unsaved next action');
      assert.deepEqual(continued, uninterrupted, 'Recovered core must produce the complete same deterministic checkpoint');
      const second = resumed.validateCheckpoint(continued);
      assert.equal(second.sequence, 2); assert.equal(second.actions.length, 2);
      assert.deepEqual(second.actions[0], firstBody.actions[0]);
      assert.equal(resumedCalls[0].stateSha256, firstBody.stateSha256);
      assert.equal(resumedCalls[0].actor, firstBody.engine.state.currentPlayer);
      const replay = independentReplay(runtime, second);
      const diskSecond = await persist(`p${players}-after-two.json`, continued);
      assert.deepEqual(resumed.validateCheckpoint(diskSecond), second);
      const corrupt = clone(diskFirst); corrupt.engine.state.turnCount++;
      assert.throws(() => resumed.validateCheckpoint(corrupt), /integrity/i);
      const wrongBinding = coreModule.createV3CalibrationCore({ runtime, simpleSpec,
        mediumProvider: runtime.createMediumRuntime, bindingIdentity: protocol.bindingIdentity === '0'.repeat(64) ? '1'.repeat(64) : '0'.repeat(64) });
      assert.throws(() => wrongBinding.validateCheckpoint(diskFirst));
      report.playerCounts.push(players);
      const row = { players, pass: true, rootMedium: firstBody.medium.modelInfo.id,
        persistedSequence: 1, restoredNextSequence: 2, controlPolicyDecisions: controlCalls.length,
        resumedPolicyDecisions: resumedCalls.length, checkpointIntegrity: continued.integrity,
        corruptionRejected: true, otherBindingRejected: true, ...replay };
      report.cases.push(row); await persist(`p${players}-case.json`, row);
    }
    await verifyInputs(run, protocol);
    assert.deepEqual(await runtimeSourceHashes(), sourcesBefore);
    assert.equal(await hashFile(SELF), verifierSha256);
    assert.deepEqual(report.playerCounts, [3, 4, 5, 6]);
    report.sourceHashesUnchanged = true;
    report.status = 'PASS_REAL_V3_CORE_SHORT_RECOVERY';
  } catch (error) {
    report.status = 'FAIL_REAL_V3_CORE_SHORT_RECOVERY';
    report.error = { message: error.message, stack: error.stack };
  } finally {
    loaded?.close();
    report.elapsedMs = performance.now() - started;
    await mkdir(dirname(out), { recursive: true });
    try { await immutable(out, seal(report)); } finally { await release(); }
  }
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === SELF) {
  const run = option('--run-root'), out = option('--out');
  assert(run && out, '--run-root PREPARED_FIXTURE_CONTAINER --out FRESH_RECEIPT required');
  const report = await verifyV3CoreRecovery(run, out);
  console.log(JSON.stringify({ status: report.status, playerCounts: report.playerCounts,
    cases: report.cases.length, sourceHashesUnchanged: report.sourceHashesUnchanged, error: report.error }));
  if (report.status !== 'PASS_REAL_V3_CORE_SHORT_RECOVERY') process.exitCode = 1;
}
