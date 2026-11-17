# Greedy 模拟落子自动跳过审计（2026-11-17）

结论：撤回此前将 Greedy 的 `skipLeafAutoSkip` 本身标为已证实 bug 的判断。当前 classic Greedy 只对落子后的旧启发式打分；在所审查调用链中，原生自动跳过与跳过该步骤保留此启发式读取的棋盘、边、历史、玩家集合和规则输入。它们的行动方、连续跳过数和终局标记确实可以不同，但旧 `evaluate` 不读取这些字段。没有在本次确定性样例中发现可归因于该 shortcut 的评分、排序或状态泄漏差异。不建议为此修改共享核心。

范围与依据：`AIEngine.js` classic `GreedyAI.getTopMoves` 按合法落点排序并最多估值 20 个；root-v2 直接委托 `RootModeSearch`，不在此结论内。`evaluate` 包含节点、线、可达域、连通性和对敌线的 `_evaluateMove` 合法性探测；后者临时设置行动方并恢复，依赖 Superko 历史、棋盘、边、存活/认输和顺序。`playMove` 在 `_checkAndAutoSkip` 前已插入相同历史哈希、移动棋盘及边。`_checkAndAutoSkip` 只根据合法性探测更新行动方、连续跳过及终局；其探测有 finally 还原。Greedy 开启 replay batch，因此两条路径均不更新领地缓存，也不在旧估值中读取缓存。正常行为依赖引擎和合法性探测的既有契约，不能外推至修改这些实现后的版本。

测试：`node web/web前端/tests/verify-greedy-transition-20261117.mjs`。5×5 双人三角的 086 原生合法前缀，比较每个已排序候选在原生/shortcut 下的旧启发式值与完整候选排名（不设 deadline）；覆盖 v3 开局、同一行动方续走、自动终局、主动 PASS 后局面、v1/v2 开局。强制跳过例 [2,2] 原生 BLACK/1/nonterminal、shortcut WHITE/0/nonterminal，分数均 254；终局例 [0,4] 原生 BLACK/2/terminal、shortcut WHITE/0/nonterminal，分数均 319。六组分别比较 6、5、1、6、6、6 个候选，均一致。通过 `_captureReplayState` 比较包含缓存的恢复，并注入估值及进度回调异常，检查状态、replay 标志和自动跳过方法恢复。

PASS 边界：classic Greedy 自身只枚举落点，不以 PASS 作为候选；主动 PASS 局面只验证其后的落点评分，不能证明 PASS 策略完整。Worker 另有立即获胜 PASS 检查、进度回退和战术覆盖；本测试不验证完整 Worker/界面、root-v2 或所有多人/形状状态。比较没有 deadline：实际 deadline 下两种路径运行成本不同，可能影响处理候选数量与最终动作，不能据此声称限时选招逐次等价。本次没有性能计时或批量对局。

终局旧启发式并不使用真实赢家/离散面积，选择质量可能存在问题，但这与是否执行 auto-skip 是不同假设；本实验未评价其棋力，且 terminal 例只有一个落点。也不能把已覆盖样例称为全局形式化证明。

来源：AIEngine.js SHA-256 `ab0419d7ca214b29394bcf6a1af613d59381fd42feec8a90051d92da248df2dd`；GameEngine.js `ef2cba5ab7abad06d895ef0b243249cb1ecfb41c670c27dd0baa914f1707aeb4`；测试文件 `85028436687e9ba454fc98a774f5d32396205ec8170631f3ff6e4d2e19bb9e0a`。

## 提交字节复验

上面的测试 SHA 对应首次执行时的 CRLF 工作字节。提交 `98899225` 按仓库规范保存 LF，测试 SHA 为 `5ebf9cb8e13e7ac2a8b85e1a93f53db9b7ff0e7b5569b9e11e4ecf40630b13eb`。总控将工作文件规范化到相同 LF 字节，确认与 Git blob 完全相等，并以相同命令重跑退出 0，约 0.35 秒。AIEngine 源码 SHA 保持上述值。补充收据见 `GREEDY-COMMITTED-BYTES.json`，首次工作源码及日志保留本地，结论范围继续按原审计读取。
