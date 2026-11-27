# 下一阶段训练实施检查（静态；未启动）

检查范围为 `multiplayer-fixed-teacher-cost-v1.draft.json`、固定候选教师、现有 `train-multiplayer-models.py` / refinement adapter / preparer。此文不是新训练协议，不批准标签、训练或模型晋升。冻结 v4 数据、旧报告和生产代码均未改。

## 成本稿

- 四个输入是正式新数据的 3–6 人、size15、replica 0、train、ply96。`teacher-cost-exclusions-v1.json` 已逐条绑定 sampleId、modelObservationHash、规则/合法输入哈希、episode 与 sample 字节摘要。读取只验证 episode seal；完整 canonical audit 仍须另验。
- 独立 v5 runtime 由原 28 文件 snapshot 复制，只有已验证的 Search/Rollout 替换；原始数据 runtime 不变。新索引 SHA256 为 `2594770e7d2b1feb5f090bf5a5a0953677c41900f4256a653cca9baf1be95510`。
- `singleRoot: true` 只评 GNN 首选的 12/24 ply × medium/simple 四种 continuation，不会生成标签。每个 continuation 30 秒，worker 60 秒，作业初次启动后原始 20 分钟截止不延长。16 个 cell 的名义累计上限为 8 分钟；这不含 proposal、重放、启动和数据校验开销。
- **proposal 风险须保留：** 单根成本模式仍先跑四种 proposal，包括 `timeMs: Infinity`、1200-node minimax。node 计数不限制候选枚举或单节点用时；proposal 期间无逐步 checkpoint。若一次 proposal 超过外部 worker 60 秒，会被监督器中断，可能重复未完成 proposal，连续无进展达到上限后结束。不能把这解释成正常 cell 超时或完整 proposal 成本。应先观察 proposal 是否能完成；不为得到完成结果静默放宽 worker 或原截止。
- 已完成 proposal 中 `proposal.elapsedMs` 单列总时，`proposal.minimax.elapsedMs` 留存 minimax 时；最终 summary 当前只提升 total 到顶层，需读取 proposal 原件报告 minimax 分项。首次启动前只读核对 worker/supervisor/worker-host/guard/launcher 五个端口，端口被用户应用占用时换新 runRoot。

## 必须新增的训练合同

1. **新版装配与严格 join。** 从 sealed episode 和完整、eligible 的固定候选 label 按 sampleId + sourceIdentity + teacherIdentity 绑定。验证候选集合、全部 horizon×response 成功、target 正常化、comparisonMask 恰等于 comparisonIndices，且至少两个合法 placement。拒绝 PASS 首选、预算耗尽、缺 cell、未标注 sample；不生成 medium fallback。成本清单作为必填身份输入，sampleId 或 modelObservationHash 任一命中即拒绝进入拟合，不能依赖文档人工过滤。
2. **真实 legal 与 comparison 分离。** 原 legal mask 保持模型前向和数值核验合同。条件损失只 gather `comparisonIndices` 对应 logits，再在这个集合内 log-softmax / soft-target CE；不在全 legal 上补零 target。未比较 logits 的教师 CE 梯度应严格为零。parent KL 可另对全 legal 分布作为保留项，须明确它来自父模型，不是教师给未比较动作的负标签。旧早期/SAC 数据继续使用全 legal CE。
3. **独立来源配额。** 现 trainer 随机选55个人数/尺寸桶，复制 size15 样本不改变其更新比例。新版本必须显式冻结每10步 6 late / 3 early-multiplayer / 1 two-player-SAC 的调度；late 中至少80%为96+。人数平衡、phase 分配、来源游标或由已提交 step 推导的确定性调度、组内 RNG 一并恢复。不能把复制次数计为独立样本。simple300 冻结：旧 trainer 同步从零训练16维线性权重，不可直接沿用该行为。
4. **分开验证和选模。** 新 late 条件 CE 使用预定相同候选集合，分人数/阶段宏平均并报告比较集合大小、覆盖率和实际完整标签数。旧 early 全 legal CE 单列，只作保留能力护栏；两种 CE 不能直接合并为一个总平均。候选选择只看新 validation，heldout 不在 trainer 的输入清单中。固定24轨迹的覆盖不足不能跨split借样本或增加替补seed。
5. **新的数值与部署门槛。** 旧 verifier 硬编码55个人数/尺寸单元，旧 preparer 硬编码176×8等旧overlay合同，不可绕过断言装作兼容。新 verifier 同时覆盖原88几何探针和新late验证态，重新用新权重比较 Python/JS，所有 heads、合法集合、概率和状态保持分别验。CE过滤通过后仍须原小盘门槛、新size15对战和浏览器延迟，当前既有失败不因新拟合而消失。

## 开跑前必须重新验证的可靠性

复用旧 trainer 的逐优化更新事务思想，但将新 sampler、数据 join、排除清单、teacher hashes、父模型、配置、CUDA版本及所有新源文件纳入运行身份；同一实验恢复模型、优化器、Python/Torch/CUDA RNG及source/phase游标。新实验从已验证父权重启动时重置优化器，必须与同一实验resume区分。

至少验证：条件CE非候选梯度为零；改变非候选logit不改变条件CE；缺失/重复/非法比较动作拒绝；ID或observation命中成本排除拒绝；heldout输入拒绝；每个来源和阶段真实计数符合配额；kill/resume在6/3/1周期边界后与连续运行逐参数/采样顺序一致；已完成candidate不重训；半写隔离；checkpoint/config/label/exclusion/source损坏拒绝；重复lease；PAUSE/STOP；外部supervisor恢复；同一个原始绝对截止下resume拒绝超期。旧恢复PASS不能证明新采样器、条件损失或数据合同通过。

这些是静态实施缺口，尚未写新版trainer、未做CUDA恢复测试、未开始新标签或训练。
