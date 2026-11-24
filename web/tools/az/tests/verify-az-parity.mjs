// JS (az-net.mjs) vs PyTorch (train_az.py AzNet) forward parity on real encoded positions.
// Usage: node web/tools/az/tests/verify-az-parity.mjs [python]
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { newProductEngine, encodePosition } from '../az-features.mjs';
import { createAzNet } from '../az-net.mjs';
import { mulberry32 } from '../az-mcts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const python = process.argv[2] ?? 'python';
const trainer = resolve(here, '..', 'train_az.py');
const dir = mkdtempSync(join(tmpdir(), 'az-parity-'));
const weights = join(dir, 'w.json');
execFileSync(python, [trainer, '--export-random', weights, '--H', '64', '--L', '4', '--seed', '3']);
const net = createAzNet(JSON.parse(readFileSync(weights, 'utf8')));
const rng = mulberry32(42), samples = [], outs = [];
for (const plies of [0, 6, 14, 24, 33]) {
  const e = newProductEngine();
  for (let k = 0; k < plies && !e.gameOver; k++) {
    const legal = e.getLegalMoves();
    if (!legal.length) { e.skipTurn(); continue; }
    e.playMove(legal[Math.floor(rng() * legal.length)].point);
  }
  if (e.gameOver) continue;
  const enc = encodePosition(e);
  samples.push({ n: enc.n, nodes: Array.from(enc.nodes), glob: Array.from(enc.glob), relations: enc.relations.map(r => Array.from(r)) });
  outs.push(net.forward(enc));
}
writeFileSync(join(dir, 'fx.json'), JSON.stringify({ weights, samples }));
const ref = JSON.parse(execFileSync(python, [trainer, '--parity', join(dir, 'fx.json')], { maxBuffer: 1 << 26 }).toString());
let maxDiff = 0;
ref.forEach((r, k) => {
  const o = outs[k];
  r.logits.forEach((v, i) => { maxDiff = Math.max(maxDiff, Math.abs(v - o.logits[i])); });
  r.own.forEach((v, i) => { maxDiff = Math.max(maxDiff, Math.abs(v - o.own[i])); });
  maxDiff = Math.max(maxDiff, Math.abs(r.value - o.value), Math.abs(r.score - o.score));
});
const ok = maxDiff < 1e-3 && ref.length === outs.length && ref.length >= 4;
console.log(JSON.stringify({ status: ok ? 'PASS' : 'FAIL', samples: ref.length, maxAbsDiff: maxDiff }));
if (!ok) process.exit(1);
