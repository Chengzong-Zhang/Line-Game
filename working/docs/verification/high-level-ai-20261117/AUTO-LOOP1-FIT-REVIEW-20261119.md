# 自动循环第 1 代拟合独立只读核验（2026-11-19）

结果为 **PASS_SCOPED**：拟合收据、实际 replay、prepared 文件、父候选与 500 次更新记录一致。当前候选尚未完成棋力验证或产品准入；这份核验未运行模型前向、原生棋谱重放、Torch、训练或对局。

- 父候选 SHA-256 `d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15`；新候选 `887740dfada107e8ab4b00774da23fbdb517b2caf5bcd6e9b4425db26cf979be`。
- replay manifest `1760e3d426be8dbef4402e791e96968f263280bc8e8294083f2ba0f9cd7abe3a`，prepared index `fb7436e2d10af6111dc7224efd2777867dc2f270bf3d90cf263471eac0264e68`；核对 120 份 prepared 文件、120 份不同轨迹/搜索引用，以及 29 项拟合源码和运行时字节哈希。原始 replay 含两批共 60 局，1746 条 value、1191 条 policy；train 1225、validation 521，状态行不等同独立对局。
- CUDA、joint、seed 20261121、batch 32、学习率 0.0001、policy/value 权重均为 1；收据和候选均记 500/500 更新，policy 与 value 有效更新各 500 次，采样记录 10995 条 search、5005 条 terminal，共 16000 个样本抽取。
- 相比父候选，policy/shared 20/20 张张量发生变化（33084/48514 个 float32 标量），value 4/4 张发生变化（2555/4225 个标量）。参数变化不证明棋力提高。
- 监督器 COMPLETE、1 次尝试、0 次异常和 0 次无进展退出；这次拟合没有发生真实恢复。checkpoint 外封口与载荷哈希通过；只通过 ZIP/pickle 操作码看到模型、Adam、CPU/CUDA RNG 和采样 RNG 等字段，未数值加载或重放优化器/RNG。新一代从父模型权重初始化、另建优化器与 RNG，并非延续父代优化器状态。
- 当前验证集 521 行中，policy 344 行 CE 2.037521，value 521 行 MSE 0.890646；此批与旧的 282 行验证集不同，不能直接比较 loss。搜索访问是近似目标，混合策略终局及重复状态存在相关性。

机器可读结果：[AUTO-LOOP1-FIT-REVIEW-20261119.json](AUTO-LOOP1-FIT-REVIEW-20261119.json)。审计脚本位于本地 scratch：`working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277/auto-loop-1/audit-loop1-fit-readonly.py`，在仓库根目录以 `python -X utf8 <脚本路径>` 运行；脚本拒绝覆盖已有报告。原始候选、轨迹与检查点保持本地。
