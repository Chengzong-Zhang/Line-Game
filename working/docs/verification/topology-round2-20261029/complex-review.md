# 复杂拓扑与尺寸回归（2026-10-29）

范围：Web 原始模块及 Node 运行时；未运行真实浏览器、微信端或跨语言联机验收。

- 编辑器闭合轮廓采用三角面重心的奇偶填充：每个单位边均是三角网边，不穿越单位三角形内部；因此被选中的单位三角面与闭曲线奇偶区域一致。允许多个轮廓、重复格点和自交。内部轮廓可挖孔；分离轮廓形成多个分量。新轮廓和删除最后轮廓的操作在已有粘边时禁用，避免悄悄丢失配对。
- 非流形顶点 link（如两个三角形只在一个顶点相接）予以标注并作为特殊点处理，不因非六价拒绝。未被占据时，进入非流形点或内部非六价点的射线停止；该点可作为连接终点，也可从各图册副本出发。普通边界点保留此前的方向延续行为；退化商边（两端被粘成同一点）仍拒绝。
- 三角锥以四个等边子三角形网及三组边配对构造。边长 5、9、15 实测 χ=2、无边界、四个三价环形 link；核对所有 seam 端点对应，GameEngine 开局有合法动作且落子成功。偶数点数时采用不超过所选画布的最近较小奇数点数，画布尺寸不变；因此例如 6 与 5 使用同样的三角锥网。这一细节是当前限制，不应声称每个点数产生不同的三角锥细分。
- 多起点 definition 支持旧字符串和非空数组（每方最多 6），数组稳定排序；同一原点、或经粘合成为同一规范点的起点重复会拒绝。编译对象保留旧 `startingVertices` 首项，并增加完整 `startingRoots`。旧字符串格式的 hash 不变。
- 多轮廓、孔洞与顶点自交只描述二维复形；平面孔洞不等于曲面亏格。只有满足相应闭曲面前提时才可由 Euler 特征推断亏格。

验证命令（均通过）：

```
node web/web前端/tests/verify-topology-round2-complex.mjs
node web/web前端/tests/verify-board-editor-v1.mjs
node web/web前端/tests/verify-board-topology-v1.mjs
node web/web前端/tests/verify-board-paths-v1.mjs
node web/web前端/tests/verify-topology-graphic-editor-v1.mjs
node web/web前端/tests/verify-random-board-v1.mjs
node web/web前端/tests/verify-board-definition-v1.mjs
node web/web前端/tests/verify-topology-state-v1.mjs
node web/web前端/tests/verify-custom-board-v1.mjs
node web/web前端/tests/verify-topology-rule-parity-v1.mjs
```

跨语言服务端可能仍使用旧定义及非流形限制，JS 测试通过不能证明联机接收、房间状态、跨端重放或设备 UI 已兼容。尺寸缓存由设置层负责；本模块提供可变点阵并保留既有草稿接口。

跨语言和房间补充：

- 同一 JS fixture 输出自交特殊点、多连通分量、多起点和三角锥，Python 编译及后端校验逐项比对规范定义、SHA-256、link 分类、特殊点、Euler 数和完整起点数组。后端按所有根的商点检查重复，不截断数组。
- 本地连接管理器测试覆盖以上三类棋盘的创建、加入与重连消息，固定棋盘定义、哈希与根数组保持一致；另有现有 ASGI WebSocket 测试。该测试为进程内双端模拟，不等于真实浏览器或远程服务器验收。
- Python `TopologyMatch` 是不完整的对局参考：对起点数组及非流形/内部非六价特殊点显式报不支持，不能当作 Web 完整规则；Python 编译器和房间协议仍支持并保留这些定义。
- 验证：`C:/Users/zcz/anaconda3/python.exe -m pytest -q "core algorithm/test_board_topology.py" "core algorithm/test_topology_cross_language_contract.py" "core algorithm/test_topology_round2_cross_language.py" web/tests/test_topology_settings.py`：31 passed；`... -m pytest -q web/tests/test_topology_server_integration.py web/tests/test_topology_websocket_protocol.py`：9 passed。后者需要本地回环 socket，在允许的执行环境通过；默认受限环境创建 asyncio socketpair 时会卡住，已停止当次进程。
