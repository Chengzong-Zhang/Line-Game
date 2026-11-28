# 条件策略训练器原型与恢复边界

已增加独立新文件 `web/tools/train-multiplayer-conditional-v1.py` 与 `web/tools/verify-multiplayer-conditional-v1.py`；旧训练 runner、冻结数据、生产模型均未改。真实训练入口通过 `REAL_DATA_CONTRACT_FINALIZED = False` 显式禁用，不能用 fixture 验证结果绕过尚未接受的数据合同。

原型实现了候选集合内的 softmax/CE，真实 full legal mask 另保留；未比较动作的教师CE梯度为零。全 legal parent-KL 是独立保留项。每10更新固定 6 late / 3 early / 1 双人SAC，400更新对应 240/120/40；late 中192次为96+，每人数48次96+和12次32/64阶段。其余采样由已提交 step 与持久 RNG 确定。原 simple300 不训练；GNN骨干与策略头更新，继承 value/PASS 的参数冻结但预测仍可能随骨干变化。

成本排除清单是必填且参与运行身份；sampleId 或 modelObservationHash 命中均拒绝。heldout、缺失或重复候选、mask不一致、非法target、PASS首选、teacher/source不匹配均拒绝。新late条件CE与旧early全legalCE分开报告，按人数、阶段、尺寸宏平均；仅新validation用于候选选择。

每次更新保存模型、优化器、Python/Torch/CUDA RNG、已提交步数、采样计数和样本序列hash后才切换checkpoint指针。候选独立导出，恢复不改已完成候选；半写隔离后不再重复改名。外部supervisor负责恢复，真实入口还要求原始绝对预算绑定。

## 已执行验证

`conditional-training-recovery-v1.json` 状态为 `PASS_CONDITIONAL_TRAINING_CPU_RECOVERY_FIXTURE`，共16项，135.438秒。采用6节点、4通道、1层的合成GNN，12更新；多次独立Python/Torch初始化占主要墙钟。含：

- 条件CE准确性、未比较logit变化不影响CE、未比较梯度为零；400步来源/阶段/人数配额精确。
- 成本ID/输入hash、重复候选、mask不一致、PASS、teacher/source错配、heldout拒绝。
- 实际在第10更新（完整6/3/1周期）后杀进程，恢复与连续执行的模型、优化器、RNG、采样链逐位相同。
- 半写隔离、已完成候选字节保持、已完成更新不重跑；PAUSE/STOP/正常分段、重复worker、checkpoint损坏及config漂移拒绝。
- 独立supervisor恢复真实worker退出，2 attempts完成12更新，与连续执行最终状态一致。
- 验证前后所有trainer/依赖/verifier源码hash相同。

更早的 `conditional-training-unit-v1.json` 仅是首次9项unit检查，绑定较早的source版本；最新结论以完整CPU恢复收据的source hashes为准。独立静态审阅提出的半写重复改名、负gradientClip、验证终态缺少源码复核三点均已在本次完整恢复前修复。

## 尚未完成的真实入口

已知原始数据的 exact manifest schema 是 `lifeline-multiplayer-late-dataset-v1`，canonical状态为 `PASS_LATE_DATA_CANONICAL_REPLAY_AND_DISJOINT_INPUTS`，其顶层无schema字段。下一步仍须把该exact状态、manifest/数据身份、teacher资格的exact状态与身份、装配审计和全部标签来源绑定为新的正式装配合同。现原型内部宽松的 `PASS_` 检查不是可接受的真实launch门槛，因此真实入口继续保持关闭。

真实数据装配、新prepare/launcher和原始deadline合同、CUDA恢复、所选新权重的Python/JS数值核验均未完成；没有启动新标签拟合或训练。此收据不表示教师质量、棋力、浏览器延迟或模型晋升通过。

runner参数：`--run-root`、`--data-root`、`--config`、`--cost-exclusions`、`--parent-output`、`--parent-verification`；仅合成检查使用`--fixture`。verifier参数：`--root <新目录>`、`--output <新文件>`、`--mode unit|recovery`。
