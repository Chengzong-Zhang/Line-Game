# A — Web 本地 AI 实际运行链（静态只读）

范围：checkout `codex/ai-reliability-20261117`，HEAD `2c23aeab60c38628fc077186b1fd50dd38f014c2`。本报告只描述该树的静态源码，不把它推断成线上；总控另有线上 release 核验。未运行对局、测试、训练、性能测量。

## 能力矩阵

| 用户侧档位 / 局面 | 选择归一化与模型/策略 | Worker、搜索与实际回退 | 适用性与判断 |
|---|---|---|---|
| 2 人常规三角：简单/中等/困难 | 实际常规选择是 Minimax 深度 2/3/4；`LocalPlayerSetup` 暴露 Minimax 深度按钮；`LocalAIModes` 只把 `ai-easy`/`ai-hard` 的历史选择映射为深度 2/4，不能把三档理解成三个人工训练模型。`localPlayerProfile` 产出 `{strategy:"minimax",depth}`。证据：[LocalPlayerSetup.js:83-84](../../../../web/web前端/LocalPlayerSetup.js)、[LocalAIModes.js:112-115,142](../../../../web/web前端/LocalAIModes.js) | `OnlineApp` 由 `selectedAiProfile` 取活动座位 profile，将完整引擎状态发给 local AI worker；默认普通 worker，`AIWorker` 创建 Minimax，再调用 `getTopMoves`。超时/策略错误会暂停或有限合法候选处理；部分深度的结果与策略 fallback 不等同完成搜索。证据：[OnlineApp.js:4011-4013,4079-4083,4289-4308](../../../../web/web前端/OnlineApp.js)、[LocalAIWorkerFactory.js:3-20](../../../../web/web前端/LocalAIWorkerFactory.js)、[AIWorker.js:177-213,233-235,327-359](../../../../web/web前端/AIWorker.js) | 仅双人、三角对应的默认 Minimax 深度设置；双人菱形另有通用 AI/Minimax 路径，不是相同菜单/训练权重。规则版本跟完整状态进入 Worker。 |
| 2 人简单（旧 `ai-easy`）/硬 | `normalizeLocalPlayers` 对双人把多人档位都规整成 `minimax`；`normalizeLocalPlayerDraft` 对两人把 easy/greedy → 深度 2、hard → 4，否则保留当前深度（默认 3）。 | 同上。`AIWorker` 中 Minimax 是实际算法；主动 PASS 作为真实动作交给 `skipTurn`（见 [RootModeSearch.js:123-144](../../../../web/web前端/RootModeSearch.js)）。 | 产品文案/旧存档名不是模型身份。2 人没有 multiplayer medium/ultimate runtime。 |
| 3 人三角，4–6 人六边：简单 | `multiplayer-easy-v1`，`FastMultiplayerPolicy` 对合法落点做线性策略排序；权重是训练产物，manifest 明写 `TRAINED_NUMERICALLY_VERIFIED_STRENGTH_PENDING`。Easy 的 diamond/>6 走 rule greedy，不加载同一训练模型。证据：[LocalAIModes.js:128-144](../../../../web/web前端/LocalAIModes.js)、[MultiplayerRuntime.js:20-52,127-132](../../../../web/web前端/MultiplayerRuntime.js)、[manifest.json](../../../../web/web前端/assets/research-ai/multiplayer-v1/manifest.json) | `AIWorker` 收到 strategy=multiplayer 后加载模型/运行时；普通 native hard 专用 bundle 路由以外，默认使用 `AIWorker.js`。runtime 对 easy/medium 套 PASS discipline，hard/ultimate 的行为由各自搜索/策略实现。模型完整身份必须与请求一致。证据：[AIWorker.js:259-266](../../../../web/web前端/AIWorker.js)、[LocalAIWorkerFactory.js:7-20](../../../../web/web前端/LocalAIWorkerFactory.js)、[OnlineApp.js:4093-4100,4162-4166](../../../../web/web前端/OnlineApp.js) | Runtime 接受规则 `territory-v2/v3`、大小 5–15、人数 3–15；easy的真正训练契约覆盖原生三角/六边，非原生形状走 generic 或拒绝。训练数值/策略拟合不代表棋力通过。 |
| 3 人三角、4–6 六边：中等 | `createMediumRuntime`：3人加载 `threePlayerModelIdForBoard(size)` 的三人策略/搜索（size 映射见 [ThreePlayerSearchOptions.js](../../../../web/web前端/ThreePlayerSearchOptions.js)）；4–6加载六边形已训练模型，并用 `trainedPolicySpec` 包装。runtime 可能使用经过另行接入的训练落点/ PASS discipline。证据：[MultiplayerRuntime.js:88-110,121-126](../../../../web/web前端/MultiplayerRuntime.js)、[ThreePlayerRuntime.js:27-50](../../../../web/web前端/ThreePlayerRuntime.js)、[HexPlayerRuntime.js:50-57](../../../../web/web前端/HexPlayerRuntime.js) | worker runtime 的 `getTopMoves`，规则合法动作作为终审。 | **medium不是一致的同一种模型**：三人和六边分别绑定专属模型/策略；modelInfo 才是执行身份。manifest/compatibility 页面只覆盖 territory-v2 的若干来源信息，代码仍允许 v3，不能由代码门禁推出模型在 v3 上已经棋力验证。 |
| 3–6 原生：困难 | `multiplayer-hard-v1`。Native 走 `loadNativeHardRuntime`，generic 走 `MultiplayerMinimaxAI(depth=min(playerCount+1,6), timeMs=650)`。 | `LocalAIWorkerFactory` 按 `explicitTurnOrder` 选 source entry 或冻结 bundle。当前 Web 新局传入 `effectiveOrder`，本轮实际三人新局命中 `MultiplayerHardWorkerEntry.js`。未显式顺序的引擎上下文可走冻结 `frozen-workers/web-topology-fix-20261030-r2/MultiplayerHardAIWorker.bundle.mjs`。 | 原生判定覆盖 3 人三角、4–6 人六边、g5–15、v2/v3。SOURCE 与冻结产物身份分别核对，超时与回退按实际收据解释。定位见 `LocalAIWorkerFactory.js:7–20`、`OnlineApp.js:4393,4444` 与最终浏览器收据。 |
| 3–6 原生：终极 | `multiplayer-ultimate-v1` 先加载资产并经 `MultiplayerUltimateAdmission` 校验；目前常量 `ACCEPTED_ULTIMATE_RELEASES=[]`，故正式准入会拒绝。UI choices 也未把 ultimate 放入普通 `MULTIPLAYER_PLAYER_CHOICES`。证据：[LocalAIModes.js:12-18](../../../../web/web前端/LocalAIModes.js)、[MultiplayerUltimateAdmission.js:9-10,25-50](../../../../web/web前端/MultiplayerUltimateAdmission.js) | 即使孤立实验候选存在，runtime仍需核验release身份、asset SHA、training identity及准确上下文。若获准，其运行是 GNN 推理先验 + rollout 搜索；不足预算使用 GNN 落点 argmax，没合法落点才 PASS，不能把它称已准入。证据：[MultiplayerRuntime.js:143-168](../../../../web/web前端/MultiplayerRuntime.js) | product门禁关闭。manifest当前 ultimate 自述 strength pending/`strength_evaluated:false`；不能仅凭权重、训练收据、对数值验证或manifest声明开放产品档位。 |
| 7–15 人（泛化棋盘） | `localPlayerChoices` 仅 `human/ai-easy/ai-hard`；easy 对 >6 明确生成 greedy，hard 生成 multiplayer generic search。旧 medium/ultimate 在 normalize 阶段改为 hard；不能说这些档位仍以原模型运作。证据：[LocalAIModes.js:14,56-63,77-83,117-124,128-145](../../../../web/web前端/LocalAIModes.js) | >6 不满足 native Worker 条件，hard落普通 `AIWorker`，MultiplayerRuntime 转 `MultiplayerMinimaxAI`，depth上限6/timeMs650。 | medium/ultimate 没有原档位身份。超出 6 人的 Easy 是未训练的规则 greedy，Hard 是泛化搜索。multiplayer runtime允许人数到15但资产/manifest 的训练人数通常仅3–6；兼容性字段不应被误读为已训练/验强度。 |
| 自定义拓扑棋盘（拓扑规则 `surface-v1`） | 唯一非人类选择 `topology-generic`（无四档 model choices）；AI 是有界 Max-n 搜索，不是一般多人四档模型。证据：[LocalAIModes.js:20-21,56-60,75-76,131-132](../../../../web/web前端/LocalAIModes.js)、[AIWorker.js:79-175](../../../../web/web前端/AIWorker.js) | `AIWorker` 针对拓扑状态动态导入 topology state/adapter/search，校验 boardHash/rules/revision/currentPlayer/full legal move IDs；`searchTopologyMoves` 用真实拓扑转移、PASS、完整历史，迭代深度和节点/时间预算。超限保留已完成迭代或合法首步，不将超限伪装为最优。页面禁用 PROGRESS 兜底；结果校验棋盘哈希、合法性，再用 controller 执行动作。证据：[AIWorker.js:84-175](../../../../web/web前端/AIWorker.js)、[TopologySearchAI.js:15-55,80-109,219-305](../../../../web/web前端/TopologySearchAI.js)、[OnlineApp.js:4167-4205,4300-4308](../../../../web/web前端/OnlineApp.js) | Topology 的 `RootStability` 真正进入叶节点评价和根 cut/PASS 筛查；没有 `RootTacticalOverlay`。规则不是 territory-v2/v3。固定/移动起点是拓扑定义携带的多起点状态，worker 验证哈希。 |

## 新局默认与规则/起点断点

- 无存档/偏好时普通本地 AI 选择归一化缺省为 `human`；因此新局默认不是自动启用某个 AI 档。初始化会优先读取 saved match/preferences：[OnlineApp.js:3877-3886](../../../../web/web前端/OnlineApp.js)，`normalizeLocalPlayers` 未命中选择默认 human：[LocalAIModes.js:71-74](../../../../web/web前端/LocalAIModes.js)。旧偏好可以保留选择；新局 draft 依人数/棋盘改写不兼容的选择：[LocalAIModes.js:99-124](../../../../web/web前端/LocalAIModes.js)。
- App 规则缺省 `territory-v3`：[OnlineAppState.js:19,41-50,148-151](../../../../web/web前端/OnlineAppState.js)。Topology 自定义盘被显式规范为 `surface-v1`：[OnlineApp.js:4402-4412](../../../../web/web前端/OnlineApp.js)。多根 root mode 会把 territory 规则规范到 v3，但策略运行器有限制：[OnlineAppState.js:117-129](../../../../web/web前端/OnlineAppState.js)。这是规则选择/入口事实，不等价线上版本。
- RootStability/Tactical：Classic、非 topology 且至少两个落点候选的普通 Worker 结果上，`AIWorker` 最多给 Tactical Overlay 200 ms；exact winning PASS、`root-v2` 不运行，拓扑也显式 not-applicable：[AIWorker.js:337-341](../../../../web/web前端/AIWorker.js)、[RootTacticalOverlay.js:7-16,19-29,57-85](../../../../web/web前端/RootTacticalOverlay.js)。它只检查原排名前两候选和真实下一行动方可切的线点及 PASS，并受预算截止约束；不是多轮攻击/防守证明。Topology 的搜索内部使用 RootStability（稳定节点启发式和选择性 cut/PASS 回复检查）：[TopologySearchAI.js:57-78,143-205](../../../../web/web前端/TopologySearchAI.js)。`RootStability` 是充分证书，未认证节点不意味着不稳定或会被吃：[RootStability.js:43+](../../../../web/web前端/RootStability.js)。
- Root mode移动/新增起点动作：经典 Minimax 系列独立 `RootModeSearch` 有合法 root action 枚举、快照/恢复和 `playRootAction`：[RootModeSearch.js:35-83,107-144](../../../../web/web前端/RootModeSearch.js)。Worker明确阻止多人优化模型用于 root mode，只允许 greedy/minimax/mcts：[AIWorker.js:220-225](../../../../web/web前端/AIWorker.js)；多根 multiplayer runtime入口直接拒绝 `root-v2`：[MultiplayerRuntime.js:112-119](../../../../web/web前端/MultiplayerRuntime.js)。AIWorker的 overlay 又跳过 `root-v2`，所以这些搜索即使可移动/新增根，也没有本轮单步 overlay 的战术检查。**Topology 的多个实际起点不等于 `root-v2` 的游戏中移动根动作**：Topology搜索用存储的多起点集合，但没有通用四档映射。

## 动作执行、PASS 与异步归属

- App请求中携带序列化状态、requestId和策略；多人 AI 等 READY 的 modelInfo/position/revision/currentPlayer/rootState identity匹配后再继续，最终校验模型身份、请求归属和动作合法性：[OnlineApp.js:4081-4103,4120-4124,4162-4205,4289-4308](../../../../web/web前端/OnlineApp.js)。第一波通过源码定位异步身份门，后续真实 Chrome 覆盖见文末，小游戏环境仍待验。
- Topology 的显式 PASS 进入 `controller.skipTurn()`，拓扑落点核对 hash 与合法性，根动作进入 `_applyRootAction`，普通落点进入 `_applyMove`。修复后 moves 必须是数组。multiplayer/topology 的空数组继续报错，旧通用接口的 `[]` 仅在非终局且原生 `_hasAnyNonPassAction(actor) === false` 时执行规则 PASS。
- 显式 `{type:"pass",point:null}`、原生自动跳过、规则核实后的旧无步接口分别验收。RootModeSearch 的 Minimax 在根与递归加入 PASS，Greedy/MCTS 的动作域与默认无动作接口有各自限制。旧通用策略空数组的兼容回退须经过完整非 PASS 检查，包含当前行动者的根动作。终局获胜预检与一般主动让先仍需分别评价。

## 关键断链与未确认项

1. UI 四档标签并不代表统一模型：双人是 Minimax 深度；3人 vs 4–6人中等是不同资产/runtime；>6 Easy直接是greedy；Ultimate产品准入关闭。
2. Native Hard 的 Worker 由实际 `explicitTurnOrder` 决定。当前 Web 新局显式传入规范顺序，本轮正常新局观察到 source entry。缺少显式顺序的其他引擎上下文可走冻结 bundle。源码与冻结包各有身份，修改后按目标真实入口验收。
3. 训练/数值验收、棋力验收、产品准入是分开的。multiplayer manifest的easy训练条目声称 strength pending；ultimate也未准入。此报告未运行准入/模型回归。
4. RootStability 与 RootTacticalOverlay 的适用域不相同：Topology search接 RootStability；经典 AI 结果接最多单应的 root overlay；root-v2/拓扑被overlay跳过。没有证据证明所有策略、人数、平台都执行两者。
5. 多根 root-v2只由传统 greedy/minimax/mcts通过 Worker 入口；RootModeSearch可枚举移动/新增 root。没有本次实跑确认其中每种策略对实际动作的搜索深度、界面覆盖、终局/断线恢复。
6. 本报告未核对微信小游戏编译包中AIWorker依赖、联网机器人或线上server bots调用；服务端在线真人/机器人与本地 Worker 路由是不同链路。未证明源码checkout与公网release等同；应使用总控登记的线上资产证据。
7. 资料/manifest里包含训练覆盖声明，不自动说明所有兼容版本/尺寸/玩家数组合有独立强度验收。当前仅静态检查；不同分支/发布包中的资源hash应另外对照。

## 复现定位（只读）

```powershell
Set-Location 'C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game'
git status --short --branch
git rev-parse HEAD
rg -n 'MULTIPLAYER_PLAYER_CHOICES|MULTIPLAYER_GENERIC_CHOICES|normalizeLocalPlayerDraft|localPlayerProfile|MULTIPLAYER_ULTIMATE_AVAILABLE' web/web前端/LocalAIModes.js
rg -n 'createLocalAIWorker|localAIWorkerRoute' web/web前端/OnlineApp.js web/web前端/LocalAIWorkerFactory.js
rg -n 'loadMultiplayerRuntime|createMediumRuntime|multiplayer-hard-v1|root-v2|RootTacticalOverlay' web/web前端/AIWorker.js web/web前端/MultiplayerRuntime.js
rg -n 'RootStability|RootTacticalOverlay|root-v2|topology-generic' web/web前端/TopologySearchAI.js web/web前端/RootTacticalOverlay.js web/web前端/OnlineApp.js
```

## 真实浏览器最终验收

唯一最终收据为 [browser-result-verified.json](browser-result-verified.json)，状态 `PASS_CONTROLLED_RESULTS_AND_TWO_REAL_AI_ACTIONS`，Chrome `157.0.8103.78`，四个受控场景与两个真实 AI 单步共 6/6 通过，本次用时 12.765 秒。交付脚本 SHA-256 为 `c255cfe81eaa6ad76682e682f6c91d076697218d97c3733ec1e79be9368b2a32`。

- 1440 与 390 宽度均验证双人 g5 Minimax 深度 2 的空 RESULT 保留盘面、历史和动作，暂停状态保存，错误反馈实际可见。显式 PASS 与原生隔离引擎的行动者、连续 PASS、终局、revision、turnCount、历史和盘面 hash 相同。
- 双人真实 Minimax 深度 2 从开局到动作应用约 98.8ms，三人真实产品 Hard 约 230.4ms。两次最终 RESULT 都被 App 接受，partial 均为 false。Minimax 实际 fallback=false，Hard 的原生 usedFallback=true、fallbackKind=base-policy，并完成有限响应对比后保留已完成基准策略。进度候选和最终采用来源单列。
- 真实请求均为 explicitTurnOrder=true。Minimax 使用 AIWorker，三人 Hard 使用 MultiplayerHardWorkerEntry 源码入口。最终收据保留实际 URL、模型、g5、规则及资源 SHA。
- 两条预期空结果 console error 已分类，意外 console error、page error、失败请求均为 0。
- 启动、设置和测试窗口的主线程 Long Tasks，Minimax 为 2 项、合计 313ms、最大 210ms，Hard 为 2 项、合计 343ms、最大 233ms。这些观测没有对 AI 搜索作独立归因，样本量也不支持尾部分位数。

R1–R8 的设置、断言和路由探针错误收据保持原样。R9 通过了实际场景，但把 PROGRESS 可用性混成实际 fallback。后续一份 `browser-result-final.json` 遗漏原生 usedFallback 字段，最终以新收据纠正。全部浏览器试跑累计约 108.8 秒，最后两次由 Sol 总控接手。截图保存在忽略的 `working/tmp/ai-reliability-20261117/browser/`。
