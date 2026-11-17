# 首夜 g11 数据：独立只读核验

2026-11-18。`night-standard-g11-20261118-v2` 数据阶段的记录和哈希核验通过，目标数据集含 **32 train + 8 validation**。这不是新模型训练完成、棋力通过或数据具有代表性的证明。本核验只读取文件和元数据，没有重跑教师、规则搜索或神经网络；全合法根、搜索精确性和实际对手行动属于生产收据声明及其静态一致性，不是本次独立重算。拟合消费者后续还会逐条重算来源绑定标签。

## 完整账本与选择偏差

389 个冻结候选中按顺序处理 75 个：40 合格、25 个搜索时间不足无标签、10 个因对应 split 配额已满跳过；314 未处理。实际启动搜索 **65 次**，因此本批完成率为 40/65，失败率 25/65；未处理及配额跳过不能计入尝试分母。25 个失败收据均为 `TIME_BUDGET`，原始记录初次搜索约 30.0001–30.0049 秒；最深访问 4–21 ply 不代表完成深度，全部记录 `completedDepth=0`、没有标签。搜索限额 30 秒/100 万节点；每条合格数据的生产来源复核上限另为 45 秒/100 万节点。

| 已处理候选分组 | 合格 | 无标签 | 配额跳过 |
| --- | ---: | ---: | ---: |
| a-0 | 8 | 3 | 1 |
| a-1 | 17 | 7 | 0 |
| a-2 | 7 | 6 | 5 |
| a-3 | 0 | 2 | 4 |
| a-4 | 8 | 7 | 0 |

**75 个处理项与全部 40 个合格项都来自开局 a。** 合格 train 来自 a-0/a-1/a-2，分别 8/17/7；validation 全部来自 a-4。未处理 314 项中开局 a 有 66、b 有 248。按顺序和配额停止使开局 b 没进入本次标注；不能把整个 389 项候选池的多样性当作最终数据集的覆盖。按冻结定义（开局后已接受行动前缀 ≤5 为 early，6–11 为 middle，≥12 为 late，开局前也算 early），合格 12/13/15；相应无标签 12/8/5、跳过 2/4/4。合格 BLACK/WHITE 为 22/18；失败 11/14、跳过 5/5。分组与分层计数为本批描述，样本并非随机抽取，不能外推总体失败率。

## 样本与来源核验

- 逐条核对 75 条封口 receipt、checkpoint 行、输入身份和 receipt 文件摘要；25 条失败记录分别与 shard 输入、incomplete-search、checkpoint 和 progress 字节及失败状态匹配；10 条跳过发生时其 split 配额已满。无 `VERIFY_BUDGET_UNKNOWN`。
- 40 条均有 `frozen_producer_completed_source_bound_check` 方法及相符的 producer manifest/checkpoint/progress 摘要和完成状态。每条原始 sample 封口、来源状态、shard 输入与 campaign 行一致；dataset 的 sample 与原始 sample 相比仅 wrapper identity 改为 dataset identity，标签、特征与来源状态未改，lineage/文件摘要逐项相符。
- 40 条记录的 `completedDepth=4`、requiredDepth 4、全根完成声明、PASS、无候选截断和 root exact 声明均一致；动作数 2–43。对非终局访问叶，记录的每个对手实际行动最小次数至少 2，存在相应 witness；原生终局叶允许提前结束。该项检查的是记录，剪枝未访问子树不是物理遍历证明，本次未独立重算合法动作、特征或根值。
- 389 个输入按递归对象键排序、数组顺序不变的完整状态哈希均不同，因而 40 个最终样本也无该意义上的重复；这不证明对称等价、重排集合数组、相近状态或相关棋局独立。输入 split 按来源对局组划分，但 validation 仍是同一已看过的开发棋谱池，不是盲测。
- 核对冻结来源 38 项、监督身份文件 41 项和生产数据 manifest 来源 14 项当前字节；重算实际监督身份与冻结 `6586712134c952a856d5e1cfad6eb41e44fbf10873e46448676f993ea963b7a1` 相符。manifest SHA-256 `6588b50ad43ecec1a9530d542f6251785a0a8d552d8ee2fddf936eca4408340f`；checkpoint、各样本及全部 75 receipt 摘要见配套 JSON。

## 运行记录与复核方式

固定起始时间为北京时间 05:53:08.343，worker 开始 05:55:54.772，退出 06:29:06.604，监督状态完成更新时间 06:29:06.822；worker 墙钟 **33 分 11.832 秒**，固定起始至 worker 退出 **35 分 58.261 秒**，均早于数据绝对截止 09:53:08.343。生产者成功记录的初次搜索为 2.058–26.986 秒；worker 墙钟还包含复核、写入和其他开销，不能当作纯搜索耗时。监督记录为一次 attempt、零异常退出、worker 退出码 0；不构成本次中断恢复实测。

06:33 的只读进程快照：登记 supervisor、guardian、worker PID 不存在；登记 host PID 已被 06:32:57 启动的 `conhost` 复用，不能以 PID 存在误报旧 host 仍在运行。这是 PID/进程名/创建时间快照，不是全系统后代扫描。

机器可读结果：[NIGHT-DATA-RESULT-INDEPENDENT-REVIEW-20261118.json](NIGHT-DATA-RESULT-INDEPENDENT-REVIEW-20261118.json)，SHA-256 `1fff649cc9ae02048fc705033d9e451a188f3d1a551ff161513646ea94586b06`。复核命令为从工作树根执行 `node working/tmp/high-level-ai-20261117/night-independent-data-audit.mjs`；脚本 SHA-256 `7a4b679b81436fd1ea53607cbde852182c65180bc3e4c28dc8b20172dcfa60e4`，它只读取证据并写自己的派生 JSON，脚本保留在 scratch。原始棋谱、轨迹和每任务执行目录继续留本地。

追加可复现入口：检查逻辑已保存为 `working/task/high-level-ai-20261117/verify-night-data-evidence.mjs`。版本化副本要求显式提供新输出路径并用独占写入，避免重跑覆盖本报告；保留的进程快照明确标为历史观察，不重新查询。后续使用 `node working/task/high-level-ai-20261117/verify-night-data-evidence.mjs working/tmp/high-level-ai-20261117/NEW-AUDIT.json`，其中输出必须不存在。原始执行脚本、已接受JSON与上述SHA保持原样；这个入口变更不代表又重算了教师。
