# 拓扑棋盘集成独立审计

审计时间：2026-10-27 Asia/Shanghai。范围：只读检查现有模块和共享入口；本报告不改生产代码。

> **状态更正（后续集成）**：本文主体记录的是集成前的缺口。后续补丁已完成其所列的 data-URL 兼容、控制器 canonical `vertexId`、图册 Canvas、拓扑存档/回放、房间 capability/`boardHash` 和服务端 canonical 定义校验路径；相应 Node/Python 回归在当前工作树通过。下方“必须先修复”的文字只能作为历史审计，不是当前阻塞。真实浏览器/双客户端/微信的剩余边界请看 [执行状态](EXECUTION-STATUS.md) 和 [最终验证记录](FINAL-VERIFICATION.md)。

## 结论

拓扑内核和独立的状态／回放／AI 适配已形成可测试的候选，但当前还不能宣称 P1--P5 已完成：`GameEngine` 已能创建 `TopologyGameEngine`，真实 Web 控制器、Canvas 渲染、领土 Worker、在线房间与服务端设置尚未接入；此外新的静态导入破坏了若干既有的 data-URL 规则回归。

## 已核实可用的层

- `BoardDefinition`、`BoardCompiler`、`BoardTopology`、`BoardPaths`、`SurfaceTerritory`、`BoardEditor`、`BoardView`、`RandomBoard` 的纯模块契约能共同运行。
- `GameEngine` 在传入 `boardDefinition` 或 `compiledBoard` 时切换到 `TopologyGameEngine`；固定凹盘、环面、逻辑路径、终局离散计分和隔离恢复已有直接测试。
- 拓扑状态、专用本地会话、专用棋谱和显式 `topology-generic` Worker 路由已有独立模块；旧坐标棋谱与本地会话仍由原格式处理。

以下十个纯模块测试均为退出码 0：

```powershell
node --unhandled-rejections=strict web/web前端/tests/verify-board-definition-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-board-topology-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-board-paths-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-custom-board-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-surface-territory-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-board-editor-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-random-board-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-state-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-persistence-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-ai-v1.mjs
```

## 必须先修复的集成缺口

| 优先级 | 现场证据 | 影响 | 最小安全接入 |
| --- | --- | --- | --- |
| P0 | `GameEngine.js:2` 的相对静态 `TopologyGameEngine` 导入使 data-URL 载入失去可解析基址。`verify-territory-v2.mjs`、`verify-territory-v3.mjs`、`verify-ai-search-15.mjs`、`verify-online-recovery.mjs` 当前均退出码 1。 | 原有规则回归失效，不能将拓扑候选视为已集成。 | 先选择兼容既有 source-loader 的加载设计，或在每个受影响的受控测试 loader 中将该依赖改写为可解析的 file URL；不能只忽略失败。复跑所有列出的旧回归。 |
| P0 | `Renderer.js:313-320` 始终调用旧的 `getBoardPositions`；`TopologyGameEngine` 报告 `boardShape: "custom"`。实测调用 `Renderer.prototype._getValidPoints(..., "custom")` 抛出 `Unknown board shape.`。 | 初始化真实 Canvas 拓扑局会在首帧失败，尚无点选、边界或接缝视图。 | 加拓扑渲染分支，消费 `snapshot.topology.pointCopies`、`boardStates` 和 `topologyPaths`，借用 `BoardView.projectBoard/projectPath`；绝不能把商图压回矩形 `boardMatrix`。 |
| P0 | `GameController.js:552-575` 假设 `getValidPositions()` 返回坐标；拓扑引擎返回 canonical ID。`clonePoint`（20-22）和 `_applyMove`（700-726）把 ID 截成两个字符；`restoreMatchState`（943-951）和 `applyRemoteMove`（803-817）还只接受坐标数组。 | Web 本地点击、重放、联机增量动作均无法发送 canonical 顶点 ID。 | 在控制器增加 `isTopologyBoard` 分支：由投影视图命中返回 canonical ID，动作、最后着、回放和远端消息均保持 string ID；旧坐标路径保持原样。 |
| P1 | `GameController.js:175-239` 把 `serializeEngineState` 直接交给旧 `TerritoryWorker`；拓扑序列化没有 `gridEntries`（实测为 `isTopologyBoard:true`, `hasGridEntries:false`），而 `TerritoryWorker.js:19-29` 强制读取它。 | 大拓扑盘会反复 Worker 错误再回退；P5 的领土 Worker 还未达标。 | 短期在拓扑局禁用旧领土 Worker并同步精确计算；随后给 Worker 增加 `topologyState` 解码／`SurfaceTerritory` 路径和 `boardHash`/revision 检验。 |
| P1 | `server.py:1841-1918` 只认识 triangle/hexagon 和坐标起点；没有导入或调用 `board_validation.py`。 | 新房间不固定 canonical definition／hash，非房主和重连保护尚未实现。 | 在创建及更新房间时仅接受经 `canonicalize_board_definition` 的定义，存服务器重算的完整定义和 `boardHash`；拒绝非房主修改，不信任客户端 hash。 |
| P1 | `OnlineApp.js`、`NetworkManager.js`、`OnlineRoomSync.js` 没有拓扑引用；`LocalAIWorkerFactory.js:6-16` 也未显式选择 `topology-generic`。 | 设置入口、房间协商、AI 可用性与真实两客户端恢复还没有可验证路径。 | 在 UI 设置增加受控草稿/预设进入点；在线协议携带 definition+hash+capability；仅拓扑通用 AI 可选，固定形状模型明确不可用。 |

## 建议实施顺序

1. **先恢复旧回归基线**，解决 data-URL 模块解析并新增一项回归证明 legacy-only 加载仍可用。
2. **实现渲染和输入桥接**：以 `BoardView` 的投影数据为唯一坐标来源，让 `GameController` 的 move／last move／undo/replay 支持 canonical ID；新增 `verify-topology-controller-render-v1.mjs`。这样完成实际 P1/P3/P4 本地路径，而不污染旧三角／六角渲染。
3. **接入持久化与本地完整局**：把当前专用 codec/replay/session 进入真实 UI 的导出、恢复和 LocalUndo 流；在凹盘、圆柱、莫比乌斯、环面、克莱因瓶跑固定动作序列。
4. **按协议接入 Worker、AI、服务器和客户端同步**；每一步用 `boardHash`、规则版本、revision、current player 作过期检查。服务端接好后再组织两个浏览器的真实联机验收。
5. 最后做微信构建输入盘点和真机验收；没有设备证据时保持 `device-pending`。

## 不应采用的捷径

- 不把 `boardShape: "custom"` 映射为 triangle/hexagon，也不从画面坐标重新推导 canonical 顶点。
- 不把 `TopologyStateCodec` 的纯模块通过当作控制器／房间恢复通过。
- 不让旧固定尺寸神经模型静默处理拓扑局；只开放 `topology-generic`，并把强度另列。
- 不信任客户端传入的 `boardHash` 或用单个 data-URL 失败掩盖原有规则回归。
