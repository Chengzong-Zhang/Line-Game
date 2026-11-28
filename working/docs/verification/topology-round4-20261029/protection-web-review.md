# 双人三角先手保护：独立回归

2026-10-29；本地 Web 源码和 Node 验证，不代表设备、部署或线上验收。

新局 `duel-first-unprotected-v1` 只豁免实际先手的起点保护；两种先手颜色、默认/自定义起点、双人六边形与三人局的边界均有反例。旧引擎和缺字段存档/棋谱恢复为 `symmetric-v1`；旧规则序列化不增加字段，保护旧棋谱哈希。新旧规则各自 replayBatch、实际落子和棋谱重放已覆盖。

真正的 `AIWorker.js` 在 Node 的 Worker surface 下针对相同局面分别执行两种规则，检验回复中的合法动作、保护版本及错误版本的延迟回复拒绝。终局 PASS 的 Worker 检查包含现代规则的隔离副本、回退路径、v2/v3 与多人 3–6 人；这些不是浏览器线程性能或棋力评估。

本地撤回覆盖 30 个规则/形状/玩家数组合，并将一个真实旧格式（无保护字段、WHITE 先手）会话加载、重放、撤回和再保存，核对完整状态。联机恢复将缺字段明确归一到旧规则。新规则的普通双人三角完整 AI 对局明确不送入只接受旧规则的训练贡献入口。

```text
node web/web前端/tests/verify-start-protection-rule.mjs
node web/web前端/tests/verify-start-protection-worker.mjs
node web/web前端/tests/verify-local-undo.mjs
node web/web前端/tests/verify-local-game-session.mjs
node web/web前端/tests/verify-online-recovery.mjs
node web/web前端/tests/verify-local-ai-session.mjs
node web/web前端/tests/verify-territory-worker.mjs
node web/web前端/tests/verify-territory-pool.mjs
node web/web前端/tests/verify-replay-codec.mjs
node web/web前端/tests/verify-ai-search-15.mjs
node web/web前端/tests/verify-worker-terminal-winning-pass.mjs
node web/web前端/tests/verify-tutorial-session.mjs
```

上述各项通过。Hard Worker 打包与最终实际浏览器、后端联机验证另由集成结果记载。
