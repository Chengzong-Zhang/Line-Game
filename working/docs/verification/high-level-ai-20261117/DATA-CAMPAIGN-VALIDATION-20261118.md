# 合格教师采样 campaign：有界回归与下一步 pilot 草案

日期：2026-11-18。测试为临时 fixture，不是产品数据生成、模型训练、强度评估或八小时任务。总控报告命令 `node web/tools/verify-defensive-data-campaign-v1.mjs` 返回 **PASS，退出码 0**。整条命令的实际墙钟没有单独计时：工具第一次等待 10.0046475 秒后返回 session，不能把该等待时间当作总时长。14 份 worker 退出收据中，从最早 worker 启动到最后 worker 退出跨度为 **46.264 秒**；这不是 suite 的完整墙钟。

详细的作业文件 hash、输入/计划 hash、supervisor identity 与封签复核、逐 attempt 退出码/时刻/PID、campaign checkpoint/逐单元收据及完整来源哈希见同目录 [机器可读记录](DATA-CAMPAIGN-VALIDATION-20261118.json)。9 个 fixture job 的 supervisor identity 与当前源码重新计算值一致，所有存在的 supervisor/campaign checkpoint 封签均一致。测试代码对 14 份实际存在的 worker 退出收据检查 host、guardian、worker PID；测试时均已退出。此观察只涵盖本次 Windows fixture，不能推广为任意故障下没有孤儿。

## 测试结果及界限

- `complete-after-miss` 的已提交次序是 `QUALIFIED → NO_LABEL(NODE_BUDGET) → QUALIFIED`，最终得到 1 个 train、1 个 validation，证明这一小样例中间的预算不足没有阻塞后续输入。第一条成功 shard 收据在故意杀死 worker 前已写入；恢复后采用同一收据，attempt 仍为 1，未重新生成该标签。该原样本当时 SHA-256 为 `371af42547758fb075624908f1f558e244d331e60f54c7a034c3ae4d06f47452`；后续测试**故意篡改了这个 shard 文件**并使最终 supervisor 状态变为 `FATAL`，因此该 fixture 目录不是可供后续训练使用的数据集。不要把最终 `FATAL` 误记为前面的正常恢复失败。
- `clean-control` 与故障恢复案例使用同样输入，测试逐条比较源状态 hash、动作向量/特征和去除 elapsed 的稳定搜索收据；两者的目录身份和原样本文件 hash 可因身份/耗时不同而不同。新封装数据集通过 `loadDefensiveDataset` 完整验证；这只是小样例，不能替代 B 消费真实数据时的逐样本复核。
- `manifest-progress-gap` 首次 worker 被杀、第二次恢复后完成，原 sample hash 保持，producer 合法恢复将 progress 从 RUNNING 补为 COMPLETE。**该 fixture 在 producer 已完成后主动构造等价的 manifest 已写、progress 仍 RUNNING 的文件状态，再硬杀 campaign worker**；它不是在真实 producer 两次原子写入的精确瞬间截获并硬杀。`missing-committed-manifest` 故意删除已完成 producer manifest 后拒绝并返回 `FATAL`。
- `partial` 的计划耗尽后为 `STOPPED/75` 与 `PLAN_EXHAUSTED_PARTIAL`，只完成 train 时不发布 completed dataset；恢复调用保持同一 checkpoint。`verification-unknown` 的两个输入均为 `VERIFY_BUDGET_UNKNOWN`，不是坏数据也未被写成标签。对象键顺序重排的重复 split、迟于 plan 的 supervisor 截止和篡改已记录样本均被拒绝。
- PAUSE 与 STOP 是**工作开始前设置 marker**：PAUSE 后显式 resume，原绝对 deadline 不延长；STOP 时 attempt 为 0。deadline 负例只检查 supervisor 的绝对截止比 plan 晚 1 毫秒会被拒绝；**没有演练真实时间耗尽时正在搜索的中断**。本组也没有真实用户登录恢复、系统重启、活动中 PAUSE/STOP、所有写入边界及高负载的完整可靠性验证。
- fixture 为 `--test-only` 的小盘和混合 v2/v3，不属于 B 产品输入域；其中 g11 只是 200 节点 no-label 边界。输入去重对 JSON 对象键排序、保持数组顺序，不能证明数组顺序不同但规则等价的状态不会跨 split。

本次验证字节 SHA-256：

```text
a7d0a3441893e887fe8f754d0e59139ff00fefd543722f27730022ef3ace15e7  web/tools/defensive-data-campaign-v1.mjs
b7da421162e8984862548d422099431cc0d79433fe53f2bcc6f3fcbd8e39209a  web/tools/verify-defensive-data-campaign-v1.mjs
97a7c8f5ed82002135e32ee152c48459d6a401be8ba707e8d8eb638431b33e4b  web/tools/defensive-training-data-v1.mjs
c86e350ab406bf6f759e1b15f8fed398dbe31de8d58791556ede0e8f430d1b16  web/web前端/DefensiveTrainingTeacher.js
b786735c9b8e4d87900116fe17f75f18b8e946c3aaaa0233576b9e2ae65452b6  web/tools/supervise-three-player-job.mjs
178fa0869b13cb94f8c24cf7e4d045cd8e0a723af0d71a5c0bc24c626584d72b  web/tools/train-defensive-policy-v1.mjs
22d5070a7a106772768a5ea8ee231563f7b1d8b5206094d1d3ef93e9d3a3dd82  web/tools/windows-job-guardian-20261117.ps1
```

## 下一轮真实 g11 成本 pilot：候选输入方案

这是**建议，不是已冻结计划，也没有构造输入或启动任务**。只读来源为 `working/tmp/high-level-ai-20261117/arena/screening-v2-duel-M1UPbq/checkpoint.json`（SHA-256 `4515c01a39662ff84378fba1df526bd5d7ac51e2c4e66c792815a1275cce9e2e`）；其 `native-replay-verification.json`（SHA-256 `eab8ec89f2ab40a078230cd5061046fdeccb2ef666afc144bcdbec16d880154e`）记载原生回放 PASS。来源有 20 盘、420 条已接受行动；棋谱产品规则为双人 g11 三角盘、territory-v3、classic、`duel-first-unprotected-v1`。这不代表下面八个候选已被单独提取或完成合法性复核。

每盘从其保存的完整 `opening.state` 出发，再按已记录的前 N 个 accepted action 原生重放；N **不含** opening 的两步。下表 state hash 是第 N 步的已记录 `after`，且只读检查其等于第 N+1 步 `before`；后续必须重新验证每步 actor、合法性、完整 history/逻辑边/根/规则、非终局及该 hash，不能只复制占点。每个换座配对放同一 split，以减少同一配对跨 split 的泄漏；预先固定的其他候选不足以保证分布独立。

| split | 棋谱 ID | N | 下一个记录 actor | 记录的完整状态 hash |
| --- | --- | ---: | --- | --- |
| train | `opening-a-black-3-white-5` | 2 | BLACK | `85277358ad2a49487555712a2dc2374b9f67c9f03a87ace921e0b9fb9feb174f` |
| train | `opening-a-black-5-white-3` | 5 | WHITE | `519bac02744b0d5f5fc22727bac412a8321b5e43ecc7cfd2508f63c2949f3ee0` |
| train | `opening-b-black-0-white-5` | 3 | WHITE | `8f7142f4c3a4d5be0a5128eacc8c761a4466c70f5643aa152497f1e4c64ce58c` |
| train | `opening-b-black-5-white-0` | 6 | BLACK | `8c9b16feb2868d99c3716687f09c035a638e1ab843bad4becefc4b2e8124100b` |
| validation | `opening-a-black-4-white-5` | 7 | WHITE | `a62bb3f891882eab6012a9d88029548e0c5a1cd94dab8111c48446d49f3d8bc4` |
| validation | `opening-a-black-5-white-4` | 6 | BLACK | `f18da16154ab64906e182a029768f9844647d071bd2ef4f5fe2d4285ab417c15` |
| validation | `opening-b-black-3-white-5` | 11 | WHITE | `74b86b1a842e7776dc8ca42df77be3bccc5ac6adc47cb613d9d6cd6e7e911fd9` |
| validation | `opening-b-black-5-white-3` | 20 | BLACK | `095d8eed7e77612a5a8231931531681620557c38419cd7ab991825b46137eecf` |

建议预设 4 train、4 validation 的 pilot 目标，使这 8 个候选按计划各有机会被尝试；只读元信息显示每个 N 都小于对应棋谱的行动数。实际提取后若发现完整状态重复、source drift、哈希不符或规则/历史异常，停止并保留证据，不临时改 split 或静默替换。此前已完成的 `train-left-root` 保留原样，不将它当新任务重算；campaign 当前没有跨旧 run 验证导入，因此此表也不宣称复用了旧样本。

可供讨论的初始单输入预算是沿用真实产品入口校准的 **30 秒/1,000,000 搜索节点、45 秒/1,000,000 验证节点**，不改教师深度/逐席实际行动契约；8 个输入按搜索与 producer 验证的上限粗算至多约 10 分钟，再为初始化、证据写入、恢复与波动预留 5 分钟，建议数据 pilot 外层绝对截止约 **15 分钟**，作为需经本机实测修订的上限而不是耗时预测。一个复杂状态可能占满预算，失败要记录为未知并继续；不保证任何 quota 达成。此前相同产品规则的两个开局是 1 成功、1 在 30 秒失败；旧四状态 5 秒/20 万节点均未完成且规则配置不同，均不足以估计这 8 个状态的产率。

数据 pilot 不含 B 准备、B 训练或棋力评估。若 pilot 最终有可用快照，B 的完整逐样本原生复核、编码准备和拟合必须单独计时并纳入后续整体 8 小时预算；若 split quota 不达标，则无 completed dataset、无拟合。正式八小时计划仍需根据 pilot 的尝试数、成功数、原因、各阶段墙钟和来源分布另行冻结；此文没有授权或启动该运行。
