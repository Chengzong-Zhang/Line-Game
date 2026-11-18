# 原生 policy/value 搜索：独立静态复核

2026-11-18。本次只读复核隔离的双人原生 PUCT 原型及测试源码；未执行引擎、测试、模型、Torch、对局或评估。以下结论仅适用于这两个文件的阅读字节，不代表强度、产品准入或独立规则验证。

| 文件 | SHA-256 |
|---|---|
| `web/tools/native-policy-value-search-v1.mjs` | `75a50e0d410004835e2b841e91fb80510e988fff7544d2ae768087f2350d3ce8` |
| `web/web前端/tests/verify-native-policy-value-search-v1.mjs` | `211db13e80fcf081faa103e2753b3960988d0dc035c026857da0d3171f2d37dc` |

在普通同步纯数据 evaluator 契约下，静态审阅未发现新的确定性阻断。搜索限于明确版本的原生双人三角棋盘，g5 只能显式 `testOnly`，g11 是对应产品域；输出带 `test_only` 和 `runtime_admitted:false`，没有产品路由。

## 关键检查

1. **实际行动方与回传视角。** 节点和边的 `valueSum` 均为 root 玩家视角；网络输出明确验证是该叶状态实际 actor 的 `NETWORK_PREDICTION`，actor 非 root 时转号。选择子边时按当前节点实际 actor 决定 Q 的符号，没有按深度奇偶假设轮流行动。自然终局由原生 `getWinner()` 得到 root 视角的 -1/0/1；终局与网络叶分别计数。
2. **合法性、PASS 和零访问。** 每个搜索节点从原生引擎枚举全部合法落点并加入 PASS，校验 evaluator 返回的原生 legal mask、概率总和和非法动作的零概率。有效单步终局证明优先；无证明且有已提交模拟时使用近似访问次数。没有访问时明确区分 `PRIORS_FALLBACK` 和 `LEGAL_FALLBACK`，从已枚举的合法根选择；它们不伪造访问数。
3. **时间边界与提交。** 模拟过程暂存新子节点和深度/节点限制计数，最后一次 deadline 检查通过后才一起提交节点/边访问、价值和限制计数。迟到叶不会提交 visits/value 或扩展。根证明或网络求值可能在单次同步原生调用内越过时间界；返回值明确标注 cooperative deadline，不能当硬实时保证。
4. **数据语义。** 输出固定 `policy_mask:false`、`policy_target:null`；`PUCT_APPROX_VISITS` 是近似搜索统计，网络值是预测而非真实胜率。即时证胜只支持已验证根的单步胜利，不证明唯一性，也不把近似 visits 升格为教师标签或合格产品训练数据。
5. **状态隔离。** 搜索在独立引擎事务和 evaluator 克隆上进行，核对状态、actor、历史、资格及缓存变化；正常和异常路径对输入引擎恢复 replay 状态、batch 标志、BFS 工作数组与缓存等。异步 evaluator 被拒绝。此契约假定同步 evaluator 不通过外部闭包另行操作原始引擎，也不覆盖任意同进程恶意代码。

## 反方反馈和测试范围

早期快照未显式标记 g5 结果的 `test_only`，并在最后 deadline 检查前增加深度/节点限制计数。作者随后添加输出标志，并将两种计数与已完成模拟一起提交；本报告的哈希对应修订后源码。

测试源码设计覆盖：普通对手行动下的价值符号；真实原生自动 skip 后同一玩家连续行动；第二次 PASS 的真实终局；已知立即 PASS 胜；评估迟到时不产生 visits/value；错误 actor、哈希、mask 和概率；回调修改历史/缓存、抛错及返回 Promise；以及输入状态、缓存和 BFS 数组恢复。这些是对测试内容的静态描述，**不是本代理运行通过的结果**。

搜索和证明仍复用同一个项目原生引擎，mock evaluator 不证明真实模型/编码器的端到端兼容；没有真实网络性能、完整异步应用集成、棋力对照、长期任务恢复或产品准入证据。目标训练数据若用于未来产品，仍受仓库版本化防守教师契约及独立准入要求约束。

## 后续适配器及工程收据复核

随后只读检查 `web/tools/native-policy-value-search-evaluator-v1.mjs`（SHA-256 `e1f86a1f54e380ebb55945f1f1270f6f4f4aad49e48ea2c155eb8b23374d2b9d`）。它从原生候选重建 17 维特征和合法 mask，以现有隔离 JS 参考计算，并在 `finally` 恢复规则状态、缓存和 BFS 工作数组；搜索继续单独检查 actor、mask 和概率。普通同步参考输入下未发现新的确定性阻断。该入口依赖调用方传入正确的已固定参考，metadata 和原始 hash 不认证模型来源、seal 或强度。

只读核对 `working/tmp/high-level-ai-20261117/c-search-engineering-receipt-20261118-v1.json`（SHA-256 `ce825f4e5c39fca861b6c033b7be7be277a5e22a13b949505942959b56059e74`）：所列 11 个源码/测试 hash 与当前字节全部一致；两项 Node v22.22.3 检查分别以退出码 0、无 signal 记录 `PASS_NATIVE_POLICY_VALUE_SEARCH_FIXTURES` 和 `PASS_NATIVE_PV_PURE_EVALUATOR_BRIDGE`，耗时约 393 ms 和 262 ms。后者使用手造非零权重和原生 g5 特征、搜索的一次受控模拟；其候选封套中的 seal 是占位值，不是训练收据或 seal 认证。

另核对 `working/tmp/high-level-ai-20261117/c-search-opponent-mutation-20261118.json`（SHA-256 `a36e0edb747e90eaf0c9f0bb209ea567c9ca4c0ad2c051848e2de0db321e8893`）：原源码及测试、变体及变体测试的四项 hash 均与实际文件一致。只读对照显示变体仅将对手节点的 actor 符号选择改为始终使用 root Q，另调整模块引用位置；变体测试除引用位置外相同。收据记载原始测试退出 0，变体退出 1，后者在预期的对手节点重访序列断言处失败。该四次模拟的受控 g5 两层分支支持这个特定对手选择反例，不证明普遍搜索正确性或棋力改善。

以上两份收据是对既有执行记录及文件哈希的复核，本代理未重跑；第一份只列直接/支持源码而非完整依赖闭包。它们没有使用已拟合模型、Torch、产品训练或强度对局，也没有解除原报告的其余限制。
