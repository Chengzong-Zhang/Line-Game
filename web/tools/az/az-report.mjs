// Compact result report for one AZ window run (no raw trajectories).
// Usage: node az-report.mjs --run ABS_RUN_ROOT --out ABS_DIR [--cutset positions.json --cut-eval eval.json]
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const run = resolve(opt('--run')), out = resolve(opt('--out'));
const rj = async p => existsSync(p) ? JSON.parse(await readFile(p, 'utf8')) : null;
const state = await rj(resolve(run, 'state.json'));
const windowCfg = await rj(resolve(run, 'compute-window.json'));
const final = await rj(resolve(run, 'final', 'FINAL-SUMMARY.json'));

async function moveTimes(dir) {
  const ms = [];
  if (!existsSync(dir)) return null;
  for (const f of (await readdir(dir)).filter(x => /^games-slot-\d+\.jsonl$/.test(x)))
    for (const line of (await readFile(resolve(dir, f), 'utf8')).split('\n')) {
      if (!line.trim()) continue;
      for (const [, who, meta] of JSON.parse(line).moves) if (who === 'A' && meta?.ms != null) ms.push(meta.ms);
    }
  ms.sort((a, b) => a - b);
  return ms.length ? { moves: ms.length, meanMs: Math.round(ms.reduce((a, b) => a + b, 0) / ms.length),
    p95Ms: ms[Math.floor(0.95 * (ms.length - 1))], maxMs: ms.at(-1) } : null;
}
const gens = [];
for (const h of state?.history ?? []) {
  const receipt = await rj(resolve(run, `gen-${h.gen}`, 'train', 'receipt.json'));
  const shard = await rj(resolve(run, `gen-${h.gen}`, 'shard', 'meta.json'));
  gens.push({ gen: h.gen, promoted: h.promoted, gate: h.gate, games: shard?.stats?.natural ?? null, rejected: shard?.stats?.rejected ?? null,
    wins: shard?.stats?.wins ?? null, trainSamples: receipt?.train_samples ?? null, val: receipt?.final_val ?? null,
    weightsSha256: receipt?.weights_sha256 ?? null });
}
const finalRows = {};
for (const [label, s] of Object.entries(final?.results ?? {})) {
  finalRows[label] = { planned: s?.planned, natural: s?.natural, errors: s?.error, truncated: s?.truncated, azWins: s?.A, oppWins: s?.B,
    draws: s?.DRAW, azScore: s?.scoreA, wilson95: s?.wilson95A, azAsBlue: s?.A_as_black, azAsRed: s?.A_as_white,
    azMoveTiming: await moveTimes(resolve(run, 'final', label)) };
}
const report = { schema: 'lifeline-az-window-report-v1', window: windowCfg, best: state?.best ?? null, finalCandidate: final?.candidate ?? null,
  generations: gens, final: { sims: final?.sims ?? null, timeMs: final?.timeMs ?? null, opponents: finalRows },
  extra: { cutStats: await rj(opt('--cut-stats') ?? ''), cutExposure: await rj(opt('--cut-eval') ?? '') },
  limits: 'Local Node arena on one laptop; parallel games share CPU; not a phone or human-playtest result; candidate unadmitted.' };
await mkdir(out, { recursive: true });
await writeFile(resolve(out, 'RESULT.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify({ gens: gens.length, final: Object.fromEntries(Object.entries(finalRows).map(([k, v]) => [k, `${v.azWins}-${v.oppWins}-${v.draws} score=${v.azScore}`])) }));
