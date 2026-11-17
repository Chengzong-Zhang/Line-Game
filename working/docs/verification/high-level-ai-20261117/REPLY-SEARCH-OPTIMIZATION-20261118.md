# 防守教师：以全根 α–β 代替生产前置全树审计

状态：本地候选，四项有界回归通过；尚未完成 g11 成本对照。旧候选与校准证据保留于提交 `a41f5773673d2290db1cbbab2e282fb83ac1b77a`。不能据此称 g11 已可产出标签或模型已训练。

## 语义与证明边界

新 `qualificationVersion` 为 `actual-replies-alpha-beta-visited-v3`；当前产品入口和经典 root-v1 范围保持。名义深度、逐席真实行动计数、终局规则、trace、叶值和每根独立完整窗口均沿用上一个候选。非终局只有名义深度达标且所有初始存活对手各实际行动两次后才估值；PASS 计一次主动行动，自动跳过不计。原生终局立即按实际离散面积计算，保留真实行动次数。

对同一源状态、请求深度和叶值，若两版本均完成，所定义变长 horizon 的每个根 minimax 值应相同；删除前置遍历改变预算消耗及可完成性，不改变停叶定义。每个根动作单独以无穷全窗口开始，内部 alpha-beta 根据词典序上下界剪枝。按有限树高度归纳：合法叶值精确；正确的 fail-soft 递归返回精确值或相应方向的界；根的全窗口因而得到精确值。访问中的预算或待展开 ply 上限不足会拒绝整条标签。剪枝子树不声称已访问、已发生行动或都在 ply 上限以内。实际求值最大 ply 达不到 3 不发标签；若所有访问叶均原生终局且未访问到逐对手两次行动，见证为 null，如实报告，并不要求终局后发生行动。

`visited` 只描述实际搜索：终局/非终局叶数量和逐席最小行动次数、终局最短 ply、一条实际访问到时可重放的两轮路径（也可能为 null），以及第一个真正跳过兄弟动作的剪枝节点、界、窗口与跳过数。不同席的逐席最小值可以来自不同路径。全根完成和无回退是精确值声明的必要条件，不把剪枝界当作精确的根值。源绑定消费端以相同剪枝模式、深度、上限和预算重算完整搜索，比较除耗时外的稳定收据、每根值/target 及由源状态重算的特征；这能检测篡改但不是独立正确性证明。

生产不再调用 `auditDefensiveReplyCoverage`；该审计器仍可独立有界遍历小盘全树，并与 `pruning=false` 的值搜索、冻结版逐根向量交叉检查。预算是软时限；任何当前访问路径遇到节点、时间或 ply 上限均无标签。真实访问与未访问分支的界限、旧固定深度和当前变长 horizon 的区别都不可混同。

## 有界验证

`web/web前端/tests/verify-defensive-training-v1.mjs` 新增冻结版 `a41f5773` 和新旧逐根向量对照、小盘不剪枝对照、明确存在有效剪枝且没有前置 audit 的用例、两轮 witness 原生重放、上限拒绝和伪造证据拒绝；其他原生自动跳过、多人、终局、状态恢复、源绑定及训练 fixture 回归继续保留。此脚本读取已提交源码作为测试基线，需要本地 Git 历史中存在该提交。

现有三人自动跳过用例的完整审计曾观测全为终局叶，新增对实际搜索叶的同样检查；但尚未确认这个用例的两轮见证是否为空。真正可实现的“所有访问叶终局、实际最大深度至少 3、两轮见证为空”用例仍待查找，不能声称该边界已实证通过。

候选线索：旧校准输入 `working/tmp/high-level-ai-20261117/calibration-v1/seed-11019-ply-48.input.json` 为双人、当前 WHITE、连续 PASS/跳过数 1 且未终局；旧 5 秒全树审计曾到实际 22 ply 仍未完成。只读元信息不证明该局面的全部后续终局，也不证明无两轮见证；后续单独成本窗口可在不造假状态的前提下观察新搜索结果。

在模型筛选结束、CPU 窗口释放后依次运行以下命令，工作目录为该工作树根：

| 命令 | 退出码 | 耗时 |
| --- | ---: | ---: |
| `node web/web前端/tests/verify-defensive-reply-coverage-20261118.mjs` | 0 | 0.94 秒 |
| `node web/web前端/tests/verify-defensive-training-v1.mjs` | 0 | 5.27 秒 |
| `node web/web前端/tests/verify-training-state-fix-20261117.mjs` | 0 | 0.97 秒 |
| `node web/web前端/tests/verify-defensive-consumer-integrity-20261117.mjs reply-v3-search-20261118-run1 expect-reject` | 0 | 1.81 秒 |

小盘测试实际比较了 a41f 旧版本、新版剪枝及新版不剪枝逐根向量，并断言至少一个真正剪枝、无需前置审计、可重放两轮见证、节点 N 与 N−1 边界、终局与三人自动跳过、消费者篡改拒绝和临时 fixture 恢复。两个旧 v2/v3 规则例各访问 109 个值搜索节点，旧版同例的全树资格遍历加值搜索总计 307；该小样本差异不是 g11 耗时或产率的结论。回归脚本包含极小 fixture 拟合，不是产品模型训练。

尚需以原四个 g11 状态、相同节点/时间预算、独立新 run 比较前后成本和完成率。新版本产出须使用新的源/合同哈希及新 run，不能与旧样本静默混合。

## 最终验证字节 SHA-256

```text
c86e350ab406bf6f759e1b15f8fed398dbe31de8d58791556ede0e8f430d1b16  web/web前端/DefensiveTrainingTeacher.js
97a7c8f5ed82002135e32ee152c48459d6a401be8ba707e8d8eb638431b33e4b  web/tools/defensive-training-data-v1.mjs
43e063d2f7e8827a2ec5e0175780dd67c4f9ec8ee8642e9ded7342b965ab3506  web/tools/train-defensive-policy-v1.mjs
b4e8e976814ca0d112543de957381c027686d03cdf3a4ba51a2d8a74528d7de9  web/web前端/DefensiveReplyCoverage.js
23ceead7c663e518c1c004df32d28f7d3565de1e8dd80d3908bd72ed60f21392  web/web前端/tests/verify-defensive-training-v1.mjs
650d852373d8d17e6c4a3b53aa12edff59d53baa9587aeb20801efa036439b1e  web/web前端/tests/verify-defensive-reply-coverage-20261118.mjs
3b3ca08e7161505a811673742855f68b4ddd82663e5059b170a02fd1b1e85844  web/web前端/tests/verify-training-state-fix-20261117.mjs
3bcf9fb0b332151d4240cb976e00bfc914efdaa2e849fa3d14ef6ecaf13eac52  web/web前端/tests/verify-defensive-consumer-integrity-20261117.mjs
ef2cba5ab7abad06d895ef0b243249cb1ecfb41c670c27dd0baa914f1707aeb4  web/web前端/GameEngine.js
```
