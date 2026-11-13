# 历史棋谱连接语义适配独立复核

修复作者为 async_recovery，独立复核者为 replay_performance。本次复核覆盖 `ReplayCompatibility`、普通棋谱严格验证分派、Controller 候选与 batch transaction、Web 导入/复盘/退出、AI 分析适用性和微信原生导入防误重放。

## 结果

功能链复核通过。独立运行了 29 步同 schema 最小反例与服务器匿名原样 `server-protocol-1` 的 77 步棋谱，覆盖以下内容。

- 未声明连接语义的既有文件先执行现代严格验证。只有限定的状态/效果承诺不匹配，且匹配受支持的旧构建、规则、人数及棋盘配置时，才尝试旧语义。旧验证仍核对初态、每步行动方/合法性、pre/post 状态承诺、effects、事件哈希链、最终状态、终局摘要及完整文档 SHA-256。缺失文档哈希被拒绝。
- 显式声明已知 `actor-only-crawl-v1` 的文件按该声明执行完整验证。显式声明现代连接语义的旧状态文件被拒绝，经过重新计算公开文档哈希后仍被拒绝。未声明版本且现代验证成功的简单棋谱返回现代语义。
- 适配器仅屏蔽攻击后新增的其他玩家重新爬行连线，保留行动方已有方法。Controller 隔离候选与 `replayBatch` transaction 均安装相同语义。29/77 步随机游标的完整状态 SHA-256 均与原事件承诺一致。
- 缓存身份包含文档、设置、完整动作前缀和连接语义。独立使用同一文档 key 切换现代/历史语义，确认旧检查点没有混用。对非只读本地回放调用历史语义会失败并保留原状态。
- 实际 `App.handleImportReplay`、打开旧谱、跳到末尾、退出、再次打开同谱、再次退出、转入当前本局复盘均通过。两次退出后恢复原对局完整状态，当前局引擎采用现代语义。已导入旧文档的兼容信息用于再次打开该文档。
- 历史只读引擎运行 `runAiComparison` 时返回中英文适用性提示。独立 Worker 构造计数为 0。
- 实际 `handleWorkerMessage(IMPORT_REPLAY)` 对需要旧连接语义的普通棋谱返回 `REPLAY_LEGACY_CONNECTION_WEB_ONLY`。该检查发生在后续现代引擎恢复前。中文与英文错误文案均提示使用 Web 只读复盘。
- 历史源文档及承诺保留。新导出文档明确标记现代连接语义。

## 回归与闭包修复

新增静态兼容 helper 使原 data-URL Controller 测试缺少依赖映射。独立复核发现后，作者交接以下测试闭包修复。

- `verify-online-action-coordinator.mjs` 映射实际 `ReplayCompatibility.js`，原断言通过。
- `verify-online-recovery.mjs` 映射实际 helper，原断言通过，包括 8 步原子恢复、一次领土更新、一次渲染提交与失败保留引擎。
- `verify-territory-v2.mjs` 映射实际 helper，以及此前遗漏的 `RootModeSearch` 隔离模块和 `RootTacticalOverlay`。原测试继续运行到末尾的引擎替换断言。
- `verify-territory-v3.mjs` 使用直接 GameEngine，原断言通过。

`verify-territory-v2` 最后的 `invalidate` 次数断言当时为实际 2、预期 1。已核对 `ba666b1b` 的 `_replaceEngine` 同样重复调用两次，该基线缺陷已交主控去重。测试断言保留 1。此项待主控补丁后的最终重跑。

## 复测入口

```powershell
node --unhandled-rejections=strict web/web前端/tests/verify-legacy-replay-compatibility-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-native-replay-import-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-online-action-coordinator.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-online-recovery.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-territory-v2.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-territory-v3.mjs
```

两条棋谱适配回归及三个已通过的旧闭包回归均已实际运行。原样 77 步生产处理器独立探针在被忽略的 `working/tmp/player-feedback-20261112/legacy-review/`，原始棋谱保留在既有私有样本目录。独立探针使用真实规则、Controller 和 App 处理器，Vue 生命周期与绘制使用替身。浏览器与原生宿主的验收由主控最终整合。
