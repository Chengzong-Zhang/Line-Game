// Experiment-only route. Numerical verification authorizes measurement, not
// teacher qualification, strength claims, or ordinary product admission.
import { createMediumRuntime } from '../../web前端/MultiplayerRuntime.js';
import { checkIsolatedUltimateResearch } from '../../web前端/MultiplayerUltimateAdmission.js?v=20261023-admission1';
import { prepareLazyMultiplayerRootPriors } from './MultiplayerLazyRootPriorsV1.mjs';
import { MultiplayerRolloutAI } from './MultiplayerHeuristicCandidateRolloutV2.mjs';

export const HEURISTIC_CANDIDATE_RUNTIME_ID = 'multiplayer-ultimate-heuristic-unqualified-v2-experiment';
export const HEURISTIC_CANDIDATE_ALGORITHM = 'heuristic-v2-lazy-gnn-anytime-v1';
const SOURCE_MODEL_ID = 'multiplayer-ultimate-heuristic-unqualified-v2-candidate';
const FLAGS = Object.freeze({ teacherQualified: false, strengthVerified: false, productionPromoted: false, candidateOnly: true });
const HEX = /^[a-f0-9]{64}$/;
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const context = engine => JSON.stringify({ rulesVersion: engine.rulesVersion, gridSize: engine.gridSize,
  playerCount: engine.playerCount, boardShape: engine.boardShape, activePlayers: engine.activePlayers,
  startPlayer: engine.startPlayer, initialPositions: engine.initialPositions });
function validateEngine(engine) {
  assert(engine?.rulesVersion === 'territory-v2' && [3,4,5,6].includes(engine.playerCount)
    && Number.isInteger(engine.gridSize) && engine.gridSize >= 5 && engine.gridSize <= 15
    && engine.boardShape === (engine.playerCount === 3 ? 'triangle' : 'hexagon'), 'Unsupported candidate board context');
}
export class CandidateInferenceDeadlineError extends Error {
  constructor() {
    super('Exact candidate GNN argmax did not complete inside the common 650 ms decision budget');
    this.name = 'CandidateInferenceDeadlineError'; this.code = 'CANDIDATE_INFERENCE_DEADLINE';
  }
}
export async function loadHeuristicCandidateRuntime(engine, { model, experimentIdentity, candidateIdentity, variant } = {}) {
  validateEngine(engine);
  assert(variant === 'heuristic', 'Candidate runtime requires explicit heuristic variant');
  assert(HEX.test(experimentIdentity ?? ''), 'Missing frozen experiment identity');
  const admission = checkIsolatedUltimateResearch({ entry: 'isolated-experiment', isolated: true,
    candidateOnly: true, productionPromoted: false, experimentIdentity, modelId: HEURISTIC_CANDIDATE_RUNTIME_ID });
  assert(admission.allowed && admission.persistAsProductChoice === false, 'Isolated candidate research admission denied');
  assert(model?.spec && typeof model.evaluate === 'function', 'Missing candidate model');
  const expectedKeys = ['sourceModelId','assetSha256','trainingIdentity','selectedStep','numericalVerificationSha256',
    'outputManifestSha256','numericalStatus',...Object.keys(FLAGS)].sort();
  assert(candidateIdentity && JSON.stringify(Object.keys(candidateIdentity).sort()) === JSON.stringify(expectedKeys), 'Invalid candidate identity fields');
  for (const name of ['assetSha256','trainingIdentity','numericalVerificationSha256','outputManifestSha256'])
    assert(HEX.test(candidateIdentity[name] ?? ''), `Invalid candidate identity ${name}`);
  for (const [name, value] of Object.entries(FLAGS)) {
    assert(candidateIdentity[name] === value && model.spec[name] === value, `Invalid candidate flag ${name}`);
  }
  assert(candidateIdentity.sourceModelId === SOURCE_MODEL_ID && model.spec.id === SOURCE_MODEL_ID, 'Candidate source model identity mismatch');
  assert(candidateIdentity.numericalStatus === 'PASS_UNQUALIFIED_HEURISTIC_V2_NUMERICS', 'Numerically verified candidate required');
  assert(model.spec.status === 'TRAINED_UNQUALIFIED_HEURISTIC_CANDIDATE', 'Candidate model status mismatch');
  assert(model.spec.asset_sha256 === candidateIdentity.assetSha256 && model.spec.training?.identity === candidateIdentity.trainingIdentity
    && Number.isInteger(candidateIdentity.selectedStep) && candidateIdentity.selectedStep > 0
    && model.spec.training?.updates === candidateIdentity.selectedStep, 'Candidate training or asset identity mismatch');
  const boundContext = context(engine), evaluate = model.evaluate, specIdentity = JSON.stringify(model.spec);
  const identity = structuredClone(candidateIdentity);
  const medium = await createMediumRuntime(engine);
  // The same Medium linear policy drives both our continuation and the single
  // response. No opponent shortlist or learned value/PASS head enters scoring.
  const policy = structuredClone(medium.policySpec);
  assert(policy.weights?.length === 16 && policy.weights.every(Number.isFinite), 'Invalid Medium response policy');
  const ai = { lastSearch: null, getTopMoves(source, player = source.currentPlayer, topN = 5) {
    const started = performance.now(), deadline = started + 650;
    validateEngine(source);
    assert(context(source) === boundContext && source.currentPlayer === player, 'Candidate runtime board or acting player changed');
    assert(model.evaluate === evaluate && JSON.stringify(model.spec) === specIdentity, 'Candidate model identity changed');
    if (source.gameOver || topN <= 0) { this.lastSearch = null; return []; }
    const check = () => { if (performance.now() >= deadline) throw new CandidateInferenceDeadlineError(); };
    let prepared;
    try {
      check();
      prepared = prepareLazyMultiplayerRootPriors(model, source, { check });
    } catch (error) {
      this.lastSearch = { algorithm: HEURISTIC_CANDIDATE_ALGORITHM, commonBudgetMs: 650, elapsedMs: performance.now() - started,
        exactFallbackCompleted: false, inferenceDeadline: error.code === 'CANDIDATE_INFERENCE_DEADLINE',
        selectedEvaluation: 'none', ...FLAGS };
      throw error;
    }
    const inferenceMs = performance.now() - started;
    const search = new MultiplayerRolloutAI({ basePolicy: policy, responsePolicies: [policy],
      fallbackMove: prepared.move, rootPriorResolver: prepared.rootPriorResolver,
      fallbackKind: prepared.move.point === null ? 'no-legal-placement-pass' : 'gnn-placement-argmax',
      publishCompletedComparisons: true, rolloutPlies: [12,24,36], timeMs: 650 });
    // One budget begins before isolation, GNN, lazy native probes and root
    // normalization. Search never receives a fresh or minimum extra allowance.
    search.absoluteDeadline = deadline;
    const result = search.getTopMoves(source, player, topN);
    this.lastSearch = { ...search.lastSearch, algorithm: HEURISTIC_CANDIDATE_ALGORITHM,
      commonBudgetMs: 650, inferenceMs, elapsedMs: performance.now() - started, exactFallbackCompleted: true,
      lazyInference: prepared.stats, gnnFallbackPoint: prepared.move.point, ...FLAGS };
    return result;
  } };
  return { ai, modelInfo: { id: HEURISTIC_CANDIDATE_RUNTIME_ID, algorithmVersion: HEURISTIC_CANDIDATE_ALGORITHM,
    experimentIdentity, candidateIdentity: identity, sourceModelSpec: structuredClone(model.spec),
    responseModelId: medium.modelInfo.id, admission, evidenceTier: 'unqualified-candidate-experiment', ...FLAGS } };
}
