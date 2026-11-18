# C 数据准备与可靠训练：独立静态复核

2026-11-18。复核范围为隔离的 native policy/value 数据准备、Python 训练器、Node 控制器和非零 value 数值参考。本代理只读源码与既有收据，未运行测试、Torch、训练、对局或评估。作者在并行修订，以下结论只适用于所标识的阅读快照，不是最终发布或长期任务准入证明。

## 结论与发现后的修改

本轮反方检查发现的以下具体问题，在随后阅读的代码快照中均已有对应修正；这些修正尚不能替代进程级故障演练。

1. **同一划分内重复状态的接口不一致。** 准备器保留并统计同一 split 中的重复完整状态，早期 trainer 却一律拒绝非 genesis 重复。修订后 trainer 按规范化完整状态记录 split，允许同 split 重复，仅在跨 split 时要求双方都是 manifest 明示、实际决策零的 genesis，并核对 index 的重合数及比例。主验证指标排除实际跨 split 共享的 genesis，另列共享部分；共享开局是既有协议的显式例外，不证明来源独立。
2. **value 损失未启用却可能标记已训练。** 早期 joint 配置允许 `valueWeight=0`，但依然按 batch 的 value mask 累计 `value_updates`，从而可能将策略独训候选标作 `value_head_trained:true`。后续配置强制 value 权重为正，更新计数也检查正权重；合成测试源码包含零权重负例。优化更新的存在不代表棋力提升。
3. **完成后再次验收会改写 checkpoint。** 早期路径重启 Python，对完成态重新构造参考网络、消耗 RNG 并重写 checkpoint，使已有 receipt 的 checkpoint hash 不再一致。后续 trainer 对 COMPLETE 状态只读核查输入、checkpoint、optimizer、RNG、candidate 和计数后返回；controller 对已有 receipt 只读核对冻结证据并返回，COMPLETE 但缺 receipt 时调用 Python 的只读分支补记。该修复是代码路径静态结论，尚无本代理的真实 Torch 重入收据。
4. **外层与内层锁的端口范围可能碰撞。** 两者此前使用不同哈希但同属 40000–59999，同一 run root 仍可能自锁。后续 controller 外层使用 20000–39999，准备器和 Python 内层使用 40000–59999；锁冲突应安全拒绝。同一套接口仍需实际并发与进程生命周期演练。

## 接口和资格边界

- 准备器按冻结 manifest 顺序处理，核对原轨迹和 proof 字节、固定的源码身份及输出状态；已提交记录由 checkpoint 绑定。单个未登记的完整尾记录须重新从源资格化并逐字节比较后才能采纳，临时尾文件隔离，多余或非连续记录拒绝。输出保留 `test_only` 与 `runtime_admitted:false`；期望哈希和来源声明的可信选择仍由调用方负责。
- Node controller 将仓库内相对源码哈希传 Python，Node/Python 运行时另列绑定；准备进度镜像的标量字段、阶段和计数与 Python progress 契约相接。正常完成时 Python stdout 报原始 candidate SHA，controller 再核 candidate、checkpoint 文件名、状态及 receipt 关联。Python 封套 helper 对嵌入 body 的原始字节核 hash，避免 JS 浮点重序列化；它不认证来源，也不独立证明 Python canonical 格式。
- 完成态只读校验还检查验证分组、mask 对应样本数、有限 loss 和 head-only 的 policy 参数不变；controller 快速复核绑定现存 receipt 与 checkpoint 字节及 payload hash，但不自行解码 Torch payload 或证明训练来源。绝对截止时间属于运行 identity；代码不能自行认证聊天中的授权，新任务仍须有独立授权和运行门。
- trained JS 数值参考的两层邻接均值和关系消息、池化、点/PASS 策略及 `tanh` value 计算，与冻结旧参考的对应前向公式静态一致；它不调用 test-only 导出。原始字节固定与结构校验不等于 seal 来源认证、强度验证或产品准入。

## 已有工程收据

只读检查 `working/tmp/high-level-ai-20261117/c-prepare-engineering-receipt-20261118-v1.json`：收据 SHA-256 `7c541d4ed8bc072d6b375f507a3b298289da21c2b41eb71acbbfc2674d149ae3`，记录 Node v22.22.3、耗时 18.600 秒、退出码 0、signal 为 null、stderr 空和 `PASS_NATIVE_POLICY_VALUE_PREPARATION_FIXTURES`。收据列出的 11 个源码/测试 hash 与本次检查时文件全部一致；其中准备器为 `c4660db69dc1f2478bc8b6b6c7859c7109ba5ee382e686dc8de95fa7bb845e37`，测试为 `1a3dacf205da5f4d0c69d2c4ffb09a5a9dea03c4e4a8edc9fa3e34622019f663`。

该收据仅支持 g5、有界的数据持久化工程回归；故障是函数级注入，不是独立 supervisor 下的真实进程强杀。原生源重放仍使用同一项目引擎。它不涉及新生产数据、Torch、优化器、长期训练、独立规则或强度。

## 审阅快照与剩余门槛

以下为读取时的 SHA-256；并行修改后的字节应重新绑定证据：

| 文件 | SHA-256 |
|---|---|
| `web/tools/train-native-policy-value-v1.mjs` | `946441dd66d66bf28e8c0c270e6e844e0f80ab39640439beb9269db8026d03da` |
| `web/tools/python-candidate-envelope-v1.mjs` | `e09dee7eb6963e57877d7dfc83dffc7a3e260d7c918935ed5fcc21d70e46e549` |
| `web/tools/train_native_policy_value_v1.py` | `7de165f5c6bc5af9d243fdfb3218ee51a74f72e792aea558459280f37862c21b` |
| `web/tools/verify_native_policy_value_training_v1.py` | `c7f6e4d82bc7017e2f710df427af9dcd63bd622ebabe651277cc4e4bf1bf9bf0` |
| `web/tools/native-policy-value-trained-inference-v1.mjs` | `f222dced3c33622165a1d84014c9c6a9110cbe99be74d91135335efa3c3a200a` |
| `web/web前端/tests/verify-native-policy-value-trained-inference-v1.mjs` | `993411f7726e32418669a03b75a11c41dbee5348d0e86f36c0f2cdd7b3810a13` |

Python 训练 fixture 的合成样本和函数注入仅是测试设计，本代理未执行。即便控制器的合成数值、合成 checkpoint 或无 Torch 准备测试通过，也不能作为真实 Torch payload、真实数据训练、独立监督、进程树强杀或恢复等价的证据。长期任务启动前仍需在授权的新预算内完成实际恢复、互斥、暂停/停止、故障与损坏拒绝演练，并分别完成来源、强度和产品准入核验。训练、验证损失和技术恢复结果均不构成棋力结论。

## 后续授权窗口：合成 Torch 恢复工程检查

后续用户授权了新的独立十分钟 CPU/GPU 工程检查窗口；旧实验截止时间没有改变。本代理仍未执行 Torch，而是只读核对了 `working/tmp/high-level-ai-20261117/c-engineering-window-20261118-v1/` 下的协议与运行收据。协议 SHA-256 `ee984a0150e2db8ff4433c20bdfb5dbdbece9d14c475c036a5b60b1d8ef6f8e6`，固定 2026-11-18 14:54:52.103 至 15:04:52.103（北京时间），单 worker 上限 60 秒；`synthetic-fixture-attempt-1.json` SHA-256 `8574a4fb3f1d2381f51f6370b451bd16686a4c6a7d0bafb47577e43cdc973b80`。收据绑定的协议、命令和 7 项源码/解释器 hash 均与当前字节一致，记录退出码 0、signal null、6 tests / 43.081 秒，外层耗时 53.516 秒。

收据列出的保留根目录确有 CPU 与 CUDA 各自的 `head_only`、`joint` 四组，每组包括一次完整运行和 `interrupted-0` 至 `interrupted-3` 四个恢复分支；各分支最终 checkpoint、candidate 和 step 2 的 COMPLETE progress 均存在，且各分支 candidate 字节与同组不间断候选一致。CUDA 候选元数据记录 RTX 4060 Laptop GPU 与 Torch 2.7.1+cu118。测试源码对四种函数注入后恢复的完整 checkpoint 状态树作对照，并对完成态以零预算、模拟时间越过 deadline 且禁止构造模型和优化器的条件检查只读返回。

这些是合成 g5 输入和函数抛错恢复；中断分支的最终 checkpoint 已由恢复过程覆盖，保留目录不能独立重建注入瞬间。此结果不证明真实进程树强杀、独立监督恢复、原生轨迹来源、真实产品拟合、棋力或设备准入。

## 后续前向对照与监督入口阻断

已只读核对 `working/tmp/high-level-ai-20261117/c-engineering-window-20261118-v1/trained-parity-summary.json`，SHA-256 `c1c9b70bea1e689f9392c20fb438da0502e05393694e5be6cfb54826eef54ff6`。摘要记录在固定窗口结束前完成四个合成恢复候选、三个输入、CPU 和 CUDA 的 24 行前向对照；6 项源/解释器 hash、协议 hash、4 个候选原文与 request/response 绑定、3 个样本来源文件 hash 和 response 中请求 hash 均与现有文件一致。三个样本的 Python canonical hash 亦经标准库重算核对。

24 行 CPU/CUDA value 均非零；用摘要保留的 JS value 和对应 raw response 重算，各组最大 value 差与摘要一致，总最大为 `7.945640829315481e-10`。摘要记录的 logits、probabilities 和 value 最大绝对误差均小于 `1e-4`，其中全项最大为 `3.609043042196447e-8`。**现有摘要未保留完整 JS logits/probabilities 数组**，因此本次只核对了这些误差的记录及其汇总，不能仅凭现存 raw response 独立重算那两类差异。本代理未执行 Torch 或 JS 模型前向。

三个输入中一个来自合成恢复 fixture，另两个来自原生 g5 工程 fixture；四个候选均来自合成恢复训练，并非原生训练闭环。原始 response 文件没有在该摘要中单独列出文件 hash，以上是文件间绑定与记录核验，不能升级为外部来源认证。数值对照不证明完整规则表示、搜索表现、棋力或产品准入。

**当前仍有首次受监督启动的确定性接口阻断。** `web/tools/supervise-three-player-job.mjs` 为相同 run root 先执行递归 `mkdir`，而 `web/tools/prepare-native-policy-value-data-v1.mjs` 的 fresh 路径随后对该目录再次执行独占 `mkdir(runRoot)`；因此正常首次受监督调用会遇到 `EEXIST`。已有 prepare-only 工程检查不能替代这一真实 supervisor 入口。须修复两者对预创建目录及既有监督证据的契约，并以不启动新训练的有界工程反例验证；在此之前不能宣称该监督训练链可启动或通过长期恢复门。
