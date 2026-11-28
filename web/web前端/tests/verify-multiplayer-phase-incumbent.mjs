import assert from 'node:assert/strict';
import { GameEngine } from '../GameEngine.js';
import { saveState } from '../AIEngine.js';
import { MultiplayerRolloutAI } from '../MultiplayerRollout.js';

// Fixed regression: the first complete comparison improves on PASS. The next
// comparison is nearly tied; it must retain the already-published placement
// rather than going back to the original PASS fallback.
const engine = new GameEngine({ playerCount: 3, gridSize: 5,
  rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
const before = saveState(engine), player = engine.currentPlayer;
const basePolicy = { weights: [1,4,.1,0,1,0,3,2,1,3,5,-1,1,.3,.2,0], temperature: 1 };
const minimumImprovement = 0.08844073751207743;
const rank = plies => new MultiplayerRolloutAI({ basePolicy, rolloutPlies: plies,
  timeMs: Infinity, minimumImprovement: 0 }).getTopMoves(engine, player, 100);
const first = rank(0), second = rank(1);
const passScore = rows => rows.find(move => move.point === null).score;
assert(first[0].score - passScore(first) > minimumImprovement);
assert(second[0].score - passScore(second) < minimumImprovement);
assert.deepEqual(first[0].point, [2,0]);
const search = new MultiplayerRolloutAI({ basePolicy, rolloutPlies: [0,1],
  timeMs: Infinity, minimumImprovement, fallbackMove: { type: 'pass', point: null, score: 0 } });
assert.deepEqual(search.getTopMoves(engine, player, 1)[0].point, first[0].point);
assert.equal(search.lastSearch.completedPhases.length, 2);
assert.deepEqual(search.lastSearch.completedPhases[1].incumbentPoint, first[0].point);
assert.deepEqual(saveState(engine), before);
console.log(JSON.stringify({ status: 'PASS_MULTIPLAYER_PHASE_INCUMBENT',
  firstImprovement: first[0].score - passScore(first),
  secondImprovementOverOriginalFallback: second[0].score - passScore(second),
  minimumImprovement, retained: first[0].point }));
