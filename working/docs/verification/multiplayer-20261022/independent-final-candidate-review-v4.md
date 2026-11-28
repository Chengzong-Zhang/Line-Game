# 最终多人候选身份与无损优化复核

2026-10-22。此文追加到 `independent-review-v3.md` 之后，旧证据不覆盖。当前结果允许将已验证候选用于后续浏览器和冻结对战评估；不构成棋力晋升、成熟度声明或上线验收。

| 最终源码 | SHA-256 |
| --- | --- |
| `MultiplayerModel.js` | `7813e04ee2d580cd13513288fcdc30ac06bd73794ad106d1b631422ab6ffd79f` |
| `MultiplayerRuntime.js` | `6e8c5ed0ca8bf182ffef50af6a9e901c61d78b0669dfe41d1d2420d405e1bff3` |
| `MultiplayerRollout.js` | `95afdcabfe421e1ca372d2e4dfa35546b9d2e1583692d09c5fb9d0adf721b329` |

线性中等策略新增明确的完整排名契约。只有后备策略明确提供此契约，且与搜索基础策略是同一spec对象时，搜索才复用全部合法落子的评分和排名。三人v4返回短表，不具有该契约，仍完整枚举根候选。候选仍包含全部合法落子及按原逻辑加入的PASS；搜索深度序列、改善阈值和完整阶段发布规则未变。超时返回仍按原topN截取，沿用原先完整排名计算的概率。

`root-ranking-reuse-v1.json`（SHA-256 `f6cc61f0bcd9616a175b5d6e5fd7d79ef45650b734f41a69bb7001f4142bb66d`）覆盖12个3–6人固定局面：无时间限制时两个完整阶段的所有评分、排序和保留走法逐位相同，调用方状态不变。三人v4的5/7/9路均未复用短表；不同spec对象也不会误用。超时topN为1或5时走法和概率均与未优化路径相同。另核对7个边长15局面的完整排名包含规范引擎全部合法落子。

同7个大盘局面，两个路径预热后交替执行5轮，根候选准备时间的各局面中位数之和为2415.6→1991.6毫秒，减少17.55%；每个局面的中位加速为1.16–1.28倍。该指标包含后备策略、合法性检查、根枚举和排序，排除后续推演。固定时间预算下优化可以完成更多工作，不能用这个数字推导总响应时间同比下降。既有23局面/365根/245步/终局平分/超时清理检查再次通过，见 `rollout-independent-root-reuse-v1.json`（SHA-256 `107baef2645dfabaa86a977e7865dc5c805f89cddc54de311d9405a998f7edbb`）；阶段保留回归也再次通过。

第三阶段标签审计见 `rollout-overlay-independent-v1.json`（SHA-256 `1192565bf11e8271948a8d9b93b789be2182b23ec5645d9f0439a99b1c0769c0`）。176个唯一局面来自88条原多人轨迹；28个完成24步全根推演、148个采用中等档分布。全部目标归一化和PASS剔除质量重算误差为0，3323个原样本全部保留；22个双人episode文件字节相同。新增1408个训练条目来自176个标签各复制8次，表示样本权重而非独立数据。3–6人各选一个完整标签重演，共23个根评分误差为0。`rollout-overlay-medium-runtime-v1.json`（SHA-256 `f74140bc4d064de2c363b620ac0d36190dda0bbb157f88766de90705decc97ce`）进一步用当时真实应用中等档重算全部148个回退标签，排序及评分完全一致；这份历史证据绑定优化前Runtime，冻结教师目录未被改动。

最终三阶段装配由独立标准库程序核对，见 `assembly-independent-v3.json`（SHA-256 `39c2110372983f079a50e1cb613a19d050dda5c9c29a5bd48070a9d578e193eb`）。本地输出 `local_artifacts/multiplayer-20261022/final-output-v3` 的manifest为 `3a8ec6cd3be8852bfe1d69cc43fbe02736d1c472bbc51d6bfa37b31cb94cd714`，252684字节权重为 `34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a`。已核对三阶段父权重链、数值报告和输出绑定、最终JS推理源码绑定、111个训练数据文件、8项恢复测试使用的训练依赖身份，以及所有权重有限性。

简单AI完整spec仍等于第一阶段300步结果；后续线性策略副产物未装配。终极候选选中步数为300+100+75=475，实际训练执行300+100+100=500；第三阶段执行100步后按冻结验证准则选择第75步。最终权重与该已验证候选逐字节相同。价值及PASS输出头张量在两轮细化中保持原字节，但共享隐藏表示改变可能使这些输出改变。此独立审计没有复制应用资产；应用文件身份应在父任务复制后另行核对。

仍需以最终源码和权重组合的浏览器回执、独立冻结对战结果说明实际反应时间和棋力。650毫秒搜索预算不硬抢占同步后备策略，原轨迹划分也不是状态完全不交叉。不能以数值一致性、训练损失下降或复制标签数量代替胜率证据。

复核命令：

```powershell
node 'web/web前端/tests/verify-multiplayer-root-ranking-reuse.mjs' 'local_artifacts/multiplayer-20261022/latency/fixtures.json' '<new-root-reuse-report.json>'
node 'web/web前端/tests/verify-multiplayer-rollout-independent.mjs' '<new-independent-report.json>'
node 'web/web前端/tests/verify-multiplayer-phase-incumbent.mjs'
python -B 'web/tools/verify-multiplayer-stage-chain-independent.py' --root 'local_artifacts/multiplayer-20261022' --report '<new-assembly-report.json>'
```
