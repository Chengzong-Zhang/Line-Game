# Defensive data campaign 独立静态审阅

只读检查 2026-11-18 的新增 campaign 与测试设计，未运行教师搜索、模型或测试。以下最初检查快照：`defensive-data-campaign-v1.mjs` SHA-256 `62336c6c1d317d84b2fd83e874950dc4f3cae60a49f7d73cafc0a253003ec448`；`verify-defensive-data-campaign-v1.mjs` SHA-256 `3217bd335233c29e9184eea7df993cceb029311ff105b8b267a29e8dd330a23b`。作者在并行修改，本段不能作为后续版本验收。

## 静态观察

- 每个冻结输入独立 shard，依次记录 `QUALIFIED`、`NO_LABEL`、验证预算未知或 split 目标已满；`NO_LABEL` 需核对 producer identity、空 checkpoint、progress 和具体预算/深度原因，不能进入数据集。只有 train 和 validation 目标均满足才发布选中子集；计划耗尽返回部分停止，不写完整数据集。测试设计包含成功→预算不足→后续成功，但尚未执行。
- 所选样本重新封装时只替换外围 identity，保留原 label、state、特征、split，manifest 指明 campaign 选取和来源映射；消费者结构检查与 split 检查后才将 staging 重命名。通过最终消费者结构检查不代表训练或强度已验证。单元收据和已记录样本、失败证据均按 hash 复核，正常恢复不重新执行已提交教师单元。
- 原 producer 接受显式 args；其模块入口的 `process.argv` 检查只在自身被直接执行时触发，campaign 在同一进程调用导出函数不会意外启动第二次入口。campaign 和 shard 使用不同路径的独立 lease，普通顺序调用不会因锁嵌套必然冲突；该 lease 的有限端口空间仍可能发生不同路径的偶然哈希冲突，冲突应作为拒绝运行而非复用现有任务。
- 持久顺序为 producer 证据、campaign receipt、campaign checkpoint/progress；完整未索引 receipt 可在恢复时按 identity 和 hash 采纳，完整未索引 sample 在独立 source-bound 重核后采纳。对于 producer 已写未完成文件、被强杀时的各具体边界，目前只有 receipt 后故障注入的测试设计，不能推断所有写入边界已演练。producer 未完成结果的写入与其 checkpoint/progress 不是同一原子操作；未形成完整可识别记录的中断可能消耗一次受限重试，而非声称结果已提交。
- campaign 自身在输入/发布边界检查绝对时间；同步 producer 搜索或 source-bound 重核期间不能主动读取父目录 PAUSE/STOP 或检查 campaign deadline。依赖外部 supervisor 和 Windows Job Object 在其 job 绝对截止或暂停宽限后终止；此快照只检查 `LIFELINE_SUPERVISOR_ATTEMPT`，未核实对应 job 截止不晚于 plan，也不能单凭环境变量证明进程处于 Job Object。已通知作者：实际启动需要验证上述绑定，且只能在演练后声明可靠性。
- 最初 generic 数据入口允许多种棋盘/版本，B 产品 encoder 仅接受特定 g11、双人、triangle、territory-v3、classic、产品双人保护状态。作者已针对真实产品 scope 补充检查中，测试小盘需明确限制；任何早期 completed dataset 均不自动等于 B 可消费。
- 最初正常 producer 成功路径重复付费：原 producer 生成标签后已调用 `assertSourceBoundDefensiveSample` 核验，campaign 随后再次调用，B 首次准备还会独立核验。可在 producer 实际返回 0 后验证完整 manifest/checkpoint、sample seal/hash、input、source、identity、contract，继承该次 producer 已完成核验并保留来源；没有可信完整 manifest 的已写 sample 仍需原 producer 恢复或 source-bound 一次。B 消费阶段的独立核验不能因此省略。作者正实现该优化，未在本快照验证其实现。

## 测试范围

所读 fixture 设计覆盖 receipt 后强杀、暂停后继续、成功/无标签/再成功、样本重封、计划耗尽、跨 split 重复与成功样本篡改。是否通过、首次 producer 写入、样本写后未索引、receipt 与 index、STOP、超时、未知退出、预算不足和训练消费者边界仍须按最终实现检查实际回执；不能将测试代码存在当作恢复通过或正式数据产出。

## 后续修复只读复核

最终审阅时 `defensive-data-campaign-v1.mjs` SHA-256 为 `a7d0a3441893e887fe8f754d0e59139ff00fefd543722f27730022ef3ace15e7`，`verify-defensive-data-campaign-v1.mjs` 为 `7f5d667536474eaccb67c9df5a7af40fd2b8cc7204aa4a062c81f523d7e95d5f`；仍未执行测试。

- 产品 scope 现逐条要求 g11、双人、三角、v3、classic、duel-first 和非终局；小盘 scope 限显式测试及临时目录。对象键递归排序后用于重复状态检查，数组顺序保留，因此不宣称检测所有集合型数组重排后的等价状态。
- 计划读取绑定的 supervisor job；要求其绝对截止不晚于 plan、冻结源码和输入，复算 supervisor identity 并核对当前 attempt、worker PID、启动记录、实际命令和 supervisor deadline。同步 shard 计算仍依赖 supervisor/guardian 的强制结束，操作系统调度和清理不构成严格实时保证；fixture 尚未证明实际启动链运行通过。
- 正常完整 producer 的 manifest、sample、checkpoint、COMPLETE progress、输入、来源和 identity 联合核验后，继承其写样本前已完成的 source-bound 检查；不另做第三次搜索。未索引且无 manifest 的 sample 必须核查 checkpoint/progress 处于可能的未完成状态后再重核；完成 progress 却缺 manifest 会拒绝。选中数据的 B 首次准备仍按其自身协议核验。
- 补上 manifest 写入完成但 COMPLETE progress 尚未提交的恢复：验证 manifest、sample 和 RUNNING checkpoint/progress 后，在冻结次数内调用原 producer 完成恢复并再次验证。对应 fixture 是先构造相同的中间文件状态再杀 worker 的模拟，不声称在 producer 精确写入瞬间进行了现场杀进程。
- 验证预算未知的已记录输入、可选样本及记录的 checkpoint/progress 摘要也会在恢复时核验。新增测试设计覆盖伪装的对象键顺序重复、已完成 manifest 丢失和超出 plan 的 supervisor deadline。上述分支都需执行回执确认；不能将静态设计本身称为恢复通过或正式数据。

后续只读查看到测试文件 SHA `b7da421162e8984862548d422099431cc0d79433fe53f2bcc6f3fcbd8e39209a`，增加 55 秒 suite 截止与启动前 STOP fixture。STOP 断言 attempts 为 0，属于启动前标记检查，不覆盖运行中 STOP；deadline 负例仅检查 job 截止晚于 plan 的拒绝，不是实际超时中断。该版本本次未运行，实际结果以其专门回执为准。
