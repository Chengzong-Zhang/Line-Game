# 首个 g11 裸策略开发对局：独立只读核验

2026-11-18。独立读取固定 config、checkpoint、summary、监督记录、已保存原生重放收据与总控聚合，并重算身份、文件摘要和逐局统计。**16 局自然终局、候选 4 胜 0 平 12 负**的汇总一致；未发现统计差异。本次没有重跑模型、搜索或原生重放，也没有反序列化训练 checkpoint 张量。

| 对手 | 候选胜 / 平 / 负 | 对局数 |
| --- | --- | ---: |
| Minimax depth 3 | 0 / 0 / 4 | 4 |
| GAIL | 2 / 0 / 2 | 4 |
| Greedy | 1 / 0 / 3 | 4 |
| MCTS | 1 / 0 / 3 | 4 |

赛程为 c、d 两个固定开局，各对手交换黑白。候选执黑、执白各为 2 胜 0 平 6 负；从棋色看，黑白各赢 8 局。每个开局下候选均为 2 胜 6 负。共记录 633 个 Worker 动作、16 个结果，共 649 持久单元；候选 327 次行动，其中 1 次 PASS。所有行动的 profile 通过 `config.schedule` 的对应席位核对，并逐局与 checkpoint、summary 和总控结果一致；不存在迟于响应预算接受的行动。两步固定开局不计入 633 个 Worker 动作。

比分直接来自 checkpoint 的终局原生 area 与 leaders；已保存的原生重放收据状态 PASS，16 局开局、行动数、终局 area 和结果与 checkpoint 相符，且 config/checkpoint 摘要匹配。该收据使用同一项目原生引擎，本次是对收据和数据的只读核对，不是独立实现计分或重新运行重放。

| 策略 | 返回时间样本数 | 返回 p50 / p95 / 最大 ms | 接受 p50 / p95 / 最大 ms |
| --- | ---: | --- | --- |
| relation 候选 | 327 | 206.029 / 232.073 / 400.088 | 220.199 / 246.872 / 424.700 |
| Minimax | 34 | 3714.777 / 5165.009 / 5219.632 | 3732.597 / 5187.762 / 5231.327 |
| GAIL | 131 | 194.878 / 232.285 / 285.837 | 203.625 / 250.952 / 346.270 |
| Greedy | 42 | 148.601 / 187.544 / 212.065 | 161.563 / 203.521 / 235.791 |
| MCTS | 99 | 5141.692 / 5203.179 / 5268.901 | 5158.554 / 5221.727 / 5288.364 |

分位数按 nearest-rank；分母是该策略记录到的行动数，不是局数。返回和接受均为本机 Node arena 计时，不等于浏览器用户触发至上屏或 iPhone 离线耗时；对手 5000ms 为内部计算设置，外层响应超时为 10000ms，不能把超过 5000ms 的返回直接当成外层超时。

运行一次 attempt，worker 退出码 0、无取消或异常退出；worker 从北京时间 06:58:45.089 至 07:11:35.855，墙钟 **770.766 秒**。监督身份 `abd1451a19a7860cc371afadc8a760f42c330b631b76df25190ca6cd32ba077d` 与预期、启动和退出收据一致，worker checkpoint 身份 `8e2379d9fc69352a25483756cd6b45a4bf65a14f118ccfb0d76e8421b6c629a1` 与 summary、监督进度一致。117 项 arena 来源与重放和聚合记录及当前文件相符，监督身份的 400 项文件摘要重算一致。07:25 只读 PID 快照中 supervisor/host/worker PID 不存在；guardian PID 已被 07:24:58 才启动的 conhost 复用，此快照不是全系统后代扫描。

候选 SHA-256 `a82d24c1714972767e38190fa3253aad5cdf7afbfd1336d27b3d5dc58673159f` 与 fit receipt、40 个 prepared 单元和样本摘要绑定；fit progress 记录 40 个准备样本和 1000 次更新完成。候选环境元数据记录 RTX 4060 Laptop GPU、PyTorch 2.7.1+cu118；训练/验证 loss 分别约 0.4675/7.5856，仅描述已观察开发数据的拟合情况。1000 次来自进度记录及配置一致性，本次未解包模型、优化器或 RNG 张量，也未独立重算 Python candidate seal。

这不是盲测、总体棋力排名或产品准入：只测两个开发开局、四个对手各四局、一个候选；训练样本全部来自先前开局 a。候选为裸网络合法 argmax，对手经现有 `AIWorker` 路线，可能使用立即唯一胜 PASS 预检和战术筛选，故不是同外层架构消融。此前 40 条教师标签的 PASS 目标均为 0，不能据此推断模型一定不会 PASS 或教师必然错误。详细路径边界见 `PASS-AND-RUNTIME-COMPARISON-20261118.md`。

审查 JSON：[FIRST-G11-RAW-POLICY-INDEPENDENT-REVIEW-20261118.json](FIRST-G11-RAW-POLICY-INDEPENDENT-REVIEW-20261118.json)，SHA-256 `1c2840a9f084244d4e2d7873ff33dd48b02430748f2cd802634f16f618b67eb3`。来源 checkpoint SHA-256 `af6c70ce8fe870a2d8d3605608fff6dc6509d3177dd2511ef5b48bd8eb451032`；config SHA-256 `6a75373fd95cca9dabeaf8854672e0aed323fe06bccc5912c85afefe3399eebb`；原生重放收据 SHA-256 `8d6a05cd6051ab02e9a30618229ed7f33198589e1e049d0599185c44c4069296`。复核脚本保存在 scratch `working/tmp/high-level-ai-20261117/independent-first-g11-eval-audit.mjs`，SHA-256 `fb9c548dcadc38281f318e2d6d63a369ec60c7bdaa6037d20881552cdd7e4b95`。
