# 隔离 policy/value 核心：数值验证独立只读核验

2026-11-18。**已有数值驱动报告 `PASS_NUMERICAL_FIXTURE_NOT_TRAINED`，其来源、输入和关键汇总与产物一致。** 本次只读检查文件、哈希和报告结构，没有重新执行 Python、torch、模型、引擎或训练。数值误差、梯度及子进程退出码是原驱动记录并由其断言的结果，不是本次重新计算的结果。

## 迁移和输入

独立核对报告中 130 个 source/input 文件的当前 SHA-256，6 条准备数据均与拟合收据的逐文件哈希和身份一致：train 3 条、validation 3 条，三条 validation 记录的连续跳过特征为 0.5。它们是已有开发样本的数值 fixture，不是本次生成的数据、拟合或盲测。

父 B 候选 SHA-256 为 `fb8dc0fda61c9b35a0fe6cc6c034a3cc2a6e6a90d66afffa498ee0d36b4d975b`，新隔离候选为 `33a535fb8cee91421f7f9acd912fb917bc22d06fcc837fcbb02f95a73fbb269c`。新候选记录了父字节哈希和身份，**旧策略的 20 个张量逐项相等**，另有 4 个 value 张量；`value2.weight` 与 `value2.bias` 全为零。新候选仍为 `UNTRAINED_VALUE_HEAD`，`runtime_admitted=false`，且声明未继承优化器和 RNG 状态。独立检查了父、新候选原始字节与各自封套内保存的 body 字节哈希；这不是本任务调用 Python 重做浮点 canonical 序列化，也不单凭 seal 认证父拟合来源。

## 已记录的数值与梯度

驱动记录六个输入上旧 B 与新 C 的 **JS 策略 logits 和概率完全相等**。以下最大绝对误差是驱动对同输入记录的结果，阈值均为 `1e-4`；它们包括普通零初始化和显式 test-only 原始张量的非零 value 分支。

| 比较 | logits | 概率 | value |
| --- | ---: | ---: | ---: |
| Python CPU 与 JS | 6.7751e-6 | 7.0168e-7 | 6.4165e-9 |
| Python CUDA 与 JS | 4.5960e-6 | 4.6062e-7 | 1.2693e-8 |
| Python CPU 与 CUDA | 7.6294e-6 | 1.1623e-6 | 7.4506e-9 |

非零分支由驱动构造独立 test-only 权重并断言至少一个 JS 输出绝对值大于 `1e-6`，不是把非零权重伪装成未训练候选。汇总文件没有保留该分支逐样本输出；本次根据冻结驱动源码和 PASS 记录核对测试条件，未重新算出非零值。普通候选的初始 value 0 只是数值先验，不是平局标签或胜率。

在单条示例的 value-only 梯度记录中，CPU/CUDA 的 `value2.bias` 范数均为 2，`value1.weight` 与共享 `input.weight` 的首步梯度均为 0；policy-only 时四个 value 参数的梯度均为 `None`。两个 mask 同时有效时，记录的 combined loss 与单独 policy、value 两项之和一致。此处只测试单条样本；批处理按各有效样本数分别归一化、空集合跳过等行为仍未实现或验证。

驱动还运行了两个单样本 value-only Adam 更新，未导出更新后的候选。第二步记录的 `value1.weight` 梯度范数约 0.03272、共享 `input.weight` 约 0.01054；相对于更新前，记录的最大 policy logit 漂移为 CPU **1.83531**、CUDA **1.83531**。这表明在该 smoke 中 value 更新经共享主干改变了 policy，不能把双头训练假定为只改 value；也不能从一个样本的两步演示推断正式训练、泛化或棋力影响。

## 拒绝与运行边界

报告记录 Python 15 项、JS 8 项拒绝例，包括错误封套/字节哈希、非零中性末层、形状/有限值、非法 mask、不对称关系，以及非法动作目标质量、负目标、非单位目标和错误的 target mask。迁移、封套原文往返 forward、CPU/CUDA 梯度和负例三个子进程均记录退出码 0、无 signal、未超时；总控报告外层驱动也退出 0，耗时约 36.292 秒。以上是原驱动的记录，本次没有重跑；其 90 秒及原绝对截止是操作间协作约束，每个 Python 子进程上限 45 秒，不能硬抢占同步 Node 工作，未做硬杀恢复演练。

原始目录 `working/tmp/high-level-ai-20261117/native-policy-value-numerical-20261118-v1` 的 `report.json` SHA-256 为 `1f883f4701f2893420101a44ed558a03ac99ec99a4418607b686d22c6ad96760`。四个关键源码 SHA：Python 核心 `3ac9b0bf15b300f721be4ed6e7924ea935233d67f5fae3ffa61bad98d4abb679`，JS 核心 `05ff29a6b8f0a2e8348906cb0120a56247ac0e8181bd389ce58e9dc48b41888c`，Node 驱动 `8f38f64f92403380aecb67e0bdd3898fa1e5736e027274be209b80ac31bc0da6`，Python helper `7ea45f307d0063703347ba992af60d7585353c50a13047c3ae206e2c37dd9e33`。原始报告含完整来源和输入哈希；系统/GPU 依赖并未穷尽冻结，JS 模块加载早于源码采样。

本结果没有形成正式 C 训练、更新后的候选、优化器/RNG 持久恢复、独立棋力或产品准入结论。模型使用的观察和合法 mask 的真实 actor/历史来源仍由上游原生流程负责核验。
