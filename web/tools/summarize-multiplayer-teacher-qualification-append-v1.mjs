// Development-only append summary: immutable parent native prefix plus audited suffix.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { unseal, sha, loadRuntime, restoreEngine } from './multiplayer-data-lib.mjs';
const [rootArg, outputArg] = process.argv.slice(2); assert(rootArg && outputArg);
const root = resolve(rootArg), hashes = {}, hashValue = value => sha(JSON.stringify(value));
const read = async path => { const bytes = await readFile(resolve(root, path)); hashes[path] = sha(bytes); return unseal(JSON.parse(bytes)); };
const hashFile = async path => sha(await readFile(path));
const protocol = await read('protocol.json'), proof = await read('verification.json');
const supervisor = await read('supervisor-state.json'), budget = await read('absolute-budget.json');
const guard = await read('original-deadline-guard.json');
assert.equal(protocol.schema, 'lifeline-teacher-qualification-append-protocol-v1'); assert(!protocol.config.recoveryFixture);
assert.equal(proof.schema, 'lifeline-teacher-qualification-append-verification-v1');
assert.equal(proof.status, 'COMPLETE_48_APPEND_QUALIFICATION_UNITS_AND_NATIVE_PROVENANCE');
assert.equal(proof.evidenceTier, 'TRAIN_DEVELOPMENT_APPEND_QUALIFICATION'); assert.equal(proof.identity, hashValue(protocol));
assert.equal(protocol.config.maxAdditionalPlies, 512); assert.equal(protocol.config.maxTotalContinuedPlies, 768);
assert.equal(protocol.config.maxWallSeconds, 3600); assert.equal(protocol.config.workerWallSeconds, 60);
assert.equal(supervisor.status, 'COMPLETE'); assert.equal(supervisor.worker_pid, null);
assert.equal(guard.status, 'COMPLETE_BEFORE_ORIGINAL_DEADLINE'); assert.equal(budget.protocolSha256, hashes['protocol.json']);
assert.equal(budget.noResumeBudgetExtension, true); assert.equal(proof.completed, 48); assert.equal(proof.audited, 48);
for (const key of ['teacherCore','proposalStrategy','proposalStrategyIdentity','teacherLeafContractIdentity','teacherProtocolIdentity','selectionSha256','dataIdentity','parentQualification']) assert.deepEqual(proof[key], protocol[key]);
assert.equal(protocol.units.length, 48); assert.equal(protocol.selections.length, 8);
for (const [path, expected] of Object.entries({ ...protocol.files, ...protocol.implementations })) assert.equal(await hashFile(path), expected, `Source/input drift: ${path}`);
for (const [path, expected] of Object.entries(protocol.frozen)) assert.equal(await hashFile(resolve(root, 'frozen', path)), expected);
const parentRef = protocol.parentQualification;
assert.equal(await hashFile(parentRef.protocolPath), parentRef.protocolSha256);
assert.equal(await hashFile(parentRef.verificationPath), parentRef.verificationSha256);
const parentProtocol = unseal(JSON.parse(await readFile(parentRef.protocolPath))), parentProof = unseal(JSON.parse(await readFile(parentRef.verificationPath)));
assert.equal(parentProtocol.schema, 'lifeline-teacher-qualification-protocol-v3'); assert(!parentProtocol.config.recoveryFixture);
assert.equal(parentProtocol.config.maxContinuedPlies, 256); assert.equal(parentProtocol.config.maxWallSeconds, 1800);
assert.equal(parentRef.protocolIdentity, hashValue(parentProtocol)); assert.equal(parentProof.identity, parentRef.protocolIdentity);
assert.equal(parentProof.schema, 'lifeline-teacher-qualification-verification-v3');
assert.equal(parentProof.status, 'COMPLETE_48_QUALIFICATION_CONTINUATIONS_AND_NATIVE_REPLAY');
assert.equal(parentProof.evidenceTier, 'TRAIN_DEVELOPMENT_QUALIFICATION');
assert.equal(parentProof.qualificationGate.status, 'FAIL_DEVELOPMENT_TEACHER_QUALIFICATION'); assert.equal(parentProof.qualificationGate.passed, false);
assert.equal(parentProof.completed, 48); assert.equal(parentProof.audited, 48);
assert.equal(proof.resultRefs.length, 48); assert.equal(proof.auditRefs.length, 48);
assert.equal(new Set(proof.resultRefs.map(row => row.id)).size, 48); assert.equal(new Set(proof.auditRefs.map(row => row.id)).size, 48);
const units = [];
for (const ref of proof.resultRefs) {
  const row = await read(ref.path); assert.equal(hashes[ref.path], ref.sha256);
  assert.equal(row.schema, 'lifeline-teacher-qualification-append-unit-v1'); assert.equal(row.identity, proof.identity);
  const expected = protocol.units.find(unit => unit.id === ref.id), parentUnit = parentProtocol.units.find(unit => unit.id === ref.id); assert(expected && parentUnit);
  assert.equal(row.id, ref.id); assert.equal(row.unitIdentity, hashValue({ identity: proof.identity, unit: expected }));
  for (const key of ['id','sampleId','playerCount','response','variant','actor','point']) { assert.deepEqual(row[key], expected[key]); assert.deepEqual(row[key], parentUnit[key]); }
  for (const key of ['sourceStateSha256','parentResult','parentAudit','parentFinalStateSha256','parentActionsSha256','parentContinuedPlies','prefixActions','inheritedTerminal']) assert.deepEqual(row[key], expected[key]);
  const parentResultRef = parentProof.resultRefs.find(item => item.id === row.id), parentAuditRef = parentProof.auditRefs.find(item => item.id === row.id); assert(parentResultRef && parentAuditRef);
  assert.equal(resolve(parentRef.root, parentResultRef.path), expected.parentResult.path); assert.equal(parentResultRef.sha256, expected.parentResult.sha256);
  assert.equal(resolve(parentRef.root, parentAuditRef.path), expected.parentAudit.path); assert.equal(parentAuditRef.sha256, expected.parentAudit.sha256);
  assert.equal(await hashFile(expected.parentResult.path), expected.parentResult.sha256); assert.equal(await hashFile(expected.parentAudit.path), expected.parentAudit.sha256);
  const parentResult = unseal(JSON.parse(await readFile(expected.parentResult.path))), parentAudit = unseal(JSON.parse(await readFile(expected.parentAudit.path)));
  assert.equal(parentResult.schema, 'lifeline-teacher-qualification-unit-v3'); assert.equal(parentResult.identity, parentRef.protocolIdentity);
  assert.equal(parentResult.unitIdentity, hashValue({ identity: parentRef.protocolIdentity, unit: parentUnit }));
  assert.equal(parentAudit.status, 'PASS_NATIVE_QUALIFICATION_UNIT_REPLAY'); assert.equal(parentAudit.identity, parentRef.protocolIdentity);
  assert.equal(parentAudit.resultSha256, expected.parentResult.sha256); assert.equal(parentAudit.terminal, parentResult.terminal);
  assert.equal(parentAudit.actorShare, parentResult.outcome?.actorShare ?? null); assert.equal(parentAudit.actions, parentResult.actions.length);
  assert.equal(hashValue(parentResult.finalState), expected.parentFinalStateSha256); assert.equal(hashValue(parentResult.actions), expected.parentActionsSha256);
  assert.equal(parentResult.continuedPlies, expected.parentContinuedPlies); assert.equal(parentResult.actions.length, expected.prefixActions);
  assert.equal(parentResult.sourceStateSha256, row.sourceStateSha256); assert.equal(parentResult.terminal, row.inheritedTerminal);
  assert.equal(row.appendedPlies, row.suffixActions.length); assert.equal(row.continuedPlies, row.parentContinuedPlies + row.appendedPlies);
  assert(row.appendedPlies <= 512 && row.continuedPlies <= 768); assert.equal(row.terminal, row.finalState.gameOver); assert.equal(row.truncated, !row.terminal);
  if (row.inheritedTerminal) {
    assert.equal(row.suffixActions.length, 0); assert.deepEqual(row.finalState, parentResult.finalState); assert.deepEqual(row.outcome, parentResult.outcome);
  } else {
    assert.equal(parentResult.outcome, null); assert.equal(parentResult.continuedPlies, 256);
    let expectedBefore = row.parentFinalStateSha256;
    for (const action of row.suffixActions) { assert.equal(action.beforeHash, expectedBefore); expectedBefore = action.afterHash; }
    assert.equal(hashValue(row.finalState), expectedBefore);
  }
  if (!row.terminal) { assert.equal(row.outcome, null); assert.equal(row.appendedPlies, 512); }
  else assert(Number.isFinite(row.outcome.actorShare) && row.outcome.actorShare >= 0 && row.outcome.actorShare <= 1);
  const auditRef = proof.auditRefs.find(item => item.id === row.id); assert(auditRef);
  const audit = await read(auditRef.path); assert.equal(hashes[auditRef.path], auditRef.sha256);
  assert.equal(audit.schema, 'lifeline-teacher-qualification-append-native-audit-v1'); assert.equal(audit.status, 'PASS_NATIVE_APPEND_QUALIFICATION_UNIT_PROVENANCE');
  assert.equal(audit.identity, proof.identity); assert.equal(audit.unitIdentity, row.unitIdentity);
  assert.equal(audit.kind, row.inheritedTerminal ? 'inherited-parent-native-audit' : 'replayed-suffix-from-parent-native-audit');
  assert.equal(audit.parentResultSha256, expected.parentResult.sha256); assert.equal(audit.parentAuditSha256, expected.parentAudit.sha256);
  assert.equal(audit.parentFinalStateSha256, expected.parentFinalStateSha256); assert.equal(audit.parentActionsSha256, expected.parentActionsSha256);
  assert.equal(audit.resultSha256, ref.sha256); assert.equal(audit.terminal, row.terminal); assert.equal(audit.actorShare, row.outcome?.actorShare ?? null);
  assert.equal(audit.prefixActions, row.prefixActions); assert.equal(audit.suffixActions, row.suffixActions.length); units.push(row);
}
const inheritedTerminals = units.filter(row => row.inheritedTerminal).length, appendedActions = units.reduce((sum, row) => sum + row.suffixActions.length, 0);
assert.equal(inheritedTerminals, 10); assert.equal(proof.inheritedTerminals, inheritedTerminals);
assert.equal(proof.continuedUnits, 38); assert.equal(proof.suffixReplayedUnits, 38); assert.equal(proof.actions, appendedActions);
// Recalculate all paired arithmetic without the worker's qualificationSummary helper.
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
  const rows = units.filter(row => row.playerCount === playerCount), natural = rows.filter(row => row.terminal), plies = natural.map(row => row.continuedPlies).sort((a,b) => a-b);
  return { playerCount, units: rows.length, inheritedTerminals: rows.filter(row => row.inheritedTerminal).length,
    newNaturalTerminals: rows.filter(row => row.terminal && !row.inheritedTerminal).length, naturalTerminals: natural.length, truncated: rows.filter(row => row.truncated).length,
    appendedActions: rows.reduce((sum, row) => sum + row.suffixActions.length, 0), naturalContinuedPlies: plies.length ? { min: plies[0], median: median(plies), max: plies.at(-1) } : null };
});
const truncationDiagnostics = units.filter(row => row.truncated).map(row => {
  const engine = restoreEngine(runtime, row.finalState), before = hashValue(runtime.serializeEngineState(engine));
  const legalPlacements = engine.getLegalMoves().length, metrics = runtime.multiplayerMetrics(engine);
  assert.equal(hashValue(runtime.serializeEngineState(engine)), before, 'Read-only truncation diagnostics changed rule state');
  return { id: row.id, playerCount: row.playerCount, parentContinuedPlies: row.parentContinuedPlies, appendedPlies: row.appendedPlies,
    continuedPlies: row.continuedPlies, legalPlacements, boardPoints: engine.validPositions.length, historyLength: row.finalState.historyHashes.length,
    nodeCount: Object.values(metrics).reduce((sum, values) => sum + values.nodes, 0), occupiedPointCoverage: Object.values(metrics).reduce((sum, values) => sum + values.coverage, 0), finalStateSha256: before };
});
const behaviorGroups = new Map();
for (const row of units) { const key = JSON.stringify([row.sampleId,row.response,row.actor,row.point]); if (!behaviorGroups.has(key)) behaviorGroups.set(key, []); behaviorGroups.get(key).push(row.id); }
const summary = { schema: 'lifeline-teacher-qualification-append-summary-v1',
  status: passed ? 'PASS_DEVELOPMENT_APPEND_TEACHER_QUALIFICATION' : 'FAIL_DEVELOPMENT_APPEND_TEACHER_QUALIFICATION',
  root, protocolIdentity: proof.identity, teacherProtocolIdentity: protocol.teacherProtocolIdentity, teacherCore: protocol.teacherCore,
  proposalStrategyIdentity: protocol.proposalStrategyIdentity, parentQualification: parentRef, parentQualificationStatus: parentProof.qualificationGate.status,
  checks, byResponse, byPlayerCount, truncationDiagnostics, completed: 48, audited: 48, inheritedTerminals, continuedUnits: 38,
  appendedActions, naturalTerminals: units.filter(row => row.terminal).length, truncated: units.filter(row => row.truncated).length,
  behaviorIdentityGroups: { count: behaviorGroups.size, duplicateGroups: [...behaviorGroups.values()].filter(ids => ids.length > 1), evidenceUnitCount: 48, reusedComputations: 0 },
  supervisorAttempts: supervisor.attempts, abnormalExits: supervisor.abnormal_exits, wallElapsedMs: supervisor.updated_epoch_ms - budget.createdEpochMs, hashes,
  summarizerSha256: await hashFile(new URL(import.meta.url)), command: process.argv,
  boundaries: ['Original failed v3 qualification remains immutable; this summary belongs only to a separate append protocol.',
    'Ten natural-terminal parent proofs inherited unchanged; native prefix audits are reused and only new suffix actions were replayed by the append worker.',
    'This script independently checks provenance, suffix hash chains, pair arithmetic and read-only truncation diagnostics; it does not repeat native policy play or native suffix replay.',
    'Same eight fixed train states and 48 paired forced-first-choice units; behavior duplicates retain the original pairing weights and are not independent games.',
    'No heldout strength, full labels, new model fitting, mature-model promotion or browser performance claim.'] };
for (const [path, expected] of Object.entries({ ...protocol.files, ...protocol.implementations })) assert.equal(await hashFile(path), expected, `Source/input drift during summary: ${path}`);
await writeFile(resolve(outputArg), JSON.stringify(summary, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: summary.status, checks, completed: 48, inheritedTerminals, naturalTerminals: summary.naturalTerminals, appendedActions, wallElapsedMs: summary.wallElapsedMs }));
