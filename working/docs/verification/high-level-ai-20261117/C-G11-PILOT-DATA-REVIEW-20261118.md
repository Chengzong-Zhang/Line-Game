# C g11 pilot 数据只读核查

2026-11-18。新 pilot 的 8 局均记录为自然终局，转换后得到 8 条轨迹、351 个实际行动方视角的终局 value 决策。只读核对 manifest、checkpoint 封口、8 个轨迹字节哈希、对局 ID、行动方与状态哈希引用及终局面积，未发现阻断本次拟合准备的一致性问题。本次没有执行训练、采样、搜索或原生重放；既有原生 replay 记录 `PASS`。

arena checkpoint 的 343 units 是 **335 个 arena 行动 + 8 个终局事件**；351 个转换决策则是 **335 个 arena 行动 + 16 个开局行动**，两者计数口径不同。数据仅提供自然终局 value，行为动作不是教师 policy 标签。

## 开局、对手与赢家

| 划分 / 开局 | BLACK / WHITE | 赢家 | 面积 B:W | 决策数 |
| --- | --- | --- | ---: | ---: |
| train / data-1 | greedy / minimax-2 | WHITE（minimax） | 2:11 | 7 |
| train / data-1 | minimax-2 / greedy | BLACK（minimax） | 28:27 | 75 |
| train / data-1 | greedy / MCTS-64 | WHITE（MCTS） | 6:33 | 65 |
| train / data-1 | MCTS-64 / greedy | WHITE（greedy） | 3:29 | 25 |
| validation / data-2 | greedy / minimax-2 | WHITE（minimax） | 3:16 | 15 |
| validation / data-2 | minimax-2 / greedy | WHITE（greedy） | 5:31 | 63 |
| validation / data-2 | greedy / MCTS-64 | WHITE（MCTS） | 22:25 | 47 |
| validation / data-2 | MCTS-64 / greedy | BLACK（MCTS） | 36:4 | 54 |

每个划分中对 minimax 和 MCTS 各两局、双方各坐一次；每个划分只有一个不同开局，结果不足以推断策略强度或跨开局泛化。

## 价值与共享状态

| 划分 | actor | +1（该 actor 最终获胜） | -1（该 actor 最终落败） | 0（平局） | 合计 |
| --- | --- | ---: | ---: | ---: | ---: |
| train | BLACK | 40 | 45 | 0 | 85 |
| train | WHITE | 52 | 35 | 0 | 87 |
| validation | BLACK | 30 | 60 | 0 | 90 |
| validation | WHITE | 65 | 24 | 0 | 89 |

train 共 172 条、validation 共 179 条；8 条都是同一个显式允许的共享初始状态，各划分 4 条。排除共享初始状态后，train 为 168 条（+1 91、-1 77），validation 为 175 条（+1 94、-1 81）；主验证应排除共享项。除这一例外外，未发现跨划分状态哈希重复。

同一划分内，train 和 validation 各有 10 条重复状态记录；各有 3 个状态在不同行为轨迹中对应不同最终 value，各涉及 12 条决策。终局回报取决于后续行为，这些是不同轨迹的回报样本；保留重复会改变状态权重，不能当作互相独立的 351 个局面或确定性状态价值。

## 来源与边界

pilot 本地目录：`working/tmp/high-level-ai-20261117/native-pv-g11-pilot-1794989376574/`。固定 manifest SHA-256 `bae7aa3fdcd7179d7cb7fec7908104ae897b27cdbcb4ff3119b8a1b34ddd952e`；config `c936cf1f095a2efb4f0e20507c318d711597a3338eaac3bfbf6165ce8ed92279`；checkpoint `68ebe98d0278c6ec80f1268d073a7b938244e7ca4560e968762c8fd9bf1d527e`；已有 replay 收据 `fb474feccc60d0825f3d16b4be57713c13e4fa6b0860aff825b9f7c3dd857498`。replay 收据绑定相同 config/checkpoint，记录 8 局和 343 units；它使用项目自身原生规则，不是独立规则实现。当前汇总来自新 manifest 和新轨迹，不使用旧 697 条记录。

时间窗口由总控冻结为 UTC epoch 毫秒 `1794989376574` 至 `1794992976574`；拟合、后续对比和产品准入状态均应依据各自收据单独判断。
