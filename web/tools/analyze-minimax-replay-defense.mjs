import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GameEngine } from "../web前端/GameEngine.js";
import { canonicalize, serializeRuleState, validateReplayDocument } from "../web前端/ReplayCodec.js";

const [inputArg, outputArg] = process.argv.slice(2);
if (!inputArg || !outputArg) {
  throw new Error("Usage: node web/tools/analyze-minimax-replay-defense.mjs <private-export.json> <local-report.json>");
}
const inputPath = path.resolve(inputArg), outputPath = path.resolve(outputArg);
assert.notEqual(inputPath, outputPath, "The report must not overwrite the replay export");
const started = performance.now(), deadline = started + 10000;
const withinBudget = () => performance.now() < deadline;
const digest = (text) => createHash("sha256").update(text).digest("hex");
const stateHash = (engine) => `sha256:${digest(canonicalize(serializeRuleState(engine)))}`;
const inputText = await fs.readFile(inputPath, "utf8");
const input = JSON.parse(inputText);
assert.ok(Array.isArray(input.games), "Expected a read-only export with games[]");

const sourceNames = new Set(["GameEngine.js", "ReplayCodec.js", "ResearchAI.js", "AIEngine.js"]);
for (const game of input.games) {
  for (const name of Object.keys(game.document?.engine_sources ?? {})) {
    assert.equal(path.basename(name), name, "Source identities must be simple frontend filenames");
    sourceNames.add(name);
  }
}
const currentSources = Object.fromEntries(await Promise.all([...sourceNames].map(async (name) => {
  try { return [name, digest(await fs.readFile(new URL(`../web前端/${name}`, import.meta.url)))]; }
  catch (error) { if (error.code === "ENOENT") return [name, null]; throw error; }
})));

function createEngine(config) {
  const engine = new GameEngine({
    gridSize: config.gridSize, playerCount: config.playerCount,
    boardShape: config.boardShape, startPlayer: config.startPlayer,
    initialPositions: config.initialPositions, rulesVersion: config.rulesVersion,
    deferTerritoryUpdates: true,
  });
  engine._isReplayingBatch = true;
  return engine;
}
function counts(engine, player) {
  const nodes = engine._getPlayerNodes(player).length;
  return { nodes, coverage: nodes + engine._getPlayerLines(player).length };
}
function allCounts(engine) {
  return Object.fromEntries(engine.activePlayers.map((player) => [player, counts(engine, player)]));
}
function applyAction(engine, action) {
  if (action.type === "move") return engine.playMove(action.point);
  if (action.type === "skip") return engine.skipTurn();
  if (action.type === "resign") return engine.resignPlayer(action.actor);
  return { success: false, reason: "UNKNOWN_ACTION_TYPE" };
}
function nextCutRisk(engine, defender) {
  const before = counts(engine, defender), state = engine._captureReplayState();
  const attacker = engine.currentPlayer;
  let maxNodeLoss = 0, maxCoverageLoss = 0;
  if (attacker === defender || engine.gameOver) return { maxNodeLoss, maxCoverageLoss, complete: true };
  for (const point of engine._getPlayerLines(defender)) {
    if (!withinBudget()) return { maxNodeLoss, maxCoverageLoss, complete: false };
    // The live rule evaluator includes blocking, root protection, and Superko.
    // The second probe measures the already validated move without advancing
    // another turn. This diagnostic does not call any AI threat estimator.
    if (!engine._evaluateMove(point, attacker).legal) continue;
    try {
      engine.currentPlayer = attacker;
      assert.equal(engine._addNode(point), true);
      const after = counts(engine, defender);
      maxNodeLoss = Math.max(maxNodeLoss, before.nodes - after.nodes);
      maxCoverageLoss = Math.max(maxCoverageLoss, before.coverage - after.coverage);
    } finally { engine._restoreReplayState(state); }
  }
  return { maxNodeLoss, maxCoverageLoss, complete: true };
}

const games = [], positions = [];
for (const [gameIndex, exported] of input.games.entries()) {
  if (!withinBudget()) break;
  const document = exported.document, replay = document.replay;
  const label = `game-${gameIndex + 1}`;
  const sourceComparison = Object.fromEntries(Object.entries(document.engine_sources ?? {}).map(([name, hash]) =>
    [name, { recorded: hash, current: currentSources[name] ?? null, match: hash === currentSources[name] }]));
  let validation;
  try {
    const result = await validateReplayDocument(replay);
    validation = { success: result.success, reason: result.reason, eventSeq: result.eventSeq ?? null };
  } catch (error) { validation = { success: false, reason: error.message, eventSeq: null }; }

  const engine = createEngine(replay.config);
  const mixed = Boolean(document.context?.mixedProfiles || exported.exclusion_labels?.includes("mixed_profiles"));
  const minimaxSeats = new Set(exported.minimax_seats ?? Object.entries(document.context?.actors ?? {})
    .filter(([, actor]) => actor.kind === "ai" && actor.strategy === "minimax").map(([player]) => player));
  const mismatches = [], events = [], cuts = [];
  const initialHashMatch = stateHash(engine) === replay.initialState.stateHash;
  for (const event of replay.actions) {
    if (!withinBudget()) break;
    const beforeState = engine._captureReplayState(), before = allCounts(engine);
    const actorMatch = event.type === "resign" || event.actor === engine.currentPlayer;
    const preHashMatch = stateHash(engine) === event.preStateHash;
    const preTurnMatch = engine.turnCount === event.preTurnCount;
    const result = applyAction(engine, event);
    const legal = result.success || (event.type === "resign" && result.reason === "PLAYER_ALREADY_RESIGNED");
    const postHashMatch = stateHash(engine) === event.postStateHash;
    const postTurnMatch = engine.turnCount === event.postTurnCount;
    if (!actorMatch || !preHashMatch || !preTurnMatch || !legal || !postHashMatch || !postTurnMatch) {
      mismatches.push({ seq: event.seq, actorMatch, preHashMatch, preTurnMatch, legal, postHashMatch, postTurnMatch, reason: result.reason ?? null });
    }
    if (!legal) break;
    const after = allCounts(engine);
    const enemyCapturedNodes = engine.activePlayers.filter((player) => player !== event.actor)
      .reduce((total, player) => total + Math.max(0, before[player].nodes - after[player].nodes), 0);
    const eventRecord = { seq: event.seq, actor: event.actor, type: event.type,
      declaredMinimax: minimaxSeats.has(event.actor), attributableMinimax: !mixed && minimaxSeats.has(event.actor),
      enemyCapturedNodes };
    events.push(eventRecord);
    for (const defender of minimaxSeats) {
      const nodeLoss = before[defender].nodes - after[defender].nodes;
      const coverageLoss = before[defender].coverage - after[defender].coverage;
      if (event.actor === defender || coverageLoss <= 0) continue;
      const preceding = events.at(-2);
      const previousAiMove = preceding?.actor === defender && preceding.type === "move" ? preceding : null;
      cuts.push({ attackSeq: event.seq, defender, nodeLoss, coverageLoss,
        precedingAiSeq: previousAiMove?.seq ?? null,
        precedingEnemyCapturedNodes: previousAiMove?.enemyCapturedNodes ?? null,
        attributableMinimax: !mixed,
        uncompensatedByImmediateNodeCapture: previousAiMove !== null && previousAiMove.enemyCapturedNodes === 0 && nodeLoss > 0 });
    }
    if (minimaxSeats.has(event.actor) && event.type === "move") {
      positions.push({ label, gameId: exported.game_id, config: replay.config,
        seq: event.seq, player: event.actor, point: event.point, state: beforeState,
        mixed, enemyCapturedNodes });
    }
  }
  const finalHash = stateHash(engine), snapshot = engine.getSnapshot();
  const computedTerminal = snapshot.gameOver ? {
    status: "completed", reason: snapshot.resignedPlayers?.length ? "resignation" : "all_remaining_players_skipped",
    lastEventSeq: events.length, winner: snapshot.winner ?? null, scores: snapshot.territories ?? {},
    resignedPlayers: [...(snapshot.resignedPlayers ?? [])], finalStateHash: finalHash,
    turnCount: engine.turnCount, verified: false,
  } : null;
  const terminalMatch = canonicalize(computedTerminal) === canonicalize(replay.terminal);
  const completed = events.length === replay.actions.length;
  games.push({ label, gameId: exported.game_id, mixedProfiles: mixed,
    rulesVersion: replay.rulesVersion, gridSize: replay.config.gridSize,
    sourceComparison, replayValidation: validation,
    compatibility: completed && initialHashMatch && !mismatches.length && terminalMatch ? "PASS" : completed ? "FAIL" : "INCOMPLETE_TIME_BUDGET",
    initialHashMatch, checkedActions: events.length, recordedActions: replay.actions.length,
    stateMismatches: mismatches, terminalMatch,
    recordedWinner: replay.terminal?.winner ?? null, computedWinner: snapshot.winner ?? null,
    declaredMinimaxMoves: events.filter((event) => event.declaredMinimax && event.type === "move").length,
    attributableMinimaxMoves: events.filter((event) => event.attributableMinimax && event.type === "move").length,
    cuts, observedNodeLoss: cuts.reduce((total, cut) => total + cut.nodeLoss, 0),
    observedCoverageLoss: cuts.reduce((total, cut) => total + cut.coverageLoss, 0) });
}

// Examine the largest observed uncompensated cut and the first two such
// decision points. This separates a forced late loss from earlier exposure.
// All alternative
// moves stay private in the local report and no full-game AI search is run.
const severe = games.flatMap((game) => game.cuts.filter((cut) => cut.attributableMinimax && cut.uncompensatedByImmediateNodeCapture)
  .map((cut) => ({ label: game.label, ...cut }))).sort((a, b) => b.nodeLoss - a.nodeLoss || b.coverageLoss - a.coverageLoss);
const diagnosticCuts = [severe[0], ...[...severe].sort((a, b) =>
  a.label.localeCompare(b.label) || a.precedingAiSeq - b.precedingAiSeq).slice(0, 2)]
  .filter((cut, index, list) => cut && list.findIndex((other) =>
    other?.label === cut.label && other?.precedingAiSeq === cut.precedingAiSeq) === index);
const keyPositions = [];
for (const cut of diagnosticCuts) {
  if (!withinBudget()) break;
  const position = positions.find((entry) => entry.label === cut.label && entry.seq === cut.precedingAiSeq);
  const engine = createEngine(position.config);
  engine._restoreReplayState(position.state);
  const original = engine._captureReplayState(), opponents = engine._getOpponents(position.player);
  const beforeEnemy = opponents.reduce((sum, opponent) => sum + counts(engine, opponent).nodes, 0);
  const alternatives = [];
  for (const move of engine.getLegalMoves()) {
    if (!withinBudget()) break;
    try {
      assert.equal(engine.playMove(move.point).success, true);
      const capturedNodes = beforeEnemy - opponents.reduce((sum, opponent) => sum + counts(engine, opponent).nodes, 0);
      const risk = nextCutRisk(engine, position.player);
      if (risk.complete) alternatives.push({ point: move.point, capturedNodes, ...risk });
    } finally { engine._restoreReplayState(original); }
  }
  alternatives.sort((a, b) => a.maxNodeLoss - b.maxNodeLoss || b.capturedNodes - a.capturedNodes || a.maxCoverageLoss - b.maxCoverageLoss);
  const safer = alternatives.find((candidate) => candidate.maxNodeLoss < cut.nodeLoss && candidate.capturedNodes >= position.enemyCapturedNodes);
  keyPositions.push({ label: cut.label, gameId: position.gameId, prefixEventCount: position.seq - 1,
    aiSeq: position.seq, attackSeq: cut.attackSeq, actualMove: position.point,
    actualNodeLoss: cut.nodeLoss, actualCoverageLoss: cut.coverageLoss,
    actualEnemyCapturedNodes: position.enemyCapturedNodes,
    analyzedAlternatives: alternatives.length, saferAlternative: safer ?? null,
    scope: "ONE_REPLY_TACTICAL_DIAGNOSTIC_NOT_PROOF_OF_SUBOPTIMAL_PLAY" });
}

const report = {
  schema: "minimax-replay-defense-audit-v1", inputSha256: digest(inputText),
  toolSha256: digest(await fs.readFile(fileURLToPath(import.meta.url))), currentSources,
  scope: "READ_ONLY_LOCAL_REPLAY_AND_BOUNDED_TACTICAL_DIAGNOSTIC",
  limitations: ["Mixed-profile games cannot attribute every action to the declared Minimax configuration.",
    "An uncompensated observed cut is not by itself proof that an AI move was suboptimal.",
    "Source hash drift is reported separately from replay rule compatibility."],
  elapsedMs: Math.round(performance.now() - started), budgetMs: 10000,
  exportedGames: input.games.length, inspectedGames: games.length, games, keyPositions,
};
await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({
  scope: report.scope, elapsedMs: report.elapsedMs,
  games: games.map((game) => ({ label: game.label, compatibility: game.compatibility,
    replayValidation: game.replayValidation, sourceHashesMatch: Object.values(game.sourceComparison).every((source) => source.match),
    checkedActions: game.checkedActions, mixedProfiles: game.mixedProfiles,
    attributableMinimaxMoves: game.attributableMinimaxMoves,
    observedNodeLoss: game.observedNodeLoss, observedCoverageLoss: game.observedCoverageLoss,
    cutSteps: game.cuts.map(({ attackSeq, precedingAiSeq, nodeLoss, coverageLoss }) => ({ attackSeq, precedingAiSeq, nodeLoss, coverageLoss })),
  })),
  keyPositions: keyPositions.map(({ label, aiSeq, attackSeq, actualNodeLoss, actualCoverageLoss, analyzedAlternatives, saferAlternative }) =>
    ({ label, aiSeq, attackSeq, actualNodeLoss, actualCoverageLoss, analyzedAlternatives,
      saferAlternativeExists: Boolean(saferAlternative), alternativeMaxNodeLoss: saferAlternative?.maxNodeLoss ?? null })),
}, null, 2));
