import { GameEngine } from "../../web前端/GameEngine.js";
import { deserializeEngineEdges } from "../../web前端/AIStateProtocol.js?v=20261021-boardshapes1";
import { GreedyAI, MCTSAI, MinimaxAI, restoreState } from "../../web前端/AIEngine.js";

self.onmessage = async (event) => {
  if (event.data?.type === "WARMUP") {
    try {
      const { warmMultiplayerResources } = await import("./MultiplayerAIWarmup.candidate.mjs");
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

  try {
    const {
      serializedState,
      aiPlayer,
      depth = 3,
      topN = 5,
      strategy = "minimax",
      requestId = null,
    } = event.data;
    const engine = new GameEngine({
      gridSize: serializedState.gridSize,
      playerCount: serializedState.playerCount,
      boardShape: serializedState.boardShape,
      startPlayer: serializedState.startPlayer,
      initialPositions: serializedState.initialPositions,
      rulesVersion: serializedState.rulesVersion,
    });

    restoreState(engine, {
      grid: new Map(serializedState.gridEntries),
      edges: deserializeEngineEdges(serializedState, engine.activePlayers),
      historyHashes: new Set(serializedState.historyHashes),
      consecutiveSkips: serializedState.consecutiveSkips,
      resignedPlayers: new Set(serializedState.resignedPlayers ?? []),
      currentPlayer: serializedState.currentPlayer,
      gameOver: serializedState.gameOver,
      turnCount: serializedState.turnCount,
      positionRevision: serializedState.positionRevision ?? 0,
      cachedTerritories: engine.cachedTerritories,
    });

    // 搜索期间跳过昂贵的领土计算（评估函数用 fastTerritoryBFS 代替）
    engine._updateTerritories = () => {};

    const nativeShape = engine.playerCount >= 4 ? "hexagon" : "triangle";
    if (engine.boardShape !== nativeShape && !["greedy", "minimax", "mcts", "multiplayer"].includes(strategy)) {
      throw new Error("当前模型不支持所选棋盘形状，请选择通用 AI。");
    }

    let ai = null;
    let modelInfo = null;
    if (strategy === "greedy") {
      ai = new GreedyAI();
    } else if (strategy === "minimax") {
      ai = new MinimaxAI(depth);
    } else if (strategy === "mcts") {
      ai = new MCTSAI({
        simulations: event.data?.simulations ?? 64,
        rolloutDepth: event.data?.rolloutDepth ?? 40,
        seed: event.data?.seed ?? 0x1f123bb5,
      });
    } else if (strategy === "neural-puct") {
      const { loadResearchModel, NeuralPUCTAI } = await import("../../web前端/ResearchAI.js?v=20261020-three1");
      const model = await loadResearchModel(event.data?.modelId);
      modelInfo = { id: model.spec.id, seed: model.spec.seed ?? 20260825,
        trainedBoardSizes: model.spec.trained_board_sizes, evidenceTier: model.spec.evidence_tier ?? "legacy",
        compatibility: model.spec.compatibility ?? "territory-v2 trial", checkpoint: model.spec.checkpoint,
        simulations: event.data?.simulations ?? 16, cPuct: event.data?.cPuct ?? 1.5 };
      ai = new NeuralPUCTAI(model, {
        simulations: event.data?.simulations ?? 16,
        cPuct: event.data?.cPuct ?? 1.5,
      });
    } else if (strategy === "model-free") {
      const { loadModelFreeModel, ModelFreeAI } = await import("../../web前端/ModelFreeAI.js?v=20261020-three1");
      const model = await loadModelFreeModel(event.data?.modelId);
      ai = new ModelFreeAI(model);
    } else if (strategy === "multiplayer") {
      const { loadMultiplayerRuntime } = await import("../../web前端/MultiplayerRuntime.js?v=20261022-multiplayer1");
      const runtime = await loadMultiplayerRuntime(event.data?.modelId, engine);
      ai = runtime.ai;
      modelInfo = runtime.modelInfo;
      if (modelInfo?.id !== event.data?.modelId) throw new Error("多人 AI 模型身份校验失败。");
    } else if (strategy === "three-player") {
      const { loadThreePlayerRuntime } = await import("../../web前端/ThreePlayerRuntime.js?v=20261021-three4");
      const runtime = await loadThreePlayerRuntime(event.data?.modelId, engine);
      ai = runtime.ai;
      modelInfo = runtime.modelInfo;
    } else if (strategy === "hex-player") {
      const { loadHexPlayerRuntime } = await import("../../web前端/HexPlayerRuntime.js?v=20261021-hexsearch5");
      const runtime = await loadHexPlayerRuntime(event.data?.modelId, engine);
      ai = runtime.ai;
      modelInfo = runtime.modelInfo;
    }
    if (!ai) {
      throw new Error(`Unsupported AI strategy: ${strategy}`);
    }
    if (strategy === "multiplayer") {
      // Loading can include network requests. Start the caller's decision
      // watchdog only once this exact model is ready to compute this position.
      self.postMessage({ type: "READY", requestId, strategy,
        positionRevision: serializedState.positionRevision ?? 0,
        rulesVersion: serializedState.rulesVersion,
        currentPlayer: serializedState.currentPlayer, modelInfo });
    }
    const moves = ai.getTopMoves(engine, aiPlayer, topN);
    self.postMessage({
      type: "RESULT",
      requestId,
      strategy,
      positionRevision: serializedState.positionRevision ?? 0,
      rulesVersion: serializedState.rulesVersion,
      currentPlayer: serializedState.currentPlayer,
      moves,
      modelInfo,
      ...(ai.lastSearch ? { searchStats: ai.lastSearch } : {}),
    });
  } catch (error) {
    self.postMessage({
      type: "ERROR",
      requestId: event.data?.requestId ?? null,
      positionRevision: event.data?.serializedState?.positionRevision ?? 0,
      rulesVersion: event.data?.serializedState?.rulesVersion,
      currentPlayer: event.data?.serializedState?.currentPlayer,
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
