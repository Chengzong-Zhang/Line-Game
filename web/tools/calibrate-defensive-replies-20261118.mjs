import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { defensiveTrainingLabel } from '../web前端/DefensiveTrainingTeacher.js';
import { SOURCES } from './defensive-training-data-v1.mjs';
import { root, sha } from './neural-posttraining-data-v2.mjs';

assert.equal(process.argv.length, 3, 'Provide a new local calibration directory');
const runRoot = resolve(process.argv[2]);
await mkdir(runRoot, { recursive: false });
const originalRoot = resolve(root, 'working/tmp/high-level-ai-20261117/calibration-v1');
const originalSummary = JSON.parse(await readFile(resolve(root,
  'working/docs/verification/high-level-ai-20261117/calibration.json'), 'utf8'));
const selected = [
  'seed-11017-ply-0',
  'seed-11017-ply-24',
  'seed-11018-ply-48',
  'seed-11019-ply-48',
];
const budget = { maxNodes: 200000, timeMs: 5000 };
const sourcePaths = ['web/tools/calibrate-defensive-replies-20261118.mjs', ...SOURCES];
const sourceHashes = Object.fromEntries(await Promise.all(sourcePaths.map(async (name) =>
  [name, sha(await readFile(resolve(root, name)))])));
const results = [];
for (const id of selected) {
  const inputBytes = await readFile(resolve(originalRoot, `${id}.input.json`));
  const input = JSON.parse(inputBytes);
  const expected = originalSummary.states.find((state) => state.id === id);
  assert.ok(expected && !expected.terminal);
  assert.equal(input.stateHash, expected.stateHash);
  assert.equal(sha(JSON.stringify(input.state)), expected.stateHash);
  const engine = new GameEngine({ ...input.settings, deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  for (const action of input.prefix) {
    assert.equal(engine.gameOver, false);
    assert.equal(engine.currentPlayer, action.actor);
    const result = action.type === 'pass' ? engine.skipTurn() : engine.playMove(action.point);
    assert.equal(result.success, true);
  }
  const before = serializeEngineState(engine);
  assert.equal(sha(JSON.stringify(before)), expected.stateHash,
    'Replayed original input changed under the current rule engine');
  const roots = engine.getLegalMoves().length + 1;
  const started = performance.now();
  const result = defensiveTrainingLabel(engine, budget);
  const wallMs = performance.now() - started;
  assert.deepEqual(serializeEngineState(engine), before);
  const rawPath = resolve(runRoot, `${id}.teacher.json`);
  await writeFile(rawPath, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  results.push({
    id,
    inputSha256: sha(inputBytes),
    stateHash: expected.stateHash,
    legalRootsIncludingPass: roots,
    status: result.status,
    wallMs,
    completedDepth: result.search.completedDepth,
    maxReachedPly: result.search.maxReachedPly,
    nodes: result.search.nodes,
    completedRoots: result.search.rootActionsCompleted,
    incompleteReason: result.search.incompleteReason ?? null,
    evidenceScope: result.search.visited?.scope ?? 'full-tree-coverage',
    cutoffs: result.search.cutoffs,
    visitedNonterminalLeaves: result.search.visited?.nonterminalLeaves ?? null,
    visitedTerminalLeaves: result.search.visited?.terminalLeaves ?? null,
    visitedNonterminalMinActions: result.search.visited?.nonterminalMinActions ?? null,
    visitedTerminalMinActions: result.search.visited?.terminalMinActions ?? null,
    twoRoundWitnessLength: result.search.visited?.twoRoundWitness?.actions.length ?? null,
    coverageStatus: result.search.coverage?.status ?? null,
    coverageNodes: result.search.coverage?.nodes ?? 0,
    coverageMaxPly: result.search.coverage?.observed.maxReachedPly ?? null,
    nonterminalInsufficientLeaves: result.search.coverage?.observed.nonterminalInsufficientLeaves ?? null,
    terminalLeaves: result.search.coverage?.observed.terminalLeaves ?? null,
    rawResultSha256: sha(await readFile(rawPath)),
  });
  await writeFile(resolve(runRoot, `${id}.receipt.json`),
    JSON.stringify(results.at(-1), null, 2) + '\n', { flag: 'wx' });
}
for (const [name, digest] of Object.entries(sourceHashes)) {
  assert.equal(sha(await readFile(resolve(root, name))), digest, 'Calibration source drift');
}
const report = {
  schema: 'lifeline-defensive-actual-replies-calibration-v2',
  sourceCommit: execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  sourceHashes,
  selected,
  budget,
  results,
  qualifiedLabels: results.filter((row) => row.status === 'COMPLETE_LABEL').length,
  scope: 'Four fixed g11 states replayed from the original calibration inputs. Diagnostic results remain local. Product data uses the versioned data generator.',
};
await writeFile(resolve(runRoot, 'summary.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(report, null, 2));
