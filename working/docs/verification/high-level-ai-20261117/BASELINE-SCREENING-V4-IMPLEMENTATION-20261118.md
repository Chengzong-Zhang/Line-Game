# 产品保护规则 arena v4：实现范围与待验项

状态：v4 源码及短回归已完成，尚未创建正式 job 或启动 v4 实际筛选。`lifeline-baseline-arena-v4-protection` 要求在与旧版相同的 g11/triangle/territory-v3/classic 设置中显式指定 `duel-first-unprotected-v1`；缺失、无效值或在旧 schema 插入该新字段均拒绝。旧 v1/v2/v3 路由仍使用原有裸引擎默认的 symmetric-v1，不改写冻结对照的原始证据。

runner 将 v4 所选设置局部传入原生开局构建、每个新局以及检查点恢复；开局完整 state/history 保持已有 proof。v4 与 v2/v3 一样绑定静态及字面动态 import、模型 manifest 和权重。独立 verifier 对 v4 的规则字段、开局 proof、实际 Worker request/READY/RESULT 做显式校验，并保留原生重放、身份、模型加载、比分和失败语义检查。代码改动意味着旧 job 不能在新版 runner 身份下恢复；旧 20 局仅用原冻结源码或此前已保存的独立核验收据复核。

新增 `node web/tools/verify-ai-baseline-v4-protection-20261118.mjs` 计划核对 `GameController._createEngine` 的双人 g11 triangle 默认与 v4 显式设置一致，检查保护区反例、两条前缀、赛程 seat、保存/恢复、错误配置及重封口伪造保护规则拒绝，同时比较 v4 draft 与 v1 schedule/profile/预算相同。`node web/tools/verify-ai-baseline-scheduled-supervisor-20261118.mjs --v4 --real-neural` 计划在短上限内使用真实 DQN/Minimax2，核查 Worker 内规则字段、进程身份后强杀、恢复、前缀与截止保留；这只是截断恢复 fixture，不是正式筛选。

本次串行短回归：`node web/tools/verify-ai-baseline-v4-protection-20261118.mjs` 退出 0（3.34 秒），旧 v3 `verify-ai-baseline-openings-20261118.mjs` 退出 0（5.33 秒），旧 v1 `verify-ai-baseline-arena-20261117.mjs` 退出 0（7.31 秒），旧 v2 `verify-ai-neural-arena-20261117-v2.mjs` 退出 0（3.47 秒）。`node web/tools/verify-ai-baseline-scheduled-supervisor-20261118.mjs --v4 --real-neural` 退出 0（8.88 秒），真实 DQN/Minimax2 的 Worker 请求、READY、RESULT 与 proof 明确携带 duel；确定进程身份后强杀，2 次 attempt 恢复并保留开局、动作和截止。两局各四个 Worker 动作均按测试上限截断。独立 verifier 对该 checkpoint 重放退出 0（1.15 秒），checkpoint SHA-256 `325e42f637bcd4b28cec58c9c9cdc787314a05d008603fbe9c2171ac2cfed0ac`。原始运行收据保留在忽略目录 `working/tmp/high-level-ai-20261117/arena/scheduled-real-kill-JLMqqL/`。独立审查者仍需检查最终源码和证据。正式筛选需要新配置、source identity、绝对截止和独立 run root；这些均未创建或授权启动。最终配置 `web/tools/configs/baseline-screening-20261118-v2-duel.json` SHA-256 `a6416c26588f8f934d07a5b8f2ddad6aeca09828e8b81d4d3d3374e2a78f721b`，与 v1 profiles/openings/schedule/budget 一致；它是产品规则候选，不可与旧 symmetric-v1 小样本合并解释。


## 本次源码 SHA-256

- runner：`9d918fd909bb1a898daeb31dd6167ae6e229915ab9f66b59b265eae91c5a998e`
- 独立 verifier：`2c245e3e87b2c9cb9c84da61a81818316b215c63049c14af41308f259781ac62`
- supervisor fixture：`12c4080c87b43e78375d16d8dee714ba65320453f28777b9911dd1aa889c1dbd`
- v4 规则 fixture：`cd519f9d2ec35ed1a285671d05ebb0265e7103686ff057895cdc0c9a15b4720f`
