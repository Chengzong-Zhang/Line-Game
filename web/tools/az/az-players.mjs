// Uniform players for AZ arenas: new AZ search, product Minimax (real AIWorker),
// and the pinned native-PV candidates (d0 / G2 / 44ae) with their frozen search.
// Every decision returns a native action index (n = PASS) plus evidence.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { serializeEngineState, captureWorkerRequest, isWorkerResultForRequest } from '../../web前端/AIStateProtocol.js';
import { geometry } from './az-features.mjs';
import { createAzNet } from './az-net.mjs';
import { azSearch, createEvaluator, mulberry32 } from './az-mcts.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export async function loadAzNet(path, expectedSha = null) {
  const bytes = await readFile(path);
  const digest = sha256(bytes);
  if (expectedSha && digest !== expectedSha) throw new Error(`AZ net hash mismatch ${path}`);
  const doc = JSON.parse(bytes.toString('utf8'));
  return Object.freeze({ ...createAzNet(doc), fileSha256: digest });
}

async function azPlayer(spec) {
  const net = spec.net ? await loadAzNet(spec.net, spec.netSha256 ?? null) : null;
  const evaluator = createEvaluator({ net, netWeight: net ? (spec.netWeight ?? 1) : 0, scoreWeight: spec.scoreWeight ?? 0.2 });
  const rng = mulberry32(spec.seed ?? 1);
  return {
    label: spec.label ?? (net ? `az:${net.fileSha256.slice(0, 8)}` : 'az:heuristic'),
    identity: { type: 'az', net: net?.fileSha256 ?? null, netWeight: spec.netWeight ?? (net ? 1 : 0), sims: spec.sims, timeMs: spec.timeMs ?? null },
    async decide(engine) {
      const s = azSearch(engine, evaluator, { sims: spec.sims ?? 800, timeMs: spec.timeMs ?? 9000,
        cPuct: spec.cPuct ?? 1.5, rootCoverage: true, rng });
      return { index: s.best, meta: { sims: s.simulations, ms: Math.round(s.elapsedMs), rootValue: +s.rootValue.toFixed(4),
        nodes: s.nodes, depth: s.maxDepth } };
    },
    async close() {},
  };
}

const workerAdapter = `const {parentPort,workerData}=require('node:worker_threads');globalThis.self={postMessage:m=>parentPort.postMessage(m)};import(workerData.url).then(()=>self.onmessage({data:workerData.request})).catch(e=>{throw e});`;

/** Product Minimax through the real AIWorker module (fresh worker per request, as in arena v8). */
async function minimaxPlayer(spec) {
  const url = new URL('../../web前端/AIWorker.js', import.meta.url).href;
  let counter = 0;
  return {
    label: spec.label ?? `minimax-d${spec.depth}`,
    identity: { type: 'minimax', depth: spec.depth, timeLimitMs: spec.timeLimitMs },
    async decide(engine) {
      const id = `az-arena-${process.pid}-${++counter}`;
      const state = serializeEngineState(engine), request = captureWorkerRequest(engine, id);
      const started = performance.now();
      const w = new Worker(workerAdapter, { eval: true, workerData: { url, request: {
        type: 'COMPUTE', requestId: id, serializedState: state, aiPlayer: engine.currentPlayer, topN: 1,
        enableProgress: true, strategy: 'minimax', depth: spec.depth, timeLimitMs: spec.timeLimitMs } } });
      try {
        const m = await new Promise((done, fail) => {
          const timer = setTimeout(() => fail(new Error('minimax timeout')), (spec.hardTimeoutMs ?? 10000));
          w.on('message', msg => { if (msg.type === 'RESULT') { clearTimeout(timer); done(msg); }
            else if (msg.type === 'ERROR') { clearTimeout(timer); fail(new Error(`minimax error ${msg.error ?? ''}`)); } });
          w.on('error', e => { clearTimeout(timer); fail(e); });
        });
        if (!isWorkerResultForRequest(engine, request, m)) throw new Error('minimax result identity mismatch');
        const move = m.moves?.[0], g = geometry(engine);
        if (!move) throw new Error('minimax returned no move');
        const index = move.type === 'pass' || move.point === null ? g.n : g.keyToIdx.get(`${move.point[0]},${move.point[1]}`);
        const st = m.searchStats ?? {};
        return { index, meta: { ms: Math.round(performance.now() - started), completedDepth: st.completedDepth ?? null,
          partial: st.partial ?? null, algorithm: st.algorithm ?? null, decisionSource: st.decisionSource ?? null } };
      } finally { await w.terminate(); }
    },
    async close() {},
  };
}

/** Pinned native-PV candidate with the frozen final-transfer search settings (search v1 + inference v3). */
async function nativePvPlayer(spec) {
  const { createPinnedTrainedNativePolicyValueReferenceV3 } = await import('../native-policy-value-trained-inference-v3.mjs');
  const { createNativePolicyValueSearchEvaluator } = await import('../native-policy-value-search-evaluator-v1.mjs');
  const { searchNativePolicyValue } = await import('../native-policy-value-search-v1.mjs');
  const bytes = new Uint8Array(await readFile(spec.candidatePath));
  const reference = await createPinnedTrainedNativePolicyValueReferenceV3(bytes, spec.candidateSha256);
  const evaluator = createNativePolicyValueSearchEvaluator(reference, { testOnly: false });
  return {
    label: spec.label ?? `nativepv:${spec.candidateSha256.slice(0, 8)}`,
    identity: { type: 'nativepv', candidateSha256: spec.candidateSha256, searchTimeMs: spec.searchTimeMs ?? 7500 },
    async decide(engine) {
      const started = performance.now();
      const r = searchNativePolicyValue(engine, evaluator, { testOnly: false, maxSimulations: spec.maxSimulations ?? 1024,
        maxNodes: spec.maxNodes ?? 2048, maxDepth: spec.maxDepth ?? 16, timeMs: spec.searchTimeMs ?? 7500,
        proofTimeMs: spec.proofTimeMs ?? 75, cPuct: spec.cPuct ?? 1.4, priorMix: spec.priorMix ?? 0.05,
        forceRootCoverage: true, proveLeafPassWins: true });
      return { index: r.selected_index, meta: { ms: Math.round(performance.now() - started),
        sims: r.budget?.simulations ?? null, source: r.decision_source } };
    },
    async close() {},
  };
}

export async function createPlayer(spec) {
  if (spec.type === 'az') return azPlayer(spec);
  if (spec.type === 'minimax') return minimaxPlayer(spec);
  if (spec.type === 'nativepv') return nativePvPlayer(spec);
  throw new Error(`Unknown player type ${spec.type}`);
}

export const KNOWN_OPPONENTS = Object.freeze({
  M3: { type: 'minimax', depth: 3, timeLimitMs: 7500, label: 'M3' },
  M4: { type: 'minimax', depth: 4, timeLimitMs: 7500, label: 'M4' },
});
