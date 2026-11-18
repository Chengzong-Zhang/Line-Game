# 最终评估第一批：只读结果与来源核验（2026-11-19）

状态：**BATCH1_COMPLETE_TOTAL_INCOMPLETE**。第一批 16/16 自然终局，候选 d0 **9 胜 0 平 7 负**，本批 0 超时/错误/截断。第二批尚未完成；不能将 9/16 当作 32 局总结果，也不能据此宣称整体棋力或产品准入。

第一批 supervisor COMPLETE、1 次 attempt、0 异常。候选 SHA `d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15`，冻结 spec SHA `21afa4d9b122322c72d9a6389c2a1e8b3fa0dca034d68600fa161c6da01f5da6`，config `e9de794012e62a164db59896371b3ee0355c634ba0fd52ce600949088394c364`，checkpoint `3b130815be2b7bbfabd2beac71b9ba44317cb2119533335eafc6d2ed453a1403`。metadata 工具核对了批次配置、座位、封口和结果；本次审计没有执行原生重放、模型前向、搜索或训练。

| 对手 | 计划局数 | 自然终局 | 候选胜/平/负 |
|---|---:|---:|---:|
| old_c | 4 | 4 | 2/0/2 |
| minimax3_requested | 4 | 4 | 1/0/3 |
| minimax4_requested | 4 | 4 | 3/0/1 |
| gail | 4 | 4 | 3/0/1 |

| 候选座位 | 自然终局 | 胜/平/负 |
|---|---:|---:|
| BLACK | 8 | 6/0/2 |
| WHITE | 8 | 3/0/5 |

| 固定四手前缀 | 自然终局 | 胜/平/负 |
|---|---:|---:|
| r2-eval-1 | 8 | 3/0/5 |
| r2-eval-2 | 8 | 6/0/2 |

候选 native 已记录行动：模拟次数 p50/p95/max = 322.0/751.0/1024.0；returned ms p50/p95/max = 7741.5/7847.9/8353.0，accepted ms = 7765.9/7866.8/8374.1。完整根覆盖 232、不完整 9、未知 0。这些是已接纳行动的分布，非所有失败决策的耗时，也不是独立棋局数。

请求深 3 的 Minimax 行动：完整 17、partial 13、终局 PASS 预检 3、其他/未知 0；请求深 4 分别为 5/41/1/0。这是 worker 元数据而非本次独立深度证明。两个 C 内部最多 7500 ms；Minimax 请求 7500 ms 经经典 worker 截为 5000 ms，GAIL 正常是一次前推，不是 5 秒搜索。外部响应限制均为 10000 ms。

来源核验：plan 的 89 项源/模型/配置输入逐字节符合原 hash，加本批 config 共 90 个 job identity_files 均匹配；summary 中 78 个 arena 来源项均与 plan 相同。另按监督器实际顺序重算 job identity 并与 COMPLETE 监督收据一致。详细 hash 和分组统计见 [机器可读结果](FINAL-EVALUATION-BATCH1-REVIEW-20261119.json)。这属于哈希/元数据核验，不替代原生重放或真实性认证。

另有既存 cut 诊断 `bc3c7c65fd322acb15018ad14e6b3be503fc2149dab92714755fd4b8b868601e`，关联本批 checkpoint，记录 7 个候选自然败局；其根因/可避免性不由本审计证明。原 dev 的两次环境超时不计入本批的 16 局可靠性分母。两种前缀是固定四手条件，不是 16 个独立开局，也不能称所有祖先状态在训练中未出现。
