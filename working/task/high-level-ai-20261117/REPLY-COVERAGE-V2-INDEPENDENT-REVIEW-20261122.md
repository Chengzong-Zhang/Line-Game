# 对手回应覆盖 v2、探针与登录恢复：独立检查

## 结论和适用边界

在固定的合成测试范围内，未发现对手回应覆盖的实现阻断；尚无真实模型推理、完整对局或棋力提升证据。探针 v3 计划通过只读校验，重放得到的两个真实后续回应与输入匹配，但当前没有推理结果。v3 训练循环仍使用 `native-pv-puct-v1`，搜索 v2 接入独立探针；不能将训练循环结果解释成开启 v2 回复覆盖的验证。

## 搜索逻辑的交叉检查

- 在实际 depth=1 且 `node.actor !== rootActor` 时覆盖；同一行动方因自动跳过继续行动时不会误称对手。现有测试使用 11 路原生自动跳过局面和双方先手 fixture。终局 PASS 不生成虚构的回复结点。
- 零时间预算的独立反例：返回 `LEGAL_FALLBACK`、0 次 evaluator、0 次 simulation，全部 root visits=0、回应 `NOT_EXPANDED`。零模拟但仍有时间与此不同：可以评估根先验并返回 `PRIORS_FALLBACK`，但仍无访问统计。
- 截止后完成的叶评估不会提交 visits；异常会恢复原状态。现有 fixture 检查超时、抛错、修改历史、缓存和状态恢复，不能据此概括所有原生状态。
- 覆盖选择允许 prior=0，完整 fixture 遍历所有回复（含 PASS）。独立反例再推进一次：所有 7 个回复各访问一次后，普通 PUCT 在近零 `cPuct` 下再次选择 root 视角 value 更低的最后一个真实对手回复；因此在该实例中 `best=-Infinity` 没有沿用覆盖阶段的 prior 阈值。命令 `node working/tmp/review-puct-coverage-20261122.mjs`，退出 0；零预算命令 `node working/tmp/review-zero-budget-20261122.mjs`，退出 0。
- 关闭选项时，搜索路径与 v1 diff 只有新增布尔分支；已有静态时钟测试对双方先手、不同深度/节点/根覆盖等检查了核心输出相同。输出 schema 和额外 diagnostics 不同，且真实墙钟下新增输出成本可能改变整个调用的外部时序，不能称整个 API 或实时成本逐字等同。
- `budget.elapsedMs` 在 `opponent_replies` 构造及 finally 恢复之前采样；新增诊断按已展开根/回复数分配对象，最大规模随根数乘回复数增长（11 路最多约 67×67 个候选记录），即使 OFF 也会构造。该时间不能代表调用完整墙钟延迟；目前无性能实测。回复节点诊断未另给 child 状态哈希，追溯依赖根完整状态、动作和冻结引擎，不应将其作为独立证明。
- `node web/web前端/tests/verify-native-policy-value-search-v2.mjs` 退出 0。所查 v1 SHA-256 `fca9b78602a9351c1ce7e1e95ca3fd18c7e796ada3dbecbfe5ba338035f8a6b8`，v2 `62ccf0dbac6eff2f5f73f8d30c13b01dde6a145f47caf56dbafed6c61fc0b459`，测试 `e4c102927f512b57b22ae6dfd6a04cdc9e2b1f5979c49cc2476f4b74cc989e9c`。

## 独立探针

最终计划 `working/tmp/high-level-ai-20261117/opponent-reply-probe-20261122-v3/plan.json` SHA-256 `04956c64dee0e95710167dc888c8f921b95d9b3bd353e9a0fc6def4ec7ce05bd`。以该 hash 运行 `node web/tools/native-opponent-reply-probe-v1.mjs --check --run-root "working/tmp/high-level-ai-20261117/opponent-reply-probe-20261122-v3" --plan-sha256 04956c64dee0e95710167dc888c8f921b95d9b3bd353e9a0fc6def4ec7ce05bd` 返回 `CHECK_OK_NO_INFERENCE`，并无 results 目录或模型推理。

独立 `node working/tmp/review-probe-witness-20261122.mjs` 从冻结 screen 配置与棋谱逐步核验双方 actor、before/after hash、合法落点，再比较输入字节；v3 两份 input 与此脚本所查 v2 输入哈希完全相同：

| 局面 | 原决策 | 实际后续回应 | 根索引 → 回复索引 |
| --- | --- | --- | --- |
| transfer-1, BLACK profile 1 | WHITE [4,4] | BLACK [7,2] | 42 → 28 |
| transfer-1, BLACK profile 2 | WHITE [7,0] | BLACK [2,7] | 7 → 58 |

代码静态检查：运行前和每单元前校验新授权及截止，worker 动态加载模型模块之前也校验；`TIMEOUT` 单独保存并跳过已有单元，不等于覆盖完成；每单元 seal 后采用 hard-link 创建而不覆盖，ERROR 停止后续。已有 receipt 验证只校验封套和主要身份，不能替代对真实数值质量、结果语义的独立复核。旧 v2 计划校验时因来源脚本后续变化而正确拒绝，保留为开发证据；最终 v3 是新计划。由于未执行真实推理，未声称调用超时/重启可靠性或比较结果已实测。

## 循环 v3 与恢复 guard

新增 `working/tools/resume-native-generalization-login-v3-20261122.ps1`：仅接受同 master 下 `generalization-loop-v3`、`compute-window.json`、`owner-training-direction.json` 及精确 scope `native-pv-generalization-v3`，核对文件 hash、job/config 绑定、source pins、sealed 父子状态与 supervisor source/runtime 身份，截止不超过原授权且窗口最多 10 小时；父子 STOP/PAUSE、终态和活 supervisor 阻断自动恢复。自动恢复不传 `--resume`，不创建授权、不注册任务；读取与启动之间仍存在一般竞态，由 supervisor 再次核查 marker、身份及截止并持有独占锁。可执行的 `-SelfTest` 在 Windows PowerShell 和 PowerShell 7 分别返回 `SELF_TEST_PASS`、24 cases，覆盖决策、精确命令行真假例、source 修改导致身份变化及密封状态损坏拒绝。未构造新窗口、模拟真实登录或执行实际恢复，因此完整 grant/job 绑定及启动路径尚需将来在隔离 fixture 端到端检查。guard SHA-256 `000b55db057da0ae081d9df724c673fa5bc8deb6a41b8550cc56c2aff9cdd7ce`。

`prepare-native-generation-v3.mjs` 现已更新为同一精确 scope 和 10 小时上限。实际运行还须新授权和完整的独立恢复验证，不能使用过期窗口。
