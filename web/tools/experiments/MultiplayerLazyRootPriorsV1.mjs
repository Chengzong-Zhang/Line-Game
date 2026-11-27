// Isolated adapter. Only a completely collected native-legal root set may use
// the original evaluator's normalized priors. Partial collection keeps logits.
import { serializeEngineState } from '../../web前端/AIStateProtocol.js';
import { selectLazyMultiplayerArgmax } from './MultiplayerLazyGnnArgmaxV1.mjs';

const key = point => point === null ? 'PASS' : point.join(',');
const snapshot = engine => {
  // Remove the optional serialized key first so default and explicit homes
  // have the same property order as well as the same values.
  const { initialPositions: _optionalHomes, ...state } = serializeEngineState(engine);
  return JSON.stringify({ ...state, initialPositions: engine.initialPositions });
};
const order = (a, b) => a.point[1] - b.point[1] || a.point[0] - b.point[0];

export function prepareLazyMultiplayerRootPriors(model, source, options = {}) {
  const identity = snapshot(source), evaluate = model.evaluate, spec = JSON.stringify(model.spec);
  const result = selectLazyMultiplayerArgmax(model, source, options);
  const logits = new Float32Array(result.pointScores), selectedKey = key(result.move.point);
  const rootPriorResolver = ({ source: actualSource, engine, roots, fallback }) => {
    if (snapshot(actualSource) !== identity || snapshot(engine) !== identity
        || model.evaluate !== evaluate || JSON.stringify(model.spec) !== spec)
      throw new Error('Lazy root-prior state, complete history, or model identity changed');
    if (!Array.isArray(roots) || !Array.isArray(fallback) || fallback.length !== 1
        || key(fallback[0].point) !== selectedKey)
      throw new Error('Lazy root-prior fallback contract changed');
    const seen = new Set(), legal = [];
    for (const root of roots) {
      const name = key(root.point);
      if (seen.has(name)) throw new Error('Duplicate lazy legal root');
      seen.add(name);
      if (root.point === null) continue;
      const actionIndex = engine._keyToIdx.get(name);
      if (!Number.isInteger(actionIndex) || !Number.isFinite(logits[actionIndex]))
        throw new Error('Invalid lazy legal root');
      legal.push({ point: root.point, actionIndex, logit: logits[actionIndex] });
    }
    // Original getLegalMoves walks validPositions, so preserve that exact sum
    // order instead of the preceding linear-policy order or logit order.
    legal.sort((a, b) => a.actionIndex - b.actionIndex);
    const maximum = Math.max(...legal.map(row => row.logit));
    const exp = legal.map(row => Math.exp(row.logit - maximum));
    const total = exp.reduce((sum, value) => sum + value, 0);
    const rootPriors = new Map();
    let best = null;
    for (let i = 0; i < legal.length; i++) {
      const row = { ...legal[i], prior: exp[i] / total };
      if (!Number.isFinite(row.prior)) throw new Error('Nonfinite resolved original prior');
      rootPriors.set(key(row.point), row.prior);
      if (!best || row.prior > best.prior || row.prior === best.prior && order(row, best) < 0) best = row;
    }
    if (key(best?.point ?? null) !== selectedKey)
      throw new Error('Complete root set disagrees with exact lazy GNN fallback');
    const restored = best
      ? { type: 'move', point: [...best.point], score: best.prior, prior: best.prior, visits: 1 }
      : { type: 'pass', point: null, score: 0, visits: 1 };
    return { rootPriors, fallback: [restored] };
  };
  return { ...result, rootPriorResolver };
}
