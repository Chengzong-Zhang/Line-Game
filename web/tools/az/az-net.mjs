// LIFELINE AZ-v1 relational policy/value/score/ownership network: JS forward pass.
// Mirrors web/tools/az/train_az.py (AzNet). Weights: base64 little-endian float32.
import { NODE_FEATURES, GLOBAL_FEATURES, RELATIONS } from './az-features.mjs';

export const AZ_NET_SCHEMA = 'lifeline-az-net-v1';

function decode(b64) {
  const bin = typeof Buffer !== 'undefined' ? Buffer.from(b64, 'base64')
    : Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const bytes = new Uint8Array(bin.length);
  bytes.set(bin);
  return new Float32Array(bytes.buffer, 0, bytes.length / 4);
}

export function tensorShapes(H, L, F = NODE_FEATURES, G = GLOBAL_FEATURES, R = RELATIONS) {
  const s = { 'inp.weight': [H, F + G], 'inp.bias': [H] };
  for (let l = 0; l < L; l++) { s[`layers.${l}.weight`] = [H, (2 + R) * H]; s[`layers.${l}.bias`] = [H]; }
  Object.assign(s, {
    'pol1.weight': [H, 3 * H], 'pol1.bias': [H], 'pol2.weight': [1, H], 'pol2.bias': [1],
    'pass1.weight': [H, 2 * H + G], 'pass1.bias': [H], 'pass2.weight': [1, H], 'pass2.bias': [1],
    'val1.weight': [H, 2 * H + G], 'val1.bias': [H], 'val2.weight': [1, H], 'val2.bias': [1],
    'score2.weight': [1, H], 'score2.bias': [1], 'own.weight': [1, H], 'own.bias': [1],
  });
  return s;
}

/** Build a forward function from a parsed weight document. */
export function createAzNet(doc) {
  if (!doc || doc.schema !== AZ_NET_SCHEMA) throw new Error('Unexpected AZ net schema');
  const { H, L } = doc, F = NODE_FEATURES, G = GLOBAL_FEATURES, R = RELATIONS;
  if (doc.F !== F || doc.G !== G || doc.R !== R) throw new Error('Feature layout mismatch');
  const shapes = tensorShapes(H, L);
  const w = {};
  for (const [name, shape] of Object.entries(shapes)) {
    const t = doc.tensors?.[name];
    if (!t) throw new Error(`Missing tensor ${name}`);
    const data = decode(t);
    if (data.length !== shape.reduce((a, b) => a * b, 1)) throw new Error(`Bad tensor size ${name}`);
    for (const x of data) if (!Number.isFinite(x)) throw new Error(`Nonfinite tensor ${name}`);
    w[name] = data;
  }
  const Z = (2 + R) * H;
  let ws = null;
  const alloc = n => ({
    n, h: new Float32Array(n * H), t: new Float32Array(n * H), msg: new Float32Array(H),
    mean: new Float32Array(H), max: new Float32Array(H), g: new Float32Array(H), x: new Float32Array(F + G),
    head: new Float32Array(H), ctx: new Float32Array(H), deg: new Int16Array(R * n), nb: null,
  });
  if (H % 4 !== 0) throw new Error('Hidden width must be a multiple of 4');
  // out[o] += sum_k W[o, col0 + k] * v[voff + k] for k < len (len % 4 == 0, row stride `stride`).
  function matAdd(W, stride, col0, v, voff, len, out, outOff, rows) {
    for (let o = 0; o < rows; o++) {
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0, b = o * stride + col0, p = voff;
      const end = b + len;
      for (; b < end; b += 4, p += 4) {
        s0 += W[b] * v[p]; s1 += W[b + 1] * v[p + 1]; s2 += W[b + 2] * v[p + 2]; s3 += W[b + 3] * v[p + 3];
      }
      out[outOff + o] += (s0 + s1) + (s2 + s3);
    }
  }
  function forward(enc) {
    const n = enc.n;
    if (!ws || ws.n !== n) ws = alloc(n);
    const { h, t, msg, mean, max, g, x, head, ctx } = ws;
    // Neighbor lists per relation (undirected pairs).
    const lists = enc.relations.map(pairs => {
      const adj = Array.from({ length: n }, () => []);
      // Deduplicated undirected neighbors (a line point can lie on two paths to one endpoint);
      // matches the dense 0/1 adjacency used in training.
      for (let k = 0; k < pairs.length; k += 2) {
        const a = pairs[k], b = pairs[k + 1];
        if (!adj[a].includes(b)) adj[a].push(b);
        if (!adj[b].includes(a)) adj[b].push(a);
      }
      return adj;
    });
    const Wi = w['inp.weight'], bi = w['inp.bias'];
    for (let i = 0; i < n; i++) {
      // Same 1/255 quantization as the training shards (az-prepare.mjs).
      for (let k = 0; k < F; k++) x[k] = Math.round(Math.min(1, Math.max(0, enc.nodes[i * F + k])) * 255) / 255;
      for (let k = 0; k < G; k++) x[F + k] = enc.glob[k];
      for (let o = 0; o < H; o++) {
        let s = bi[o];
        const base = o * (F + G);
        for (let k = 0; k < F + G; k++) s += Wi[base + k] * x[k];
        h[i * H + o] = s > 0 ? s : 0;
      }
    }
    for (let l = 0; l < L; l++) {
      const W = w[`layers.${l}.weight`], b = w[`layers.${l}.bias`];
      // Global mean context, shared by all nodes.
      g.fill(0);
      for (let i = 0; i < n; i++) for (let c = 0; c < H; c++) g[c] += h[i * H + c];
      for (let c = 0; c < H; c++) g[c] /= n;
      ctx.set(b);
      matAdd(W, Z, (1 + R) * H, g, 0, H, ctx, 0, H);
      for (let i = 0; i < n; i++) {
        const out = t.subarray(i * H, i * H + H);
        out.set(ctx);
        matAdd(W, Z, 0, h, i * H, H, out, 0, H);
        for (let r = 0; r < R; r++) {
          const nb = lists[r][i];
          if (!nb.length) continue;
          msg.fill(0);
          for (const j of nb) for (let c = 0; c < H; c++) msg[c] += h[j * H + c];
          const inv = 1 / nb.length;
          for (let c = 0; c < H; c++) msg[c] *= inv;
          matAdd(W, Z, (1 + r) * H, msg, 0, H, out, 0, H);
        }
      }
      for (let k = 0; k < n * H; k++) { const v = t[k]; h[k] += v > 0 ? v : 0; }
    }
    mean.fill(0); max.fill(-Infinity);
    for (let i = 0; i < n; i++) for (let c = 0; c < H; c++) {
      const v = h[i * H + c]; mean[c] += v; if (v > max[c]) max[c] = v;
    }
    for (let c = 0; c < H; c++) mean[c] /= n;
    // Policy: pol1 [h_i, mean, max] -> shared pooled part computed once.
    const P1 = w['pol1.weight'], p1b = w['pol1.bias'], P2 = w['pol2.weight'], p2b = w['pol2.bias'][0];
    ctx.set(p1b);
    matAdd(P1, 3 * H, H, mean, 0, H, ctx, 0, H);
    matAdd(P1, 3 * H, 2 * H, max, 0, H, ctx, 0, H);
    const logits = new Float32Array(n + 1), own = new Float32Array(n);
    const Ow = w['own.weight'], ob = w['own.bias'][0];
    for (let i = 0; i < n; i++) {
      head.set(ctx);
      matAdd(P1, 3 * H, 0, h, i * H, H, head, 0, H);
      let s = p2b, so = ob;
      for (let c = 0; c < H; c++) { const v = head[c]; if (v > 0) s += P2[c] * v; so += Ow[c] * h[i * H + c]; }
      logits[i] = s; own[i] = Math.tanh(so);
    }
    const pooled = new Float32Array(2 * H + G);
    pooled.set(mean, 0); pooled.set(max, H); pooled.set(enc.glob, 2 * H);
    const dense = (Wn, bn, outLen) => {
      const W1 = w[`${Wn}.weight`], b1 = w[`${Wn}.bias`], out = new Float32Array(outLen);
      for (let o = 0; o < outLen; o++) {
        let s = b1[o];
        for (let k = 0; k < pooled.length; k++) s += W1[o * pooled.length + k] * pooled[k];
        out[o] = s > 0 ? s : 0;
      }
      return out;
    };
    const ph = dense('pass1', null, H), vh = dense('val1', null, H);
    let pass = w['pass2.bias'][0], value = w['val2.bias'][0], score = w['score2.bias'][0];
    const PW = w['pass2.weight'], VW = w['val2.weight'], SW = w['score2.weight'];
    for (let c = 0; c < H; c++) { pass += PW[c] * ph[c]; value += VW[c] * vh[c]; score += SW[c] * vh[c]; }
    logits[n] = pass;
    return { logits, value: Math.tanh(value), score, own };
  }
  return Object.freeze({ H, L, forward, sha256: doc.sha256 ?? null, label: doc.label ?? null });
}

/** Deterministic random weights for parity tests and gen-0 placeholders. */
export function randomAzNetDoc(H = 64, L = 4, seed = 1, scale = 0.15) {
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 - 0.5; };
  const tensors = {};
  for (const [name, shape] of Object.entries(tensorShapes(H, L))) {
    const n = shape.reduce((a, b) => a * b, 1), arr = new Float32Array(n);
    const fan = shape.length > 1 ? shape[1] : 1;
    for (let i = 0; i < n; i++) arr[i] = rnd() * 2 * scale * Math.sqrt(3 / fan) * (shape.length > 1 ? 1 : 0.2);
    tensors[name] = Buffer.from(arr.buffer).toString('base64');
  }
  return { schema: AZ_NET_SCHEMA, H, L, F: NODE_FEATURES, G: GLOBAL_FEATURES, R: RELATIONS, tensors, label: `random-${seed}` };
}
