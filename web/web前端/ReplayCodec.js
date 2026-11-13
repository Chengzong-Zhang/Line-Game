import GameEngine from "./GameEngine.js?v=20261029-unified-r1";
import { Player, PLAYER_ORDER, StartProtectionRule, resolveBoardShape } from "./GameEngine.js?v=20261029-unified-r1";
import { startingPointSettings } from "./StartingPoints.js?v=20261029-unified-r1";
import { decodeTopologyState } from "./TopologyStateCodec.js?v=20261029-unified-r1";
import { applyReplayConnectionRules, CURRENT_REPLAY_CONNECTION_RULES,
  LEGACY_REPLAY_CONNECTION_RULES } from "./ReplayCompatibility.js?v=20261112-player-feedback-r1";

export const REPLAY_FORMAT = "lifeline-replay";
export const REPLAY_SCHEMA_VERSION = 1;
export const MULTI_ROOT_REPLAY_SCHEMA_VERSION = 2;
export const REPLAY_ENGINE_FAMILY = "web-game-engine";
export const TOPOLOGY_REPLAY_FORMAT = "lifeline-topology-replay";
export const TOPOLOGY_REPLAY_SCHEMA_VERSION = 1;
const MINIGAME_TOPOLOGY_ENGINE_FAMILY = "lifeline-topology-engine";
const TOPOLOGY_PROTOCOL_VERSION = "board-topology-v1";
const GENESIS_EVENT_HASH = "GENESIS";
const SUPPORTED_RULES = new Set(["territory-v1", "territory-v2", "territory-v3"]);
const SUPPORTED_PROTECTION_RULES = new Set(Object.values(StartProtectionRule));
const PLAYERS = PLAYER_ORDER;
const TOPOLOGY_PLAYERS = PLAYERS.slice(0, 6);

// Schema 1 triangular replays hash three edge/effect keys, including the unused
// purple seat in two-player games. Keep that representation byte-compatible.
function serializedPlayers(playerCount) {
  return PLAYERS.slice(0, Math.max(3, playerCount));
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

export function canonicalize(value) {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("Replay canonical JSON does not support non-finite numbers.");
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalize(item)).join(",")}]`;
  }
  if (isPlainObject(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(",")}}`;
  }
  throw new Error("Replay canonical JSON received an unsupported value.");
}

async function sha256(value) {
  const bytes = new TextEncoder().encode(canonicalize(value));
  if (!globalThis.crypto?.subtle) {
    throw new Error("SHA-256 is unavailable in this browser.");
  }
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return `sha256:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

async function reportReplayProgress(options, completed, total, yieldEvery = 8) {
  options.onProgress?.({ completed, total });
  if ((options.onProgress || options.signal) && completed % yieldEvery === 0) {
    await new Promise(resolve => globalThis.setTimeout(resolve, 0));
  }
  if (options.signal?.aborted) {
    const error = new Error("Replay processing was cancelled.");
    error.name = "AbortError";
    throw error;
  }
}

function clonePoint(point) {
  return Array.isArray(point) ? [point[0], point[1]] : null;
}

function comparePoints(a, b) {
  return a[1] - b[1] || a[0] - b[0];
}

function normalizeEdge(edge) {
  const [left, right] = String(edge).split("|");
  const leftPoint = left.split(",").map(Number);
  const rightPoint = right.split(",").map(Number);
  if (leftPoint.length !== 2 || rightPoint.length !== 2 || leftPoint.some((n) => !Number.isInteger(n)) || rightPoint.some((n) => !Number.isInteger(n))) {
    return String(edge);
  }
  const ordered = [leftPoint, rightPoint].sort(comparePoints);
  return `${ordered[0].join(",")}|${ordered[1].join(",")}`;
}

export function serializeRuleState(engine) {
  const gridEntries = [...engine.grid.entries()]
    .map(([key, state]) => ({ point: key.split(",").map(Number), state }))
    .filter(({ state }) => state !== 0)
    .sort((a, b) => comparePoints(a.point, b.point))
    .map(({ point, state }) => [...point, state]);
  const edges = Object.fromEntries(
    serializedPlayers(engine.playerCount).map((player) => [
      player,
      [...(engine.edges?.[player] ?? [])].map(normalizeEdge).sort(),
    ]),
  );
  return {
    stateVersion: 1,
    gridSize: engine.gridSize,
    playerCount: engine.playerCount,
    ...(engine.boardShape !== resolveBoardShape(engine.playerCount) ? { boardShape: engine.boardShape } : {}),
    startPlayer: engine.startPlayer,
    ...(engine.explicitTurnOrder ? { turnOrder: [...engine.turnOrder] } : {}),
    ...(engine.hasCustomInitialPositions ? { initialPositions: cloneJson(engine.initialPositions) } : {}),
    ...(engine.rootRulesVersion === "root-v2" ? {
      rootRulesVersion: engine.rootRulesVersion,
      rootMode: engine.rootMode,
      initialRoots: cloneJson(engine.initialRoots),
      roots: Object.fromEntries(engine.activePlayers.map((player) => [player, engine.getRoots(player)])),
      rootActionsRemaining: cloneJson(engine.rootActionsRemaining),
    } : {}),
    rulesVersion: engine.rulesVersion,
    ...(engine.protectionRule !== StartProtectionRule.SYMMETRIC
      ? { protectionRule: engine.protectionRule } : {}),
    gridEntries,
    edges,
    historyHashes: [...(engine.historyHashes ?? [])].sort(),
    currentPlayer: engine.currentPlayer,
    gameOver: Boolean(engine.gameOver),
    consecutiveSkips: engine.consecutiveSkips,
    resignedPlayers: [...(engine.resignedPlayers ?? [])].sort((a, b) => PLAYERS.indexOf(a) - PLAYERS.indexOf(b)),
    turnCount: engine.turnCount,
  };
}

async function hashRuleState(engine, hashValue = sha256) {
  return hashValue(serializeRuleState(engine));
}

function normalizeSettings(settings = {}) {
  const playerCount = Number(settings.playerCount ?? 2);
  const players = Array.isArray(settings.players)
    ? [...settings.players]
    : PLAYERS.slice(0, playerCount);
  const protectionRule = settings.protectionRule ?? StartProtectionRule.SYMMETRIC;
  return {
    playerCount,
    ...(resolveBoardShape(playerCount, settings.boardShape) !== resolveBoardShape(playerCount)
      ? { boardShape: settings.boardShape } : {}),
    gridSize: Number(settings.gridSize ?? 9),
    players,
    startPlayer: settings.startPlayer ?? players[0],
    ...(settings.turnOrder !== undefined ? { turnOrder: settings.turnOrder } : {}),
    rulesVersion: settings.rulesVersion ?? "territory-v3",
    ...(protectionRule !== StartProtectionRule.SYMMETRIC ? { protectionRule } : {}),
    superko: "enforce",
    turnTimerEnabled: Boolean(settings.turnTimerEnabled),
    turnTimeLimitSeconds: Number(settings.turnTimeLimitSeconds ?? 60),
    hintEnabled: Boolean(settings.hintEnabled),
    hintMaxCount: Number(settings.hintMaxCount ?? 0),
    ...startingPointSettings({ ...settings, playerCount, gridSize: Number(settings.gridSize ?? 9) }),
  };
}

function engineOptionsFromSettings(settings) {
  return {
    gridSize: settings.gridSize,
    playerCount: settings.playerCount,
    boardShape: settings.boardShape,
    startPlayer: settings.startPlayer,
    ...(settings.turnOrder !== undefined ? { turnOrder: settings.turnOrder } : {}),
    initialPositions: settings.initialPositions,
    initialRoots: settings.initialRoots,
    rootMode: settings.rootMode,
    rootRulesVersion: settings.rootRulesVersion,
    rulesVersion: settings.rulesVersion,
    protectionRule: settings.protectionRule,
    deferTerritoryUpdates: false,
  };
}

function isValidSettings(settings) {
  return Number.isInteger(settings.playerCount) && settings.playerCount >= 2 && settings.playerCount <= 15
    && Number.isInteger(settings.gridSize) && settings.gridSize >= 5 && settings.gridSize <= 15
    && SUPPORTED_RULES.has(settings.rulesVersion)
    && SUPPORTED_PROTECTION_RULES.has(settings.protectionRule ?? StartProtectionRule.SYMMETRIC)
    && canonicalize(settings.players) === canonicalize(PLAYERS.slice(0, settings.playerCount))
    && settings.players.includes(settings.startPlayer)
    && (settings.turnOrder === undefined || Array.isArray(settings.turnOrder) && settings.turnOrder.length === settings.players.length
      && new Set(settings.turnOrder).size === settings.players.length && settings.turnOrder.every((player) => settings.players.includes(player))
      && settings.turnOrder[0] === settings.startPlayer);
}

function normalizeActors(actors, settings) {
  if (!isPlainObject(actors) || Object.keys(actors).length !== settings.players.length
    || settings.players.some((player) => !Object.hasOwn(actors, player))) throw new Error("棋谱棋手配置无效。");
  return Object.fromEntries(settings.players.map((player) => {
    const actor = actors[player];
    if (!isPlainObject(actor) || !["human", "ai"].includes(actor.kind)) throw new Error("棋谱棋手类型无效。");
    if (actor.kind === "human") {
      if (Object.keys(actor).length !== 1) throw new Error("人类棋手不能包含 AI 模型配置。");
      return [player, { kind: "human" }];
    }
    const keys = ["kind", "strategy", "modelId", "seed", "simulations", "cPuct", "depth"];
    if (Object.keys(actor).some((key) => !keys.includes(key))
      || !["greedy", "minimax", "mcts", "neural-puct", "model-free", "three-player", "hex-player", "multiplayer"].includes(actor.strategy)) throw new Error("棋谱 AI 策略无效。");
    if (actor.modelId !== undefined && (typeof actor.modelId !== "string" || !actor.modelId.length || actor.modelId.length > 128)) throw new Error("棋谱 AI 模型标识无效。");
    if (["neural-puct", "model-free", "three-player", "hex-player", "multiplayer"].includes(actor.strategy) && !actor.modelId) throw new Error("棋谱缺少 AI 模型标识。");
    for (const key of ["seed", "simulations", "cPuct", "depth"]) {
      if (actor[key] !== undefined && (typeof actor[key] !== "number" || !Number.isFinite(actor[key]) || actor[key] < 0)) throw new Error("棋谱 AI 参数无效。");
    }
    if (settings.playerCount > 6 && (actor.strategy !== "greedy" && !(actor.strategy === "multiplayer" && actor.modelId === "multiplayer-hard-v1"))) throw new Error("Unsupported AI for 7-15 players.");
    if (settings.rootRulesVersion === "root-v2" && !["greedy", "minimax", "mcts"].includes(actor.strategy)) {
      throw new Error("多起点棋谱仅支持已适配的通用 AI。");
    }
    if (actor.strategy === "multiplayer" && (settings.playerCount < 3 || !["territory-v2", "territory-v3"].includes(settings.rulesVersion)
      || !/^multiplayer-(easy|medium|hard|ultimate)-v1$/.test(actor.modelId))) throw new Error("棋谱多人 AI 模型配置无效。");
    return [player, { ...actor }];
  }));
}

function normalizeAction(action) {
  if (!isPlainObject(action)) return null;
  const type = action.type === "player_move" ? "move" : action.type === "player_skip" ? "skip"
    : action.type === "player_resign" ? "resign" : action.type === "player_root_relocate" ? "root_relocate"
      : action.type === "player_root_add" ? "root_add" : action.type;
  const player = action.player ?? action.color ?? action.actor;
  if (!["move", "skip", "resign", "root_relocate", "root_add"].includes(type)) return null;
  if (type === "resign" && !PLAYERS.includes(player)) return null;
  if (["move", "root_relocate", "root_add"].includes(type)) {
    if (!Array.isArray(action.point) || action.point.length !== 2 || !action.point.every(Number.isInteger)) return null;
    return { type, player: player ?? null, point: clonePoint(action.point) };
  }
  return { type, player: player ?? null, point: null };
}

function applyAction(engine, action) {
  if (action.type === "move") return engine.playMove(action.point);
  if (action.type === "skip") return engine.skipTurn();
  if (action.type === "root_relocate") return engine.playRootAction("relocate", action.point);
  if (action.type === "root_add") return engine.playRootAction("add", action.point);
  return engine.resignPlayer(action.player);
}

export function buildEventEffects(beforeState, beforeSnapshot, afterState, afterSnapshot) {
  const beforeGrid = new Map(beforeState.gridEntries.map(([x, y, state]) => [`${x},${y}`, state]));
  const afterGrid = new Map(afterState.gridEntries.map(([x, y, state]) => [`${x},${y}`, state]));
  const capturedPoints = [];
  for (const [key, state] of beforeGrid.entries()) {
    if (state !== 0 && !afterGrid.has(key)) {
      capturedPoints.push(key.split(",").map(Number));
    }
  }
  const addedEdgesByPlayer = {};
  for (const player of serializedPlayers(beforeState.playerCount)) {
    const beforeEdges = new Set(beforeState.edges[player] ?? []);
    addedEdgesByPlayer[player] = (afterState.edges[player] ?? []).filter((edge) => !beforeEdges.has(edge));
  }
  const territoryDelta = Object.fromEntries(
    serializedPlayers(beforeState.playerCount).map((player) => [
      player,
      Number(afterSnapshot.territories?.[player]?.area ?? 0) - Number(beforeSnapshot.territories?.[player]?.area ?? 0),
    ]),
  );
  return {
    capturedPoints,
    addedEdgesByPlayer,
    territoryDelta,
    gameEnded: Boolean(afterSnapshot.gameOver && !beforeSnapshot.gameOver),
  };
}

function toControllerAction(action) {
  if (action.type === "move") return { type: "player_move", point: clonePoint(action.point) };
  if (action.type === "skip") return { type: "player_skip" };
  if (action.type === "root_relocate") return { type: "player_root_relocate", point: clonePoint(action.point) };
  if (action.type === "root_add") return { type: "player_root_add", point: clonePoint(action.point) };
  return { type: "player_resign", color: action.player };
}

function buildTerminalSummary(engine, finalStateHash, eventCount) {
  const snapshot = engine.getSnapshot();
  // Display-only geometry is not part of the frozen replay terminal schema.
  const scores = Object.fromEntries(Object.entries(snapshot.territories ?? {}).map(([player, territory]) => [player, {
    area: territory.area, displayArea: territory.displayArea,
    polygon: territory.polygon ? territory.polygon.map(clonePoint) : null,
  }]));
  return snapshot.gameOver
    ? {
        status: "completed",
        reason: snapshot.resignedPlayers?.length ? "resignation" : "all_remaining_players_skipped",
        lastEventSeq: eventCount,
        winner: snapshot.winner ?? null,
        scores,
        resignedPlayers: [...(snapshot.resignedPlayers ?? [])],
        finalStateHash,
        turnCount: engine.turnCount,
        verified: false,
      }
    : null;
}

export async function createReplayDocument(settings, actions = [], options = {}, hashValue = sha256) {
  if (typeof options === "function") { hashValue = options; options = {}; }
  await reportReplayProgress(options, 0, actions.length);
  const config = normalizeSettings(settings);
  if (!isValidSettings(config)) {
    throw new Error("当前规则或玩家配置不支持导出棋谱。");
  }
  const engine = new GameEngine(engineOptionsFromSettings(config));
  const initialRuleState = serializeRuleState(engine);
  const initialStateHash = await hashValue(initialRuleState);
  const events = [];
  let previousEventHash = GENESIS_EVENT_HASH;
  let currentStateHash = initialStateHash;

  for (let index = 0; index < actions.length; index += 1) {
    if (index) await reportReplayProgress(options, index, actions.length);
    const action = normalizeAction(actions[index]);
    if (!action) throw new Error(`第 ${index + 1} 个动作格式无效。`);
    const actor = action.player ?? engine.currentPlayer;
    if (engine.currentPlayer !== actor && action.type !== "resign") {
      throw new Error(`第 ${index + 1} 个动作不是当前玩家的动作。`);
    }
    const preStateHash = currentStateHash;
    const preState = serializeRuleState(engine);
    const preSnapshot = engine.getSnapshot();
    const preTurnCount = engine.turnCount;
    const result = applyAction(engine, action);
    if (!result.success && !(action.type === "resign" && result.reason === "PLAYER_ALREADY_RESIGNED")) {
      throw new Error(`第 ${index + 1} 个动作无法回放：${result.reason ?? "UNKNOWN"}。`);
    }
    const postState = serializeRuleState(engine);
    const postSnapshot = engine.getSnapshot();
    const normalizedEvent = {
      seq: index + 1,
      type: action.type,
      actor,
      ...(["move", "root_relocate", "root_add"].includes(action.type) ? { point: clonePoint(action.point) } : {}),
      preStateHash,
      postStateHash: await hashValue(postState),
      preTurnCount,
      postTurnCount: engine.turnCount,
      prevEventHash: previousEventHash,
      effects: buildEventEffects(preState, preSnapshot, postState, postSnapshot),
    };
    const eventHash = await hashValue(normalizedEvent);
    events.push({ ...normalizedEvent, eventHash });
    previousEventHash = eventHash;
    currentStateHash = normalizedEvent.postStateHash;
  }

  await reportReplayProgress(options, actions.length, actions.length);
  const finalStateHash = currentStateHash;
  const terminal = buildTerminalSummary(engine, finalStateHash, events.length);
  const document = {
    format: REPLAY_FORMAT,
    schemaVersion: config.rootRulesVersion === "root-v2" ? MULTI_ROOT_REPLAY_SCHEMA_VERSION : REPLAY_SCHEMA_VERSION,
    engineFamily: REPLAY_ENGINE_FAMILY,
    rulesVersion: config.rulesVersion,
    ...(config.protectionRule ? { protectionRule: config.protectionRule } : {}),
    engineBuild: { id: "lifeline-web-runtime-v1", sourceHash: "unavailable",
      connectionRulesVersion: CURRENT_REPLAY_CONNECTION_RULES },
    config,
    initialState: { stateVersion: 1, ruleState: initialRuleState, stateHash: initialStateHash },
    actions: events,
    checkpoints: [],
    terminal,
    integrity: {
      eventCount: events.length,
      finalEventHash: previousEventHash === GENESIS_EVENT_HASH ? null : previousEventHash,
      finalStateHash,
      canonicalDocumentHash: null,
    },
    extensions: options.actors === undefined ? {} : { actors: normalizeActors(options.actors, config) },
  };
  document.integrity.canonicalDocumentHash = await hashValue({ ...document, integrity: { ...document.integrity, canonicalDocumentHash: null } });
  return document;
}

async function validateReplayDocumentWithConnections(document, hashValue, options, connectionRulesVersion = null) {
  const fail = (reason, eventSeq = null) => ({ success: false, reason, eventSeq });
  if (!isPlainObject(document)) return fail("棋谱不是 JSON 对象。");
  if (document.format !== REPLAY_FORMAT || ![REPLAY_SCHEMA_VERSION, MULTI_ROOT_REPLAY_SCHEMA_VERSION].includes(document.schemaVersion)) return fail("棋谱版本不受支持。");
  const documentProtectionRule = document.protectionRule ?? StartProtectionRule.SYMMETRIC;
  if (document.engineFamily !== REPLAY_ENGINE_FAMILY || !SUPPORTED_RULES.has(document.rulesVersion)
    || !SUPPORTED_PROTECTION_RULES.has(documentProtectionRule)) return fail("棋谱规则版本或引擎版本不兼容。");
  if (!isPlainObject(document.config) || !Array.isArray(document.actions) || !isPlainObject(document.initialState)) return fail("棋谱缺少必要字段。");
  await reportReplayProgress(options, 0, document.actions.length);
  let config;
  try { config = normalizeSettings(document.config); }
  catch (_) { return fail("棋谱起点配置无效。"); }
  if (config.rulesVersion !== document.rulesVersion
    || (config.protectionRule ?? StartProtectionRule.SYMMETRIC) !== documentProtectionRule
    || !isValidSettings(config)) return fail("棋谱配置无效。");
  if (document.schemaVersion === REPLAY_SCHEMA_VERSION && config.rootRulesVersion === "root-v2") {
    return fail("旧棋谱版本不能声明多起点规则。");
  }
  if (document.schemaVersion === MULTI_ROOT_REPLAY_SCHEMA_VERSION && config.rootRulesVersion !== "root-v2") {
    return fail("多起点棋谱版本必须声明 root-v2 规则。");
  }
  if (document.extensions?.actors !== undefined) {
    try { normalizeActors(document.extensions.actors, config); }
    catch (error) { return fail(error.message); }
  }
  const engine = new GameEngine(engineOptionsFromSettings(config));
  applyReplayConnectionRules(engine, connectionRulesVersion);
  const initialHash = await hashRuleState(engine, hashValue);
  if (document.initialState.stateHash !== initialHash
    || canonicalize(document.initialState.ruleState) !== canonicalize(serializeRuleState(engine))) return fail("初始局面校验失败。");
  let previousEventHash = GENESIS_EVENT_HASH;
  let currentStateHash = initialHash;
  const actions = [];
  for (const event of document.actions) {
    if (actions.length) await reportReplayProgress(options, actions.length, document.actions.length);
    const seq = event?.seq;
    if (!isPlainObject(event) || seq !== actions.length + 1 || event.prevEventHash !== previousEventHash) return fail("事件顺序或链式哈希校验失败。", seq ?? null);
    const action = normalizeAction(event);
    if (!action || event.actor !== action.player) return fail("事件动作格式无效。", seq);
    if (action.type !== "resign" && event.actor !== engine.currentPlayer) return fail("事件行动方与当前回合不一致。", seq);
    const expectedPre = currentStateHash;
    if (event.preStateHash !== expectedPre || event.preTurnCount !== engine.turnCount) return fail("动作前状态承诺不匹配。", seq);
    const preState = serializeRuleState(engine);
    const preSnapshot = engine.getSnapshot();
    const result = applyAction(engine, action);
    if (!result.success && !(action.type === "resign" && result.reason === "PLAYER_ALREADY_RESIGNED")) return fail(`第 ${seq} 步无法执行：${result.reason ?? "UNKNOWN"}。`, seq);
    const expectedPost = await hashRuleState(engine, hashValue);
    if (event.postStateHash !== expectedPost || event.postTurnCount !== engine.turnCount) return fail("动作后状态承诺不匹配。", seq);
    const effects = buildEventEffects(preState, preSnapshot, serializeRuleState(engine), engine.getSnapshot());
    if (!isPlainObject(event.effects)) return fail("棋谱缺少有效的事件效果校验字段。", seq);
    if (canonicalize(event.effects) !== canonicalize(effects)) return fail("事件效果与规则重放不一致。", seq);
    const eventWithoutHash = { ...event };
    delete eventWithoutHash.eventHash;
    const expectedEventHash = await hashValue(eventWithoutHash);
    if (event.eventHash !== expectedEventHash) return fail("事件哈希校验失败。", seq);
    previousEventHash = event.eventHash;
    currentStateHash = expectedPost;
    actions.push(toControllerAction(action));
  }
  await reportReplayProgress(options, actions.length, document.actions.length);
  const finalStateHash = currentStateHash;
  if (document.integrity?.eventCount !== actions.length || document.integrity?.finalStateHash !== finalStateHash) return fail("棋谱终局完整性校验失败。", actions.length);
  if (document.integrity?.finalEventHash !== (actions.length ? previousEventHash : null)) return fail("棋谱最终事件哈希不匹配。", actions.length);
  if (canonicalize(document.terminal) !== canonicalize(buildTerminalSummary(engine, finalStateHash, actions.length))) return fail("棋谱终局摘要与回放结果不一致。", actions.length);
  if (document.integrity?.canonicalDocumentHash) {
    const expectedDocumentHash = await hashValue({
      ...document,
      integrity: { ...document.integrity, canonicalDocumentHash: null },
    });
    if (document.integrity.canonicalDocumentHash !== expectedDocumentHash) return fail("棋谱文档哈希校验失败。", actions.length);
  }
  return {
    success: true,
    reason: null,
    settings: config,
    actions,
    document: cloneJson(document),
    finalStateHash,
    eventCount: actions.length,
    terminal: document.terminal ?? null,
    ...(connectionRulesVersion ? { connectionRulesVersion } : {}),
  };
}

function supportsLegacyReplayConnections(document) {
  const config = document?.config;
  return document?.schemaVersion === REPLAY_SCHEMA_VERSION
    && document.engineFamily === REPLAY_ENGINE_FAMILY
    && ["territory-v1", "territory-v2"].includes(document.rulesVersion)
    && document.engineBuild?.id === "lifeline-web-runtime-v1"
    && document.engineBuild?.sourceHash === "unavailable"
    && /^sha256:[a-f0-9]{64}$/.test(document.integrity?.canonicalDocumentHash ?? "")
    && [2, 3].includes(config?.playerCount)
    && (config.boardShape === undefined || config.boardShape === "triangle")
    && config.initialPositions === undefined && config.initialRoots === undefined
    && config.turnOrder === undefined && config.protectionRule === undefined
    && (config.rootMode === undefined || config.rootMode === "classic")
    && (config.rootRulesVersion === undefined || config.rootRulesVersion === "root-v1");
}

export async function validateReplayDocument(document, hashValue = sha256, options = {}) {
  const declaredConnections = document?.engineBuild?.connectionRulesVersion;
  if (declaredConnections !== undefined
    && ![CURRENT_REPLAY_CONNECTION_RULES, LEGACY_REPLAY_CONNECTION_RULES].includes(declaredConnections)) {
    return { success: false, reason: "棋谱连线规则版本不受支持。", eventSeq: null };
  }
  if (declaredConnections === LEGACY_REPLAY_CONNECTION_RULES) {
    if (!supportsLegacyReplayConnections(document)) {
      return { success: false, reason: "该棋谱配置不支持历史连线规则。", eventSeq: null };
    }
    return validateReplayDocumentWithConnections(document, hashValue, options, declaredConnections);
  }
  const current = await validateReplayDocumentWithConnections(document, hashValue, options);
  if (current.success || declaredConnections !== undefined || !supportsLegacyReplayConnections(document)
    || !["动作后状态承诺不匹配。", "事件效果与规则重放不一致。"].includes(current.reason)) return current;
  const historical = await validateReplayDocumentWithConnections(document, hashValue, options, LEGACY_REPLAY_CONNECTION_RULES);
  return historical.success ? historical : current;
}

export async function parseAndValidateReplay(text, hashValue = sha256, options = {}) {
  let document;
  try {
    document = JSON.parse(String(text));
  } catch {
    return { success: false, reason: "棋谱文件不是有效 JSON。", eventSeq: null };
  }
  return validateReplayDocument(document, hashValue, options);
}

export function downloadReplayDocument(replayDocument, filename = "lifeline-replay.json") {
  const blob = new Blob([JSON.stringify(replayDocument, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = globalThis.document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function normalizeTopologyAction(action, sampleIds) {
  if (!isPlainObject(action)) return null;
  const type = action.type === "player_move" ? "move"
    : action.type === "player_skip" ? "skip"
      : action.type === "player_resign" ? "resign" : action.type;
  const player = action.player ?? action.color ?? action.actor ?? null;
  if (!["move", "skip", "resign"].includes(type)) return null;
  if (player !== null && !TOPOLOGY_PLAYERS.includes(player)) return null;
  if (type !== "move") return { type, player };
  const vertexId = action.vertexId ?? action.point;
  if (typeof vertexId !== "string" || !sampleIds.has(vertexId)) return null;
  return { type, player, vertexId };
}

function applyTopologyAction(engine, action) {
  // These isolated rule replays verify encoded state rather than UI snapshots.
  // Reuse the batch contract so each action avoids a second full legal scan.
  const previousBatch = engine._isReplayingBatch;
  engine._isReplayingBatch = true;
  try {
    if (action.type === "move") return engine.playMove(action.vertexId);
    if (action.type === "skip") return engine.skipTurn();
    return engine.resignPlayer(action.player ?? engine.currentPlayer);
  } finally {
    engine._isReplayingBatch = previousBatch;
  }
}

function topologyTerminal(engine, finalStateHash, eventCount) {
  if (!engine.gameOver) return null;
  const winner = engine.getWinner();
  return {
    status: "completed",
    reason: engine.resignedPlayers.size ? "resignation" : "all_remaining_players_skipped",
    lastEventSeq: eventCount,
    winner: winner ?? null,
    scores: Object.fromEntries(Object.entries(engine.getScoreboard()).map(([player, territory]) => [
      player,
      { area: territory.area },
    ])),
    finalStateHash,
    turnCount: engine.turnCount,
  };
}

async function ensureTopologyGameEngineRuntime() {
  // Keep normal replay loading compatible with the repository's data-URL
  // isolation harness; a topology replay is the first operation that needs
  // the sibling runtime.
  await import("./TopologyGameEngine.js?v=20261029-unified-r1");
}

/**
 * Create a replay for a board-definition-v1 match. This separate family keeps
 * coordinate-pair replay schema v1 byte-compatible with historical games.
 */
export async function createTopologyReplayDocument(options = {}, actions = []) {
  if (!isPlainObject(options) || (!options.boardDefinition && !options.compiledBoard)) {
    throw new Error("Topology replay requires a boardDefinition or compiledBoard.");
  }
  await reportReplayProgress(options, 0, actions.length, 1);
  await ensureTopologyGameEngineRuntime();
  const engine = new GameEngine({
    boardDefinition: options.boardDefinition,
    compiledBoard: options.compiledBoard,
    playerCount: options.playerCount,
    startPlayer: options.startPlayer,
    ...(options.turnOrder !== undefined ? { turnOrder: options.turnOrder } : {}),
    initialPositions: options.initialPositions,
    rulesVersion: options.rulesVersion ?? "surface-v1",
    deferTerritoryUpdates: false,
  });
  if (!engine.isTopologyBoard) throw new Error("Topology replay requires a topology board.");
  const sampleIds = new Set(engine.getValidPositions());
  const initialState = engine.encodeTopologyState();
  const initialStateHash = await sha256(initialState);
  options.onValidatedState?.(engine, 0, null);
  const events = [];
  let previousEventHash = GENESIS_EVENT_HASH;
  let currentStateHash = initialStateHash;

  for (let index = 0; index < actions.length; index += 1) {
    if (index) await reportReplayProgress(options, index, actions.length, 1);
    const action = normalizeTopologyAction(actions[index], sampleIds);
    if (!action) throw new Error("Invalid topology action at " + (index + 1) + ".");
    const actor = action.player ?? engine.currentPlayer;
    if (actor !== engine.currentPlayer && action.type !== "resign") {
      throw new Error("Topology action is not owned by the current player at " + (index + 1) + ".");
    }
    const preStateHash = currentStateHash;
    const preTurnCount = engine.turnCount;
    const result = applyTopologyAction(engine, { ...action, player: actor });
    if (!result.success) throw new Error("Topology action replay failed: " + (result.reason ?? "UNKNOWN"));
    const event = {
      seq: index + 1,
      type: action.type,
      actor,
      ...(action.type === "move" ? { vertexId: action.vertexId } : {}),
      preStateHash,
      postStateHash: await sha256(engine.encodeTopologyState()),
      preTurnCount,
      postTurnCount: engine.turnCount,
      prevEventHash: previousEventHash,
    };
    const eventHash = await sha256(event);
    events.push({ ...event, eventHash });
    previousEventHash = eventHash;
    currentStateHash = event.postStateHash;
    options.onValidatedState?.(engine, events.length, events[events.length - 1]);
  }

  await reportReplayProgress(options, actions.length, actions.length, 1);
  const finalStateHash = currentStateHash;
  const document = {
    format: TOPOLOGY_REPLAY_FORMAT,
    schemaVersion: TOPOLOGY_REPLAY_SCHEMA_VERSION,
    engineFamily: REPLAY_ENGINE_FAMILY,
    boardHash: engine.boardHash,
    initialState: { topologyState: initialState, stateHash: initialStateHash },
    actions: events,
    terminal: topologyTerminal(engine, finalStateHash, events.length),
    integrity: {
      eventCount: events.length,
      finalEventHash: events.length ? previousEventHash : null,
      finalStateHash,
      canonicalDocumentHash: null,
    },
  };
  document.integrity.canonicalDocumentHash = await sha256({
    ...document,
    integrity: { ...document.integrity, canonicalDocumentHash: null },
  });
  return document;
}

// Mini Game schema 1 commits the complete final state, while the Web family
// commits every event. Verify the original family before producing a separate
// Web navigation document. The source file keeps its original commitments.
async function validateMinigameTopologyReplayDocument(document, options) {
  const fail = (reason, eventSeq = null) => ({ success: false, reason, eventSeq });
  if (document.format !== TOPOLOGY_REPLAY_FORMAT
    || document.schemaVersion !== TOPOLOGY_REPLAY_SCHEMA_VERSION
    || document.rulesVersion !== "surface-v1"
    || !isPlainObject(document.config) || !isPlainObject(document.finalState)
    || !Array.isArray(document.actions) || document.actions.length > 3000
    || document.topologyProtocolVersion !== undefined && document.topologyProtocolVersion !== TOPOLOGY_PROTOCOL_VERSION) {
    return fail("Mini Game topology replay format or version is unsupported.");
  }
  const config = document.config;
  const players = TOPOLOGY_PLAYERS.slice(0, config.playerCount);
  if (!Number.isInteger(config.playerCount) || config.playerCount < 2 || config.playerCount > 6
    || !players.includes(config.startPlayer) || config.rulesVersion !== "surface-v1"
    || config.boardShape !== undefined && config.boardShape !== "custom"
    || config.topologyProtocolVersion !== undefined && config.topologyProtocolVersion !== TOPOLOGY_PROTOCOL_VERSION
    || config.rootMode !== undefined && config.rootMode !== "classic"
    || config.rootRulesVersion !== undefined && config.rootRulesVersion !== "root-v1"
    || config.startingPointMode !== undefined && config.startingPointMode !== "default"
    || Object.hasOwn(config, "initialRoots") || Object.hasOwn(config, "initialPositions")
    || config.turnOrder !== undefined && (!Array.isArray(config.turnOrder) || config.turnOrder.length !== players.length
      || new Set(config.turnOrder).size !== players.length || !config.turnOrder.every(player => players.includes(player))
      || config.turnOrder[0] !== config.startPlayer)) {
    return fail("Mini Game topology replay settings are invalid.");
  }
  try {
    await reportReplayProgress(options, 0, document.actions.length);
    const finalState = document.finalState;
    const decoded = decodeTopologyState(finalState.topologyState);
    if (decoded.contractVersion !== TOPOLOGY_PROTOCOL_VERSION
      || finalState.boardHash !== decoded.boardHash
      || config.boardHash !== undefined && config.boardHash !== decoded.boardHash) {
      return fail("Mini Game topology board or protocol commitment mismatch.");
    }
    const sourceStateHash = await sha256(finalState.topologyState);
    if (finalState.stateHash !== sourceStateHash) return fail("Mini Game topology final-state checksum mismatch.");
    const boardDefinition = config.boardDefinition ?? config.compiledBoard?.definition;
    if (!isPlainObject(boardDefinition)) return fail("Mini Game topology replay has no serialized board definition.");
    if (config.compiledBoard !== undefined) {
      if (!isPlainObject(config.compiledBoard) || config.compiledBoard.boardHash !== decoded.boardHash) {
        return fail("Mini Game compiled-board commitment mismatch.");
      }
      // Treat serialized compiled data as a definition candidate. Rebuild its
      // board identity instead of trusting cached adjacency or path objects.
      await ensureTopologyGameEngineRuntime();
      const compiledCandidate = new GameEngine({
        boardDefinition: config.compiledBoard.definition,
        playerCount: config.playerCount,
        startPlayer: config.startPlayer,
        ...(config.turnOrder !== undefined ? { turnOrder: config.turnOrder } : {}),
        rulesVersion: config.rulesVersion,
        deferTerritoryUpdates: true,
      });
      if (compiledCandidate.boardHash !== decoded.boardHash) return fail("Mini Game compiled-board definition mismatch.");
    }
    const sampleIds = new Set(decoded.board.sampleIds);
    const actions = [];
    for (let index = 0; index < document.actions.length; index++) {
      const original = document.actions[index];
      if (!isPlainObject(original) || Object.hasOwn(original, "point") || Object.hasOwn(original, "actor")) {
        return fail("Mini Game topology action has an invalid canonical position or actor.", index + 1);
      }
      const action = normalizeTopologyAction(original, sampleIds);
      if (!action || action.player !== null && !players.includes(action.player)
        || action.type === "resign" && action.player === null) {
        return fail("Mini Game topology action is invalid.", index + 1);
      }
      actions.push(action);
    }
    const navigationDocument = await createTopologyReplayDocument({
      boardDefinition,
      playerCount: config.playerCount,
      startPlayer: config.startPlayer,
      ...(config.turnOrder !== undefined ? { turnOrder: config.turnOrder } : {}),
      rulesVersion: config.rulesVersion,
      signal: options.signal,
      onProgress: options.onProgress,
      onValidatedState: options.onValidatedState,
    }, actions);
    if (navigationDocument.boardHash !== decoded.boardHash
      || navigationDocument.integrity.finalStateHash !== sourceStateHash) {
      return fail("Mini Game topology replay does not reproduce its complete committed final state.", actions.length);
    }
    return {
      success: true,
      reason: null,
      boardHash: decoded.boardHash,
      actions: navigationDocument.actions.map(action => action.type === "move"
        ? { type: "player_move", vertexId: action.vertexId }
        : action.type === "skip" ? { type: "player_skip" } : { type: "player_resign", color: action.actor }),
      document: navigationDocument,
      sourceDocument: cloneJson(document),
      finalStateHash: sourceStateHash,
      eventCount: actions.length,
      terminal: navigationDocument.terminal,
    };
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    return fail("Mini Game topology replay validation failed: " + (error?.code ?? error?.message ?? error));
  }
}

/** Validate a supported topology replay against an isolated topology engine. */
export async function validateTopologyReplayDocument(document, options = {}) {
  if (isPlainObject(document) && document.engineFamily === MINIGAME_TOPOLOGY_ENGINE_FAMILY) {
    return validateMinigameTopologyReplayDocument(document, options);
  }
  const fail = (reason, eventSeq = null) => ({ success: false, reason, eventSeq });
  if (!isPlainObject(document)
    || document.format !== TOPOLOGY_REPLAY_FORMAT
    || document.schemaVersion !== TOPOLOGY_REPLAY_SCHEMA_VERSION
    || document.engineFamily !== REPLAY_ENGINE_FAMILY
    || !isPlainObject(document.initialState)
    || !Array.isArray(document.actions)) {
    return fail("Topology replay format or version is unsupported.");
  }
  await reportReplayProgress(options, 0, document.actions.length, 1);
  try {
    await ensureTopologyGameEngineRuntime();
  } catch (error) {
    return fail("Topology replay runtime is unavailable: " + (error?.message ?? error));
  }
  let decoded;
  try {
    decoded = decodeTopologyState(document.initialState.topologyState);
  } catch (error) {
    return fail("Invalid topology initial state: " + (error.code ?? error.message));
  }
  if (document.boardHash !== decoded.boardHash) return fail("Topology board hash mismatch.");
  const engine = new GameEngine({
    compiledBoard: decoded.board,
    playerCount: Object.keys(decoded.ruleState.startingVertices).length,
    startPlayer: decoded.ruleState.turnOrder?.[0] ?? decoded.ruleState.currentPlayer ?? undefined,
    ...(decoded.ruleState.turnOrder !== undefined ? { turnOrder: decoded.ruleState.turnOrder } : {}),
    rulesVersion: decoded.ruleState.rulesVersion,
    deferTerritoryUpdates: false,
  });
  try {
    engine.restoreTopologyState(document.initialState.topologyState);
  } catch (error) {
    return fail("Topology initial state cannot be restored: " + (error.code ?? error.message));
  }
  let currentStateHash = await sha256(engine.encodeTopologyState());
  if (document.initialState.stateHash !== currentStateHash) {
    return fail("Topology initial-state commitment mismatch.");
  }
  options.onValidatedState?.(engine, 0, null);
  const sampleIds = new Set(engine.getValidPositions());
  let previousEventHash = GENESIS_EVENT_HASH;
  const actions = [];
  for (const event of document.actions) {
    if (actions.length) await reportReplayProgress(options, actions.length, document.actions.length, 1);
    const seq = event?.seq;
    if (!isPlainObject(event) || seq !== actions.length + 1 || event.prevEventHash !== previousEventHash) {
      return fail("Topology event sequence or chain hash mismatch.", seq ?? null);
    }
    const action = normalizeTopologyAction(event, sampleIds);
    if (!action || event.actor !== (action.player ?? engine.currentPlayer)
      || (action.type !== "resign" && event.actor !== engine.currentPlayer)) {
      return fail("Topology action or actor is invalid.", seq);
    }
    if (event.preStateHash !== currentStateHash
      || event.preTurnCount !== engine.turnCount) {
      return fail("Topology pre-action commitment mismatch.", seq);
    }
    const result = applyTopologyAction(engine, { ...action, player: event.actor });
    const postStateHash = await sha256(engine.encodeTopologyState());
    if (!result.success || event.postStateHash !== postStateHash
      || event.postTurnCount !== engine.turnCount) {
      return fail("Topology post-action commitment mismatch.", seq);
    }
    const withoutHash = { ...event };
    delete withoutHash.eventHash;
    if (event.eventHash !== await sha256(withoutHash)) return fail("Topology event hash mismatch.", seq);
    previousEventHash = event.eventHash;
    currentStateHash = postStateHash;
    actions.push(action);
    options.onValidatedState?.(engine, actions.length, event);
  }
  await reportReplayProgress(options, actions.length, document.actions.length, 1);
  const finalStateHash = currentStateHash;
  if (document.integrity?.eventCount !== actions.length
    || document.integrity?.finalEventHash !== (actions.length ? previousEventHash : null)
    || document.integrity?.finalStateHash !== finalStateHash) {
    return fail("Topology replay terminal integrity mismatch.", actions.length);
  }
  if (canonicalize(document.terminal) !== canonicalize(topologyTerminal(engine, finalStateHash, actions.length))) {
    return fail("Topology replay terminal summary mismatch.", actions.length);
  }
  if (document.integrity?.canonicalDocumentHash !== await sha256({
    ...document,
    integrity: { ...document.integrity, canonicalDocumentHash: null },
  })) {
    return fail("Topology replay document hash mismatch.", actions.length);
  }
  return {
    success: true,
    reason: null,
    boardHash: decoded.boardHash,
    actions: actions.map((action) => action.type === "move"
      ? { type: "player_move", vertexId: action.vertexId }
      : action.type === "skip" ? { type: "player_skip" }
        : { type: "player_resign", color: action.player }),
    document: cloneJson(document),
    finalStateHash,
    terminal: document.terminal,
  };
}
