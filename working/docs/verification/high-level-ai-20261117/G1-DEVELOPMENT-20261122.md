# G1 开发赛独立规则重放（2026-11-22）

12/12 局自然终局，候选总计 7胜 0平 5负，得 7/12；未达到既定替换门，internal best 保持父模型 d0。该结果为有限开发选拔，不是独立棋力或产品准入结论。

- d0：2胜 0平 2负（4局）
- M3：3胜 0平 1负（4局）
- 44ae：2胜 0平 2负（4局）

| 开局 | 对手 | 候选座位 | 黑:白面积 | 候选结果 | 前缀后动作 |
|---|---|---|---:|---|---:|
| g1-dev-6 | d0 | BLACK | 7:29 | losses | 26 |
| g1-dev-6 | d0 | WHITE | 7:29 | wins | 26 |
| g1-dev-6 | M3 | BLACK | 25:21 | wins | 62 |
| g1-dev-6 | M3 | WHITE | 39:19 | losses | 35 |
| g1-dev-6 | 44ae | BLACK | 11:50 | losses | 64 |
| g1-dev-6 | 44ae | WHITE | 2:54 | wins | 35 |
| g1-dev-7 | d0 | BLACK | 29:5 | wins | 8 |
| g1-dev-7 | d0 | WHITE | 29:5 | losses | 8 |
| g1-dev-7 | M3 | BLACK | 29:7 | wins | 8 |
| g1-dev-7 | M3 | WHITE | 28:33 | wins | 51 |
| g1-dev-7 | 44ae | BLACK | 29:5 | wins | 8 |
| g1-dev-7 | 44ae | WHITE | 29:5 | losses | 8 |

以同一原生引擎重放全部4手前缀和每个后续动作，共 387 手，逐手核对行动方、before/after完整状态哈希、最终面积和赢家；并核对赛程、座位、摘要、checkpoint封印与结果。没有重新运行模型或搜索。

M3 请求深度3，记录了 73 次 M3 动作：完成深度3且非partial 41 次，记录completedDepth=0 31 次，partial=true 31 次，其他正深度 0 次，深度证据缺失 1 次。completedDepth=0 是保存字段，不能从请求深度推断完成3层；如不等式和partial分类重叠，不应相加。请求时间7500ms，AIWorker有效决策上限5000ms。

候选 `8a20937fc2ef0a916e6d17e57af55eb5040aa8e4a5d2155baea8a0cc3c992567`，父d0 `d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15`；fit收据400更新、数据manifest `79007020d7c4b9abfe74ae819dfe9de6df7c2389a5dba21f8f07c751d819d309`，检查配置、候选、训练checkpoint、prepared index和来源哈希与收据一致，开发来源81项、fit来源32项当前匹配。该检查不重做训练、不验证独立研究者复现。各输入SHA、逐局结果与深度计数见同名JSON。
