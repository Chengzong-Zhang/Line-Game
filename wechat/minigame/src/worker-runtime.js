import { canonicalTerminalWinningPass } from './worker-pass.js';
import { applyPassDiscipline } from '../../../web/web前端/AIPassDisciplineV4.js';
import { BudgetedMinimaxAI } from '../../../web/web前端/BudgetedMinimaxAI.js';
import { multiplayerClock } from '../../../web/web前端/MultiplayerClock.js';
import { searchTopologyMoves } from './topology/TopologySearchAI.js';
import { GreedyAI, MinimaxAI, canonicalize, createReplayDocument, validateReplayDocument, buildEventEffects,
  decodeTopologyState,
  TOPOLOGY_AI_ROUTE, TOPOLOGY_AI_ADAPTER_VERSION, buildTopologyAIState,
  rankTopologyCandidates, validateTopologyAIRequest } from './core.js';
import { controllerChoices } from './controllers.js';
import { restoreGame, ruleView, applyAction, validateSettings, MAX_ACTIONS,
  validateTopologyReplayDocument, validateTopologyLocalGameSession, topologySettingsFor,
  topologySessionFromComputedState, TOPOLOGY_REPLAY_FORMAT,
  TOPOLOGY_PROTOCOL_VERSION } from './state.js';
import { validateTopologyReplayDocument as validateWebTopologyReplay } from '../../../web/web前端/ReplayCodec.js';
import { validateTopologyMetadata } from './storage.js';
import { checksum } from './integrity.js';
import { trackTopologyLatestMoves, restoreTopologyLatestMoves, topologyLatestMoves } from './topology-latest-moves.js';
import { buildTopologyTerritoryDisplay } from './topology/TerritoryDisplay.js';
import { modelForProfile, multiplayerModelForProfile } from './model-catalog.js';
import { checkedModelBytes } from './model-assets.js';
import { createResearchModel, NeuralPUCTAI } from '../../../web/web前端/ResearchAI.js';
import { createModelFreeModel, ModelFreeAI } from '../../../web/web前端/ModelFreeAI.js';
import { createEmbeddedThreePlayerAI } from './three-player-ai.js';
import { createEmbeddedHexPlayerAI } from './hex-player-ai.js';
import { createEmbeddedMultiplayerRuntime, isMultiplayerTierProfile } from './multiplayer-ai.js';

const TOPOLOGY_GENERIC_PROFILE = 'topology-generic';
const TOPOLOGY_AI_PASS = 'PASS';
const REPLAY_CHECKPOINT_INTERVAL = 16;
const REPLAY_CHECKPOINT_LIMIT = 64;
const REPLAY_CACHE_BUDGET_BYTES = 6 * 1024 * 1024;

function computedRuleView(engine) {
  const view = ruleView(engine);
  if (engine.isTopologyBoard) view.snapshot.displayPolygons = view.snapshot.territoryPending
    ? [] : buildTopologyTerritoryDisplay(view.snapshot);
  return view;
}

function assertLiveTopologyContext(message, engine) {
  const context = message.context;
  if (!context || context.boardHash !== engine.boardHash) throw new Error('STALE_TOPOLOGY_BOARD');
  if (context.topologyProtocolVersion !== TOPOLOGY_PROTOCOL_VERSION) {
    throw new Error('STALE_TOPOLOGY_PROTOCOL');
  }
  if (!Number.isInteger(context.revision) || context.revision !== engine.positionRevision) {
    throw new Error('STALE_TOPOLOGY_REVISION');
  }
}

function topologyReplayEffects(before, after) {
  const players = before.players || [];
  return {
    addedEdgesByPlayer: Object.fromEntries(players.map(player => {
      const previous = new Set(before.edges?.[player] || []);
      return [player, (after.edges?.[player] || []).filter(edge => !previous.has(edge))];
    })),
    capturedPoints: Object.entries(before.boardStates || {})
      .filter(([id, state]) => Number.isInteger(state) && state > 0 && state <= 11 && state % 2 === 1 && after.boardStates?.[id] !== state)
      .map(([id]) => id),
    territoryDelta: Object.fromEntries(players.map(player => [player,
      Number(after.territories?.[player]?.area || 0) - Number(before.territories?.[player]?.area || 0)])),
    gameEnded: Boolean(after.gameOver && !before.gameOver),
  };
}

function topologyAI(engine, message, payload, kind, before, requestStarted) {
  const profile = payload.profile ?? TOPOLOGY_GENERIC_PROFILE;
  if (profile !== TOPOLOGY_GENERIC_PROFILE) throw new Error('TOPOLOGY_FIXED_SHAPE_PROFILE_UNSUPPORTED');
  if (payload.model != null) throw new Error('TOPOLOGY_MODEL_UNSUPPORTED');
  if ([payload.player, message.context?.player].some(player => player != null && player !== engine.currentPlayer)) {
    throw new Error('WRONG_PLAYER');
  }
  const coverageByPlayer = engine._coverageByPlayer();
  const logicalPathsByPlayer = Object.fromEntries(engine.activePlayers.map(player => [player,
    [...engine.topologyPaths[player].values()].map(path => ({ ...path })),
  ]));
  const state = buildTopologyAIState(engine.compiledBoard, {
    rulesVersion: engine.rulesVersion,
    positionRevision: engine.positionRevision,
    currentPlayer: engine.currentPlayer,
    // Search enumerates every real legal root within its absolute deadline.
    // The adapter envelope needs the always-supported PASS identity only.
    legalMoveIds: [TOPOLOGY_AI_PASS],
    coverageByPlayer,
    logicalPathsByPlayer,
    historyHashes: [...engine.historyHashes],
  });
  const request = {
    contractVersion: TOPOLOGY_AI_ADAPTER_VERSION,
    boardHash: engine.boardHash,
    rulesVersion: engine.rulesVersion,
    positionRevision: engine.positionRevision,
    currentPlayer: engine.currentPlayer,
    modelRoute: TOPOLOGY_AI_ROUTE,
    legalMoveIds: state.legalMoveIds,
    state,
  };
  const validation = validateTopologyAIRequest(engine.compiledBoard, request, {
    rulesVersion: engine.rulesVersion,
    positionRevision: engine.positionRevision,
    currentPlayer: engine.currentPlayer,
  });
  if (!validation.ok) throw new Error(`INVALID_TOPOLOGY_AI_REQUEST:${validation.errors.map(error => error.code).join(',')}`);
  const timeLimitMs = Math.max(25, Math.min(5000, Number(payload.timeLimitMs) || 3000));
  const { moves: searchedMoves, searchInfo } = searchTopologyMoves(engine, {
    aiPlayer: engine.currentPlayer, topN: kind === 'ANALYZE' ? 3 : 1,
    maxDepth: payload.depth ?? Math.max(3, 2 * engine._getRemainingPlayers().length),
    timeLimitMs, deadline: requestStarted + timeLimitMs,
  });
  const moves = searchedMoves.map(move => move.type === 'pass'
    ? { type: 'skip', score: move.score }
    : { type: 'move', vertexId: move.vertexId, score: move.score });
  if (checksum(engine.encodeTopologyState()) !== before.stateHash) throw new Error('SEARCH_MUTATED_STATE');
  return {
    moves,
    stateHash: before.stateHash,
    player: engine.currentPlayer,
    profile,
    ...(kind === 'ANALYZE' ? { metric: 'topology-generic' } : {}),
    boardHash: engine.boardHash,
    positionRevision: engine.positionRevision,
    topologyProtocolVersion: TOPOLOGY_PROTOCOL_VERSION,
    searchInfo,
    modelInfo: { id: TOPOLOGY_AI_ROUTE, route: TOPOLOGY_AI_ROUTE, strengthVerified: false },
  };
}

async function importTopologyReplay(text, document, hooks) {
  if (!Array.isArray(document.actions) || document.actions.length > MAX_ACTIONS) throw new Error('REPLAY_INVALID');
  hooks.total = document.actions.length;
  const options = { onProgress: hooks.progress, onValidatedState: hooks.validatedState };
  let settings, actions, engine;
  if (document.engineFamily === 'web-game-engine') {
    const decoded = decodeTopologyState(document.initialState?.topologyState);
    settings = topologySettingsFor(decoded.board.definition, {
      playerCount: Object.keys(decoded.ruleState.startingVertices).length,
      startPlayer: decoded.ruleState.turnOrder?.[0] ?? decoded.ruleState.currentPlayer,
      ...(decoded.ruleState.turnOrder ? { turnOrder: decoded.ruleState.turnOrder } : {}),
    });
    // Native saves reconstruct from the opening. Refuse an arbitrary initial
    // state until its entire history can be represented by that contract.
    if (ruleView(restoreGame(settings)).stateHash !== document.initialState.stateHash) {
      throw new Error('REPLAY_INITIAL_STATE_UNSUPPORTED');
    }
    const checked = await validateWebTopologyReplay(document, {
      ...options, onValidatedState(source, cursor, event) {
        engine = source;
        hooks.validatedState(source, cursor, event);
      },
    });
    if (!checked.success) throw new Error('REPLAY_INVALID');
    actions = document.actions.map(event => ({ type: event.type, player: event.actor,
      ...(event.type === 'move' ? { vertexId: event.vertexId } : {}) }));
    if (checksum(engine.encodeTopologyState()) !== checked.finalStateHash) throw new Error('TOPOLOGY_STATE_MISMATCH');
  } else {
    const checked = validateTopologyReplayDocument(document, {
      ...options, onValidatedState(source, cursor, event) {
        engine = source;
        hooks.validatedState(source, cursor, event);
      },
    });
    ({ settings, actions } = checked);
  }
  const view = computedRuleView(engine);
  const session = topologySessionFromComputedState(settings, actions, view);
  hooks.adopt(settings, actions, engine);
  hooks.rememberSource(text, session);
  return { settings, actions: session.actions, ...view, session, sourceReplay: text };
}

function runTask(message, restore = restoreGame, recordAction = () => {}, hooks = {}) {
  const { kind, payload } = message;
  const requestStarted = ['AI', 'HINT', 'ANALYZE'].includes(kind) && payload.settings?.rulesVersion === 'surface-v1'
    ? (globalThis.performance?.now?.() ?? Date.now()) : null;
  if (kind === 'REPLAY_STEP') {
    const { settings, actions, cursor } = payload;
    if (!Array.isArray(actions) || actions.length > MAX_ACTIONS || !Number.isInteger(cursor)
      || cursor < 0 || cursor > actions.length) throw new Error('REPLAY_INVALID');
    const engine = restore(settings, actions.slice(0, Math.max(0, cursor - 1))), before = ruleView(engine);
    const action = cursor ? actions[cursor - 1] : null;
    const actor = action?.player || action?.color || (action ? engine.currentPlayer : null);
    if (action) {
      const result = applyAction(engine, action);
      if (!result.success) throw new Error(result.reason);
      recordAction(action);
    }
    const after = computedRuleView(engine);
    return { cursor, actor, action, stateHash: after.stateHash, snapshot: after.snapshot,
      ...(after.topologyState ? { topologyState: after.topologyState, boardHash: after.boardHash,
        topologyProtocolVersion: after.topologyProtocolVersion } : {}),
      effects: engine.isTopologyBoard ? topologyReplayEffects(before.snapshot, after.snapshot)
        : buildEventEffects(before.ruleState, before.snapshot, after.ruleState, after.snapshot) };
  }
  if (kind === 'IMPORT_REPLAY') {
    if (typeof payload.text !== 'string' || payload.text.length > 2 * 1024 * 1024) throw new Error('REPLAY_INVALID');
    let document;
    try { document = JSON.parse(payload.text); } catch (_) { throw new Error('REPLAY_INVALID'); }
    if (document?.format === TOPOLOGY_REPLAY_FORMAT) return importTopologyReplay(payload.text, document, hooks);
    validateSettings(document?.config);
    if (!Array.isArray(document.actions) || document.actions.length > MAX_ACTIONS) throw new Error('REPLAY_INVALID');
    return validateReplayDocument(document, checksum).then(result => {
      if (!result.success) throw new Error('REPLAY_INVALID');
      if (result.connectionRulesVersion) throw new Error('REPLAY_LEGACY_CONNECTION_WEB_ONLY');
      const engine = restoreGame(result.settings, result.actions);
      return { settings: result.settings, actions: result.actions, ...ruleView(engine) };
    });
  }
  if (kind === 'VALIDATE_SAVE') {
    const saved = payload.payload;
    hooks.total = saved?.session?.actions?.length ?? 0;
    let engine;
    const session = validateTopologyLocalGameSession(saved?.session, {
      restore: (settings, actions) => {
        engine = restore(settings, actions);
        return engine;
      },
      onProgress: hooks.progress,
    });
    validateTopologyMetadata(saved, session.settings);
    const view = computedRuleView(engine);
    if (saved.session.stateHash !== undefined && saved.session.stateHash !== view.stateHash) {
      throw new Error('TOPOLOGY_STATE_MISMATCH');
    }
    return { settings: session.settings, actions: session.actions, ...view, session };
  }
  const hardStartedAt = ['AI', 'HINT', 'ANALYZE'].includes(kind) && payload.profile === 'minimax-4'
    && payload.settings?.boardShape !== 'diamond'
    ? multiplayerClock.now() : null;
  const hardDeadline = hardStartedAt === null ? null : hardStartedAt + 3000;
  const engine = restore(payload.settings, payload.actions);
  if (kind === 'EXPORT_REPLAY') {
    if (!engine.isTopologyBoard) return createReplayDocument(payload.settings, payload.actions, checksum);
    const view = ruleView(engine);
    const session = topologySessionFromComputedState(payload.settings, payload.actions, view);
    if (payload.sourceReplay !== undefined) {
      if (typeof payload.sourceReplay !== 'string' || payload.sourceReplay.length > 2 * 1024 * 1024) throw new Error('REPLAY_INVALID');
      const original = JSON.parse(payload.sourceReplay);
      if (hooks.hasSource(payload.sourceReplay, session)) return original;
      return importTopologyReplay(payload.sourceReplay, original, hooks).then(checked => {
        if (checksum([checked.session.settings, checked.session.actions, checked.session.stateHash])
          !== checksum([session.settings, session.actions, session.stateHash])) throw new Error('TOPOLOGY_STATE_MISMATCH');
        return original;
      });
    }
    return { format: TOPOLOGY_REPLAY_FORMAT, schemaVersion: 1,
      engineFamily: 'lifeline-topology-engine', rulesVersion: 'surface-v1',
      topologyProtocolVersion: session.topologyProtocolVersion, config: session.settings, actions: session.actions,
      finalState: { boardHash: session.boardHash, stateHash: session.stateHash, topologyState: session.topologyState } };
  }
  if (kind === 'STATE') return computedRuleView(engine);
  if (kind === 'TERRITORY') {
    if (engine.isTopologyBoard) assertLiveTopologyContext(message, engine);
    return computedRuleView(engine);
  }
  if (kind === 'APPLY') {
    if (engine.isTopologyBoard) assertLiveTopologyContext(message, engine);
    const result = applyAction(engine, payload.action);
    if (!result.success) throw new Error(result.reason);
    recordAction(payload.action);
    return computedRuleView(engine);
  }
  if (kind === 'AI' || kind === 'HINT' || kind === 'ANALYZE') {
    if (engine.gameOver) throw new Error('GAME_OVER');
    const before = engine.isTopologyBoard ? { stateHash: checksum(engine.encodeTopologyState()) } : ruleView(engine);
    if (engine.isTopologyBoard) {
      assertLiveTopologyContext(message, engine);
      return topologyAI(engine, message, payload, kind, before, requestStarted);
    }
    const profile = payload.profile || ({ easy: 'greedy', normal: 'minimax-2', simple: 'minimax-2',
      medium: 'minimax-3', hard: 'minimax-4' })[payload.difficulty] || 'minimax-2';
    if (!controllerChoices(engine).includes(profile) || profile === 'human') throw new Error('INVALID_CONTROLLERS');
    const tier = isMultiplayerTierProfile(profile);
    const embedded = multiplayerModelForProfile(profile), threePlayer = embedded?.playerCounts.includes(3), hexPlayer = embedded?.playerCounts.includes(4);
    if ([payload.player, message.context?.player].some(player => player != null && player !== engine.currentPlayer)) {
      throw new Error('WRONG_PLAYER');
    }
    const entry = modelForProfile(profile);
    if (!entry && payload.model != null) throw new Error('MODEL_INTEGRITY');
    const rank = (algorithm, modelInfo = null) => {
      // Preserve the released v2 terminal-win contract; v3 uses its scoped
      // safe-growth discipline below. Model validation has already completed.
      const legacyPass = engine.rulesVersion === 'territory-v2' ? canonicalTerminalWinningPass(engine, engine.currentPlayer) : null;
      if (legacyPass) return { moves: [legacyPass], stateHash: before.stateHash, player: engine.currentPlayer,
        ...(kind === 'ANALYZE' ? { profile, metric: 'heuristic' } : {}) };
      const requested = kind === 'ANALYZE' ? 3 : 1;
      const ranked = algorithm.getTopMoves(engine, engine.currentPlayer, Math.max(5, requested),
        hardStartedAt !== null ? { startedAt: hardStartedAt, deadline: hardDeadline }
          : tier ? { passDisciplinePrechecked: true } : undefined);
      if (ruleView(engine).stateHash !== before.stateHash) throw new Error('SEARCH_MUTATED_STATE');
      const disciplined = applyPassDiscipline(engine, ranked, { player: engine.currentPlayer, topN: requested,
        ...(hardStartedAt === null ? {} : { timeMs: Math.max(0, hardDeadline - multiplayerClock.now()), now: multiplayerClock.now }) });
      const moves = disciplined.moves;
      if (ruleView(engine).stateHash !== before.stateHash) throw new Error('SEARCH_MUTATED_STATE');
      const metric = tier && algorithm.lastSearch?.algorithm === 'trained-linear-policy' ? 'policy-score'
        : embedded ? embedded.metric : entry ? entry.research ? 'puct' : 'prior' : 'heuristic';
      const hardElapsedMs = hardStartedAt === null ? null : multiplayerClock.now() - hardStartedAt;
      return { moves, stateHash: before.stateHash, player: engine.currentPlayer,
        passDiscipline: disciplined.receipt,
        ...(modelInfo ? { modelInfo } : {}),
        ...(tier || profile.startsWith('minimax-')
          ? { profile, ...(tier ? { modelInfo } : {}),
            search: { ...(algorithm.lastSearch || {}), passDiscipline: disciplined.receipt,
              ...(hardElapsedMs === null ? {} : { totalElapsedMs: hardElapsedMs,
                totalOverrunMs: Math.max(0, hardElapsedMs - 3000), trainingLabel: false }) } } : {}),
        ...(kind === 'ANALYZE' ? { profile, metric } : {}) };
    };
    // The new tiers include several player counts, so route them before the
    // legacy three/hex catalog branches. Preserve all historical profiles.
    if (tier) return createEmbeddedMultiplayerRuntime(profile, engine).then(runtime => rank(runtime.ai, runtime.modelInfo));
    // Hex model validation is asynchronous, including on the Web. Existing 2/3
    // player tasks retain their synchronous response path and ranking semantics.
    if (hexPlayer) return createEmbeddedHexPlayerAI(profile, engine.rulesVersion).then(rank);
    let algorithm;
    if (threePlayer) {
      algorithm = createEmbeddedThreePlayerAI(profile, engine.rulesVersion);
    } else if (entry) {
      if (payload.model?.id !== entry.id) throw new Error('MODEL_INTEGRITY');
      const bytes = checkedModelBytes(entry, payload.model.raw);
      // A fresh realm-owned buffer for the shared Web model constructors.
      const raw = new Uint8Array(bytes).buffer;
      algorithm = entry.research ? new NeuralPUCTAI(createResearchModel(entry.spec, raw), { simulations: 16, cPuct: 1.5 })
        : new ModelFreeAI(createModelFreeModel(entry.spec, raw));
    } else algorithm = profile === 'greedy' ? new GreedyAI()
      : profile === 'minimax-4' && engine.boardShape !== 'diamond'
        ? new BudgetedMinimaxAI({ timeMs: 3000, reserveMs: 200, maxDepth: 8, now: multiplayerClock.now })
        : new MinimaxAI(Number(profile.slice(-1)), { iterativeDeepening: profile === 'minimax-4' });
    return rank(algorithm, profile === 'greedy'
      ? { strategy: 'greedy', runtime_policy: 'generic-rule-greedy', trained_model: false } : null);
  }
  throw new Error('UNKNOWN_TASK');
}

function plainJsonKey(value) {
  // Native messages are plain copied data. Non-JSON/custom direct callers still
  // use the original restore path; never cache two inputs through lossy JSON.
  const seen = new Set();
  const check = item => {
    if (item === null || typeof item === 'string' || typeof item === 'boolean') return;
    if (typeof item === 'number' && Number.isFinite(item) && !Object.is(item, -0)) return;
    if (!item || typeof item !== 'object' || seen.has(item)) throw Error('UNCACHEABLE');
    const proto = Object.getPrototypeOf(item);
    if (!Array.isArray(item) && proto !== Object.prototype && proto !== null) throw Error('UNCACHEABLE');
    seen.add(item);
    for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(item))) {
      if (descriptor.get || descriptor.set) throw Error('UNCACHEABLE');
      if (!descriptor.enumerable && !(Array.isArray(item) && name === 'length')) throw Error('UNCACHEABLE');
      if (descriptor.enumerable) check(descriptor.value);
    }
    if (Array.isArray(item)) for (let i = 0; i < item.length; i++) if (!Object.prototype.hasOwnProperty.call(item, i)) throw Error('UNCACHEABLE');
    if (Object.getOwnPropertySymbols(item).length) throw Error('UNCACHEABLE');
    seen.delete(item);
  };
  try { check(value); return canonicalize(value); } catch (_) { return null; }
}

export function createTaskRuntime(options = {}) {
  // One bounded cache belongs to this Worker realm. It contains full Superko
  // history and only reuses an engine after comparing every action in its prefix.
  let cached = null, sequence = 0;
  const verifiedSources = new Map();
  const budgetBytes = Number.isSafeInteger(options.checkpointBudgetBytes) && options.checkpointBudgetBytes >= 0
    ? options.checkpointBudgetBytes : REPLAY_CACHE_BUDGET_BYTES;
  return function execute(message, progress = () => {}) {
    const ticket = ++sequence, previous = cached;
    cached = null;
    let pending = null;
    const verifiedCheckpoints = new Map();
    const verifiedHistory = { values: [], indexes: new Map(), bytes: 4 };
    let verifiedCheckpointBytes = 0;
    const validatedState = (engine, cursor) => {
      trackTopologyLatestMoves(engine);
      if (cursor % REPLAY_CHECKPOINT_INTERVAL !== 0 && cursor < hooks.total - 1) return;
      const entry = captureCheckpoint(engine, budgetBytes, verifiedHistory);
      if (!entry) return;
      verifiedCheckpointBytes -= verifiedCheckpoints.get(cursor)?.encodedBytes ?? 0;
      verifiedCheckpoints.set(cursor, entry);
      verifiedCheckpointBytes += entry.encodedBytes;
      while (verifiedCheckpointBytes + verifiedHistory.bytes > budgetBytes / 2
        || verifiedCheckpoints.size > REPLAY_CHECKPOINT_LIMIT) {
        if (!verifiedCheckpoints.size) break;
        const oldest = verifiedCheckpoints.keys().next().value;
        verifiedCheckpointBytes -= verifiedCheckpoints.get(oldest).encodedBytes;
        verifiedCheckpoints.delete(oldest);
      }
    };
    const sourceIdentity = session => checksum([session.settings, session.actions, session.stateHash]);
    const hooks = { progress, validatedState, total: 0,
      adopt(settings, actions, engine) {
        const settingsKey = plainJsonKey(settings), actionKeys = actions.map(plainJsonKey);
        if (budgetBytes <= 0 || settingsKey === null || actionKeys.some(key => key === null)) return;
        const geometryBytes = cacheEncodedBytes([engine.compiledBoard, engine._viewBoard, engine.boardDefinition]);
        pending = { engine, settingsKey, actionKeys, knownActionKeys: [...actionKeys],
          checkpoints: verifiedCheckpoints, checkpointBytes: verifiedCheckpointBytes, geometryBytes, history: verifiedHistory,
          reservedBytes: geometryBytes + cacheEncodedBytes([settingsKey, actionKeys, actionKeys]) };
      },
      rememberSource(text, session) {
        verifiedSources.set(checksum(text), sourceIdentity(session));
        while (verifiedSources.size > 16) verifiedSources.delete(verifiedSources.keys().next().value);
      },
      hasSource(text, session) { return verifiedSources.get(checksum(text)) === sourceIdentity(session); },
    };
    const restore = (settings, actions = []) => {
      validateSettings(settings);
      if (!Array.isArray(actions) || actions.length > MAX_ACTIONS) throw Error('INVALID_ACTIONS');
      const settingsKey = plainJsonKey(settings), actionKeys = Array.from(actions, plainJsonKey);
      const cacheable = budgetBytes > 0 && settingsKey !== null && actionKeys.every(key => key !== null);
      let engine;
      if (!cacheable) return restoreGame(settings, actions);
      const compatible = previous && previous.settingsKey === settingsKey
        && actionKeys.every((key, index) => index >= previous.knownActionKeys.length || key === previous.knownActionKeys[index]);
      const checkpoints = compatible ? new Map(previous.checkpoints) : new Map();
      const history = compatible ? previous.history : { values: [], indexes: new Map(), bytes: 4 };
      let knownActionKeys = compatible ? [...previous.knownActionKeys] : [];
      const checkpointBytes = compatible ? previous.checkpointBytes : 0;
      let engineBytes = compatible ? previous.engineBytes : 0;
      let start = 0;
      if (compatible) {
        engine = previous.engine;
        start = previous.actionKeys.length;
        const checkpointCursor = Math.max(-1, ...[...checkpoints.keys()].filter(cursor => cursor <= actionKeys.length));
        if (start > actionKeys.length || checkpointCursor > start) {
          if (checkpointCursor >= 0) {
            start = checkpointCursor;
            const entry = checkpoints.get(start);
            const state = { ...entry.state, historyHashes: new Set(entry.state.historyHashes.map(index => history.values[index])) };
            engineBytes = entry.engineBytes;
            if (engine.isTopologyBoard) {
              engine._restoreTopologyState(state);
              restoreTopologyLatestMoves(engine, entry.latestMoves);
            }
            else engine._restoreReplayState(state);
          } else {
            engine = restoreGame(settings, []);
            engineBytes = 0;
            start = 0;
          }
        }
      } else {
        engine = restoreGame(settings, []);
      }
      const geometryBytes = compatible ? previous.geometryBytes : cacheEncodedBytes(engine.isTopologyBoard
        ? [engine.compiledBoard, engine._viewBoard, engine.boardDefinition]
        : [engine.validPositions, engine.positionKeys, engine.boardVertices, engine.initialPositions, engine.initialRoots]);
      const nextCache = { engine, settingsKey, actionKeys, knownActionKeys, checkpoints, checkpointBytes, history,
        geometryBytes, reservedBytes: geometryBytes + cacheEncodedBytes([settingsKey, actionKeys, knownActionKeys]) };
      const retain = (transaction, cursor) => {
        const entry = captureCheckpoint(transaction, budgetBytes - nextCache.reservedBytes, history);
        // Reserve an additional full state for the live engine owned by the
        // cache. An oversized engine is discarded when this request completes.
        const stateBytes = entry?.engineBytes ?? budgetBytes;
        retainCheckpoint(nextCache, cursor, entry, budgetBytes, stateBytes);
      };
      if (!compatible || !checkpoints.size || !engineBytes) retain(engine, start);
      else retainCheckpoint(nextCache, -1, null, budgetBytes, engineBytes);
      if (start < actions.length) {
        if (engine.isTopologyBoard) progress({ completed: start, total: actions.length });
        const result = engine.replayBatch(transaction => {
          for (let index = start; index < actions.length; index++) {
            if (index % REPLAY_CHECKPOINT_INTERVAL === 0 && !checkpoints.has(index)) {
              retain(transaction, index);
            }
            const step = applyAction(transaction, actions[index]);
            if (!step.success) throw Error(`${step.reason}:${index + 1}`);
            if (engine.isTopologyBoard) progress({ completed: index + 1, total: actions.length });
          }
          return { success: true };
        });
        if (!result.success) throw Error(result.reason);
      } else if (engine.hasPendingTerritoryUpdate()) {
        // Intermediate batch checkpoints retain the complete rule state and
        // may precede its display/score refresh. Resolve it before returning.
        engine._updateTerritories();
      }
      if (actionKeys.length > knownActionKeys.length) knownActionKeys = [...actionKeys];
      nextCache.knownActionKeys = knownActionKeys;
      pending = nextCache;
      return engine;
    };
    const recordAction = action => {
      if (!pending) return;
      const key = plainJsonKey(action);
      if (key === null) pending = null;
      else {
        const index = pending.actionKeys.length;
        if (pending.knownActionKeys[index] !== key) {
          pending.knownActionKeys = [...pending.actionKeys, key];
          for (const cursor of pending.checkpoints.keys()) {
            if (cursor > index) pending.checkpoints.delete(cursor);
          }
        }
        pending.actionKeys.push(key);
      }
    };
    const complete = result => {
      // Async model loading owns its leased engine. A later request must never
      // mutate it or allow an old completion to replace the newer cache.
      if (ticket === sequence && pending) {
        pending.reservedBytes = pending.geometryBytes
          + cacheEncodedBytes([pending.settingsKey, pending.actionKeys, pending.knownActionKeys]);
        const entry = captureCheckpoint(pending.engine, budgetBytes - pending.reservedBytes, pending.history);
        if (entry) {
          retainCheckpoint(pending, pending.actionKeys.length, entry, budgetBytes, entry.engineBytes);
          pending.engineBytes = entry.engineBytes;
          cached = pending;
        }
      }
      return result;
    };
    const result = runTask(message, restore, recordAction, hooks);
    return result?.then ? result.then(complete) : complete(result);
  };
}

function cacheEncodedBytes(value) {
  return JSON.stringify(value, (_key, item) => item instanceof Map ? [...item]
    : item instanceof Set ? [...item] : item).length * 2;
}

function captureCheckpoint(engine, availableBytes, history) {
  const state = engine.isTopologyBoard ? engine._captureTopologyState() : engine._captureReplayState();
  const latestMoves = topologyLatestMoves(engine);
  const engineBytes = cacheEncodedBytes({ state, ...(latestMoves === undefined ? {} : { latestMoves }) });
  if (engineBytes + history.bytes > availableBytes) return null;
  const hashes = [...state.historyHashes], additions = hashes.filter(hash => !history.indexes.has(hash));
  const addedBytes = additions.reduce((bytes, hash) => bytes + cacheEncodedBytes(hash) + 2, 0);
  const firstNewIndex = history.values.length;
  const newIndexes = new Map(additions.map((hash, index) => [hash, firstNewIndex + index]));
  state.historyHashes = hashes.map(hash => history.indexes.get(hash) ?? newIndexes.get(hash));
  const encodedBytes = cacheEncodedBytes({ state, ...(latestMoves === undefined ? {} : { latestMoves }) });
  if (encodedBytes + engineBytes + history.bytes + addedBytes > availableBytes) return null;
  for (const hash of additions) {
    history.indexes.set(hash, history.values.length);
    history.values.push(hash);
  }
  history.bytes += addedBytes;
  return { state, ...(latestMoves === undefined ? {} : { latestMoves }), encodedBytes, engineBytes };
}

function retainCheckpoint(cache, cursor, entry, budgetBytes, engineBytes) {
  if (entry) {
    cache.checkpointBytes -= cache.checkpoints.get(cursor)?.encodedBytes ?? 0;
    cache.checkpoints.set(cursor, entry);
    cache.checkpointBytes += entry.encodedBytes;
  }
  while (cache.checkpoints.size && (cache.checkpoints.size > REPLAY_CHECKPOINT_LIMIT
    || cache.checkpointBytes + cache.reservedBytes + cache.history.bytes + engineBytes > budgetBytes)) {
    const oldest = [...cache.checkpoints.keys()].find(value => value !== 0)
      ?? cache.checkpoints.keys().next().value;
    cache.checkpointBytes -= cache.checkpoints.get(oldest).encodedBytes;
    cache.checkpoints.delete(oldest);
  }
}

const taskRuntime = createTaskRuntime();
let cloneLeaseDepth = 0, installedClone = false;
function withNativeClone(task) {
  if (typeof globalThis.structuredClone !== 'function') {
    globalThis.structuredClone = value => JSON.parse(JSON.stringify(value));
    installedClone = true;
  }
  cloneLeaseDepth++;
  const release = () => {
    cloneLeaseDepth--;
    if (!cloneLeaseDepth && installedClone) {
      delete globalThis.structuredClone;
      installedClone = false;
    }
  };
  try {
    const result = task();
    if (result?.then) return result.finally(release);
    release(); return result;
  } catch (error) { release(); throw error; }
}

export function executeTask(message, progress) {
  return withNativeClone(() => taskRuntime(message, progress));
}

export function handleWorkerMessage(message, postProgress = () => {}) {
  const success = result => ({ id: message.id, context: message.context, ok: true, result });
  const failure = error => ({ id: message.id, context: message.context, ok: false,
    error: typeof error.code === 'string' && /^[A-Z][A-Z0-9_]{1,79}$/.test(error.code)
      ? error.code : error.message || 'COMPUTE_FAILED' });
  try {
    const result = executeTask(message, progress => postProgress({ type: 'PROGRESS',
      id: message.id, context: message.context, progress }));
    return result?.then ? result.then(success, failure) : success(result);
  } catch (error) { return failure(error); }
}
