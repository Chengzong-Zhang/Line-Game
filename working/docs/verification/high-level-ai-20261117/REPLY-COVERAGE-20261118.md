# 防守教师实际行动轮次修复与验证

日期：2026-11-18；范围为本地工作树候选，不是产品模型训练、强度评估或上线。冻结数据和协议未改写；新合同与源码哈希要求新 run root，旧标签不符合新合同，不能重标或混入。

## 契约与实现

现行要求是真实完成至少三层 Minimax、每个存活对手两轮真实行动、完整合法根（包括 PASS）和精确根值；自动跳过不算行动。原始文字未明确要求已经原生终局的分支再发生不可能的后续行动，也未要求针对这种常规终局求用户额外审批。这里采用标准终局语义：原生终局立即以离散面积计算结果，保留实际行动次数，绝不宣称后续行动发生。

名义请求深度仍不低于 `max(3, 2 * surviving seats)`。每个非终局路径在名义深度后继续按原生合法动作展开，直到初始存活对手逐席实际行动均达到两次。全覆盖遍历与 minimax 值搜索使用独立遍历、同一个节点/时间总预算和至多 256 实际 ply；预算或延伸上限不足输出未知且无标签。动作枚举、自动跳过和状态转移都来自隔离的原生引擎，不依赖剪枝或优化候选集合。每个根值使用完整窗口；变长 horizon 的值与旧固定 horizon 不承诺相等。

覆盖收据区分非终局和终局叶、各席行动次数的最小值（不同席的最小值未必来自同一条路径）、终局最浅 ply、覆盖最大 ply、路径见证及完成状态。源绑定加载/恢复时重新计算覆盖、每个根的值与目标，并从源状态重新计算动作特征；与原标签比较，预算不够则拒绝并报告未知。这是同一教师实现的重算，可检出样本篡改，但不替代独立算法正确性证明；剪枝/不剪枝对照仅覆盖有限样例。`completedDepth` 取名义深度、实际值搜索最大 ply 与覆盖最大 ply 的最小值，且不足三层时不输出标签。实际最大 ply 不是所有路径长度的最小值，提前终局叶仍可能更短。

生成与拟合入口支持 `--max-verification-nodes-per-label`、`--verification-time-ms-per-label`；验证预算覆盖重算的覆盖与值搜索，超预算不会认定该样本合格。教师的 `timeMs` 从初始隔离引擎和初始统计构造之后开始计算，计时在原生操作之间检查，故只是搜索阶段软期限，无法抢占单次原生调用。`incompleteReason`/`unknownReason` 区分节点、时间和 ply 上限，`timedOut` 仅表示时间耗尽。完整遍历及加载重算的成本随分支数与变长深度可能近似指数增长；本次小盘试验不代表 g11 产率或耗时。数据源手工列表绑定当前静态/字面量动态相对导入闭包，并以自动扫描回归防遗漏；计算式导入与 Node 内建模块不在此静态闭包范围。

## 有界验证

工作目录为本工作树根；以下仅为本地小样本与短恢复回归，不是正式训练结果：

- `node web/web前端/tests/verify-defensive-reply-coverage-20261118.mjs`：退出码 0，0.94 秒。原 g5 非终局反例固定四层时 6 个根、168 个结点，38 个非终局叶中 1 条 WHITE 仅行动一次；变长全覆盖 170 个结点、最深 5 层。另测原生终局、预算及上限不足、源状态保持。
- `node web/web前端/tests/verify-defensive-training-v1.mjs`：退出码 0，6.63 秒。含原反例及三人实际自动跳过、逐根剪枝/穷举值一致、PASS 原生终局计分、全树最深 1/2 层不发标签、消费端伪造 coverage/根值/搜索收据/特征拒绝、定制根、依赖闭包及源漂移拒绝、源状态与短 fixture 恢复。脚本内运行极小 fixture 拟合，未生成产品模型。
- `node web/web前端/tests/verify-training-state-fix-20261117.mjs`：退出码 0，0.94 秒。覆盖受支持 classic 状态及 root-v2 拒绝边界。
- `node web/web前端/tests/verify-defensive-consumer-integrity-20261117.mjs`：无参数时退出码 1，0.79 秒。脚本复用 scratch 下旧 `fixed` run，其 checkpoint 绑定旧源码和合同，当前生成器正确拒绝身份不匹配；这次不能作为新合同消费完整性通过证据。脚本在检查 checkpoint 前重写了该临时 run 的 `input.json`，未核验重写前字节；冻结证据不在该路径。
- `node web/web前端/tests/verify-defensive-consumer-integrity-20261117.mjs reply-v2-20261118-final-b expect-reject`：新目录运行，退出码 0，2.67 秒。8 项来源、身份、跨拆分与路径篡改被拒绝；极小 fixture 拟合的中断恢复与干净运行一致，不是产品训练。

尚未验证所有状态和多人组合、g11 标签产率及完整产品训练/强度。实验运行前仍需选定用户要求的路线、冻结新协议、校准预算，并满足长运行的恢复与独立监督要求。

## 源与回归 SHA-256

独立复核发现并促成修复自定义 `initialRoots` 克隆遗漏、来源绑定验证未重算数值与特征、稳定搜索收据未核对等问题。以下哈希对应上面的最终复测字节：

```text
b4e8e976814ca0d112543de957381c027686d03cdf3a4ba51a2d8a74528d7de9  web/web前端/DefensiveReplyCoverage.js
65fa28e4c416a33664ecd6bd570c86eaa3cf5ad3700c349594cfb9116b205cc4  web/web前端/DefensiveTrainingTeacher.js
dbe130a334c50869614811461c75a2957c1d92bcfbb54e53c5d85730617d5bef  web/tools/defensive-training-data-v1.mjs
43e063d2f7e8827a2ec5e0175780dd67c4f9ec8ee8642e9ded7342b965ab3506  web/tools/train-defensive-policy-v1.mjs
650d852373d8d17e6c4a3b53aa12edff59d53baa9587aeb20801efa036439b1e  web/web前端/tests/verify-defensive-reply-coverage-20261118.mjs
6f1ff7fb6f144535b72bf47e0916b5ded7d2cc2254a4cf935190e17a84cad298  web/web前端/tests/verify-defensive-training-v1.mjs
3b3ca08e7161505a811673742855f68b4ddd82663e5059b170a02fd1b1e85844  web/web前端/tests/verify-training-state-fix-20261117.mjs
3bcf9fb0b332151d4240cb976e00bfc914efdaa2e849fa3d14ef6ecaf13eac52  web/web前端/tests/verify-defensive-consumer-integrity-20261117.mjs
ef2cba5ab7abad06d895ef0b243249cb1ecfb41c670c27dd0baa914f1707aeb4  web/web前端/GameEngine.js
```
