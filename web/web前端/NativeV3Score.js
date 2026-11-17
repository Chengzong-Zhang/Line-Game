import { GameEngine } from './GameEngine.js?v=20261029-unified-r1';

// Score only. The native flood fill mutates its scratch buffers, so shadow
// those buffers rather than touching the source engine, including on error.
export function nativeV3Areas(source) {
  if (!source || source.isTopologyBoard || source.playerCount !== 2
    || source.boardShape !== 'triangle' || source.rulesVersion !== 'territory-v3'
    || source.rootMode !== 'classic' || source.rootRulesVersion !== 'root-v1'
    || !Array.isArray(source.validPositions) || source.validPositions.length > 66
    || source.validPositions.length !== source.gridSize * (source.gridSize + 1) / 2
    || !(source.resignedPlayers instanceof Set) || source.resignedPlayers.size !== 0
    || source.activePlayers?.length !== 2 || new Set(source.activePlayers).size !== 2
    || !source.activePlayers.every(p => ['BLACK', 'WHITE'].includes(p))) {
    throw new Error('Unsupported native v3 scoring state');
  }
  const scratch = Object.create(source);
  for (const name of ['_bfsWall', '_bfsWater', '_bfsRequired', '_bfsQueue']) {
    const buffer = source[name];
    if (!ArrayBuffer.isView(buffer) || buffer.length < source.validPositions.length) {
      throw new Error('Invalid native flood-fill scratch');
    }
    scratch[name] = new buffer.constructor(buffer.length);
  }
  scratch._bfsEpoch = 0;
  return Object.fromEntries(source.activePlayers.map(player => {
    const owned = [...scratch._getPlayerNodes(player), ...scratch._getPlayerLines(player)];
    const enemy = scratch._getOpponents(player).flatMap(p => [
      ...scratch._getPlayerNodes(p), ...scratch._getPlayerLines(p),
    ]);
    const area = GameEngine.prototype._computeOwnedWallTerritory.call(scratch, owned, enemy).area;
    if (!Number.isFinite(area)) throw new Error('Invalid native v3 area');
    return [player, area];
  }));
}
