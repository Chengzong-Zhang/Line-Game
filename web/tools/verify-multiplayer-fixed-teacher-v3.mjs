// Small real-engine contracts/recovery checks, never a late-state cost/strength run.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadRuntime, restoreEngine, unseal, sha } from './multiplayer-data-lib.mjs';
import { createFixedCandidateTeacher, FixedTeacherBudgetError, evaluateNonterminalTeacher,
  leafContractIdentity, LEAF_EVALUATION_CONTRACT, PROPOSAL_STRATEGY, proposalStrategyIdentity } from './multiplayer-fixed-teacher-v3.mjs';
import { createFixedCandidateTeacher as createV2Teacher } from './multiplayer-fixed-teacher-v2.mjs';

const [rootArg, outputArg] = process.argv.slice(2); assert(rootArg && outputArg);
const root = resolve(rootArg), protocolPath = resolve(root, 'protocol.json');
const protocol = unseal(JSON.parse(await readFile(protocolPath, 'utf8')));
const files = [protocolPath, ...Object.keys(protocol.frozen).map(name => resolve(root, 'frozen', name)), resolve(root, 'frozen/package.json'),
  new URL('./multiplayer-data-lib.mjs', import.meta.url), new URL('./multiplayer-fixed-teacher-v3.mjs', import.meta.url),
  new URL('./multiplayer-fixed-teacher-v2.mjs', import.meta.url),
  new URL('./multiplayer-heuristic-value-v2.mjs', import.meta.url), new URL(import.meta.url)];
const sourceHashes = Object.fromEntries(await Promise.all(files.map(async path => [String(path), sha(await readFile(path))])));
for (const [name, expected] of Object.entries(protocol.frozen)) assert.equal(sourceHashes[resolve(root, 'frozen', name)], expected);
const native = await loadRuntime(resolve(root, 'frozen'));
let nativeLeafCalls = 0;
class ScoringGuard extends native.GameEngine {
  _updateTerritories() {
    assert.equal(this.gameOver, true, 'Nonterminal leaf invoked native area'); nativeLeafCalls++;
    return native.GameEngine.prototype._updateTerritories.call(this);
  }
}
const runtime = { ...native, GameEngine: ScoringGuard };
const medium = { id: 'test-medium', weights: [1,4,.1,0,1,0,3,2,1,3,5,-1,1,.3,.2,0], temperature: 1 };
const simple = { id: 'test-simple', weights: Array(16).fill(0), temperature: 1 };
const gnn = { spec: { id: 'deterministic-fixture-uniform' }, evaluate(engine) {
  return { priors: engine.getLegalMoves().map(move => ({ point: move.point, prior: 1 })) };
} };
const teacher = createFixedCandidateTeacher(runtime, { gnn, medium, simple, minimaxNodes: 20 });
const baselineTeacher = createV2Teacher(runtime, { gnn, medium, simple, minimaxNodes: 20 });
assert.equal(teacher.proposalStrategyIdentity, proposalStrategyIdentity); assert.deepEqual(teacher.proposalStrategy, PROPOSAL_STRATEGY);
assert.equal(teacher.leafContractIdentity, leafContractIdentity);
assert.equal(leafContractIdentity, sha(JSON.stringify(LEAF_EVALUATION_CONTRACT)));
const equalMetrics = { A: { nodes: 1, coverage: 3, reach: 10 }, B: { nodes: 1, coverage: 3, reach: 10 } };
const copied = structuredClone(equalMetrics), equal = evaluateNonterminalTeacher(equalMetrics, 'A', ['A','B'], 20);
assert.equal(equal.heuristicValue, .5); assert.equal(equal.heuristicMargin, 0); assert.deepEqual(equalMetrics, copied);
assert.throws(() => evaluateNonterminalTeacher(equalMetrics, 'A', ['A','B'], 20, { valueTemperature: 0 }), /weights/);
assert.throws(() => evaluateNonterminalTeacher(equalMetrics, 'A', ['A','A'], 20), /state/);
const rows = [], recovery = [], terminals = [], rejectionChecks = [], proposalChecks = [], boundaryChecks = []; let labels = 0;
const passFirstSource = new native.GameEngine({ gridSize: 5, playerCount: 3, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
let fakeSearchConstructions = 0, fakeSearchCalls = 0;
class PassFirstMinimax {
  constructor(options) { fakeSearchConstructions++; assert.equal(options.nodeBudget, 1200); assert.equal(options.allowPass, true); }
  getTopMoves(engine, actor, topN) {
    fakeSearchCalls++; assert.equal(topN, Infinity); assert.equal(actor, engine.currentPlayer);
    const placements = engine.getLegalMoves(); assert(placements.length >= 2);
    this.lastSearch = { nodes: 1200, completedDepth: 2, timedOut: true, partialIterationDiscarded: true };
    return [{ point: null, scoreBound: 'exact' }, { point: placements[0].point, scoreBound: 'exact' },
      { point: placements[1].point, scoreBound: 'upper' }];
  }
}
const passFirstTeacher = createFixedCandidateTeacher({ ...native, MultiplayerMinimaxAI: PassFirstMinimax }, { gnn, medium, simple, minimaxNodes: 1200 });
const passFirstProposal = passFirstTeacher.propose(passFirstSource);
const passFirst = passFirstProposal.suggestions.find(row => row.origin === 'paranoid-minimax-1200');
const passSecond = passFirstProposal.suggestions.find(row => row.origin === 'paranoid-minimax-1200-placement-rank2');
assert.equal(fakeSearchConstructions, 1); assert.equal(fakeSearchCalls, 1); assert.equal(passFirst.point, null);
assert.equal(passFirst.selectionKind, 'first-choice'); assert.equal(passFirst.placementRank, null);
assert.deepEqual(passSecond.point, passFirstSource.getLegalMoves()[1].point);
assert.equal(passSecond.resultRank, 3); assert.equal(passSecond.placementRank, 2); assert.equal(passSecond.scoreBound, 'upper');
assert.equal(passSecond.completedDepth, 2); assert(passFirstProposal.suggestions.slice(4).every(row => row.point !== null));
const passRankCheck = { singleSearchAtConfiguredBudget: true, originalPassPreserved: true, secondPlacementResultRank: 3,
  secondPlacementRank: 2, upperBoundRetained: true, syntheticRankingOnly: true };
for (const players of [3,4,5,6]) {
  const source = new native.GameEngine({ gridSize: 5, playerCount: players, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
  const original = native.serializeEngineState(source), proposal = teacher.propose(source);
  const baselineProposal = baselineTeacher.propose(source);
  assert.equal(proposal.schema, 'lifeline-fixed-candidate-proposals-v3');
  assert.deepEqual(proposal.suggestions.slice(0, 4).map(({ origin, point }) => ({ origin, point })), baselineProposal.suggestions);
  assert.deepEqual(proposal.suggestions.slice(0, 4).map(row => row.origin), ['gnn-v4-placement-argmax','medium-linear','simple300-linear','paranoid-minimax-20']);
  assert.equal(proposal.minimax.nodes, baselineProposal.minimax.nodes); assert.equal(proposal.minimax.completedDepth, baselineProposal.minimax.completedDepth);
  assert.equal(proposal.proposalStrategyIdentity, proposalStrategyIdentity); assert.deepEqual(proposal.proposalStrategy, PROPOSAL_STRATEGY);
  assert(proposal.candidates.length <= 8 && proposal.candidates.every(row => row.point === null || proposal.legal.includes(row.actionIndex)));
  assert(proposal.suggestions.slice(4).every(row => row.point !== null && row.placementRank === 2 && row.resultRank >= 2));
  assert(proposal.secondaryAvailability.slice(0, 3).every(row => row.available));
  for (const row of proposal.suggestions.filter(row => row.origin.startsWith('paranoid-minimax-'))) {
    assert(Object.hasOwn(row, 'scoreBound')); assert.equal(row.completedDepth, proposal.minimax.completedDepth);
  }
  proposalChecks.push({ players, originalFirstChoicesUnchanged: true, minimaxSearchBudgetAndDepthUnchanged: true,
    suggestions: proposal.suggestions.length, deduplicatedCandidates: proposal.candidates.length });
  for (const [name, corrupt] of [
    ['missing-gnn-placement', priors => priors.slice(1)],
    ['duplicate-gnn-placement', priors => [priors[0], ...priors.slice(0, -1)]],
    ['nonfinite-gnn-prior', priors => [{ ...priors[0], prior: NaN }, ...priors.slice(1)]],
  ]) {
    const badTeacher = createFixedCandidateTeacher(runtime, { medium, simple, minimaxNodes: 20,
      gnn: { spec: gnn.spec, evaluate(engine) { return { priors: corrupt(gnn.evaluate(engine).priors) }; } } });
    assert.throws(() => badTeacher.propose(source), /same full legal placement set/);
    rejectionChecks.push({ players, name });
  }
  const selected = proposal.legal.slice(0,2).map(index => ({ point: source.validPositions[index], actionIndex: index, origins: ['fixture'] }));
  selected.push({ point: null, actionIndex: null, origins: ['fixture'] });
  const cells = [];
  for (const response of ['medium','simple']) for (const horizon of [0,2]) for (const candidate of selected) {
    const cell = await teacher.evaluateCell(source, candidate, { response, horizon, timeMs: Infinity });
    assert.equal(cell.terminal, false); assert.equal(cell.scoreKind, 'heuristic-nonterminal'); assert.equal(cell.marginKind, 'heuristic-strength-gap');
    assert.equal(cell.areas, null); assert.equal(cell.terminalShares, null); assert.equal(cell.nativeAreaMargin, null);
    const replay = restoreEngine(native, cell.state); assert.deepEqual(native.serializeEngineState(replay), cell.state);
    // Independent arithmetic from graph counts and the fixed minimax weights.
    const metrics = native.multiplayerMetrics(replay), alive = replay.activePlayers.filter(player => !replay.resignedPlayers.has(player));
    const strength = player => 15 / 43 * metrics[player].nodes + 8 / 43 * metrics[player].coverage + 20 / 43 * metrics[player].reach;
    const maximum = Math.max(...alive.map(strength));
    const weights = alive.map(player => Math.exp((strength(player) - maximum) / (replay.validPositions.length * .12)));
    assert.equal(cell.score, weights[alive.indexOf(source.currentPlayer)] / weights.reduce((sum, value) => sum + value, 0));
    assert.equal(cell.margin, (strength(source.currentPlayer) - Math.max(0, ...alive.filter(player => player !== source.currentPlayer).map(strength))) / replay.validPositions.length);
    assert.equal(cell.heuristicValue, cell.score); assert.equal(cell.heuristicMargin, cell.margin);
    cells.push(cell); rows.push({ players, response, horizon, point: candidate.point, score: cell.score, scoreKind: cell.scoreKind });
  }
  const forcedProposal = { ...proposal, candidates: selected }, label = teacher.assemble(forcedProposal, cells, { horizons: [0,2] });
  assert.equal(label.schema, 'lifeline-fixed-candidate-label-v3'); assert.equal(label.leafContractIdentity, leafContractIdentity);
  if (label.eligible) { assert.equal(label.comparisonIndices.length, 2); assert.equal(label.conditionalTarget.length, 2);
    assert(Math.abs(label.conditionalTarget.reduce((sum, row) => sum + row.probability, 0) - 1) < 1e-12); labels++; }
  assert(!Object.hasOwn(label, 'target'));
  assert.throws(() => teacher.assemble(forcedProposal, cells.slice(1), { horizons: [0,2] }), /Incomplete/);
  assert.throws(() => teacher.assemble({ ...forcedProposal, proposalStrategyIdentity: 'old-strategy' }, cells, { horizons: [0,2] }), /Label teacher mismatch/);
  const old = structuredClone(cells); old[0].schema = 'lifeline-fixed-teacher-cell-v1';
  assert.throws(() => teacher.assemble(forcedProposal, old, { horizons: [0,2] }), /Unfinished/);
  const mixed = structuredClone(cells); mixed[0].scoreKind = 'native-terminal-share';
  assert.throws(() => teacher.assemble(forcedProposal, mixed, { horizons: [0,2] }), /heuristic contract/);
  for (const [name, mutate, pattern] of [
    ['nonterminal-strength-key', cell => { cell.heuristicStrengths.UNKNOWN = 1; }, /heuristic contract/],
    ['nonterminal-strength-value', cell => { cell.heuristicStrengths[proposal.actor] += 1; }, /checkpoint graph counts/],
    ['nonterminal-consistent-but-wrong-score', cell => { cell.score += .01; cell.heuristicValue = cell.score; }, /checkpoint graph counts/],
    ['nonterminal-native-margin', cell => { cell.nativeAreaMargin = 0; }, /heuristic contract/],
    ['nonterminal-game-over', cell => { cell.state.gameOver = true; }, /terminal identity/],
  ]) {
    const corrupt = structuredClone(cells); mutate(corrupt[0]);
    assert.throws(() => teacher.assemble(forcedProposal, corrupt, { horizons: [0,2] }), pattern);
    rejectionChecks.push({ players, name });
  }
  const marker = new Error('durable interruption'); let checkpoint;
  await assert.rejects(teacher.evaluateCell(source, selected[0], { response: 'simple', horizon: 3,
    onStep(value) { checkpoint = value; if (value.actions.length === 2) throw marker; } }), error => error === marker);
  const resumed = await teacher.evaluateCell(source, selected[0], { response: 'simple', horizon: 3, resume: checkpoint });
  const clean = await teacher.evaluateCell(source, selected[0], { response: 'simple', horizon: 3 });
  for (const field of ['actions','state','score','margin','scoreKind','marginKind','heuristicStrengths']) assert.deepEqual(resumed[field], clean[field]);
  await assert.rejects(teacher.evaluateCell(source, selected[0], { response: 'simple', horizon: 3,
    resume: { ...checkpoint, schema: 'lifeline-fixed-teacher-cell-progress-v1' } }), /checkpoint identity/);
  await assert.rejects(teacher.evaluateCell(source, selected[0], { response: 'simple', horizon: 3,
    resume: { ...checkpoint, elapsedMs: 100 }, timeMs: 1 }), FixedTeacherBudgetError);
  assert.deepEqual(native.serializeEngineState(source), original); recovery.push({ players, resumedSameStateAndScore: true, v1ResumeRejected: true, priorElapsedBudgetEnforced: true });
  const terminalSource = new native.GameEngine({ gridSize: 5, playerCount: players, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
  terminalSource.consecutiveSkips = players - 1;
  const terminal = await teacher.evaluateCell(terminalSource, { point: null, actionIndex: null }, { horizon: 0 });
  assert.equal(terminal.terminal, true); assert.equal(terminal.scoreKind, 'native-terminal-share'); assert.equal(terminal.marginKind, 'native-area-gap');
  assert.equal(terminal.score, 1 / players); assert.equal(terminal.margin, 0); assert.equal(terminal.nativeAreaMargin, 0);
  assert.equal(terminal.heuristicValue, null); assert.equal(terminal.heuristicMargin, null); assert.equal(terminal.heuristicStrengths, null);
  assert(Object.values(terminal.areas).every(value => value === 0)); assert(Object.values(terminal.terminalShares).every(value => value === 1 / players));
  const terminalProposal = { ...proposal, sourceIdentity: sha(JSON.stringify(native.serializeEngineState(terminalSource))),
    candidates: [{ point: null, actionIndex: null, origins: ['fixture-terminal'] }] };
  const terminalOptions = { horizons: [0], responses: ['medium'] };
  const terminalLabel = teacher.assemble(terminalProposal, [terminal], terminalOptions);
  assert.equal(terminalLabel.selectedPass, true); assert.equal(terminalLabel.eligible, false);
  const other = terminal.state.activePlayers.find(player => player !== proposal.actor);
  for (const [name, mutate, pattern] of [
    ['terminal-score-share', cell => { cell.score = 0; }, /native terminal leaf contract/],
    ['terminal-area-key', cell => { cell.areas.UNKNOWN = 0; }, /native terminal leaf contract/],
    ['terminal-share-key', cell => { cell.terminalShares.UNKNOWN = 0; }, /native terminal leaf contract/],
    ['terminal-winner-share', cell => { cell.areas[other] = 1; }, /outcome disagrees/],
    ['terminal-sum-one-but-wrong-shares', cell => { cell.terminalShares[proposal.actor] += .01; cell.terminalShares[other] -= .01; cell.score = cell.terminalShares[proposal.actor]; }, /outcome disagrees/],
    ['terminal-consistent-but-wrong-margin', cell => { cell.margin = .1; cell.nativeAreaMargin = .1; }, /outcome disagrees/],
    ['terminal-resigned-winner', cell => { cell.state.resignedPlayers = [other]; }, /outcome disagrees/],
    ['terminal-active-player-key', cell => { cell.state.activePlayers.push('UNKNOWN'); }, /leaf board identity/],
  ]) {
    const corrupt = structuredClone(terminal); mutate(corrupt);
    assert.throws(() => teacher.assemble(terminalProposal, [corrupt], terminalOptions), pattern);
    rejectionChecks.push({ players, name });
  }
  class TimeoutScorer extends native.GameEngine { _updateTerritories() { throw new FixedTeacherBudgetError(); } }
  const timeoutTeacher = createFixedCandidateTeacher({ ...native, GameEngine: TimeoutScorer }, { gnn, medium, simple, minimaxNodes: 20 });
  await assert.rejects(timeoutTeacher.evaluateCell(terminalSource, { point: null, actionIndex: null }, { horizon: 0 }), FixedTeacherBudgetError);
  terminals.push({ players, exactNaturalTerminal: true, terminalTimeoutNeverHeuristicFallback: true });

  // Reach the boundary through actual moves; do not forge a restricted legal mask.
  const boundarySource = new native.GameEngine({ gridSize: 5, playerCount: players, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
  let boundaryFound = false;
  for (let ply = 0; ply < 200 && !boundarySource.gameOver; ply++) {
    const legal = boundarySource.getLegalMoves();
    if (legal.length === 1) {
      const boundaryTeacher = createFixedCandidateTeacher(native, { gnn, medium, simple, minimaxNodes: 20 });
      const boundaryProposal = boundaryTeacher.propose(boundarySource);
      assert.equal(boundaryProposal.legal.length, 1); assert.equal(boundaryProposal.suggestions.length, 4);
      assert(boundaryProposal.secondaryAvailability.every(row => !row.available && row.reason === 'fewer-than-two-legal-placements'));
      const boundaryCells = await Promise.all(boundaryProposal.candidates.map(candidate => boundaryTeacher.evaluateCell(boundarySource, candidate, { horizon: 0 })));
      const boundaryLabel = boundaryTeacher.assemble(boundaryProposal, boundaryCells, { horizons: [0], responses: ['medium'] });
      assert.equal(boundaryLabel.eligible, false); assert.equal(boundaryLabel.conditionalTarget, null);
      assert(boundaryLabel.comparisonIndices.length <= 1);
      boundaryChecks.push({ players, ply, legalPlacements: 1, noSyntheticSecondary: true, noTrainingTarget: true });
      boundaryFound = true; break;
    }
    const point = legal[ply % legal.length]?.point ?? null;
    assert((point === null ? boundarySource.skipTurn() : boundarySource.playMove(point)).success);
  }
  assert(boundaryFound, `No reachable one-placement boundary found for ${players} players`);
}
assert.equal(nativeLeafCalls, 4); assert(labels > 0);
for (const path of files) assert.equal(sha(await readFile(path)), sourceHashes[String(path)], 'Source drift');
const report = { status: 'PASS_FIXED_TEACHER_V3_CORE_UNIT', command: process.argv, sourceHashes, leafContractIdentity,
  proposalStrategy: PROPOSAL_STRATEGY, proposalStrategyIdentity, proposalChecks, boundaryChecks, passRankCheck,
  nonterminalCells: rows.length, eligibleFixtureLabels: labels, nativeLeafCalls, rows, recovery, terminals, rejectionChecks,
  limits: ['Small real-engine fixture tests only; GNN proposals use uniform fixture priors.',
    'No cost-excluded late-state calibration, teacher qualification, training or strength result.', 'External supervision/recovery is a separate job check.'] };
await writeFile(resolve(outputArg), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); console.log(JSON.stringify({ status: report.status, cells: rows.length, recovery: recovery.length, terminals: terminals.length, rejectionChecks: rejectionChecks.length }));
