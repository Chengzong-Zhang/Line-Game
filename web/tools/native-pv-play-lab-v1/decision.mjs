import { serializeEngineState } from '../../web前端/AIStateProtocol.js';
import { engineFromRelationState } from '../relation-play-lab-20261118/state.mjs';
import { createNativePolicyValueSearchEvaluator } from '../native-policy-value-search-evaluator-v1.mjs';
import { searchNativePolicyValue } from '../native-policy-value-search-v1.mjs';

// Browser bundle reuses the native search with only its Node primitives
// replaced by portable equivalents at packaging time.
export function nativePvPlayDecision(reference, state, search, timeMs) {
  const inputBefore = JSON.stringify(state), engine = engineFromRelationState(state);
  const before = JSON.stringify(serializeEngineState(engine));
  const evaluator = createNativePolicyValueSearchEvaluator(reference, { testOnly: false });
  try {
    const result = searchNativePolicyValue(engine, evaluator, {
      testOnly: false, maxSimulations: search.maxSimulations, maxNodes: search.maxNodes,
      maxDepth: search.maxDepth, timeMs, proofTimeMs: Math.min(search.proofTimeMs, timeMs),
      cPuct: search.cPuct, priorMix: search.priorMix, forceRootCoverage: true, proveLeafPassWins: true,
    });
    if (result.root_player !== state.currentPlayer || result.runtime_admitted !== false
      || result.test_only !== false || result.policy_mask !== false || result.policy_target !== null
      || !Number.isInteger(result.selected_index) || !result.legal_mask[result.selected_index])
      throw new Error('Invalid native search result');
    return { point: result.selected_action.point, selectedIndex: result.selected_index,
      positionRevision: state.positionRevision, rulesVersion: state.rulesVersion,
      protectionRule: state.protectionRule, currentPlayer: state.currentPlayer,
      rootStateIdentity: state.rootStateIdentity, legal: result.legal_mask,
      decisionSource: result.decision_source, searchStats: result };
  } finally {
    if (JSON.stringify(serializeEngineState(engine)) !== before || JSON.stringify(state) !== inputBefore)
      throw new Error('Native search changed the source state');
  }
}
