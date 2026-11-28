// Compact v2 cost receipt. Does not open heldout data or qualify teacher strength.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sha, unseal } from './multiplayer-data-lib.mjs';
const [rootArg, outputArg] = process.argv.slice(2); assert(rootArg && outputArg, 'Expected runRoot and fresh output JSON');
const root = resolve(rootArg), fileHashes = {};
const sealedFile = async relative => { const bytes = await readFile(resolve(root, relative)); fileHashes[relative] = sha(bytes); return unseal(JSON.parse(bytes)); };
const protocol = await sealedFile('protocol.json'), verification = await sealedFile('verification.json');
const supervisor = await sealedFile('supervisor-state.json'), budget = await sealedFile('absolute-budget.json');
assert.equal(protocol.schema, 'lifeline-fixed-teacher-protocol-v2'); assert.equal(protocol.config.mode, 'cost-calibration');
assert.equal(protocol.config.singleRoot, true); assert.equal(protocol.config.fixture, undefined); assert.equal(protocol.selections.length, 4);
assert.equal(verification.schema, 'lifeline-fixed-teacher-verification-v2'); assert.equal(verification.status, 'COMPLETE_FIXED_TEACHER_V2_JOB');
assert.equal(verification.evidenceTier, 'COST-CALIBRATION'); assert.equal(verification.identity, sha(JSON.stringify(protocol)));
assert.equal(verification.leafContractIdentity, protocol.leafContractIdentity);
assert.equal(supervisor.status, 'COMPLETE'); assert.equal(supervisor.worker_pid, null);
assert.equal(verification.completeComparisons, 0); assert.equal(verification.eligibleLabels, 0);
assert.equal(budget.noResumeBudgetExtension, true); assert.equal(budget.protocolSha256, fileHashes['protocol.json']);
assert.equal(budget.jobSha256, sha(await readFile(resolve(root, 'supervised-job.json'))));
for (const [file, expected] of Object.entries({ ...protocol.files, ...protocol.implementations })) assert.equal(sha(await readFile(file)), expected, `Frozen input/source drift: ${file}`);
for (const [file, expected] of Object.entries(protocol.frozen)) assert.equal(sha(await readFile(resolve(root, 'frozen', file))), expected, `Frozen runtime drift: ${file}`);
for (const ref of verification.artifactRefs) assert.equal(sha(await readFile(resolve(root, ref.path))), ref.sha256, `Completed artifact drift: ${ref.path}`);
const rows = [];
for (const selected of protocol.selections) {
  const directory = `units/${selected.sampleId}`, proposalRecord = await sealedFile(`${directory}/proposal.json`), proposal = proposalRecord.proposal, cells = [];
  assert.equal(proposalRecord.identity, verification.identity); assert.equal(proposal.leafContractIdentity, protocol.leafContractIdentity);
  for (const horizon of protocol.config.horizons) for (const response of protocol.config.responses) {
    const name = `${directory}/candidate-0-h${horizon}-${response}`, result = await sealedFile(`${name}.json`), cellBudget = await sealedFile(`${name}.budget.json`);
    assert.equal(result.identity, verification.identity); assert.equal(result.leafContractIdentity, protocol.leafContractIdentity);
    assert.equal(result.cellBudgetSha256, fileHashes[`${name}.budget.json`]); assert.equal(cellBudget.identity, verification.identity);
    const cellIdentity = sha(JSON.stringify({ teacher: proposal.teacherIdentity, sourceIdentity: proposal.sourceIdentity,
      point: proposal.candidates[0].point, response, horizon }));
    assert.equal(cellBudget.cellIdentity, cellIdentity); assert.equal(cellBudget.noResumeBudgetExtension, true);
    assert.equal(cellBudget.originalDeadlineEpochMs, cellBudget.createdEpochMs + protocol.config.cellTimeMs);
    assert(['COMPLETE', 'BUDGET_EXHAUSTED'].includes(result.status));
    let checkpoint = null;
    try { checkpoint = (await sealedFile(`${name}.checkpoint.json`)).checkpoint; }
    catch (error) { if (error.code !== 'ENOENT' || result.actions !== 0) throw error; }
    if (checkpoint) { assert.equal(checkpoint.cellIdentity, cellIdentity); assert.equal(checkpoint.actions.length, result.actions); }
    if (result.status === 'COMPLETE') {
      assert.equal(result.cell.cellIdentity, cellIdentity); assert.equal(result.cell.schema, 'lifeline-fixed-teacher-cell-v2');
      assert.equal(result.cell.scoreKind, result.cell.terminal ? 'native-terminal-share' : 'heuristic-nonterminal');
      if (!result.cell.terminal) { assert.equal(result.cell.areas, null); assert.equal(result.cell.terminalShares, null); }
    }
    cells.push({ horizon, response, status: result.status, elapsedMs: result.cell?.elapsedMs ?? result.elapsedMs,
      elapsedWallMs: result.elapsedWallMs, originalCellDeadlineEpochMs: cellBudget.originalDeadlineEpochMs,
      committedActions: result.actions, allContinuationActionsCommitted: result.actions === horizon + 1,
      lastCommittedActionElapsedMs: checkpoint?.elapsedMs ?? null,
      terminal: result.cell?.terminal ?? checkpoint?.state.gameOver ?? null, score: result.cell?.score ?? null,
      scoreKind: result.cell?.scoreKind ?? null, marginKind: result.cell?.marginKind ?? null });
  }
  rows.push({ sampleId: selected.sampleId, players: selected.playerCount, ply: selected.ply, split: selected.split,
    proposalMs: proposal.elapsedMs, minimaxMs: proposal.minimax.elapsedMs, minimaxNodes: proposal.minimax.nodes,
    proposedCandidates: proposal.candidates.length, evaluatedCandidates: 1, point: proposal.candidates[0].point, cells });
}
const complete = rows.flatMap(row => row.cells).filter(cell => cell.status === 'COMPLETE');
const incomplete = rows.flatMap(row => row.cells).filter(cell => cell.status === 'BUDGET_EXHAUSTED');
assert.equal(complete.length, verification.completedCells); assert.equal(incomplete.length, verification.exhaustedCells);
const receipt = { schema: 'lifeline-fixed-teacher-cost-summary-v2',
  status: incomplete.length ? 'COMPLETE_V2_COST_CALIBRATION_WITH_INCOMPLETE_CELLS' : 'COMPLETE_V2_COST_CALIBRATION_ALL_CELLS',
  createdAt: new Date().toISOString(), root, leafContractIdentity: protocol.leafContractIdentity,
  datasetAcceptance: protocol.config.acceptance, rows,
  totals: { proposals: rows.length, cells: complete.length + incomplete.length, complete: complete.length, budgetExhausted: incomplete.length,
    completeComparisons: 0, eligibleLabels: 0, supervisorAttempts: supervisor.attempts, abnormalExits: supervisor.abnormal_exits,
    wallElapsedMs: supervisor.updated_epoch_ms - budget.createdEpochMs },
  originalDeadlineEpochMs: budget.originalDeadlineEpochMs, absoluteBudgetSha256: fileHashes['absolute-budget.json'], fileHashes,
  summarizerSha256: sha(await readFile(new URL(import.meta.url))),
  command: [process.execPath, ...process.argv.slice(1)],
  boundaries: ['Four permanently excluded train states, single GNN root only; no full candidate comparison, label, fitting or teacher qualification.',
    'V2 nonterminal scores are explicit heuristics. Only natural terminals use exact native winner shares.',
    'Each cell uses its original absolute wall deadline including pause, exit, checkpoint I/O and replay. checkpoint.elapsedMs is diagnostic active time.',
    'Completed cost cells do not establish stronger play, mature-model promotion, browser performance or universal subsecond response.'] };
await writeFile(resolve(outputArg), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: receipt.status, totals: receipt.totals, output: resolve(outputArg) }));
