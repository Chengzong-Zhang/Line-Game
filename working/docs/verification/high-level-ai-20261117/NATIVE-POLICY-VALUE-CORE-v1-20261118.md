# 隔离 policy/value 数值核心 v1

此文件描述隔离数值接口；后续有界数值验证已实际完成，完整证据见文末，不宣称正式训练、恢复或准入。Python `native_policy_value_core_v1.py` 继承既有 B `Policy` 参数名称及结构，13→64、两层三关系均值消息、逐点和 PASS 的 17 维动作特征；新增 `value1: 64→64`、`value2: 64→1`，共享同一次 trunk，value 只读取 pooled 表示，`tanh` 输出当前 actor 视角的预测。现有编码契约中 PASS 17 维恒为 `[0×16,1]`，拼入 value 只会增加恒零列和可由偏置吸收的常量列，因此首版省略；这不是已测性能提升。旧 policy 的 PASS head 仍保留原 81 维及全部原参数。JS `native-policy-value-inference-v1.mjs` 是浏览器安全的独立参考前向。网络没有完整 Superko 历史作输入；状态来源、actor 与 native legal mask 必须由上游完整规则验证，不能由网络形状或自报元数据证明。

初始化依指定 seed 生成网络，`value2` 权重与偏置显式置零，初始预测恒 0 是中性数值先验，不是观测平局、胜率或终局标签。两端加载本版未训练状态时均验证末层全零；这只是必要条件，不能认证其他参数从未更新或训练来源。此时 value-only 的第一步梯度不能通过零末层传给 value1/trunk；非零目标时 value2.bias 梯度有信号，而 value2.weight 也可能因 value1 激活为零而为零。一次或两次有界优化仅可作 smoke，不是正式训练。若最终网络发生参数更新，不得继续声明其仍是本版本的未训练候选；非零 value 分支需以显式独立测试语义验证。

## JSON stdin 接口

运行 `python web/tools/native_policy_value_core_v1.py`，stdin 传单个 JSON 对象、stdout 返回 JSON，错误输出 stderr/非零退出；不写文件、checkpoint 或 optimizer。`init/migrate` 返回 `candidate` 供 JS 数值参考，以及精确 Python canonical 封套文本 `candidate_json` 和其 UTF-8 字节 `candidate_sha256`。Python 的 forward/grad_smoke 必须收到原样 `candidate_json` 和该 hash，先核外层原字节 hash，再核原 Python canonical seal；不能将解析后的对象用 JS `JSON.stringify` 重序列化后当作原文本，因为浮点格式会改变。不得静默修改 seal 或据改写后的内容重封。JS 正常函数接收 `candidate.body`，不自行验证封套，调用者须先验证原始候选字节、seal和来源。

- `{"op":"init","size":11,"seed":1}`：返回 `candidate`；g5 可用于有界工程 fixture，g11 为目标域。
- `{"op":"migrate","size":11,"seed":1,"parent_sha256":"<原文件SHA-256>","old_candidate_json":"<原封套文件完整UTF-8文本>"}`：先核原始文本字节 hash，再核旧 Python canonical seal、B schema/状态/尺寸和全部 20 个参数的精确 float32 形状与有限值；复制原策略权重，新建 value 参数。调用方须用不丢失原始换行/BOM 的 UTF-8 读取；封套和hash不代替原 fit receipt 及来源校验。它是 weights-only 新实验：记录父身份、父字节hash及新seed，不继承 optimizer、训练 RNG 或声称恢复。复制是 float32 参数值一致，输出候选不是原候选字节副本。
- `{"op":"forward","candidate_json":"<原封套文本>","candidate_sha256":"<其原字节SHA-256>","sample":<编码状态>,"device":"cpu"}`：返回 `logits`、合法 mask softmax `probabilities`、`value` 和 actor 视角说明；device 可选 `cpu`/`cuda`。输入用现有编码器的 `{size,nodes,relations,actions,legal}`；严格检查尺寸、有限数、合法 mask、对称无重复自环邻接和 PASS 17 维常量。旧B logits 与 JS/Python 间精度应由同输入独立测试，不能由结构一致直接宣称等价。
- `{"op":"grad_smoke","candidate_json":"<原封套文本>","candidate_sha256":"<其原字节SHA-256>","sample":<编码状态>,"device":"cpu","policy_mask":false,"policy_target":null,"value_mask":true,"value_target":1}`：仅对调用者提供、另行验证来源的目标计算一次 policy CE/value MSE 和梯度范数，**不更新权重**。该数值 `1` 仅演示字段格式，不能伪装为真实对局目标。被 mask 的目标必须为 null，两个 mask 不可同时为 false。无效动作通过负无穷屏蔽并在 loss 前安全清除，不做 `0×-inf`。

JS 调用 `nativePolicyValueScores(candidate.body, sample)`，返回相同三项输出和视角。初始候选的 value2 全零，黑箱前向仅能检验中性输出，不能证明非零 value 分支数值正确。为隔离数值测试，另有 `nativePolicyValueTensorScoresForTest(weights, sample, size, {testOnly:true})`：只接受权重张量而非候选，复用相同计算核心，可与 Python `NativePolicyValue` 的受控非零参数比较；返回明确 test-only 范围，不代表已训练或合格模型。JS 使用双精度数值参考，Python 使用 float32；比较时需冻结容差、记录最大误差，且非法动作概率必须为 0。严格参数/动作/邻接检查不等于真实历史、来源 seal 或棋力认证。

未来批量拟合应按 policy_mask 与 value_mask 分别对有效样本求均值，空集合安全跳过并标明无贡献，再按冻结权重组合；不得把 UNKNOWN 填成 0、把近似搜索访问当 v1 教师根值或把截断当终局。当前 smoke 接口只处理单条且不实现批处理、采样器、优化器、持久 checkpoint、恢复或监督；正式训练需另行实现并通过各自门槛。

## 已执行验证与下一层接口

2026-11-18：六输入 JS/CPU/CUDA 对照、20张策略参数精确迁移、受控非零 value 分支、15 Python/8 JS负例及组合loss/梯度已通过；同候选两步joint/head-only对照显示共享主干漂移与冻结控制的差异。真实即时胜目标也已在CPU/CUDA通过loss/梯度检查，无optimizer更新。主结果见 [运行报告](NATIVE-POLICY-VALUE-CORE-RESULT-20261118.md) 与 [独立只读核验](NATIVE-POLICY-VALUE-NUMERICAL-INDEPENDENT-REVIEW-20261118.md)，原始紧凑汇总在 [证据目录](native-core-20261118/README.md)。均不是正式C训练、持久恢复或棋力结果。

新增浏览器安全包装 `pinned-native-policy-value-reference-v1.mjs` 从精确 Uint8Array 与独立预期SHA加载，同副本核hash/解析并私有持有body；不要验证candidate_json后改用另外的candidate.body。它仅绑定原始字节，不验证Python seal、来源或fit，假设受信realm和普通纯数据sample，未接产品。其实际短回归及边界见 [固定字节参考](PINNED-NATIVE-REFERENCE-RESULT-20261118.md)。训练后需另立trained schema/loader，不能用本版未训练接口或test-only数值入口代替。
