import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { GameEngine } from '../../web前端/GameEngine.js';
import { saveState } from '../../web前端/AIEngine.js';
import { FastMultiplayerPolicy } from '../../web前端/MultiplayerRuntime.js';
import { MultiplayerRolloutAI as Candidate } from './MultiplayerRootDeadlineRollout.generated.mjs';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const frozen = new URL('../../../local_artifacts/multiplayer-20261023/teacher-runtime-v5/frozen/MultiplayerRollout.js', import.meta.url);
const oracleBytes = await readFile(frozen);
assert.equal(sha(oracleBytes), '7803eb76e9cb7ed35468af2ba0d9f18859ab07582091902045e5476a5372abbd');
const oracleSource = oracleBytes.toString().replace(/from "\.\/(.*?)"/g, (_, name) => `from ${JSON.stringify(new URL(`../../web前端/${name}`, import.meta.url).href)}`);
const { MultiplayerRolloutAI: Oracle } = await import(`data:text/javascript;base64,${Buffer.from(oracleSource).toString('base64')}`);
const files = ['../../web前端/GameEngine.js', '../../web前端/MultiplayerSearch.js', '../../web前端/MultiplayerRuntime.js', './MultiplayerRootDeadlineRollout.generated.mjs', './verify-root-deadline-v1.mjs'];
const hashes = async () => Object.fromEntries(await Promise.all(files.map(async name => [name, sha(await readFile(new URL(name, import.meta.url)))])));
const sourceHashes = await hashes(), rows = [], faults = [];
const base = { weights: [1,4,.1,0,1,0,3,2,1,3,5,-1,1,.3,.2,0], temperature: 1 };
const native = GameEngine.prototype._evaluateMove, originalPerformance = globalThis.performance;
let clock = 0, nativeCalls = 0, cost = 0;
function run(AI, engine, ranking, { expired = false, topN = 1, budget = Infinity, anytime = false, increment = 0 } = {}) {
  clock = 0; nativeCalls = 0; cost = increment;
  const fallback = { fullRankingContract: { kind: 'multiplayer-linear-full-ranking', version: 1, spec: base },
    getFullRanking() { if (expired) clock = 1000; return ranking; } };
  const ai = new AI({ basePolicy: base, fallbackPolicy: fallback, timeMs: budget,
    rolloutPlies: [0], nodeBudget: budget === Infinity ? 200 : Infinity, publishCompletedComparisons: anytime });
  const moves = ai.getTopMoves(engine, engine.currentPlayer, topN);
  return { moves, stats: ai.lastSearch, nativeCalls };
}
try {
  for (const playerCount of [3,4,5,6]) {
    const engine = new GameEngine({ gridSize: 5, playerCount, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
    const ranking = new FastMultiplayerPolicy(base).getFullRanking(engine), before = saveState(engine);
    assert(ranking.length > 1);
    globalThis.performance = { now: () => clock };
    GameEngine.prototype._evaluateMove = function(...args) { nativeCalls++; clock += cost; return native.apply(this,args); };
    for (const anytime of [false,true]) for (const topN of [1,5,Infinity]) {
      const options = { anytime, topN }, expected = run(Oracle, engine, ranking, options), actual = run(Candidate, engine, ranking, options);
      assert.deepEqual(actual.moves, expected.moves);
      for (const name of ['policyCandidates','simulatedActions','completedPhases','anytimePhases','legalRoots','selectedEvaluation'])
        assert.deepEqual(actual.stats[name], expected.stats[name], name);
      const oldTimeout = run(Oracle, engine, ranking, { ...options, expired: true, budget: 650 });
      const timeout = run(Candidate, engine, ranking, { ...options, expired: true, budget: 650 });
      assert.deepEqual(timeout.moves, oldTimeout.moves);
      assert.equal(timeout.nativeCalls, Math.min(topN,ranking.length));
      assert(timeout.stats.timedOut && timeout.stats.usedFallback);
      assert.deepEqual(saveState(engine), before);
      rows.push({ playerCount, anytime, topN: Number.isFinite(topN) ? topN : 'all', exactUnboundedOutput: true,
        expiredOutputUnchanged: true, oldExpiredNativeChecks: oldTimeout.nativeCalls, newExpiredNativeChecks: timeout.nativeCalls });
    }
    // A deadline during validation cannot publish an unchecked fallback.
    const midway = run(Candidate, engine, ranking, { topN: 5, budget: 0.5, increment: 1 });
    assert.equal(midway.nativeCalls, Math.min(5,ranking.length)); assert.equal(midway.moves.length, Math.min(5,ranking.length)); assert(midway.stats.timedOut);
    const invalidReturn = structuredClone(ranking); invalidReturn[0].point = [999,999];
    assert.throws(() => run(Candidate, engine, invalidReturn, { expired:true, budget:650 }), /Illegal fallback/);
    const invalidUnused = structuredClone(ranking); invalidUnused.at(-1).point = [999,999];
    assert.throws(() => run(Candidate, engine, invalidUnused), /Illegal fallback/);
    // This is the explicit scheduling boundary: after expiry, unreturned roots
    // are not natively examined. Cheap corruption still fails closed everywhere.
    assert.deepEqual(run(Candidate, engine, invalidUnused, { expired:true, budget:650 }).moves, ranking.slice(0,1));
    for (const corruption of ['duplicate','nonfinite','pass']) {
      const bad = structuredClone(ranking);
      if (corruption === 'duplicate') bad[bad.length-1] = bad[0];
      if (corruption === 'nonfinite') bad.at(-1).score = NaN;
      if (corruption === 'pass') bad.at(-1).point = null;
      assert.throws(() => run(Candidate, engine, bad, { expired:true, budget:650 }), /Invalid complete linear ranking/);
    }
    assert.deepEqual(saveState(engine), before);
    faults.push({ playerCount, invalidReturnedRejected:true, invalidUnusedRejectedWhenBudgetRemains:true,
      expiredUnreturnedNativeFaultDeferred:true, fullCheapContractChecked:true, allReturnableValidated:true });
    GameEngine.prototype._evaluateMove = native; globalThis.performance = originalPerformance;
  }
} finally { GameEngine.prototype._evaluateMove = native; globalThis.performance = originalPerformance; }
assert.deepEqual(await hashes(), sourceHashes);
const report = { status:'PASS_ROOT_DEADLINE_SCHEDULING', sourceHashes, oracleSha256:sha(oracleBytes), rows, faults,
  command:[process.execPath,...process.argv.slice(1)], limits:[
    'Scheduling change, not globally identical error timing: native invalidity of unreturned roots is deferred after expiry.',
    'Every returned fallback is fully natively validated even if this overruns the budget; synchronous fallback generation remains nonpreemptible.',
    'No candidate cap, shallower horizon, altered score, or extra budget. Deterministic clock tests are not wall-clock latency evidence.' ] };
assert(process.argv[2]); await writeFile(process.argv[2], JSON.stringify(report,null,2)+'\n', {flag:'wx'});
console.log(JSON.stringify({status:report.status,rows:rows.length,faults:faults.length}));
