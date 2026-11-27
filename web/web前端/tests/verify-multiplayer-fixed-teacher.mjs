import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { GameEngine } from '../GameEngine.js';
import * as search from '../MultiplayerSearch.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { MultiplayerRolloutAI } from '../MultiplayerRollout.js';
import { createFixedCandidateTeacher, FixedTeacherBudgetError } from '../../tools/multiplayer-fixed-teacher-v1.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const paths = ['../GameEngine.js', '../MultiplayerSearch.js', '../AIEngine.js', '../AIStateProtocol.js',
  '../MultiplayerRollout.js', '../../tools/multiplayer-fixed-teacher-v1.mjs', './verify-multiplayer-fixed-teacher.mjs'];
const sourceHashes = Object.fromEntries(await Promise.all(paths.map(async file => [file, sha(await readFile(new URL(file, import.meta.url)))])));
const runtime = { GameEngine, ...search, serializeEngineState };
const medium = { id: 'test-medium', weights: [1,4,.1,0,1,0,3,2,1,3,5,-1,1,.3,.2,0], temperature: 1 };
const simple = { id: 'test-simple', weights: Array(16).fill(0), temperature: 1 };
const pointKey = p => p === null ? 'PASS' : p.join(',');
const gnn = { spec: { id: 'deterministic-fixture-uniform' }, evaluate(engine) {
  return { priors: engine.getLegalMoves().map(move => ({ point: move.point, prior: 1 })) };
} };
const teacher = createFixedCandidateTeacher(runtime, { gnn, medium, simple, minimaxNodes: 20 });
const rows = [], resumeRows = [];
for (const playerCount of [3,4,5,6]) {
  const source = new GameEngine({ gridSize: 5, playerCount, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
  const before = JSON.stringify(serializeEngineState(source));
  const proposals = teacher.propose(source);
  assert.ok(proposals.candidates.length <= 4);
  assert.ok(proposals.candidates.every(candidate => candidate.point === null || proposals.legal.includes(candidate.actionIndex)));
  const selected = proposals.legal.slice(0, 2).map(index => ({ point: source.validPositions[index], actionIndex: index, origins: ['fixture'] }));
  selected.push({ point: null, actionIndex: null, origins: ['fixture'] });
  const allCells = [];
  for (const response of ['medium', 'simple']) for (const horizon of [0,2]) {
    const ai = new MultiplayerRolloutAI({ basePolicy: medium, responsePolicies: [response === 'medium' ? medium : simple],
      rolloutPlies: horizon, timeMs: Infinity, minimumImprovement: 0 });
    const native = ai.getTopMoves(source, source.currentPlayer, Infinity);
    for (const candidate of selected) {
      const result = await teacher.evaluateCell(source, candidate, { response, horizon, timeMs: Infinity });
      const oracle = native.find(move => pointKey(move.point) === pointKey(candidate.point));
      assert.ok(oracle);
      assert.equal(result.score, oracle.score, 'Exact native rollout score');
      assert.equal(result.margin, oracle.margin, 'Exact native area margin');
      allCells.push(result); rows.push({ playerCount, point: candidate.point, response, horizon, score: result.score });
    }
  }
  const proposal = { ...proposals, candidates: selected };
  const label = teacher.assemble(proposal, allCells, { horizons: [0,2] });
  if (label.eligible) {
    assert.equal(label.comparisonIndices.length, 2);
    assert.equal(label.conditionalTarget.length, 2);
    assert.ok(Math.abs(label.conditionalTarget.reduce((sum, item) => sum + item.probability, 0) - 1) < 1e-14);
    assert.ok(!Object.hasOwn(label, 'target'), 'Never produce a misleading full-legal distribution');
  }
  assert.throws(() => teacher.assemble(proposal, allCells.slice(1), { horizons: [0,2] }), /Incomplete/);
  assert.throws(() => teacher.assemble(proposal, [...allCells.slice(1), allCells[1]], { horizons: [0,2] }), /Missing or duplicate/);
  const corrupted = structuredClone(allCells); corrupted[0].sourceIdentity = 'wrong';
  assert.throws(() => teacher.assemble(proposal, corrupted, { horizons: [0,2] }), /Mismatched/);
  const marker = new Error('injected after durable action'); let checkpoint;
  await assert.rejects(teacher.evaluateCell(source, selected[0], { response: 'simple', horizon: 3,
    onStep(value) { checkpoint = value; if (value.actions.length === 2) throw marker; } }), error => error === marker);
  assert.equal(checkpoint.actions.length, 2);
  const resumed = await teacher.evaluateCell(source, selected[0], { response: 'simple', horizon: 3, resume: checkpoint });
  const clean = await teacher.evaluateCell(source, selected[0], { response: 'simple', horizon: 3 });
  assert.deepEqual(resumed.actions, clean.actions); assert.deepEqual(resumed.state, clean.state);
  assert.equal(resumed.score, clean.score); assert.equal(resumed.margin, clean.margin);
  const wrong = structuredClone(checkpoint); wrong.state.currentPlayer = 'bad';
  await assert.rejects(teacher.evaluateCell(source, selected[0], { response: 'simple', horizon: 3, resume: wrong }), /does not match/);
  const expired = { ...checkpoint, elapsedMs: 100 };
  await assert.rejects(teacher.evaluateCell(source, selected[0], { response: 'simple', horizon: 3, resume: expired, timeMs: 1 }), FixedTeacherBudgetError);
  assert.equal(JSON.stringify(serializeEngineState(source)), before);
  resumeRows.push({ playerCount, interruptedAfterActions: 2, sameFinalStateAndScore: true,
    corruptedStateRejected: true, accumulatedBudgetRespected: true, sourceUnchanged: true });
}
for (const [file, value] of Object.entries(sourceHashes)) assert.equal(sha(await readFile(new URL(file, import.meta.url))), value);
const report = { status: 'PASS_FIXED_CANDIDATE_TEACHER_CORE', sourceHashes, rows, resumeRows,
  command: [process.execPath, ...process.argv.slice(1)], limits: ['Small deterministic real-engine equivalence, not late-state cost or quality evidence.',
    'GNN proposal uses a fixture uniform distribution, not production model quality.', 'Long-job supervisor/lease/recovery not covered by this core test.'] };
assert.ok(process.argv[2]); await writeFile(process.argv[2], JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, cells: rows.length, resumeCases: resumeRows.length }));
