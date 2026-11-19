# Defense quality pilot 1：拟合只读复核（2026-11-19）

**拟合记录与工件的限定核验通过。** 数据准备完成 80/80 条记录，训练完成 300/300 次更新；监督器记录 1 次尝试、0 次异常和 0 次无进展退出，worker 退出码为 0。候选状态为 `FIT_PENDING_STRENGTH_VERIFICATION`，收据状态为 `FIT_COMPLETE_NOT_ADMITTED`：训练完成不代表棋力验证或产品准入通过。

父候选 SHA-256 为 `d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15`；本次候选为 `b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637`；fit receipt 为 `3685c080cbdbcd1163ef1fdcae7a7e306e67b2d42156bdfd0dd60ca56b16e471`。配置、收据、候选、checkpoint、准备索引与 plan 的哈希和身份相互对应；28 项 fit-spec source pins 与当前字节一致并全部列于 job identity files，收据的 29 项来源字节核验一致。监督状态、训练进度、候选、checkpoint 和准备 checkpoint 的适用封口检查通过。

拟合输入是 replay `e926395d8bc4742bc445ba2fff8ddd76c5b7c24b505482ec7d885149bfb9e413`：round 2 的 30 局与本 pilot 的 10 局，共 40 局。80 个 prepared 文件及 80 个不同轨迹/搜索引用的哈希一致，索引中的决策、行动方和分割与相应记录一致，并按目标掩码统计样本；共 1043 行价值，727 行兼有策略目标；训练 695 行、验证 348 行。记录显示 joint、CUDA、seed 20261122、batch 32、学习率 0.0001、策略和价值权重均为 1；记录的 policy/value 更新各 300 次，抽样 6379 个 search 和 3221 个 terminal，共 9600 次。CUDA 为工件中记录的运行环境，本次复核未另行运行设备测试。

候选与父模型的 24 张张量名称和形状相同，全部有参数变化：shared/policy 20 张共 33327/48514 个 float32 标量变化，value 4 张共 2566/4225 个变化。数值变化不证明棋力提升。checkpoint 外封口和载荷 SHA 匹配；只通过 ZIP 容器与 pickle 操作码检查到 model、optimizer、Adam 状态、CPU/CUDA RNG 和采样 RNG 等字段，未数值加载或执行这些内容。**本次只有一次尝试，没有发生真实恢复**；字段存在不能证明恢复后的数值连续性。

收据记录的验证集为 348 行（其中 264 行有 policy），policy loss 1.924189，value loss 0.908652。它与此前 282 行和 521 行验证集不同，不能直接比较 loss 来证明棋力；近似搜索目标、同一棋局中的相关样本和重复状态也限制结论。此前 `r2-eval-1..4` 已用于这次训练，不能作为独立留出前缀。

本次只用标准库读取文件、核对哈希、检查容器与比较候选 JSON 数值，未使用 Torch 加载 checkpoint，也未运行推理、重放、搜索或训练。逐项张量统计、数据来源和检查口径见同名 JSON；复核脚本位于本地 scratch，拒绝覆盖已存在报告。
