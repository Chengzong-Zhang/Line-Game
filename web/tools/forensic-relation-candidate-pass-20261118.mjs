// One recorded candidate PASS, native alternatives, and at most one opponent
// PASS per branch. No search, training, or long-term outcome claims.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { fastPolicyCandidates } from '../web前端/MultiplayerSearch.js';
import { engineFromTrainingState, SOURCES } from './defensive-training-data-v1.mjs';
import { encodeDefensiveNeuralPosition } from './defensive-neural-encoder-v1.mjs';
import { defensiveNeuralScores } from './defensive-neural-inference-v1.mjs';
import { prepareRelationAssets } from './relation-arena-adapter-20261118.mjs';

assert.equal(process.argv.length, 2, 'This fixed forensic script takes no arguments');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const evalRoot = resolve(root, 'working/tmp/high-level-ai-20261117/night-standard-g11-20261118-eval-v1');
const configPath = resolve(root, 'working/tmp/high-level-ai-20261117/arena/relation-development-plan-bAqfud/config.json');
const checkpointPath = resolve(evalRoot, 'checkpoint.json'), replayPath = resolve(evalRoot, 'native-replay-verification.json');
const expected = { checkpoint: 'af6c70ce8fe870a2d8d3605608fff6dc6509d3177dd2511ef5b48bd8eb451032',
  replay: '8d6a05cd6051ab02e9a30618229ed7f33198589e1e049d0599185c44c4069296',
  config: '6a75373fd95cca9dabeaf8854672e0aed323fe06bccc5912c85afefe3399eebb' };
const sha = value => createHash('sha256').update(value).digest('hex'), digest = value => sha(JSON.stringify(value));
const same = isDeepStrictEqual, started = performance.now();
const [checkpointBytes, replayBytes, configBytes] = await Promise.all([checkpointPath, replayPath, configPath].map(path => readFile(path)));
assert.equal(sha(checkpointBytes), expected.checkpoint); assert.equal(sha(replayBytes), expected.replay);
assert.equal(sha(configBytes), expected.config);
const { integrity, ...checkpoint } = JSON.parse(checkpointBytes), replay = JSON.parse(replayBytes), config = JSON.parse(configBytes);
assert.equal(integrity, digest(checkpoint));
assert.equal(replay.status, 'PASS'); assert.equal(replay.checkpointHash, expected.checkpoint);
assert.equal(replay.configHash, expected.config); assert.equal(replay.units, 649); assert.equal(replay.plannedGames, 16);
assert.equal(checkpoint.units, 649); assert.equal(checkpoint.games.length, 16);
assert.equal(config.schema, 'lifeline-baseline-arena-v5-relation');
assert.equal(config.profiles[0].strategy, 'relation-policy-g11-v1');
// This existing verifier runs Python --verify-candidate once; it does not fit,
// search or play games. It also validates candidate/receipt/manifest lineage.
const assets = await prepareRelationAssets(config), candidateIdentity = assets.byProfile[0];
for (const [path, hash] of Object.entries(assets.sourceHashes)) {
  assert.equal(replay.sourceHashes[path], hash, `Fitted source differs from native replay: ${path}`);
}
for (const path of [...SOURCES, 'web/tools/relation-arena-worker-20261118.mjs',
  'web/tools/relation-arena-adapter-20261118.mjs', 'web/tools/defensive-neural-encoder-v1.mjs',
  'web/tools/defensive-neural-inference-v1.mjs']) {
  const absolute = resolve(root, path), actual = sha(await readFile(absolute));
  assert.equal(replay.sourceHashes[absolute], actual, `Evaluation source drift: ${path}`);
}
const passes = checkpoint.games.flatMap(game => game.actions.flatMap((action, index) =>
  action.profileIndex === 0 && action.type === 'pass' ? [{ game, action, index }] : []));
assert.equal(passes.length, 1, 'The source must have exactly one candidate PASS');
const { game, action: recordedPass, index } = passes[0];
// The initially supplied d-black-0-white-3/13th PASS belongs to Greedy, not
// the candidate. Select by recorded profile/strategy and fail on drift.
assert.equal(game.id, 'opening-d-black-1-white-0'); assert.equal(index, 5);
assert.equal(recordedPass.actor, 'WHITE'); assert.equal(recordedPass.point, null);
assert.equal(recordedPass.workerEvidence?.selectedIndex, 66);
const replayGame = replay.games.find(item => item.id === game.id);
assert.equal(replayGame?.status, 'terminal'); assert.equal(replayGame.workerActions, game.actions.length);
const opening = config.openings.find(item => item.id === game.opening.id);
const live = new GameEngine(config.settings); live._isReplayingBatch = true;
for (const [i, move] of opening.actions.entries()) {
  assert.equal(live.currentPlayer, move.actor); assert.equal(live.gameOver, false);
  const before = digest(serializeEngineState(live)), result = live.playMove(move.point);
  assert.equal(result.success, true);
  assert.deepEqual(game.opening.steps[i], { ...move, before, after: digest(serializeEngineState(live)) });
}
assert.deepEqual(serializeEngineState(live), game.opening.state);
assert.equal(digest(serializeEngineState(live)), game.opening.stateHash);
function applyRecorded(engine, entry) {
  assert.equal(engine.gameOver, false); assert.equal(engine.currentPlayer, entry.actor);
  assert.equal(digest(serializeEngineState(engine)), entry.before);
  const result = entry.type === 'pass' ? engine.skipTurn() : entry.type === 'move' ? engine.playMove(entry.point) : null;
  assert.equal(result?.success, true); assert.equal(digest(serializeEngineState(engine)), entry.after);
}
for (const entry of game.actions.slice(0, index)) applyRecorded(live, entry);
const state = serializeEngineState(live), liveBefore = live._captureReplayState(), actor = live.currentPlayer;
assert.equal(digest(state), recordedPass.before); assert.equal(actor, recordedPass.actor);
const evidence = recordedPass.workerEvidence;
assert.equal(evidence.requestId, `${game.id}-${index}`); assert.equal(evidence.stateHash, recordedPass.before);
assert.equal(evidence.actor, actor); assert.equal(evidence.candidateSha256, candidateIdentity.candidateSha256);
assert.equal(evidence.receiptSha256, candidateIdentity.receiptSha256);
assert.equal(evidence.manifestSha256, candidateIdentity.manifestSha256); assert.equal(evidence.candidateIdentity, candidateIdentity.identity);
assert.equal(evidence.tieBreak, 'lowest-native-index-pass-last'); assert.equal(evidence.point, null);
const candidateBytes = await readFile(candidateIdentity.candidatePath);
assert.equal(sha(candidateBytes), candidateIdentity.candidateSha256);
const candidate = JSON.parse(candidateBytes).body;
const legalMoves = live.getLegalMoves().map(move => [...move.point]);
assert.ok(legalMoves.length <= 66);
const features = fastPolicyCandidates(live).map(move => ({ point: move.point, features: [...move.features, 0] }));
features.push({ point: null, features: [...Array(16).fill(0), 1] });
const observation = encodeDefensiveNeuralPosition(live, features), scores = defensiveNeuralScores(candidate, observation);
assert.equal(observation.nodes.length, 66); assert.equal(observation.legal.length, 67); assert.equal(observation.legal[66], true);
assert.equal(digest(observation.legal), evidence.legalMaskSha256); assert.equal(digest(scores.logits), evidence.logitsSha256);
let top = -1;
for (let i = 0; i < scores.logits.length; i++) if (observation.legal[i] && (top < 0 || scores.logits[i] > scores.logits[top])) top = i;
assert.equal(top, 66, 'Recorded PASS must equal deterministic candidate argmax');
assert.ok(same(live._captureReplayState(), liveBefore), 'Evidence analysis changed the source engine');

function clone() {
  const engine = engineFromTrainingState(state);
  assert.deepEqual(serializeEngineState(engine), state);
  return engine;
}
function score(engine) {
  GameEngine.prototype._updateTerritories.call(engine);
  const area = Object.fromEntries(engine.activePlayers.map(player => [player, engine.cachedTerritories[player].area]));
  const maximum = Math.max(...Object.values(area));
  return { area, leaders: Object.keys(area).filter(player => area[player] === maximum) };
}
function inspect(engine, actionActor) {
  // Scoring is done on a separate state reconstruction, leaving the branch
  // that may receive the next PASS untouched, including its history.
  const result = score(engineFromTrainingState(serializeEngineState(engine)));
  const status = !engine.gameOver ? 'NONTERMINAL'
    : result.leaders.length > 1 ? 'DRAW' : result.leaders[0] === actor ? 'WIN' : 'LOSS';
  return { actor: actionActor, nextActor: engine.gameOver ? null : engine.currentPlayer,
    consecutiveSkips: engine.consecutiveSkips, terminal: engine.gameOver, status, ...result,
    ...(engine.gameOver ? {} : { longTermOutcome: 'UNKNOWN' }) };
}
function opponentPass(engine) {
  if (engine.gameOver) return { status: 'NOT_APPLICABLE_TERMINAL' };
  if (engine.currentPlayer === actor) return { status: 'NOT_APPLICABLE_OPPONENT_AUTO_SKIPPED', nextActor: engine.currentPlayer };
  const opponent = engine.currentPlayer;
  assert.equal(engine.skipTurn().success, true);
  return inspect(engine, opponent);
}
const currentArea = score(clone());
const passed = clone(); assert.equal(passed.skipTurn().success, true);
assert.equal(digest(serializeEngineState(passed)), recordedPass.after);
const passResult = inspect(passed, actor), passOpponentReply = opponentPass(passed);
if (passOpponentReply.actor) {
  const recordedReply = game.actions[index + 1];
  assert.equal(recordedReply?.actor, passOpponentReply.actor); assert.equal(recordedReply?.type, 'pass');
  assert.equal(recordedReply.before, recordedPass.after);
  assert.equal(digest(serializeEngineState(passed)), recordedReply.after);
}
const alternatives = { WIN: [], DRAW: [], LOSS: [], NONTERMINAL: [] };
const routes = [];
for (const point of legalMoves) {
  const branch = clone(), result = branch.playMove(point);
  assert.equal(result.success, true, `Native legal move rejected: ${point.join(',')}`);
  const first = inspect(branch, actor), reply = opponentPass(branch);
  alternatives[first.status].push(point);
  routes.push({ point, first, opponentPass: reply });
}
const total = Object.values(alternatives).reduce((sum, points) => sum + points.length, 0);
assert.equal(total, legalMoves.length);
// Reproduce the actual later actions only; this is the observed continuation,
// not an inferred best response or an extra search over hypothetical branches.
const actual = clone();
for (const entry of game.actions.slice(index)) applyRecorded(actual, entry);
assert.equal(actual.gameOver, true);
const actualTerminal = score(actual);
assert.deepEqual(actualTerminal, game.result.outcome);
assert.deepEqual(actualTerminal, replayGame.result.outcome);
assert.ok(same(live._captureReplayState(), liveBefore), 'Alternative checks changed the source engine');
const evidencePaths = [...new Set([...Object.keys(assets.sourceHashes), ...SOURCES.map(path => resolve(root, path)),
  resolve(root, 'web/tools/relation-arena-worker-20261118.mjs'), resolve(root, 'web/tools/relation-arena-adapter-20261118.mjs'),
  fileURLToPath(import.meta.url), checkpointPath, replayPath, configPath])].sort();
const sourceHashes = Object.fromEntries(await Promise.all(evidencePaths.map(async path => [path, sha(await readFile(path))])));
for (const [path, hash] of Object.entries(assets.sourceHashes)) assert.equal(sourceHashes[path], hash, `Source changed during forensic check: ${path}`);
for (const path of [resolve(root, 'web/tools/relation-arena-worker-20261118.mjs'), resolve(root, 'web/tools/relation-arena-adapter-20261118.mjs')])
  assert.equal(sourceHashes[path], replay.sourceHashes[path], `Evaluation source changed: ${path}`);
assert.equal(sourceHashes[checkpointPath], expected.checkpoint); assert.equal(sourceHashes[replayPath], expected.replay);
assert.equal(sourceHashes[configPath], expected.config); assert.equal(sourceHashes[candidateIdentity.candidatePath], candidateIdentity.candidateSha256);
const parent = resolve(root, 'working/tmp/high-level-ai-20261117'); await mkdir(parent, { recursive: true });
const output = await mkdtemp(resolve(parent, 'relation-candidate-pass-forensic-'));
const report = { schema: 'relation-candidate-pass-forensic-v1', observedUtc: new Date().toISOString(),
  scope: 'One recorded candidate PASS and each legal placement, each followed by at most one actual-next-opponent PASS; no broader continuation search.',
  location_correction: 'The candidate PASS is opening-d-black-1-white-0 action 6; opening-d-black-0-white-3 action 13 belongs to Greedy.',
  elapsedMs: performance.now() - started, sourceHashes, gameId: game.id, actionNumber: index + 1, actor,
  beforeSha256: recordedPass.before, afterSha256: recordedPass.after, consecutiveSkipsBefore: state.consecutiveSkips,
  legalNonPassCount: legalMoves.length, passForced: legalMoves.length === 0,
  candidatePassProbability: scores.probabilities[66], candidateSha256: candidateIdentity.candidateSha256,
  currentOfficialScore: currentArea, passImmediate: passResult, passOpponentReply,
  alternatives: Object.fromEntries(Object.entries(alternatives).map(([status, points]) => [status, { count: points.length, points }])),
  routes,
  avoidable_immediate_terminal_loss: passResult.status === 'LOSS'
    && alternatives.WIN.length + alternatives.DRAW.length + alternatives.NONTERMINAL.length > 0,
  actualRecordedContinuation: { actionCount: game.actions.length - index, result: actualTerminal },
  limitations: ['NONTERMINAL means long-term result unknown; it is not a win or a demonstrated save.',
    'Each hypothetical opponent PASS is only one action, not an exhaustive response search.',
    'The candidate PASS may be forced; no claim is made that missing skip=1 training caused it.',
    'This case alone does not establish the cause of broader losses or validate product promotion.'] };
await writeFile(resolve(output, 'result.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ output, gameId: report.gameId, actionNumber: report.actionNumber,
  consecutiveSkipsBefore: report.consecutiveSkipsBefore, legalNonPassCount: report.legalNonPassCount,
  candidatePassProbability: report.candidatePassProbability, passImmediate: report.passImmediate,
  alternatives: Object.fromEntries(Object.entries(report.alternatives).map(([key, value]) => [key, value.count])),
  avoidable_immediate_terminal_loss: report.avoidable_immediate_terminal_loss, elapsedMs: report.elapsedMs }));
