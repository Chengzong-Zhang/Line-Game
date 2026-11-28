# 拓扑棋盘独立验证记录

更新时间：2026-10-27 Asia/Shanghai。此记录由独立验证者编写；未修改生产代码或共享测试。

## 结论

当前已独立确认核心、持久化、Canvas/控制器与所抽取的旧功能回归通过；上文记录的伪造路径和 data-URL 兼容性问题已修复（详见“复验更新”）。但在本次记录所见的现场版本中，真实浏览器完整局、双客户端房间/重连和微信设备仍没有独立验收证据，因此不能仅凭这些 Node/Python 测试宣布 P0–P5 的全部实际环境完成。

## 已独立复跑的通过项

以下十项均以 `node --unhandled-rejections=strict` 单独运行、退出码 0：

- `verify-board-definition-v1.mjs`
- `verify-custom-board-v1.mjs`
- `verify-board-topology-v1.mjs`
- `verify-board-paths-v1.mjs`
- `verify-surface-territory-v1.mjs`
- `verify-board-editor-v1.mjs`
- `verify-random-board-v1.mjs`
- `verify-topology-state-v1.mjs`
- `verify-topology-persistence-v1.mjs`
- `verify-topology-ai-v1.mjs`

另外以 `C:\Users\zcz\anaconda3\python.exe -m pytest` 运行：

- `web/tests/test_topology_settings.py -q`：6 passed
- `core algorithm/test_board_topology.py -q`：9 passed

这些结果仅证明各自覆盖的纯模块/局部集成；它们没有覆盖以下伪造路径或实际 UI/联网入口。

## P0：状态恢复接受非几何伪造路径

### 最小复现

在凹板 fixture 中，初始 BLACK 根为 `cv:0`、WHITE 根为 `cv:22`。选择 `cv:1`：通过 `enumerateConnections` 以 `{ BLACK: [cv:0, cv:1], WHITE: [cv:22] }` 和当前规则查询时，它没有连接到 `cv:0` 的合法路径（该查询返回空数组）。

下列完整路径记录却可被状态编码、恢复并保留：

```json
{
  "pathId": "forged:non-geometric",
  "owner": "BLACK",
  "startVertexId": "cv:0",
  "endVertexId": "cv:1",
  "vertices": ["cv:0", "cv:1"],
  "edgeOccurrences": [],
  "seamCrossings": [],
  "directionState": 0
}
```

把下列节点状态与其一起加入 `original.getTopologyRuleState()`，再调用 `encodeTopologyState(original.compiledBoard, ruleState)`：

```json
{
  "cv:1": { "owner": "BLACK", "node": true, "line": false }
}
```

`new GameEngine({ boardDefinition: CONCAVE_GAP_DEFINITION }).restoreTopologyState(forged)` 返回 `true`，随后状态包含 BLACK 的 `cv:1` 和 `forged:non-geometric`。这绕过了普通 `playMove` 对连接合法性、保护区和路径几何的规则检查。

### 根因与应有拒绝条件

`TopologyStateCodec.js` 验证了 ID、数组边界和端点表面结构，但不校验 `logicPaths` 是否是 `BoardPaths.enumerateConnections` 的真实输出；`TopologyGameEngine.js::_restoreTopologyRuleState` 随后只检查端点节点是否存在、路径上没有敌方点，并直接重建连通性。

恢复必须拒绝任何不存在于编译棋盘实际连线枚举中的路径，至少要求同一 owner、端点、顶点顺序、`edgeOccurrences`、`seamCrossings` 和方向状态精确匹配可重算的连接；也应重建可接受路径集合后比较规范化 `logicPaths`，而不是信任存档输入。建议错误码：`INVALID_LOGIC_PATH` 或更精确的 `PATH_NOT_REPRODUCIBLE`。

### 影响范围

- `restoreTopologyState`：直接接受伪造占点和逻辑连接。
- `createTopologyLocalGameSession`：接受同一伪造状态，因其只调用 `decodeTopologyState`。
- `validateTopologyReplayDocument`：可接受自洽重算哈希后的空动作伪造 replay；已实际验证结果为 `{ "accepted": true, "actions": 0 }`。因此其“隔离回放”不能作为路径合法性的独立证明。
- `AIWorker.js`：该分支同样 `decodeTopologyState` 后构造 engine 并 `restoreTopologyState`，故会在伪造盘面上计算候选；请求的 boardHash / revision 比较不能修复路径语义缺失。

## P1：既有回归加载器失效

以下既有测试退出码 1：

- `verify-territory-v2.mjs`
- `verify-territory-v3.mjs`
- `verify-online-recovery.mjs`

它们把 `GameEngine.js` 转为 `data:text/javascript;base64,...` 再动态导入。新加的 `GameEngine.js` 静态相对导入 `./TopologyGameEngine.js` 在 data URL 中不能解析，Node 报 `ERR_UNSUPPORTED_RESOLVE_REQUEST` / `Invalid relative URL`。这不是拓扑规则本身的反例，但使既有计分与联机恢复回归目前不能通过。测试加载器应把该依赖重写为文件 URL（并保留真实生产模块路径），或采用能解析其依赖图的临时文件/loader。

已通过的相邻旧回归：`verify-board-shapes.mjs`、`verify-starting-points.mjs`、`verify-local-game-session.mjs`、`verify-replay-codec.mjs`、`verify-ai-control-flow.mjs`、`verify-local-undo.mjs`。

## 范围缺口（静态交叉检查）

- `BoardEditor.js`、`BoardView.js`、`BoardPresets.js`、`RandomBoard.js` 尚未由真实 `OnlineApp.js`、`GameController.js` 或 `Renderer.js` 导入并调用。因此当前 V3/V4 是纯模块证据，不是可操作编辑器或 Canvas 验收。
- `web/web后端/board_validation.py` 没有被 `server.py` 或其他后端路径导入；房间尚未固定/重算规范定义与 `boardHash`。
- `NetworkManager.js` 与 `OnlineRoomSync.js` 没有 `boardDefinition` / `boardHash` 协议处理；T30–T32 的实际房间同步尚未实现。

## 建议复验顺序

1. 为伪造路径加入负向回归，并在状态恢复处按编译拓扑重算验证。
2. 修复 data-URL 测试装载器后重跑三项失败的旧回归。
3. 接入实际 UI、服务端和房间协议后，使用真实浏览器/两客户端补充端到端证据；不能以当前纯模块 PASS 替代。

## 复验更新（2026-10-27，当前工作树）

本节覆盖上文的两项历史阻塞结论；它们保留在上文是为了说明已测出的风险与修复目标，不能再被当作当前失败。

- `TopologyGameEngine.js` 现在会在恢复时以编译棋盘精确重算每条 `logicPath`；`verify-topology-persistence-v1.mjs` 已包含伪造路径负例，当前通过。此前的伪造状态应以 `INVALID_LOGIC_PATH` 被拒绝，且失败不会改变活动对局。
- `GameEngine.js` 已改为工厂注册方式，因此数据 URL 兼容的既有回归现在通过：`verify-territory-v2.mjs`、`verify-territory-v3.mjs` 与 `verify-online-recovery.mjs` 均退出码 0。
- 我又独立逐个运行了十项拓扑 v1 Node 回归：`verify-board-definition-v1.mjs`、`verify-custom-board-v1.mjs`、`verify-board-topology-v1.mjs`、`verify-board-paths-v1.mjs`、`verify-surface-territory-v1.mjs`、`verify-board-editor-v1.mjs`、`verify-random-board-v1.mjs`、`verify-topology-state-v1.mjs`、`verify-topology-persistence-v1.mjs`、`verify-topology-ai-v1.mjs`；均通过。
- 独立 Canvas/控制器契约 `verify-topology-controller-render-v1.mjs` 现通过：拓扑快照绕开三角/六角布局、命中返回规范顶点 ID、控制器把字符串 ID 原样交给引擎，并在莫比乌斯接缝处断开图册弦。入口契约 `verify-topology-entry-contract-v1.mjs` 也通过，确认主入口安装 TopologyGameEngine 与 BoardView 的运行时注册。
- 为检查共享 Renderer/Controller 补丁对旧玩法的影响，以下旧回归另行复跑并通过：`verify-board-input.mjs`、`verify-board-shapes.mjs`、`verify-latest-moves.mjs`、`verify-latest-moves-automatic.mjs`、`verify-local-undo.mjs`、`verify-local-game-session.mjs`、`verify-replay-codec.mjs`、`verify-online-start-undo.mjs`、`verify-territory-v2.mjs`、`verify-territory-v3.mjs` 与 `verify-territory-v3-renderer.mjs`。其中 `verify-territory-v2.mjs` 曾发现 `Renderer.invalidate()` 给旧的最小 probe 新增枚举字段；生产代码已将清理限定为已有实例字段，复跑通过。

本次更新未声称真实浏览器、双客户端房间或平台设备已验收；这些仍需在生产入口完成接入后单独验证。

## 复验更新（2026-10-27，应用入口与 Python）

- `OnlineApp.js` 的 `applySettingsToController` 现会识别 `surface-v1/custom` 设置，避免把规范 `cv:*` 起点传给只接受旧坐标起点的 `startingPointSettings`。独立回归 `node --unhandled-rejections=strict web/web前端/tests/verify-topology-online-app-entry-v1.mjs` 通过；随后复跑 `verify-topology-online-v1.mjs` 也通过。
- 使用项目可用的 `C:\\Users\\zcz\\anaconda3\\python.exe -m pytest` 复跑：`web/tests/test_topology_settings.py -q` 为 **9 passed**，`core algorithm/test_board_topology.py -q` 为 **9 passed**。默认 PATH 的 MSYS Python 未安装 pytest，不能把该环境错误计为产品测试失败。
- `python -m py_compile`（同一 Anaconda 解释器）已覆盖 `web/web后端/server.py`、`web/web后端/board_validation.py` 和 `core algorithm/board_topology.py`，退出码 0。
- 先前的编辑器入口缺口已修复到应用源：`TopologySetupPanel` 现实际挂载，并绑定预设、带种子的随机闭曲线、草稿加点／撤销／闭合、单位边粘合和完整 JSON 导入。独立 app-entry 回归现也检查这些处理器和调用点；这是应用装配证据，仍不是 Chrome 实操证据。
- 仍有应用闭环缺口：截至这次审计，拓扑存档／棋谱 API 在 `OnlineApp.js` 只被导入，保存、恢复、导出、导入和复盘仍走旧坐标型 `LocalGameSession`／`ReplayCodec` 路径；拓扑通用 AI 的设置路由与 Worker 的 `topology-generic` 策略也尚未统一，提示 Worker 仍是坐标型。故不能把拓扑持久化、AI 或提示的纯模块通过写成实际应用流程完成。
- 服务端拓扑行动当前只检查非空 `vertexId` 和房间 `boardHash`，尚未从固定定义派生并检查规范顶点集合。这是行动转发层的 fail-closed 缺口；在加入对应拒绝与 endpoint 回归前，不能将两客户端抗损坏输入验收标为通过。

## 复验更新（2026-10-27，教程返回与服务端收口）

本节覆盖上一节中已经过时的“应用闭环缺口”和“非空顶点 ID”描述；历史记录保留，不能再将它们当作当前现场失败。

- 新增独立 Node/mock-Vue 回归 `verify-topology-app-persistence-v1.mjs`，直接通过 `OnlineApp.setup()`、`handleControllerReady()`、`skipTutorial()` 与 `startTutorial()` 驱动真实 `GameController` / `TopologyGameEngine`。它验证已保存的拓扑局从教程退出时走 `restoreTopologyState`，不走坐标重放；保留 WHITE 开局、`boardHash`、规范状态、Superko history、逻辑路径与规范行动 ID；活跃拓扑局进入/退出教程也保持相同状态；篡改的直接恢复保持教程棋盘和原始存档，且不回退到三角棋盘。当前退出码 0。
- 该回归先发现了一个真实状态泄漏：`GameController.restoreMatchState()` 在恢复带 settings 的旧教程时保留了先前的 `boardDefinition`，导致拓扑局启动教程后教程回放失败而仍显示旧拓扑棋盘。生产补丁现在把 `boardDefinition`、`compiledBoard`、`boardHash` 与 `topologyProtocolVersion` 视作被传入 settings 覆盖的棋盘身份并清除；新增回归和以下独立复跑均通过：`verify-topology-app-lifecycle-v1.mjs`、`verify-topology-persistence-v1.mjs`、`verify-topology-state-v1.mjs`、`verify-topology-online-app-entry-v1.mjs`、`verify-topology-online-v1.mjs`。
- 同一现场解释器运行 `C:\Users\zcz\anaconda3\python.exe -m pytest web/tests/test_topology_settings.py 'core algorithm/test_board_topology.py' -q`，结果为 **21 passed**；`python -m py_compile web/web后端/server.py web/web后端/board_validation.py` 退出码 0。服务端现在以固定 `boardDefinition` 重新派生精确 `cv:0..cv:N-1` 集合，拒绝 raw alias、前导零与越界 ID；同步 Python 单元测试覆盖该集合及 seam 后退化 quotient edge。
- 本机 Anaconda 异步运行时的最小 `asyncio.run(asyncio.sleep(0))` 探针未在有界等待内完成，且 `py -0p` 没有另一个可用系统解释器。因此 `test_topology_server_integration.py` 与 `test_topology_websocket_protocol.py` 的 async endpoint/manager 测试**未在本机执行**，不能写成已通过；只完成静态审查和编译。

仍缺真实 Vue/Canvas/localStorage、Chrome 完整对局、真实双客户端 WebSocket/重连、微信开发者工具和设备证据。以上 Node/Python 结果不替代这些环境验收。
