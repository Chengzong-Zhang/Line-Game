# 首夜串行 campaign：独立静态复核

本次仅审阅源码和设计，不执行回放、教师搜索、CPU/GPU 训练或启动任务。审阅时准备器 SHA-256 `99a2e099d90c3afb72266ef5d0402e7754fd4862590588255fe1a219970159e1`，设计文档 SHA-256 `dfa679b89db879e961b0809c231d2a64d0e28800bf8f9eea0085d0d966a7ee81`；实际冻结前以文件字节和生成收据为准。本复核不宣称 job 已生成、运行或达到配额。

四份 cohort 的已封口 preparation、原始对局与重放摘要、各 cohort hash 和源文件 hash 都需一致。合并代码对每条记录核对 ID、split、cohort、原始 state hash、递归对象键规范化 hash、actor 和 phase，拒绝全局重复状态或 ID；数组顺序仍保留。随后分别轮转四个 cohort 的 train/validation 队列，按 4 train : 1 validation 交错，保留每个队列既有顺序且不丢弃输入，解决原 cohort 顺序可能长时间不触及 validation 的问题。这是**候选尝试顺序**，不是对最终合格样本比例、阶段、actor 或产率的保证；源仍是已观察开发对局，不是盲测。不同前缀和同局样本可能相关。

计划固定目标 32 train、8 validation；二者都是合格标签配额，不是抽样数。原 campaign 逐输入记录 qualified、无标签、核验预算未知、quota 跳过及尚未处理，只有两个目标均达到才发布完整数据集。任何数量不足都应保留各类分母，不拟合残缺子集。源码复核时未实际测量四小时内能否达标。

启动基准 `start_epoch_ms` 必须非未来且仍在四小时数据窗口内，数据 job 固定绝对截止 `start + 4h`；恢复不会重置此截止。`start + 6h` 拟合目标及 `start + 8h` 总截止只记录在准备信息里，**当前程序仅冻结数据 job，不会自动启动、监督或停止 B 拟合和评估**。这些阶段必须在完整数据集出现后另行建立有独立检查点、进程监督、恢复及相应绝对截止的任务；不能把数据 job 描述为已经实现了无人值守的完整八小时串行流程。

首次审阅发现 job 先于最终 preparation 写出，部分冻结目录可能被误启动；作者已加入 `frozen-ready.json` 作为 job 必需 identity file：先写 input、plan、job、preparation，预计算仅绑定这些文件摘要的 ready，再计算并写独立预期 supervisor identity，最后独占写 ready。未完成到 ready 的目录缺少必需身份文件；这种依赖无摘要循环。准备文件、源文件、cohort 与配置先后复查并使用独占写入，不覆盖中断证据。ready 中的 preparation 摘要须在启动审核时实际复算；supervisor 只冻结 ready 字节，不自行解析并验证 preparation 的内容。当前 supervisor 同样不会自动把启动时 identity 与独立 launch 期望比较；启动后应立即对照真实 supervisor-state，漂移时停止并保留证据。

PAUSE/STOP、绝对截止、重复 worker、源漂移和未提交单元恢复由既有 supervisor/campaign 负责，已完成 receipt 单元按身份/hash 校验而不重新生成；正在进行但未提交的搜索可在固定 retry 次数内重试。脚本只构造 job，不自动证明这些控制在此新 job 上均已执行。若准备 corpus 后改动 Teacher/ReplyCoverage 等已绑定来源，准备器会拒绝来源漂移，应保留旧产物并用最终来源重新准备，不能重写旧 receipt。

## v1 启动身份偏差的只读复核

`night-standard-g11-20261118-v1` 的冻结期望 identity `65ff1f897e61e2d6d0a3fe7c5953939123f73830dc51cc0e7cdb6918e1015ff8` 与实际 supervisor-state identity `b64694cd7c06c6c4f9da5203ced04b9584b063755d5a1ae0dfc12c415d504508` 不同。以 launch 收据保留的原始文件 hash，分别按旧冻结器的对象键和 supervisor 的 `resolve(job.cwd, path)` 构建规则独立重算，恰好得到上述两值；两组键唯一差别是同一个 config 的 `C:/...` 与 `C:\...` 写法，统一路径后摘要没有冲突。job、plan、input、preparation 与 ready 的摘要绑定及相关封口均相符。这是对象键文本与顺序造成的身份差异，不是证据表明配置内容不同。

v1 已 `STOPPED`，零已提交单元；checkpoint 显示 index 0 的第 1 次尝试曾启动，不能称完全未运行。原登记 supervisor/host/guardian/worker 四个 PID 在此次只读查询时均不存在。复核时唯一当前文件与 v1 launch 所存摘要不同的是正在修复的夜间准备器，不能反推旧任务运行时发生来源漂移。旧目录继续保留，不把修复后源码视作旧 identity。
