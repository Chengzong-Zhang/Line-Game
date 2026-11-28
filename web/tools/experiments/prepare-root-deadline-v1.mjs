// A scheduling change, separate from exact RootContext work reuse. Never skips
// validation of any action that can be returned, or changes a search budget.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const source = await readFile(new URL('../../web前端/MultiplayerRollout.js', import.meta.url), 'utf8');
assert.equal(createHash('sha256').update(source).digest('hex'), '7803eb76e9cb7ed35468af2ba0d9f18859ab07582091902045e5476a5372abbd');
const begin = source.indexOf('        const seen = new Set();');
const end = source.indexOf('        check();', begin);
assert(begin > 0 && end > begin);
const replacement = `        // Check the complete cheap ranking contract even when the time budget
        // has elapsed. The native check below always covers every returnable
        // fallback; unreturned roots are checked only if search can continue.
        if (completeLinearRanking) {
          const seen = new Set();
          for (const move of completeLinearRanking) {
            if (move.point === null || !Number.isFinite(move.score) || seen.has(key(move.point)))
              throw new Error("Invalid complete linear ranking");
            seen.add(key(move.point));
          }
        }
        for (const move of fallback) {
          if (!(move.point === null || engine._evaluateMove(move.point, player).legal))
            throw new Error("Illegal fallback policy action");
        }
        check();
        if (completeLinearRanking) {
          for (let index = fallback.length; index < completeLinearRanking.length; index++) {
            check();
            if (!engine._evaluateMove(completeLinearRanking[index].point, player).legal)
              throw new Error("Illegal fallback policy action");
          }
        }
`;
const candidate = (source.slice(0, begin) + replacement + source.slice(end))
  .replaceAll('from "./', 'from "../../web前端/');
const output = new URL('./MultiplayerRootDeadlineRollout.generated.mjs', import.meta.url);
await writeFile(output, candidate, { flag: 'wx' });
console.log(JSON.stringify({ status: 'PREPARED_ROOT_DEADLINE_SCHEDULING_EXPERIMENT', sha256: createHash('sha256').update(candidate).digest('hex') }));
