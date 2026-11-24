// Replay AZ game records natively and write a binary training shard.
// Only natural terminal games produce samples; every action is re-applied by the
// native engine and the recorded winner/areas/ownership must match the replay.
// Usage: node az-prepare.mjs --out SHARD_DIR --inputs a.jsonl,b.jsonl[,...] [--policy-weight-minimax 1]
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { newProductEngine, encodePosition, finalOwnership, geometry, NODE_FEATURES, GLOBAL_FEATURES, RELATIONS, AZ_FEATURE_VERSION } from './az-features.mjs';
import { applyIndex } from './az-mcts.mjs';

const arg = name => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : null; };

class Grow {
  constructor(Type, initial = 1 << 16) { this.Type = Type; this.buf = new Type(initial); this.len = 0; }
  push(...xs) { this.reserve(xs.length); for (const x of xs) this.buf[this.len++] = x; }
  pushArray(arr) { this.reserve(arr.length); this.buf.set(arr, this.len); this.len += arr.length; }
  reserve(k) { if (this.len + k <= this.buf.length) return; let cap = this.buf.length * 2; while (cap < this.len + k) cap *= 2; const b = new this.Type(cap); b.set(this.buf.subarray(0, this.len)); this.buf = b; }
  bytes() { const v = this.buf.subarray(0, this.len); return new Uint8Array(v.buffer, v.byteOffset, v.byteLength); }
}

export async function prepareShard(outDir, inputs) {
  const n = 66, F = NODE_FEATURES, G = GLOBAL_FEATURES;
  const nodes = new Grow(Uint8Array, 1 << 20), glob = new Grow(Float32Array), rel = new Grow(Uint8Array, 1 << 18),
    relOff = new Grow(Uint32Array), pol = new Grow(Float32Array, 1 << 18), hasPol = new Grow(Uint8Array),
    z = new Grow(Float32Array), score = new Grow(Float32Array), own = new Grow(Int8Array, 1 << 18),
    gameId = new Grow(Uint32Array), plyArr = new Grow(Uint16Array), source = new Grow(Uint8Array);
  relOff.push(0);
  const stats = { games: 0, natural: 0, skipped: 0, samples: 0, policySamples: 0, rejected: 0, wins: { BLACK: 0, WHITE: 0, DRAW: 0 } };
  const sources = [];
  let gid = 0;
  const q = new Uint8Array(n * F);
  for (const [sourceIndex, file] of inputs.entries()) {
    const text = await readFile(file, 'utf8');
    sources.push({ file, sha256: createHash('sha256').update(text).digest('hex') });
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      let r;
      try { r = JSON.parse(line); } catch { stats.rejected++; continue; }
      stats.games++;
      if (r.status !== 'natural') { stats.skipped++; continue; }
      const e = newProductEngine();
      const rows = [];
      try {
        for (let ply = 0; ply < r.moves.length; ply++) {
          if (e.gameOver) throw new Error('moves after terminal');
          const [idx, full, , policy] = r.moves[ply];
          const enc = encodePosition(e);
          rows.push({ enc, actor: e.currentPlayer, full, policy, ply });
          applyIndex(e, idx);
        }
        if (!e.gameOver) throw new Error('replay did not reach terminal');
        const winner = e.getWinner(), fo = finalOwnership(e);
        if (winner !== r.winner || fo.code !== r.own || JSON.stringify(fo.areas) !== JSON.stringify(r.areas)) throw new Error('terminal mismatch');
      } catch (err) { stats.rejected++; continue; }
      stats.natural++; stats.wins[r.winner]++;
      const [p0, p1] = ['BLACK', 'WHITE'];
      for (const row of rows) {
        const actor = row.actor, other = actor === p0 ? p1 : p0, enc = row.enc;
        for (let k = 0; k < n * F; k++) q[k] = Math.round(Math.min(1, Math.max(0, enc.nodes[k])) * 255);
        nodes.pushArray(q); glob.pushArray(enc.glob);
        for (let rr = 1; rr < RELATIONS; rr++) { const pairs = enc.relations[rr]; for (let k = 0; k < pairs.length; k += 2) rel.push(rr, pairs[k], pairs[k + 1]); }
        relOff.push(rel.len / 3);
        const target = new Float32Array(n + 1);
        if (row.full && Array.isArray(row.policy) && row.policy.length) {
          let total = 0;
          for (const [i, c] of row.policy) total += c;
          for (const [i, c] of row.policy) target[i] = c / total;
          hasPol.push(1); stats.policySamples++;
        } else hasPol.push(0);
        pol.pushArray(target);
        z.push(r.winner === 'DRAW' ? 0 : r.winner === actor ? 1 : -1);
        score.push((r.areas[actor] - r.areas[other]) / 30);
        const mine = actor === p0 ? '1' : '2', theirs = actor === p0 ? '2' : '1';
        const o = new Int8Array(n);
        for (let i = 0; i < n; i++) o[i] = r.own[i] === mine ? 1 : r.own[i] === theirs ? -1 : 0;
        own.pushArray(o);
        gameId.push(gid); plyArr.push(row.ply); source.push(sourceIndex);
        stats.samples++;
      }
      gid++;
    }
  }
  const tmp = `${outDir}.tmp-${process.pid}`;
  await mkdir(tmp, { recursive: true });
  const files = { 'nodes.u8': nodes, 'glob.f32': glob, 'rel.u8': rel, 'rel_off.u32': relOff, 'pol.f32': pol, 'has_pol.u8': hasPol,
    'z.f32': z, 'score.f32': score, 'own.i8': own, 'game.u32': gameId, 'ply.u16': plyArr, 'source.u8': source };
  for (const [name, g] of Object.entries(files)) await writeFile(resolve(tmp, name), g.bytes());
  const geo = Array.from(geometry(newProductEngine()).geoPairs);
  const meta = { schema: 'az-shard-v1', feature_version: AZ_FEATURE_VERSION, n, F, G, R: RELATIONS, geo, count: stats.samples,
    games: gid, stats, sources, created: new Date().toISOString() };
  await writeFile(resolve(tmp, 'meta.json'), JSON.stringify(meta, null, 1));
  if (existsSync(outDir)) throw new Error(`Shard already exists: ${outDir}`);
  await rename(tmp, outDir);
  return meta;
}

if (process.argv.includes('--out')) {
  const meta = await prepareShard(resolve(arg('--out')), arg('--inputs').split(',').map(x => resolve(x)));
  console.log(JSON.stringify(meta.stats));
}
