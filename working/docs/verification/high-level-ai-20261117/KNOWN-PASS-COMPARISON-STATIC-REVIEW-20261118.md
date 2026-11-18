# 已知 PASS 个案对照：独立静态审查

2026-11-18。审查对象 `web/tools/compare-relation-pass-regression-20261118.mjs`，SHA-256 `00e84da606002d284d3209e3ed45c0129d3f508d6d40cb4d398e6a68b9c21e85`。只读源码和现有证据并核对哈希；**没有运行该对照、模型、Python 或教师搜索**。此版本未发现仍需阻断的静态问题；以下判断只适用于这一字节版本，实际运行仍待核验。

现有代码固定单样本 diagnostic 的样本、manifest、分析、原 arena checkpoint 和 forensic 文件哈希，并检查 producer 与 supervisor 的 COMPLETE 状态、样本及局面、已有深度 4 标签的合同、原生合法根与教师根。原记录中第 6 行动确为 WHITE PASS，状态哈希、候选 SHA、合法 mask 和 logits SHA 均与预期固定值一致。对照时旧候选还必须复现该原始 mask、logits、PASS 索引及概率。静态检查不能证明本次实际运行会通过。

先前审查指出的两处来源绑定缺口已在本版源码补上：原 arena 行动记录的 `receiptSha256`、`manifestSha256`、`candidateIdentity` 与旧 fit 返回值逐项比较；diagnostic 和两套 fit 逐文件核 `launch.expected_identity_files`，按 supervisor 路径及键顺序重算 identity。adapter 另核候选、receipt、训练数据和训练源字节，并调用 Python 检查候选 canonical seal。这些都是源码路径审查，不能提前宣称运行时身份校验通过。

两个训练集都扫描并报告与诊断局面相同的完整状态，但发现匹配也不会令程序失败。只有实际结果的 `exact_full_state_dataset_matches` 为空，才能称该相应数据集没有**精确完整状态**重合。比较按对象键排序、保留数组顺序；即使为空，也不证明相似局面、对局或构造过程独立。

原始 v5 选择使用现有 decision 实现，在 67 个位置的合法掩码上按 logit 最大值选动作；严格 `>` 保留最低原生索引的同分规则，PASS 为 66。四个教师根的目标和九维值用于解释选中动作；`avoids_original_pass`、`avoids_finite_first_coordinate_minus_one`、`selected_exact_teacher_best` 是三个不同结论，后两者只针对已有有限深度教师标签。首维 0 可表示非终局或终局平局，不能由此推断全局获胜或成功挽救整局；单个开发案例也不能推断总体棋力或产品准入。

未来实际运行会由 adapter 调用 Python **仅验证候选 seal**，不执行教师搜索；当前审查没有调用 Python。300 秒截止只在操作间协作检查，单次同步操作或子进程可能越过截止，不是硬性资源上限。结果在工作区临时目录新建随机目录，`result.json` 使用 `wx` 创建，防止覆盖同名文件；异常时可能留下未完成的新目录。必须等 fit 完成并留出串行窗口后再做实际验证。
