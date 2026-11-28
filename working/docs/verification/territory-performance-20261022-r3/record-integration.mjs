import assert from 'node:assert/strict';
import { readFile, writeFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const mini = 'C:/Users/zcz/.codex/worktrees/wechat-minigame/line game';
const folder = 'docs/verification/territory-performance-20261022-r3';
const expected = '469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238';
const sha = value => createHash('sha256').update(value).digest('hex');
const bytes = relative => readFile(path.join(root, relative));
const json = async relative => JSON.parse(await bytes(relative));
const target = path.join(root, folder, 'integration.json');
await assert.rejects(access(target), { code: 'ENOENT' });
const core = 'web/web前端/GameEngine.js';
assert.equal(sha(await bytes(core)), expected);
assert.equal(sha(await readFile(path.join(mini, core))), expected);
const regression = await json(`${folder}/integrated-final/regression.json`);
assert.equal(regression.status, 'PASS');
for (const [file, hash] of Object.entries(regression.sourceHashes)) assert.equal(sha(await bytes(file)), hash, file);
const evidenceFiles = [
  'baseline.json', 'integrated-final/equivalence.json', 'integrated-final/benchmark.json',
  'integrated-final/complex.json', 'integrated-final/consecutive.json', 'integrated-final/dependency.json',
  'integrated-final/regression.json', 'integrated-shared-final/edgecases.json',
  'integrated-shared-final/area-bound.json', 'integrated-shared-final/side-inheritance.json',
  'integrated-scalar-fixed/verification.json', 'integrated-scalar-fixed/boolean-suite/verification.json',
  'integrated-guards-fixed/verification.json', 'browser-pipeline.json', 'README.md',
];
const evidence = {};
for (const file of evidenceFiles) {
  const content = await bytes(`${folder}/${file}`);
  evidence[file] = sha(content);
  if (!file.endsWith('.json') || file === 'baseline.json' || file === 'browser-pipeline.json') continue;
  const report = JSON.parse(content);
  assert.match(report.status, /^PASS/);
  const sourceHash = report.hashes?.current || report.hashes?.candidate || report.sourceHashes?.[core];
  if (sourceHash) assert.equal(sourceHash, expected, file);
}
const browser = await json(`${folder}/browser-pipeline.json`);
assert.equal(browser.status, 'PASS');
const rounds = browser.cases.flatMap(item => item.rounds);
assert.equal(rounds.reduce((sum, round) => sum + round.samples.length, 0), 64);
assert.ok(rounds.every(round => round.stalePaints === 0));
const miniFiles = process.argv.slice(2);
assert.ok(miniFiles.length >= 2, 'Pass Mini final-integration and browser receipt/report relative paths');
const miniEvidence = {};
for (const file of miniFiles) {
  const content = await readFile(path.join(mini, file));
  const report = JSON.parse(content);
  assert.match(report.status, /^PASS/);
  const item = { sha256: sha(content), status: report.status };
  if (report.build?.manifestSha256) {
    const laterChanges = [];
    for (const [source, hash] of Object.entries({ ...report.sourceHashes, ...report.testSourceHashes })) {
      const currentHash = sha(await readFile(path.join(mini, source)));
      if (currentHash !== hash) laterChanges.push({ source, testedSha256: hash, currentSha256: currentHash });
    }
    // Another active task changed the help page after our frozen 62/62 run.
    // Preserve it without extending the frozen run's claim to that later UI.
    assert.ok(laterChanges.every(change => change.source === 'wechat/minigame/src/help-ui.js'),
      'Unexpected Mini changes beyond the separately identified later help UI');
    const manifestBytes = await readFile(path.join(mini, 'wechat/minigame/dist/build-manifest.json'));
    const currentManifest = JSON.parse(manifestBytes);
    for (const output of currentManifest.outputs) {
      assert.equal(sha(await readFile(path.join(mini, 'wechat/minigame/dist', output.path))), output.sha256, output.path);
    }
    const testedWorker = report.build.outputs.find(output => output.path === 'workers/index.js');
    assert.equal(sha(await readFile(path.join(mini, 'wechat/minigame/dist/workers/index.js'))), testedWorker.sha256);
    item.currentBuild = { manifestSha256: sha(manifestBytes), laterChanges,
      workerStillMatchesTestedBuild: true, coreStillMatchesTestedBuild: true,
      scope: '62/62 covers the frozen build. The later help UI and its rebuilt main bundle are outside this task\'s acceptance claim.' };
  }
  miniEvidence[file] = item;
}
const tests = ['engine-perf-r3', 'verify-territory-shared-r3', 'verify-territory-flood-r3',
  'verify-territory-flood-scalar-r3', 'verify-territory-dependency-r3',
  'verify-territory-native-guards-r3', 'verify-territory-integration-r3',
  'performance-r3-browser', 'performance-r3-fixture-worker', 'prepare-performance-r3-browser']
  .map(name => `web/web前端/tests/${name}.mjs`);
const testHashes = Object.fromEntries(await Promise.all(tests.map(async file => [file, sha(await bytes(file))])));
const baselinePath = 'local_artifacts/territory-performance-20261022-r3/baseline/web/GameEngine.js';
assert.equal(sha(await bytes(baselinePath)), 'b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0');
const diff = spawnSync('git', ['diff', '--no-index', '--', baselinePath, core], { cwd: root, encoding: 'utf8', maxBuffer: 1024 * 1024 });
assert.equal(diff.status, 1);
await writeFile(path.join(root, folder, 'changes.patch'), diff.stdout);
const check = spawnSync('git', ['diff', '--check', '--', core], { cwd: root, encoding: 'utf8' });
assert.equal(check.status, 0, check.stdout + check.stderr);
const report = {
  status: 'PASS_LOCAL_EXACT_OPTIMIZATION_WITH_DOCUMENTED_LIMITATIONS', recordedAtUtc: new Date().toISOString(),
  baseline: baselinePath, finalEngineSha256: expected, productionFilesChangedThisRound: [core],
  sourceHashes: regression.sourceHashes, testHashes, evidence, changesPatchSha256: sha(diff.stdout),
  browser: { cases: 4, dispatchedCanvasEvents: 64, exactPendingAndFinalSnapshots: true,
    stalePaints: 0, displayTimingEligible: browser.displayTimingEligible,
    timingUse: 'Correctness only: frame scheduling delayed and concurrent correctness jobs; Node measurements were isolated from these jobs.',
    screenshot: 'local_artifacts/territory-performance-20261022-r3/browser-pipeline.png' },
  mini: { root: mini, coreSha256: expected, evidence: miniEvidence },
  limitations: ['Worst-case fixture remains about 3.9 seconds; not instant for every board.',
    'Node timing is not screen or WeChat device latency.', 'Chrome Worker checks do not establish wx.createWorker or phone touch/Canvas behavior.',
    'No server deployment, Mini upload, commit or push in this round.'],
};
await writeFile(target, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, finalEngineSha256: expected, evidenceFiles: evidenceFiles.length }));
