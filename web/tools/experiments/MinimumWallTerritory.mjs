// Isolated exact pruning experiment. No application module imports this file.
// See minimum-wall-territory-proof-v1.md for the closure/subtree argument.
export function createMinimumWallPruner(engine, bfs, source, fixedA, fixedB,
  friendlyKeys, enemyKeys, rowArea = null, statistics = null) {
  const points = engine.validPositions;
  const mandatory = new Map([[source, [source]]]);
  const commonAncestors = index => {
    if (!mandatory.has(index)) {
      const predecessors = bfs.pred[index] ?? [];
      if (!predecessors.length) return [];
      let common = [...commonAncestors(predecessors[0])];
      for (let i = 1; i < predecessors.length && common.length; i++) {
        const other = new Set(commonAncestors(predecessors[i]));
        common = common.filter(vertex => other.has(vertex));
      }
      common.push(index);
      mandatory.set(index, common);
    }
    return mandatory.get(index);
  };
  // Friendly nodes need not be boundary vertices. They can still be added to
  // a lower-bound wall: every valid final territory contains them, and the
  // flood-coverage closure is monotone and idempotent.
  const friends = [...friendlyKeys].map(key => engine._keyToIdx.get(key));
  if (friends.some(index => index === undefined)) return () => 0;
  const fixed = [fixedA, fixedB].map(wall => [...wall, ...friends.map(index => points[index])]);
  const enemies = enemyKeys ?? new Set();
  const empty = new Set();
  return (index, reversedPath, sides, areaLimit) => {
    const inherited = sides;
    const suffix = [...reversedPath, ...commonAncestors(index)].map(vertex => points[vertex]);
    for (let side = 0; side < 2; side++) {
      const bit = 1 << side;
      if (!(sides & bit)) continue;
      const limit = areaLimit ? areaLimit(bit) : Infinity;
      if (!enemies.size && limit === Infinity) continue;
      const wall = [...fixed[side], ...suffix];
      let area;
      if (rowArea) area = rowArea(wall, empty, enemies);
      else {
        const covered = engine._getCoveredPoints(wall);
        area = [...enemies].some(key => covered.has(key)) ? null : covered.size;
      }
      if (statistics) statistics.queries = (statistics.queries ?? 0) + 1;
      if (area === null || area >= limit) {
        sides &= ~bit;
        if (statistics) {
          const reason = area === null ? 'enemyExcludedSides' : 'areaExcludedSides';
          statistics[reason] = (statistics[reason] ?? 0) + 1;
        }
      }
    }
    if (statistics && inherited && !sides) statistics.excludedSubtrees = (statistics.excludedSubtrees ?? 0) + 1;
    return sides;
  };
}

function replaceOnce(source, before, after) {
  if (source.split(before).length !== 2) throw new Error(`Unexpected source for exact replacement: ${before.slice(0, 100)}`);
  return source.replace(before, after);
}

// A source transform preserves the engine's native-reference guards. Runtime
// monkey-patching would intentionally disable its other proven optimizations.
export function minimumWallEngineSource(source, { row = true } = {}) {
  source = source.replaceAll('\r\n', '\n');
  const helper = JSON.stringify(import.meta.url);
  const rowHelper = JSON.stringify(new URL('./RowTerritoryFlood.mjs', import.meta.url).href);
  source = `import { createMinimumWallPruner } from ${helper};\n${row ? `import { createRowTerritoryFlood } from ${rowHelper};\n` : ''}${source}`;
  source = replaceOnce(source,
    'sharedPaths = null, areaLimit = null) {',
    'sharedPaths = null, areaLimit = null, minimumWall = null) {');
  source = replaceOnce(source,
    '    const engine = this;\n    const reversedPath = [tgtIdx];',
    '    const minimumPruner = minimumWall ? createMinimumWallPruner(this, bfsResult, srcIdx, fixedA, fixedB, friendlyKeys, minimumWall.enemies, minimumWall.rowArea, minimumWall.statistics) : null;\n    const engine = this;\n    const reversedPath = [tgtIdx];');
  source = replaceOnce(source,
    '      if (index === srcIdx) {\n        if (sharedPaths) sharedPaths.emittedSides = sides;',
    '      if (minimumPruner && reversedPath.length > 1 && counts.get(index) >= 16) {\n        sides = minimumPruner(index, reversedPath, sides, areaLimit);\n        if (!sides) return;\n      }\n      if (index === srcIdx) {\n        if (sharedPaths) sharedPaths.emittedSides = sides;');
  source = replaceOnce(source,
    '    const useScalarValidation = useSharedValidation;',
    `    const useScalarValidation = useSharedValidation;\n    const minimumWallRowArea = ${row ? 'useSharedValidation ? createRowTerritoryFlood(this) : null' : 'null'};`);
  source = replaceOnce(source,
    '              ) : null)\n            : this._iterateTerritoryPaths',
    '              ) : null, useSharedValidation ? { enemies: enemyKeySet, rowArea: minimumWallRowArea, statistics: this._minimumWallStatistics } : null)\n            : this._iterateTerritoryPaths');
  return source;
}
