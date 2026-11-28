# UI、联机与真实入口独立审计

审计时间：2026-10-27 Asia/Shanghai。审计者只读生产入口；未修改共享生产代码。

> **状态更正（后续集成）**：本审计记录的是较早的只读缺口，后续实现已经将编辑器/预设/随机/拓扑持久化和 replay 接入 `OnlineApp.js`，将 canonical `vertexId`、图册渲染/命中和同步精确领地接入控制器/渲染器，并将 `boardHash`、capability、`vertexId` 与服务端 canonical 定义校验接入房间路径。本文下方的“尚未接入”结论只保留为历史风险与修复依据，**不是当前状态**；请以 [执行状态](EXECUTION-STATUS.md) 和 [最终验证记录](FINAL-VERIFICATION.md) 为准。

## 结论

拓扑内核已经可以由 `new GameEngine({ boardDefinition })` 创建，并且已有独立的状态、棋谱、AI Worker 适配模块；但它**尚未进入当前 Web 的实际可玩 UI、房间协议或服务端设置路径**。因此当前证据只能支持“纯模块/核心规则已通过”，不能支持 P1/P3/P4 的 Canvas 试玩或 P5 的联机完成。

## 已存在且可复用的能力

- `GameEngine.js` 在传入 `boardDefinition` 或 `compiledBoard` 时转交 `TopologyGameEngine`；快照包含 `isTopologyBoard`、`boardHash`、`boardDefinition`、`topology.pointCopies`、`boardStates` 和 `topologyPaths`。
- `AIStateProtocol.js` 已把 `boardHash` 加到拓扑 Worker 请求/响应的时效性校验；`AIWorker.js` 只允许显式 `topology-generic` 路由。
- `LocalGameSession.js`、`ReplayCodec.js` 已有独立拓扑存档/棋谱格式，避免覆写旧坐标对格式。
- `BoardEditor.js`、`BoardView.js` 已提供草稿、接缝检查、图册投影和命中测试；`BoardPresets.js` 有 cylinder/mobius/torus/klein-bottle 定义。

下列独立命令实际通过：

```powershell
node --unhandled-rejections=strict web/web前端/tests/verify-board-editor-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-persistence-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-ai-v1.mjs
C:\Users\zcz\anaconda3\python.exe -m pytest web/tests/test_topology_settings.py -q
```

结果分别为三份 `PASS` JSON，及 `6 passed`。这些均不是浏览器或联机交互证据。

## 阻断真实入口的缺口

### P1/P3/P4：UI 与 Canvas

1. `OnlineApp.js` 没有导入 `BoardEditor`、`BoardView`、`BoardPresets`、`RandomBoard` 或任何 `Topology*` 模块；设置页只支持 `triangle` / `hexagon`。没有创建、预览、保存或启动 topology board 的 UI 状态。
2. `GameController.js` 虽可经 `GameEngine` 构造拓扑实例，却假定所有落子为 `[x,y]`：`_findNearestGridPoint()` 遍历数组点，`_applyMove()` 用 `clonePoint`，远程落子也用 `isGridPoint`。拓扑引擎的合法位置是 `cv:*` 标识符，故当前点击无法工作。
3. `Renderer.js` 没有 `isTopologyBoard` / `boardStates` / `topologyPaths` 分支。它调用 `getBoardPositions(..., boardShape)`；`boardShape: "custom"` 会进入只接受 triangle/hexagon 的旧路径，且 `boardMatrix` 为空。因此即使直接构造拓扑引擎也不能渲染。
4. `GameController` 的领土 Worker 路径把所有延迟领土任务送到旧的矩阵 Worker。拓扑引擎的分量计分应保留本地同步计算，或在 `TerritoryWorker` 增加独立 `topologyState` 请求/结果协议；不能让旧 worker 读取 `boardMatrix: []`。
5. `OnlineApp.js` 只调用旧 `createLocalGameSession`/`appendLocalGameAction`/`createReplayDocument`/`parseAndValidateReplay`，未使用已有 `createTopologyLocalGameSession`、`createTopologyReplayDocument`、`validateTopologyReplayDocument`。AI profile 选择也没有向拓扑局明确发出 `topology-generic`。

### P5：房间与服务端

1. `OnlineAppState.js` 的 `normalizeGameSettings` 未承载 `boardDefinition`/`boardHash`/topology capability；`OnlineApp.js` 的 `currentGameSettings` 与房间更新会丢弃这些字段。
2. `NetworkManager.sendMove()` 只接受 `[x,y]`，`GameController` 收到 `OPPONENT_MOVE` 也只接受数组点；拓扑 `vertexId` 无法上行或重放。
3. `server.py` 没有导入 `board_validation.py`，`_normalize_room_settings()` 只允许 `triangle`/`hexagon` 且 `ALLOWED_RULES_VERSIONS` 未含 `surface-v1`。`player_move` 和 `forward_move()` 强制二维整数点，bot 路由也记录 `point`。因此当前服务端不会固定或验证用户地图，且无法同步拓扑动作。
4. `OnlineRoomSync.js` 可透传一个 settings 对象，但不做 boardHash/能力协商；在当前 settings 正规化前它不会解决上述问题。

## 现有回归损坏

以下命令失败：

```powershell
node --unhandled-rejections=strict web/web前端/tests/verify-online-recovery.mjs
```

失败为 `ERR_UNSUPPORTED_RESOLVE_REQUEST`。该旧测试将 `GameEngine.js` 文本作为 `data:` URL 导入；新加的顶层相对导入 `./TopologyGameEngine.js` 无法从 `data:` 基址解析。至少 19 个前端脚本采用相同 data-URL 引擎加载模式（其中包括 territory v2/v3、AI search、性能和 online recovery）。这不是拓扑规则本身失败，但必须在宣布旧回归通过前修复测试加载策略或提供可解析的测试专用依赖重写。

## 建议的最小集成顺序

1. **先恢复旧回归可执行性。** 更新共享 data-URL 测试装载器，使 `GameEngine` 的 `TopologyGameEngine` 相对 import 被改写为实际 `file:` URL（或抽成可注入的测试加载器）；不要删除拓扑分支来让测试假绿。
2. **完成 Canvas adapter（P1/P3/P4）。** 在 `Renderer.js` 加 `snapshot.isTopologyBoard` 分支：以 `BoardView.projectBoard` 投影 copies/边界/接缝，以 `boardStates` 画节点/线，以 `topologyPaths` + `projectPath` 画逻辑路径。提供返回 canonical `vertexId` 的命中方法。
3. **使 Controller 接受双坐标体系。** 在 `GameController` 保留旧数组路径，拓扑分支使用 `vertexId`，禁止把 string 传给 `clonePoint`；在重放、lastAction、网络事件中保留 `vertexId`。拓扑局禁用旧矩阵领土 Worker，直到有独立协议。
4. **接入本地 UI/持久化。** 在 `OnlineApp` 新设 board mode/draft/preview，明确出现在开局前；启动时传 `boardDefinition` 和 `surface-v1`，保存/导入/导出按 `isTopologyBoard` 分支调用已有独立 codec。拓扑 AI 仅允许 `topology-generic`，不显示旧模型强度承诺。
5. **最后联机，服务端先固定地图。** 在 `server.py` 导入 `canonicalize_board_definition`，仅接受其规范 definition 和自行计算的 hash；扩展 settings/版本/能力协商，新增 `vertexId` 动作协议并保持旧 `point` 兼容。为 bot 房显式拒绝拓扑设置，直到其规则裁决也完成。客户端收到不同 hash 或无相应能力时必须失败关闭，不可退回默认三角棋盘。

## 验收建议

- 新增一个真实 Canvas/Controller 测试：凹板与莫比乌斯定义各一次点击命中、跨缝路径绘制、盘外点击无动作，并验证渲染不调用旧 `getBoardPositions`。
- 新增双客户端/服务端测试：房主创建带定义的房间、加入方按相同 hash 恢复、错误 hash 拒绝、`vertexId` 移动与重连重放保持一致。
- 完成后再进行 Chrome 与手机/微信实机验收；本审计未执行这些环境。
