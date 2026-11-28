// Isolated source transformer. No application module imports this experiment.
import { minimumAreaDagPath, compareNativePathOrder, certifiesNativeMinimum } from './MinimumAreaDagPath.mjs';
import { validPickGeometry } from './PickAreaTerritory.mjs';
export { validPickGeometry };

// Probe BOTH sides without touching incumbent, wall memo or generator state.
// A null result leaves the caller's entire original family untouched.
export function certifyMinimumAreaPair(engine, bfs, source, target, polygon, i, j, sides, friendly, enemy, stats = null) {
  const bump = key => { if (stats) stats[key] = (stats[key] ?? 0) + 1; };
  bump('pairs');
  const results = [], lookupKey = polygon[i].join(',');
  const check = () => engine._keyToIdx.get(lookupKey); // Preserve the live scoring deadline hook.
  for (let side = 0; side < 2; side++) {
    if (!(sides & (1 << side))) continue;
    check();
    const arc = side ? polygon.slice(i, j + 1) : [...polygon.slice(j), ...polygon.slice(0, i + 1)];
    const proof = minimumAreaDagPath(engine.validPositions, bfs, source, target,
      arc.map(point => engine._keyToIdx.get(point.join(','))), { direction: side ? -1 : 1, check });
    if (!proof) { bump('noGeometricCertificate'); return null; }
    const path = proof.path.map(index => engine.validPositions[index]);
    // Keep the native polygon start, traversal and side order: future greedy
    // tightening rounds depend on this exact representation.
    const candidate = side ? [...polygon.slice(i, j + 1), ...path.slice(1, -1).reverse()]
      : [...polygon.slice(0, i), ...path, ...polygon.slice(j + 1)];
    if (candidate.length !== proof.perimeter || !engine._hasBoundaryCycle(candidate)) { bump('invalidCycle'); return null; }
    const area = engine._getValidatedTerritoryArea(candidate, friendly, enemy);
    if (!certifiesNativeMinimum(proof, area)) { bump(area === null ? 'nativeInvalid' : 'nativeAbovePick'); return null; }
    results.push({ side, candidate, proof });
  }
  if (!results.length) return null;
  results.sort((a, b) => compareNativePathOrder(a.proof, b.proof) || a.side - b.side);
  bump('certifiedPairs');
  return results;
}

const replaceOnce = (source, before, after) => {
  if (source.split(before).length !== 2) throw new Error(`Unexpected DAG shortcut insertion: ${before.slice(0, 80)}`);
  return source.replace(before, after);
};
export function minimumAreaDagEngineSource(source) {
  source = source.replaceAll('\r\n', '\n');
  source = `import { validPickGeometry, certifyMinimumAreaPair } from ${JSON.stringify(import.meta.url)};\n${source}`;
  source = replaceOnce(source, '    const useScalarValidation = useSharedValidation;',
    '    const useScalarValidation = useSharedValidation;\n    const useMinimumDag = useSharedValidation && validPickGeometry(this);');
  const insertion = `          if (useMinimumDag && usePerimeterBounds) {
            const certified = certifyMinimumAreaPair(this, bfsCache[i], srcIdx, tgtIdx, currentPoly, i, j,
              possibleSides(), friendlyNodeKeys, enemyKeySet, this._minimumDagStatistics);
            if (certified) {
              for (const result of certified) considerFullyValidatedCandidate(result.candidate);
              continue;
            }
          }
`;
  source = replaceOnce(source, '          const paths = usePathEnvelope\n', `${insertion}          const paths = usePathEnvelope\n`);
  return source;
}
