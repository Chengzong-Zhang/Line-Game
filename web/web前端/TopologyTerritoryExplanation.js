/** Format the scoring engine's existing component certificate for replay UI. */
export function topologyTerritoryExplanation(snapshot, { language = 'zh', playerName = player => player } = {}) {
  if (!snapshot?.isTopologyBoard || snapshot.territoryPending) return [];
  const chinese = language === 'zh';
  const boundaryFree = snapshot.topology?.realBoundarySampleIds?.length === 0;
  const lines = [chinese
    ? boundaryFree
      ? '棋盘没有真实边界，当前规则计入不含敌方元素的区域分量。接缝副本按同一规范点计分。'
      : '接触真实边界的区域分量排除。接缝副本按同一规范点计分。'
    : boundaryFree
      ? 'This board has no real boundary. The current rule counts components without enemy pieces. Seam copies share one scoring point.'
      : 'Components touching a real boundary are excluded. Seam copies share one scoring point.'];
  for (const player of snapshot.players ?? []) {
    const territory = snapshot.territories?.[player];
    if (!Array.isArray(territory?.components) || !Number.isFinite(territory.ownedArea)) continue;
    const counted = territory.components.filter(component => component.counted).map(component => component.weight);
    const enemies = territory.components.filter(component => component.containsEnemy).map(component => component.weight);
    const boundary = territory.components.filter(component => component.touchesRealBoundary && !component.containsEnemy)
      .map(component => component.weight);
    const owner = playerName(player);
    const emptyAreas = counted.length ? counted.join(' + ') : '0';
    lines.push(chinese
      ? `${owner} 点线面积 ${territory.ownedArea}（${territory.nodeCount} 节点、${territory.linePointCount} 线点） + 空区域 ${emptyAreas} = ${territory.area}`
      : `${owner} node/line area ${territory.ownedArea} (${territory.nodeCount} nodes, ${territory.linePointCount} line points) + empty regions ${emptyAreas} = ${territory.area}`);
    if (enemies.length) lines.push(chinese
      ? `${owner} 含敌方元素的区域面积 ${enemies.join(' + ')}，整块排除。`
      : `${owner} regions containing enemy pieces have areas ${enemies.join(' + ')} and are excluded in full.`);
    if (boundary.length) lines.push(chinese
      ? `${owner} 触及真实边界的区域面积 ${boundary.join(' + ')}，整块排除。`
      : `${owner} regions touching a real boundary have areas ${boundary.join(' + ')} and are excluded in full.`);
  }
  return lines.length > 1 ? lines : [];
}
