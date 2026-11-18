import { createHash } from 'node:crypto';

const check = (ok, message) => { if (!ok) throw new Error(message); };
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

// Incomplete searches and exact-proof shortcuts have no visit-distribution target.
export function isNativeSearchSamplingEligible(search) {
  return search?.decision_source === 'PUCT_APPROX_VISITS'
    && search.budget?.rootCoverageComplete === true
    && Array.isArray(search.roots) && search.roots.length > 0
    && search.roots.every(row => Number.isSafeInteger(row.visits) && row.visits >= 1);
}

export function sampleNativeSearchAction({ search, runSeed, gameId, decisionIndex, stateSha256 }) {
  check(Number.isSafeInteger(runSeed) && typeof gameId === 'string' && gameId.length > 0
    && Number.isSafeInteger(decisionIndex) && decisionIndex >= 0 && hex(stateSha256)
    && search?.root_state_sha256 === stateSha256 && isNativeSearchSamplingEligible(search)
    && Array.isArray(search.legal_mask) && search.legal_mask.length > 0
    && search.legal_mask.every(value => typeof value === 'boolean') && search.legal_mask.at(-1) === true,
  'Invalid or incomplete native search sampling request');
  const legal = search.legal_mask.flatMap((allowed, index) => allowed ? [index] : []);
  check(search.roots.length === legal.length && search.roots.every((row, index) => row.index === legal[index]
    && row.action && (row.index === search.legal_mask.length - 1
      ? row.action.type === 'pass' && row.action.point === null
      : row.action.type === 'move' && Array.isArray(row.action.point) && row.action.point.length === 2
        && row.action.point.every(Number.isInteger))), 'Search roots do not match native legal actions');
  const total = search.roots.reduce((sum, row) => sum + row.visits, 0);
  check(Number.isSafeInteger(total) && total > 0, 'Invalid visit total');
  const version = 'sha256_uint52_cdf_v1';
  const draw = createHash('sha256').update(JSON.stringify([version, runSeed, gameId, decisionIndex, stateSha256])).digest('hex');
  const numerator = BigInt(`0x${draw.slice(0, 13)}`) * BigInt(total), denominator = 1n << 52n;
  let cumulative = 0, selected = null;
  for (const row of search.roots) {
    cumulative += row.visits;
    if (numerator < BigInt(cumulative) * denominator) { selected = row; break; }
  }
  check(selected, 'Visit distribution sampling failed');
  return { action: { type: selected.action.type, point: selected.action.point === null ? null : [...selected.action.point] },
    selection: { schema: 'lifeline-native-search-sampling-v1', method: version, run_seed: runSeed,
      game_id: gameId, decision_index: decisionIndex, state_sha256: stateSha256,
      draw_sha256: draw, sampled_index: selected.index } };
}
