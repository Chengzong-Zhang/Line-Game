// Isolated offline arena decision. Never changes product routing or admits a model.
import { parentPort, workerData } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { engineFromTrainingState } from './defensive-training-data-v1.mjs';
import { encodeDefensiveNeuralPosition } from './defensive-neural-encoder-v1.mjs';
import { defensiveNeuralScores } from './defensive-neural-inference-v1.mjs';
import { fastPolicyCandidates } from '../web前端/MultiplayerSearch.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const bytes = await readFile(workerData.candidatePath);
if (sha(bytes) !== workerData.candidateSha256) throw Error('Relation candidate drift');
const candidate = JSON.parse(bytes).body;
const engine = engineFromTrainingState(workerData.state);
const before = digest(serializeEngineState(engine));
if (before !== workerData.stateHash) throw Error('Relation worker state mismatch');
const moves = fastPolicyCandidates(engine).map(move => ({ point: move.point, features: [...move.features, 0] }));
moves.push({ point: null, features: [...Array(16).fill(0), 1] });
const observation = encodeDefensiveNeuralPosition(engine, moves);
const scores = defensiveNeuralScores(candidate, observation).logits;
let selected = -1;
for (let i = 0; i < scores.length; i++) {
  if (observation.legal[i] && (selected < 0 || scores[i] > scores[selected])) selected = i;
}
if (selected < 0 || digest(serializeEngineState(engine)) !== before) throw Error('Relation decision corrupted engine state');
const point = selected === engine.validPositions.length ? null : [...engine.validPositions[selected]];
parentPort.postMessage({ requestId: workerData.requestId, stateHash: before, actor: engine.currentPlayer,
  candidateSha256: sha(bytes), selectedIndex: selected, point,
  legalMaskSha256: digest(observation.legal), logitsSha256: digest(scores) });
