# 原生终局搜索 policy 原型 v1

2026-11-18。隔离源码和短 fixture 已写入；**尚未执行 fixture、搜索、训练或新对局**。这是 g5/g11 双人三角 `territory-v3/classic/root-v1/duel-first-unprotected-v1` 的有限近似设计，不改变原生引擎、教师、终局提取器或产品路由，也不是神经 MCTS、棋力结论或产品准入。

调用 `searchNativeTerminalPolicy(engine, {seed,maxAttempts,maxRolloutSteps,timeMs,exploration,clock?})`。首版只接收静止的原生引擎；若 `_moveProbeUndo` 非 null/undefined，即使是空 Map 也在任何搜索变更前拒绝，不试图克隆活动探测协议。根全部原生合法点加主动 PASS，按原生索引排序、PASS 最后，动作对象用 `type` 区分：PASS 的 `point=null`；没有有效结果时 `selected_action=null`，两者不混淆。每个树节点记录完整序列化状态 SHA、实际行动者、节点/边计数；缓存重用仅发生在相同路径且状态与 actor 完全匹配时。终局使用原生 `getWinner` 并以根行动方视角统一回传 `+1/0/-1`，选择时根据节点真实行动方决定取正或负，同人连走不强制翻号。

探索统计使用 **attempts**，先选择零 attempts 根/边；已完成真终局的均值为 Q、无完成时 Q=0，再用 attempts 的探索项。截断和 deadline 都记作 UNKNOWN，不计入 completed、WDL 或 valueSum；根报告每项尝试/完成/未知原因、WDL 和全局对应数。该选择规则有偏，且截断可与局面相关，既不是标准 UCT 的无偏样本，也不保证访问次数表示胜率。仅 `Σ completed>0` 才输出完整动作空间 `π=N_completed/ΣN_completed`；未访问合法根概率 0，按最大 completed、原生索引先后选动作。否则 `NO_POLICY_UNKNOWN`、policy mask false、target 与选中动作为 null，绝不默认均匀或 PASS。

实际模拟步数、配置、种子初末值、根完整状态 hash 和 mask 均记录；注入时钟仅供确定性测试。deadline 是操作间协作检查，不是硬超时；天然终局/计分完成后若已到截止仍为 UNKNOWN。非法动作、状态/行动者或时钟异常抛错。搜索通过原生快照恢复规则状态，另外恢复批处理标志、领土缓存、BFS scratch/epoch 和快照缓存；成功、失败和超时均走 `finally`。独立恢复测试仍需实际执行，不能因静态实现声称通过。

短 fixture 覆盖合法根、主动 PASS 立即终局、已有 g11 自动跳过同人连走、全 UNKNOWN、完整历史身份、终局缓存刷新后异常及晚到终局；不以自称测试设计代替实际通过。长期生成前另需来源/配置冻结、可恢复逐单元提交、监督和中断演练、消费校验、成本校准及独立强度/设备验收。原截止 `1794981188343` 不延长，本文件不启动长跑。
