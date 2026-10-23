// PREPARED_NOT_EXECUTED. No top-level transformation, game import, or case run.
// Deliberately bad mock values must reach the unchanged candidate guards.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { prepareHardEarlyPublicationAdapter } from './hard-early-comparison-v1-publication-adapter.mjs';

export const NUMERIC_ADAPTER_BINDING = Object.freeze({
  candidateSha256: 'fdc0f1cef15ea72d75cb0452b51bce16e0515706d46ba5bc85d41a708caf6e33',
  publicationAdapterSha256: '2b621e8583c7d5601ccdc5b2a7ba842c4c96b520f1fc22c7a070453f3d7adee0',
  publicationCasesSha256: '6acaa10feed9dadc2725cb5f54705f2656746848f975603bb894533eac71435b',
  numericCasesSha256: 'da58112497f6cc70c937c041f7220b8342b063967e3673c845e5e91523a0c110',
  caseCount: 18,
  evidenceKind: 'unchanged-candidate-numeric-guards-with-controlled-mock-values',
});

const hash = text => createHash('sha256').update(text, 'utf8').digest('hex');
const copy = value => structuredClone(value);
const key = point => point === null ? 'PASS' : point.join(',');

function decode(value) {
  if (Array.isArray(value)) return value.map(decode);
  if (!value || typeof value !== 'object') return value;
  if ('$number' in value) {
    assert.deepEqual(Object.keys(value), ['$number']);
    const special = { NaN, '+Infinity': Infinity, '-Infinity': -Infinity };
    assert.ok(Object.hasOwn(special, value.$number), 'Unknown numeric encoding');
    return special[value.$number];
  }
  return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, decode(item)]));
}

function encode(value) {
  if (typeof value === 'number' && !Number.isFinite(value))
    return { $number: Number.isNaN(value) ? 'NaN' : value > 0 ? '+Infinity' : '-Infinity' };
  if (Array.isArray(value)) return value.map(encode);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, encode(item)]));
}

// Each text is copied verbatim from the frozen candidate transformation. The
// complete validation statement stays unchanged between the observation hooks.
const LEAF_GUARD = `        if (!Number.isFinite(result.value) || result.value < 0 || result.value > 1
          || !Number.isFinite(result.margin) || typeof result.terminal !== "boolean")
          throw new Error("Invalid rollout leaf score");`;
const AREA_GUARD = `      for (const area of Object.values(areas)) {
        if (!Number.isInteger(area) || area < 0 || area > engine.validPositions.length)
          throw new Error("Invalid native terminal area");
      }`;

function observeGuard(source, guard, before, after, id, anchors) {
  const lineEnding = source.includes('\r\n') ? '\r\n' : '\n';
  const normalize = text => text.replace(/\r?\n/g, lineEnding);
  guard = normalize(guard);
  assert.equal(source.split(guard).length - 1, 1, 'Numeric guard anchor mismatch: ' + id);
  const replacement = normalize(before) + lineEnding + guard + lineEnding + normalize(after);
  anchors.push({ id, originalGuardSha256: hash(guard), replacementSha256: hash(replacement),
    originalGuard: guard, guardStatementsChanged: false });
  return source.replace(guard, replacement);
}

/** Future-only preparation. It uses the frozen publication adapter's pure text
 * builder, then adds observation hooks around two exact original guards. The
 * caller must separately write/import the result under an admitted manifest.
 */
export function prepareHardEarlyNumericAdapter({ publicationAdapterSource, candidateTransformSource,
  runtimeSource, rolloutSource, publicationCasesSource, numericCasesSource }) {
  assert.equal(hash(publicationAdapterSource), NUMERIC_ADAPTER_BINDING.publicationAdapterSha256);
  assert.equal(hash(candidateTransformSource), NUMERIC_ADAPTER_BINDING.candidateSha256);
  assert.equal(hash(publicationCasesSource), NUMERIC_ADAPTER_BINDING.publicationCasesSha256);
  assert.equal(hash(numericCasesSource), NUMERIC_ADAPTER_BINDING.numericCasesSha256);
  const document = JSON.parse(numericCasesSource);
  assert.equal(document.caseCount, NUMERIC_ADAPTER_BINDING.caseCount);
  assert.equal(document.cases.length, document.caseCount);
  assert.equal(new Set(document.cases.map(item => item.id)).size, document.caseCount);
  assert.deepEqual(document.binding, {
    candidateSha256: NUMERIC_ADAPTER_BINDING.candidateSha256,
    publicationAdapterSha256: NUMERIC_ADAPTER_BINDING.publicationAdapterSha256,
    publicationCasesSha256: NUMERIC_ADAPTER_BINDING.publicationCasesSha256,
  });
  const prepared = prepareHardEarlyPublicationAdapter({ candidateTransformSource, runtimeSource, rolloutSource,
    casesSource: publicationCasesSource });
  const guardAnchors = [];
  let moduleSource = observeGuard(prepared.syntheticModuleSource, LEAF_GUARD,
    '        this.__numericObserve("leaf.before", result);',
    '        this.__numericObserve("leaf.after", result);', 'unchanged-leaf-score-guard', guardAnchors);
  moduleSource = observeGuard(moduleSource, AREA_GUARD,
    '      this.__numericObserve("native-area.before", areas);',
    '      this.__numericObserve("native-area.after", areas);', 'unchanged-native-area-guard', guardAnchors);
  return { moduleSource, document, cases: document.cases.map(copy), instrumentation: {
    evidenceKind: NUMERIC_ADAPTER_BINDING.evidenceKind,
    originalSyntheticSourceSha256: prepared.instrumentation.syntheticSha256,
    numericModuleSha256: hash(moduleSource), guardAnchors,
    inheritedInstrumentation: prepared.instrumentation,
    sourceOfBadLeaf: 'controlledLeaf return value; no guard-error injection',
    sourceOfBadAreas: 'mock _updateTerritories cachedTerritories areas; no guard-error injection',
    nativeScoreMocked: true, gameGeometryEvidence: false, performanceEvidence: false,
    limits: ['Exactly the 18 frozen numeric cases; terminal nonboolean is represented by one string case.',
      'Corrupted area cases target the actor entry on a synthetic N=10 board.',
      'No seeded prior publication, real native geometry, or malformed input outside these numeric guards is covered.',
      'The old 46-case adapter remains unchanged; its recorded missing coverage remains historical.'],
  } };
}

function createControlledRequest(document, testCase) {
  const spec = document.request, input = decode(testCase);
  assert.deepEqual(spec.rootKeys, ['A', 'PASS']);
  assert.deepEqual(spec.activePlayers, ['actor', 'other-1', 'other-2']);
  assert.deepEqual(spec.rolloutPlies, [0, 12, 24]);
  assert.equal(spec.timeMs, 650); assert.equal(spec.responsePolicyCount, 1);
  assert.equal(spec.boardPointCount, 10);
  assert.ok(['leaf-result', 'native-area-result'].includes(input.mode));
  const identify = point => {
    const found = spec.rootKeys.find(root => key(spec.rootDictionary[root].point) === key(point));
    assert.ok(found, 'Unexpected numeric-case root'); return found;
  };
  const state = { currentRoot: null, stageStarted: false, applyCalls: 0, controlledLeafCalls: 0,
    areaWriteCalls: 0, intentionalDeadline: false, guards: [], checkpoints: [], computedLeaf: null };
  const control = {
    beginStage(stage, root) {
      assert.equal(state.stageStarted, false, 'Numeric case unexpectedly entered another stage');
      assert.deepEqual(stage, { horizon: 0, responsePrefix: 1 }); assert.equal(identify(root.point), 'A');
      state.stageStarted = true;
    },
    beginRoot(move, role, cached) {
      state.currentRoot = identify(move.point);
      assert.equal(role, state.currentRoot === 'A' ? 'anchor' : 'challenger');
      assert.equal(cached.length, 0);
    },
    beginResponse(move, horizon, responseIndex) {
      assert.equal(identify(move.point), state.currentRoot);
      assert.equal(horizon, 0); assert.equal(responseIndex, 0);
    },
    checkpoint(name, details, deadline) {
      state.checkpoints.push({ name, root: state.currentRoot, details: copy(details) });
      if (name === 'evaluateResponse.entry' && state.currentRoot === 'PASS') {
        state.intentionalDeadline = true;
        throw deadline;
      }
    },
    controlledLeaf(computed) {
      state.controlledLeafCalls++;
      state.computedLeaf = copy(computed);
      // Native-area mode keeps the result of the real candidate leaf arithmetic.
      // Leaf-result mode deliberately returns its bad value without validating it.
      return input.mode === 'leaf-result' ? copy(input.leaf) : computed;
    },
    completeStage() { assert.fail('Numeric case must stop before the PASS root completes'); },
  };
  const engine = {
    rulesVersion: spec.rulesVersion, currentPlayer: spec.player, gameOver: false,
    activePlayers: [...spec.activePlayers], resignedPlayers: new Set(),
    validPositions: Array.from({ length: spec.boardPointCount }, (_, index) => [index, 0]),
    cachedTerritories: {}, _keyToIdx: new Map(),
    _getPlayerNodes: () => [], _getStateHashOrder: () => [], _evaluateMove: () => ({ legal: true }),
    getLegalMoves: () => [], _getRemainingPlayers: () => [...spec.activePlayers],
    _computeStateHash: () => 'controlled-numeric-first-root',
    playMove() {
      assert.equal(state.currentRoot, 'A'); assert.equal(state.applyCalls++, 0);
      this.gameOver = input.mode === 'native-area-result'; return { success: true };
    },
    skipTurn() { assert.fail('PASS must be interrupted at the existing entry check'); },
  };
  class ControlledEngine {
    _updateTerritories() {
      assert.equal(input.mode, 'native-area-result'); state.areaWriteCalls++;
      // Exercise the existing canonical periodic check before supplying areas.
      for (let index = 0; index < 64; index++) this._keyToIdx.get(index);
      this.cachedTerritories = Object.fromEntries(spec.activePlayers.map(player => [player, { area: input.areas[player] }]));
    }
  }
  const dependencies = {
    GameEngine: ControlledEngine,
    saveState: value => ({ currentPlayer: value.currentPlayer, gameOver: value.gameOver }),
    restoreState: (value, saved) => Object.assign(value, saved),
    isolatedSearchEngine: () => engine, multiplayerMetrics: () => ({}),
    evaluateNonterminalTeacher: () => ({ heuristicValue: .5, heuristicMargin: .1 }),
    visitPolicyCandidates(_engine, _actor, visit, options) {
      assert.equal(state.currentRoot, null, 'No policy continuation is allowed at h0');
      options.beforeCandidate(); visit({ point: copy(spec.rootDictionary.A.point), features: [3] });
    },
  };
  const observe = (name, value) => {
    assert.ok(['leaf.before', 'leaf.after', 'native-area.before', 'native-area.after'].includes(name));
    state.guards.push({ name, value: encode(value) });
  };
  return { spec, input, state, identify, control, dependencies, observe,
    source: { rulesVersion: spec.rulesVersion, currentPlayer: spec.player, gameOver: false } };
}

function packetView(packet, identify) {
  if (!packet) return null;
  assert.equal(identify(packet.selectedAction.point), identify(packet.ranked[0].point));
  return { stage: copy(packet.stage), publicationKind: packet.publicationKind, reason: packet.reason,
    selectedRoot: identify(packet.selectedAction.point),
    ranked: packet.ranked.map(move => ({ root: identify(move.point), score: move.score,
      margin: move.margin, immediateTerminalWin: move.immediateTerminalWin === true })),
    coveredRoots: packet.coveredRoots.map(identify), evaluatedRoots: packet.evaluatedRoots,
    completedComparisons: packet.completedComparisons, rootCount: packet.rootCount,
    fullRootCoverage: packet.fullRootCoverage, immediateTerminalWin: packet.immediateTerminalWin };
}

/** Future-only one-case runner. createSyntheticRolloutClass must come from the
 * exact prepared numeric module, not the older unobserved synthetic source.
 * The caller supplies the whole-suite budget and durable result boundary.
 */
export function runHardEarlyNumericCase({ createSyntheticRolloutClass, document, testCase }) {
  assert.ok(document.cases.some(item => item.id === testCase.id));
  assert.deepEqual(testCase, document.cases.find(item => item.id === testCase.id));
  const request = createControlledRequest(document, testCase);
  const { spec, input, state, identify, control, dependencies, observe, source } = request;
  const Candidate = createSyntheticRolloutClass(dependencies), policy = { score: features => features[0] };
  const fallback = spec.fallbackRoots.map(root => ({ point: copy(spec.rootDictionary[root].point),
    type: root === 'PASS' ? 'pass' : 'move', score: 0 }));
  const ai = new Candidate({ basePolicy: policy, responsePolicies: [policy],
    fallbackPolicy: { getTopMoves: () => copy(fallback) }, rolloutPlies: [...spec.rolloutPlies],
    publishCompletedComparisons: true, minimumImprovement: spec.minimumImprovement, timeMs: spec.timeMs });
  ai.__control = control; ai.__numericObserve = observe;
  let moves = null, error = null;
  try { moves = ai.getTopMoves(source, source.currentPlayer, spec.topN); } catch (caught) { error = caught; }
  const stats = ai.lastSearch;
  const actual = {
    outcome: error ? 'throw' : 'return', error: error ? { type: error.name, message: error.message } : null,
    returnedRoots: moves === null ? null : moves.map(move => identify(move.point)),
    publishedPacket: packetView(stats.publishedPacket, identify), publicationKind: stats.publicationKind,
    publishedStage: copy(stats.publishedStage), comparisonCounts: copy(stats.comparisonCounts),
    completedRootComparisons: stats.completedRootComparisons, partialPhasePublished: stats.partialPhasePublished,
    timedOut: stats.timedOut, intentionalDeadline: state.intentionalDeadline,
    guardTrace: state.guards.map(item => item.name), controlledLeafCalls: state.controlledLeafCalls,
    areaWriteCalls: state.areaWriteCalls, canonicalScoreCalls: stats.canonicalScoreCalls,
    evaluatedLeaves: stats.evaluatedLeaves, heuristicLeaves: stats.heuristicLeaves, terminalLeaves: stats.terminalLeaves,
  };
  const expected = document.expectedProfiles[testCase.expectedProfile]; assert.ok(expected);
  assert.deepEqual(actual, expected, testCase.id + ': unchanged candidate numeric guard did not match its specification');
  const firstGuard = state.guards[0]; assert.ok(firstGuard);
  assert.deepEqual(firstGuard.value, input.mode === 'leaf-result' ? testCase.leaf : testCase.areas,
    'The intended bad/boundary value did not actually reach the candidate guard');
  assert.equal(state.applyCalls, 1);
  assert.equal(stats.completedRootComparisons, 0);
  if (testCase.expectedNativeLeaf) assert.deepEqual(state.computedLeaf, testCase.expectedNativeLeaf);
  if (expected.outcome === 'throw') {
    assert.equal(state.checkpoints.some(item => item.name === 'evaluateResponse.postcheck'), false,
      'Rejected numeric input reached the response postcheck');
    assert.equal(state.checkpoints.some(item => item.name === 'evaluate.postcheck'), false,
      'Rejected numeric input reached the aggregate postcheck');
  } else {
    assert.equal(state.checkpoints.filter(item => item.name === 'evaluateResponse.postcheck').length, 1);
    assert.equal(state.checkpoints.filter(item => item.name === 'evaluate.postcheck').length, 1);
  }
  return { caseId: testCase.id, evidenceKind: NUMERIC_ADAPTER_BINDING.evidenceKind,
    actualCandidateControlFlow: true, candidateGuardStatementsChanged: false,
    guardErrorManuallyInjected: false, nativeScoreMocked: true, realGameEngineImported: false,
    actual, guardObservations: copy(state.guards), checkpoints: copy(state.checkpoints),
    actualPacket: copy(stats.publishedPacket), numericInput: encode(input) };
}
