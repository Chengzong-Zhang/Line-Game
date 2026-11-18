# 即时终局目标与双头核心：独立只读核验

2026-11-18。本次只读核对已有控制实验、根证明校准及两个编码桥接结果的来源、哈希和元数据，**没有运行原生引擎、模型、torch 或训练**。结果是工程验证，不构成新对局、训练集、独立规则证明、恢复验证或棋力结论。

## 双头更新控制

head-only 对照报告 SHA-256 为 `cb647db69e79800c46da064fc974c42f55f6b54e68323836eaee87a0494089d5`。其中 6 项来源、候选、单个输入样本及先前数值参考报告哈希均与现有文件相符；脚本对 CPU 与 CUDA 分别做两步、同一条训练样本上的虚拟 `+1` value-only Adam 演示，不导出更新后权重。

| 模式 | 记录的 20 个策略张量 | 同输入最大 policy logit 漂移 | value 变化 |
| --- | --- | ---: | --- |
| end-to-end，CPU | 有变化 | 1.83530998 | 0 → 0.01358565 |
| end-to-end，CUDA | 有变化 | 1.83531165 | 0 → 0.01358565 |
| head-only，CPU/CUDA | 逐项相等 | 0 | 0 → 0.01253211 |

end-to-end 的记录值与先前数值报告中同一 fixture 的漂移完全一致。源码中 head-only 冻结非 value 参数，并检查 20 个旧策略张量的 `torch.equal` 与同输入 logits；由于更新后权重没有导出，本次只能核对该已冻结脚本与报告的断言记录，不能不运行 torch 就再次逐张量比较。两步演示说明共享主干可能改变 policy，head-only 在该样本和该实现中保持了 policy；不证明正式训练、泛化或棋力影响。输入的 `+1` 是诊断用虚拟目标，不是已认证对局结论。

## 即时证明与编码桥接

根证明校准报告及 5 个 raw 记录的来源哈希和计数一致。对 `short-before-final-pass`，250 ms 调用记录约 49.49 ms，42 个根均已有后继哈希；其中 PASS 是唯一**已证明的即时终局根**，value 为 +1，另外 41 根为 nonterminal UNKNOWN。它不证明这些未知根长期不能获胜，也不证明 PASS 是全局唯一最优动作。

两个已观察开发前缀经同一原生引擎生成 proof、资格目标和 17 维动作编码。独立核对 protocol、8 项直接来源、13 项静态相对 import 闭包，以及每个前缀的 prefix/proof/qualification/encoded 四个 raw 文件哈希；对象中的状态身份、actor、合法 mask、已验证终局与输出 target 相互一致：

| 已有前缀 | actor | 合法根含 PASS | 已核即时获胜根 | 假设 PASS 后原生面积 BLACK:WHITE | 记录的 proof 时间 |
| --- | --- | ---: | --- | --- | ---: |
| long-before-last-5 | BLACK | 9 | PASS，索引 66 | 48:6 | 74.16 ms |
| short-before-final-pass | BLACK | 42 | PASS，索引 66 | 19:2 | 82.95 ms |

两条 qualification 均记录 `target_kind=native_immediate_win_proof-v1`，本次已验证获胜集合均只有索引 66，因此当前 policy target 在 PASS 上为 1、根 value 为 +1；这只是已证明根的均分策略，不排除 UNKNOWN 根也是最优。编码 mask 与 proof/qualification mask 一致，均为 67 个位置、17 维动作特征，PASS 特征为 16 个 0 加 1。原驱动记录 proof 前后完整状态及缓存恢复，编码前后序列化状态不变；本次没有再次执行这些操作。

qualification 短 fixture 的现有收据记录退出码 0、耗时 569 ms；来源包括 qualification 源 `c7b529bac250376d36c8c8f0e9575551b721f4cacbeb75bcaac2615e2a9b8b90` 与测试 `f23c196283ea36355b3c57ead99a256532de9e8f1e49a1a45c8a027fa118dd13`。资格消费者依原生规则重放显式终局根，输入的生成器/config 来源字段仍是自报，不能视为来源认证。

## 已认证目标的损失与梯度 smoke

另一个已执行的短检查消费上面两个桥接产物的实际即时获胜 PASS 目标，而非前述虚拟 `+1`。其记录状态为 `PASS_LOSS_GRADIENT_NOT_TRAINED`；两状态分别在 CPU 和 CUDA 上调用 combined policy/value `grad_smoke`，四条记录均为初始 value 0、`value2.bias` 梯度范数 2、`optimizer_step=false`。本次只读核对 raw 报告、4 项源码、9 项桥接工件、候选和前次数值报告哈希，未重跑前向或梯度。

| 已有前缀 | 设备 | 已记录 PASS policy 概率 | combined loss |
| --- | --- | ---: | ---: |
| long-before-last-5 | CPU | 0.0041069984 | 6.49506283 |
| long-before-last-5 | CUDA | 0.0041069980 | 6.49506283 |
| short-before-final-pass | CPU / CUDA | 0.0000484435 | 10.93511200 |

这两个目标均为 PASS 的 one-hot policy 和根价值 +1；仅用报告中的概率与初值独立作算术检查，`-ln(PASS 概率)+(0-1)^2` 与各记录 loss 的差均小于 `2.3e-7`。概率是该初始化候选对所编码状态的 policy 输出，不是 PASS 胜率，也不能由两个开发前缀评估强度。上游 proof/qualification 与本检查共用已核的现有原生桥接结果；本次 Python 检查未再次运行原生规则，没有优化器步骤或更新后候选。

## 文件身份与限制

- head-only raw：`working/tmp/high-level-ai-20261117/native-policy-value-head-only-20261118.json`；驱动 SHA-256 `6e158cf7dee807583e83faed4ca6c1f8d2c7bd39b5ea9776ee68b91e1d75608b`。
- 根证明校准目录：`working/tmp/high-level-ai-20261117/native-root-proof-calibration-b2293a54-ec88-4c3c-a1bf-9501304cfdf3/`；summary SHA-256 `c6babf8a3c57615a8ffc52a5a7f3f2c5930ccdc6c6a2e913986f2e17624e052a`，5 个 raw 及 9 项协议来源已核对。
- 桥接目录：`working/tmp/high-level-ai-20261117/native-immediate-encoding-937f7138-1427-4bff-addf-3d3f9eb81009/`；report SHA-256 `eadeb7755b1cb44ed6037e78a07cf88d113d8f9d640968eab6f2ef25d3383516`，protocol SHA-256 `2df48abda0d5c27cb313ff9b58dc74074cc65f12de5aae29cd4e1a86b008a916`。
- qualification fixture 收据 SHA-256 `1c5fe36e207c8e9d4994b00d0543d7cef6fe9314578cfdbcde4daf720c55f2f1`。
- 已认证目标 loss raw：`working/tmp/high-level-ai-20261117/native-certified-target-loss-20261118.json`，SHA-256 `8cc84154b61a9456de1a212f7110de64309be3cec6e3257bd8767045c461e3fe`；驱动 SHA-256 `b5a55875e96fa50a468a881449cedea1eac918cc21702fcdc5d93c38656814a0`。总控报告该检查进程退出码 0；raw 内记录的耗时和梯度未在本次重新执行。

桥接的静态 import 闭包和原生回放都使用项目现有实现，不是独立规则实现；来源闭包也不穷尽系统依赖。截止与超时守卫各有协作式边界，实际正常完成不能替代硬杀恢复演练。两个前缀只用于开发期工程检查，没有建立新 split、生成训练候选或验证模型强度。
