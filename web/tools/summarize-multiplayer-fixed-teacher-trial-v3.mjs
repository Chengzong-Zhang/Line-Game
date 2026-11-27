// Fixed sixteen-state trial coverage only; this never qualifies playing strength.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json, unseal, sha } from './multiplayer-data-lib.mjs';
const [rootArg, outputArg] = process.argv.slice(2); assert(rootArg && outputArg, 'Expected trial root and fresh receipt path');
const root = resolve(rootArg), hashes = {};
const read = async path => { const full = resolve(root, path), bytes = await readFile(full); hashes[path] = sha(bytes); return unseal(JSON.parse(bytes)); };
const protocol = await read('protocol.json'), verification = await read('verification.json'), supervisor = await read('supervisor-state.json');
const budget = await read('absolute-budget.json'), watcher = await read('proposal-budget-watch.json');
assert.equal(protocol.schema, 'lifeline-fixed-teacher-protocol-v3'); assert.equal(protocol.config.mode, 'labels');
assert.equal(protocol.config.labelScope, 'trial'); assert.equal(protocol.config.singleRoot, false); assert(!protocol.config.fixture);
assert.equal(verification.schema, 'lifeline-fixed-teacher-verification-v3'); assert.equal(verification.status, 'COMPLETE_FIXED_TEACHER_V3_JOB');
assert.equal(verification.evidenceTier, 'TRAIN-TRIAL-LABELS'); assert.equal(verification.identity, sha(JSON.stringify(protocol)));
assert.equal(verification.leafContractIdentity, protocol.leafContractIdentity); assert.equal(supervisor.status, 'COMPLETE'); assert.equal(supervisor.worker_pid, null);
assert.deepEqual(verification.teacherCore, protocol.teacherCore); assert.deepEqual(verification.proposalStrategy, protocol.proposalStrategy);
assert.equal(verification.proposalStrategyIdentity, protocol.proposalStrategyIdentity);
assert.equal(protocol.proposalStrategyIdentity, sha(JSON.stringify(protocol.proposalStrategy)));
assert.equal(watcher.status, 'FINISHED_WITHOUT_UNCOMMITTED_PROPOSAL_TIMEOUT'); assert.equal(budget.noResumeBudgetExtension, true);
assert.equal(budget.protocolSha256, hashes['protocol.json']); assert.equal(budget.jobSha256, sha(await readFile(resolve(root, 'supervised-job.json'))));
for (const [path, expected] of Object.entries({ ...protocol.files, ...protocol.implementations })) assert.equal(sha(await readFile(path)), expected, `Frozen input/source drift: ${path}`);
for (const [path, expected] of Object.entries(protocol.frozen)) assert.equal(sha(await readFile(resolve(root, 'frozen', path))), expected, `Frozen runtime drift: ${path}`);
for (const ref of verification.artifactRefs) assert.equal(sha(await readFile(resolve(root, ref.path))), ref.sha256, `Completed artifact drift: ${ref.path}`);
const selectionBytes = await readFile(resolve(protocol.config.selectionPath)), selection = unseal(JSON.parse(selectionBytes));
assert.equal(sha(selectionBytes), protocol.selectionSha256); assert.equal(selection.trial.length, 16); assert.equal(selection.qualification.length, 8);
assert.deepEqual(protocol.selections.map(row => row.sampleId).sort(), selection.trial.map(row => row.sampleId).sort());
const rows = [];
for (const selected of selection.trial) {
  const relative = `units/${selected.sampleId}/label.json`, raw = await json(resolve(root, relative), true), record = raw ? await read(relative) : null;
  if (record) {
    assert.equal(record.schema, 'lifeline-fixed-teacher-label-record-v3'); assert.equal(record.identity, verification.identity);
    assert.equal(record.calibrationOnly, false); assert.equal(record.leafContractIdentity, protocol.leafContractIdentity);
    assert.equal(record.label.schema, 'lifeline-fixed-candidate-label-v3'); assert.equal(record.label.leafContractIdentity, protocol.leafContractIdentity);
    assert.equal(record.label.proposalStrategyIdentity, protocol.proposalStrategyIdentity);
    assert.deepEqual(record.label.horizons, protocol.config.horizons); assert.deepEqual(record.label.responses, protocol.config.responses);
  }
  const label = record?.label, summary = verification.summaries.find(row => row.sampleId === selected.sampleId); assert(summary);
  const eligible = Boolean(label?.complete && label.eligible && !label.selectedPass && Array.isArray(label.selectedPoint));
  assert.equal(summary.eligible, eligible);
  rows.push({ sampleId: selected.sampleId, playerCount: selected.playerCount, ply: selected.ply,
    qualificationMember: selection.qualification.some(row => row.sampleId === selected.sampleId),
    candidates: summary.candidates, completedCells: summary.completeCells, exhaustedCells: summary.exhaustedCells,
    completeLabel: Boolean(label?.complete), eligible, selectedPass: label?.selectedPass ?? null,
    selectedPoint: label?.selectedPoint ?? null, ineligibleReason: label ? label.ineligibleReason : 'missing-complete-label',
    comparisonIndices: label?.comparisonIndices ?? null, comparisonCoverage: label?.comparisonCoverage ?? null,
    scoreKinds: [...new Set(summary.cells.map(cell => cell.scoreKind))] });
}
const byPlayerCount = [3, 4, 5, 6].map(playerCount => ({ playerCount,
  eligible: rows.filter(row => row.playerCount === playerCount && row.eligible).length,
  completedLabels: rows.filter(row => row.playerCount === playerCount && row.completeLabel).length }));
const checks = { atLeastTwelveEligible: rows.filter(row => row.eligible).length >= 12,
  atLeastTwoPerPlayerCount: byPlayerCount.every(row => row.eligible >= 2),
  allEightFixedQualificationStatesEligible: rows.filter(row => row.qualificationMember).length === 8 && rows.filter(row => row.qualificationMember).every(row => row.eligible) };
const receipt = { schema: 'lifeline-fixed-teacher-trial-summary-v3',
  status: Object.values(checks).every(Boolean) ? 'COMPLETE_FIXED_TRIAL_COVERAGE_GATE_PASSED' : 'COMPLETE_FIXED_TRIAL_COVERAGE_GATE_FAILED',
  createdAt: new Date().toISOString(), root, protocolIdentity: verification.identity, leafContractIdentity: protocol.leafContractIdentity,
  teacherCore: protocol.teacherCore, proposalStrategy: protocol.proposalStrategy, proposalStrategyIdentity: protocol.proposalStrategyIdentity,
  rows, byPlayerCount, checks, totals: { states: rows.length, completedCells: verification.completedCells, exhaustedCells: verification.exhaustedCells,
    completeComparisons: verification.completeComparisons, eligibleLabels: verification.eligibleLabels,
    nativeTerminalCells: verification.summaries.reduce((sum, row) => sum + row.cells.filter(cell => cell.terminal).length, 0),
    heuristicNonterminalCells: verification.summaries.reduce((sum, row) => sum + row.cells.filter(cell => !cell.terminal).length, 0),
    proposalTotalMs: verification.summaries.reduce((sum, row) => sum + row.proposalMs, 0),
    supervisorAttempts: supervisor.attempts, abnormalExits: supervisor.abnormal_exits, wallElapsedMs: supervisor.updated_epoch_ms - budget.createdEpochMs },
  originalDeadlineEpochMs: budget.originalDeadlineEpochMs, absoluteBudgetSha256: hashes['absolute-budget.json'],
  hashes, summarizerSha256: sha(await readFile(new URL(import.meta.url))), command: [process.execPath, ...process.argv.slice(1)],
  boundaries: ['Fixed sixteen late train states. No replacement of failed, missing or PASS labels.',
    'This gate only establishes label coverage; the separate unchanged 48 natural-terminal native-replay qualification gate has not run.',
    'No validation/heldout fitting, full-label assembly, model training or strength promotion follows from this receipt.'] };
await writeFile(resolve(outputArg), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: receipt.status, checks, totals: receipt.totals, output: resolve(outputArg) }));
