// Pure offline/online experiment helper. No Node, DOM, model, or territory dependency.
const check = (condition, message) => { if (!condition) throw new Error(message); };
// Pure, reusable evaluation. Callers supply the already computed native graph
// metrics; this function cannot trigger territory scoring or mutate an engine.
export function evaluateNonterminalTeacher(metrics, actor, alive, boardPointCount, {
  nodeWeight = 15 / 43, coverageWeight = 8 / 43, reachWeight = 20 / 43, valueTemperature = 0.12,
} = {}) {
  check(Number.isInteger(boardPointCount) && boardPointCount > 0 && Array.isArray(alive) && alive.length > 0
    && new Set(alive).size === alive.length && metrics?.[actor] && alive.every(player => metrics[player]), 'Invalid heuristic evaluation state');
  check([nodeWeight, coverageWeight, reachWeight, valueTemperature].every(Number.isFinite)
    && nodeWeight >= 0 && coverageWeight >= 0 && reachWeight >= 0 && nodeWeight + coverageWeight + reachWeight > 0
    && valueTemperature > 0, 'Invalid explicit heuristic evaluation weights');
  const heuristicStrengths = Object.fromEntries(Object.entries(metrics).map(([player, row]) => {
    check(['nodes', 'coverage', 'reach'].every(name => Number.isFinite(row[name]) && row[name] >= 0), 'Invalid heuristic graph counts');
    return [player, nodeWeight * row.nodes + coverageWeight * row.coverage + reachWeight * row.reach];
  }));
  const values = alive.map(player => heuristicStrengths[player]), maximum = Math.max(...values);
  const exp = values.map(value => Math.exp((value - maximum) / (boardPointCount * valueTemperature)));
  const heuristicValue = alive.includes(actor) ? exp[alive.indexOf(actor)] / exp.reduce((sum, value) => sum + value, 0) : 0;
  const heuristicMargin = (heuristicStrengths[actor] - Math.max(0, ...alive.filter(player => player !== actor).map(player => heuristicStrengths[player]))) / boardPointCount;
  return { heuristicValue, heuristicMargin, heuristicStrengths };
}

