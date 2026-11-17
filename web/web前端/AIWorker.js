import { GameEngine } from "./GameEngine.js?v=20261029-unified-r1";
import { deserializeEngineEdges, restoreEngineRootState } from "./AIStateProtocol.js?v=20261029-unified-r1";
import { GreedyAI, MCTSAI, MinimaxAI, restoreState, saveState } from "./AIEngine.js?v=20261029-unified-r1";
import { applyRootTacticalOverlay } from "./RootTacticalOverlay.js?v=20261029-unified-r1";

const TERMINAL_WINNING_PASS_WINDOW_MS = 60;

function canonicalTerminalWinningPass(engine, player, now = () => performance.now()) {
  try {
    const started = now();
    if (!Number.isFinite(started)) return null;
    const deadline = started + TERMINAL_WINNING_PASS_WINDOW_MS;
    if (engine.gameOver || engine.currentPlayer !== player) return null;
    const remaining = engine.activePlayers.filter((candidate) => !engine.resignedPlayers.has(candidate));
    if (remaining.length < 2 || engine.consecutiveSkips !== remaining.length - 1) return null;

    const isolated = new GameEngine({
      gridSize: engine.gridSize,
      playerCount: engine.playerCount,
      boardShape: engine.boardShape,
      startPlayer: engine.startPlayer,
      ...(engine.explicitTurnOrder ? { turnOrder: [...engine.turnOrder] } : {}),
      initialPositions: engine.initialPositions,
      initialRoots: engine.initialRoots,
      rootMode: engine.rootMode,
      rootRulesVersion: engine.rootRulesVersion,
      rulesVersion: engine.rulesVersion,
      protectionRule: engine.protectionRule,
      deferTerritoryUpdates: true,
    });
    restoreState(isolated, saveState(engine));
    isolated._isReplayingBatch = true;
    // Keep the classic probe on its established placement-only path. Besides
    // preserving the bounded fallback contract, this avoids making legacy AI
    // policy evaluation depend on the newer root-action enumerator. Dynamic
    // root modes must include their non-placement actions before deciding that
    // PASS is the only continuation.
    const hasNonPassAction = isolated.rootMode === "classic"
      ? isolated._hasValidMoves(player)
      : isolated._hasAnyNonPassAction(player);
    if (!hasNonPassAction) return null;
    if (now() >= deadline) return null;

    const result = isolated.skipTurn();
    if (!result.success || !isolated.gameOver) return null;
    if (now() >= deadline) return null;
    GameEngine.prototype._updateTerritories.call(isolated);
    // Native scoring is synchronous. Once it completes, retain its exact
    // winning result even when that call crossed the soft probe deadline.
    const bestArea = Math.max(...remaining.map((candidate) => isolated.cachedTerritories[candidate].area));
    const winners = remaining.filter((candidate) => isolated.cachedTerritories[candidate].area === bestArea);
    const winner = isolated.getWinner();
    if (winners.length !== 1 || winners[0] !== player || winner !== player) return null;
    return { point: null, type: "pass", score: 1_000_000 };
  } catch (_) {
    return null;
  }
}

self.onmessage = async (event) => {
  if (event.data?.type === "WARMUP") {
    try {
      const { warmMultiplayerResources } = await import("./MultiplayerAIWarmup.js?v=20261029-unified-r1");
      await warmMultiplayerResources(event.data);
    } catch (_) {
      // Resource failure is speculative, never a formal result or request error.
      self.postMessage({ type: "WARMUP_FAILED" });
    }
    return;
  }
  if (event.data?.type !== "COMPUTE") {
    return;
  }

  const requestStarted = globalThis.performance?.now?.() ?? Date.now();
  try {
    const {
      serializedState,
      aiPlayer,
      depth = 3,
      topN = 5,
      strategy = "minimax",
      requestId = null,
    } = event.data;
    if (serializedState?.isTopologyBoard) {
      // Resolve the topology runtime only for topology work.  Legacy worker
      // test harnesses intentionally import this source through a data URL,
      // where a top-level relative import would be invalid.
      const [topologyStateModule, topologyAiModule, topologySearchModule] = await Promise.all([
        import("./TopologyStateCodec.js?v=20261029-unified-r1"),
        import("./TopologyAIAdapter.js?v=20261029-unified-r1"),
        import("./TopologySearchAI.js?v=20261029-unified-r1"),
        import("./TopologyGameEngine.js?v=20261029-unified-r1"),
      ]);
      const { decodeTopologyState } = topologyStateModule;
      const {
        TOPOLOGY_AI_ADAPTER_VERSION,
        TOPOLOGY_AI_ROUTE,
        TOPOLOGY_AI_PASS,
        buildTopologyAIState,
        validateTopologyAIRequest,
      } = topologyAiModule;
      if (strategy !== "topology-generic") {
        throw new Error("Topology boards require the explicit topology-generic AI route.");
      }
      const decoded = decodeTopologyState(serializedState.topologyState);
      if (decoded.boardHash !== serializedState.boardHash) {
        throw new Error("Topology AI state boardHash does not match its encoded board.");
      }
      const engine = new GameEngine({
        compiledBoard: decoded.board,
        playerCount: Object.keys(decoded.ruleState.startingVertices).length,
        startPlayer: decoded.ruleState.turnOrder?.[0] ?? decoded.ruleState.currentPlayer ?? undefined,
        ...(decoded.ruleState.turnOrder !== undefined ? { turnOrder: decoded.ruleState.turnOrder } : {}),
        rulesVersion: decoded.ruleState.rulesVersion,
        deferTerritoryUpdates: false,
      });
      engine.restoreTopologyState(serializedState.topologyState);
      if (engine.currentPlayer !== aiPlayer) {
        throw new Error("Topology AI request player is not the current player.");
      }
      const coverageByPlayer = engine._coverageByPlayer();
      const logicalPathsByPlayer = Object.fromEntries(engine.activePlayers.map((player) => [
        player,
        [...engine.topologyPaths[player].values()].map((path) => ({ ...path })),
      ]));
      const state = buildTopologyAIState(engine.compiledBoard, {
        rulesVersion: engine.rulesVersion,
        positionRevision: engine.positionRevision,
        currentPlayer: engine.currentPlayer,
        // Search generates rule-checked moves under the same absolute budget;
        // do not perform a separate, unbounded duplicate legality scan here.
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
      if (!validation.ok) throw new Error("Invalid topology AI request: " + validation.errors.map((error) => error.code).join(","));
      const topologyTimeLimitMs = Math.max(25, Math.min(5000, Number(event.data.timeLimitMs) || 3000));
      const { moves, searchInfo } = topologySearchModule.searchTopologyMoves(engine, {
        aiPlayer, maxDepth: event.data.depth ?? Math.max(3, 2 * engine._getRemainingPlayers().length), topN,
        timeLimitMs: topologyTimeLimitMs,
        deadline: requestStarted + topologyTimeLimitMs,
      });
      self.postMessage({
        type: "RESULT",
        requestId,
        strategy,
        boardHash: engine.boardHash,
        positionRevision: engine.positionRevision,
        rulesVersion: engine.rulesVersion,
        currentPlayer: engine.currentPlayer,
        moves,
        searchInfo,
        modelInfo: {
          id: TOPOLOGY_AI_ROUTE,
          route: TOPOLOGY_AI_ROUTE,
          strengthVerified: false,
        },
      });
      return;
    }
    const engine = new GameEngine({
      gridSize: serializedState.gridSize,
      playerCount: serializedState.playerCount,
      boardShape: serializedState.boardShape,
      startPlayer: serializedState.startPlayer,
      ...(serializedState.turnOrder !== undefined ? { turnOrder: serializedState.turnOrder } : {}),
      initialPositions: serializedState.initialPositions,
      initialRoots: serializedState.initialRoots,
      rootMode: serializedState.rootMode,
      rootRulesVersion: serializedState.rootRulesVersion,
      rulesVersion: serializedState.rulesVersion,
      protectionRule: serializedState.protectionRule,
    });
    restoreEngineRootState(engine, serializedState);

    restoreState(engine, {
      grid: new Map(serializedState.gridEntries),
      edges: deserializeEngineEdges(serializedState, engine.activePlayers),
      historyHashes: new Set(serializedState.historyHashes),
      roots: serializedState.roots,
      rootActionsRemaining: serializedState.rootActionsRemaining,
      consecutiveSkips: serializedState.consecutiveSkips,
      resignedPlayers: new Set(serializedState.resignedPlayers ?? []),
      currentPlayer: serializedState.currentPlayer,
      gameOver: serializedState.gameOver,
      turnCount: serializedState.turnCount,
      positionRevision: serializedState.positionRevision ?? 0,
      // The compact worker protocol intentionally omits the display territory
      // cache.  Mark it stale so a terminal leaf reached only by PASS still
      // computes the exact native area instead of reading the fresh engine's
      // initial 0/1-point cache.
      territoryStateRevision: serializedState.territoryStateRevision
        ?? serializedState.positionRevision
        ?? 0,
      territoryCacheRevision: serializedState.territoryCacheRevision ?? -1,
      cachedTerritories: engine.cachedTerritories,
    });

    // Search implementations suppress display-only territory updates while
    // replaying speculative moves and use their fast heuristic at nonterminal
    // leaves.  Keep the native updater available: exact terminal evaluation,
    // including a voluntary PASS, must use the real area/winner.

    const nativeShape = engine.playerCount >= 4 ? "hexagon" : "triangle";
    if (engine.boardShape !== nativeShape && !["greedy", "minimax", "mcts", "multiplayer"].includes(strategy)) {
      throw new Error("当前模型不支持所选棋盘形状，请选择通用 AI。");
    }
    if (engine.rootMode !== "classic" && !["greedy", "minimax", "mcts"].includes(strategy)) {
      throw new Error("新起点玩法仅支持已适配的通用 AI；旧模型和多人优化路径已禁用。");
    }

    let ai = null;
    let modelInfo = null;
    if (strategy === "greedy") {
      ai = new GreedyAI();
      modelInfo = { strategy: "greedy", runtime_policy: "generic-rule-greedy", trained_model: false };
    } else if (strategy === "minimax") {
      ai = new MinimaxAI(depth);
    } else if (strategy === "mcts") {
      ai = new MCTSAI({
        simulations: event.data?.simulations ?? 64,
        rolloutDepth: event.data?.rolloutDepth ?? 40,
        seed: event.data?.seed ?? 0x1f123bb5,
      });
    } else if (strategy === "neural-puct") {
      if (engine.playerCount !== 2) throw new Error("模型不支持此棋盘/规则/玩家数。");
      const { loadResearchModel, NeuralPUCTAI, supportsResearchInference } = await import("./ResearchAI.js?v=20261029-unified-r1");
      const model = await loadResearchModel(event.data?.modelId);
      if (!supportsResearchInference(model.spec, engine)) throw new Error("模型不支持此棋盘/规则/玩家数。");
      modelInfo = { id: model.spec.id, seed: model.spec.seed ?? 20260825,
        trainedBoardSizes: model.spec.trained_board_sizes, evidenceTier: model.spec.evidence_tier ?? "legacy",
        compatibility: model.spec.compatibility ?? "territory-v2 trial", checkpoint: model.spec.checkpoint,
        simulations: event.data?.simulations ?? 16, cPuct: event.data?.cPuct ?? 1.5 };
      ai = new NeuralPUCTAI(model, {
        simulations: event.data?.simulations ?? 16,
        cPuct: event.data?.cPuct ?? 1.5,
      });
    } else if (strategy === "model-free") {
      if (engine.playerCount !== 2) throw new Error("model-free 网页模型仅支持双人局面。");
      const { loadModelFreeModel, ModelFreeAI } = await import("./ModelFreeAI.js?v=20261029-unified-r1");
      const model = await loadModelFreeModel(event.data?.modelId);
      ai = new ModelFreeAI(model);
    } else if (strategy === "multiplayer") {
      const { loadMultiplayerRuntime } = event.data?.modelId === "multiplayer-hard-v1"
        ? await import("./MultiplayerHardWorkerRuntime.js?v=20261030-turn-order-r1")
        : await import("./MultiplayerRuntime.js?v=20261029-unified-r1");
      const runtime = await loadMultiplayerRuntime(event.data?.modelId, engine);
      ai = runtime.ai;
      modelInfo = runtime.modelInfo;
      if (modelInfo?.id !== event.data?.modelId) throw new Error("多人 AI 模型身份校验失败。");
    } else if (strategy === "three-player") {
      const { loadThreePlayerRuntime } = await import("./ThreePlayerRuntime.js?v=20261029-unified-r1");
      const runtime = await loadThreePlayerRuntime(event.data?.modelId, engine);
      ai = runtime.ai;
      modelInfo = runtime.modelInfo;
    } else if (strategy === "hex-player") {
      const { loadHexPlayerRuntime } = await import("./HexPlayerRuntime.js?v=20261029-unified-r1");
      const runtime = await loadHexPlayerRuntime(event.data?.modelId, engine);
      ai = runtime.ai;
      modelInfo = runtime.modelInfo;
    }
    if (!ai) {
      throw new Error(`Unsupported AI strategy: ${strategy}`);
    }
    // Resolve a certain terminal PASS before READY. Multiplayer callers start
    // their decision watchdog at READY, so exact legality/area work must remain
    // part of loading rather than silently consuming the model's move budget.
    const exactWinningPass = topN > 0 ? canonicalTerminalWinningPass(engine, aiPlayer) : null;
    const decisionStarted = globalThis.performance?.now?.() ?? Date.now();
    if (strategy === "multiplayer" || event.data.enableProgress === true) {
      // Loading can include network requests. Start the caller's decision
      // watchdog only once this exact model is ready to compute this position.
      self.postMessage({ type: "READY", requestId, strategy,
        positionRevision: serializedState.positionRevision ?? 0,
        rulesVersion: serializedState.rulesVersion,
        protectionRule: serializedState.protectionRule,
        currentPlayer: serializedState.currentPlayer, rootStateIdentity: serializedState.rootStateIdentity, modelInfo });
    }
    const decisionDeadline = decisionStarted + Math.max(25, Math.min(5000, Number(event.data.timeLimitMs) || 3000));
    let bestProgress = null;
    let lastProgressAt = -Infinity, lastProgressReason = null;
    const publishProgress = (move, reason) => {
      if (event.data.enableProgress !== true || !Array.isArray(move?.point)
          || move.point.length !== 2 || !move.point.every(Number.isInteger)) return;
      const progressAt = globalThis.performance?.now?.() ?? Date.now();
      if (reason === lastProgressReason && progressAt - lastProgressAt < 150) return;
      bestProgress = { ...move, type: "move", point: [...move.point] };
      lastProgressAt = progressAt;
      lastProgressReason = reason;
      self.postMessage({ type: "PROGRESS", requestId, strategy,
        positionRevision: serializedState.positionRevision ?? 0,
        rulesVersion: serializedState.rulesVersion,
        protectionRule: serializedState.protectionRule,
        currentPlayer: serializedState.currentPlayer,
        rootStateIdentity: serializedState.rootStateIdentity,
        modelInfo,
        moves: [bestProgress],
        searchInfo: { complete: false, fallback: true, fallbackReason: reason } });
    };
    // Only opted-in live play receives progress; analysis and older consumers
    // retain their single-result protocol. This is a legal emergency fallback,
    // explicitly not a model prediction or completed search iteration.
    if (event.data.enableProgress === true && !exactWinningPass && topN > 0) {
      for (const point of engine.validPositions) {
        if ((globalThis.performance?.now?.() ?? Date.now()) >= decisionDeadline) break;
        if (!engine._evaluateMove(point, aiPlayer).legal) continue;
        publishProgress({ point, score: null }, "first-legal-action-not-policy");
        break;
      }
    }
    let rankedMoves = exactWinningPass ? [exactWinningPass]
      : ai.getTopMoves(engine, aiPlayer, topN > 0 ? Math.max(2, topN) : topN,
        { terminalWinningPassPrechecked: strategy === "multiplayer", deadline: decisionDeadline,
          onProgress: (move) => publishProgress(move, "partial-policy-candidate") });
    const usedProgressFallback = topN > 0 && !rankedMoves.length && Boolean(bestProgress);
    if (usedProgressFallback) rankedMoves = [bestProgress];
    if (topN > 0 && !rankedMoves.length && event.data.enableProgress === true
        && (globalThis.performance?.now?.() ?? Date.now()) >= decisionDeadline) {
      throw new Error("AI decision budget expired without a verified legal action.");
    }
    const overlayDeadline = Math.min(decisionDeadline,
      (globalThis.performance?.now?.() ?? Date.now()) + 200);
    const tactical = exactWinningPass || topN <= 0 || engine.rootRulesVersion === "root-v2"
      ? { moves: rankedMoves, receipt: { status: "not-applicable", complete: false } }
      : applyRootTacticalOverlay(engine, aiPlayer, rankedMoves, { deadline: overlayDeadline });
    rankedMoves = tactical.moves;
    let endgameInfo = null;
    // Spend only the remaining request budget. An incomplete terminal tree
    // preserves the completed policy ranking.
    if (!exactWinningPass && !usedProgressFallback && topN > 0 && strategy === "minimax"
        && engine.playerCount === 2 && engine.boardShape === "triangle"
        && engine.rulesVersion === "territory-v3" && engine.rootMode === "classic"
        && engine.validPositions.length <= 55 && rankedMoves.length
        && ai.lastSearch?.partial === false) {
      try {
        const { solveExactEndgame } = await import("./ExactEndgame.js?v=20261117-endgame-r1");
        const solved = solveExactEndgame(engine, { player: aiPlayer, deadline: decisionDeadline });
        const { roots, ...summary } = solved;
        endgameInfo = summary;
        if (solved.status === "complete") {
          const key = point => point === null ? "PASS" : point.join(",");
          const baselineOrder = new Map(rankedMoves.map((move, index) => [key(move.point), index]));
          const baseline = roots.find(root => key(root.point) === key(rankedMoves[0].point));
          if (!baseline) throw new Error("Completed policy action is absent from the exact legal roots.");
          const nativeOrder = new Map(roots.map((root, index) => [key(root.point), rankedMoves.length + index]));
          const ordered = [...roots].sort((left, right) => right.value - left.value
            || (baselineOrder.get(key(left.point)) ?? nativeOrder.get(key(left.point)))
              - (baselineOrder.get(key(right.point)) ?? nativeOrder.get(key(right.point))));
          const exactMoves = ordered.map(root => ({ point: root.point,
            ...(root.point === null ? { type: "pass" } : {}), score: root.value * 1_000_000,
            scoreSource: "exact-terminal-outcome" }));
          const placements = exactMoves.filter(move => move.point !== null);
          const nextMoves = exactMoves[0].point === null ? [exactMoves[0], ...placements] : placements;
          const nextInfo = { ...summary, rootActionsCompleted: roots.length, includesPass: true,
            allRootValuesExact: true, baselineOutcome: baseline.value,
            selectedOutcome: ordered[0].value,
            decisionChanged: key(ordered[0].point) !== key(baseline.point) };
          rankedMoves = nextMoves;
          endgameInfo = nextInfo;
        }
      } catch (error) {
        endgameInfo = { status: "error", reason: error instanceof Error ? error.message : String(error) };
      }
    }
    const moves = rankedMoves.slice(0, Math.max(0, Math.floor(topN)));
    self.postMessage({
      type: "RESULT",
      requestId,
      strategy,
      positionRevision: serializedState.positionRevision ?? 0,
      rulesVersion: serializedState.rulesVersion,
      protectionRule: serializedState.protectionRule,
      currentPlayer: serializedState.currentPlayer,
      rootStateIdentity: serializedState.rootStateIdentity,
      moves,
      modelInfo,
      tacticalInfo: { ...tactical.receipt,
        ...(endgameInfo?.status === "complete" ? { finalSelection: "exact-terminal-outcome" } : {}) },
      ...(exactWinningPass || ai.lastSearch || usedProgressFallback ? { searchStats: {
        ...(exactWinningPass
          ? { algorithm: "native-terminal-winning-pass", complete: true, partial: false }
          : ai.lastSearch ?? {}),
        ...(endgameInfo ? { exactEndgame: endgameInfo } : {}),
        ...(endgameInfo?.status === "complete" ? { decisionSource: "exact-terminal-outcome" } : {}),
        ...(usedProgressFallback ? { partial: true, decisionSource: "verified-progress-fallback" } : {}),
      } } : {}),
    });
  } catch (error) {
    self.postMessage({
      type: "ERROR",
      requestId: event.data?.requestId ?? null,
      positionRevision: event.data?.serializedState?.positionRevision ?? 0,
      rulesVersion: event.data?.serializedState?.rulesVersion,
      protectionRule: event.data?.serializedState?.protectionRule,
      currentPlayer: event.data?.serializedState?.currentPlayer,
      ...(event.data?.serializedState?.isTopologyBoard
        ? { boardHash: event.data?.serializedState?.boardHash } : {}),
      rootStateIdentity: event.data?.serializedState?.rootStateIdentity,
      message: error instanceof Error ? error.message : String(error),
      ...(typeof error?.code === "string" && error.code.startsWith("ULTIMATE_") ? { code: error.code } : {}),
    });
  }
};
