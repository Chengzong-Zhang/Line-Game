// Module worker: replays the action history natively, then runs the AZ search.
import { newProductEngine } from '../az/az-features.mjs';
import { createAzNet } from '../az/az-net.mjs';
import { azSearch, createEvaluator, applyIndex, mulberry32 } from '../az/az-mcts.mjs';

let loaded = { url: undefined, evaluator: null };
self.onmessage = async ({ data }) => {
  try {
    if (loaded.url !== data.model.url) {
      let net = null;
      if (data.model.url) net = createAzNet(await (await fetch(data.model.url, { cache: 'no-store' })).json());
      loaded = { url: data.model.url, evaluator: createEvaluator({ net, netWeight: net ? (data.model.netWeight ?? 1) : 0, scoreWeight: 0.2 }) };
    }
    const e = newProductEngine();
    for (const i of data.history) applyIndex(e, i);
    const s = azSearch(e, loaded.evaluator, { sims: data.sims, timeMs: data.timeMs, rootCoverage: true, rng: mulberry32(data.seed) });
    self.postMessage({ id: data.id, index: s.best, sims: s.simulations, ms: Math.round(s.elapsedMs), value: s.rootValue,
      top: s.rows.slice().sort((a, b) => b.n - a.n).slice(0, 3).map(r => ({ idx: r.idx, n: r.n, q: r.q })) });
  } catch (err) { self.postMessage({ id: data.id, error: String(err?.message ?? err) }); }
};
