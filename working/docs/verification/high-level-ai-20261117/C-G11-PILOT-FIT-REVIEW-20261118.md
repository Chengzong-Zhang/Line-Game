# C g11 pilot 拟合只读核查

2026-11-18。检查结果：**拟合收据、候选、父候选和数据身份一致，未发现本次所查范围内的阻断**。这是 8 局自然终局数据上的小规模 pilot；拟合完成不等于棋力验证、设备验收或产品准入。候选仍标记 `FIT_PENDING_STRENGTH_VERIFICATION`、`runtime_admitted: false`。

## 拟合与权重

- 配置为 g11、CUDA、head-only，batch 32、学习率 0.001、value 权重 1、policy 权重 0。收据和候选一致记录完成 100 次 value 更新、0 次 policy 更新，累计抽取 3,200 个自然终局 value 标签；进度记录为 100/100。监督状态记录 `COMPLETE`、1 次 attempt、0 次异常退出。更新次数是所存记录，不是本次重新运行得到的结果。
- 将已封口候选和未训练父候选的 24 张张量逐项比较：**20 张 trunk/policy 张量的 48,514 个 float32 标量逐位相同**；四张 value 张量均有变化，共 2,492/4,225 个标量变化。训练收据中的单个 anchor policy logit 最大漂移为 0；本次没有重新计算 logits。
- 数据索引有 8 条记录、351 个决策，train 172、validation 179。主验证排除跨划分共享 genesis 的 4 条 validation 决策后，使用 175 条 value 决策；记录的 MSE 为 **0.9527346890**。整体 179 条 MSE 为 0.9527456044，共享 genesis 4 条 MSE 为 0.9532231539。各记录的 value loss 有限且在理论范围 [0, 4]，本次没有重新推理或复算 loss。

## 身份与边界

候选和父候选的 Python 封口有效；逐字节复核收据绑定的 config、manifest、prepared index、parent、candidate、checkpoint，8 个 prepared 文件的哈希与索引相符，收据所列 24 项源码或运行时文件当前哈希均相符。进度与监督状态封口有效。检查了准备数据的标签掩码、终局 value 范围与验证计数；没有独立原生重放规则、解码 PyTorch checkpoint、复算模型预测或 loss。源码哈希和封口证明当前字节一致性，不证明外部来源真实性。

| 工件 | SHA-256 |
| --- | --- |
| 拟合收据 | `78fb74376b4adb28a287321a6fa0f7cae8549b83e0ecc5d941d5d09e9619b90e` |
| 配置 | `5c2036a035ed0dce75a3f65859fdd8966c4762d7f70e8a2b41022886dbc1006b` |
| 数据 manifest | `bae7aa3fdcd7179d7cb7fec7908104ae897b27cdbcb4ff3119b8a1b34ddd952e` |
| prepared index | `985142ceea15798481f5c7405a870e8df2d730003f080863a116f02fdcf18a65` |
| 父候选 | `33a535fb8cee91421f7f9acd912fb917bc22d06fcc837fcbb02f95a73fbb269c` |
| 拟合候选 | `44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9` |
| checkpoint 原始文件 | `eecca08c3d1361d0a2763b544df44b9cbb66c374ea343262fef24267b1ce7bd4` |

数据构成和重复状态的限制见同目录 `C-G11-PILOT-DATA-REVIEW-20261118.md`。本次核查使用 Python 标准库只读解析、哈希、float32 位模式比较及计数，没有导入 Torch，没有新训练、采样或搜索；对阵结果需另行核验。
