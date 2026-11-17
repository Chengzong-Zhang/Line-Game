# 开发评估准备器：独立静态审查

审查对象 `web/tools/prepare-defensive-night-eval-20261118.mjs` SHA-256 `435cd7081d9c1bf2e423b937920e1668b154eed02be043dbd5ef83b3a459c8df`，对照当前 v5 runner `4c670a68159c2af69cfedff2af9b4ad72213df686ee0d2e4ddd9ab478d5903f3`、relation adapter `1f25a26f4c7760d599e22b905e9811421ae513a16353de752ad08f53410314f8`、拟合准备器、generic supervisor 和夜间协议。**只读源码审查，未执行准备器、模型、教师、CPU/GPU 测试或实际对局；没有声称拟合或数据已经完成。**

结论：所审查的固定协议与 v5 字段、现有 fit/campaign 证据和监督接口在静态上相容，未发现阻断性差异。实际成功路径及生成的 ready、launch identity 仍须在真实合格 fit 完成后核验。

- **完成与来源。** 准备器检查 fit 的封口 preparation/launch、ready/job hash、supervisor COMPLETE 及实际身份、40 样本和 1000 更新的 COMPLETE progress、fit receipt/candidate/manifest hash、准备 checkpoint 与固定拟合超参；重新核验 32/8 数据集样本 hash 和拆分。campaign 的 COMPLETE、worker identity、32/8 及最终 manifest 绑定均被检查。40 条原始 producer lineage 的详细核验由前序 fit 准备阶段完成并作为冻结身份输入，本脚本不重新运行教师或逐条证明原 producer。
- **候选封口。** 第 120 行的 `sources(config)` 在 v5 分支调用 `prepareRelationAssets(config)`；后者核对 candidate、qualified fit receipt、manifest、样本、训练来源和解释器，并启动所选 Python 的 `--verify-candidate` 验证 Python canonical 封口和模型张量。此调用有 CPU/进程开销，不能把准备器称为纯静态命令，但不会启动训练或对局。
- **固定开发赛程。** 配置必须精确匹配 c/d 两个指定开局、候选 index 0 与 Minimax3、GAIL、Greedy、MCTS(200/24/20261118) 四个对手、双开局各换座，共 16 项；对手 5000ms，候选与响应上限 10000ms，最多 200 步。每个开局会按原生引擎逐步重放并核对事先保存的前后状态 hash；非法或终局前缀会拒绝。
- **新颖性范围。** 对两个开局和这 40 个已观察 dataset 状态，递归排序对象键后计算完整序列化状态 hash；数组顺序保留，history 也包含在状态中。因此检查的是这一定义下的精确状态不重复，不是只比较棋盘、一般意义上的新颖性或盲测，也不保证对局独立。
- **时限与冻结。** 起点严格绑定协议 `1794952388343`，绝对截止为起点加 8 小时；`max_wall_seconds` 与每个 worker 上限取剩余时间和 7200 秒的较小值，supervisor 再按绝对 deadline 限制。`frozen-ready.json` 最后写入并列入 job identity，写入失败则不形成就绪文件。预计算 expected supervisor identity 使用的文件顺序、ready 预计算 hash 和原始 job hash 与当前 Windows supervisor `loadJob` 的构造方式相符；supervisor 不自动比较这个预期值，实际启动后的 state identity 仍需独立对照。

准备器只冻结 job，不自动执行或证明已有协议规定的真实 g11 同输入前向对照、真实进程中断恢复及后续独立对局复核。完成拟合、准备成功或预期身份一致都不代表强度验证、盲测或产品准入。
