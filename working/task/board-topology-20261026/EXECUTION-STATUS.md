# 拓扑棋盘执行状态

更新时间：2026-10-27（Asia/Shanghai）。状态文件由本实施主协调者维护；它严格区分源码／自动化、真实浏览器、真实双客户端和微信设备证据。

## 来源与保护范围

- 使用中的工作树：C:/coding/py/line game
- 分支：codex/project-layout-20261026
- 当前 HEAD：44ee333171a69c22e43b2d02edf0daaab59326bc
- 远程：origin https://github.com/Chengzong-Zhang/Line-Game.git
- 工作树在开工时已包含大量其他任务的已修改和未跟踪文件。拓扑实现及验证均在该现场集成，未整体暂存、重置、清理或把新建干净工作树误作基线。
- 本轮没有创建提交、推送、部署、服务器变更、上传或发布。

## Web 联合发布同步（进行中，2026-10-27）

- 用户已授权将本轮 Web 候选同步到网页服务器；尚未上传、替换线上文件、重启服务或激活前端。
- 线上只读基线已下载到 `working/tmp/board-topology-web-sync-20261027/live-frontend` 与 `live-server.py`。服务器仍健康；活跃前端树哈希为 `c26081d880132138fe37107ed4bba335ce686b45b17a3930c2c9d6698e68dc7f`，后端基线 SHA-256 为 `23093b46f0dbf4178eb4f12fbecae892af92c90090496518a0b9cab64fad514d`。
- 隔离候选位于 `working/tmp/board-topology-web-sync-20261027/candidate-frontend` 与 `candidate-server.py`。它必须保持线上已有 15 人、StartProtection、调色板、恢复与跨平台房间能力，不允许用主脏工作区或旧工作树整目录覆盖。
- 本次发布范围已扩展为 Web 的 topology + multi-start + diamond/recovery 联合候选。拓扑棋盘只支持 classic/root-v1；任何 `surface-v1`/`boardDefinition` 与非 classic `root-v2` 组合必须在 UI、客户端同步和服务端均显式拒绝，不能降级为单根。微信适配单列验证，不随本次网页服务器同步而上传或声称真机完成。
- 发布前仍需完成：语义合并、独立闭包审计、候选 Node/Python/服务端隔离验证、hash-bound archive、远端 prepare、受控后端替换与健康检查、原子前端激活、HTTPS 哈希复核及紧凑收据。若任一步失败，保留线上基线并使用可回滚目录恢复。

## 已冻结契约

- 定义／协议：`board-topology-v1`，新规则：`surface-v1`，状态格式：`lifeline-topology-state`。
- 任意边界单位小边只能一对一配对；端点映射和面侧共同决定可逆方向运输。自粘、重复、退化和非流形输入显式拒绝。
- 正式领地使用规范样本上的离散分量：己方样本恒计入，只有不含敌方且不接触真实边界的分量加分。显示切口和几何面积不决定分数。
- 历史、逻辑路径、`boardHash`、起点、行动方、PASS／认输和终局都进入新格式；旧 v1/v2/v3 坐标棋局继续走原有分支。

## P0–P5 状态

| 阶段 | 状态 | 已确认结论 |
| --- | --- | --- |
| P0 | verified | 规则、格式、资源界限、手算 fixtures 和拒绝契约已冻结并独立复验。 |
| P1 | integrated; browser-partial | 定义、凹盘、路径、离散计分、控制器／渲染、存档和回放的 Web 入口及 Node 回归通过。Chrome 已完成自定义凹边界录入、撤销、闭合、编译和开局，盘外点击被拒绝；完整终局→复盘/导出→恢复→悔棋仍待。 |
| P2 | integrated; browser-partial | 带种子的确定性随机棋盘、约束、应用入口和状态格式通过。Chrome 已验固定 seed 生成、开局、实际落子和棋谱导出；导入/复盘闭环仍以实际文件选择证据为准。 |
| P3 | integrated; browser-partial | 任意单位边配对、商点／真实边界、跨缝方向、有限路径、多路径和状态恢复通过；Chrome 已验 Cylinder、Möbius 的开局、合法规范点和盘外拒绝，完整终局、导出及恢复待验。 |
| P4 | integrated; browser-partial | Torus／Klein 预设、闭曲面领地、切口投影、状态和教学代码通过；Chrome 已验 Klein 两次 PASS 终局、局部悔棋与刷新恢复，不能推广为四曲面均完成完整局/复盘。 |
| P5 | partial | 通用 AI、请求身份、房间定义/哈希协商、同步、有限 Python 对照和双语教学／指南通过；真实双浏览器 Torus 已验建房、加入、canonical 落子和刷新重连，联机悔棋投票、完整终局/复盘、长断线和微信仍未完成。 |

## 当前自动化证据

- **19** 个拓扑 Node 检查在最终源码状态通过：定义/哈希、任意接缝、凹盘、路径终止、多路径、圆柱/莫比乌斯/环面/克莱因瓶、离散领地、编辑器、随机、状态/持久化、AI、控制器/渲染、入口、应用生命周期/持久化、房间协议/入口、教程、指南及 Worker 隔离。
- `verify-topology-worker-isolation-v1.mjs` 额外确认：提示使用 canonical `vertexId`，过期 `boardHash`/revision 结果被拒绝；拓扑局取消旧矩阵领土 Worker 后同步计算精确规范领地。这不表示已有独立 topology TerritoryWorker。
- **11** 项受影响旧 Node 回归通过：board shapes、起点、会话、棋谱、悔棋、AI 控制、territory-v2/v3/v3-renderer、联机恢复和 online start/undo。
- `sync-implementation-guides.mjs --check`、`verify-guide-content.mjs`、更新后的 CSS 缩放 topology 指针回归及 `py_compile` 通过。
- `C:/Users/zcz/anaconda3/python.exe -m pytest` 对 topology Python、产品入口、跨语言合同和 settings 合计为 **30 passed**（仅 3 条第三方弃用警告）；覆盖编译/哈希、默认起点、离散领地、`seamPathWitness` 和恢复，但不独立镜像攻击、切断或三点限制。
- 正常本机回环运行的异步服务端/ASGI WebSocket 合约记录为 **8 passed**（仅 FastAPI `on_event` 弃用警告）。本受限运行时的最终复跑在 60 秒后未结束并已停止，所以它只保留为有界的本机合约证据，不代替浏览器双客户端验收。

## 未完成环境和明确边界

- Torus 的拓扑设置、开局、合法落子、盘外拒绝和刷新恢复已实测；Cylinder、Möbius 均已实测开局、合法规范点和盘外拒绝；Klein 已实测两次 PASS 终局（蓝方胜，`4:1`）、悔棋与刷新恢复。
- 随机棋盘已实测固定 seed `topology-random-e2e-20261027` 的生成（hash `6a590582…c64e46a`）、开局、实际落子和 `lifeline-topology-replay.json` 导出；文件选择器在导入时未返回，故导入/恢复未验。
- 自定义编辑器已实测 L 形凹边界录入、撤销、闭合、编译、hash 显示和开局，盘外/未命中点击被拒绝。自动化请求的合法候选坐标均显示拒绝，但该接口未保证坐标参数真的生效，故不能判为产品命中缺陷，也未把“自定义局真实落子”或完整闭环写成通过。CSS 缩放指针 Node 回归已逐个验证初始合法规范点的命中与落子。
- 真实双浏览器 Torus 已走房主建房、访客加入、双方 canonical 顶点落子及访客刷新重连后继续同步。尚未验联机悔棋投票、完整终局/复盘或长断线，也未将客户端事件转发层说成完整服务端规则裁决或防作弊。
- 微信小游戏独立工作树仍是大量未跟踪／修改的旧 `territory-v3` 输入，尚未包含拓扑定义、状态、Worker 或 Canvas 图册路径；未改写它、未构建、未打开开发者工具、未做真机验收。
- Python 的跨语言测试验证编译、哈希、默认起点、离散领地和 Web 生成路径的结构导入／篡改拒绝；它不宣称独立重导出完整 simple-rays、攻击／切断或三点限制语义。

## 收口入口

- [最终验证记录](FINAL-VERIFICATION.md)
- [实施检查清单](todo.md)
- [独立验证历史与复验更新](INDEPENDENT-VERIFICATION.md)
- [微信平台审计](PLATFORM-AUDIT.md)
