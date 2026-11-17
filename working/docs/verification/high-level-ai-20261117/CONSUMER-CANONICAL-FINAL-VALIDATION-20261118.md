# 完整局面跨集合判重：反例与最终入口验证

总控在真实合格数据加载器中复现：仅递归改变 sourceState 的对象属性顺序，同一完整局面可因 raw SHA 不同同时进入 train/validation。红例 `consumer-canonical-split/case-MxxgCa` 实际被接受；新反例测试修后 `case-xqQ2Ud` 被拒绝，原始样本与标签字节不变。修复只为判重计算对象键排序后的独立指纹，数组保持原顺序，不声称覆盖所有语义等价的集合数组。生成来源哈希和原始证据不重写。

最终拟合入口 SHA-256 `b129e86cd01980918c59e2c293acd8de0c2d43f8bbac41960f0955b20f90f78f`。新增全加载器反例、既有八项 consumer 完整性反例/线性恢复和教师/数据恢复均退出 0，对应实测 0.724、1.401、4.898 秒。反例命令为 `node web/web前端/tests/verify-defensive-consumer-canonical-split-20261118.mjs --data-root working/tmp/defensive-neural-fixtures/run-ea20ff43c5a240f5acaaac7e23da76b3/data`；红例在旧入口加 `--expect-accept`，不能用最终源码将红例当预期结果。

此后在全新 `defensive-neural-fixtures/final-source-f15802bead794d478ae91d6e76363f13` 完成九个监督阶段：setup、prepare-crash、prepare-recover、neural-start、neural-resume、neural-clean、neural-compare、direct-cpu-kill、direct-cpu-compare，全部 COMPLETE/退出 0。最终入口的 CPU 实际更新后进程树中断为 2 attempts、5 单元；恢复与 clean 的完整候选文件 hash 相同。恢复不跨旧源码身份。先前 29 阶段 CPU/CUDA 结果继续绑定 `a0065ab2`，没有冒充本次最终入口的全量重跑。

共享消费函数改变后，campaign suite 也在新目录完整重跑，退出 0、总墙钟 49.742 秒。合格/无标签/合格、收据采用、clean/recovered、manifest-progress 缺口、缺失已提交 manifest、未知复核预算、split 重复、过晚 job deadline 和损坏拒绝均通过。该 suite 的 STOP/PAUSE 是工作前标记，deadline 是配置拒绝；尚无在途停止和真实绝对截止终止的专门 campaign 演练，长采样前补做。

机器可读 JSON 保存红/绿反例、九阶段 job/状态/退出摘要、候选与 fit receipt 哈希、最终来源核对和 campaign 收据；独立静态审查见 `CONSUMER-CANONICAL-SPLIT-REVIEW-20261118.md`。单次只读进程快照另见 `CONSUMER-CANONICAL-PROCESS-AUDIT-20261118.json`。这些均是小盘工程证据，没有新 g11 训练、强度、浏览器或手机结论。对 Adam/RNG 的直接逐字段比较另立独立检查，不从最终权重一致外推其全部字节一致。
