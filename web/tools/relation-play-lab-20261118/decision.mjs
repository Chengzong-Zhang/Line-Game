// Isolated decision: same native candidates, encoder, numerical inference and
// lowest-native-index tie break as relation-arena-worker-20261118.mjs.
import { fastPolicyCandidates } from '../../web前端/MultiplayerSearch.js';
import { serializeEngineState } from '../../web前端/AIStateProtocol.js';
import { encodeDefensiveNeuralPosition } from '../defensive-neural-encoder-v1.mjs';
import { defensiveNeuralScores } from '../defensive-neural-inference-v1.mjs';
import { engineFromRelationState } from './state.mjs';

export function relationPlayDecision(candidate, state) {
  const inputBefore = JSON.stringify(state);
  const engine = engineFromRelationState(state);
  const before = JSON.stringify(serializeEngineState(engine));
  try {
    const moves = fastPolicyCandidates(engine).map(move => ({ point: move.point, features: [...move.features, 0] }));
    moves.push({ point: null, features: [...Array(16).fill(0), 1] });
    const observation = encodeDefensiveNeuralPosition(engine, moves);
    if (engine.validPositions.length !== 66) throw new Error('Expected PASS index 66');
    const logits = defensiveNeuralScores(candidate, observation).logits;
    let selectedIndex = -1;
    for (let i = 0; i < logits.length; i++) {
      if (observation.legal[i] && (selectedIndex < 0 || logits[i] > logits[selectedIndex])) selectedIndex = i;
    }
    if (selectedIndex < 0) throw new Error('No legal relation decision');
    return { point: selectedIndex === 66 ? null : [...engine.validPositions[selectedIndex]], selectedIndex,
      logits, legal: observation.legal, positionRevision: engine.positionRevision,
      rulesVersion: engine.rulesVersion, protectionRule: engine.protectionRule,
      currentPlayer: engine.currentPlayer, rootStateIdentity: state.rootStateIdentity };
  } finally {
    if (JSON.stringify(serializeEngineState(engine)) !== before || JSON.stringify(state) !== inputBefore)
      throw new Error('Relation decision corrupted state');
  }
}
