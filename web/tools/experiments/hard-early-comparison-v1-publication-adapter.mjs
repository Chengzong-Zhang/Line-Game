// PREPARATION ONLY. Importing this module does not transform sources or run cases.
// Synthetic scoring is deliberately separate from the native single-root hook.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { buildHardEarlyComparisonV1Sources } from './hard-early-comparison-v1-candidate.mjs';

export const PUBLICATION_ADAPTER_BINDING = Object.freeze({
  candidateSha256: 'fdc0f1cef15ea72d75cb0452b51bce16e0515706d46ba5bc85d41a708caf6e33',
  casesSha256: '6acaa10feed9dadc2725cb5f54705f2656746848f975603bb894533eac71435b',
  caseCount: 46,
  syntheticEvidence: 'actual-candidate-control-flow-with-mocked-engine-and-leaf-values',
  nativeEvidence: 'controlled-single-root-with-native-apply-leaf-and-proof-predicate',
  uncoveredValidationGuards: Object.freeze(['nonfinite-or-out-of-range-leaf-values',
    'noninteger-negative-or-out-of-range-native-areas']),
});

const hash = text => createHash('sha256').update(text, 'utf8').digest('hex');
const copy = value => structuredClone(value);
const pointKey = point => point === null ? 'PASS' : point.join(',');
const normalized = (source, text) => text.replace(/\r?\n/g, source.includes('\r\n') ? '\r\n' : '\n');

function patch(source, before, after, id, anchors, count = 1) {
  before = normalized(source, before); after = normalized(source, after);
  const pieces = source.split(before);
  assert.equal(pieces.length - 1, count, 'Instrumentation anchor mismatch: ' + id);
  anchors.push({ id, count, beforeSha256: hash(before), afterSha256: hash(after), before });
  return pieces.join(after);
}

function expandCases(document) {
  function resolve(value, active = new Set()) {
    if (Array.isArray(value)) return value.map(item => resolve(item, active));
    if (!value || typeof value !== 'object') return value;
    if ('$ref' in value) {
      assert.deepEqual(Object.keys(value), ['$ref']);
      const ref = value.$ref;
      assert.ok(ref.startsWith('#/shared/') && !active.has(ref), 'Invalid/cyclic case reference');
      let target = document;
      for (const part of ref.slice(2).split('/')) {
        assert.ok(Object.hasOwn(target, part), 'Missing case reference: ' + ref);
        target = target[part];
      }
      return resolve(target, new Set([...active, ref]));
    }
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolve(item, active)]));
  }
  assert.equal(document.caseCount, PUBLICATION_ADAPTER_BINDING.caseCount);
  assert.equal(document.cases.length, document.caseCount);
  assert.equal(new Set(document.cases.map(item => item.id)).size, document.caseCount);
  return document.cases.map(item => resolve({
    id: item.id, purpose: item.purpose,
    input: { initial: { ...document.defaults.initial, ...item.input.initial },
      events: item.input.events.map(event => ({ ...document.defaults.events[event.op], ...event })) },
    expect: { ...document.defaults.expect, ...item.expect },
  }));
}

/** Future preparation entry. Caller supplies exact source text and separately
 * writes/imports returned modules under its manifest and execution envelope.
 * The frozen transformer is invoked only when this function is explicitly run.
 */
export function prepareHardEarlyPublicationAdapter({ candidateTransformSource, runtimeSource, rolloutSource, casesSource }) {
  assert.equal(hash(candidateTransformSource), PUBLICATION_ADAPTER_BINDING.candidateSha256);
  assert.equal(hash(casesSource), PUBLICATION_ADAPTER_BINDING.casesSha256);
  const built = buildHardEarlyComparisonV1Sources({ runtimeSource, rolloutSource });
  const document = JSON.parse(casesSource), cases = expandCases(document);
  const syntheticAnchors = [], nativeAnchors = [];
  const edit = (before, after, id) => {
    synthetic = patch(synthetic, before, after, id, syntheticAnchors);
  };
  let synthetic = built.rolloutSource;
  // Dependencies are injected into a wrapper, not replaced publication logic.
  edit('import { evaluateNonterminalTeacher } from "./MultiplayerHardValue.js?v=20261023-hard2";', '', 'import-value');
  edit('import { GameEngine } from "./GameEngine.js";', '', 'import-engine');
  edit('import { saveState, restoreState } from "./AIEngine.js";', '', 'import-state');
  edit('import { isolatedSearchEngine, multiplayerMetrics, visitPolicyCandidates } from "./MultiplayerSearch.js";', '', 'import-search');
  edit('export class MultiplayerRolloutAI {', 'class MultiplayerRolloutAI {', 'class-wrapper');
  edit('    const check = () => {',
    '    const check = (checkpoint = null, details = null) => {\n      if (checkpoint) this.__control.checkpoint(checkpoint, details, DEADLINE);', 'private-sentinel-check');
  edit('        check();\n      }\n      const roots = completeLinearRanking',
    '        check("root-preparation");\n      }\n      const roots = completeLinearRanking', 'root-preparation-check');
  edit('        if (!ensureOne || candidates.length) check();',
    '        if (!ensureOne || candidates.length) check("policy.beforeCandidate");', 'policy-candidate-check');
  edit('if ((++probes & 63) === 0) check();',
    'if ((++probes & 63) === 0) check("canonical-score.periodic-probe");', 'canonical-periodic-check');
  edit('        check(); stats.canonicalScoreCalls++;\n        GameEngine.prototype._updateTerritories.call(engine);\n        check();',
    '        check("canonical-score.entry"); stats.canonicalScoreCalls++;\n        this.__control.checkpoint("canonical-score.body", null, DEADLINE);\n        GameEngine.prototype._updateTerritories.call(engine);\n        check("canonical-score.postcheck");', 'canonical-body-and-checks');
  edit('        check();\n        const metrics = multiplayerMetrics(engine);\n        check();',
    '        check("leaf.entry");\n        const metrics = multiplayerMetrics(engine);\n        check("leaf.metrics-postcheck");', 'leaf-metrics-checks');
  edit('        check();\n        stats.evaluatedLeaves++; stats.heuristicLeaves++;',
    '        check("leaf.heuristic-postcheck");\n        stats.evaluatedLeaves++; stats.heuristicLeaves++;', 'leaf-heuristic-check');
  edit('        check(); restoreState(engine, root);\n        if (!apply(move.point).success)',
    '        this.__control.beginResponse(move, plies, responseIndex);\n        check("evaluateResponse.entry"); restoreState(engine, root);\n        this.__control.checkpoint("native-root-apply", null, DEADLINE);\n        if (!apply(move.point).success)', 'response-entry-root-apply');
  edit('          check();\n          const policy = engine.currentPlayer === player',
    '          check("reply.entry", { ply });\n          const policy = engine.currentPlayer === player', 'continuation-entry');
  edit('        const result = leaf();',
    '        const computedLeaf = leaf();\n        const result = this.__control.controlledLeaf(computedLeaf);', 'controlled-leaf-result');
  edit('        if (this.publishCompletedComparisons) check();',
    '        if (this.publishCompletedComparisons) check("evaluateResponse.postcheck");', 'response-postcheck');
  edit('          stats.workingStage = { horizon: plies, responsePrefix: count };',
    '          stats.workingStage = { horizon: plies, responsePrefix: count };\n          this.__control.beginStage(stats.workingStage, entryRoot);', 'actual-stage-entry');
  edit('            const cached = results.get(key(move.point));',
    '            const cached = results.get(key(move.point));\n            this.__control.beginRoot(move, key(move.point) === entryKey ? "anchor" : "challenger", cached);', 'actual-evaluate-entry');
  edit('            check();\n            const result = scoredMove(move, total, count);',
    '            check("evaluate.postcheck");\n            const result = scoredMove(move, total, count);', 'aggregate-postcheck');
  edit('          recordPhase(phase, workingRanking, entry);',
    '          recordPhase(phase, workingRanking, entry);\n          this.__control.completeStage(phase, stats);', 'actual-stage-completion');
  synthetic = 'export function createSyntheticRolloutClass(dependencies) {\n'
    + 'const { evaluateNonterminalTeacher, GameEngine, saveState, restoreState, isolatedSearchEngine, multiplayerMetrics, visitPolicyCandidates } = dependencies;\n'
    + synthetic + '\nreturn MultiplayerRolloutAI;\n}\n';

  let native = built.rolloutSource;
  const nativeEdit = (before, after, id) => { native = patch(native, before, after, id, nativeAnchors); };
  nativeEdit('      const roots = completeLinearRanking',
    '      const roots = this.__nativeRootList ? this.__nativeRootList.map(move => ({ ...move, point: move.point === null ? null : [...move.point] })) : completeLinearRanking', 'native-single-root-list');
  nativeEdit('      if (this.allowPass || !roots.length) roots.push({ point: null, baseScore: -Infinity });',
    '      if (!this.__nativeRootList && (this.allowPass || !roots.length)) roots.push({ point: null, baseScore: -Infinity });', 'native-single-root-no-extra-pass');
  nativeEdit('    if (source.gameOver || topN <= 0) return [];',
    '    this.__nativeTrace?.push({ checkpoint: "getTopMoves.entry" });\n    if (source.gameOver || topN <= 0) return [];', 'native-entry-witness');
  nativeEdit('        const rootTerminal = engine.gameOver;',
    '        const rootTerminal = engine.gameOver;\n        this.__nativeTrace?.push({ checkpoint: "native-root-applied", rootTerminal, point: move.point, plies, responseIndex });', 'native-apply-witness');
  nativeEdit('        GameEngine.prototype._updateTerritories.call(engine);',
    '        GameEngine.prototype._updateTerritories.call(engine);\n        this.__nativeTrace?.push({ checkpoint: "native-canonical-score-returned" });', 'native-score-witness');
  nativeEdit('        const result = leaf();',
    '        const result = leaf();\n        this.__nativeTrace?.push({ checkpoint: "native-leaf-returned", ...result, plies, responseIndex });', 'native-leaf-witness');
  nativeEdit('        if (this.publishCompletedComparisons) check();',
    '        if (this.publishCompletedComparisons) check();\n        this.__nativeTrace?.push({ checkpoint: "evaluateResponse.postcheck-passed", plies, responseIndex });', 'native-response-postcheck-witness');
  nativeEdit('            check();\n            const result = scoredMove(move, total, count);',
    '            check();\n            this.__nativeTrace?.push({ checkpoint: "evaluate.postcheck-passed", plies, count });\n            const result = scoredMove(move, total, count);', 'native-aggregate-postcheck-witness');
  return { syntheticModuleSource: synthetic, nativeRootModuleSource: native, document, cases,
    instrumentation: { candidateOutputSha256: built.transformation.outputSha256,
      syntheticSha256: hash(synthetic), nativeRootSha256: hash(native), syntheticAnchors, nativeAnchors,
      preserved: ['rank', 'publish', 'proof-priority-guard', 'horizon-and-prefix-loops', 'response-cache',
        'proof-predicate', 'comparison-counting', 'DEADLINE-identity-catch', 'packet-return'],
      syntheticOnly: ['engine', 'policy-enumeration', 'heuristic-metrics', 'leaf-values', 'injected-faults'],
      nativeOnlyModification: 'single-root-list/fallback and observation-only trace; no apply/leaf replacement',
      uncoveredValidationGuards: [...PUBLICATION_ADAPTER_BINDING.uncoveredValidationGuards],
      limitations: ['Injected Error cases exercise propagation, not intrinsic invalid-score rejection.',
        'Seed replay occurs inside one synthetic correctness case; it is not external prewarming or a performance run.'] } };
}

function rootTools(document, initial) {
  const byPoint = new Map(initial.rootKeys.map(root => [pointKey(document.rootDictionary[root].point), root]));
  const identify = point => {
    const root = byPoint.get(pointKey(point)); assert.ok(root, 'Unknown actual root'); return root;
  };
  const specification = root => {
    const spec = document.rootDictionary[root]; assert.ok(spec, 'Unknown dictionary root');
    const baseScore = spec.baseScore === '-Infinity' ? -Infinity : spec.baseScore;
    assert.ok(Number.isFinite(baseScore) || (root === 'PASS' && baseScore === -Infinity));
    return { point: copy(spec.point), baseScore, prior: spec.prior };
  };
  return { identify, specification };
}

function projectPacket(packet, initial, identify) {
  if (!packet) return null;
  assert.ok(packet.ranked.length > 0);
  const selectedRoot = identify(packet.selectedAction.point);
  assert.equal(selectedRoot, identify(packet.ranked[0].point));
  assert.equal(packet.selectedAction.type, packet.selectedAction.point === null ? 'pass' : 'move');
  const covered = packet.coveredRoots.map(identify);
  assert.equal(new Set(covered).size, covered.length, 'Duplicate packet coverage');
  assert.deepEqual([...covered].sort(), packet.ranked.map(move => identify(move.point)).sort());
  return { stage: copy(packet.stage), publicationKind: packet.publicationKind, selectedRoot,
    ranked: packet.ranked.map(move => ({ root: identify(move.point), score: move.score, margin: move.margin,
      immediateTerminalWin: move.immediateTerminalWin === true })),
    coveredRoots: initial.rootKeys.filter(root => covered.includes(root)), evaluatedRoots: packet.evaluatedRoots,
    completedComparisons: packet.completedComparisons, rootCount: packet.rootCount,
    fullRootCoverage: packet.fullRootCoverage, immediateTerminalWin: packet.immediateTerminalWin };
}

// Seed packets are NEVER assigned to candidate variables. Replay the specified
// preceding phases inside the SAME synthetic correctness case, then assert its
// supplied boundary. This is not external prewarming or a performance run.
function seedPrelude(initial) {
  const seed = initial.seed;
  if (!seed) return [];
  assert.equal(seed.origin, 'validated-same-request-prior-stage-boundary');
  assert.equal(seed.requestId, initial.requestId); assert.equal(seed.sourceIdentity, initial.sourceIdentity);
  const packet = seed.publishedPacket;
  assert.equal(packet.fullRootCoverage, true);
  assert.equal(packet.selectedRoot, initial.fallbackRoots[0], 'Unsupported seed anchor');
  const events = [];
  for (const horizon of initial.horizons) {
    if (horizon > packet.stage.horizon) break;
    const limit = horizon === packet.stage.horizon ? packet.stage.responsePrefix : initial.responsePolicyCount;
    for (let prefix = 1; prefix <= limit; prefix++) {
      events.push({ op: 'begin-stage', stage: { horizon, responsePrefix: prefix }, seedReplay: true });
      for (const [index, root] of initial.rootKeys.entries()) {
        const row = packet.ranked.find(move => move.root === root); assert.ok(row);
        const response = { value: row.score, margin: row.margin, terminal: row.immediateTerminalWin,
          rootTerminal: row.immediateTerminalWin, nativeScoreComplete: row.immediateTerminalWin,
          rulesVersion: initial.rulesVersion, remainingPlayers: 3, responsePostcheck: 'pass' };
        events.push({ op: 'evaluate-root', root, role: index === 0 ? 'anchor' : 'challenger',
          responses: Array.from({ length: prefix }, () => copy(response)), evaluatePostcheck: 'pass', seedReplay: true });
      }
      events.push({ op: 'complete-stage', seedReplay: true,
        seedBoundary: horizon === packet.stage.horizon && prefix === packet.stage.responsePrefix });
    }
  }
  return events;
}

function createEventControl(testCase, document) {
  const initial = testCase.input.initial, roots = rootTools(document, initial);
  const events = [...seedPrelude(initial), ...copy(testCase.input.events)];
  let cursor = 0, stage = null, active = null, response = null, responseIndex = null, replyPly = null;
  let applyCalls = 0, identity = 0, faultHit = false;
  const responseInputs = new Map(), checkpoints = [];
  const take = op => { const event = events[cursor++]; assert.equal(event?.op, op, testCase.id + ' event order'); return event; };
  const control = {
    roots, initial, checkpoints,
    get response() { return response; },
    get identity() { return identity; },
    get isContinuation() { return Boolean(active) && applyCalls > 0; },
    beginStage(actual, entry) {
      const event = take('begin-stage'); assert.deepEqual(actual, event.stage);
      stage = copy(actual); active = null; response = null;
      checkpoints.push({ checkpoint: 'actual-stage-entry', stage, anchor: roots.identify(entry.point), seedReplay: !!event.seedReplay });
    },
    beginRoot(move, role, cached) {
      active = events[cursor++]; assert.ok(active && ['evaluate-root', 'deadline'].includes(active.op));
      assert.equal(roots.identify(move.point), active.root); responseIndex = null; replyPly = null;
      if (active.op === 'deadline') return;
      assert.equal(role, active.role); assert.equal(active.evaluatePostcheck, 'pass');
      assert.equal(active.responses.length, stage.responsePrefix);
      assert.ok(Array.isArray(cached) && cached.length < stage.responsePrefix);
      for (let index = 0; index < cached.length; index++) {
        const id = stage.horizon + ':' + active.root + ':' + index;
        assert.deepEqual(responseInputs.get(id), active.responses[index], 'Cached response input mismatch');
        assert.equal(cached[index].value, active.responses[index].value);
        assert.equal(cached[index].margin, active.responses[index].margin);
        assert.equal(cached[index].terminal, active.responses[index].terminal);
      }
    },
    beginResponse(move, horizon, index) {
      assert.equal(horizon, stage.horizon); assert.equal(roots.identify(move.point), active.root);
      responseIndex = index; replyPly = null; applyCalls = 0; identity++;
      response = active.op === 'deadline' ? null : active.responses[index];
      if (response) {
        assert.equal(response.rulesVersion, initial.rulesVersion);
        assert.equal(response.responsePostcheck, 'pass');
        assert.ok(Number.isFinite(response.value) && Number.isFinite(response.margin));
      }
    },
    checkpoint(at, details, deadline) {
      if (at === 'reply.entry') replyPly = details.ply;
      const checkpointResponseIndex = at === 'evaluate.postcheck' ? null : responseIndex;
      checkpoints.push({ checkpoint: at, stage: copy(stage), root: active?.root ?? null,
        responseIndex: checkpointResponseIndex, replyPly });
      if (at === 'root-preparation' && events[cursor]?.op === 'deadline') {
        const event = take('deadline'); assert.equal(event.at, at); assert.equal(event.root, null);
        faultHit = true; throw deadline;
      }
      const fault = active?.op === 'deadline' ? { type: 'DEADLINE', at: active.at } : active?.fault;
      if (fault && fault.at === at && (!Object.hasOwn(fault, 'responseIndex') || fault.responseIndex === checkpointResponseIndex)
        && (fault.replyPly == null || fault.replyPly === replyPly)) {
        faultHit = true;
        if (fault.type === 'DEADLINE') throw deadline;
        assert.equal(fault.type, 'Error'); throw new Error(fault.message);
      }
      if (at === 'evaluateResponse.postcheck') {
        assert.ok(response);
        responseInputs.set(stage.horizon + ':' + active.root + ':' + responseIndex, copy(response));
      }
      if (at === 'evaluate.postcheck') {
        assert.equal(active.op, 'evaluate-root'); assert.ok(!active.fault, 'Expected fault was not reached');
        active = null; response = null; responseIndex = null;
      }
    },
    apply(engine) {
      assert.ok(response, 'Apply without controlled response');
      if (applyCalls++ === 0) engine.gameOver = response.rootTerminal;
      else engine.gameOver = response.terminal || active?.fault?.at?.startsWith('canonical-score.');
      return { success: true };
    },
    controlledLeaf(computed) {
      assert.ok(computed && response);
      // Native loops/checks have run, but these values are deliberately mocked.
      // Inconsistent negative-test values must never be called native evidence.
      if (response.terminal) assert.equal(response.nativeScoreComplete, true);
      return { value: response.value, margin: response.margin, terminal: response.terminal };
    },
    completeStage(phase, stats) {
      assert.equal(active, null);
      const event = take('complete-stage'); assert.equal(phase.completed, true);
      assert.equal(phase.evaluatedRoots, initial.rootKeys.length);
      if (event.seedBoundary) {
        assert.deepEqual(projectPacket(stats.publishedPacket, initial, roots.identify), initial.seed.publishedPacket);
        assert.deepEqual(stats.comparisonCounts, initial.seed.comparisonCounts);
        checkpoints.push({ checkpoint: 'actual-seed-boundary-verified', stage: copy(stage) });
      }
    },
    assertFinished() {
      if (!faultHit) take('finish-request');
      assert.equal(cursor, events.length, 'Unconsumed intended events');
      assert.equal(faultHit, testCase.input.events.some(event => event.op === 'deadline' || event.fault != null));
    },
  };
  return control;
}

function syntheticDependencies(control) {
  const players = ['actor', 'other-1', 'other-2'];
  const engine = {
    rulesVersion: control.initial.rulesVersion, currentPlayer: players[0], gameOver: false,
    activePlayers: players, resignedPlayers: new Set(), validPositions: Array.from({ length: 10 }, (_, i) => [i, 0]),
    cachedTerritories: {}, _keyToIdx: new Map(),
    _getPlayerNodes: () => [], _getStateHashOrder: () => [], _evaluateMove: () => ({ legal: true }),
    getLegalMoves: () => [], _computeStateHash: () => 'synthetic-response-' + control.identity,
    _getRemainingPlayers: () => players.slice(0, control.response?.remainingPlayers ?? 3),
    playMove() { return control.apply(this); }, skipTurn() { return control.apply(this); },
  };
  class SyntheticEngine {
    _updateTerritories() {
      // Exercise the actual canonical periodic-check wrapper, not geometry.
      for (let index = 0; index < 64; index++) this._keyToIdx.get(index);
      this.cachedTerritories = Object.fromEntries(players.map((player, index) => [player, { area: 5 - index }]));
    }
  }
  return { engine, dependencies: {
    GameEngine: SyntheticEngine,
    saveState: value => ({ gameOver: value.gameOver, currentPlayer: value.currentPlayer }),
    restoreState: (value, state) => Object.assign(value, state),
    isolatedSearchEngine: () => engine,
    multiplayerMetrics: () => ({}),
    evaluateNonterminalTeacher: () => ({ heuristicValue: .5, heuristicMargin: .1 }),
    visitPolicyCandidates(_engine, _actor, visit, options) {
      const choices = control.isContinuation ? [{ point: [2, 2], baseScore: 1 }]
        : control.initial.rootKeys.filter(root => root !== 'PASS').map(control.roots.specification);
      for (const choice of choices) { options.beforeCandidate(); visit({ point: choice.point, features: [choice.baseScore] }); }
    },
  } };
}

/** Requires the imported factory from prepare's syntheticModuleSource.
 * Assertions concern actual candidate packets/errors, not a second reducer.
 * The caller must supply a whole-suite deadline/recording boundary separately.
 */
export function runHardEarlyPublicationCase({ createSyntheticRolloutClass, document, testCase }) {
  const control = createEventControl(testCase, document), initial = testCase.input.initial;
  const { engine, dependencies } = syntheticDependencies(control);
  const Candidate = createSyntheticRolloutClass(dependencies);
  const policy = { score: features => features[0] };
  const fallback = initial.fallbackRoots.map(root => ({ ...control.roots.specification(root),
    type: root === 'PASS' ? 'pass' : 'move', score: 0 }));
  const ai = new Candidate({ basePolicy: policy, responsePolicies: Array(initial.responsePolicyCount).fill(policy),
    fallbackPolicy: { getTopMoves: () => copy(fallback) }, rolloutPlies: initial.horizons,
    minimumImprovement: initial.minimumImprovement, publishCompletedComparisons: true,
    traceComparisons: true, timeMs: 650 });
  ai.__control = control;
  if (initial.previousRequestLastSearch) ai.lastSearch = copy(initial.previousRequestLastSearch);
  let moves = null, error = null;
  try { moves = ai.getTopMoves(engine, engine.currentPlayer, initial.topN); } catch (caught) { error = caught; }
  control.assertFinished();
  const stats = ai.lastSearch;
  const actual = { outcome: error ? 'throw' : 'return',
    publishedPacket: projectPacket(stats.publishedPacket, initial, control.roots.identify),
    publishedStage: copy(stats.publishedStage), publicationKind: stats.publicationKind,
    comparisonCounts: copy(stats.comparisonCounts), completedRootComparisons: stats.completedRootComparisons,
    workingStage: copy(stats.workingStage), partialPhasePublished: stats.partialPhasePublished, timedOut: stats.timedOut,
    returnedRoots: moves === null ? null : moves.map(move => control.roots.identify(move.point)),
    ...(error ? { error: { type: error.name, message: error.message } } : {}) };
  assert.deepEqual(actual, testCase.expect, testCase.id + ': actual candidate publication differs from frozen table');
  assert.equal(stats.completedRootComparisons, stats.comparisonCounts.C0 + stats.comparisonCounts.C12 + stats.comparisonCounts.C24);
  if (stats.publishedPacket) assert.deepEqual(stats.publishedCoverage, {
    evaluatedRoots: stats.publishedPacket.evaluatedRoots, rootCount: stats.publishedPacket.rootCount,
    completedComparisons: stats.publishedPacket.completedComparisons, fullRootCoverage: stats.publishedPacket.fullRootCoverage,
  });
  return { caseId: testCase.id, evidenceKind: PUBLICATION_ADAPTER_BINDING.syntheticEvidence,
    actualCandidateControlFlow: true, nativeScoreMocked: true, actual, checkpoints: control.checkpoints,
    actualPacket: copy(stats.publishedPacket), actualPhases: copy(stats.anytimePhases) };
}

/** Future callback for rule-checker: inject exactly one root, retaining native
 * apply, canonical score, leaf and both postchecks. This is no tactical-choice
 * or performance test. Caller independently verifies source-state preservation.
 */
export function createNativeRootChecker({ MultiplayerRolloutAI, basePolicy }) {
  return ({ engine, rootAction, caseId }) => {
    assert.ok(rootAction && ['PASS', 'MOVE'].includes(rootAction.kind));
    assert.equal(rootAction.player, engine.currentPlayer);
    if (rootAction.kind === 'MOVE') assert.ok(Array.isArray(rootAction.point) && rootAction.point.length === 2);
    const point = rootAction?.point ?? null;
    assert.equal(point === null, rootAction.kind === 'PASS');
    const ai = new MultiplayerRolloutAI({ basePolicy, responsePolicies: [basePolicy],
      fallbackMove: { type: point === null ? 'pass' : 'move', point: copy(point), score: 0 },
      rolloutPlies: [0, 12, 24], publishCompletedComparisons: true, timeMs: 650 });
    ai.__nativeRootList = [{ point: copy(point), baseScore: 0 }];
    ai.__nativeTrace = [];
    const moves = ai.getTopMoves(engine, engine.currentPlayer, 5), stats = ai.lastSearch;
    const packet = stats.publishedPacket;
    assert.ok(packet && moves.length === 1, caseId + ': native root did not complete publication');
    assert.equal(stats.completedRootComparisons, 0);
    assert.equal(packet.completedComparisons, 0);
    assert.equal(packet.rootCount, 1);
    assert.deepEqual(moves[0].point, point);
    const trace = ai.__nativeTrace;
    assert.ok(trace.some(event => event.checkpoint === 'getTopMoves.entry'));
    assert.ok(trace.some(event => event.checkpoint === 'native-canonical-score-returned'));
    assert.ok(trace.some(event => event.checkpoint === 'evaluateResponse.postcheck-passed'
      && event.plies === 0 && event.responseIndex === 0), 'h0 response postcheck did not finish');
    assert.ok(trace.some(event => event.checkpoint === 'evaluate.postcheck-passed'
      && event.plies === 0 && event.count === 1), 'h0 aggregate postcheck did not finish');
    const applied = trace.find(event => event.checkpoint === 'native-root-applied' && event.plies === 0);
    const h0Leaf = trace.find(event => event.checkpoint === 'native-leaf-returned' && event.plies === 0);
    assert.ok(h0Leaf, 'h0 native leaf did not finish');
    return { caseId, evidenceKind: PUBLICATION_ADAPTER_BINDING.nativeEvidence,
      actualCandidateControlFlow: true, nativeLeafExecuted: true,
      nativeScoreMocked: false, rootActionImmediatelyTerminal: applied?.rootTerminal === true,
      value: packet.ranked[0].score, margin: packet.ranked[0].margin,
      immediateTerminalWin: packet.ranked[0].immediateTerminalWin === true,
      zeroComparisons: true, timedOut: stats.timedOut, publishedStage: copy(stats.publishedStage),
      h0Leaf: copy(h0Leaf), completedPhases: copy(stats.completedPhases),
      allConfiguredPhasesCompleted: stats.completedPhases.length === 3,
      actualPacket: copy(packet), checkpoints: copy(trace), lastSearch: copy(stats) };
  };
}
