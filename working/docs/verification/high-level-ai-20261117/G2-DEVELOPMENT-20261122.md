# G2 开发赛独立规则重放（2026-11-22）

12/12 局自然终局，候选总计 8胜 0平 4负，得 8/12；替换决策：候选替换 internal best。该结果为有限开发选拔，不是独立棋力或产品准入结论。

- d0：3胜 0平 1负（4局）
- M3：3胜 0平 1负（4局）
- 44ae：2胜 0平 2负（4局）

分座位：黑方 4胜 0平 2负；白方 4胜 0平 2负。

| 开局 | 对手 | 候选座位 | 黑:白面积 | 候选结果 | 前缀后动作 |
|---|---|---|---:|---|---:|
| g2-dev-6 | d0 | BLACK | 18:3 | wins | 11 |
| g2-dev-6 | d0 | WHITE | 3:62 | wins | 11 |
| g2-dev-6 | M3 | BLACK | 12:2 | wins | 5 |
| g2-dev-6 | M3 | WHITE | 3:23 | wins | 30 |
| g2-dev-6 | 44ae | BLACK | 42:2 | wins | 46 |
| g2-dev-6 | 44ae | WHITE | 3:47 | wins | 13 |
| g2-dev-7 | d0 | BLACK | 17:48 | losses | 80 |
| g2-dev-7 | d0 | WHITE | 6:53 | wins | 40 |
| g2-dev-7 | M3 | BLACK | 11:6 | wins | 12 |
| g2-dev-7 | M3 | WHITE | 50:15 | losses | 22 |
| g2-dev-7 | 44ae | BLACK | 20:45 | losses | 53 |
| g2-dev-7 | 44ae | WHITE | 32:30 | losses | 67 |

以同一原生引擎重放全部4手前缀和每个后续动作，共 438 手，逐手核对行动方、before/after完整状态哈希、最终面积和赢家；并核对赛程、座位、摘要、checkpoint封印与结果。没有重新运行模型或搜索。

M3 请求深度3，记录了 34 次 M3 动作：完成深度3且非partial 20 次，记录completedDepth=0 13 次，partial=true 13 次，其他正深度 0 次，深度证据缺失 1 次。completedDepth=0 是保存字段，不能从请求深度推断完成3层；如不等式和partial分类重叠，不应相加。请求时间7500ms，AIWorker有效决策上限5000ms。

候选 `bfc28d6156cc3fc835ed2fc6f18050104061cd42f30c36fd353ac9d8137f0e7a`，父d0 `d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15`；fit收据400更新、数据manifest `59615d9c318322d54856a41c15983bf4cd59977197aee1ec397e01c3a61b6104`，检查配置、候选、训练checkpoint、prepared index和来源哈希与收据一致，开发来源81项、fit来源33项当前匹配。逐项核查 148 份 prepared 共 2343 行及 225 个引用源文件哈希；G2 数据生产记录 24/24 自然终局、964 单元。该检查不重做训练、不验证独立研究者复现。各输入SHA、逐局结果与深度计数见同名JSON。

复核命令：`node working/tools/report-g2-development-20261122.mjs`。
