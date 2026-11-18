# 续跑数据：独立终态证据核验

2026-11-18。**结果：`PASS_METADATA_AND_HASH_CHECKS`，仅表示证据、哈希和标签元数据核验通过。** 数据任务的 supervisor 和 progress 均为 `COMPLETE`，worker 已退出，退出码 0；原有 40 条与新搜索获得的 80 条合计 120 条，训练集 96、验证集 24。此结果不是教师重新计算、拟合结果或棋力验收。

## 分母和处理结果

| 范围 | 候选 | 合格 | 无标签 | 配额跳过 | 未处理 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 旧样本导入 | 40 | 40 | 0 | 0 | 0 |
| 新候选 | 324 | 80 | 108 | 5 | 131 |
| 总计 | 364 | 120 | 108 | 5 | 131 |

共处理 233 条，其中尝试 228 条包括被恢复的旧 40 条；因此新候选中实际尝试 188 条，得到 80 条合格、108 条无标签。另有 5 条因验证集配额已满跳过，131 条未处理；没有 `VERIFY_BUDGET_UNKNOWN`。旧 40 条由已有已完成 producer 证据恢复，**不算新的教师搜索**。新合格 80 条中 train 64、validation 16；旧 40 条为 32、8。

新候选各组完整分母如下，顺序偏置和配额意味着这些比例不能当作随机样本的总体比例：

| 组 | 合格 | 无标签 | 跳过 | 未处理 |
| --- | ---: | ---: | ---: | ---: |
| b-0 | 11 | 14 | 0 | 7 |
| b-1 | 17 | 8 | 0 | 7 |
| b-2 | 13 | 11 | 0 | 40 |
| b-3 | 6 | 18 | 0 | 70 |
| b-4 | 8 | 9 | 2 | 7 |
| a-0 | 2 | 9 | 0 | 0 |
| a-1 | 4 | 5 | 0 | 0 |
| a-2 | 8 | 11 | 0 | 0 |
| a-3 | 3 | 15 | 0 | 0 |
| a-4 | 8 | 8 | 3 | 0 |

新合格样本按 opening 为 a 25、b 55；按阶段为 early 14、middle 35、late 31；按行动方为 BLACK 43、WHITE 37。对应的 324 个新候选中，early/middle/late 分别为 65/95/164，BLACK/WHITE 分别为 162/162；包含未处理和跳过的完整分组计数见 JSON。旧合格 40 条全部来自 opening a，early/middle/late 为 12/13/15，BLACK/WHITE 为 22/18。

## 标签信息量和 PASS

| 样本 | 数量 | 最佳九维值首维 -1 / 0 / 1 | 所有根值相同 | 根之间首维有差异 | 平均目标熵（nats） |
| --- | ---: | --- | ---: | ---: | ---: |
| 旧 train | 32 | 1 / 31 / 0 | 0 | 20 | 0.202 |
| 旧 validation | 8 | 0 / 8 / 0 | 0 | 5 | 0.433 |
| 新 train | 64 | 2 / 62 / 0 | 2 | 42 | 0.293 |
| 新 validation | 16 | 0 / 13 / 3 | 0 | 12 | 0.224 |

新 train 的最佳根数分布为 1:47、2:10、3:2、4:2、8:1、11:2；新 validation 为 1:12、2:2、3:2。具体目标熵范围及旧样本的对应分布见 JSON。首维为 0 同时可能对应非终局与终局平局，不能直接等同于平局。

新 train 中 62/64 的 PASS 目标为 0，另外两条分别为 1/11 和 1/2；这两条均为所有根值完全相同的并列情况。此前定位的 1/11 局面中 11 个根均为 `[-1,-1,0,-2,0,0,0,3,4]`，属于并列败局，PASS 的正目标不能解释成有利。新 validation 中 13/16 的 PASS 目标为 0，另 3 条为 1，且这 3 条的 `consecutiveSkips` 均为 1；新 train 64 条及旧 40 条的该值均为 0。这是教师标签和局面分布，不是模型的 PASS 概率或强度结果。

## 证据范围

核验器逐项检查冻结的 preparation、ready、protocol、job、launch/source identity、终态 checkpoint 和全部已处理 receipt；旧 40 条的每条 5 个 producer 文件逐字节对照原件和副本，共 200 组，检查原 producer COMPLETE 和新记录 `RECOVERED_SAMPLE`。对完整数据集核对 120 条样本的 manifest、96/24 划分、状态和标签、lineage 与 producer proof；没有重新运行教师、推理或训练。

实际 120 条标签的 `completedDepth` 均为 4、`requiredDepth` 均为 4，均有 `frozen_producer_completed_source_bound_check` 的 COMPLETE producer proof。核验器按现行合同接受符合条件的实际完成深度至少 3；有非终局叶时核两轮对手行动见证。深度 4 是本次观察值，并不把深度 4 写成所有合法样本的最低要求。原始记录的单次搜索耗时：旧 40 条 2.058–26.986 秒，新 80 条 1.274–29.371 秒；不包括导入恢复操作，也不是完整任务总耗时。

worker 在北京时间 08:07:18 启动、09:43:25 退出，期间一次尝试，退出码 0；终态确认后进行独立核验。数据来源绑定的是当时冻结的源字节和收据，本次未独立重算搜索、原生合法性或教师动作，因此不能用这份报告证明标签独立正确、随机代表性或模型效果。

## 可复核记录

- 核验命令：`node working/task/high-level-ai-20261117/verify-continuation-data-evidence.mjs "C:\Users\zcz\.codex\worktrees\lifeline-alignment-20261031\line game\working\tmp\high-level-ai-20261117\continuation-standard-g11-20261118-data-v1" "C:\Users\zcz\.codex\worktrees\lifeline-alignment-20261031\line game\working\docs\verification\high-level-ai-20261117\CONTINUATION-DATA-INDEPENDENT-EVIDENCE-20261118.json"`；退出码 **0**，输出文件以 `wx` 创建。
- [原始聚合 JSON](CONTINUATION-DATA-INDEPENDENT-EVIDENCE-20261118.json)：SHA-256 `54753657c9d89d1f9e4f36cc310814c7c647f71a1a909f2a48bfaf4760ce8bbf`。原始命令输出保存在 `working/tmp/high-level-ai-20261117/continuation-data-independent-collector-20261118.log`，SHA-256 `5cc79f0a07548a03ce251a87fb7c7746f88157ca5dd4faad827a80571887e90e`。
- 核验器 SHA-256 `380412a3407fdda7c3c09da20bf02a76f8bc20932776e6f9502d346f78038f00`；最终 dataset manifest SHA-256 `e8fcd56d1ee0c42c44a67ebecf11d5624b56b63c5e7d41ad606f4f89a39dece6`；checkpoint SHA-256 `8e349203905da302ca629f1f13398901b80dfbd216bc826dce471041028fad36`；协议 SHA-256 `ea15ef347b29b24f5985262216a1a1a66800f503990310099cfa6595a18b78ea`。
- 教师源 `DefensiveTrainingTeacher.js` SHA-256 `0aba627c8216c8bbe372ba52a41d9bb8bceb0a4b4c5e758f9b387fbb146721da`；数据入口 `defensive-training-data-v1.mjs` SHA-256 `97a7c8f5ed82002135e32ee152c48459d6a401be8ba707e8d8eb638431b33e4b`。完整冻结来源哈希、身份绑定和逐维统计保存在聚合 JSON 与 dataset manifest。
