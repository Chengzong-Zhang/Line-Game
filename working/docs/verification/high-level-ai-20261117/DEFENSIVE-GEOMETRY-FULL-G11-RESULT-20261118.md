# 完整 g11 几何缓存隔离对照

2026-11-18，协调者实际运行 `node web/tools/calibrate-defensive-geometry-20261118.mjs --full-g11`，退出 0，外部墙钟 44.9032691 秒，120 秒外限未触发。逐项结果与运行来源哈希见同名 JSON。该次脚本 SHA-256 为 `a5ecc809a04e6e4222c151c568e6a3f45355e24fa19782fb626bcb74d26ee01b`。

固定的产品规则真实开发局面 `opening-b-black-5-white-3-p20` 按基线、候选、候选、基线执行。四遍均完整搜索 11702 节点、1635 次剪枝，完成 35 个全合法根动作（含 PASS），实际深度 4。内存中的稳定搜索收据、访问和剪枝见证、完整根值与 target 严格相等；与旧 producer 合格样本的档案比较也通过。源局面未改变，无训练标签写入，无拟合或产品入口变动。

基线两遍为 10694.0932、13485.1466 ms，候选为 10343.2261、10103.8786 ms。候选合计 3659754 次缓存命中。机器波动明显、只有一个完整局面，这些数值不能确定总体产率、一般加速幅度或棋力。

首次运行在历史 JSON 中的 `0` 与内存 `-0` 的严格比较上失败，原目录 `working/tmp/high-level-ai-20261117/native-score-checks-22b7771713484a399b3db6fbdecbe68e` 保留。修正只规范档案比较的 signed zero；四遍内存比较仍严格。成功原始结果位于 `working/tmp/high-level-ai-20261117/defensive-geometry-full-g11-CilN19/result.json`，外部运行收据位于 `native-score-checks-97999ab828144ba8ab58d3fd261810b1/calibrate-defensive-geometry-20261118.receipt.json`。

旧 200 节点前缀对照结果继续以 `DEFENSIVE-GEOMETRY-PREFIX-RESULT-20261118.json` 独立保存，其旧脚本哈希不替换。本次有限等价证据仅支持对应固定根、固定几何和输入；条件安装、原生回退及教师/消费者回归另行记录。没有证明任意状态或多根/拓扑等价。
