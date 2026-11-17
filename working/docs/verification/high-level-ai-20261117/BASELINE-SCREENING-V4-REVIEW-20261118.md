# 产品双人保护规则筛选 v4：独立启动前审查

2026-11-18；只读检查最终工作树源码、两版配置、测试源码与短 checkpoint；未运行测试、模型、训练或浏览器。本人核对的源码/配置哈希见下，作者报告的退出码不视为本人重新执行。

## 结论

**当前未发现明确静态阻断，可以冻结当前 v4 源码、配置与单一监督任务并启动有界 pilot。** 此意见针对产品双人保护规则的本地 Worker 筛选；任务启动、进度、截止、实际结果和最终独立重放都须由各自收据表明。此前 symmetric-v1 二十局与本次 duel-v4 各自保留，不能混称同规则结果。

- `v4` 对 `protectionRule` 强制精确为 `duel-first-unprotected-v1`，分别传入原生开局、每个新局以及恢复重放使用的 `engineSettings`；旧 v1/v2/v3 仍使用原 `settings`、保留裸引擎默认的 symmetric-v1。v4 的规则字段经引擎状态序列化，独立 verifier 对开局 proof、Worker 请求与 READY/RESULT 明确检查该字段。
- 逐项比较已冻结配置：相对 v1，只有 schema、description 和 `settings.protectionRule` 变化；5 个模型、Minimax3、两个前缀、20 项换座赛程、5000ms 内部请求、10000ms 响应和 200 动作上限一致。这是有意保持设置的配对筛选，规则不同导致的结果不能直接证明其他单一因素的因果关系。手选开局及每模型四局不足以认定最强或正式产品准入。
- 我读取了真实 DQN/Minimax2 监督强杀恢复短 checkpoint，SHA-256 `325e42f637bcd4b28cec58c9c9cdc787314a05d008603fbe9c2171ac2cfed0ac`，两局各 4 动作、均按小测试上限截断、共 10 单元；两份 opening proof 和 8 个动作的 request/READY/RESULT 均显式为 duel。作者报告该恢复测试及独立 verifier 分别退出 0；我未重复执行。它验证范围是短恢复和身份路径，不是自然终局对比或棋力。
- 作者报告 v4 规则 fixture、旧 v3/v1/v2 回归、真实 Worker 强杀恢复、短 checkpoint 的独立重放均退出 0；具体命令、耗时及旧结果保存在 `BASELINE-SCREENING-V4-IMPLEMENTATION-20261118.md`。静态查看的 v4 fixture 包含 controller 默认规则比较、保护区差异、前缀/座位、恢复和伪造规则拒绝。实际 v4 job 当时尚未创建；冻结时绑定当前源码/配置/模型身份、独立 run root 和固定绝对截止，继续使用已验证监督及中断恢复机制。

## 已核对 SHA-256

| 文件 | SHA-256 |
| --- | --- |
| `web/tools/run-ai-baseline-arena-20261117.mjs` | `9d918fd909bb1a898daeb31dd6167ae6e229915ab9f66b59b265eae91c5a998e` |
| `web/tools/verify-ai-baseline-screening-20261118.mjs` | `2c245e3e87b2c9cb9c84da61a81818316b215c63049c14af41308f259781ac62` |
| `web/tools/verify-ai-baseline-v4-protection-20261118.mjs` | `cd519f9d2ec35ed1a285671d05ebb0265e7103686ff057895cdc0c9a15b4720f` |
| `web/tools/verify-ai-baseline-scheduled-supervisor-20261118.mjs` | `12c4080c87b43e78375d16d8dee714ba65320453f28777b9911dd1aa889c1dbd` |
| `web/tools/configs/baseline-screening-20261118-v2-duel.json` | `a6416c26588f8f934d07a5b8f2ddad6aeca09828e8b81d4d3d3374e2a78f721b` |
