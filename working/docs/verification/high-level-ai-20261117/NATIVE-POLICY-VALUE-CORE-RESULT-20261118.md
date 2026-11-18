# 隔离 policy/value 核心：数值与目标链结果

2026-11-18。**结果是有限数值和梯度验证通过，不是 C 模型训练或棋力验收。** 本报告只读核对已有收据、源与输入，没有重新运行 PyTorch、模型或原生对局。数值、退出码和实际操作来自原运行记录；核对时数值报告列出的 130 个 source/input 文件当前 SHA-256 均匹配，五份紧凑报告/执行收据与原记录的哈希一致。系统和 GPU 依赖并未完整冻结，JS 模块在数值驱动采集源码哈希前已加载。

## 结构、迁移和六状态数值

新核心共用既有 B 的 relation trunk 与 policy 路径：节点 13→64、两层三关系均值消息，逐点 head 接收点/池化/17 维动作，PASS head 保留原 81 维输入。新增 value head 为 pooled 64→64→1、`tanh` 输出当前 actor 视角的数值预测。PASS 的 17 维向量在该编码契约中是常量 `[0×16,1]`，value 不重复拼入；这不是实测性能提升。模型本身不输入完整 Superko 历史，原生状态、actor 和合法 mask 的真实性依赖上游验证。

父 B 候选原始 SHA-256 `fb8dc0fda61c9b35a0fe6cc6c034a3cc2a6e6a90d66afffa498ee0d36b4d975b`；迁移所得隔离初始化候选 `33a535fb8cee91421f7f9acd912fb917bc22d06fcc837fcbb02f95a73fbb269c`。数值驱动和独立只读审查均核对旧 policy 的 **20 张张量逐项相等**，新增 4 张 value 张量，没有继承父 optimizer/RNG。value2 的权重与偏置初始化为 0；初始 value=0 是中性预测，不是已观察平局、真实终局值或胜率。

固定六个 prepared 状态进行同输入前向：train 3、validation 3；后者三条的 skip 特征为 0.5。它们是已观察开发数据的数值 fixture，未用于本次拟合，也不是独立盲测。六条旧 B 和新 C 的 JS 策略 logits、概率记录为完全相等。下表是数值驱动记录的最大绝对误差，包含普通零末层和独立 **test-only 非零 value 权重**分支，预设阈值 `1e-4`；非零张量没有封装成已训练候选。

| 对照 | logits | 策略概率 | value |
| --- | ---: | ---: | ---: |
| Python CPU 与 JS | 6.7751e-6 | 7.0168e-7 | 6.4165e-9 |
| Python CUDA 与 JS | 4.5960e-6 | 4.6062e-7 | 1.2693e-8 |
| Python CPU 与 CUDA | 7.6294e-6 | 1.1623e-6 | 7.4506e-9 |

驱动另记录 **23 项拒绝检查**：Python 15 项、JS 8 项，包括封套/原文 hash、非零中性末层、张量形状/额外键/NaN、非法 mask、不对称关系，以及非法动作目标质量、负数、非单位和和错误 target mask。数量是两端各自的测试项之和，并非 23 种互不重叠的错误类别。单样本 policy-only/value-only/双 mask 的梯度或 loss 检查通过；批处理按有效数量分别归一化及空集处理尚未实现和验证。

## 损失、梯度与两步控制

在一条固定训练样本上，value-only 虚拟目标 +1 的首步 `value2.bias` 梯度范数为 2，`value1.weight` 与共享 `input.weight` 为 0；这是零末层初始化的预期现象。第二步分别记录约 0.03272 和 0.01054。policy-only 时 4 张 value 参数梯度均为 `None`；两种 mask 同时有效时，记录的 combined loss 在浮点容差内等于两种单独 loss 之和，属于单样本数值检查。

对同一个候选、同一个输入、同一个**虚拟** +1 目标，以 Adam `lr=0.001` 做两步：

| 设备 | 更新范围 | 同一输入最大 policy logit 漂移 | 20 张原 policy/trunk 张量 | value：前 → 后 |
| --- | --- | ---: | --- | ---: |
| CPU | 端到端 value-only 梯度 | 1.83530998 | 有变化 | 0 → 0.01358565 |
| CUDA | 端到端 value-only 梯度 | 1.83531165 | 有变化 | 0 → 0.01358565 |
| CPU / CUDA | 仅 value head | 0 / 0 | 逐元素相等 | 0 → 0.01253211 |

这说明**该单样本两步实验**中共享 trunk 可使 value 更新改变 policy；固定 value head 可在该实验中保留原 policy 参数和该输入的 logits。它不是两种训练方案的强度比较，也不能推断更多样本或长期优化后的表现。两步结果没有导出为候选，且没有测试 checkpoint、恢复或监督。

## 两条真实即时胜证明的 combined loss

上游同源原生桥接核对两个已观察开发前缀，当前 actor 都是 BLACK；各自已核验的立即获胜根集合仅含 PASS，因此 policy target 对 PASS 为 1、root value target 为 +1。未终局或未核验根仍是未知，不能说 PASS 是唯一最优行动。下列 Python 检查**信任上游桥接收据，不在这里重放原生引擎**；它只消费目标并做 combined policy/value loss 和梯度，未执行 optimizer step。

| 输入 | 设备 | 初始化候选 PASS 概率 | combined loss | 初始 value | value2.bias 梯度范数 |
| --- | --- | ---: | ---: | ---: | ---: |
| `long-before-last-5` | CPU / CUDA | 约 0.004107 | 6.4950628 | 0 | 2 |
| `short-before-final-pass` | CPU / CUDA | 约 0.00004844 | 10.9351120 | 0 | 2 |

这里的概率是初始化候选的**策略输出**，不是胜率；两个输入既非训练集补充，也非独立留出。上游证明使用同一原生引擎，不独立证明规则实现。更多证据和两状态 area 见 [即时获胜目标链报告](NATIVE-IMMEDIATE-WIN-CHAIN-RESULT-20261118.md)。

## 原始收据、执行范围和封套修复

旧版 `d577…` 的真实 transport probe 中，初始化 exit 0；Node 将解析后的候选对象重新 `JSON.stringify` 后送回 Python，forward exit 1、`ValueError: Corrupt sealed record`。跨语言重序列化会改变 Python canonical 中的浮点文本，例如 `0.0` 变成 `0`；该失败记录保存在本地 `working/tmp/high-level-ai-20261117/native-policy-value-json-transport-probe-v1.json`，SHA-256 `d9ca2dfa22b7d20393bd36989f627660f4134c146807d6abb12e19b958f1217c`。修后返回原样 `candidate_json` 与其 UTF-8 字节 SHA，forward 先核外层原文 hash 再核原 Python seal；最终数值驱动中原文跨 Node 运输后 forward 子进程 exit 0。没有放宽封套或通过重封掩盖旧失败。

- [数值驱动报告](native-core-20261118/policy-value-numerical-report.json)：SHA-256 `1f883f4701f2893420101a44ed558a03ac99ec99a4418607b686d22c6ad96760`；迁移、跨 Node 原文 forward、CPU/CUDA 梯度及负例三个子进程均记录 exit 0、无超时，外层实际约 36.292 秒。报告及[独立只读审查](NATIVE-POLICY-VALUE-NUMERICAL-INDEPENDENT-REVIEW-20261118.md)列出驱动和输入/源码身份；该报告本身未单独保存完整启动命令行。
- [两步对照结果](native-core-20261118/head-only-contrast.json)：SHA-256 `cb647db69e79800c46da064fc974c42f55f6b54e68323836eaee87a0494089d5`；[实际命令与执行收据](native-core-20261118/head-only-execution.json)记录 exit 0、约 12.142 秒。
- [即时胜目标 loss 结果](native-core-20261118/certified-target-loss.json)：SHA-256 `8cc84154b61a9456de1a212f7110de64309be3cec6e3257bd8767045c461e3fe`；[实际命令与执行收据](native-core-20261118/certified-target-loss-execution.json)记录 exit 0、约 7.241 秒。[桥接报告](native-core-20261118/immediate-encoding-report.json)绑定两个前缀、证明、资格及编码文件。

上述数值驱动使用的 Python 核心 SHA `3ac9b0bf15b300f721be4ed6e7924ea935233d67f5fae3ffa61bad98d4abb679`，JS 核心 `05ff29a6b8f0a2e8348906cb0120a56247ac0e8181bd389ce58e9dc48b41888c`；完整源码与输入身份在原收据中。小型对照的期限检查是合作式，不能抢占单次同步工作，未做强杀恢复演练。原总截止 `1794981188343`（北京时间 13:53:08.343）不因这些检查重置。

目前 C 候选仍为 `UNTRAINED_VALUE_HEAD`、`runtime_admitted=false`；没有正式 C 拟合、训练 checkpoint/恢复证据、新训练后候选、独立棋力或产品准入。后续训练必须分别完成数据资格、来源分组、检查点恢复和独立强度/设备门；不能将本报告的数值 smoke 当作这些门已通过。
