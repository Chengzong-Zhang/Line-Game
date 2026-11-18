# 即时证明与双头数值核心：反方边界审查

2026-11-18。只读检查未提交版本：资格器 `c7b529bac250376d36c8c8f0e9575551b721f4cacbeb75bcaac2615e2a9b8b90`、根证明 `12fd7733b102d5378be817e4b19dcce0bc6b9f4a4b233f1d3e5cff0d3d83fba2`、Python 核心 `3ac9b0bf15b300f721be4ed6e7924ea935233d67f5fae3ffa61bad98d4abb679` 和 JS 核心 `05ff29a6b8f0a2e8348906cb0120a56247ac0e8181bd389ce58e9dc48b41888c`。**本次未执行引擎、模型、torch 或新实验。** 在当前隔离 fixture 范围，未发现能通过伪造单个 proof 标志直接制造错误即时终局目标的静态路径；下列边界在未来持久化消费、训练或产品接入前必须解决。

1. **资格对象和来源声明不是认证凭证。** 直接调用资格器时，它从原生新局重放前缀、重建完整合法 mask，并逐个重放所有声称 TERMINAL 的根，按真实终局重新核结果；UNKNOWN 不能携带 WDL/value。它不信任 `proof_kind` 作为价值判据。但返回对象是普通可变数据，`target_kind`、自算 SHA 和 `source_claims` 不是签名。如果未来训练器只凭磁盘对象的类型字符串或自算 hash 入库，就可以伪造 `value_target=1`、策略及来源。当前 `grad_smoke` 按设计只核数值形状和范围，不重放证明、验证真实 actor 或 mask；它甚至允许一般 `[-1,1]` 标量，而原生终局 WDL 是离散标签。正式消费必须按来源类型重验或使用有明确可信边界的冻结资格收据，绑定完整状态、真实 actor、mask、证明和数据 split，不得把数值核心的成功当资格认证。

2. **不要验证一份候选、使用另一份对象。** Python 返回 `candidate_json`、其 SHA 及一份解析对象 `candidate`；JS 正常前向只接收对象，并不验证 seal。若传输层只验证原文/hash，却把独立替换过的 `candidate.body` 交给 JS，哈希不会保护实际被使用的权重。现有数值驱动明确比较两份对象，已执行的该路径不受此漏洞影响。未来 loader 应在验证原始字节和规范封套后直接从这些字节解析 body，或逐项对照，且另核可信来源；自算 seal 本身也不是签名。

3. **test-only 导出不是产品准入开关。** `nativePolicyValueTensorScoresForTest` 是公开导出，调用者可以传入 `{testOnly:true}` 和任意符合数值形状的 24 张量，绕过普通候选 schema、未训练末层及 seal；返回范围虽明确标为 test-only，但布尔参数本身不是安全边界。当前没有产品接入，不据此声称线上漏洞。未来产品构建/loader 应排除或隔离该路径，并对真正受信候选执行单独准入检查。

4. **未训练和已证明子集需要准确解释。** 普通 C 候选校验 `value2` 全零是中性初值的必要条件，但不能证明 value1/共享 trunk 未被训练，也不能认证父来源或恢复状态。本版没有 optimizer、RNG/checkpoint 恢复或正式 trainer。资格器将概率均分在已验证立即获胜根，未知根填 0；在给定 WDL 与 γ=1 假设下，这是选择一个已证最大回报行动的有效目标，但普通交叉熵也会压低 UNKNOWN 根，即便它们可能同样获胜。不要把它描述为完整教师根排序、未知根较差或最优动作唯一；训练前需冻结来源权重与覆盖消融。

现有资格器使用相同项目原生引擎复验，不构成独立规则实现；资格器本身没有 deadline，调用时会重放前缀并复验所有声称 TERMINAL 的根，不能把根证明的 250 ms 预算当作整个资格流程的硬耗时保证。证明工具和数值测试的 deadline 也均有协作式边界。实际 CPU/CUDA 数值与两条桥接 smoke 的文件核验见 [数值报告](NATIVE-POLICY-VALUE-NUMERICAL-INDEPENDENT-REVIEW-20261118.md) 和 [桥接报告](IMMEDIATE-CORE-BRIDGE-INDEPENDENT-REVIEW-20261118.md)，不能由这些工程结果推断正式训练、长期恢复、强度或产品准入。
