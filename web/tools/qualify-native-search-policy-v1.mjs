// Approximate search targets, deliberately separate from exact defensive-teacher labels.
import { GameEngine } from '../web前端/GameEngine.js';
import { extractTerminalTargets } from './terminal-selfplay-targets-v1.mjs';
import { sampleNativeSearchAction } from './native-search-sampling-v1.mjs';

const check = (ok, message) => { if (!ok) throw new Error(message); };
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const integer = value => Number.isSafeInteger(value) && value >= 0;
const finite = value => typeof value === 'number' && Number.isFinite(value);

export function qualifyNativeSearchPolicy(trajectory, evidence, { trajectorySha256 } = {}) {
  check(hex(trajectorySha256) && evidence?.schema === 'lifeline-native-search-policy-evidence-v1'
    && evidence.trajectory_sha256 === trajectorySha256 && evidence.source
    && ['config_sha256', 'arena_checkpoint_sha256', 'generator_source_sha256'].every(key => hex(evidence.source[key]))
    && evidence.source.config_sha256 === trajectory.source?.config_sha256
    && evidence.source.arena_checkpoint_sha256 === trajectory.source?.arena_checkpoint_sha256
    && evidence.source.search_source_hashes && typeof evidence.source.search_source_hashes === 'object'
    && !Array.isArray(evidence.source.search_source_hashes)
    && Object.keys(evidence.source.search_source_hashes).length > 0
    && Object.entries(evidence.source.search_source_hashes).every(([path, hash]) => hex(hash)
      && !path.includes('\\') && !path.includes(':') && path.split('/').every(p => p && p !== '.' && p !== '..'))
    && Array.isArray(evidence.decisions), 'Invalid search evidence identity');
  const extracted = extractTerminalTargets(trajectory);
  const positions = new GameEngine({ ...trajectory.settings, deferTerritoryUpdates: true }).validPositions;
  const n = positions.length, records = [], skipped = [];
  let previous = -1;
  for (const entry of evidence.decisions) {
    const i = entry?.decision_index, p = entry?.profile, m = entry?.worker_evidence, s = m?.search, b = s?.budget;
    check(integer(i) && i > previous && i < extracted.records.length, 'Invalid search decision index');
    previous = i;
    const row = extracted.records[i];
    check(p?.strategy === 'native-pv-puct-v1' && hex(p.candidateSha256)
      && typeof p.testOnly === 'boolean' && p.testOnly === (trajectory.settings.gridSize === 5)
      && integer(p.maxSimulations) && p.maxSimulations <= 10000
      && integer(p.maxNodes) && p.maxNodes > 0 && integer(p.maxDepth) && p.maxDepth > 0
      && finite(p.timeLimitMs) && p.timeLimitMs > 0 && p.timeLimitMs <= 10000
      && finite(p.searchTimeMs) && p.searchTimeMs >= 0 && p.searchTimeMs <= p.timeLimitMs
      && finite(p.proofTimeMs) && p.proofTimeMs >= 0 && p.proofTimeMs <= p.searchTimeMs
      && finite(p.cPuct) && p.cPuct > 0 && finite(p.priorMix) && p.priorMix >= 0 && p.priorMix <= 1
      && m.stateHash === row.state_sha256 && m.actor === row.actor
      && m.candidateSha256 === p.candidateSha256 && hex(m.candidateIdentity) && hex(m.embeddedBodySha256)
      && s?.schema === 'lifeline-native-policy-value-search-v1' && s.runtime_admitted === false
      && s.test_only === p.testOnly && s.policy_mask === false && s.policy_target === null
      && s.root_state_sha256 === row.state_sha256 && s.root_player === row.actor
      && same(s.legal_mask, row.legal_mask)
      && Array.isArray(s.roots) && b, `Search state/profile mismatch: ${i}`);
    const spec = Object.fromEntries(['searchTimeMs', 'maxSimulations', 'maxNodes', 'maxDepth', 'cPuct', 'priorMix', 'proofTimeMs']
      .map(key => [key, p[key]]));
    check(same(m.searchSpec, spec), `Search specification mismatch: ${i}`);
    const legal = row.legal_mask.flatMap((allowed, index) => allowed ? [index] : []);
    check(s.roots.length === legal.length && s.roots.every((r, j) => r.index === legal[j]
      && same(r.action, r.index === n ? { type: 'pass', point: null } : { type: 'move', point: positions[r.index] })
      && integer(r.visits) && finite(r.valueSum) && Math.abs(r.valueSum) <= r.visits + 1e-9
      && (r.prior === null || finite(r.prior) && r.prior >= 0 && r.prior <= 1)
      && integer(r.network_leaves) && integer(r.terminal_leaves) && integer(r.proven_leaves)
      && r.network_leaves + r.terminal_leaves + r.proven_leaves === r.visits), `Search root/count mismatch: ${i}`);
    const total = s.roots.reduce((sum, root) => sum + root.visits, 0);
    const visited = s.roots.filter(root => root.visits > 0).length;
    check(integer(b.simulations) && total === b.simulations && total <= p.maxSimulations
      && b.maxSimulations === p.maxSimulations && b.maxNodes === p.maxNodes && b.maxDepth === p.maxDepth
      && b.cPuct === p.cPuct && b.priorMix === p.priorMix
      && finite(b.timeMs) && b.timeMs >= 0 && b.timeMs <= p.searchTimeMs
      && b.proofTimeMs === Math.min(p.proofTimeMs, b.timeMs)
      && b.rootLegalActions === legal.length && b.rootVisitedActions === visited
      && b.rootCoverageComplete === (visited === legal.length)
      && b.forceRootCoverage === (p.maxSimulations > 0) && b.proveLeafPassWins === (p.maxSimulations > 0)
      && integer(b.nodes) && b.nodes > 0 && b.nodes <= p.maxNodes
      && typeof b.timedOut === 'boolean', `Search budget mismatch: ${i}`);
    check(integer(s.selected_index) && row.legal_mask[s.selected_index]
      && same(s.selected_action, s.selected_index === n
        ? { type: 'pass', point: null } : { type: 'move', point: positions[s.selected_index] }), `Selected root mismatch: ${i}`);
    if (s.decision_source !== 'PUCT_APPROX_VISITS') {
      skipped.push({ decision_index: i, reason: 'not_visit_search' }); continue;
    }
    check(total > 0 && s.roots.reduce((best, root) => root.visits > best.visits ? root : best).index === s.selected_index,
      `Search visit selection mismatch: ${i}`);
    if (visited !== legal.length) { skipped.push({ decision_index: i, reason: 'incomplete_root_coverage' }); continue; }
    if (entry.selection !== undefined) {
      check(Number.isSafeInteger(entry.selection.run_seed), `Invalid sampling seed: ${i}`);
      const sampled = sampleNativeSearchAction({ search: s, runSeed: entry.selection.run_seed,
        gameId: trajectory.game_id, decisionIndex: i, stateSha256: row.state_sha256 });
      check(same(sampled.selection, entry.selection) && same(sampled.action, row.action), `Search sampling mismatch: ${i}`);
    } else check(same(s.selected_action, row.action), `Search action mismatch: ${i}`);
    const target = Array(n + 1).fill(0);
    for (const root of s.roots) target[root.index] = root.visits / total;
    records.push({ decision_index: i, actor: row.actor, source_state_sha256: row.state_sha256,
      state: structuredClone(row.state), legal_mask: [...row.legal_mask], policy_mask: true, policy_target: target,
      value_mask: row.value_mask, value_target: row.value_target,
      search_target: { method: 'root_visits_temperature_1', approximate: true, total_visits: total,
        roots: s.roots.map(root => ({ index: root.index, visits: root.visits })) } });
  }
  return { schema: 'lifeline-qualified-native-search-policy-v1', records, skipped,
    source_claims: structuredClone(evidence.source), outcome: extracted.outcome,
    limitation: 'Completed visits are approximate search preferences, not exact teacher values or a strength guarantee. '
      + 'Mandatory first visits may leave a nearly uniform target. Timed search may use fewer simulations than requested.' };
}
