# C 目标持久化准备：工程回归结果

2026-11-18。既有 g5 工程 fixture 记录退出码 0，结果为 `PASS_NATIVE_POLICY_VALUE_PREPARATION_FIXTURES`。这是原八小时实验窗口结束后的单独低成本开发回归，没有续跑该实验，也没有生成新生产数据、运行 Torch、更新模型或评估棋力。

原始命令（工作树根目录）：

```text
node web/web前端/tests/verify-native-policy-value-data-v1.mjs
```

收据记录 Node v22.22.3、开始时间 2026-11-18 06:06:10 UTC、耗时 18.600 秒、退出码 0、无 signal 和 stderr。收据 `working/tmp/high-level-ai-20261117/c-prepare-engineering-receipt-20261118-v1.json` 的 SHA-256 为 `7c541d4ed8bc072d6b375f507a3b298289da21c2b41eb71acbbfc2674d149ae3`。本次只读复核收据和其列出的 11 个当前源文件哈希，均一致；未重跑测试。

- 准备器 `web/tools/prepare-native-policy-value-data-v1.mjs`：SHA-256 `c4660db69dc1f2478bc8b6b6c7859c7109ba5ee382e686dc8de95fa7bb845e37`。
- fixture `web/web前端/tests/verify-native-policy-value-data-v1.mjs`：SHA-256 `1a3dacf205da5f4d0c69d2c4ffb09a5a9dea03c4e4a8edc9fa3e34622019f663`。
- 保存的本地 fixture 目录：`working/tmp/native-target-prepare-fixture-19lbup/`。该目录是测试工件，不是生产数据集。

测试源码与收据对应的覆盖范围包括：顺序分批准备、完成前不发布 index、完整未索引尾记录经源重新验证后接纳、未完成临时文件隔离、STOP 标记、checkpoint 损坏、跳号、损坏孤儿、提前 index、来源漂移和硬链接拒绝。另有 g5 即时胜 proof 消费样例。记录的 `PREPARED_NOT_TRAINED` 只表示这些 fixture 的准备步骤完成。

正常 fixture 的索引记录两条轨迹、共 5 个目标单元：训练侧 2 个、验证侧 3 个。明确允许的真实初始状态跨 split 共享 1 个状态、2 个单元，其中验证侧 1/3；它不是独立验证样本，主泛化指标应排除该共享项。另一个同 split 重复 fixture 保留重复项并报告 2 个重复单元；保留重复会影响样本权重，不能称已经去重。非初始跨 split 重复、跨 split 分组和相同轨迹字节仍须拒绝。

这些中断是**函数内异常注入**，不是对正在运行进程的真实强杀或系统崩溃演练；STOP 只是标记检查。本次也没有验证独立监督、自动重启、无人值守长期恢复或产品准入。源码和测试由本报告作者参与编写，本报告仅核对既有收据、文件身份及测试范围，不是独立规则实现审计。
