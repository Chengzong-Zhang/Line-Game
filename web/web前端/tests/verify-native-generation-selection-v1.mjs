import assert from 'node:assert/strict';
import { scoreNativeGenerationDev } from '../../tools/run-native-selfplay-loop-v1.mjs';
import { sealed } from '../../tools/neural-posttraining-data.mjs';

const schedule = [1, 2, 3, 4].flatMap(opponent => [[0, opponent], [opponent, 0]].map(([b, w]) => ({
  id: `opening-canonical-black-${b}-white-${w}`, blackProfileIndex: b, whiteProfileIndex: w,
})));
const config = { schedule };
const checkpoint = outcomes => sealed({ games: schedule.map((plan, i) => {
  const seat = plan.blackProfileIndex === 0 ? 'BLACK' : 'WHITE';
  const other = seat === 'BLACK' ? 'WHITE' : 'BLACK';
  const area = outcomes[i] === 'draw' ? { BLACK: 8, WHITE: 8 }
    : { [seat]: outcomes[i] === 'win' ? 12 : 4, [other]: outcomes[i] === 'win' ? 4 : 12 };
  return { id: plan.id, result: { status: 'terminal', outcome: { area,
    leaders: ['BLACK', 'WHITE'].filter(k => area[k] === Math.max(...Object.values(area))) } } };
}) });
const gate = { minimumScore: 6, minimumIncumbentScore: 2 };
const wins = ['win', 'win', 'win', 'win', 'win', 'win', 'loss', 'loss'];
assert.equal(scoreNativeGenerationDev(config, checkpoint(wins), gate).replace_internal_best, true);
const insufficient = ['win', 'loss', 'win', 'win', 'win', 'win', 'win', 'win'];
assert.equal(scoreNativeGenerationDev(config, checkpoint(insufficient), gate).replace_internal_best, false);
assert.equal(scoreNativeGenerationDev(config, checkpoint(Array(8).fill('draw')), gate).score, 4);
assert.equal(scoreNativeGenerationDev(config, checkpoint(Array(8).fill('draw')), gate).replace_internal_best, false);
const failed = JSON.parse(JSON.stringify(checkpoint(wins)));
failed.games[7].result.status = 'timeout';
assert.throws(() => scoreNativeGenerationDev(config, sealed({ games: failed.games }), gate), /Incomplete or failed/);
assert.throws(() => scoreNativeGenerationDev(config, sealed({ games: failed.games.slice(0, 7) }), gate), /all eight/);
assert.throws(() => scoreNativeGenerationDev(config, checkpoint(wins), { minimumScore: 0, minimumIncumbentScore: 0 }), /gate/);
assert.throws(() => scoreNativeGenerationDev({ schedule: [...schedule.slice(0, 7), schedule[0]] }, checkpoint(wins), gate),
  /Incomplete or failed/);
const corrupt = checkpoint(wins); corrupt.games[0].result.outcome.area.BLACK++;
assert.throws(() => scoreNativeGenerationDev(config, corrupt, gate), /integrity/);
console.log(JSON.stringify({ status: 'PASS_NATIVE_GENERATION_DEVELOPMENT_SELECTION',
  scope: 'Synthetic sealed results only; no inference, training, games or strength claim.' }));
