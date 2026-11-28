# 拓扑棋盘最终验证记录

日期：2026-10-27（Asia/Shanghai）
现场：`C:/coding/py/line game`，`codex/project-layout-20261026`，`44ee333171a69c22e43b2d02edf0daaab59326bc`

该工作树在本轮开始前已经很脏。本记录只说明此现场集成上的验证结果；它不把未提交源码、Node/mock、同步 Python、Chrome、真实联机和微信设备混成同一层结论。

## 可确认通过

| 证据层 | 结果 | 范围 |
| --- | --- | --- |
| Web 核心与 Node 集成 | 通过 | **19** 个 topology 检查覆盖定义/哈希、任意接缝、凹盘、路径终止、多路径、四种主要曲面、离散领地、编辑器、随机、状态/持久化、AI、控制器/渲染、应用入口、房间协议、教程、指南和 Worker 隔离。 |
| 旧功能回归 | 通过 | **11** 项受影响旧回归：board shapes、起点、会话、棋谱、悔棋、AI 控制、territory-v2/v3/v3-renderer、联机恢复和 online start/undo，均退出码 0。 |
| 浏览器实际操作 | 部分通过 | Torus、Cylinder、Möbius、Klein 均有基本开局/点选或盘外拒绝证据；Klein 已有 PASS 终局、悔棋和刷新恢复；双浏览器 Torus 已有建房/加入/canonical 落子/刷新重连。随机棋盘已走固定 seed 生成、开局、实际落子和导出；自定义凹盘已完成编辑、编译和开局，但合法候选点击仍需坐标复核。此层不等于每种曲面的完整终局/复盘或完整联机验收。 |
| Python 跨语言合同 | 通过（限定范围） | 最终组合套件 **30 passed**：规范定义/哈希、商点顺序、邻接、真实边界、欧拉示性数、可定向性、默认起点、离散领地、`seamPathWitness` 和恢复。它不独立镜像攻击、切断或三点限制。 |
| 服务端层 | 通过（限定范围） | settings/同步层包含在上述 30 项；正常本机回环记录中的异步集成与 ASGI WebSocket 合约为 `8 passed`。本受限运行时的最终复跑未在 60 秒内结束并已停止，故该记录不能替代真实双浏览器证据。 |
| 文档与教学 | 通过 | topology 双语教学、topology guide、四篇实现指南检查和指南同步检查通过。 |

## 实际运行的命令

```powershell
# Node：逐项以 --unhandled-rejections=strict 执行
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
node --unhandled-rejections=strict web/web前端/tests/verify-topology-controller-render-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-entry-contract-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-app-lifecycle-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-app-persistence-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-online-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-online-app-entry-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-tutorial-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-guide-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-worker-isolation-v1.mjs

# 受影响的旧功能及指南
node --unhandled-rejections=strict web/web前端/tests/verify-board-shapes.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-starting-points.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-local-game-session.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-replay-codec.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-local-undo.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-ai-control-flow.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-territory-v2.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-territory-v3.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-online-recovery.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-online-start-undo.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-territory-v3-renderer.mjs
node web/tools/sync-implementation-guides.mjs --check
node --unhandled-rejections=strict web/web前端/tests/verify-guide-content.mjs

# Python 与语法
C:\Users\zcz\anaconda3\python.exe -m pytest "core algorithm\test_board_topology.py" "core algorithm\test_topology_product_entry.py" "core algorithm\test_topology_cross_language_contract.py" "web\tests\test_topology_settings.py" -q
C:\Users\zcz\anaconda3\python.exe -m py_compile "core algorithm\board_topology.py" "web\web后端\board_validation.py" "web\web后端\server.py"
C:\Users\zcz\anaconda3\python.exe -m pytest "web\tests\test_topology_server_integration.py" "web\tests\test_topology_websocket_protocol.py" -q
```

本轮最终 Python 组合命令结果为 **30 passed**（3 条第三方弃用警告），`py_compile` 退出码 0。正常本机回环环境曾独立运行异步服务端集成与 ASGI WebSocket 合约为 **8 passed**（4 条 FastAPI 弃用警告）；当前受限运行时重跑超过 60 秒未结束，已主动停止。收尾的 **24** 个目标 JS `node --check`、目标 tracked diff 的 `git diff --check` 和 **54** 个 topology-owned 文件的尾随空白检查均通过。

## 未宣称通过

- Chrome 尚未完成 Cylinder/Möbius 的完整终局、导出和恢复，也没有四种主要曲面各自完整的悔棋、导入和复盘证据。自定义凹盘的完整终局→复盘/导出→恢复→悔棋仍待；随机生成、开局、实际落子和导出已完成，但同一文件的导入/恢复因文件选择器未返回而未验。
- 双浏览器 Torus 已完成基础建房、加入、canonical 落子和刷新重连；尚未验联机悔棋同意/拒绝、完整终局/复盘和长断线。受限运行时的 loopback 限制也不替代两台浏览器网络验收。
- Python 合同层不独立重导出 Web 的全部 simple-rays、攻击/切断和三点限制语义。
- 微信小游戏候选尚未同步拓扑代码；未构建、未在开发者工具运行、未在真机验收，也没有上传或发布。

## 外部动作

未执行提交、推送、部署、上传、体验版、审核或公开发布。

继续工作的精确入口见 [执行状态](EXECUTION-STATUS.md) 和 [微信平台审计](PLATFORM-AUDIT.md)。
