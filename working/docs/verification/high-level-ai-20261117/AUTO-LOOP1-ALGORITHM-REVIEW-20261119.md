# 自动循环第 1 代：算法与现场独立核验

本页为 2026-11-19 01:23 前的只读快照。系统具备参考 AlphaGo Zero 的搜索、学习与候选比较组件，但首个真实自动代没有完成合格的决策提交，不能宣称已完成自动跨代晋升，更不能据此声称达到 AlphaGo 棋力或产品准入。

第 1 代由程序完成 30/30 数据对局，两批 replay 共 60 局、1746 条 value 与 1191 条 policy 目标，并完成 500 次 joint 更新。此前 [数据复核](AUTO-LOOP1-DATA-REPLAY-REVIEW-20261119.md) 与 [拟合复核](AUTO-LOOP1-FIT-REVIEW-20261119.md) 分别记录来源和完成边界。新候选 `887740dfada107e8ab4b00774da23fbdb517b2caf5bcd6e9b4425db26cf979be` 由 `d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15` 初始化。

原 dev 的 8 局中有 6 局自然终局（候选 4 胜 2 负），另 2 局外部响应超时；arena 的 COMPLETE 只代表 8 个计划结果均已记录，不代表 8 局均符合选择资格。原 loop 在 decision 阶段 FATAL，`completed_generations=0`、没有提交自动替换，best 仍为 d0。两条从超时前状态恢复的独立续局随后均自然结束：候选执白负于 d0（34:17），候选执黑负于 Minimax-3（6:51）。将原 6 个自然终局与两条续局作**派生诊断**，候选 4/8；这不是原始 8 局全部自然终局，也不能把原超时伪记为对局负数或修成已通过原资格。按冻结的内部门槛，要求 6/8 且对 incumbent 2/2；诊断中已不满足，保留 d0。

全程由现有 arena、模型搜索及配置的对手程序选择动作和走子，没有让 LLM 逐手代下。固定 setup 是协议内的预置开局，之后的行动由程序产生；代码入口见 `web/tools/run-ai-baseline-arena-20261117.mjs:751` 和 `:786-793`。该事实不等于无人工配置实验、无人工监督或算法已达到目标棋力。

## 已有机制与边界

| 机制 | 代码证据及当前边界 |
|---|---|
| 共享 policy/value | `native_policy_value_core_v1.py:31-51` 在共享表示上生成策略和价值；`train_native_policy_value_v1.py:79-103` 在 joint 模式联合计算策略交叉熵与价值均方误差。本次 20 张 policy/shared 与 4 张 value 张量均已发生变化。 |
| 搜索策略和终局 | `native-policy-value-search-v1.mjs:26,125,148` 实现带网络先验和价值的有限预算 PUCT；`qualify-native-search-policy-v1.mjs:73-90` 从合格访问数形成近似 π；`native-mixed-dataset-from-arena-v2.mjs:55-87` 按真实行动方补自然终局 z。对手动作不是 policy 教师标签；混合对手下的 z 反映行为分布，并非最优胜率。 |
| 程序式代循环 | `run-native-selfplay-loop-v1.mjs:300-357` 串联 data、转换、replay、fit、dev、decision，并按完成的内部比较更新 best。代码支持多代；本次配置只允许 1 代，且真实 decision FATAL，不能把组件就绪写成多代实证。 |
| 对手与经验池 | self-play 双席使用同一 best，并配置 Minimax-3 和 GAIL；`merge-native-pv-replay-v1.mjs:28` 按批、整局限制合并 replay。此次限定最近 2 批、最多 60 局，训练器 `train_native_policy_value_v1.py:947-950` 对 eligible 状态有放回抽样；这不是大规模长期、均匀独立对局的经验池。 |
| 内部候选门槛 | `run-native-selfplay-loop-v1.mjs:70-99` 要求完整自然终局后比较；本轮配置 6/8 且对 incumbent 两局全胜。这是小样本标准起点开发筛选，不能当独立统计显著证明。 |
| 状态继承 | `train_native_policy_value_v1.py:218` 的新代初始化是 weights-only；`:842-858` 重建随机种子、Adam 和采样 RNG。同一次拟合意外中断后可从其 checkpoint 恢复，这是另一个机制；此次 fit 自身 1 attempt、0 异常，未发生真实恢复。 |

## 主要差距与下一步优先顺序

目前使用固定均匀 `priorMix` 和 τ=1 的访问采样，没有 Zero 式根 Dirichlet 噪声及随手数变化的温度日程；尚无经过本游戏棋盘、根、历史和规则对称性证明的增强。每手冷启动 Worker，叶推理同步执行（`native-pv-arena-adapter-v1.mjs:132,162`；`native-policy-value-search-v1.mjs:102`），不等同批量并行推理。请求的模拟次数不是实际完成次数；大规模对手覆盖、充足算力和最终独立评价都仍不足。

1. **先建立充分、独立的基准**：保留未用于训练和调参的对手/位置，完整报告双方座位、每种对手、实际时间和失败分母；真人、设备和不同棋盘分别验收。重复的 8 个标准起点只能用于开发选择。
2. **在保持质量契约下提高吞吐**：定位冷启动、状态复制与逐叶推理耗时，优先尝试缓存或批量化；必须逐项验证完整规则状态、合法根、动作/数值一致性，并在同一端到端时限下比较搜索量和对局表现。速度增加不保证棋力增加。
3. **做探索温度消融**：在固定来源、随机种子与预算的隔离实验中比较根噪声和温度日程；控制变量并留出独立评估，不将围棋原论文参数直接视为本棋最优。

## 当前运行与来源边界

只读检查时防待机守卫 PID 51820 存活，SystemRequired 和 ExecutionRequired 的 API 调用返回成功，DisplayRequired 未由修正版设置；非提升会话无法读取 `powercfg /requests`，因此不能声称已从全局系统请求列表独立确认或保证所有 Modern Standby 政策都服从请求。黑方续局 supervisor 为 COMPLETE、1 attempt、0 异常。

final1 job SHA `21dd647a9df92c8bbbed68ce43b3b522aca713eb6f6de3a0bd22fd2b8b569e7a` 的 90 个显式 `identity_files` 不包含新增 `native-pv-play-lab-v2` 的 app、budget、transaction、worker、builder 或 verifier。此项仅核文件列表；浏览器验证仍可能争用 CPU 并影响同预算对局时延，故不等于可以无代价并行。final1 评估、真人及 iPhone 实机状态均须以其各自后续结果为准。

[机器可读结果](AUTO-LOOP1-ALGORITHM-REVIEW-20261119.json)含已核输入和源码 SHA、原始 8 个结果类别及两个续局记录。本次审阅未运行模型前向、训练、对局或原生重放。
