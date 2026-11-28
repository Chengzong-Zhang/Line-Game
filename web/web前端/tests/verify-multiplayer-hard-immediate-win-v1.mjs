// Bounded correctness regression only. The owner runs this once under an
// independent 55-second process limit; this file does not launch long jobs.
import assert from 'node:assert/strict';
import { open, readFile, writeFile, lstat } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GameEngine } from '../GameEngine.js';
import { saveState, restoreState } from '../AIEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { potentialMoves } from '../MultiplayerSearch.js';

const [outName, baselineName, ...extra] = process.argv.slice(2);
assert(outName && extra.length === 0,
  'Usage: node verify-multiplayer-hard-immediate-win-v1.mjs <new-output.json> [baseline.txt]');
const output = resolve(outName), journalName = output + '.cases.ndjson', partialName = output + '.partial.json';
const baselineURL = baselineName ? pathToFileURL(resolve(baselineName))
  : new URL('./fixtures/MultiplayerHardRollout.before-immediate-win-v1.txt', import.meta.url);
const candidateURL = new URL('../MultiplayerHardRollout.js', import.meta.url);
const expectedBaselineSha256 = '3cdeeb39220041125038fcfe7c279740d14f84e1b563dd42416d3df121692c31';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const startedWall = Date.now(), maxCases = 32, safetyWallMs = 60000;
const rows = [], zero = { weights: Array(16).fill(0), temperature: 1 };
const nativeUpdate = GameEngine.prototype._updateTerritories;
const nativePlay = GameEngine.prototype.playMove, nativeSkip = GameEngine.prototype.skipTurn;
const pointKey = point => point === null ? 'PASS' : point.join(',');
const coordinateOrder = (a, b) => a.point[1] - b.point[1] || a.point[0] - b.point[0];
const fullWinResults = new Map();
const limits = [
  'Exactly 32 bounded size-5 correctness cases; not training, strength, browser, bundle or speed evidence.',
  'Threshold 1 is a legal controlled sticky-incumbent trigger, not a reproduced natural loss at the default 0.02.',
  'Future-terminal scheduling, deadline and exception injections are test-only; they do not establish native policy strength.',
  'The deadline replacement runs 64 artificial index probes at the _updateTerritories entry before nativeUpdate runs; it tests the real canonical deadline wrapper and cleanup, not interruption inside native scoring work.',
  'The 60-second boundary check cannot preempt synchronous work and is not an AI latency acceptance threshold.',
  'An independent parent process must enforce the admitted 55-second execution plus 5-second cleanup limit; no automatic retries.',
  'Only complete individual case records are durable. A partial report or terminated process is not a passing regression.',
];

async function mustNotExist(path) {
  try { await lstat(path); } catch (error) { if (error.code === 'ENOENT') return; throw error; }
  throw new Error('Refusing to overwrite existing evidence: ' + path);
}
for (const path of [output, journalName, partialName]) await mustNotExist(path);

// Bind the static relative-import closure, preserving query strings for imports
// but hashing the actual file bytes only once. No source is rewritten on disk.
async function sourceHashes() {
  const frontend = fileURLToPath(new URL('../', import.meta.url));
  const queue = [candidateURL, new URL('../AIStateProtocol.js', import.meta.url), new URL(import.meta.url)];
  const seen = new Set(), entries = [];
  while (queue.length) {
    const url = new URL(queue.shift()); url.search = ''; url.hash = '';
    const path = fileURLToPath(url);
    if (seen.has(path)) continue;
    seen.add(path);
    const bytes = await readFile(path), source = bytes.toString('utf8');
    entries.push([relative(frontend, path).replaceAll('\\', '/'), sha(bytes)]);
    for (const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*)["'](\.{1,2}\/[^"']+)["']/g)) {
      const child = new URL(match[1], url);
      if (/\.(?:m?js)$/.test(child.pathname)) queue.push(child);
    }
  }
  entries.push(['baseline-fixture', sha(await readFile(baselineURL))]);
  return Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b)));
}
const beforeHashes = await sourceHashes();
assert.equal(beforeHashes['baseline-fixture'], expectedBaselineSha256, 'Baseline bytes changed');
const baselineBytes = await readFile(baselineURL);
const baselineSource = baselineBytes.toString('utf8').replace(
  /(\bfrom\s*|\bimport\s*)(["'])(\.{1,2}\/[^"']+)\2/g,
  (_, prefix, quote, specifier) => prefix + quote + new URL(specifier, candidateURL).href + quote);
const { MultiplayerRolloutAI: Baseline } = await import(
  'data:text/javascript;base64,' + Buffer.from(baselineSource).toString('base64'));
const { MultiplayerRolloutAI: Candidate } = await import(candidateURL.href);

const metadata = {
  schema: 'lifeline-hard-immediate-win-regression-v1', status: 'RUNNING', expectedCases: maxCases,
  command: process.argv, output, journalName, baseline: fileURLToPath(baselineURL),
  baselineSha256: expectedBaselineSha256, sourceHashesBefore: beforeHashes,
  parameters: { gridSize: 5, playerCounts: [3, 4, 5, 6], thresholds: [0.02, 1],
    publicationModes: [false, true], responsePolicies: 2, ordinaryRolloutPlies: [0],
    ordinaryTimeMs: 10000, ordinaryNodeBudget: 50000, safetyWallMs, maxCases }, limits,
};
await writeFile(partialName, JSON.stringify(metadata, null, 2) + '\n', { flag: 'wx' });
const journal = await open(journalName, 'wx');

function boundary() {
  assert(Date.now() - startedWall < safetyWallMs, 'Bounded regression safety wall exceeded');
  assert(rows.length < maxCases, 'Fixed case-count boundary exceeded');
}
async function caseOf(id, parameters, body) {
  boundary();
  const started = Date.now();
  let result;
  try {
    result = { id, status: 'PASS', parameters, ...body(), wallMs: Date.now() - started };
  } catch (error) {
    result = { id, status: 'FAIL', parameters, wallMs: Date.now() - started,
      error: { name: error.name, message: error.message, stack: error.stack } };
    rows.push(result); await journal.writeFile(JSON.stringify(result) + '\n'); await journal.sync();
    throw error;
  }
  rows.push(result); await journal.writeFile(JSON.stringify(result) + '\n'); await journal.sync();
}
function fresh(rulesVersion = 'territory-v3', playerCount = 4) {
  const engine = new GameEngine({ rulesVersion, playerCount, gridSize: 5, deferTerritoryUpdates: true });
  engine._isReplayingBatch = true; return engine;
}
function copy(source) {
  const engine = new GameEngine({ gridSize: source.gridSize, playerCount: source.playerCount,
    boardShape: source.boardShape, initialPositions: source.initialPositions, startPlayer: source.startPlayer,
    rulesVersion: source.rulesVersion, deferTerritoryUpdates: true });
  restoreState(engine, saveState(source)); engine._isReplayingBatch = true; return engine;
}
function apply(engine, point) {
  assert.equal((point === null ? nativeSkip.call(engine) : nativePlay.call(engine, point)).success, true);
}
function orderedLegal(engine) { return engine.getLegalMoves().sort(coordinateOrder); }
function snapshot(source) {
  return { saved: saveState(source), serialized: serializeEngineState(source),
    own: Reflect.ownKeys(source).map(key => {
      const descriptor = Object.getOwnPropertyDescriptor(source, key);
      return { key, descriptor, deep: 'value' in descriptor && typeof descriptor.value !== 'function'
        ? structuredClone(descriptor.value) : descriptor.value };
    }), indexOwn: Object.getOwnPropertyDescriptors(source._keyToIdx), indexGet: source._keyToIdx.get };
}
function unchanged(source, before) {
  assert.deepEqual(saveState(source), before.saved, 'Source game/territory state changed');
  assert.deepEqual(serializeEngineState(source), before.serialized, 'Source protocol state changed');
  assert.deepEqual(Reflect.ownKeys(source), before.own.map(row => row.key), 'Source property set changed');
  for (const { key, descriptor, deep } of before.own) {
    const now = Object.getOwnPropertyDescriptor(source, key);
    assert.deepEqual(now, descriptor, 'Source property descriptor changed: ' + String(key));
    if ('value' in descriptor) {
      assert(Object.is(now.value, descriptor.value), 'Source reference changed: ' + String(key));
      assert.deepEqual(now.value, deep, 'Source cache/geometry content changed: ' + String(key));
    }
  }
  assert.deepEqual(Object.getOwnPropertyDescriptors(source._keyToIdx), before.indexOwn);
  assert.equal(source._keyToIdx.get, before.indexGet);
}
function nativeTerminal(engine, actor) {
  assert.equal(engine.gameOver, true);
  nativeUpdate.call(engine);
  const alive = engine._getRemainingPlayers();
  const areas = Object.fromEntries(alive.map(player => [player, engine.cachedTerritories[player].area]));
  const best = Math.max(...Object.values(areas)), winners = alive.filter(player => areas[player] === best);
  return { areas, winners, score: winners.includes(actor) ? 1 / winners.length : 0,
    margin: (areas[actor] - Math.max(0, ...alive.filter(player => player !== actor).map(player => areas[player])))
      / engine.validPositions.length };
}
function closingFixture(rulesVersion, playerCount, place = true) {
  const source = fresh(rulesVersion, playerCount), originalActor = source.currentPlayer;
  let openingMove = null;
  if (place) { openingMove = orderedLegal(source)[0]?.point; assert(openingMove); apply(source, openingMove); }
  for (let index = 1; index < playerCount; index++) apply(source, null);
  assert.equal(source.gameOver, false);
  if (place) assert.equal(source.currentPlayer, originalActor);
  const actor = source.currentPlayer, terminal = copy(source); apply(terminal, null);
  return { source, actor, openingMove, reference: nativeTerminal(terminal, actor) };
}
function leaderFixture(returnToLeader) {
  const source = fresh(), leader = source.currentPlayer;
  for (let move = 0; move < 3; move++) {
    assert.equal(source.currentPlayer, leader); const point = orderedLegal(source)[0]?.point; assert(point);
    apply(source, point); assert.equal(source.gameOver, false);
    if (move < 2 || returnToLeader) for (let index = 1; index < source.playerCount; index++) apply(source, null);
  }
  assert.equal(source.gameOver, false); return { source, leader };
}
function losingFixture() {
  const { source: leading, leader } = leaderFixture(false), actor = leading.currentPlayer;
  assert.notEqual(actor, leader);
  // A bounded fixture search over native legal actions, independent of either AI.
  for (const move of orderedLegal(leading).slice(0, 16)) {
    const source = copy(leading); apply(source, move.point);
    for (let index = 1; index < source.playerCount && !source.gameOver; index++) apply(source, null);
    if (source.gameOver || source.currentPlayer !== actor) continue;
    const terminal = copy(source); apply(terminal, null);
    const reference = nativeTerminal(terminal, actor);
    if (reference.score === 0 && reference.margin < 0) return { source, actor, leader, reference };
  }
  assert.fail('No native losing fixture among the fixed first 16 legal actions');
}
function options(publish, extra = {}) {
  return { basePolicy: zero, responsePolicies: [zero, zero], timeMs: 10000, nodeBudget: 50000,
    rolloutPlies: [0], allowPass: true, publishCompletedComparisons: publish, ...extra };
}
function run(AI, source, settings) {
  const before = snapshot(source), ai = new AI(settings);
  let moves;
  try { moves = ai.getTopMoves(source, source.currentPlayer, Infinity); }
  finally { unchanged(source, before); }
  return { moves, stats: structuredClone(ai.lastSearch) };
}
function noProof(moves) {
  for (const move of moves) assert.equal(Object.hasOwn(move, 'immediateTerminalWin'), false);
}
function noClock(stats) {
  const result = structuredClone(stats);
  for (const field of ['elapsedMs', 'fallbackMs', 'rootPreparationMs']) delete result[field];
  return result;
}
const workFields = ['policyCandidates', 'simulatedActions', 'terminalLeaves', 'heuristicLeaves',
  'evaluatedLeaves', 'canonicalScoreCalls', 'canonicalCacheHits', 'legalRoots', 'completedRootComparisons'];
function work(stats) { return Object.fromEntries(workFields.map(field => [field, stats[field]])); }
function complete(result) {
  assert.equal(result.stats.timedOut, false); assert.equal(result.stats.completedPhases.length, 2);
  assert.equal(result.moves.length, result.stats.legalRoots);
  assert(result.moves.every(move => move.visits === 2));
}
function withoutProof(moves) {
  return moves.map(({ immediateTerminalWin, ...row }) => row)
    .sort((a, b) => pointKey(a.point).localeCompare(pointKey(b.point)));
}
function parity(before, after) {
  noProof(before.moves); noProof(after.moves); assert.deepEqual(after.moves, before.moves);
  assert.deepEqual(noClock(after.stats), noClock(before.stats));
}
function pair(source, settings) { return { baseline: run(Baseline, source, settings), candidate: run(Candidate, source, settings) }; }
function summary(result) {
  return { selectedPoint: result.moves[0]?.point, moves: result.moves,
    counts: work(result.stats), completedPhases: result.stats.completedPhases.length,
    timedOut: result.stats.timedOut, selectedEvaluation: result.stats.selectedEvaluation };
}

let failure = null, afterHashes = null;
try {
  for (const playerCount of [3, 4, 5, 6]) for (const publish of [false, true]) for (const threshold of [0.02, 1]) {
    await caseOf(`native-v3-win-p${playerCount}-publish${publish}-threshold${threshold}`,
      { playerCount, publish, threshold, instrumentation: false, controlledStickyTrigger: threshold === 1 }, () => {
        const { source, actor, openingMove, reference } = closingFixture('territory-v3', playerCount);
        assert.deepEqual(reference.winners, [actor]); assert.equal(reference.score, 1); assert(reference.margin > 0);
        const settings = options(publish, threshold === 0.02 ? {} : { minimumImprovement: threshold });
        const results = pair(source, settings); complete(results.baseline); complete(results.candidate);
        noProof(results.baseline.moves);
        const winner = results.candidate.moves[0]; assert.equal(winner.point, null);
        assert.equal(winner.immediateTerminalWin, true); assert.equal(winner.score, 1);
        assert.equal(winner.margin, reference.margin); assert.equal(winner.visits, 2);
        noProof(results.candidate.moves.filter(move => move.point !== null));
        assert.deepEqual(withoutProof(results.candidate.moves), withoutProof(results.baseline.moves));
        assert.deepEqual(work(results.candidate.stats), work(results.baseline.stats));
        if (threshold === 1) {
          assert.notEqual(results.baseline.moves[0].point, null, 'Controlled threshold must expose the old sticky choice');
          assert(results.baseline.moves[0].score > 0 && results.baseline.moves[0].score < 1);
          if (playerCount === 3) fullWinResults.set(publish, results);
        }
        return { actor, openingMove, reference, sourceAndCachesUnchanged: true,
          baseline: summary(results.baseline), candidate: summary(results.candidate) };
      });
  }
  for (const publish of [false, true]) for (const kind of ['tie', 'nonterminal']) {
    await caseOf(`native-v2-${kind}-publish${publish}`, { publish, kind, instrumentation: false }, () => {
      const fixture = kind === 'tie' ? closingFixture('territory-v2', 4) : { source: fresh('territory-v2', 4) };
      const results = pair(fixture.source, options(publish)); complete(results.baseline); complete(results.candidate);
      parity(results.baseline, results.candidate);
      if (kind === 'tie') {
        assert.equal(fixture.reference.winners.length, 4);
        assert.equal(results.candidate.moves.find(move => move.point === null).score, 1 / 4);
      } else assert.equal(results.candidate.stats.terminalLeaves, 0);
      return { reference: fixture.reference ?? null, fullOutputAndWorkParity: true,
        sourceAndCachesUnchanged: true, candidate: summary(results.candidate) };
    });
  }
  for (const publish of [false, true]) {
    await caseOf(`native-v3-tie-publish${publish}`, { publish, instrumentation: false }, () => {
      const { source, reference } = closingFixture('territory-v3', 4, false);
      assert.equal(reference.winners.length, 4); assert.equal(reference.margin, 0);
      const results = pair(source, options(publish)); complete(results.baseline); complete(results.candidate);
      parity(results.baseline, results.candidate);
      assert.equal(results.candidate.moves.find(move => move.point === null).score, 1 / 4);
      return { reference, fullOutputAndWorkParity: true, sourceAndCachesUnchanged: true,
        candidate: summary(results.candidate) };
    });
    await caseOf(`native-v3-loss-publish${publish}`, { publish, instrumentation: false }, () => {
      const { source, actor, leader, reference } = losingFixture();
      const results = pair(source, options(publish)); complete(results.baseline); complete(results.candidate);
      parity(results.baseline, results.candidate);
      const pass = results.candidate.moves.find(move => move.point === null);
      assert.equal(pass.score, 0); assert.equal(pass.margin, reference.margin);
      return { actor, leader, reference, fullOutputAndWorkParity: true, sourceAndCachesUnchanged: true,
        candidate: summary(results.candidate) };
    });
  }
  for (const publish of [false, true]) {
    await caseOf(`future-only-terminal-publish${publish}`, { publish,
      instrumentation: 'After one native continuation placement, append native PASS actions to natural termination.' }, () => {
      const { source, leader } = leaderFixture(true); assert.equal(source.currentPlayer, leader);
      const settings = options(publish, { rolloutPlies: [1], allowPass: false, minimumImprovement: 1 });
      function futureRun(AI) {
        const trace = { nonterminalRoots: 0, continuationPlacements: 0, appendedPasses: 0 };
        GameEngine.prototype.playMove = function(point) {
          assert.notEqual(this, source);
          const rootAction = this.turnCount === source.turnCount;
          const result = nativePlay.call(this, point);
          if (!result.success) return result;
          if (rootAction) {
            assert.equal(this.gameOver, false, 'Fixture root must not already terminate'); trace.nonterminalRoots++;
          } else {
            trace.continuationPlacements++;
            for (let index = 0; index < this.playerCount && !this.gameOver; index++) {
              assert.equal(nativeSkip.call(this).success, true); trace.appendedPasses++;
            }
            assert.equal(this.gameOver, true);
          }
          return result;
        };
        try { return { ...run(AI, source, settings), trace }; }
        finally { GameEngine.prototype.playMove = nativePlay; }
      }
      const baseline = futureRun(Baseline), candidate = futureRun(Candidate);
      complete(baseline); complete(candidate); parity(baseline, candidate);
      assert.deepEqual(candidate.trace, baseline.trace); assert(candidate.trace.continuationPlacements > 0);
      assert(candidate.moves.some(move => move.score === 1 && move.margin > 0), 'Need at least one later unique win');
      assert.equal(candidate.stats.terminalLeaves, candidate.stats.evaluatedLeaves);
      return { trace: candidate.trace, laterNativeWinPresent: true, noImmediateProof: true,
        fullOutputAndWorkParity: true, sourceAndCachesUnchanged: true, candidate: summary(candidate) };
    });
  }
  for (const publish of [false, true]) for (const kind of ['deadline', 'exception']) {
    await caseOf(`terminal-score-${kind}-publish${publish}`, { publish, kind,
      instrumentation: kind === 'deadline' ? 'The _updateTerritories entry replacement expires the fake clock and makes 64 artificial index probes to trigger the real canonical deadline wrapper; nativeUpdate is not called.'
        : 'Throw an identity-checked marker at the native scorer boundary.' }, () => {
      const { source } = closingFixture('territory-v3', 3);
      const fallbackMove = { type: 'move', point: [...orderedLegal(source)[0].point], score: 0, visits: 1 };
      const settings = options(publish, { minimumImprovement: 1, fallbackMove, timeMs: 1000 });
      function interrupted(AI) {
        const marker = new Error('test-only native-terminal-score marker');
        const clockDescriptor = Object.getOwnPropertyDescriptor(performance, 'now');
        const before = snapshot(source), ai = new AI(settings);
        let expired = false, index = null, moves, thrown = null;
        Object.defineProperty(performance, 'now', { configurable: true, value: () => expired ? 10000 : 0 });
        GameEngine.prototype._updateTerritories = function(...args) {
          if (this.gameOver && Object.hasOwn(this._keyToIdx, 'get')) {
            assert.notEqual(this, source); assert.notEqual(this._keyToIdx, source._keyToIdx);
            index = this._keyToIdx;
            if (kind === 'exception') throw marker;
            expired = true;
            for (let probe = 0; probe < 64; probe++) index.get('0,0');
            assert.fail('Deadline did not interrupt the canonical index wrapper');
          }
          return nativeUpdate.apply(this, args);
        };
        try { moves = ai.getTopMoves(source, source.currentPlayer, Infinity); }
        catch (error) { thrown = error; }
        finally {
          GameEngine.prototype._updateTerritories = nativeUpdate;
          if (clockDescriptor) Object.defineProperty(performance, 'now', clockDescriptor); else delete performance.now;
          unchanged(source, before);
        }
        assert(index, 'Did not reach the intended terminal scoring boundary');
        assert.equal(Object.hasOwn(index, 'get'), false); assert.equal(index.get, Map.prototype.get);
        assert.equal(ai.lastSearch.completedPhases.length, 0);
        if (kind === 'exception') {
          assert.equal(thrown, marker); assert.equal(moves, undefined);
          return { stats: structuredClone(ai.lastSearch), markerPropagated: true };
        }
        assert.equal(thrown, null); noProof(moves); assert.notEqual(moves[0].point, null);
        assert.equal(ai.lastSearch.timedOut, true); assert.equal(ai.lastSearch.terminalScoringInterrupted, true);
        assert.equal(ai.lastSearch.canonicalScoringInterrupted, true);
        if (!publish) assert.deepEqual(moves, [fallbackMove]);
        return { moves, stats: structuredClone(ai.lastSearch) };
      }
      const baseline = interrupted(Baseline), candidate = interrupted(Candidate);
      assert.deepEqual(noClock(candidate.stats), noClock(baseline.stats));
      if (kind === 'deadline') assert.deepEqual(candidate.moves, baseline.moves);
      // A clean call after either fault also validates restored prototype/cache state.
      const clean = run(Candidate, source, options(publish, { minimumImprovement: 1 })); complete(clean);
      assert.equal(clean.moves[0].point, null); assert.equal(clean.moves[0].immediateTerminalWin, true);
      return { sourceAndCachesUnchanged: true, indexAndPrototypeRestored: true, cleanSubsequentWin: true,
        markerPropagated: kind === 'exception', noPartialProofPublished: true,
        interruptedCounts: work(candidate.stats), clean: summary(clean) };
    });
  }
  for (const publish of [false, true]) {
    await caseOf(`second-response-interrupted-publish${publish}`, { publish,
      instrumentation: 'Controlled existing nodeBudget ends the second response prefix before publication.' }, () => {
      const { source } = closingFixture('territory-v3', 3);
      const roots = orderedLegal(source).length + 1;
      const nodeBudget = potentialMoves(source).length + roots + 1;
      const results = pair(source, options(publish, { minimumImprovement: 1, nodeBudget }));
      const full = fullWinResults.get(publish); assert(full);
      for (const name of ['baseline', 'candidate']) {
        const actual = results[name]; assert.equal(actual.stats.timedOut, true);
        assert.equal(actual.stats.completedPhases.length, 1);
        assert(actual.moves.every(move => move.visits === 1));
        assert.deepEqual(actual.moves, full[name].moves.map(move => ({ ...move, visits: 1 })));
      }
      noProof(results.baseline.moves); assert.equal(results.candidate.moves[0].point, null);
      assert.equal(results.candidate.moves[0].immediateTerminalWin, true);
      return { nodeBudget, preservesOnlyCompleteFirstResponse: true, sourceAndCachesUnchanged: true,
        baseline: summary(results.baseline), candidate: summary(results.candidate) };
    });
  }
  assert.equal(rows.length, maxCases);
  afterHashes = await sourceHashes(); assert.deepEqual(afterHashes, beforeHashes, 'Sources changed during regression');
} catch (error) {
  failure = { name: error.name, message: error.message, stack: error.stack };
  try { afterHashes = await sourceHashes(); } catch (hashError) { failure.hashReadError = hashError.message; }
} finally {
  await journal.sync(); await journal.close();
}
const report = { ...metadata, status: failure ? 'FAIL_BOUNDED_REGRESSION' : 'PASS_BOUNDED_REGRESSION',
  completedCases: rows.length, passedCases: rows.filter(row => row.status === 'PASS').length,
  failedCases: rows.filter(row => row.status === 'FAIL').length, wallMs: Date.now() - startedWall,
  sourceHashesAfter: afterHashes, sourceHashesUnchanged: JSON.stringify(beforeHashes) === JSON.stringify(afterHashes),
  failure, cases: rows };
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, completedCases: report.completedCases,
  passedCases: report.passedCases, failedCases: report.failedCases, output, journalName }));
if (failure) process.exitCode = 1;
