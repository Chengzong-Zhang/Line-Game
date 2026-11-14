import { PLAYER_PALETTE } from "./PlayerPalette.js?v=20261114-geometric-space-r1";
import { Player } from "./GameEngine.js?v=20261029-unified-r1";
import { ALL_PLAYERS } from "./OnlineAppState.js?v=20261029-unified-r1";

// 文案、比分格式化和错误提示都集中放在这里，避免 UI 文件里散落大量字符串。

export const UI_STYLE_STORAGE_KEY = "triaxis-ui-style";
export const UI_STYLE_CASUAL = "casual";
export const UI_STYLE_ACADEMIC = "academic";

function normalizeUiStyle(uiStyle) {
  return uiStyle === UI_STYLE_ACADEMIC ? UI_STYLE_ACADEMIC : UI_STYLE_CASUAL;
}

function inferUiStyleFromHostname(hostname = globalThis.location?.hostname) {
  const normalizedHostname = String(hostname ?? "").trim().toLowerCase();

  if (normalizedHostname.includes("lifelinegame.cn")) {
    return UI_STYLE_ACADEMIC;
  }

  if (normalizedHostname === "localhost" || normalizedHostname === "127.0.0.1" || normalizedHostname === "81.70.240.251") {
    return UI_STYLE_CASUAL;
  }

  return UI_STYLE_CASUAL;
}

const EN_TEXTS = Object.freeze({
  pageTitle: "生命线策略棋",
  languageLabel: "Language",
  uiStyleLabel: "Terminology",
  uiStyleCasualAction: "Casual",
  uiStyleAcademicAction: "Academic",
  heroTitle: "生命线策略棋",
  heroCopy: "Rules still run in the browser. The FastAPI relay server only creates rooms and forwards match actions.",
  statusLabel: "Match Feed",
  stageFocusEyebrow: "Center Stage",
  boardDockTitle: "Board Deck",
  boardDockCopy: "Setup, status, and local actions",
  guideDockTitle: "Guide Deck",
  guideDockCopy: "Rules, design notes, and credits",
  guideDockBadge: "4 groups",
  networkDockTitle: "Lobby Deck",
  localShort: "Local",
  networkDockCopy: "Online rooms and account",
  guideEyebrow: "Reading Room",
  guideTitle: "Guide",
  guideRulesEyebrow: "Rules",
  guideRulesTitle: "Rules",
  guideRulesCopy: "Keep this section folded by default, then open the version you want to read in the centered panel.",
  guideRulesOpen: "Open the three rule versions",
  guideRuleSimpleTitle: "Essential",
  guideRuleSimpleSubtitle: "The shortest way to learn",
  guideRuleWarTitle: "Metaphor",
  guideRuleWarSubtitle: "Understand it as a war story",
  guideRuleMathTitle: "Abstract",
  guideRuleMathSubtitle: "Graph theory and game theory flavor",
  guideTopologyTitle: "Topology boards",
  guideTopologySubtitle: "Seams, real boundaries, and safe surface play",
  guideWhyEyebrow: "Why It Works",
  guideWhyTitle: "Why It Works",
  guideWhySubtitle: "What makes this game special",
  guideWhyTalkTitle: "Talk",
  guideWhyTalkSubtitle: "Expansion and fragile supply lines",
  guideWhyCodeTitle: "Code",
  guideWhyCodeSubtitle: "Rules, search, and reliable state",
  guideWhyTheoryTitle: "Theory",
  guideWhyTheorySubtitle: "Quadratic board, cubic visibility",
  guideThanksEyebrow: "Thanks",
  guideThanksTitle: "Thanks",
  guideThanksSubtitle: "All agents involved in the game",
  guideCloseAction: "Close",
  guideIllustrationCaption: "Board sketch: nodes auto-connect, cutting an enemy line can erase its disconnected parts.",
  openPanelAction: "Open Panel",
  languageZhAction: "中文",
  languageEnAction: "English",
  toggleOn: "ON",
  toggleOff: "OFF",
  skipTurnAction: "Skip Turn",
  closePanel: "Close Panel",
  boardTitle: "Triangular Board",
  boardEyebrow: "Board",
  boardAriaLabel: "TriAxis triangular board",
  localControls: "Local Controls",
  controlsEyebrow: "Local Controls",
  duelDeskTitle: "Duel Desk",
  currentTurnLabel: "Current Turn",
  boardStatus: "Board Status",
  boardStatusEyebrow: "Match State",
  onlineMatch: "Online Match",
  onlineEyebrow: "Relay Room",
  authEyebrow: "Account",
  authTitle: "Player Login",
  authLoggedIn: "Welcome",
  authRequired: "Log in before connecting to online rooms.",
  authUsername: "Username",
  authPassword: "Password",
  authLoginTab: "Login",
  authRegisterTab: "Register",
  authLoginAction: "Log In",
  authRegisterAction: "Create Account",
  authLogout: "Log Out",
  authRegisterSuccess: "Registration succeeded. Please log in with your new account.",
  connectServer: "Connect Server",
  createRoom: "Create Room",
  joinRoom: "Join Room",
  leaveRoom: "Leave Room",
  readyAction: "Ready Game",
  cancelReadyAction: "Cancel Ready",
  closePrompt: "Close Prompt",
  roomLobby: "Room Lobby",
  roomControls: "Host Controls",
  roomPlayers: "Players",
  roomYou: "You",
  roomHost: "Host",
  roomReadyTag: "Ready",
  roomIdleTag: "Idle",
  roomOfflineTag: "Offline",
  starterLabel: "First Move",
  startCountdown: "Starting Soon",
  roomId: "Room ID",
  roomPlaceholder: "Enter 4-digit room ID",
  roomLabel: "Room",
  playerLabel: "Player",
  playerCountLabel: "Players",
  gridSizeLabel: "Board Size",
  turnTimerLabel: "Turn Timer",
  turnTimerDurationLabel: "Timer Seconds",
  turnTimerHint: "Shows a countdown for every human or online turn. The active side auto-skips at zero; AI turns pause without skipping.",
  yourSide: "Your Side",
  turnCount: "Turn Count",
  legalMoves: "Legal Moves",
  blueTerritory: "Blue Territory",
  redTerritory: "Red Territory",
  purpleTerritory: "Purple Territory",
  setupLabel: "Match Setup",
  lockedLabel: "Locked",
  area: "Area",
  territorySuffix: " Territory",
  turnSuffix: " Turn",
  gameOver: "Game Over",
  whatIsConnect: 'What does "Connect Server" do?',
  connectExplanation: "It connects to the configured WebSocket server so you can create rooms, join rooms, and sync moves. This stays as a separate button because solo play does not need the network.",
  soloHelp: "In solo mode you can click the board, skip a turn, or reset the match at any time.",
  onlineOverHelp: "This online round is over. Starting the next round keeps the same room and all players.",
  onlinePlayHelp: "Any player may skip on their own turn. If a side has no legal moves, the engine auto-skips that turn. Restarting an unfinished online match is treated as a resignation request.",
  startNewSolo: "Start Game",
  resetBoard: "Reset Board",
  concedeAction: "Concede",
  startNextOnline: "Start Game",
  resignAndRestart: "Resign And Restart",
  countdownLabel: (seconds) => `Countdown ${seconds}s`,
  countdownPaused: "Countdown Paused",
  countdownFinished: "Countdown Ended",
  skipNotice: (player) => `${player} skipped the turn.`,
  idle: "Idle",
  connecting: "Connecting",
  connected: "Connected",
  reconnecting: "Reconnecting",
  disconnected: "Disconnected",
  error: "Connection Error",
  solo: "Solo Mode",
  waiting: "Waiting",
  lobby: "Lobby",
  countdown: "Countdown",
  ready: "Room Ready",
  offline: "Room Offline",
  inProgress: "In Progress",
  draw: "Draw",
  unassigned: "Unassigned",
  waitingStatus: (roomId) => `Room ${roomId ?? "--"} is waiting for more players.`,
  lobbyStatus: "Everyone is in the room. Adjust settings or click Ready to begin the next round.",
  countdownStatus: (seconds) => `Both sides agreed. Match starts in ${seconds}s.`,
  turnTimerStatus: (seconds) => `Turn timer: ${seconds}s`,
  offlineStatus: "Connection was lost. Reconnect to the relay server before continuing the online match.",
  playingStatus: "All players are ready and the match is live.",
  finalStatus: (winner, scoreLine) => `${winner}. Final score: ${scoreLine}.`,
  victorySuffix: "You won",
  defeatSuffix: "You lost",
  localTurnStatus: (side) => `It is your turn as ${side}. Click a legal point to play, skip the turn, or resign and restart.`,
  remoteTurnStatus: "It is another player's turn. The board stays locked until their move arrives through WebSocket.",
  soloBlueStatus: "Solo mode: Blue to move.",
  soloRedStatus: "Solo mode: Red to move.",
  soloPurpleStatus: "Solo mode: Purple to move.",
  waitingHint: "The room exists, but the board stays locked until every player is present.",
  notYourTurnHint: "It is another player's turn. Their move will be applied to your local board automatically.",
  networkUnavailableHint: "Network unavailable. Reconnect before continuing the online match.",
  opponentOfflineHint: "Another player disconnected, so the board stays locked until the room is ready again.",
  multiplayerHint: "Skipping is synchronized for everyone in the room. Restarting an unfinished online match requires every player to confirm.",
  soloHint: "Solo mode is still available. Click a board vertex to place a node.",
  joinRoomRequired: "Please enter a 4-digit room ID before joining.",
  invalidWebSocket: "Please enter a valid WebSocket address.",
  connectFailed: (url) => `Failed to connect to ${url}. Make sure the server is running.`,
  socketClosed: "The WebSocket connection was closed. Reconnect to the server and try again.",
  websocketNotConnected: "The WebSocket is not connected yet. Click Connect Server first.",
  websocketSendBlocked: "The connection is not open yet, so the message cannot be sent.",
  timeout: "Timed out while waiting for the server response. Please try again.",
  invalidJson: "The server returned invalid JSON data.",
  invalidPayload: "The server returned an unsupported payload.",
  roomNotFound: (roomId) => `Room ${roomId} does not exist. Check the room ID and try again.`,
  roomFull: (roomId) => `Room ${roomId} is full.`,
  playerAlreadyConnected: "This player session is already connected elsewhere.",
  authTokenRequired: "Please log in before connecting to an online room.",
  authInvalidToken: "Your login has expired or is invalid. Please log in again.",
  authUsernameExists: "That username is already taken.",
  authInvalidCredentials: "Incorrect username or password.",
  authUsernameEmpty: "Username cannot be empty.",
  opponentLeft: "A player left the room. Waiting for the room to fill again or for a reconnect.",
  roomNeedReady: "The room is full. Waiting for everyone to get ready.",
  roomSettingsChanged: "The host updated the room settings, so every ready status was reset.",
  hostOnlyAction: "Only the host can change this room option.",
  roomCapacityConflict: "The new player count is smaller than the number of players already in the room.",
  unknownServer: "The server returned an unknown error.",
  continueMatch: "Continue Match",
  leaveRoomAfterMatch: "Leave Room",
  matchInProgress: "Match is already in progress.",
  resignedSummary: (loser, winner) => `${loser} resigned, ${winner} wins.`,
  aiOpponent: "AI Opponent",
  aiModeNone: "Human vs Human",
  aiModeWhite: "AI Second",
  aiModeBlack: "AI First",
  aiModeDuel: "AI vs AI",
  aiDuelPause: "Pause AI",
  aiDuelResume: "Resume AI",
  aiDuelModelHint: "Both sides use the selected model and difficulty.",
  aiDifficulty: "AI Difficulty",
  localBluePlayer: "Blue player",
  localRedPlayer: "Red player",
  localPurplePlayer: "Purple player",
  localThreeAI: "Three-player AI",
  localHexAI: "Hexagon AI",
  localStandardAI: "AI",
  localHistoricalAI: "saved experimental model",
  localHistoricalAINote: "This match keeps its saved model ID. Choose a current difficulty for a new selection.",
  localLabTitle: "AI Lab · experimental models",
  localLabDescription: "For two-player triangular boards, side lengths 5–15. Select a model and a side, then start a new match to try it.",
  localLabUnavailable: "These models only support two-player triangular boards with side lengths 5–15.",
  localLabSeat: "AI side",
  localLabModel: "Experimental model",
  localLabApply: "Use for next match",
  localLabExperimental: "Research candidates have not passed a playing-strength admission check. Their model IDs remain visible in saved matches and replays.",
  localLabCurrentSelection: "AI Lab selection",
  localLabCurrent: "This match uses",
  localLabNext: "Next match will use",
  diamondBoard: "Diamond",
  diamondBoardAriaLabel: "生命线策略棋 diamond board",
  localDiamondAiNote: "Diamond duels support Minimax at Easy, Medium and Hard search depths.",
  localDiamondMultiplayerAiNote: "Diamond multiplayer Easy uses an untrained rule-greedy AI; Hard uses generic multiplayer Minimax. Neither is a diamond-trained strength claim.",
  localEasyAI: "Easy",
  localMediumAI: "Medium",
  localHardAI: "Hard",
  localUltimateAI: "Ultimate",
  localAIUnavailable: "Not yet available",
  localMultiplayerGenericNote: "This board supports Easy and Hard AI. Medium and Ultimate use models trained for the standard board of each player count.",
  roomBotOption: (players, bots) => bots ? `${players - bots} human${players - bots === 1 ? "" : "s"} + ${bots} AI${bots === 1 ? "" : "s"}` : `${players} humans`,
  roomBotCount: "AI seats in the new room",
  roomBotOptions: ["3 humans", "2 humans + 1 AI", "1 human + 2 AIs"],
  roomBotHint: "AI players are ready automatically. All human players must press Ready.",
  roomRetryBots: "Retry AI turn",
  localBlue: "Blue",
  localRed: "Red",
  localPurple: "Purple",
  localGreen: "Green",
  localGreenPlayer: "Green player",
  greenTerritory: "Green Territory",
  localOrange: "Orange",
  localOrangePlayer: "Orange player",
  orangeTerritory: "Orange Territory",
  localCyan: "Cyan",
  localCyanPlayer: "Cyan player",
  cyanTerritory: "Cyan Territory",
  hexBoardTitle: "Regular Hexagonal Board",
  hexBoardAriaLabel: "生命线策略棋 regular hexagonal board",
  hexVertex: (vertex) => `Vertex ${vertex}`,
  startingPointLabel: "Start",
  localHexHuman: "Choose a human or an AI difficulty for each player. Multiple AIs and all-AI matches are supported. AI hints and training contributions are not available for this board.",
  boardShapeLabel: "Board shape",
  triangleBoard: "Triangle",
  hexagonBoard: "Hexagon",
  triangleMidpoint: (edge) => `Outer edge ${edge} · midpoint`,
  localGenericAI: "General AI",
  localTopologyGenericAI: "Topology General AI",
  localGenericNote: "This shape and player count support human players or General AI. General AI chooses from legal moves using the current board.",
  localRootModeAiNote: "New root modes currently enable only the rule-complete general search. Legacy trained models remain unavailable until separately validated.",
  boardGeometry: (count, shape = count >= 4 ? "hexagon" : "triangle") => shape === "hexagon"
    ? `Regular hexagon · ${count} players · default vertices ${count === 2 ? "1, 4" : count === 3 ? "1, 3, 5" : count === 4 ? "1, 2, 4, 5" : count === 5 ? "1–5" : "1–6"}. Numbered clockwise from the upper left.`
    : count <= 3 ? "Triangle · default starts at the original corners."
      : "Triangle · first 3 players at the corners; players 4–6 at the midpoints of outer edges 1→2, 2→3, 3→1. With an even side length, use the first of the two central nodes along each edge.",
  localHuman: "Human",
  localHumanDescription: "A person plays this side on the board.",
  localController: "Player",
  localFirst: "First",
  localSecond: "Second",
  localWaiting: "Awaiting start",
  localSwap: "Swap sides",
  localStart: "Start match",
  localStartNew: "Start new match",
  localAdvanced: "Model options",
  localLegacyModel: "Legacy model · 20260825",
  localResearchNote: "Experimental model; playing strength has not been independently evaluated.",
  localThreeHuman: "Choose a human or an AI difficulty for each side, including matches with multiple AIs or all AI players.",
  localPendingSettings: "Choose the players and starting side, then start a match. Starting a new match resets the board.",
  localAppliedSettings: "These settings are active. You can swap sides for the next match.",
  localSetupPrompt: "Choose the players in Board settings and press Start match.",
  localAiFailure: (side, fallback) => fallback ? `${side} AI could not load. This side is continuing with Minimax.` : `${side} AI stopped. Your match is saved. Press Resume AI to retry.`,
  localUltimateUnavailable: "Ultimate AI has not passed strength and release checks. AI turns are paused. Your match and difficulty selection are preserved.",
  aiDifficultyEasy: "Easy",
  aiDifficultyMedium: "Medium",
  aiDifficultyHard: "Hard",
  aiModelLabel: "AI Model",
  aiModelMinimax: "Minimax",
  aiModelPaddedCnn: "Padded-CNN + PUCT",
  aiModelGridGnn: "Grid-GNN + PUCT",
  aiModelTopologyGnn: "Topology-GNN + PUCT",
  aiModelDescriptions: Object.freeze({
    "ai-easy": "A basic multiplayer AI trained from minimax games.",
    "ai-medium": "The existing lightweight trained multiplayer AI.",
    "ai-hard": "Looks further ahead to compare territory and opponents' responses, with a short thinking budget.",
    "ai-ultimate": "A new multiplayer model trained from minimax and lightweight AI games, combined with search. Playing strength is still being evaluated.",
    greedy: "Evaluates legal moves on the current board and chooses one with a higher score.",
    "topology-generic": "Uses bounded Max-n search over legal topology moves and PASS, primarily comparing discrete area differences. Search may stop early; its playing strength has not been evaluated.",
    "three-player": "A lightweight trained policy that considers both opponents.",
    "hex-player": "A policy for four- to six-player hexagonal boards that considers all opponents. Playing strength has not been independently evaluated.",
    minimax: "Searches ahead to choose a move.",
    "padded-cnn": "Recognizes board patterns, then searches.",
    "grid-gnn": "Uses grid neighbors, then searches.",
    "topology-gnn": "Uses grid neighbors and player connections, then searches.",
    dqn: "Chooses actions by estimated return.",
    ppo: "Learns a policy through gradual updates.",
    sac: "Learns a policy while exploring.",
    gail: "Imitates greedy play with a discriminator.",
    gan: "Generates moves resembling greedy examples.",
  }),
  aiModelSeed: "PUCT version",
  aiThinking: "AI thinking…",
  aiLoading: "Loading AI…",
  localAiLoadingTimeout: "AI loading timed out. Your match is saved. Check your connection and press Resume AI to retry.",
  localAiThinkingTimeout: "AI thinking timed out. Your match is saved. Press Resume AI to retry.",
  hintButton: "Hint",
  hintRemaining: "Hint ({n})",
  hintExhausted: "No hints left",
  hintNoMoves: "No suggestion available",
  hintSwitchLabel: "Hint Switch",
  hintMaxCountLabel: "Hint Count",
  undoSwitchLabel: "Undo",
  undoMaxCountLabel: "Undo Count",
  undoRemaining: (count) => `Undo (${count})`,
  undoHelp: "Return to the position before your latest move, including all replies. You can undo repeatedly within the shared match quota (up to 100).",
  undoSuccess: "Your latest move and all replies were undone. Play again.",
  undoFailed: "Could not undo. The current match and undo quota were preserved.",
  onlineUndoHelp: "Online matches: every human must agree to return to the position before the requester’s latest move, including all replies. Repeated undo is allowed within the shared room quota (up to 100).",
  onlineUndoAgree: "Agree to undo",
  onlineUndoReject: "Reject undo",
  onlineUndoCancel: "Cancel request",
  onlineUndoWaiting: "Waiting for votes",
  onlineUndoVotes: (confirmed, required) => `Undo votes ${confirmed}/${required}`,
  onlineUndoSuccess: "The last action was undone by agreement.",
});

const ZH_TEXTS = Object.freeze({
  pageTitle: "生命线策略棋",
  languageLabel: "语言",
  uiStyleLabel: "术语风格",
  uiStyleCasualAction: "生活直观",
  uiStyleAcademicAction: "学术研究",
  heroTitle: "生命线策略棋",
  heroCopy: "规则计算仍在浏览器内完成，FastAPI 中继服务只负责创建房间、同步状态和转发对局操作。",
  statusLabel: "对局播报",
  stageFocusEyebrow: "核心棋盘",
  boardDockTitle: "棋盘舱",
  boardDockCopy: "收纳设置、状态与本地操作",
  guideDockTitle: "指南舱",
  guideDockCopy: "收纳规则、设计妙处与致谢",
  guideDockBadge: "4组",
  networkDockTitle: "联机舱",
  localShort: "本地",
  networkDockCopy: "收纳联机对局与账号系统",
  guideEyebrow: "阅读区",
  guideTitle: "指南",
  guideRulesEyebrow: "规则",
  guideRulesTitle: "规则",
  guideRulesCopy: "这个板块默认折叠，展开后可以选择三个版本，并在中间弹窗里阅读。",
  guideRulesOpen: "展开三个规则版本",
  guideRuleSimpleTitle: "简洁版",
  guideRuleSimpleSubtitle: "最短时间上手规则",
  guideRuleWarTitle: "比喻版",
  guideRuleWarSubtitle: "用战争故事来理解",
  guideRuleMathTitle: "数学视角",
  guideRuleMathSubtitle: "图论、博弈论与强化学习视角",
  guideTopologyTitle: "拓扑棋盘",
  guideTopologySubtitle: "接缝、真实边界与曲面对局",
  guideWhyEyebrow: "妙处",
  guideWhyTitle: "妙处",
  guideWhySubtitle: "这个游戏好在哪",
  guideWhyTalkTitle: "Talk（直觉）",
  guideWhyTalkSubtitle: "扩张与脆弱的战争张力",
  guideWhyCodeTitle: "Code（工程）",
  guideWhyCodeSubtitle: "规则、搜索与可靠状态",
  guideWhyTheoryTitle: "Theory（理论）",
  guideWhyTheorySubtitle: "算力深渊与上帝的简洁逻辑",
  guideThanksEyebrow: "致谢",
  guideThanksTitle: "致谢",
  guideThanksSubtitle: "参与这个游戏的所有智能体",
  guideCloseAction: "关闭阅读",
  guideIllustrationCaption: "规则插图：同色节点会自动连线，切断敌线后，失去连通的部分会被清掉。",
  openPanelAction: "打开面板",
  languageZhAction: "中文",
  languageEnAction: "English",
  toggleOn: "ON",
  toggleOff: "OFF",
  skipTurnAction: "跳过回合",
  closePanel: "关闭面板",
  boardTitle: "三角棋盘",
  boardEyebrow: "棋盘",
  boardAriaLabel: "TriAxis 三角棋盘",
  localControls: "本地操作",
  controlsEyebrow: "本地操作",
  duelDeskTitle: "对弈模块",
  currentTurnLabel: "当前回合",
  boardStatus: "棋盘状态",
  boardStatusEyebrow: "对局状态",
  onlineMatch: "联机对局",
  onlineEyebrow: "联机房间",
  authEyebrow: "账号系统",
  authTitle: "玩家登录",
  authLoggedIn: "欢迎",
  authRequired: "进入联机房间前，请先登录账号。",
  authUsername: "用户名",
  authPassword: "密码",
  authLoginTab: "登录",
  authRegisterTab: "注册",
  authLoginAction: "登录",
  authRegisterAction: "创建账号",
  authLogout: "退出登录",
  authRegisterSuccess: "注册成功，请使用新账号登录。",
  connectServer: "连接服务器",
  createRoom: "创建房间",
  joinRoom: "加入房间",
  leaveRoom: "离开房间",
  readyAction: "准备游戏",
  cancelReadyAction: "取消准备",
  closePrompt: "关闭提示框",
  roomLobby: "房间大厅",
  roomControls: "房主控制",
  roomPlayers: "房间成员",
  roomYou: "你",
  roomHost: "房主",
  roomReadyTag: "准备中",
  roomIdleTag: "未准备",
  roomOfflineTag: "离线",
  starterLabel: "先手方",
  startCountdown: "即将开局",
  roomId: "房间号",
  roomPlaceholder: "输入 4 位房间号",
  roomLabel: "房间",
  playerLabel: "玩家",
  playerCountLabel: "玩家人数",
  gridSizeLabel: "棋盘边长",
  turnTimerLabel: "读秒开关",
  turnTimerDurationLabel: "读秒时长",
  turnTimerHint: "开启后显示每回合读秒；人人与联机回合归零时自动跳过，AI 回合暂停读秒且不会因超时跳过。",
  yourSide: "你的阵营",
  turnCount: "回合数",
  legalMoves: "合法落点",
  blueTerritory: "蓝方领地",
  redTerritory: "红方领地",
  purpleTerritory: "紫方领地",
  setupLabel: "对局设置",
  lockedLabel: "已锁定",
  area: "面积",
  territorySuffix: "领土",
  turnSuffix: "回合",
  gameOver: "对局结束",
  whatIsConnect: "“连接服务器”是做什么的？",
  connectExplanation: "它会连接已配置好的 WebSocket 服务器，用来创建房间、加入房间并同步联机对局。之所以保留单独的连接按钮，是因为本地模式不需要联网。",
  soloHelp: "本地模式下，你可以随时点击棋盘、跳过回合，或直接重开一局。",
  onlineOverHelp: "这一局联机对战已经结束。开始下一局时会保留当前房间和所有玩家。",
  onlinePlayHelp: "所有玩家都可以在自己的回合选择跳过。若一方没有合法落点，引擎会自动跳过。联机中途重开会被视为发起重置确认。",
  startNewSolo: "开始游戏",
  resetBoard: "重置棋盘",
  concedeAction: "认输",
  startNextOnline: "开始游戏",
  resignAndRestart: "认输并重开",
  countdownLabel: (seconds) => `读秒 ${seconds} 秒`,
  countdownPaused: "读秒暂停",
  countdownFinished: "读秒结束",
  skipNotice: (player) => `${player}刚刚选择了跳过回合。`,
  idle: "未连接",
  connecting: "连接中",
  connected: "已连接",
  reconnecting: "重连中",
  disconnected: "已断开",
  error: "连接异常",
  solo: "本地模式",
  waiting: "等待中",
  lobby: "大厅中",
  countdown: "倒计时",
  ready: "房间已就绪",
  offline: "房间离线",
  inProgress: "对局进行中",
  draw: "平局",
  unassigned: "未分配",
  waitingStatus: (roomId) => `房间 ${roomId ?? "--"} 已创建，等待其余玩家加入。`,
  lobbyStatus: "房间成员已到齐。你可以调整设置，或点击“准备”进入下一局。",
  countdownStatus: (seconds) => `双方都已同意，将在 ${seconds} 秒后开始对局。`,
  turnTimerStatus: (seconds) => `当前读秒：${seconds} 秒`,
  offlineStatus: "连接已断开，继续联机对局前请先重新连接服务器。",
  playingStatus: "所有玩家已准备，对局已开始。",
  finalStatus: (winner, scoreLine) => `${winner}。最终比分：${scoreLine}。`,
  victorySuffix: "你赢了",
  defeatSuffix: "你输了",
  localTurnStatus: (side) => `现在轮到你操作，你是${side}。点击合法落点即可下子，也可以选择跳过回合或认输重开。`,
  remoteTurnStatus: "现在是其他玩家的回合，棋盘会暂时锁定，等待对方通过 WebSocket 传来操作。",
  soloBlueStatus: "本地模式中，现在轮到蓝方。",
  soloRedStatus: "本地模式中，现在轮到红方。",
  soloPurpleStatus: "本地模式中，现在轮到紫方。",
  waitingHint: "房间已经存在，但所有玩家进入前，棋盘会保持锁定。",
  notYourTurnHint: "现在不是你的回合。对方的操作会自动同步到你的本地棋盘。",
  networkUnavailableHint: "网络不可用，请先重新连接，再继续联机对局。",
  opponentOfflineHint: "有玩家断开连接，房间重新就绪前棋盘会保持锁定。",
  multiplayerHint: "跳过回合同步给房间内所有人。重开未结束的联机对局需要所有玩家确认，最后确认的人会被记为该轮获胜方。",
  soloHint: "你也可以继续本地单机模式，直接点击棋盘顶点落子。",
  joinRoomRequired: "加入房间前，请先输入 4 位房间号。",
  invalidWebSocket: "请输入有效的 WebSocket 地址。",
  connectFailed: (url) => `无法连接到 ${url}。请确认服务器是否已启动。`,
  socketClosed: "WebSocket 连接已关闭，请重新连接服务器。",
  websocketNotConnected: "WebSocket 尚未连接，请先点击“连接服务器”。",
  websocketSendBlocked: "连接尚未建立完成，暂时无法发送消息。",
  timeout: "等待服务器响应超时，请稍后重试。",
  invalidJson: "服务器返回了无效的 JSON 数据。",
  invalidPayload: "服务器返回了无法识别的数据。",
  roomNotFound: (roomId) => `房间 ${roomId} 不存在，请检查房间号。`,
  roomFull: (roomId) => `房间 ${roomId} 已满。`,
  playerAlreadyConnected: "这个玩家会话已经在别处连接。",
  authTokenRequired: "进入联机房间前，请先登录账号。",
  authInvalidToken: "登录状态已失效，请重新登录。",
  authUsernameExists: "这个用户名已经被占用。",
  authInvalidCredentials: "用户名或密码错误。",
  authUsernameEmpty: "用户名不能为空。",
  opponentLeft: "有玩家离开了房间，正在等待重新加入或新的连接。",
  roomNeedReady: "房间成员已到齐，等待所有人准备后开始。",
  roomSettingsChanged: "房主修改了房间设置，所有人的准备状态已重置。",
  hostOnlyAction: "只有房主可以修改这个房间选项。",
  roomCapacityConflict: "新的人数设置小于当前房间人数，无法应用。",
  unknownServer: "服务器返回了未知错误。",
  continueMatch: "继续",
  leaveRoomAfterMatch: "离开房间",
  matchInProgress: "对局已经开始，不能再次准备。",
  resignedSummary: (loser, winner) => `${loser}认输，${winner}胜利。`,
  aiOpponent: "AI 对手",
  aiModeNone: "人人对战",
  aiModeWhite: "AI后手",
  aiModeBlack: "AI先手",
  aiModeDuel: "AI对战",
  aiDuelPause: "暂停 AI",
  aiDuelResume: "继续 AI",
  aiDuelModelHint: "双方使用下方选择的模型与难度。",
  aiDifficulty: "AI 难度",
  localBluePlayer: "蓝方玩家",
  localRedPlayer: "红方玩家",
  localPurplePlayer: "紫方玩家",
  localThreeAI: "三人 AI",
  localHexAI: "六边形 AI",
  localStandardAI: "AI",
  localHistoricalAI: "本局历史／实验模型",
  localHistoricalAINote: "本局保留已保存的模型编号；选择当前难度可更换。",
  localLabTitle: "AI 实验室 · 研究模型",
  localLabDescription: "仅适用于双人三角棋盘、边长 5—15。选好模型与席位后，开始新对局即可试玩。",
  localLabUnavailable: "这些模型仅适用于双人三角棋盘、边长 5—15。",
  localLabSeat: "AI 席位",
  localLabModel: "实验模型",
  localLabApply: "用于下一局",
  localLabExperimental: "研究候选尚未通过棋力准入。旧存档和棋谱会保留原模型编号。",
  localLabCurrentSelection: "AI 实验室模型",
  localLabCurrent: "本局使用",
  localLabNext: "下一局将使用",
  diamondBoard: "菱形",
  diamondBoardAriaLabel: "生命线策略棋菱形棋盘",
  localDiamondAiNote: "双人菱形棋盘支持简单、中等、困难三档通用 Minimax 搜索。",
  localDiamondMultiplayerAiNote: "多人菱形的简单 AI 使用未训练的通用规则 Greedy，困难 AI 使用通用多人 Minimax；两者都不代表菱形棋力已通过训练或强度验证。",
  localEasyAI: "简单AI",
  localMediumAI: "中等AI",
  localHardAI: "困难AI",
  localUltimateAI: "终极AI",
  localAIUnavailable: "暂未开放",
  localMultiplayerGenericNote: "当前棋盘支持简单AI和困难AI。中等AI与终极AI使用对应人数常规棋盘训练的模型。",
  roomBotOption: (players, bots) => bots ? `${players - bots} 位真人 + ${bots} 个 AI` : `${players} 位真人`,
  roomBotCount: "新房间的 AI 席位",
  roomBotOptions: ["3 位真人", "2 位真人 + 1 个 AI", "1 位真人 + 2 个 AI"],
  roomBotHint: "AI 会自动准备；所有真人点击“准备”后开始对局。",
  roomRetryBots: "重试 AI 回合",
  localBlue: "蓝方",
  localRed: "红方",
  localPurple: "紫方",
  localGreen: "绿方",
  localGreenPlayer: "绿方玩家",
  greenTerritory: "绿方领地",
  localOrange: "橙方",
  localOrangePlayer: "橙方玩家",
  orangeTerritory: "橙方领地",
  localCyan: "青方",
  localCyanPlayer: "青方玩家",
  cyanTerritory: "青方领地",
  hexBoardTitle: "正六边形棋盘",
  hexBoardAriaLabel: "生命线策略棋正六边形棋盘",
  hexVertex: (vertex) => `顶点 ${vertex}`,
  startingPointLabel: "起点",
  localHexHuman: "每位玩家都可选择人类或不同难度的AI，支持一人对战多个AI，也支持全AI对战；暂不提供AI提示与训练数据贡献。",
  boardShapeLabel: "棋盘形状",
  triangleBoard: "三角形",
  hexagonBoard: "六边形",
  triangleMidpoint: (edge) => `外边 ${edge} · 中点`,
  localGenericAI: "通用 AI",
  localTopologyGenericAI: "拓扑通用 AI",
  localGenericNote: "当前人数与形状组合支持人类或通用 AI。通用 AI 会按当前棋盘的合法落点评分并选择行动。",
  localRootModeAiNote: "新起点玩法目前仅开放完整遵守新规则的通用搜索；旧训练模型须单独验证后才会开放。",
  boardGeometry: (count, shape = count >= 4 ? "hexagon" : "triangle") => shape === "hexagon"
    ? `正六边形 · ${count} 人 · 默认占据 ${count === 2 ? "1、4" : count === 3 ? "1、3、5" : count === 4 ? "1、2、4、5" : count === 5 ? "1—5" : "1—6"} 号顶点，自左上角起顺时针编号。`
    : count <= 3 ? "三角形 · 默认起点沿用原来的顶点位置。"
      : "三角形 · 前 3 人占据顶点，第 4–6 人依次占据外边 1→2、2→3、3→1 的中点。偶数边长取沿该方向遇到的第一个中央格点。",
  localHuman: "人类",
  localHumanDescription: "由玩家在棋盘上操作这一方。",
  localController: "选择玩家",
  localFirst: "先手",
  localSecond: "后手",
  localWaiting: "等待开始",
  localSwap: "交换双方",
  localStart: "开始对局",
  localStartNew: "开始新对局",
  localAdvanced: "模型高级设置",
  localLegacyModel: "旧模型 · 20260825",
  localResearchNote: "实验模型，棋力尚未独立评估。",
  localThreeHuman: "每一方都可选择人类或不同难度的AI，支持多人混合对局，也支持全AI对战。",
  localPendingSettings: "选好各方棋手和先手后开始对局；开始新对局会重置棋盘。",
  localAppliedSettings: "当前设置已应用，可以交换双方准备下一局。",
  localSetupPrompt: "请在棋盘设置中选好各方棋手，点击“开始对局”。",
  localAiFailure: (side, fallback) => fallback ? `${side} AI 加载失败，该方已改用 Minimax 继续。` : `${side} AI 已停止，棋局已保留。点击“继续 AI”重试。`,
  localUltimateUnavailable: "终极 AI 尚未通过棋力与发布验收，AI 回合已暂停。棋局和难度选择已保留。",
  aiDifficultyEasy: "简单",
  aiDifficultyMedium: "中等",
  aiDifficultyHard: "困难",
  aiModelLabel: "AI 模型",
  aiModelMinimax: "Minimax",
  aiModelPaddedCnn: "Padded-CNN + PUCT",
  aiModelGridGnn: "Grid-GNN + PUCT",
  aiModelTopologyGnn: "Topology-GNN + PUCT",
  aiModelDescriptions: Object.freeze({
    "ai-easy": "从多人 Minimax 对局学习的基础AI。",
    "ai-medium": "沿用现有经过训练的轻量多人AI。",
    "ai-hard": "推演后续领土变化与各方应对，在短时间内比较走法。",
    "ai-ultimate": "用 Minimax 与轻量AI对局训练的新多人模型，结合搜索选择行动；棋力仍在评估。",
    greedy: "比较当前棋盘的合法落子，选择评分较高的一步。",
    "topology-generic": "对合法拓扑落子和跳过使用有预算的多人搜索，主要比较离散得分差；搜索可能提前结束，棋力尚未评测。",
    "three-player": "经过训练的轻量策略，会同时考虑另外两方的局面。",
    "hex-player": "用于四至六人正六边形棋盘，同时考虑各对手的局面；棋力尚未独立评估。",
    minimax: "推演双方后续落子，择优行动。",
    "padded-cnn": "识别棋盘布局，再搜索落点。",
    "grid-gnn": "分析网格邻接，再搜索落点。",
    "topology-gnn": "结合网格与双方连线，搜索落点。",
    dqn: "按动作的预计收益选择落点。",
    ppo: "逐步更新策略，学习落子。",
    sac: "兼顾收益与探索，学习落子。",
    gail: "通过判别示例，模仿贪心下法。",
    gan: "生成并筛选接近贪心示例的落子。",
  }),
  aiModelSeed: "PUCT 版本",
  aiThinking: "AI 思考中…",
  aiLoading: "正在加载 AI…",
  localAiLoadingTimeout: "AI 加载超时，棋局已保留。请检查网络后点击“继续 AI”重试。",
  localAiThinkingTimeout: "AI 思考超时，棋局已保留。点击“继续 AI”重试。",
  hintButton: "提示",
  hintRemaining: "提示 ({n})",
  hintExhausted: "提示已用完",
  hintNoMoves: "暂无推荐落点",
  hintSwitchLabel: "提示开关",
  hintMaxCountLabel: "提示次数",
  undoSwitchLabel: "悔棋开关",
  undoMaxCountLabel: "悔棋次数",
  undoRemaining: (count) => `悔棋（${count}）`,
  undoHelp: "回到自己最近一次落子前，并撤回其后所有回应；可连续悔棋，次数为本局共用额度，上限100次。",
  undoSuccess: "已撤回自己最近一手及其后其他方的行动，请重新落子。",
  undoFailed: "悔棋失败，当前棋局和剩余次数已保留。",
  onlineUndoHelp: "联机对局：所有真人同意后，回到申请者最近一次落子前，并撤回其后所有回应；可连续悔棋，次数为房间共用额度，上限100次。",
  onlineUndoAgree: "同意悔棋",
  onlineUndoReject: "拒绝悔棋",
  onlineUndoCancel: "取消申请",
  onlineUndoWaiting: "等待投票",
  onlineUndoVotes: (confirmed, required) => `悔棋确认 ${confirmed}/${required}`,
  onlineUndoSuccess: "全员同意，已撤回最近一步。",
});

const EN_ACADEMIC_TEXT_OVERRIDES = Object.freeze({
  heroCopy: "Rules still run in the browser. The FastAPI relay service only allocates session groups, synchronizes state, and forwards experiment operations.",
  statusLabel: "State Feed",
  stageFocusEyebrow: "Core Model",
  boardDockTitle: "Model Panel",
  boardDockCopy: "Parameters, state, and local operations",
  networkDockTitle: "Synchronization Panel",
  networkDockCopy: "Multi-terminal verification and account system",
  skipTurnAction: "Skip Iteration",
  boardTitle: "Triangular State Space",
  boardEyebrow: "State Space",
  boardAriaLabel: "TriAxis triangular combinatorial state space",
  duelDeskTitle: "State Synchronization Module",
  currentTurnLabel: "Active Iteration",
  boardStatus: "Model State",
  boardStatusEyebrow: "Verification State",
  onlineMatch: "Multi-terminal State Synchronization Verification",
  onlineEyebrow: "Session Group",
  authTitle: "Node Authentication",
  authRequired: "Authenticate before entering a synchronization session.",
  connectServer: "Connect Relay",
  createRoom: "Create Session Group",
  joinRoom: "Join Session Group",
  leaveRoom: "Leave Session Group",
  readyAction: "Load Model",
  cancelReadyAction: "Cancel Model Load",
  closePrompt: "Close Result",
  roomLobby: "Session Lobby",
  roomControls: "Coordinator Controls",
  roomPlayers: "Remote Nodes",
  roomYou: "Current Node",
  roomHost: "Coordinator",
  roomReadyTag: "Model Loaded",
  roomIdleTag: "Model Pending",
  starterLabel: "Initial Node",
  startCountdown: "Iteration Pending",
  roomId: "Session ID",
  roomPlaceholder: "Enter 4-digit Session ID",
  roomLabel: "Session",
  playerLabel: "Node",
  playerCountLabel: "Node Count",
  turnTimerHint: "Shows a countdown for each human or synchronized iteration. The active node skips at zero; AI iterations pause without skipping.",
  yourSide: "Current Node",
  turnCount: "Iteration Count",
  legalMoves: "Legal Actions",
  blueTerritory: "Alpha Coverage",
  redTerritory: "Beta Coverage",
  purpleTerritory: "Gamma Coverage",
  setupLabel: "Model Parameters",
  area: "Measure",
  territorySuffix: " Coverage",
  turnSuffix: " Iteration",
  gameOver: "Terminated",
  connectExplanation: "It connects to the configured WebSocket relay for session allocation, node admission, and multi-terminal state synchronization. Local analysis does not require the network.",
  soloHelp: "In local mode, you can evaluate legal vertices, skip iterations, or reset parameters at any time.",
  onlineOverHelp: "This synchronization run has terminated. The next run preserves the current session group and remote nodes.",
  onlinePlayHelp: "Each node may skip during its own iteration. If no legal action exists, the engine skips automatically. Resetting an unfinished run requires confirmation from all nodes.",
  startNewSolo: "Initialize Iteration",
  resetBoard: "Reset Parameters",
  concedeAction: "Mark Current Node Losing",
  startNextOnline: "Initialize Iteration",
  resignAndRestart: "Reset Parameters",
  skipNotice: (player) => `${player} skipped the iteration.`,
  solo: "Local Model",
  lobby: "Session Lobby",
  ready: "Session Ready",
  offline: "Session Offline",
  inProgress: "Running",
  draw: "Equilibrium / Draw",
  unassigned: "Unassigned Node",
  waitingStatus: (roomId) => `Session ${roomId ?? "--"} has been created. Waiting for remote node access...`,
  lobbyStatus: "All nodes are connected. Adjust parameters or load the model for the next run.",
  countdownStatus: (seconds) => `All nodes confirmed. Algorithm iteration starts in ${seconds}s.`,
  turnTimerStatus: (seconds) => `Iteration timer: ${seconds}s`,
  offlineStatus: "Connection lost. Reconnect to the relay before continuing synchronization.",
  playingStatus: "Initial model loaded. Algorithm iteration is running.",
  finalStatus: (winner, scoreLine) => `${winner}. Terminal measure: ${scoreLine}.`,
  victorySuffix: "entered N-position",
  defeatSuffix: "entered P-position",
  localTurnStatus: (side) => `Current control belongs to ${side}. Select a legal vertex, skip the iteration, or reset parameters.`,
  remoteTurnStatus: "A remote node is evaluating. The state space is locked until the WebSocket operation arrives.",
  soloBlueStatus: "Local mode: Blue to move.",
  soloRedStatus: "Local mode: Red to move.",
  soloPurpleStatus: "Local mode: Purple to move.",
  waitingHint: "The session exists, but the state space remains locked until every node is connected.",
  notYourTurnHint: "The active iteration belongs to another node. Its operation will be synchronized automatically.",
  networkUnavailableHint: "Network unavailable. Reconnect before continuing state synchronization.",
  opponentOfflineHint: "A remote node disconnected. The state space remains locked until the session is ready again.",
  multiplayerHint: "Skipped iterations are synchronized to all nodes. Resetting an unfinished run requires all nodes to confirm.",
  soloHint: "Local analysis remains available. Select a state-space vertex to apply an action.",
  joinRoomRequired: "Enter a 4-digit Session ID before joining.",
  roomNotFound: (roomId) => `Session ${roomId} does not exist. Check the Session ID.`,
  roomFull: (roomId) => `Session ${roomId} has reached node capacity.`,
  playerAlreadyConnected: "This node session is already connected elsewhere.",
  authTokenRequired: "Authenticate before entering a synchronization session.",
  opponentLeft: "A remote node left the session. Waiting for reconnection or another node.",
  roomNeedReady: "All nodes are connected. Waiting for every node to load the model.",
  roomSettingsChanged: "The coordinator updated session parameters, so every model-loaded state was reset.",
  hostOnlyAction: "Only the coordinator can change this session option.",
  roomCapacityConflict: "The new node count is smaller than the current session roster.",
  leaveRoomAfterMatch: "Leave Session",
  matchInProgress: "Algorithm iteration is already running.",
  resignedSummary: (loser, winner) => `${loser} entered a losing position; ${winner} reached winning position.`,
});

const ZH_ACADEMIC_TEXT_OVERRIDES = Object.freeze({
  heroCopy: "规则计算仍在浏览器内完成，FastAPI 中继服务只负责分配实验组、同步状态和转发验证操作。",
  statusLabel: "状态播报",
  stageFocusEyebrow: "核心模型",
  boardDockTitle: "模型面板",
  boardDockCopy: "收纳参数、状态与本地操作",
  networkDockTitle: "同步面板",
  networkDockCopy: "收纳多终端验证与账号系统",
  guideWhySubtitle: "该组合博弈模型的结构价值",
  guideThanksSubtitle: "参与该研究工具的所有智能体",
  skipTurnAction: "跳过迭代",
  boardTitle: "三角状态空间",
  boardEyebrow: "状态空间",
  boardAriaLabel: "TriAxis 三角组合博弈状态空间",
  duelDeskTitle: "状态同步模块",
  currentTurnLabel: "当前迭代",
  boardStatus: "模型状态",
  boardStatusEyebrow: "验证状态",
  onlineMatch: "多终端状态同步验证",
  onlineEyebrow: "实验组",
  authTitle: "节点登录",
  authRequired: "进入同步实验组前，请先完成账号认证。",
  connectServer: "连接中继服务",
  createRoom: "创建实验组",
  joinRoom: "加入实验组",
  leaveRoom: "离开实验组",
  readyAction: "载入模型",
  cancelReadyAction: "取消载入模型",
  closePrompt: "关闭结果",
  roomLobby: "实验组大厅",
  roomControls: "协调节点控制",
  roomPlayers: "实验组节点",
  roomYou: "当前节点",
  roomHost: "协调节点",
  roomReadyTag: "模型已载入",
  roomIdleTag: "待载入模型",
  starterLabel: "初始节点",
  startCountdown: "即将启动迭代",
  roomId: "实验组编号",
  roomPlaceholder: "输入 4 位编号",
  roomLabel: "实验组",
  playerLabel: "节点",
  playerCountLabel: "节点数量",
  turnTimerHint: "开启后显示每次迭代计时；本地多人及同步迭代归零时自动跳过，AI 迭代暂停且不会因超时跳过。",
  yourSide: "当前节点",
  turnCount: "迭代次数",
  legalMoves: "合法动作",
  blueTerritory: "Alpha 覆盖域",
  redTerritory: "Beta 覆盖域",
  purpleTerritory: "Gamma 覆盖域",
  setupLabel: "模型参数",
  area: "测度",
  territorySuffix: "覆盖域",
  turnSuffix: "迭代",
  gameOver: "终止判定",
  connectExplanation: "它会连接已配置好的 WebSocket 中继服务，用于实验组分配、节点接入与多终端状态同步。本地分析模式不需要联网。",
  soloHelp: "本地模式下，可以随时选择合法顶点、跳过迭代，或重置参数。",
  onlineOverHelp: "本轮同步验证已经达到终止判定。启动下一轮时会保留当前实验组与所有节点。",
  onlinePlayHelp: "每个节点都可以在自身迭代阶段选择跳过。若某节点没有合法动作，引擎会自动跳过。未终止时重置参数需要所有节点确认。",
  startNewSolo: "启动迭代",
  resetBoard: "重置参数",
  concedeAction: "标记当前节点为劣势",
  startNextOnline: "启动算法迭代",
  resignAndRestart: "重置参数",
  skipNotice: (player) => `${player}刚刚跳过迭代。`,
  solo: "本地模型",
  lobby: "实验组大厅",
  ready: "实验组已就绪",
  offline: "实验组离线",
  inProgress: "算法迭代中",
  draw: "平衡态 / 平局",
  unassigned: "未分配节点",
  waitingStatus: (roomId) => `实验组 ${roomId ?? "--"} 已创建，等待远端节点接入...`,
  lobbyStatus: "实验组节点已全部接入。可以调整参数，或载入初始模型进入下一轮。",
  countdownStatus: (seconds) => `所有节点已确认，将在 ${seconds} 秒后启动算法迭代。`,
  turnTimerStatus: (seconds) => `当前迭代计时：${seconds} 秒`,
  offlineStatus: "连接已断开，继续同步验证前请先重新连接中继服务。",
  playingStatus: "初始模型已载入，算法迭代已启动。",
  finalStatus: (winner, scoreLine) => `${winner}。终态测度：${scoreLine}。`,
  victorySuffix: "进入胜势态",
  defeatSuffix: "进入劣势态",
  localTurnStatus: (side) => `当前控制权属于${side}。请选择合法顶点执行动作，也可以跳过迭代或重置参数。`,
  remoteTurnStatus: "当前为远端节点的迭代阶段，状态空间会暂时锁定，等待 WebSocket 同步操作。",
  soloBlueStatus: "本地模式中，现在轮到蓝方。",
  soloRedStatus: "本地模式中，现在轮到红方。",
  soloPurpleStatus: "本地模式中，现在轮到紫方。",
  waitingHint: "实验组已经存在，但所有节点接入前，状态空间会保持锁定。",
  notYourTurnHint: "当前不是本节点的迭代阶段。远端节点的操作会自动同步到本地状态空间。",
  networkUnavailableHint: "网络不可用，请先重新连接，再继续状态同步验证。",
  opponentOfflineHint: "有远端节点断开连接，实验组重新就绪前状态空间会保持锁定。",
  multiplayerHint: "跳过迭代会同步给实验组内所有节点。未终止状态下重置参数需要所有节点确认。",
  soloHint: "也可以继续本地单机分析模式，直接选择状态空间顶点执行动作。",
  joinRoomRequired: "加入实验组前，请先输入 4 位编号。",
  roomNotFound: (roomId) => `实验组 ${roomId} 不存在，请检查编号。`,
  roomFull: (roomId) => `实验组 ${roomId} 已达到节点上限。`,
  playerAlreadyConnected: "这个节点会话已经在别处连接。",
  authTokenRequired: "进入同步实验组前，请先完成账号认证。",
  opponentLeft: "有远端节点离开了实验组，正在等待重新接入或新的连接。",
  roomNeedReady: "实验组节点已到齐，等待所有节点载入初始模型。",
  roomSettingsChanged: "协调节点修改了实验组参数，所有节点的模型载入状态已重置。",
  hostOnlyAction: "只有协调节点可以修改这个实验组选项。",
  roomCapacityConflict: "新的节点数量小于当前实验组节点数，无法应用。",
  leaveRoomAfterMatch: "离开实验组",
  matchInProgress: "算法迭代已经启动，不能再次载入模型。",
  resignedSummary: (loser, winner) => `${loser}进入劣势态，${winner}达到胜势态。`,
});

const TEXTS_BY_LANGUAGE_AND_STYLE = Object.freeze({
  en: Object.freeze({
    [UI_STYLE_CASUAL]: EN_TEXTS,
    [UI_STYLE_ACADEMIC]: Object.freeze({ ...EN_TEXTS, ...EN_ACADEMIC_TEXT_OVERRIDES }),
  }),
  zh: Object.freeze({
    [UI_STYLE_CASUAL]: ZH_TEXTS,
    [UI_STYLE_ACADEMIC]: Object.freeze({ ...ZH_TEXTS, ...ZH_ACADEMIC_TEXT_OVERRIDES }),
  }),
});

export function getInitialLanguage() {
  const stored = globalThis.localStorage?.getItem("triaxis-language");
  return stored === "en" ? "en" : "zh";
}

export function getInitialUiStyle(hostname = globalThis.location?.hostname) {
  const stored = globalThis.localStorage?.getItem(UI_STYLE_STORAGE_KEY);
  if (stored === UI_STYLE_ACADEMIC || stored === UI_STYLE_CASUAL) {
    return stored;
  }
  return inferUiStyleFromHostname(hostname);
}

export function getTexts(language, uiStyle = UI_STYLE_CASUAL) {
  const normalizedLanguage = language === "en" ? "en" : "zh";
  return TEXTS_BY_LANGUAGE_AND_STYLE[normalizedLanguage][normalizeUiStyle(uiStyle)];
}

export function formatArea(value) {
  return String(Math.round(Number(value ?? 0)));
}

export function formatHintRemaining(texts, n) {
  return texts.hintRemaining.replace("{n}", n);
}

export function formatPlayerName(player, language = "zh", uiStyle = UI_STYLE_CASUAL) {
  const texts = getTexts(language, uiStyle);
  const academic = normalizeUiStyle(uiStyle) === UI_STYLE_ACADEMIC;
  if (player === Player.BLACK) {
    if (academic) {
      return language === "en" ? "Node Alpha" : "节点 Alpha";
    }
    return language === "en" ? "Blue" : "蓝方";
  }
  if (player === Player.WHITE) {
    if (academic) {
      return language === "en" ? "Node Beta" : "节点 Beta";
    }
    return language === "en" ? "Red" : "红方";
  }
  const extraPlayers = {
    [Player.PURPLE]: ["Purple", "紫方", "Gamma"],
    [Player.GREEN]: ["Green", "绿方", "Delta"],
    [Player.ORANGE]: ["Orange", "橙方", "Epsilon"],
    [Player.CYAN]: ["Cyan", "青方", "Zeta"],
  };
  if (extraPlayers[player]) {
    const [english, chinese, academicName] = extraPlayers[player];
    return academic ? (language === "en" ? `Node ${academicName}` : `节点 ${academicName}`)
      : (language === "en" ? english : chinese);
  }
  const paletteEntry = PLAYER_PALETTE[player];
  if (paletteEntry) return academic
    ? (language === "en" ? `Node ${paletteEntry.number}` : `节点 ${paletteEntry.number}`)
    : paletteEntry[language === "en" ? "english" : "chinese"];
  return texts.unassigned;
}

export function formatWinner(winner, language = "zh", uiStyle = UI_STYLE_CASUAL) {
  const texts = getTexts(language, uiStyle);
  const academic = normalizeUiStyle(uiStyle) === UI_STYLE_ACADEMIC;
  if (ALL_PLAYERS.includes(winner)) {
    const player = formatPlayerName(winner, language, uiStyle);
    return academic
      ? (language === "en" ? `${player} reached Winning Position` : `${player} 达到胜势态`)
      : (language === "en" ? `${player} Wins` : `${player}获胜`);
  }
  if (winner === "DRAW") {
    return texts.draw;
  }
  return texts.inProgress;
}

export function formatConnectionState(state, language = "zh", uiStyle = UI_STYLE_CASUAL) {
  const texts = getTexts(language, uiStyle);
  return texts[state] ?? state;
}

export function formatFinalScoreLine(scores, language = "zh", players = ALL_PLAYERS, uiStyle = UI_STYLE_CASUAL) {
  const parts = players
    .filter((player) => scores && Object.prototype.hasOwnProperty.call(scores, player))
    .map((player) => `${formatPlayerName(player, language, uiStyle)} ${formatArea(scores[player])}`);

  return parts.join(language === "en" ? ", " : "，");
}

export function formatResetVoteMessage(confirmedVotes, requiredVotes, language = "zh", uiStyle = UI_STYLE_CASUAL) {
  const academic = normalizeUiStyle(uiStyle) === UI_STYLE_ACADEMIC;
  if (language === "en") {
    return academic
      ? `Parameter reset confirmed ${confirmedVotes}/${requiredVotes}. Waiting for the remaining nodes.`
      : `Reset confirmed ${confirmedVotes}/${requiredVotes}. Waiting for the remaining players.`;
  }
  return academic
    ? `参数重置已确认 ${confirmedVotes}/${requiredVotes}，等待其余节点确认。`
    : `重置已确认 ${confirmedVotes}/${requiredVotes}，等待其余玩家确认。`;
}

export function getNextPlayer(player) {
  const currentIndex = ALL_PLAYERS.indexOf(player);
  if (currentIndex < 0) {
    return null;
  }
  return ALL_PLAYERS[(currentIndex + 1) % ALL_PLAYERS.length];
}

export function localizeErrorMessage(message, language = "zh", uiStyle = UI_STYLE_CASUAL) {
  const texts = getTexts(language, uiStyle);
  if (!message) {
    return texts.unknownServer;
  }
  if (message === "Please enter a room ID before joining.") {
    return texts.joinRoomRequired;
  }
  if (message === "connect(url) requires a valid WebSocket URL.") {
    return texts.invalidWebSocket;
  }
  if (message.startsWith("Failed to connect to ")) {
    return texts.connectFailed(message.slice("Failed to connect to ".length));
  }
  if (message.startsWith("WebSocket closed:")) {
    return texts.socketClosed;
  }
  if (message === "WebSocket is not connected. Call connect(url) first.") {
    return texts.websocketNotConnected;
  }
  if (message === "Cannot send WebSocket message before the connection is open.") {
    return texts.websocketSendBlocked;
  }
  if (message.startsWith("Timed out waiting for ")) {
    return texts.timeout;
  }
  if (message === "Failed to parse incoming WebSocket payload as JSON.") {
    return texts.invalidJson;
  }
  if (message === "Incoming WebSocket payload must be a JSON object.") {
    return texts.invalidPayload;
  }
  if (message.startsWith("Room not found: ")) {
    return texts.roomNotFound(message.slice("Room not found: ".length));
  }
  if (message.startsWith("Room is full: ")) {
    return texts.roomFull(message.slice("Room is full: ".length));
  }
  if (message === "Player session is already connected.") {
    return texts.playerAlreadyConnected;
  }
  if (message === "Authentication token is required. Please log in first.") {
    return texts.authTokenRequired;
  }
  if (message === "WebSocket closed: 4401 invalid_token" || message === "WebSocket closed: 4401 missing_token") {
    return texts.authInvalidToken;
  }
  if (message === "Username already exists.") {
    return texts.authUsernameExists;
  }
  if (message === "Invalid username or password.") {
    return texts.authInvalidCredentials;
  }
  if (message === "Username cannot be empty.") {
    return texts.authUsernameEmpty;
  }
  if (message === "Only the host can update room settings.") {
    return texts.hostOnlyAction;
  }
  if (message === "The new player count is smaller than the current room roster.") {
    return texts.roomCapacityConflict;
  }
  if (message === "The room is still in the lobby. Wait for everyone to get ready.") {
    return texts.roomNeedReady;
  }
  if (message === "Match is already in progress.") {
    return texts.matchInProgress;
  }
  return message;
}
