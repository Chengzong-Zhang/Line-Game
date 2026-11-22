# FINAL TRANSFER v3 独立规则重放（2026-11-22）

两批干净完成，32/32 已有结果；自然终局 32 局，候选 20胜 0平 12负。失败或截断不计胜负；这是有限终评，不是产品准入。

| 对手 | 计划 | 自然终局 | 胜-平-负 | 超时 | 错误 | 截断 |
|---|---:|---:|---:|---:|---:|---:|
| 44ae | 8 | 8 | 4-0-4 | 0 | 0 | 0 |
| M3 | 8 | 8 | 3-0-5 | 0 | 0 | 0 |
| M4 | 8 | 8 | 6-0-2 | 0 | 0 | 0 |
| GAIL | 8 | 8 | 7-0-1 | 0 | 0 | 0 |

黑方 9胜 0平 7负（计划 16）；白方 11胜 0平 5负（计划 16）。

| 批次 | 开局 | 对手 | 候选座位 | 状态 | 黑:白面积 | 结果 |
|---|---|---|---|---|---:|---|
| a | final-transfer-1 | 44ae | BLACK | natural | 5:41 | losses |
| a | final-transfer-1 | 44ae | WHITE | natural | 2:11 | wins |
| a | final-transfer-1 | M3 | BLACK | natural | 5:23 | losses |
| a | final-transfer-1 | M3 | WHITE | natural | 29:31 | wins |
| a | final-transfer-1 | M4 | BLACK | natural | 21:20 | wins |
| a | final-transfer-1 | M4 | WHITE | natural | 9:19 | wins |
| a | final-transfer-1 | GAIL | BLACK | natural | 32:4 | wins |
| a | final-transfer-1 | GAIL | WHITE | natural | 2:11 | wins |
| a | final-transfer-2 | 44ae | BLACK | natural | 7:37 | losses |
| a | final-transfer-2 | 44ae | WHITE | natural | 21:32 | wins |
| a | final-transfer-2 | M3 | BLACK | natural | 7:31 | losses |
| a | final-transfer-2 | M3 | WHITE | natural | 42:5 | losses |
| a | final-transfer-2 | M4 | BLACK | natural | 35:7 | wins |
| a | final-transfer-2 | M4 | WHITE | natural | 10:39 | wins |
| a | final-transfer-2 | GAIL | BLACK | natural | 28:2 | wins |
| a | final-transfer-2 | GAIL | WHITE | natural | 4:11 | wins |
| b | final-transfer-3 | 44ae | BLACK | natural | 20:4 | wins |
| b | final-transfer-3 | 44ae | WHITE | natural | 34:29 | losses |
| b | final-transfer-3 | M3 | BLACK | natural | 14:41 | losses |
| b | final-transfer-3 | M3 | WHITE | natural | 17:20 | wins |
| b | final-transfer-3 | M4 | BLACK | natural | 13:25 | losses |
| b | final-transfer-3 | M4 | WHITE | natural | 26:27 | wins |
| b | final-transfer-3 | GAIL | BLACK | natural | 28:2 | wins |
| b | final-transfer-3 | GAIL | WHITE | natural | 2:35 | wins |
| b | final-transfer-4 | 44ae | BLACK | natural | 19:12 | wins |
| b | final-transfer-4 | 44ae | WHITE | natural | 23:9 | losses |
| b | final-transfer-4 | M3 | BLACK | natural | 10:41 | losses |
| b | final-transfer-4 | M3 | WHITE | natural | 18:26 | wins |
| b | final-transfer-4 | M4 | BLACK | natural | 20:14 | wins |
| b | final-transfer-4 | M4 | WHITE | natural | 13:8 | losses |
| b | final-transfer-4 | GAIL | BLACK | natural | 20:9 | wins |
| b | final-transfer-4 | GAIL | WHITE | natural | 29:26 | losses |

共重放 1029 手，逐手验证行动方及状态前后哈希，核对自然终局面积与赢家。Minimax 实际记录深度、partial、缺失和每个对手的描述性 95% Wilson 区间见 JSON；区间只使用有胜负的自然局，样本量小。未运行模型或搜索，也没有独立研究者复现。

命令：node working/tools/report-final-transfer-v3-20261122.mjs --complete
