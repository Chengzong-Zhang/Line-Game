# C g11 标准起点评估：四局只读汇总

2026-11-18。四局均从同一个原生初始局面开始，均自然终局，C 搜索 **3 胜 1 负、无超时或其他记录错误**。其中对同候选零模拟 policy 为 2 胜，对 Minimax-3 为 1 胜 1 负。四局不是四个独立开局，不能据此证明稳定优势或产品棋力。

profile 0 为 C 搜索，profile 1 为同一 head-only 候选的零模拟 policy，profile 2 为 Minimax-3。搜索对照还改变了即时证明与 prior mix，不能把结果单独归因于 value。

## 四局结果

面积按 BLACK:WHITE；胜负从 C 搜索视角计。

| 对手 | C 座位 | 结果 | 面积 | 实际行动数 |
| --- | --- | --- | ---: | ---: |
| 同候选零模拟 policy | BLACK | 胜 | 11:1 | 5 |
| 同候选零模拟 policy | WHITE | 胜 | 8:49 | 68 |
| Minimax-3 | BLACK | 负 | 8:54 | 59 |
| Minimax-3 | WHITE | 胜 | 30:31 | 54 |

共 186 次行动、4 个终局事件，对应 checkpoint 的 190 units。C 执黑 1 胜 1 负，执白 2 胜；没有超时或其他错误。对局结果是这四个开发样本的记录，不是盲测结论。

## 搜索与时延

| profile | 已接受行动 | 决策来源 | visits：网络 / 自然终局 / PASS 即时证明 | 响应 p95 / 最大值 | 接受完成 p95 / 最大值 |
| --- | ---: | --- | --- | ---: | ---: |
| C 搜索 | 95 | PUCT 92、根即时胜 3 | 5819：4831 / 138 / 850 | 2754.75 / 2777.74 ms | 2785.55 / 2858.26 ms |
| 同候选零模拟 policy | 36 | PRIORS_FALLBACK 36 | 0 | 364.77 / 391.17 ms | 374.57 / 402.99 ms |
| Minimax-3 | 55 | 不适用 | 不适用 | 2618.71 / 2672.66 ms | 2643.70 / 2685.86 ms |

92 次 PUCT 行动均记录根合法行动覆盖完成；3 次根即时胜无 visits，不作为覆盖失败。C 的 12 次已接受搜索记录合作式 deadline 标志，与 Worker 超时不同。三类叶是模拟回传次数，不是独立状态数；即时证明叶不是网络预测或已实际走完的整局。

响应外限为 5000 ms，C 内部搜索预算为 2500 ms / 最多 64 次模拟；全部 186 次已接受行动的完成时间均在外限内。p95 使用最近秩 `ceil(0.95n)`，仅描述本机这次运行，并非设备硬实时保证。

## 来源和核验范围

配置 SHA-256 `fa54c865bf81454a3c5e14d91c5efef31991f1ab86a3f4d540b7eaf9f4d77bbe`；候选 `44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9`；checkpoint `993e9b6f2ddc6f85e0a575ea05c3f8944bb084cd89e9b86432ba7ddb9c871fa0`；summary `755d5fdd1a4da9f34052927aea2e94e2ef540eab90a005eec8adef94cff31d61`。监督器记录 COMPLETE，worker 退出码 0。已有原生 replay 收据 SHA-256 `c38c26e54a255ce03dafa19eae431b5b23e78d51c3dcfe78367e45747e9ff360`，绑定同一配置与 checkpoint 并记录 PASS。

本组记录的 arena runner 源 SHA-256 `e52355de974651f64c6bdea4c2f5504e1765496558b3ada17c0ba6528ed677ef`，搜索源 `fca9b78602a9351c1ce7e1e95ca3fd18c7e796ada3dbecbfe5ba338035f8a6b8`。上一组已保存的 replay 发生在 arena 源允许空开局之前，应按其各自冻结来源理解，不能把本组源码哈希替换进旧证据。

本报告仅只读核对封口、来源哈希、actor/profile 和 visits 计数；未再运行对局、搜索或模型。已有 replay 使用同一项目原生引擎，不是独立规则实现，也不等于浏览器、真机或产品准入。原始目录为 `working/tmp/high-level-ai-20261117/native-pv-g11-pilot-1794989376574/eval-standard-start-v1/`；[JSON 汇总](C-G11-STANDARD-START-REVIEW-20261118.json) 保留逐局与各 profile 统计。
