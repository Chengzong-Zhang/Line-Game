# F01/F02 异步恢复与启动测量

基线为 `ba666b1b`，本次修改位于 `codex/player-feedback-20261112`。玩家原始故障棋谱和失败设备尚未取得。本轮使用真实生产调用链与可控 Worker 边界构造确定性反例。

## 修复与失败证据

| 场景 | 修复前运行 | 根因与修改 | 修复后验收 |
| --- | --- | --- | --- |
| 提示/复盘分析 Worker 静默 | `verify-worker-session-recovery-20261112.mjs` 退出 1，`OneShotHintWorker: a silent worker must have a finite watchdog` | `HintWorkerSession.js` 原先只有结果/异常/取消路径，缺 watchdog 和消息解码错误路径。增加默认 15 秒超时和 `onmessageerror`，走既有 error/finish 回调。单次领土 session 同补默认 60 秒超时，池增加解码失败路径 | 静默超时、解码失败、晚回调隔离、一次性 error/finish、后续请求成功、取消清理和实时池解码失败均通过 |
| 动态根 AI 在已有合法候选时仍超时暂停 | 在 `verify-local-ai-session.mjs` 加真实 AIWorker 发布器、生产 OnlineApp、GameController 的回归后退出 1，`root-v2 must retain the actual Worker's legal progress candidate at the deadline`，revision 实际 0、预期 1 | `AIWorker.js` 的 READY/RESULT 已携带 `rootStateIdentity`，PROGRESS 遗漏，严格请求检查因此拒收。补齐该字段，保留原有身份拒收规则 | 模拟最终 RESULT 丢失后，已有合法 PROGRESS 在原 3300ms 看门狗到期时通过控制器落子，revision +1，棋局继续，旧 Worker 终止 |
| 复用领土 Worker 被旧超时回调取消 | topology agent 独立红例在 BLACK 已完成、同 slot 执行 WHITE 时触发旧 timer，active 实际 null、预期仍为当前请求 | `TerritoryWorkerPool.js` 的 timer 原先只捕获 slot。现同时捕获该次 job 对象，仅 job 身份仍相同时处理超时 | stale-watchdog 回归、正常超时/错误/取消/复用与精确结果 51 子集全部通过 |
| 领土进度回调异常后队列停滞 | size1 的进度回调抛错后，下一席发送消息数为 1，预期 2 | `_receive` 用 finally 继续同一 active epoch 的调度，回调替换请求时由新请求独立调度，`_pump` 循环也检查 active 身份。最终结果回调的 finish 同样以 finally 保证 | 回调异常和回调替换新 epoch 两例通过，错误后下一席仍能完成，旧 finally 无新请求副作用 |
| 普通落子异常后部分状态残留 | `verify-classic-move-atomicity-feedback.mjs` 首例失败，`_addNode` 已改变 grid/edge，异常后仍残留而历史/revision 未推进 | `GameEngine.playMove` 复用原有 grid/edge 回滚副本，保存受影响标量、根引用及领土对象头，失败时撤销本次新增历史 hash 并恢复原生完整状态。成功路径未增加完整历史/领土数组复制 | 真实控制器入口 19 例通过，含 root-v1/v2、四故障阶段、前置 PASS、延迟计分和自然终局同步计分，移除故障后原动作可重试 |
| 已提交落子因同步绘制错误漏发保存/调度 | topology agent 的实际控制器红例中 revision 已 +1，`renderer.render` 抛错使 stateChangeListener 未收到提交状态 | `_syncSnapshot` 隔离同步绘制错误、使失败 fingerprint 失效，继续发布提交状态与领土调度。原动作返回 success，错误绑定当前 engine/revision，稳定报告 `BOARD_RENDER_FAILED` 并保留原始 cause | 普通/拓扑严格回归均通过，提交状态发布一次、调度继续、诊断一次上报、下一次正常刷新恢复且不重复落子。没有自动重绘重试循环 |
| 浏览器拒绝写入后刷新回退、无提示 | 生产 App.setup 的普通/拓扑 × quota/security 四例中，旧成功记录为 1 步，内存已推进 3 步，保存结果 false 被忽略 | `OnlineApp` 保存局部处理写入结果，持续显示失败并仅在失败态提供重试，重试沿既有完整前缀保存入口 | 四例均保留旧成功记录与完整内存动作，失败重试无状态副作用，写入恢复后完整保存，全新 App 恢复精确一致。详见 `save-recovery.md` |
| 拓扑落子异常后路径残留 | `verify-topology-move-atomicity-feedback.mjs` 首例失败，sphere 节点和 path 已变，历史/revision 仍旧 | topology agent 用现有完整拓扑快照为 `playMove` 增加异常回滚 | 本子任务独立复跑 4 曲面 × 3 阶段共 12 例通过，完整状态/快照/合法点恢复，原动作可重试 |
| 拓扑拒绝落子解释 | 配合 topology agent 的引擎精确原因回归 | `GameController._applyMove` 的反馈和返回值、权威服务器前置合法性检查均条件透传 `detailReason` | 对旧 `reason` 兼容保留，UI 中英文由复盘/界面 agent 集成 |

新计时器在成功、错误、取消和替换请求时统一清理。每个错误只触发一次 `onError`/`onFinish`，过期计时器和晚结果均无提交副作用。

## 既有控制流核验

基线已包含 AI 15 秒总超时，READY 后 3300ms 决策看门狗、可验证候选回退，以及 engine/revision/history/profile/actor 身份检查。`verify-local-ai-session.mjs`、`verify-local-game-session.mjs`、`verify-ai-control-flow.mjs`、`verify-territory-pool.mjs`、`verify-topology-app-ai-result-v1.mjs`、`verify-topology-worker-isolation-v1.mjs` 实际运行通过。

`verify-territory-worker.mjs` 在本次编辑前已于第 473 行失败，旧测试强制要求 `forceRender: true`。当前 Renderer fingerprint 已包括 `territoryPending` 和 territory 内容。测试现改为调用真实 `Renderer._doRender`，保留真实 fingerprint 分支，核验同 revision 的最终领土改变 fingerprint、到达领土绘制入口、携带精确比分/填色数据，并核验相同最终快照仍去重。更新后完整脚本通过。

小游戏后续 `fbf1e561` 与 `1ccf343f` 的修复均属于原生 host 文件，涉及存储、恢复保护和交互解锁，Web 共享文件没有可直接摘取的补丁。此次 Web 恢复结论以当前调用链为依据。

## 分段计时

固定双人环面标准开局、`surface-v1`、请求深度 3、3000ms 预算。Node v22.22.3，Windows 10.0.26200，AMD Ryzen 9 8945HS，16 个逻辑处理器。完整阶段值存于 `startup-node.json`。

| 条件 | 编译 ms | 序列化 ms | 解码校验 ms | Worker 往返 ms | 结果提交 ms | 实际完成深度 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 小盘，首次 Worker 请求 | 19.35 | 11.30 | 12.05 | 629.43 | 18.04 | 3 |
| 5 小盘，同 Worker 复用 | 4.81 | 7.22 | 6.13 | 403.62 | 8.19 | 3 |
| 15 大盘，首次 Worker 请求 | 38.22 | 34.23 | 44.74 | 3003.51 | 167.23 | 1 |
| 15 大盘，同 Worker 复用 | 27.39 | 24.82 | 28.53 | 3003.23 | 194.60 | 1 |

所有返回动作均经过请求身份校验和真实控制器/规则提交。拓扑通用路线采用未训练搜索，因此没有模型权重初始化阶段。分段探针与实际 Worker 往返分别测量，分段值不作机械求和。大盘在预算内完成深度 1，并丢弃后续未完成迭代。此表保留该搜索深度与提交耗时。

每个条件测一次，首次/复用区分 Worker 生命周期。没有清空浏览器 HTTP 缓存，没有覆盖尾延迟和玩家原始失败局面。

```powershell
node --unhandled-rejections=strict web/web前端/tests/verify-worker-session-recovery-20261112.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-local-ai-session.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-root-action-ai.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-root-ai-deadline.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-hint-worker.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-territory-pool.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-worker-pool-stale-watchdog-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-classic-move-atomicity-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-controller-presentation-failure-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-local-save-failure-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-move-atomicity-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-territory-worker.mjs
node web/web前端/tests/measure-player-feedback-startup-20261112.mjs --budget-ms=3000
```

本地静态验收入口为 `/tests/measure-player-feedback-startup-20261112.html`，根目录指向当前工作树的 `web/web前端`。完成后页面给出 JSON，浏览器全局 `startupMeasurement` 保存同一结果。主控负责实际浏览器运行、截图与公开/小游戏入口的分项验收。

## 修改边界

修改源文件为 `GameEngine.js`、`HintWorkerSession.js`、`TerritoryWorkerSession.js`、`TerritoryWorkerPool.js`、`AIWorker.js` 和 `GameController.js` 的指定局部。`GameController.restoreMatchState` 属于复盘 agent，本子任务以独立回归复核该函数。`OnlineApp.js` 与 `ReplayCodec.js` 由复盘 agent 集成。

普通引擎原子补丁完成时 SHA-256 为 `ef2cba5ab7abad06d895ef0b243249cb1ecfb41c670c27dd0baa914f1707aeb4`。上表启动计时执行早于最后的普通/拓扑原子补丁，保留当时样本，最终候选计时由主控绑定最终源码补测。

源码与小游戏 native override 的构建身份需由主控统一重建和核验。保留冻结快照，实际发布 token 闭包与线上兼容路由另见 `server.md`。
