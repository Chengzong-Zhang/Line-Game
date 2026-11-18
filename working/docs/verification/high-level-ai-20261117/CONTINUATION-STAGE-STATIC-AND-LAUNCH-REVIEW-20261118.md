# 续轮阶段静态审查与实际启动核验

2026-11-18。独立只读核验已启动的 `continuation-standard-g11-20261118-data-v1`；没有重跑教师、搜索或模型，也没有改动运行状态。**实际 supervisor 身份与冻结预期一致，原 40 条生产者证据已全部提交采纳**。现场仍在运行，不能据此宣称 120 条完成或拟合、评估完成。

## 实际启动与 40 条采纳

北京时间 08:08:55 快照中，supervisor 身份 `f0fe37bc811553adab3288887dcfb20d3bc0fae6c3037224253a2ae04c9f1a18` 与 launch 的预期、worker 启动收据及实际 supervisor 状态一致；worker/campaign 身份为 `7eef0766886f80ac455956bcb4383c4fc5e50e8ae261dd64b3fb58f671bb49e9`。独立重算 329 项身份文件与 126 项 preparation 来源摘要，均相符，包括续轮协议。原子 checkpoint、input、plan、job、parent-import 和 ready 的封口或摘要一致。

前 40 条 checkpoint outcome 均为 `QUALIFIED / RECOVERED_SAMPLE`，含 train 32、validation 8；逐项核对新旧 receipt、旧索引、producer 身份及样本 SHA，复制的 40×5=200 个文件与父 shard 字节摘要、parent-import 和监督身份均一致。它们是**旧样本的实际采纳，不是 40 次新教师搜索**。父 25 条失败已排除，后续 324 候选由 314 未处理和 10 配额跳过组成；原有输入与完整状态按对象键排序的去重结果为 364/364，不代表对称或语义状态完全去重。

同一份快照的 checkpoint/progress 已记录 42 条处理：旧 40 条采纳，加新搜索 1 合格、1 次 `TIME_BUDGET` 无标签；下一候选在途。新搜索当时已完成的分母为 **2**，不是 progress 的 `attempted_inputs=42`。进度和 checkpoint 是运行中的不同时间读取，后续会继续变化。08:09 进程快照中登记 supervisor、host、guardian、worker 进程仍存在；这不是完成或强度证明。

候选池中 b 组 248、a 组 76；324 条里有 24 条来源状态的 `consecutiveSkips>0`。排序给 b 组较早的轮转机会，最终哪些能产出合格标签、PASS 目标是否为正，仍取决于实际处理和预算，不可把候选覆盖当作结果覆盖。目标是总 train 96、validation 24，即在旧 32/8 上再取得 64/16；未完成不发布完整 120 数据集。

## 版本与阶段约束

| 入口 | SHA-256 |
| --- | --- |
| 数据准备 `prepare-defensive-continuation-20261118.mjs` | `4c62e8a4ddba1ba9592d3ab173424ef62fc2248545ab1df1289152c6ca373c13` |
| 拟合准备 `prepare-defensive-continuation-fit-20261118.mjs` | `d328c3d96224b31180b3478c03b3aa17931298ced664f673fa9f238cbe00e401` |
| 评估准备 `prepare-defensive-continuation-eval-20261118.mjs` | `b11e6e8929a09574949e5750391010ec5be8b0c2cd1c93d2357afb3620e8e0cd` |
| 124 状态对照 `verify-relation-g11-continuation-parity-20261118.mjs` | `c2a1f9d47c06e8bd44932865af01f321ef9197ec93e5e90ec47b8ed82fb56a51` |

此前发现后续入口只引用首轮协议；最终版本已把续轮协议纳入数据、拟合和评估身份，并在拟合/评估时核前序阶段的协议摘要。协议 SHA-256 `ea15ef347b29b24f5985262216a1a1a66800f503990310099cfa6595a18b78ea`。parity 记录并检查同次运行期间协议未变，parity 本身不比较拟合阶段协议身份，前后阶段由各自准备器核对。

原始起点仍为 05:53:08.343，数据硬截止 **09:50:00**，拟合截止 **11:53:08.343**，总截止 **13:53:08.343**。fit 只接受完整 120/96/24 数据集，按新数据集身份重新复核 120 条，再按原官方入口进行固定 1000 次更新；新 fit 和 eval 尚未启动。124 状态 parity 是相同 JS 编码输入下的 JS/PyTorch CPU 前向比较，不独立证明 Python 规则或编码器一致。评估若执行则重复已观察 c/d 开局，仍是开发对照而非盲测。数据、消费/拟合、推理核验及对局重计算按冻结协议串行；准备器的候选校验与 parity 会启动 Python/PyTorch，不能当作无计算的静态步骤。

阶段快照：[CONTINUATION-STAGE-STATIC-AND-LAUNCH-REVIEW-20261118.json](CONTINUATION-STAGE-STATIC-AND-LAUNCH-REVIEW-20261118.json)，SHA-256 `69022da69894dadc5d16b9024997be8576487fd2cb327df34d898ccb559a9ca1`，含 40 条采纳索引和 receipt/hash。只读复核脚本保留 scratch `working/tmp/high-level-ai-20261117/continuation-launch-independent-audit.mjs`，SHA-256 `bde697bbb2784171fcf41ef351aab19072cbd08b7335d5b2aba6984a22a8409e`；动态进度只表示该时刻，不应覆盖为最终结果。
