// Bounded native audit of immutable completed results after an explicitly stopped append.
// No policy, search, generation, parent-prefix replay, or qualification completion.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, unseal, seal, sha, immutable, loadRuntime } from './multiplayer-data-lib.mjs';
const [rootArg, outputArg] = process.argv.slice(2); assert(rootArg && outputArg);
const root = resolve(rootArg), output = resolve(outputArg), started = performance.now(), maximumWallMs = 55000;
const self = fileURLToPath(import.meta.url), sourceSha256 = sha(await readFile(self));
const hashFile = async path => sha(await readFile(path)), hashValue = value => sha(JSON.stringify(value));
const bounded = () => { if (performance.now() - started > maximumWallMs) { const error = new Error('Bounded partial native audit wall cap'); error.code = 'PARTIAL_AUDIT_CAP'; throw error; } };
const local = resolve(root, 'partial-native-audit-v1'); await mkdir(local, { recursive: true });
const protocolPath = resolve(root, 'protocol.json'), protocol = unseal(await json(protocolPath)), identity = hashValue(protocol);
assert.equal(protocol.schema, 'lifeline-teacher-qualification-append-protocol-v1'); assert(!protocol.config.recoveryFixture);
const supervisorPath = resolve(root, 'supervisor-state.json'), guardPath = resolve(root, 'original-deadline-guard.json'), budgetPath = resolve(root, 'absolute-budget.json');
const supervisor = unseal(await json(supervisorPath)), guard = unseal(await json(guardPath)), budget = unseal(await json(budgetPath));
assert.equal(supervisor.status, 'STOPPED'); assert.equal(supervisor.worker_pid, null); assert(await readFile(resolve(root, 'STOP')));
assert.equal(guard.status, 'TERMINAL_SUPERVISOR'); assert.equal(guard.supervisorStatus, 'STOPPED');
assert.equal(budget.noResumeBudgetExtension, true); assert.equal(budget.protocolSha256, await hashFile(protocolPath));
assert(!await json(resolve(root, 'verification.json'), true), 'A partial audit must not replace a completed full-run proof');
const fixedFiles = { [protocolPath]: await hashFile(protocolPath), [supervisorPath]: await hashFile(supervisorPath), [guardPath]: await hashFile(guardPath), [budgetPath]: await hashFile(budgetPath),
  ...protocol.files, ...protocol.implementations };
for (const [path, expected] of Object.entries(fixedFiles)) assert.equal(await hashFile(path), expected, `Stopped evidence/source drift: ${path}`);
for (const [path, expected] of Object.entries(protocol.frozen)) assert.equal(await hashFile(resolve(root, 'frozen', path)), expected);
const inputs = [], inFlight = [];
for (const unit of protocol.units) {
  const resultPath = resolve(root, 'units', unit.id, 'result.json'), row = await json(resultPath, true);
  if (row) inputs.push({ unit, resultPath, result: unseal(row), resultSha256: await hashFile(resultPath) });
  else {
    const checkpointPath = resolve(root, 'units', unit.id, 'checkpoint.json'), raw = await json(checkpointPath, true);
    if (raw) { const cp = unseal(raw); assert.equal(cp.identity, identity); assert.equal(cp.unitIdentity, hashValue({ identity, unit }));
      inFlight.push({ id: unit.id, checkpointPath, checkpointSha256: await hashFile(checkpointPath), suffixActions: cp.suffixActions.length, audited: false }); }
  }
}
assert.equal(inputs.length, 14, 'This frozen partial audit covers exactly the 14 completed results at the stop decision');
assert.equal(inputs.filter(({result}) => result.inheritedTerminal).length, 10);
assert.equal(inputs.filter(({result}) => !result.inheritedTerminal && result.terminal).length, 2);
assert.equal(inputs.filter(({result}) => result.truncated).length, 2);
assert.equal(inFlight.length, 1);
const runtime = await loadRuntime(resolve(root, 'frozen')), refs = [], rows = [], diagnostics = [];
function nativeEngine(state) {
  const engine = new runtime.GameEngine({ ...state, deferTerritoryUpdates: true });
  Object.assign(engine, { grid: new Map(state.gridEntries), edges: Object.fromEntries(engine.activePlayers.map(player => [player, new Set(state.edges[player])])),
    historyHashes: new Set(state.historyHashes), resignedPlayers: new Set(state.resignedPlayers), currentPlayer: state.currentPlayer,
    gameOver: state.gameOver, turnCount: state.turnCount, consecutiveSkips: state.consecutiveSkips, positionRevision: state.positionRevision,
    _territoryStateRevision: state.positionRevision, _territoryCacheRevision: -1, _isReplayingBatch: true });
  assert.equal(Object.hasOwn(engine, 'playMove'), false); assert.equal(Object.hasOwn(engine, 'getLegalMoves'), false);
  return engine;
}
function nativeOutcome(engine, actor) {
  if (!engine.gameOver) return null;
  runtime.GameEngine.prototype._updateTerritories.call(engine);
  const scores = Object.fromEntries(engine.activePlayers.map(player => [player, engine.cachedTerritories[player].area]));
  const alive = engine.activePlayers.filter(player => !engine.resignedPlayers.has(player));
  const maximum = Math.max(...alive.map(player => scores[player])), winners = alive.filter(player => scores[player] === maximum);
  const shares = Object.fromEntries(engine.activePlayers.map(player => [player, winners.includes(player) ? 1 / winners.length : 0]));
  return { scores, winners, shares, actorShare: shares[actor] };
}
let failure = null;
try {
  for (const input of inputs) {
    bounded(); const { unit, result, resultSha256 } = input;
    assert.equal(result.schema, 'lifeline-teacher-qualification-append-unit-v1'); assert.equal(result.identity, identity);
    assert.equal(result.unitIdentity, hashValue({ identity, unit }));
    for (const [key, value] of Object.entries(unit)) assert.deepEqual(result[key], value);
    assert.equal(result.appendedPlies, result.suffixActions.length); assert.equal(result.continuedPlies, unit.parentContinuedPlies + result.appendedPlies);
    assert.equal(result.terminal, result.finalState.gameOver); assert.equal(result.truncated, !result.terminal);
    const parent = unseal(await json(unit.parentResult.path)), parentAudit = unseal(await json(unit.parentAudit.path));
    assert.equal(await hashFile(unit.parentResult.path), unit.parentResult.sha256); assert.equal(await hashFile(unit.parentAudit.path), unit.parentAudit.sha256);
    assert.equal(parentAudit.status, 'PASS_NATIVE_QUALIFICATION_UNIT_REPLAY'); assert.equal(parentAudit.identity, protocol.parentQualification.protocolIdentity);
    assert.equal(parentAudit.resultSha256, unit.parentResult.sha256); assert.equal(parentAudit.actions, parent.actions.length);
    assert.equal(parentAudit.terminal, parent.terminal); assert.equal(parentAudit.actorShare, parent.outcome?.actorShare ?? null);
    assert.equal(hashValue(parent.finalState), unit.parentFinalStateSha256); assert.equal(hashValue(parent.actions), unit.parentActionsSha256);
    const auditPath = resolve(local, `${unit.id}.json`), prior = await json(auditPath, true); let audit;
    if (prior) {
      audit = unseal(prior); assert.equal(audit.status, 'PASS_PARTIAL_NATIVE_APPEND_UNIT_AUDIT');
      assert.equal(audit.sourceSha256, sourceSha256); assert.equal(audit.identity, identity); assert.equal(audit.unitIdentity, result.unitIdentity);
      assert.equal(audit.resultSha256, resultSha256); assert.equal(audit.parentResultSha256, unit.parentResult.sha256); assert.equal(audit.parentAuditSha256, unit.parentAudit.sha256);
    } else {
      let diagnostic = null;
      if (unit.inheritedTerminal) {
        assert.equal(result.suffixActions.length, 0); assert.deepEqual(result.finalState, parent.finalState); assert.deepEqual(result.outcome, parent.outcome);
      } else {
        const engine = nativeEngine(parent.finalState); assert.equal(hashValue(runtime.serializeEngineState(engine)), unit.parentFinalStateSha256);
        for (const action of result.suffixActions) {
          bounded(); assert(!engine.gameOver); assert.equal(action.actor, engine.currentPlayer);
          assert.equal(action.beforeHash, hashValue(runtime.serializeEngineState(engine)));
          if (action.point === null) { assert.equal(engine.getLegalMoves().length, 0); assert(engine.skipTurn().success); }
          else assert(engine.playMove(action.point).success);
          assert.equal(action.afterHash, hashValue(runtime.serializeEngineState(engine)));
        }
        assert.deepEqual(runtime.serializeEngineState(engine), result.finalState); assert.equal(engine.gameOver, result.terminal);
        assert.deepEqual(nativeOutcome(engine, unit.actor), result.outcome);
        if (result.truncated) {
          assert.equal(result.appendedPlies, 512); assert.equal(result.continuedPlies, 768); assert.equal(result.outcome, null);
          const before = hashValue(runtime.serializeEngineState(engine)), legalPlacements = engine.getLegalMoves().length, metrics = runtime.multiplayerMetrics(engine);
          assert.equal(hashValue(runtime.serializeEngineState(engine)), before);
          diagnostic = { id: unit.id, playerCount: unit.playerCount, legalPlacements, historyLength: result.finalState.historyHashes.length,
            nodeCount: Object.values(metrics).reduce((sum, value) => sum + value.nodes, 0), occupiedPointCoverage: Object.values(metrics).reduce((sum, value) => sum + value.coverage, 0) };
        }
      }
      bounded(); audit = { schema: 'lifeline-partial-native-append-unit-audit-v1', status: 'PASS_PARTIAL_NATIVE_APPEND_UNIT_AUDIT',
        sourceSha256, identity, unitIdentity: result.unitIdentity, id: unit.id,
        kind: unit.inheritedTerminal ? 'inherited-parent-native-audit' : 'independent-native-suffix-replay',
        parentResultSha256: unit.parentResult.sha256, parentAuditSha256: unit.parentAudit.sha256, resultSha256,
        suffixActions: result.suffixActions.length, terminal: result.terminal, truncated: result.truncated, diagnostic };
      await immutable(auditPath, seal(audit));
    }
    rows.push(audit); if (audit.diagnostic) diagnostics.push(audit.diagnostic);
    refs.push({ id: unit.id, path: auditPath, sha256: await hashFile(auditPath), resultPath: input.resultPath, resultSha256 });
  }
  for (const [path, expected] of Object.entries(fixedFiles)) assert.equal(await hashFile(path), expected, `Stopped evidence changed during partial audit: ${path}`);
  for (const input of inputs) assert.equal(await hashFile(input.resultPath), input.resultSha256);
  for (const checkpoint of inFlight) assert.equal(await hashFile(checkpoint.checkpointPath), checkpoint.checkpointSha256);
  assert.equal(await hashFile(self), sourceSha256); bounded();
} catch (error) { failure = { kind: error.code === 'PARTIAL_AUDIT_CAP' ? 'LIMIT_WALL' : 'FATAL_VALIDATION', message: error.message }; }
const report = { schema: 'lifeline-qualification-append-partial-native-audit-v1',
  status: failure ? 'INCOMPLETE_PARTIAL_NATIVE_AUDIT' : 'PASS_NATIVE_AUDIT_OF_14_COMPLETED_RESULTS_ONLY', root, identity,
  sourceSha256, protocolSha256: fixedFiles[protocolPath], supervisorStatus: supervisor.status, originalDeadlineEpochMs: budget.originalDeadlineEpochMs,
  absoluteBudgetSha256: fixedFiles[budgetPath], observedCompletedResults: inputs.length, auditedCompletedResults: rows.length,
  plannedQualificationUnits: 48, inheritedTerminals: rows.filter(row => row.kind === 'inherited-parent-native-audit').length,
  newlyReplayedUnits: rows.filter(row => row.kind === 'independent-native-suffix-replay').length,
  newlyAuditedNaturalTerminals: rows.filter(row => row.kind === 'independent-native-suffix-replay' && row.terminal).length,
  newlyAuditedTruncations: rows.filter(row => row.truncated).length, suffixActionsReplayed: rows.reduce((sum, row) => sum + row.suffixActions, 0),
  all48NaturalTerminals: false, qualificationPassed: false, fullLabelsUnlocked: false, modelFittingUnlocked: false,
  uncompletedUnits: 48 - inputs.length, inFlight, diagnostics, refs, failure, maximumWallMs, elapsedMs: performance.now() - started, command: process.argv,
  boundaries: ['Only immutable completed results at the explicit stop are audited; no absent results are fabricated and the 437-action in-flight checkpoint is preserved without an outcome.',
    'Ten parent terminal proofs inherited without rescoring; four completed appended suffixes replayed using native rule methods and exact native scoring only at gameOver.',
    'No policy decisions, search, new continuation, validation/heldout selection, full 48-unit verification, model fitting or strength claim.',
    'Repeated 512-ply append truncations make the fixed all-48-natural-terminal gate false. The stopped run and original deadline are not modified.'] };
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, audited: rows.length, inherited: report.inheritedTerminals, newNatural: report.newlyAuditedNaturalTerminals, newTruncated: report.newlyAuditedTruncations, suffixActionsReplayed: report.suffixActionsReplayed, elapsedMs: report.elapsedMs, failure }));
if (failure) process.exitCode = failure.kind === 'LIMIT_WALL' ? 124 : 78;
