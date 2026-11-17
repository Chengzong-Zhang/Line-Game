import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseAndValidateReplay } from '../web前端/ReplayCodec.js';

assert.ok(process.argv.length <= 3, 'Usage: node verify-offline-browser-replays-20261118.mjs [new-report.json]');
const reportPath = process.argv[2];
const repoPath = fileURLToPath(new URL('../../', import.meta.url));
const evidence = new URL('../../working/tmp/high-level-ai-20261117/browser/', import.meta.url);
const names = [
  'preview-v2-before-reload.json',
  'preview-v2-after-offline-reload.json',
  'preview-v2-after-cold-tab.json',
  'preview-v2-offline-move.json',
  'preview-v2-offline-terminal.json',
];
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const raw = await Promise.all(names.map((name) => readFile(new URL(name, evidence))));
const documents = raw.map((bytes) => JSON.parse(bytes.toString('utf8')));
assert.ok(raw[0].equals(raw[1]) && raw[0].equals(raw[2]), 'the three four-action files must be byte-identical');
const results = [];
for (let i = 0; i < documents.length; i++) {
  const document = documents[i];
  assert.equal(document.integrity?.canonicalDocumentHash?.startsWith('sha256:'), true, 'canonical document hash required');
  assert.equal(document.rulesVersion, 'territory-v3');
  assert.equal(document.config.playerCount, 2);
  assert.equal(document.config.gridSize, 11);
  assert.equal(document.config.startPlayer, 'BLACK');
  assert.deepEqual(document.config.turnOrder, ['BLACK', 'WHITE']);
  assert.deepEqual(document.initialState.ruleState.gridEntries, [[0, 0, 1], [10, 0, 3]]);
  assert.deepEqual(document.extensions?.actors, { BLACK: { kind: 'human' }, WHITE: { kind: 'ai', strategy: 'model-free', modelId: 'gail-all-sizes' } });
  const result = await parseAndValidateReplay(raw[i].toString('utf8'));
  assert.equal(result.success, true, `${names[i]}: ${result.reason} at ${result.eventSeq}`);
  results.push(result);
}
const [base, , , branch, terminal] = documents;
assert.equal(base.actions.length, 4);
assert.equal(branch.actions.length, 6);
assert.equal(terminal.actions.length, 6);
assert.deepEqual(branch.actions.slice(0, 4), base.actions);
assert.deepEqual(terminal.actions.slice(0, 4), base.actions);
assert.equal(base.integrity.finalStateHash, branch.actions[4].preStateHash);
assert.equal(base.integrity.finalStateHash, terminal.actions[4].preStateHash);
assert.deepEqual(branch.actions.slice(4).map(({ type, actor }) => [type, actor]), [['move', 'BLACK'], ['move', 'WHITE']]);
assert.deepEqual(terminal.actions.slice(4).map(({ type, actor }) => [type, actor]), [['skip', 'BLACK'], ['skip', 'WHITE']]);
assert.notEqual(branch.actions[4].eventHash, terminal.actions[4].eventHash);
assert.notEqual(branch.integrity.finalStateHash, terminal.integrity.finalStateHash);
assert.equal(branch.terminal, null);
assert.equal(terminal.terminal.verified, false);
assert.equal(terminal.terminal.status, 'completed');
assert.equal(terminal.terminal.reason, 'all_remaining_players_skipped');
assert.equal(terminal.terminal.winner, 'WHITE');
assert.equal(terminal.terminal.scores.BLACK.area, 4);
assert.equal(terminal.terminal.scores.WHITE.area, 8);
for (const mutate of [
  (document) => { document.initialState.ruleState.historyHashes = []; },
  (document) => { document.actions[0].actor = 'WHITE'; },
  (document) => { document.terminal.scores.BLACK.area = 5; },
]) {
  const changed = structuredClone(terminal);
  mutate(changed);
  assert.equal((await parseAndValidateReplay(JSON.stringify(changed))).success, false);
}
const sourcePaths = [
  'web/tools/verify-offline-browser-replays-20261118.mjs',
  'web/web前端/ReplayCodec.js',
  'web/web前端/GameEngine.js',
  'web/web前端/StartingPoints.js',
  'web/web前端/ReplayCompatibility.js',
];
const sourceHashes = {};
for (const name of sourcePaths) sourceHashes[name] = digest(await readFile(new URL(`../../${name}`, import.meta.url)));
const report = {
  status: 'PASS',
  command: 'node web/tools/verify-offline-browser-replays-20261118.mjs',
  exitCode: 0,
  sourceCommit: execFileSync('git', ['-C', repoPath, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  sourceHashes,
  inputs: names.map((name, i) => ({
    name,
    sha256: digest(raw[i]),
    actions: documents[i].actions.length,
    canonicalDocumentHash: documents[i].integrity.canonicalDocumentHash,
    finalStateHash: documents[i].integrity.finalStateHash,
    validation: results[i].success ? 'PASS' : 'FAIL',
  })),
  threeFourActionExportsByteIdentical: true,
  sharedFourActionPrefix: true,
  sixthActionBranchesDiffer: true,
  terminal: {
    status: terminal.terminal.status,
    reason: terminal.terminal.reason,
    actorOrder: ['BLACK', 'WHITE'],
    actionTypes: ['skip', 'skip'],
    areas: { BLACK: 4, WHITE: 8 },
    winner: terminal.terminal.winner,
    originalVerifiedField: terminal.terminal.verified,
  },
  negativeChecks: [
    'initial history corruption rejected',
    'wrong action actor rejected',
    'incorrect terminal score rejected',
  ],
  limitations: [
    'Validation re-executes the project rule engine and checks state, event and document hashes, history and final score.',
    'Actor metadata declares human and GAIL. Actual model execution requires separate runtime evidence.',
    'The two exported branches share a four-action prefix. The UI undo sequence requires the separate browser record.',
    'Original terminal.verified=false is preserved. This command checks local evidence files.',
    'Listed SHA-256 values identify the checked working-tree bytes. sourceCommit records the checkout HEAD at execution.',
  ],
};
// Rechecks print to stdout by default. An optional new receipt preserves old evidence.
if (reportPath) await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(report, null, 2));
