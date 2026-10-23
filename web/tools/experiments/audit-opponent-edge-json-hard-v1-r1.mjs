// Record-only audit: never imports game modules, executes requests or replays actions.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
assert(args.length === 0 || args.length === 1 && args[0] === '--check');
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const stem = 'opponent-edge-json-hard-v1-r1', doc = 'docs/verification/multiplayer-20261022/';
const localDir = 'local_artifacts/multiplayer-20261023/' + stem + '/';
const paths = { summary: doc + stem + '.json', outer: doc + stem + '-outer.json',
  writeObservation: doc + stem + '-outer-write-observation.json', journal: localDir + 'requests.ndjson',
  stdout: localDir + 'stdout.txt', stderr: localDir + 'stderr.txt', started: localDir + 'STARTED',
  manifest: doc + 'opponent-edge-json-hard-v1-manifest.json', review: doc + 'opponent-edge-json-hard-v1-static-review.json',
  rootObservation: doc + stem + '-execution-observation.json' };
const output = resolve(ROOT, doc + stem + '-audit.json'), checked = new Map();
const read = p => readFileSync(resolve(ROOT, p));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const parse = p => JSON.parse(read(p));
function bind(path, expectedHash, expectedBytes) {
  const bytes = read(path), hash = sha(bytes);
  if (expectedHash !== undefined) assert.equal(hash, expectedHash, path + ' SHA256');
  if (expectedBytes !== undefined) assert.equal(bytes.length, expectedBytes, path + ' bytes');
  checked.set(resolve(ROOT, path), hash); return { path, bytes: bytes.length, sha256: hash };
}
const evidence = Object.fromEntries(Object.entries(paths).map(([key, path]) => [key, bind(path)]));
const m = parse(paths.manifest), s = parse(paths.summary), o = parse(paths.outer), w = parse(paths.writeObservation), review = parse(paths.review);
const rootObservation = parse(paths.rootObservation);
assert.equal(rootObservation.schema, 'lifeline-finite-hard-edge-root-observation-v1'); assert.equal(rootObservation.runId, stem);
assert.equal(rootObservation.independentLogger, false);
for (const ref of rootObservation.evidence) bind(ref.path, ref.sha256, ref.bytes);
assert.equal(evidence.manifest.sha256, '3663e1dc9a6d347b66010a15a1f7b6e353f6c03c93c4f0ab7ab1648e80a2e5d7');
assert.equal(evidence.review.sha256, 'a61affb3d60947d917eef0ee8b536a3a17dfe19c81708e7f0baea42db43dee9b');
assert.equal(review.status, 'PASS_STATIC_PREPARATION_REVIEW');
for (const item of review.bindings) bind(item.path, item.sha256, item.bytes);
assert.equal(m.schema, 'lifeline-opponent-edge-json-hard-screen-v1'); assert.equal(m.runId, stem);
const budgets = { requestMs: 650, innerMs: 45000, outerExecutionMs: 48000, outerReapMs: 49500, outerMaximumMs: 50000 };
const options = { rolloutPlies: [12, 24], minimumImprovement: .02, candidateCap: null, allowPass: true, rootPriors: null, topN: 5 };
const thresholds = { minimumTotalComparisonRatio: 1.05, requirePositiveBaseline: true, requireStrictTotalGain: true,
  perPlayerNonRegression: true, zeroComparisonNonRegression: true, maximumRequestMs: 1000, latencyMedianRatio: 1.05, latencyMedianFloorMs: 650 };
assert.deepEqual(m.budgets, budgets); assert.deepEqual(m.options, options); assert.deepEqual(m.gates, thresholds);
assert.deepEqual(s.options, { ...options, timeMs: 650 });
assert.equal(m.sources.length, 30); assert.equal(new Set(m.sources.map(x => x.path)).size, 30);
const sourceRefs = new Map(m.sources.map(row => [row.path, bind(row.path, row.sha256, row.bytes)]));
assert.deepEqual(s.sourceHashesBefore, Object.fromEntries(m.sources.map(row => [row.path, row.sha256])));
assert.deepEqual(s.sourceHashesAfter, s.sourceHashesBefore); assert.equal(s.sourcesUnchanged, true);
assert.deepEqual(o.sourcesBefore, o.sourcesAfter); assert.equal(o.sourcesUnchanged, true);
const parentPath = 'web/tools/experiments/run-opponent-edge-json-hard-v1.ps1';
const parent = bind(parentPath, 'ef097564c8cc259ae490c61ad0e5e2e0bb1c9095a22a537110bc343d711a3387');
const parentText = read(parentPath).toString('utf8');
assert.equal(parentText.match(/manifestExpected = '([a-f0-9]{64})'/)?.[1], evidence.manifest.sha256);
const expectedOuterSources = [...m.sources.map(({ path, sha256, bytes }) => ({ path, sha256, bytes })),
  { path: resolve(ROOT, paths.manifest), sha256: evidence.manifest.sha256, bytes: evidence.manifest.bytes },
  { path: resolve(ROOT, parentPath), sha256: parent.sha256, bytes: parent.bytes }];
assert.deepEqual(o.sourcesBefore, expectedOuterSources);
for (const row of o.sourcesBefore) bind(row.path, row.sha256, row.bytes);
const names = ['MultiplayerHardRuntime.js', 'MultiplayerHardRollout.js', 'MultiplayerHardFallback.js', 'MultiplayerHardValue.js',
  'MultiplayerSearch.js', 'MultiplayerNativeGeometry.js', 'GameEngine.js', 'AIEngine.js', 'ThreePlayerSearchAI.js', 'ThreePlayerAI.js', 'AIStateProtocol.js'];
assert.deepEqual(m.modulePaths, names.map(name => 'web/web前端/' + name));
const build = parse(m.productBuildManifestPath), bundle = sourceRefs.get('web/web前端/MultiplayerHardAIWorker.bundle.mjs');
for (const name of names) assert.equal(build.sourceHashes[name], sourceRefs.get('web/web前端/' + name).sha256);
assert.equal(build.bundleSha256, bundle.sha256); assert.equal(build.bundleBytes, bundle.bytes);
assert.deepEqual(s.productBuildBinding, { manifestPath: m.productBuildManifestPath,
  manifestSha256: sourceRefs.get(m.productBuildManifestPath).sha256, bundlePath: bundle.path,
  bundleSha256: bundle.sha256, bundleBytes: bundle.bytes,
  moduleHashesMatched: Object.fromEntries(names.map(name => [name, build.sourceHashes[name]])),
  purpose: 'Current source/bundle identity only; no release or prior qualification is inferred.' });

// The only non-builtin import is source-bound and returns strings, not game objects.
assert.equal(m.patchPath, 'web/tools/experiments/opponent-edge-json-v1-patch.mjs');
const patchHash = '6255458e9405d75497fae0e02057c92eb9514805f16a45d8f834d2de4aa93e2d';
bind(m.patchPath, patchHash, 9855);
const prior = parse(doc + 'opponent-edge-json-v1-r1.json');
assert.equal(prior.sourceHashesBefore[m.patchPath], patchHash); assert.equal(prior.sourceHashesAfter[m.patchPath], patchHash);
const { ORIGINALS, deriveModules } = await import(pathToFileURL(resolve(ROOT, m.patchPath)).href);
assert.equal(Object.keys(ORIGINALS).length, 5);
const sourceBytes = Object.fromEntries(names.map(name => [name, read('web/web前端/' + name)]));
for (const [name, hash] of Object.entries(ORIGINALS)) assert.equal(sha(sourceBytes[name]), hash);
const derived = deriveModules(Object.fromEntries(Object.keys(ORIGINALS).map(name => [name, sourceBytes[name]])));
function canonical(text) {
  assert(!/\bimport\s*\(/.test(text)); assert(!/^\s*import\s*["']/m.test(text));
  const mappings = [];
  const source = text.replace(/\bfrom(\s+)(["'])([^"']+)\2/g, (_, space, quote, spec) => {
    assert(/^\.\/[^/?#]+\.m?js(?:\?[^#]*)?$/.test(spec));
    const name = spec.slice(2).split('?')[0].replace(/\.mjs$/, '.js'); assert(names.includes(name));
    const replacement = './' + name.replace(/\.js$/, '.mjs');
    mappings.push({ originalSpecifier: spec, replacement }); return 'from' + space + quote + replacement + quote;
  });
  assert.equal((text.match(/^\s*import\b/gm) ?? []).length, mappings.length);
  return { source, mappings };
}
const transformations = [], generatedHashes = {}, generatedPaths = [], regenerated = { baseline: {}, candidate: {} };
for (const name of names) {
  const outputName = name.replace(/\.js$/, '.mjs'), original = canonical(sourceBytes[name].toString('utf8'));
  for (const side of ['baseline', 'candidate']) {
    const raw = derived[side][outputName] ?? sourceBytes[name].toString('utf8'), converted = canonical(raw);
    if (side === 'baseline' || !['GameEngine.js', 'MultiplayerSearch.js'].includes(name)) assert.equal(converted.source, original.source);
    regenerated[side][outputName] = converted.source;
    const path = resolve(ROOT, localDir, 'modules', side, outputName); generatedPaths.push(path);
    assert.equal(read(path).toString('utf8'), converted.source, path + ' regenerated bytes');
    bind(path, s.generatedHashes[path]); assert.equal(s.generatedHashes[path], sha(converted.source));
    generatedHashes[side + '/' + outputName] = sha(converted.source);
    transformations.push({ side, input: 'web/web前端/' + name, output: side + '/' + outputName,
      inputSha256: sha(sourceBytes[name]), intermediateSha256: sha(raw), outputSha256: sha(converted.source),
      originalImports: original.mappings, canonicalizedImports: converted.mappings });
  }
  assert.equal(regenerated.baseline[outputName] === regenerated.candidate[outputName], !['GameEngine.js', 'MultiplayerSearch.js'].includes(name));
}
assert.deepEqual(s.transformations, transformations);
assert.deepEqual(Object.keys(s.generatedHashes).sort(), generatedPaths.sort());
for (const side of ['baseline', 'candidate']) assert.deepEqual(readdirSync(resolve(ROOT, localDir, 'modules', side)).sort(), names.map(n => n.replace(/\.js$/, '.mjs')).sort());

const fixtureReceipt = parse(m.fixtureReceiptPath), originals = parse(m.originalFixturesPath), fixtures = new Map();
assert.equal(fixtureReceipt.status, 'PASS_NATIVE_V3_FIXTURES'); assert.equal(fixtureReceipt.sourcesUnchanged, true);
assert.deepEqual(m.fixtures.map(({ players, turns }) => ({ players, turns })), [3, 4, 5, 6].map(players => ({ players, turns: [96, 128] })));
for (const spec of m.fixtures) {
  const rows = parse(spec.path), receipt = fixtureReceipt.rows.find(x => x.players === spec.players).rawRef;
  assert.equal(resolve(receipt.path), resolve(ROOT, spec.path)); assert.equal(receipt.sha256, sourceRefs.get(spec.path).sha256);
  assert.deepEqual(rows.map(x => x.state.turnCount), [32, 96, 128]);
  for (const turn of spec.turns) {
    const row = rows.find(x => x.state.turnCount === turn), old = originals.find(x => x.state.playerCount === spec.players && x.state.turnCount === turn);
    assert.equal(row.sourceFixtureSha256, sourceRefs.get(m.originalFixturesPath).sha256);
    assert.equal(row.actionsSha256, digest(row.actions)); assert.equal(row.sourceStateSha256, digest(old.state));
    assert.deepEqual(row.actions, old.actions); assert.deepEqual(row.state, { ...old.state, rulesVersion: 'territory-v3' });
    assert.equal(row.state.gridSize, 15); assert.equal(row.state.gameOver, false);
    fixtures.set(`p${spec.players}-s15-t${turn}`, { row, sourcePath: spec.path });
  }
}
const ids = [...fixtures.keys()]; assert.equal(ids.length, 8);
const journalText = read(paths.journal).toString('utf8'); assert(journalText.endsWith('\n'));
const journal = journalText.trimEnd().split('\n').map(JSON.parse); assert.equal(journal.length, 48);
const requests = [], pairs = []; let placements = 0, passes = 0, fallbackRankEntries = 0, sentinels = 0;
function checkSentinels(value) {
  if (typeof value === 'number') assert(Number.isFinite(value));
  if (!value || typeof value !== 'object') return;
  if (Object.hasOwn(value, 'numberSentinel')) {
    assert.deepEqual(Object.keys(value), ['numberSentinel']); assert(['Infinity', '-Infinity'].includes(value.numberSentinel)); sentinels++; return;
  }
  for (const child of Object.values(value)) checkSentinels(child);
}
function movesShape(moves, mayPass) {
  assert(Array.isArray(moves)); const seen = new Set();
  for (const move of moves) {
    assert(Number.isFinite(move.score)); const key = JSON.stringify(move.point); assert(!seen.has(key)); seen.add(key);
    if (move.point === null) { assert(mayPass); assert.equal(move.type, 'pass'); }
    else assert(Array.isArray(move.point) && move.point.length === 2 && move.point.every(Number.isInteger));
  }
}
function progress(stats, moves) {
  const phases = stats.anytimePhases ?? [], shaped = phases.map((phase, index) => {
    assert.equal(phase.rolloutPlies, [12, 24][index]); assert.equal(phase.responsePolicies, 1);
    assert.equal(phase.roots, stats.legalRoots); assert(Number.isInteger(phase.roots) && phase.roots > 0);
    assert(Number.isInteger(phase.evaluatedRoots) && phase.evaluatedRoots >= 0 && phase.evaluatedRoots <= phase.roots);
    const anchorComplete = phase.evaluatedRoots > 0;
    if (anchorComplete) assert(Number.isFinite(phase.entryIncumbentScore)); else assert.equal(phase.entryIncumbentScore, null);
    assert.equal(typeof phase.completed, 'boolean'); if (phase.completed) assert.equal(phase.evaluatedRoots, phase.roots);
    if (index > 0) assert.equal(phases[index - 1].completed, true);
    return { horizon: phase.rolloutPlies, responsePolicies: phase.responsePolicies, roots: phase.roots,
      evaluatedRoots: phase.evaluatedRoots, completed: phase.completed, anchorComplete };
  });
  const completedRootComparisons = shaped.reduce((sum, p) => sum + Math.max(0, p.evaluatedRoots - 1), 0);
  assert.equal(stats.completedRootComparisons, completedRootComparisons);
  assert.deepEqual((stats.completedPhases ?? []).map(({ rolloutPlies, responsePolicies, roots }) => ({ rolloutPlies, responsePolicies, roots })),
    shaped.filter(p => p.completed).map(p => ({ rolloutPlies: p.horizon, responsePolicies: p.responsePolicies, roots: p.roots })));
  const active = shaped.at(-1) ?? null, published = shaped.filter(p => p.anchorComplete).at(-1) ?? null;
  const fallbackOnly = published === null; assert.equal(stats.selectedEvaluation === 'fallback-only', fallbackOnly);
  if (published) assert.equal(moves.length, Math.min(5, published.evaluatedRoots));
  const f = stats.fallbackSearch; assert.equal(f.baselineComplete, true); assert.equal(f.completed, true);
  const fingerprint = { fallback: { baselineComplete: f.baselineComplete, completed: f.completed,
    baselineCandidatesCompleted: f.baselineCandidatesCompleted }, legalRoots: stats.legalRoots ?? null, phases: shaped };
  return { completedRootComparisons, anchors: shaped.filter(p => p.anchorComplete).length,
    completedPhases: shaped.filter(p => p.completed).length, activePhase: active, latestPublishedPhase: published,
    activeHorizon: active?.horizon ?? null, publishedHorizon: published?.horizon ?? null,
    publishedEvaluatedRoots: published?.evaluatedRoots ?? 0, anchorOnly: Boolean(published && published.evaluatedRoots === 1),
    baselineComplete: f.baselineComplete, fallbackOnly, legalRoots: stats.legalRoots ?? null,
    zeroComparisons: completedRootComparisons === 0, simulatedActions: stats.simulatedActions ?? 0,
    policyCandidates: stats.policyCandidates ?? 0, fallbackSimulatedActions: f.simulatedActions ?? 0, fingerprint };
}
for (let pairIndex = 0; pairIndex < 16; pairIndex++) {
  const round = Math.floor(pairIndex / 8), fixtureIndex = pairIndex % 8, id = ids[fixtureIndex];
  const order = (fixtureIndex + round) % 2 ? ['candidate', 'baseline'] : ['baseline', 'candidate'];
  const { row: fixture, sourcePath } = fixtures.get(id), players = fixture.state.playerCount, turn = fixture.state.turnCount;
  const members = {};
  for (let orderIndex = 0; orderIndex < 2; orderIndex++) {
    const r = journal[pairIndex * 3 + orderIndex], requestIndex = pairIndex * 2 + orderIndex;
    assert.equal(r.phase, 'request'); assert.equal(r.status, 'COMPLETE'); assert.equal(r.requestIndex, requestIndex);
    for (const [key, value] of Object.entries({ pairIndex, round, fixtureIndex, orderIndex, id, players, turn, side: order[orderIndex] })) assert.equal(r[key], value);
    assert.deepEqual(r.order, order);
    assert.deepEqual(r.input, { sourcePath, stateSha256: digest(fixture.state), actionsSha256: digest(fixture.actions), policyPath: m.policies[fixture.state.boardShape] });
    for (const key of ['preparationMs', 'captureMs', 'elapsedMs', 'validationMs']) assert(Number.isFinite(r[key]) && r[key] >= 0);
    assert(r.elapsedMs > 0); assert.equal(r.sourceUnchanged, true); assert.equal(r.sourceReferencesAndDescriptorsUnchanged, true);
    assert.equal(r.sourceBeforeSha256, r.sourceAfterSha256); assert(/^[a-f0-9]{64}$/.test(r.sourceBeforeSha256));
    assert.equal(r.stats.algorithm, 'isolated-hard-heuristic-shared-deadline-v2'); assert.equal(r.stats.terminalEvaluation, 'native-territory-v3');
    assert.equal(r.stats.candidateCap, null); assert.equal(r.stats.fallbackSearch.algorithm, 'interruptible-original-linear');
    assert.equal(r.stats.baselineComplete, true); assert.equal(r.stats.fallbackChanged, false); assert.equal(r.stats.reusedLinearRootRanking, true);
    assert.equal(r.stats.fallbackSearch.absoluteDeadline, r.stats.absoluteDeadline);
    for (const key of ['policyCandidates', 'simulatedActions', 'evaluatedLeaves', 'terminalLeaves', 'heuristicLeaves']) assert(Number.isInteger(r.stats[key]) && r.stats[key] >= 0);
    movesShape(r.moves, true); assert(r.moves.length >= 1 && r.moves.length <= 5);
    movesShape(r.fullRanking, false); assert.equal(r.fullRanking.length, r.stats.fallbackSearch.baselineCandidatesCompleted);
    assert.equal(r.stats.legalRoots, r.fullRanking.length + 1); fallbackRankEntries += r.fullRanking.length;
    const passCount = r.moves.filter(move => move.point === null).length;
    assert.deepEqual(r.validation, { legal: true, placements: r.moves.length - passCount, passes: passCount,
      placementMethod: 'baseline-native-_evaluateMove', passMethod: 'source-bound-native-skipTurn-live-state-contract', passExecuted: false });
    placements += r.validation.placements; passes += passCount; checkSentinels(r.moves); checkSentinels(r.stats); checkSentinels(r.fullRanking);
    assert.deepEqual(r.progress, progress(r.stats, r.moves));
    const { moves, stats, fullRanking, ...compact } = r;
    assert.deepEqual(s.requests[requestIndex], { ...compact, moveCount: moves.length,
      movesSha256: digest(moves), statsSha256: digest(stats), fullRankingSha256: digest(fullRanking) });
    requests.push(r); members[r.side] = r;
  }
  const b = members.baseline, c = members.candidate;
  assert.equal(b.sourceBeforeSha256, c.sourceBeforeSha256); assert.deepEqual(c.fullRanking, b.fullRanking);
  const matchingProgress = JSON.stringify(b.progress.fingerprint) === JSON.stringify(c.progress.fingerprint);
  if (matchingProgress) assert.deepEqual(c.moves, b.moves);
  const pair = { phase: 'pair', pairIndex, round, fixtureIndex, id, players, turn, order,
    requestIndices: order.map(side => members[side].requestIndex), fullRankingCompared: true, matchingProgress, movesCompared: matchingProgress,
    baselineMs: b.elapsedMs, candidateMs: c.elapsedMs, savedMs: b.elapsedMs - c.elapsedMs,
    baselineComparisons: b.progress.completedRootComparisons, candidateComparisons: c.progress.completedRootComparisons,
    comparisonDelta: c.progress.completedRootComparisons - b.progress.completedRootComparisons,
    baselinePositiveCandidateZero: b.progress.completedRootComparisons > 0 && c.progress.completedRootComparisons === 0,
    baselineProgress: b.progress, candidateProgress: c.progress };
  assert.deepEqual(journal[pairIndex * 3 + 2], pair); assert.deepEqual(s.pairs[pairIndex], pair); pairs.push(pair);
}
const median = values => { const a = [...values].sort((x, y) => x - y); assert(a.length); return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2; };
const sum = (rows, fn) => rows.reduce((total, row) => total + fn(row), 0);
function sideSummary(rows) {
  assert(rows.length);
  return { requests: rows.length, totalComparisons: sum(rows, r => r.progress.completedRootComparisons),
    zeroComparisonRequests: rows.filter(r => r.progress.zeroComparisons).length, anchors: sum(rows, r => r.progress.anchors),
    completedPhases: sum(rows, r => r.progress.completedPhases), baselineComplete: rows.filter(r => r.progress.baselineComplete).length,
    fallbackOnly: rows.filter(r => r.progress.fallbackOnly).length, anchorOnly: rows.filter(r => r.progress.anchorOnly).length,
    simulatedActions: sum(rows, r => r.progress.simulatedActions), policyCandidates: sum(rows, r => r.progress.policyCandidates),
    medianMs: median(rows.map(r => r.elapsedMs)), maximumMs: Math.max(...rows.map(r => r.elapsedMs)), over1000Ms: rows.filter(r => r.elapsedMs > 1000).length };
}
function group(rows) {
  const baseline = sideSummary(rows.filter(r => r.side === 'baseline')), candidate = sideSummary(rows.filter(r => r.side === 'candidate'));
  return { baseline, candidate, comparisonRatio: baseline.totalComparisons > 0 ? candidate.totalComparisons / baseline.totalComparisons : null,
    comparisonDelta: candidate.totalComparisons - baseline.totalComparisons, comparisonNonRegression: candidate.totalComparisons >= baseline.totalComparisons,
    zeroComparisonNonRegression: candidate.zeroComparisonRequests <= baseline.zeroComparisonRequests,
    responseEnvelope: baseline.maximumMs <= 1000 && candidate.maximumMs <= 1000 && candidate.medianMs <= 1.05 * Math.max(650, baseline.medianMs) };
}
const overall = group(requests), byPlayer = Object.fromEntries([3, 4, 5, 6].map(p => [p, group(requests.filter(r => r.players === p))]));
const cells = Object.fromEntries(ids.map(id => [id, group(requests.filter(r => r.id === id))]));
const byOrder = Object.fromEntries(['baseline', 'candidate'].map(first => [first + 'First', group(requests.filter(r => r.order[0] === first))]));
for (const [key, value] of Object.entries({ overall, byPlayer, cells, byOrder })) assert.deepEqual(s[key], value);
for (const cell of Object.values(cells)) { assert.equal(cell.baseline.requests, 2); assert.equal(cell.candidate.requests, 2); }
for (const group of Object.values(byOrder)) { assert.equal(group.baseline.requests, 8); assert.equal(group.candidate.requests, 8); }
assert.equal(s.failure, null); assert.equal(s.identity, stem); assert.equal(s.schema, m.schema);
assert.equal(s.expectedRequests, 32); assert.equal(s.completedRequests, 32); assert.equal(s.requests.length, 32);
assert.equal(s.expectedPairs, 16); assert.equal(s.completedPairs, 16); assert.equal(s.pairs.length, 16);
assert.equal(s.manifestSha256, evidence.manifest.sha256); assert.equal(resolve(s.manifestPath), resolve(ROOT, paths.manifest));
assert.equal(resolve(s.rawPath), resolve(ROOT, paths.journal)); assert.equal(s.maximumMs, 45000);
assert.deepEqual(s.command.map(p => resolve(p)), [m.nodePath, 'web/tools/experiments/screen-opponent-edge-json-hard-v1.mjs', paths.manifest, paths.summary, paths.journal].map(p => resolve(ROOT, p)));
for (const key of ['productionAdmitted', 'strengthVerified', 'browserLatencyVerified']) assert.equal(s[key], false);
const complete = true;
const usefulWorkPassed = overall.baseline.totalComparisons > 0 && overall.candidate.totalComparisons > overall.baseline.totalComparisons
  && overall.comparisonRatio >= 1.05 && Object.values(byPlayer).every(g => g.comparisonNonRegression);
const zeroComparisonPassed = overall.zeroComparisonNonRegression && Object.values(byPlayer).every(g => g.zeroComparisonNonRegression);
const latencyEnvelopePassed = overall.responseEnvelope && Object.values(byPlayer).every(g => g.responseEnvelope);
const gatePassed = complete && usefulWorkPassed && zeroComparisonPassed && latencyEnvelopePassed;
for (const [key, value] of Object.entries({ ...thresholds, complete, usefulWorkPassed, zeroComparisonPassed, latencyEnvelopePassed, gatePassed })) assert.equal(s.gates[key], value);
const screenStatus = gatePassed ? 'PASS_FINITE_USEFUL_WORK_SCREEN' : 'NO_GAIN_GATE_CLOSED'; assert.equal(s.status, screenStatus);
assert.equal(gatePassed, false, 'This closed attempt must not be converted to a passing gain');
const positiveToZero = pairs.filter(p => p.baselinePositiveCandidateZero).map(p => p.pairIndex); assert.deepEqual(s.baselinePositiveCandidateZero, positiveToZero);

const stdoutLines = read(paths.stdout).toString('utf8').trim().split(/\r?\n/); assert.equal(stdoutLines.length, 1);
const child = JSON.parse(stdoutLines[0]); assert.equal(read(paths.stderr).length, 0); assert.equal(read(paths.started).length, 0);
assert.equal(child.status, screenStatus); assert.equal(child.reportStatus, screenStatus); assert.equal(child.gatePassed, gatePassed);
assert.equal(child.requests, 32); assert.equal(child.pairs, 16); assert.equal(resolve(child.output), resolve(ROOT, paths.summary));
assert.deepEqual(child.overall, overall); assert.deepEqual(child.byPlayer, byPlayer);
assert.equal(child.afterReportBoundaryPassed, true); assert(child.afterReportMs >= s.summaryPreparedMs && child.afterReportMs < 45000);
for (const ref of [s, child]) { assert.equal(ref.completionRequiresOuterExit0, true); assert.equal(ref.completionRequiresOuterClose, true); }
assert.equal(o.schema, 'lifeline-finite-hard-edge-screen-outer-v1'); assert.equal(o.runId, stem); assert.equal(o.manifestSha256, evidence.manifest.sha256);
assert.equal(o.executionCutoffMs, 48000); assert.equal(o.cleanupBoundaryMs, 49500); assert.equal(o.maximumMs, 50000);
assert.equal(o.exitCode, gatePassed ? 0 : 1); assert.equal(o.reaped, true); assert.equal(o.heldProcessHandle, true);
assert.equal(o.timedOut, false); assert.equal(o.stopOrPauseObserved, false); assert.deepEqual(o.conflicts, []);
for (const key of ['error', 'killRequestedMs', 'killError', 'cleanupError']) assert.equal(o[key], null);
assert.equal(o.longJobAdmission, false); assert(Number.isInteger(o.pid) && o.pid > 0); assert(/^\d{18}$/.test(o.creationFileTimeUtc));
assert(o.exitObservedMs > 0 && o.exitObservedMs < 48000 && o.exitObservedMs <= 49500);
assert(o.preparedMs >= o.exitObservedMs && o.preparedMs < 50000);
assert.equal(resolve(o.summaryPath), resolve(ROOT, paths.summary)); assert.equal(resolve(o.rawPath), resolve(ROOT, paths.journal));
assert.equal(w.schema, 'lifeline-finite-hard-edge-outer-write-observation-v1'); assert.equal(w.runId, stem);
assert.equal(resolve(w.receiptPath), resolve(ROOT, paths.outer)); assert.equal(w.receiptSha256, evidence.outer.sha256);
assert.equal(w.maximumMs, 50000); assert.equal(w.observer, 'same-parent-stopwatch-after-closed-write'); assert.equal(w.independentLogger, false);
assert(w.receiptWriteObservedMs >= o.preparedMs && w.receiptWriteObservedMs < 50000);
// This bound post-run observation transcribes the root tool's output. Its file
// does not turn the transcribed values into a second independent disk logger.
assert.equal(rootObservation.outerToolExitCode, 1); assert.equal(rootObservation.toolShellObservation.outerExitCode, 1);
assert.equal(rootObservation.toolShellObservation.independentLogger, false);
for (const [key, value] of Object.entries({ runId: stem, exitCode: o.exitCode, reaped: true, timedOut: false,
  stopped: false, sourcesUnchanged: true, receiptWriteObservedMs: w.receiptWriteObservedMs })) assert.equal(rootObservation.outerStdout[key], value);
assert.equal(rootObservation.coordination.rulesFreshWindowAcknowledgement, false);
const rootToolTranscript = { source: paths.rootObservation,
  parentClosedMs: rootObservation.outerStdout.closedMs, rootToolShellElapsedMs: rootObservation.toolShellObservation.toolShellElapsedMs,
  independentlyLoggedInThisAudit: false, scope: 'parentClosedMs is after both parent writes; shell elapsed includes interpreter/tool overhead and is not the parent stopwatch' };
assert(rootToolTranscript.parentClosedMs >= w.receiptWriteObservedMs && rootToolTranscript.parentClosedMs < 50000);
const perHorizon = Object.fromEntries(['baseline', 'candidate'].map(side => [side, Object.fromEntries([12, 24].map(horizon => {
  const phases = requests.filter(r => r.side === side).flatMap(r => r.progress.fingerprint.phases).filter(p => p.horizon === horizon);
  return [horizon, { phasesEntered: phases.length, anchors: phases.filter(p => p.anchorComplete).length,
    completedRootComparisons: sum(phases, p => Math.max(0, p.evaluatedRoots - 1)), completedPhases: phases.filter(p => p.completed).length }];
}))]));
const self = bind(fileURLToPath(import.meta.url));
for (const [path, hash] of checked) assert.equal(sha(read(path)), hash, 'Changed during audit: ' + path);
const audit = { schema: 'lifeline-opponent-edge-json-hard-record-audit-v1', status: 'PASS_RECORD_AUDIT', runId: stem,
  screenStatus, gatePassed, outcome: 'NO_GAIN: attempt closed; no product integration, changed gate or rerun',
  method: 'Read existing records, hash bytes and reproduce generated source strings only. The frozen data-only patch module is the sole non-builtin import; no game module, request or action was executed.',
  verification: { script: relative(ROOT, self.path).replaceAll('\\', '/'), sha256: self.sha256,
    command: [process.execPath, fileURLToPath(import.meta.url), '--check'] }, evidence,
  counts: { journalRows: 48, completedRequests: 32, completedPairs: 16, fullFallbackParityPairs: 16,
    matchingProgressOutputParityPairs: pairs.filter(p => p.matchingProgress).length,
    differingProgressPairs: pairs.filter(p => !p.matchingProgress).map(p => p.pairIndex),
    returnedPlacements: placements, returnedPasses: passes, fullFallbackRankingEntriesBothSides: fallbackRankEntries, nonfiniteAuxiliarySentinels: sentinels,
    sourceBindings: 30, parentBindings: 32, reconstructedGeneratedModules: 22, runtimeRequestsDuringAudit: 0 },
  sourcesVerified: { allMatchedBeforeAfterAndAuditRead: true, priorPatchBytesIdentical: true,
    sourceBuildModuleBindings: 11, protectedBundleHashAndBytesMatched: true, transformationsReproducedExactly: true, generatedHashes },
  gates: { ...thresholds, complete, usefulWorkPassed, zeroComparisonPassed, latencyEnvelopePassed, gatePassed },
  overall, byPlayer, byOrder, cells, perHorizon, baselinePositiveCandidateZero: positiveToZero,
  pairs: pairs.map(({ pairIndex, id, round, order, baselineMs, candidateMs, baselineComparisons, candidateComparisons, comparisonDelta, matchingProgress }) =>
    ({ pairIndex, id, round, order, baselineMs, candidateMs, baselineComparisons, candidateComparisons, comparisonDelta, matchingProgress })),
  lifecycle: { outcome: 'All scheduled records complete; child exit 1 is the frozen no-gain rejection, not a crash or timeout',
    pid: o.pid, creationFileTimeUtc: o.creationFileTimeUtc, heldProcessHandle: true, reaped: true, exitCode: o.exitCode,
    timedOut: false, stopped: false, killed: false, errors: false, summaryPreparedMs: s.summaryPreparedMs,
    childAfterReportMs: child.afterReportMs, childAfterReportBoundaryPassed: true, exitObservedMs: o.exitObservedMs,
    outerPreparedMs: o.preparedMs, receiptWriteObservedMs: w.receiptWriteObservedMs,
    receiptHashMatched: true, executionCutoffMs: 48000, heldExitBoundaryMs: 49500, outerMaximumMs: 50000,
    finalParentClosureEvidence: rootToolTranscript, independentFinalParentLogger: false,
    coordinationEvidence: { source: paths.rootObservation, weightsFreshWindowAcknowledgement: rootObservation.coordination.weightsFreshWindowAcknowledgement,
      rulesFreshWindowAcknowledgement: rootObservation.coordination.rulesFreshWindowAcknowledgement,
      note: 'The rules thread supplied no fresh affirmative acknowledgement; the recorded root decision used idle/readback and source/process checks. This audit does not convert that into an acknowledgement.' } },
  limits: [
    'PASS_RECORD_AUDIT means the records and recomputation agree. The actual AI useful-work gate failed: 18 versus 18 completed comparisons and 12 versus 12 zero-comparison requests.',
    'All 16 full fallback rankings and all 14 structurally matching-progress TopN outputs were independently compared from raw records. Different-progress pair outputs are not declared equivalent.',
    'The original source-bound checker asserted native legality, complete caller preservation and descriptor/reference preservation. The audit verifies their records and hashes, not those game operations again.',
    'Cumulative completed comparisons are distinct from latest published coverage; horizons, anchors, complete phases and fallback-only requests are reported separately. No win-rate or strength conclusion is established.',
    'All recorded requests fit the frozen response envelope, but this finite Node sample is not universal latency, browser/UI end-to-end evidence, or proof of reduced thinking time.',
    'Receipt durable-write completion has a same-parent bound disk observation. Final parent closure and outer tool-shell elapsed are explicitly attributed root-tool transcript values, not a second independent logger.',
    'This failed finite attempt is closed. No replay, extra request, altered threshold, product integration, training or long-job recovery admission follows.'
  ], productionAdmitted: false, strengthVerified: false, browserLatencyVerified: false, longJobAdmitted: false };
const serialized = JSON.stringify(audit, null, 2) + '\n';
if (args[0] === '--check') assert.equal(read(output).toString('utf8'), serialized); else writeFileSync(output, serialized, { flag: 'wx' });
console.log(JSON.stringify({ status: audit.status, screenStatus, output, bytes: Buffer.byteLength(serialized), sha256: sha(serialized), gatePassed,
  counts: audit.counts, overall, perHorizon, lifecycle: audit.lifecycle }));
