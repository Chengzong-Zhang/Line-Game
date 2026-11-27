// Read-only audit of saved evidence. Imports no engine/model/browser code and
// never replays a game or measures a decision. Writes one fresh compact receipt.
import assert from 'node:assert/strict';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const [rootName, nodeReceiptName, outName] = process.argv.slice(2);
assert(rootName && nodeReceiptName && outName, 'Expected browser root, Node bundle receipt and new audit output');
const root = resolve(rootName), sha = bytes => createHash('sha256').update(bytes).digest('hex');
const read = async path => JSON.parse(await readFile(path, 'utf8'));
const ref = async path => ({ path: resolve(path), sha256: sha(await readFile(path)) });
const unseal = object => {
  const { integrity, ...body } = object;
  assert.equal(integrity, sha(JSON.stringify(body))); return body;
};
const names = ['preparation.json', 'browser-report.json', 'server-lock.json', 'server-ready.json', 'server-stopped.json', 'STOP'];
const originalRefs = await Promise.all(names.map(name => ref(resolve(root, name))));
const prep = unseal(await read(resolve(root, 'preparation.json')));
const report = await read(resolve(root, 'browser-report.json'));
const lock = await read(resolve(root, 'server-lock.json'));
const ready = await read(resolve(root, 'server-ready.json'));
const stopped = await read(resolve(root, 'server-stopped.json'));
assert.equal(prep.schema, 'lifeline-hard-rules-browser-preparation-v1');
assert.equal(prep.maximumLifetimeMs, 180000);
const identity = sha(JSON.stringify(prep));
assert.equal(report.schema, 'lifeline-hard-rules-browser-v1');
assert.equal(report.status, 'PASS_HARD_DUAL_RULES_BROWSER_SMOKE');
assert.equal(report.preparationIdentity, identity); assert.equal(ready.identity, identity);
assert.equal(report.bundleSha256, prep.bundleSha256);
assert.equal(report.timingClaim, false);
assert.deepEqual(report.visibility.map(row => row.state), ['visible']);
assert.equal(ready.status, 'READY'); assert.equal(stopped.reason, 'STOP');
assert.equal(lock.deadlineEpochMs - lock.startedEpochMs, prep.maximumLifetimeMs);
for (const row of [ready, stopped]) {
  assert.equal(row.pid, lock.pid); assert.equal(row.startedEpochMs, lock.startedEpochMs);
  assert.equal(row.deadlineEpochMs, lock.deadlineEpochMs);
}
assert(stopped.stoppedEpochMs >= lock.startedEpochMs && stopped.stoppedEpochMs < lock.deadlineEpochMs);
assert(report.timeOrigin >= lock.startedEpochMs && report.timeOrigin <= stopped.stoppedEpochMs);
const reportStat = await stat(resolve(root, 'browser-report.json'));
assert(reportStat.mtimeMs >= lock.startedEpochMs && reportStat.mtimeMs <= stopped.stoppedEpochMs);

assert.equal((await ref(prep.buildReceipt.path)).sha256, prep.buildReceipt.sha256);
const build = unseal(await read(prep.buildReceipt.path));
assert.equal(build.output.sha256, prep.bundleSha256);
const nodeRef = await ref(nodeReceiptName), node = await read(nodeReceiptName);
assert.equal(node.status, 'PASS_DUAL_RULES_BUNDLE_CONTRACT');
assert.equal(node.bundleSha256, prep.bundleSha256);
assert.equal(node.buildReceipt.sha256, prep.buildReceipt.sha256);
assert.equal(node.buildReceipt.integrity, sha(JSON.stringify(build)));
const hostPath = resolve('web/tools/hard-rules-browser-host-v1.mjs');
assert.equal((await ref(hostPath)).sha256, prep.hostSha256);
const sources = new Map();
for (const row of prep.sources) {
  assert(!sources.has(row.url)); sources.set(row.url, row);
  assert.equal((await ref(row.path)).sha256, row.sha256, `Frozen source changed: ${row.path}`);
  assert.equal((await ref(row.originalPath)).sha256, row.sha256, `Current source differs: ${row.originalPath}`);
}
for (const row of [build.output, build.manifestFile, build.config, build.builder, ...build.inputs, ...build.evidence]) {
  assert.equal((await ref(row.path)).sha256, row.sha256, `Build source changed: ${row.path}`);
}
assert.equal(sources.get('/MultiplayerHardAIWorker.bundle.mjs').sha256, prep.bundleSha256);
const factory = await readFile(sources.get('/LocalAIWorkerFactory.js').path, 'utf8');
const app = await readFile(sources.get('/OnlineApp.js').path, 'utf8');
const workerVersion = factory.match(/MultiplayerHardAIWorker\.bundle\.mjs\?v=([^"']+)/)?.[1];
assert(workerVersion); assert(app.includes(`LocalAIWorkerFactory.js?v=${workerVersion}`));
assert(factory.includes('["territory-v2", "territory-v3"].includes(context.rulesVersion)'));
assert(!factory.includes('context.rulesVersion === "territory-v2"'));
const harness = await readFile(sources.get('/tests/multiplayer-hard-rules-v3-smoke.mjs').path, 'utf8');
assert(harness.includes('createLocalAIWorker(ctx, [profile])'));
assert(harness.includes('restoreState(trial, saveState(engine))'));
assert(harness.includes('const applied = move.point === null ? trial.skipTurn() : trial.playMove(move.point)'));
assert(harness.includes("assert(applied.success, 'Returned move failed independent native legality validation')"));
assert(harness.includes('nativeLegal: true'));
assert(harness.includes('worker.terminate()'));

const expected = [[3, 'territory-v3'], [4, 'territory-v3'], [5, 'territory-v3'], [6, 'territory-v3'], [6, 'territory-v2']];
assert.equal(report.rows.length, expected.length);
const rows = report.rows.map((row, index) => {
  const [playerCount, rulesVersion] = expected[index];
  assert.equal(row.requestId, index + 1); assert.equal(row.playerCount, playerCount); assert.equal(row.rulesVersion, rulesVersion);
  assert.equal(row.gridSize, 5); assert.equal(row.boardShape, playerCount === 3 ? 'triangle' : 'hexagon');
  assert.equal(row.route, 'native-hard-bundle');
  const url = new URL(row.workerUrl);
  assert.equal(url.origin, `http://127.0.0.1:${ready.port}`);
  assert.equal(url.pathname, '/MultiplayerHardAIWorker.bundle.mjs'); assert.equal(url.searchParams.get('v'), workerVersion);
  assert.deepEqual(JSON.parse(row.workerIdentity), [playerCount, 5, row.boardShape, rulesVersion,
    [{ strategy: 'multiplayer', modelId: 'multiplayer-hard-v1' }]]);
  assert.deepEqual(row.messageTypes, ['READY', 'RESULT']); assert.equal(row.nativeLegal, true);
  assert.match(row.stateSha256, /^[a-f0-9]{64}$/); assert.equal(row.moves.length, 1);
  assert(row.moves[0].point === null || Array.isArray(row.moves[0].point)
    && row.moves[0].point.length === 2 && row.moves[0].point.every(Number.isInteger));
  assert.equal(row.modelInfo.id, 'multiplayer-hard-v1');
  assert.equal(row.modelInfo.implementationId, 'multiplayer-hard-cut-resilience-v1');
  assert.equal(row.modelInfo.terminalEvaluation, `native-${rulesVersion}`);
  assert.equal(row.searchStats.terminalEvaluation, `native-${rulesVersion}`);
  assert(row.modelInfo.compatibility.includes(rulesVersion));
  assert.equal(row.modelInfo.absoluteDeadlineMs, 650); assert.equal(row.modelInfo.strengthPreservationClaim, false);
  assert.equal(row.startupStats.formalDispatchCount, 1);
  assert.equal(row.searchStats.absoluteDeadline, row.searchStats.fallbackSearch.absoluteDeadline);
  assert.equal(row.searchStats.candidateCap, null);
  assert.deepEqual(row.searchStats.anytimePhases.map(phase => phase.rolloutPlies), [12, 24]);
  assert(row.searchStats.completedRootComparisons > 0);
  assert.equal(row.searchStats.partial, false);
  return { requestId: row.requestId, playerCount, gridSize: 5, rulesVersion, stateSha256: row.stateSha256,
    point: row.moves[0].point, messageTypes: row.messageTypes, reportedNativeLegal: true,
    modelId: row.modelInfo.id, terminalEvaluation: row.modelInfo.terminalEvaluation,
    completedRootComparisons: row.searchStats.completedRootComparisons,
    observedMsCopiedFromBrowser: row.observedMs, timingClaim: false };
});
assert.notEqual(report.rows[3].workerIdentity, report.rows[4].workerIdentity);
assert.notEqual(report.rows[3].stateSha256, report.rows[4].stateSha256);
for (const original of originalRefs) assert.equal((await ref(original.path)).sha256, original.sha256, 'Saved evidence changed during static audit');
const result = { schema: 'lifeline-hard-rules-browser-static-audit-v1', status: 'PASS_SAVED_BROWSER_CONTRACT_AUDIT',
  preparationIdentity: identity, bundleSha256: prep.bundleSha256, browserReportedStatus: report.status,
  sourceChecks: { frozenSources: sources.size, allFrozenHashesMatch: true, allCurrentOriginalHashesMatch: true,
    buildDependenciesMatch: true, hostSha256: prep.hostSha256, factoryCacheTag: workerVersion,
    bundleAndNodeVerificationShareBuild: true }, rows,
  lifetime: { originalStartedEpochMs: lock.startedEpochMs, originalDeadlineEpochMs: lock.deadlineEpochMs,
    maximumLifetimeMs: prep.maximumLifetimeMs, stoppedEpochMs: stopped.stoppedEpochMs,
    reason: stopped.reason, pid: stopped.pid, unchangedDeadlineAcrossMarkers: true, stoppedBeforeDeadline: true,
    exitCode: null, exitCodeEvidence: 'The saved server-stopped marker has no exit-code field; parent execution reported exit 0 separately.' },
  visibility: report.visibility, userAgent: report.userAgent, timingClaim: false,
  evidence: [...originalRefs, nodeRef, await ref(hostPath)], buildReceipt: prep.buildReceipt,
  verifier: await ref(fileURLToPath(import.meta.url)), command: process.argv,
  limits: ['Read-only evidence audit: no engine/model imports, no replay, no browser rerun and no latency recomputation.',
    'Native legality was executed by the frozen browser harness. This audit binds its validation code and five saved true results; it is not an independent native replay.',
    'Five opening states cannot establish large-board strength or universal subsecond behavior.'] };
await writeFile(resolve(outName), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: result.status, rows: rows.length, sources: sources.size, timingClaim: false }));
