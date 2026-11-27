# 拓扑路径与接缝投影：第四轮检查

2026-10-29；本地 Web 源码，未部署。截图缺少原棋谱，下述为坐标近似的可执行反例。

## 根因与修复

- 8×8 圆柱 `(1,5)` 到已有节点 `(3,2)`：旧 `simple-rays-v2` 从 `(1,5)` 沿水平线走到右接缝 `(8,5)`，穿到 `(0,5)` 后方向从 0 改为 5，再沿 `(1,4),(2,3),(3,2)` 收尾。它并非真实的自身端点环，而是旧版接缝传输使直线折了 60°，并把整行变成连接线。实际引擎中该旧版落子成功。
- 新 `simple-rays-v3` 沿接缝切向与对应端点构造三角网格的等距展开：源面与目标面的叉积侧号相反时保留方向的旋转顺序，相同时反转；将方向 `d` 映射为 `t + sign*(d-s) mod 6`。图示动作不再仅靠折线合法，正常通向其他己方节点的直线跨缝仍可走；七种预设所有接缝的六方向映射和逆映射逐项验证。路径到极点仍按既有策略停止。
- `v3` 按完整 canonical 顶点序列和实际 edge-class 序列去重零距离 seam 换副本造成的同一物理路径；不按端点去重，因此同一对不同节点的两条真实绕行路径可保留。`v1`、`v2` 的旧方向和旧路径枚举/crawl 保持原样；显式旧版随机生成器保留种子流和元数据。新预设为 `v3`，新随机局为 `random-board-v3`。旧状态仍按各自定义恢复、验证具体原有路径和 path ID，不作静默重写。
- 真实 v3 圆柱动作 `cv:4, cv:3, cv:10, cv:8` 覆盖两路连接与两次切断：第一次攻击后节点仍由另一条路径连接，第二次切断后该节点消失，独立连根节点保留。
- 从旧局恢复后，只有用户明确点击“开始新对局”时，才克隆当前已物化的 v1/v2 棋盘定义并编译为 v3：几何、配对接缝和所有起点保持，规则版本与棋盘哈希改变。候选校验和新引擎构造成功后才更新选中定义，失败不会迁移或覆盖旧局。此行为对合法的旧自定义、预设与随机棋盘均适用；从 v1 开新局还会采用 v2 的禁内部交叉约束。旧状态恢复、复盘与撤回始终按原有版本，旧路径 ID 不被重写。
- `BoardPathProjection.js` 的 `expandPathEdgeOccurrences(viewBoard, occurrenceIds)` 只根据明确的 `seamPairs` 扩展对应单位边副本，去重 occurrence ID；不会根据 canonical 端点猜边，更不会修改规则路径。`BoardView.projectPath` 和领地显示可共用。四面体与球面所有接缝的两侧均以本地单位段绘制，避免跨展开图长弦。现有 Renderer 使用 `projectPath` 即获得修正。

## 验证

全部通过：

```text
node web/web前端/tests/verify-topology-round4-paths.mjs
node web/web前端/tests/verify-topology-new-match-version.mjs
node web/web前端/tests/verify-topology-app-persistence-v1.mjs
node web/web前端/tests/verify-topology-rule-parity-v1.mjs
node web/web前端/tests/verify-topology-round3-poles.mjs
node web/web前端/tests/verify-topology-surface-visual-v1.mjs
node web/web前端/tests/verify-topology-state-v1.mjs
node web/web前端/tests/verify-topology-persistence-v1.mjs
node web/web前端/tests/verify-topology-worker-isolation-v1.mjs
node web/web前端/tests/verify-topology-round3-poles-worker.mjs
node web/web前端/tests/verify-topology-ai-search-v1.mjs
node web/web前端/tests/verify-topology-round2-complex.mjs
node web/web前端/tests/verify-topology-round3-screenshots.mjs
node web/web前端/tests/verify-topology-tetrahedron-3d.mjs
node web/web前端/tests/verify-random-board-v1.mjs
node web/web前端/tests/verify-random-board-v2.mjs
node web/web前端/tests/verify-replay-codec.mjs
```

Python 编译、后端校验与轨迹参考实现按相同 `v3` 方向映射处理，且 `TopologyMatch` 仍明确只支持 v1。以下五个测试文件共 21 项通过；其中新跨语言测试逐个比较七种预设、全部 atlas 原始点及六个方向，在空覆盖及单点覆盖条件下 JS/Python 轨迹、接缝记录、停止原因、编译分类与哈希；并额外比较圆柱 v2。

```text
C:/Users/zcz/anaconda3/python.exe -m pytest -q "core algorithm/test_topology_round4_cross_language.py" "core algorithm/test_topology_round3_poles.py" "core algorithm/test_topology_cross_language_contract.py" "core algorithm/test_topology_round2_cross_language.py" "core algorithm/test_board_topology.py"
```

旧版 parity/视觉回归显式指定 v2，避免测试无意跟随新预设而改变旧版契约。新局迁移测试分别对 v1/v2 的旧路径 ID、旧棋谱、原棋盘和起点，以及新规则与新 hash 断言；应用层 mock Vue 测试覆盖真实旧局恢复、复盘退出与明确重开。Node 测试包含实际 Worker 规则链，但不是浏览器、手机或联机验收；最终整体验收由主任务另行记录。截图反例不是对原对局行动序列的恢复。

SHA-256（本模块测试时）：

```text
BoardPaths.js                  c50e7be90a2c355e0a9e1415d41e93436480014fe9a62543786562a5c076d0d8
BoardPathProjection.js         df421046829e47b7e12a762f25f1489cecb84e1005c960412dc857c2ebd8b075
BoardView.js                   154d33811514a90cbb7b4c8f389665f88f8805153030331e85e677b5764c1f86
TopologyGameEngine.js          9af258db68466a0c1b592f3af84689d0a3c49fe3fcab9dda7c2c98e1f30a640e
BoardDefinition.js             b85db0673b6ad1b2236788a308b0d896af965ae200a59cfd14cfb0877e3ce95e
BoardPresets.js                889ae1dd7d7d9affdf69a248a7477f97316b0ad2425ace4841ed3ced33fede51
RandomBoard.js                 755830a1a27e2107f43319b7f22de2ee0cbf86120aba8941d43b1e7d2731dd3b
TopologyStartingPoints.js     3aa14daa8c17d4a2ddacaf745114a00f1bf27bdc02c33d5ae6d7989c9ab58cfa
verify-topology-new-match-version.mjs aea41da6b675dc8010d95bfbe63b5dab041d9c9e120ecdefc9f02b6e7a10d26f
verify-topology-round4-paths.mjs 3ef741c07e375a4455494520f7b1ad343cdc784f0914879678ff7044929e2140
board_topology.py              caf11c8bf0fc1f03353936faeb7c2d7629295d813d23ccef47ed44ce36f07b2d
test_topology_round4_cross_language.py 408f97d8e460a080b6cbd241cb33d172bbab128fc2a281838378ac4f6beff1f5
topology-round4-cross-language.mjs 53c300e885bba1a512c5aec2e6af24e206f1c91f4b2cc730e5cddbf62ae9354e
```
