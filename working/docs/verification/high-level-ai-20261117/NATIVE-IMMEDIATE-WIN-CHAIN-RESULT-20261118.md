# 即时获胜目标链：运行结果与边界

2026-11-18。既有短测试、五状态成本校准、两个开发前缀的编码桥及损失/梯度检查均记录正常完成。它们验证一条**同源原生引擎**的输入与目标链，不是独立规则证明、正式数据集、训练或棋力结论。本次报告只读复核原始文件、收据及哈希，没有重跑引擎、模型或计算。

## 两项短测试

| 项目 | 运行命令（从本工作树根目录） | 记录结果 |
| --- | --- | --- |
| 一步根证明 | `node web/web前端/tests/verify-native-terminal-root-proof-v1.mjs` | 退出码 0，517 ms；覆盖 PASS 胜负平、自动跳过、超时、异常及状态恢复 |
| 即时胜资格消费者 | `node web/web前端/tests/verify-native-immediate-win-qualification-v1.mjs` | 退出码 0，569 ms；覆盖完整前缀、目标掩码、伪造字段拒绝及输入不变 |

原始收据分别为 `working/tmp/high-level-ai-20261117/native-terminal-root-proof-fixtures-v1.json` 和 `native-immediate-win-qualification-fixtures-v1.json`，SHA-256 分别为 `815a0f9ff230461ca3e9337e6725bee9b1a27d085c2f5540fbf09f10e50e9834`、`1c5fe36e207c8e9d4994b00d0543d7cef6fe9314578cfdbcde4daf720c55f2f1`。原始记录使用 Node v22.22.3；耗时为当次本机记录，不是手机或线上时限承诺。

## 五状态 proof 成本

固定 250 ms 合作式预算，每项从原生新局重建固定前缀；表中 wall time 是一次调用的实测值。UNKNOWN 包含未终局根，不代表平局或最终不能获胜。

| 状态 | 合法根数 | 终局 / UNKNOWN | PASS 一步结果 | 调用 wall time |
| --- | ---: | ---: | --- | ---: |
| fresh-genesis | 19 | 0 / 19 | 未终局 | 15.61 ms |
| c-opening-2 | 23 | 0 / 23 | 未终局 | 15.69 ms |
| long-after-20 | 13 | 0 / 13 | 未终局 | 15.25 ms |
| long-before-last-5 | 9 | 1 / 8 | BLACK 胜，面积 48:6 | 58.52 ms |
| short-before-final-pass | 42 | 1 / 41 | BLACK 胜，面积 19:2 | 49.49 ms |

五项均记录 `restored=true`、无超时。这里 `checked_roots` 表示已得到行动后状态哈希；一般情况下它也可能包含行动后超时的 UNKNOWN，不能等同于已证明终局数。根报告中的 `NO_IMMEDIATE_WIN_PROVED` 表示没有证明即时获胜，不表示证明不存在获胜或长期获胜行动。

原始目录 `working/tmp/high-level-ai-20261117/native-root-proof-calibration-b2293a54-ec88-4c3c-a1bf-9501304cfdf3/` 的 summary SHA-256 为 `c6babf8a3c57615a8ffc52a5a7f3f2c5930ccdc6c6a2e913986f2e17624e052a`。本次核对协议哈希和五项 raw 哈希与 summary 一致。执行入口为 `node working/task/high-level-ai-20261117/calibrate-native-root-proof-20261118.mjs`；其原授权截止为 UTC 2026-11-18 05:53:08.343，截止后入口会拒绝启动，故该命令不授权追加运行。

## 两条前缀至编码

两个前缀来自既有开发局，均以 BLACK 为当前行动方。资格消费者从新局重放前缀并对声称终局根再次执行及计分；编码使用与实验室 decision 相同的 16 个行动特征加 PASS 标记，结果记录为 67 个动作位置、每动作 17 维。

| 前缀 | 状态 SHA-256 | 合法根 | 已核验即时获胜根 | proof 记录时间 |
| --- | --- | ---: | --- | ---: |
| long-before-last-5 | `1135e928d672e464b0222130eb7d6a0f08399dbee294823481738a6942647d9e` | 9 | PASS（66），面积 48:6 | 74.16 ms |
| short-before-final-pass | `db979df25a05bd3fd343fcbebf1af84542fc562b111fae7bd2aa8b7076b71821` | 42 | PASS（66），面积 19:2 | 82.95 ms |

两项本次记录中已核验获胜集合均仅含 PASS，故目标为 PASS one-hot、根 value +1。此处的 1 是**已核验即时胜根集合的均分权重**，并非胜率，也不排除未终局根是其他最优行动。另一次已记录的近似搜索在第二个状态、250 ms 与 1000 ms 下均未尝试 PASS，报告的 PASS 概率均为 0；该对照说明预算和根访问顺序可以遗漏已存在的即时胜，不是独立强度比较。

桥接 raw 位于 `working/tmp/high-level-ai-20261117/native-immediate-encoding-937f7138-1427-4bff-addf-3d3f9eb81009/`，report SHA-256 `eadeb7755b1cb44ed6037e78a07cf88d113d8f9d640968eab6f2ef25d3383516`，protocol SHA-256 `2df48abda0d5c27cb313ff9b58dc74074cc65f12de5aae29cd4e1a86b008a916`。本次核对每个 prefix、proof、qualification、encoded 文件的八个字节哈希，均与报告一致；驱动记录 proof 前后状态、缓存和 BFS scratch 恢复，编码前后序列化状态不变，mask 一致。桥接入口为 `node working/task/high-level-ai-20261117/verify-immediate-target-encoding-20261118.mjs`，同样受上述原截止约束。

## certified-loss 短检查

已有执行收据记录退出码 0；raw 状态为 `PASS_LOSS_GRADIENT_NOT_TRAINED`。它消费上述两个桥接样例，在 CPU 与 CUDA 上各做一次 combined policy/value 损失及梯度检查，四项均记录初始 value 预测 0、value2 bias 梯度范数 2、`optimizer_step=false`。

| 前缀 | 设备 | 候选输出的 PASS 概率 | combined loss |
| --- | --- | ---: | ---: |
| long-before-last-5 | CPU / CUDA | 约 0.004107 | 6.4950628 |
| short-before-final-pass | CPU / CUDA | 约 0.00004844 | 10.9351120 |

这些概率是所用初始化候选在两个输入上的策略输出，并非胜率；检查没有优化器更新或导出新候选。该 Python 检查信任上游桥接产物，不再次运行原生规则。raw SHA-256 `8cc84154b61a9456de1a212f7110de64309be3cec6e3257bd8767045c461e3fe`；执行收据 SHA-256 `da812267ef0d8859f7b4ac5c06b635e9d95c88e7f221d24cfc947bbed0fc1626`，其中保存 Python 可执行文件、完整参数和输出路径。报告引用的四项源码、九项桥接工件、候选与数值报告哈希本次均核对一致。

## 目标类型矩阵

| 类型 | 来自什么 | 数值或策略的含义 | 限制 |
| --- | --- | --- | --- |
| episode terminal | 完整自然终局轨迹 | 依每个决策当时 actor 映射最终胜平负 | 截断不填终局值；不是搜索访问或教师深度标签 |
| immediate proof | 当前根一步即自然终局 | 仅对已核验即时获胜根均分 policy，根 value +1 | 未证根为 UNKNOWN；不证明唯一最优或穷尽所有最优 |
| approximate visits | 有限预算近似 rollout 的已完成自然终局计数 | `N_completed / ΣN_completed` | 受动作顺序、截断和完成条件影响；不是无偏胜率或证明 |
| untrained prediction | 初始候选模型对编码的输出 | policy 概率与 value 预测 | 模型输出不是原生规则证明、经验胜率或正式强度 |

## 证据身份与审计范围

主要源码 SHA-256：根证明 `12fd7733b102d5378be817e4b19dcce0bc6b9f4a4b233f1d3e5cff0d3d83fba2`；资格消费者 `c7b529bac250376d36c8c8f0e9575551b721f4cacbeb75bcaac2615e2a9b8b90`；损失检查 `b5a55875e96fa50a468a881449cedea1eac918cc21702fcdc5d93c38656814a0`。固定配置与 checkpoint 的 SHA-256 分别为 `a1a770cc67209f24eb4e4c054459d1ae058ca257ce6cf94ee065659d547c1441`、`c1faf585ada428720c3d67f0b1546579b3a5fc29754c000ee92ee0c5f25e90f7`；前缀中的 source 字段是自报声明，不能单凭格式认证来源。

已存在的 [即时目标与双头核心独立只读核验](IMMEDIATE-CORE-BRIDGE-INDEPENDENT-REVIEW-20261118.md) 对桥接和 loss 有额外静态核对。本报告作者参与了根证明、资格消费者和桥接驱动编写，因此本次只读核对并非独立实现审计；它检查文件身份和已有记录，不替代另一套规则实现、设备复测或故障恢复演练。原始轨迹、候选和执行树仅保留在本地，两个开发样例不构成独立留出集，也没有回灌为训练数据。
