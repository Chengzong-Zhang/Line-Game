// Completed fixed-state development qualification only, never heldout strength.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { unseal, sha, loadRuntime, restoreEngine } from './multiplayer-data-lib.mjs';
const [rootArg, outputArg] = process.argv.slice(2); assert(rootArg && outputArg);
const root = resolve(rootArg), hashes = {};
const read = async path => { const bytes = await readFile(resolve(root, path)); hashes[path] = sha(bytes); return unseal(JSON.parse(bytes)); };
const protocol = await read('protocol.json'), proof = await read('verification.json');
const supervisor = await read('supervisor-state.json'), budget = await read('absolute-budget.json');
const guard = await read('original-deadline-guard.json');
assert.equal(protocol.schema, 'lifeline-teacher-qualification-protocol-v3'); assert(!protocol.config.recoveryFixture);
assert.equal(proof.schema, 'lifeline-teacher-qualification-verification-v3');
assert.equal(proof.status, 'COMPLETE_48_QUALIFICATION_CONTINUATIONS_AND_NATIVE_REPLAY');
assert.equal(proof.evidenceTier, 'TRAIN_DEVELOPMENT_QUALIFICATION'); assert.equal(proof.identity, sha(JSON.stringify(protocol)));
assert.equal(supervisor.status, 'COMPLETE'); assert.equal(supervisor.worker_pid, null);
assert.equal(guard.status, 'COMPLETE_BEFORE_ORIGINAL_DEADLINE'); assert.equal(budget.protocolSha256, hashes['protocol.json']);
assert.equal(budget.noResumeBudgetExtension, true); assert.equal(proof.completed, 48); assert.equal(proof.audited, 48);
assert.deepEqual(proof.teacherCore, protocol.teacherCore); assert.deepEqual(proof.proposalStrategy, protocol.proposalStrategy);
assert.equal(proof.proposalStrategyIdentity, protocol.proposalStrategyIdentity);
assert.equal(proof.teacherLeafContractIdentity, protocol.teacherLeafContractIdentity);
assert.equal(proof.teacherProtocolIdentity, protocol.teacherProtocolIdentity);
assert.equal(proof.selectionSha256, protocol.selectionSha256); assert.equal(protocol.selections.length, 8);
for (const [path, expected] of Object.entries({ ...protocol.files, ...protocol.implementations })) assert.equal(sha(await readFile(path)), expected, `Source/input drift: ${path}`);
for (const [path, expected] of Object.entries(protocol.frozen)) assert.equal(sha(await readFile(resolve(root, 'frozen', path))), expected);
assert.equal(proof.resultRefs.length, 48); assert.equal(proof.auditRefs.length, 48);
assert.equal(new Set(proof.resultRefs.map(row => row.id)).size, 48); assert.equal(new Set(proof.auditRefs.map(row => row.id)).size, 48);
const units = [];
for (const ref of proof.resultRefs) {
  const row = await read(ref.path); assert.equal(hashes[ref.path], ref.sha256);
  assert.equal(row.schema, 'lifeline-teacher-qualification-unit-v3'); assert.equal(row.identity, proof.identity);
  const expected = protocol.units.find(unit => unit.id === ref.id); assert(expected); assert.equal(row.id, ref.id);
  assert.equal(row.unitIdentity, sha(JSON.stringify({ identity: proof.identity, unit: expected })));
  for (const key of ['sampleId', 'playerCount', 'response', 'variant', 'actor', 'point']) assert.deepEqual(row[key], expected[key]);
  assert.equal(row.truncated, !row.terminal); if (!row.terminal) assert.equal(row.outcome, null);
  const auditRef = proof.auditRefs.find(audit => audit.id === row.id); assert(auditRef);
  const audit = await read(auditRef.path); assert.equal(hashes[auditRef.path], auditRef.sha256);
  assert.equal(audit.status, 'PASS_NATIVE_QUALIFICATION_UNIT_REPLAY'); assert.equal(audit.identity, proof.identity);
  assert.equal(audit.resultSha256, ref.sha256); assert.equal(audit.terminal, row.terminal);
  assert.equal(audit.actorShare, row.outcome?.actorShare ?? null); assert.equal(audit.actions, row.actions.length);
  units.push(row);
}
// Recalculate pairing independently of the driver's summary helper.
const byResponse = ['medium','simple'].map(response => {
  const paired = protocol.selections.map(selected => {
    const triple = ['teacher','medium','gnn'].map(variant => units.filter(row => row.sampleId === selected.sampleId && row.response === response && row.variant === variant));
    assert(triple.every(rows => rows.length === 1)); const rows = triple.map(rows => rows[0]);
    const complete = rows.every(row => row.terminal && row.outcome !== null);
    return { sampleId: selected.sampleId, playerCount: selected.playerCount, complete,
      teacherMinusMedium: complete ? rows[0].outcome.actorShare - rows[1].outcome.actorShare : null,
      teacherMinusGnn: complete ? rows[0].outcome.actorShare - rows[2].outcome.actorShare : null };
  });
  const complete = paired.filter(row => row.complete), mean = key => complete.length ? complete.reduce((sum, row) => sum + row[key], 0) / complete.length : null;
  return { response, completePairs: complete.length, teacherMinusMedium: mean('teacherMinusMedium'), teacherMinusGnn: mean('teacherMinusGnn'), paired };
});
const checks = { all48NaturalTerminals: units.every(row => row.terminal && !row.truncated && row.outcome !== null),
  allPairedComparisonsComplete: byResponse.every(row => row.completePairs === 8),
  aboveMediumUnderEachResponse: byResponse.every(row => row.teacherMinusMedium !== null && row.teacherMinusMedium > 0),
  aboveGnnUnderEachResponse: byResponse.every(row => row.teacherMinusGnn !== null && row.teacherMinusGnn > 0) };
assert.deepEqual(checks, proof.qualificationGate.checks); assert.deepEqual(byResponse, proof.qualificationGate.byResponse);
const passed = Object.values(checks).every(Boolean); assert.equal(passed, proof.qualificationGate.passed);
const runtime = await loadRuntime(resolve(root, 'frozen'));
const median = values => values.length % 2 ? values[(values.length - 1) / 2] : (values[values.length / 2 - 1] + values[values.length / 2]) / 2;
const byPlayerCount = [3,4,5,6].map(playerCount => {
  const rows = units.filter(row => row.playerCount === playerCount), natural = rows.filter(row => row.terminal);
  const plies = natural.map(row => row.continuedPlies).sort((a, b) => a - b);
  return { playerCount, units: rows.length, naturalTerminals: natural.length, truncated: rows.filter(row => row.truncated).length,
    naturalContinuedPlies: plies.length ? { min: plies[0], median: median(plies), max: plies.at(-1) } : null };
});
const truncationDiagnostics = units.filter(row => row.truncated).map(row => {
  const engine = restoreEngine(runtime, row.finalState), before = sha(JSON.stringify(runtime.serializeEngineState(engine)));
  const legalPlacements = engine.getLegalMoves().length, metrics = runtime.multiplayerMetrics(engine);
  assert.equal(sha(JSON.stringify(runtime.serializeEngineState(engine))), before, 'Read-only truncation diagnostics changed rule state');
  return { id: row.id, playerCount: row.playerCount, continuedPlies: row.continuedPlies, legalPlacements,
    boardPoints: engine.validPositions.length, historyLength: row.finalState.historyHashes.length,
    nodeCount: Object.values(metrics).reduce((sum, values) => sum + values.nodes, 0),
    occupiedPointCoverage: Object.values(metrics).reduce((sum, values) => sum + values.coverage, 0),
    perPlayer: Object.fromEntries(Object.entries(metrics).map(([player, values]) => [player, { nodes: values.nodes, occupiedPointCoverage: values.coverage }])),
    finalStateSha256: before };
});
const summary = { schema: 'lifeline-teacher-qualification-summary-v3',
  status: passed ? 'PASS_DEVELOPMENT_TEACHER_QUALIFICATION' : 'FAIL_DEVELOPMENT_TEACHER_QUALIFICATION',
  root, protocolIdentity: proof.identity, teacherProtocolIdentity: protocol.teacherProtocolIdentity,
  teacherCore: protocol.teacherCore, proposalStrategyIdentity: protocol.proposalStrategyIdentity,
  checks, byResponse, byPlayerCount, truncationDiagnostics, completed: 48, audited: 48, naturalTerminals: units.filter(row => row.terminal).length,
  truncated: units.filter(row => row.truncated).length, supervisorAttempts: supervisor.attempts, abnormalExits: supervisor.abnormal_exits,
  wallElapsedMs: supervisor.updated_epoch_ms - budget.createdEpochMs, hashes,
  summarizerSha256: sha(await readFile(new URL(import.meta.url))), command: process.argv,
  boundaries: ['Eight fixed train states, paired forced first choices, two response policies. Development qualification only.',
    'Artifact integrity and paired arithmetic checked here; native replay was performed by the qualification worker.',
    'No heldout strength, full labels, new model fitting, mature-model promotion or browser performance claim.'] };
await writeFile(resolve(outputArg), JSON.stringify(summary, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: summary.status, checks, completed: 48, naturalTerminals: summary.naturalTerminals, wallElapsedMs: summary.wallElapsedMs }));
