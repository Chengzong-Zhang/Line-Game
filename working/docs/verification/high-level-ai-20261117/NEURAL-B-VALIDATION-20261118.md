# 神经策略 B：g5 监督、恢复与数值验证（2026-11-18）

## 结果和范围

冻结源码提交 `a0065ab25ad3e5a5e72bdc7bc700258543493ec4`，在两个 g5 资格夹具（一条训练、一条验证）上完成 29/29 个独立监督阶段。26 个 CPU 阶段及 3 个 CUDA 阶段的 supervisor 均为 COMPLETE，最终 worker 均退出 0。这里的“通过”只指这些夹具和失败注入的检查；不表示完成 g11 新模型训练、棋力提升或产品准入。完整逐阶段 job、progress、状态、事件、标准输出和退出收据的 SHA-256 与逐 PID 记录见 [JSON 证据](NEURAL-B-VALIDATION-20261118.json)（JSON SHA-256：`7182810a189f146022cc0452865c503e76d328504ce48cbec98cd5c5db9477d8`）。

成功运行目录 `C:\Users\zcz\.codex\worktrees\lifeline-alignment-20261031\line game\working\tmp\defensive-neural-fixtures\run-ea20ff43c5a240f5acaaac7e23da76b3`；首次失败目录 `C:\Users\zcz\.codex\worktrees\lifeline-alignment-20261031\line game\working\tmp\defensive-neural-fixtures\run-26178bc3582340cea46659b12a81d5a3`。原始运行树、权重和检查点保持本机，未纳入 Git。各普通阶段由 `verify-defensive-neural-v1.mjs --create-job --run-root <运行目录> --stage <阶段> --python <rl310 Python>` 创建任务，再执行 `node web/tools/supervise-ai-experiment-20261117.mjs --job <阶段 job.json>`；direct kill 阶段的 job 指向原始训练入口和其真实运行目录。普通阶段 job 60 秒、worker 50 秒；direct kill job 120 秒、单 worker 50 秒，最多两次重启。具体参数和来源文件列表以本机各 job.json 及本报告 JSON 的 job hash 为准。

## 实测恢复、比对与边界

CPU 和 CUDA 的真实训练监督 run 均在两条样本准备完、第一次优化更新落盘后故意终止 Node 父进程，Windows Job Object guardian 排空进程树；supervisor 首次记录退出码 79、进度 3，第二次恢复完成，退出码 0、进度 5。supervisor 事件从首次 WORKER_START 到 COMPLETE 分别为 28.45 秒和 30.64 秒，包含守护、重启和收尾，不能当作训练吞吐。

各自的 step-1 快照及 proof 经现有比较阶段用 Python canonical 检查封口和 identity，确认含有 model、optimizer、CPU RNG、CUDA RNG 和独立 generator RNG 等字段；该检查只确认这些键存在，没有逐项核验其内容。按训练源码，CPU 路径的 CUDA RNG 字段为空列表，CUDA 路径保存可见设备的 RNG 状态；恢复时加载相应状态。CPU 恢复后候选权重与 CPU clean **逐项相等**，CUDA 恢复后候选权重与 CUDA clean **逐项相等**，两组各自的 candidate 原始文件 hash 也一致。我们另以只读 JSON/哈希方式复核同设备候选权重的 canonical hash。没有直接逐项比较 resumed 与 clean 的 Adam 参数/动量、最终 CPU/CUDA RNG 或 generator RNG 字节；最终权重相同不证明这些全部状态逐字相同。也没有把 CPU 权重与 CUDA 权重要求一致。

`prepare-crash/recover` 检查单元落盘后未推进索引的恢复，并用“重新复核已完成 train 即失败”的注入确认该夹具不重算；prepare identity/单元损坏、checkpoint 损坏、candidate 封口损坏、样本损坏、重复锁、暂停、旧线性同版本恢复和来源变更拒绝均由相应阶段检查。`stdio-unicode` 强制 ASCII/surrogateescape 文本流并完成两条准备与一次更新。`parity-0/1` 检查两个 g5 局面的 JS/PyTorch logits（阈值 1e-4）、合法归一化，并从 live engine 独立重算动作特征和 PASS；`encoder-live` 使用合成断边见证检查双方完整逻辑边及引擎状态未被修改。它们尚不证明 g11 浏览器端、手机端或完整历史表示等价。

失败首轮已有 13 个阶段 COMPLETE，`neural-resume` 单次退出后 supervisor 为 RETRY_EXHAUSTED。worker stderr 为 `UnicodeEncodeError: 'utf-8' codec can't encode ... surrogates not allowed`，训练入口返回 78，外层断言期望 0 而 worker 退出 1。总控另作不加载模型的复现，确认该 rl310 的 Windows 管道 `sys.stdin.encoding=gbk` 会把 Node UTF-8 中文路径解码成孤立 surrogate；随后源码改为从原始字节严格 UTF-8 解码，新目录重跑并通过 `stdio-unicode`。旧目录未原地恢复。

## 身份与进程

2026-11-17T20:12:26.152Z 对当时工作树重算，29/29 任务监督闭包身份匹配；将六个 B 文件从冻结提交取原始字节、其余依赖按当前可读字节重新计算，2026-11-17T20:15:50.403Z 仍为 29/29 匹配。2026-11-17T20:15:50.403Z 的工作树训练入口 SHA-256 已变为 `b129e86cd01980918c59e2c293acd8de0c2d43f8bbac41960f0955b20f90f78f`，不同于下表的已测提交；该后续修改未被这 29 阶段验证。各阶段的 stage-result 自身封口和 supervisor 状态封口已检查；fixture 随后续阶段变化，因此没有把历史 stage snapshot 与最终目录简单比较并称其不变。

2026-11-17T20:13:19.7164327Z 按成功和失败运行记录逐项查询 180 条进程角色记录、175 个不同 PID，包括记录到的 supervisor、host、guardian、worker 和两次注入的 Python PID；全部当时未出现在 Win32_Process 中。另扫描进程命令行，未发现包含任一运行根路径的进程。各条 PID、阶段和查询结果见 JSON。PID 在查询时不存在，不等于验证了之后任意时刻；其他短命 Python 进程未逐个记录 PID，不能称其均经 PID 逐项核验。

| 已测文件 | SHA-256 |
| --- | --- |
| `train-defensive-policy-v1.mjs` | `178fa0869b13cb94f8c24cf7e4d045cd8e0a723af0d71a5c0bc24c626584d72b` |
| `defensive-neural-encoder-v1.mjs` | `2349bab5f349fb7a4162de3f4d65510efcec972b039dd8524a91d196fa9ceca7` |
| `train_defensive_neural_v1.py` | `885212439c54a45434596607cba7ae86cdc131dbe71910c41ca31b3d97e3f3a7` |
| `defensive-neural-inference-v1.mjs` | `3186c48ef55c2913b3101bc1186c7a6851eae2af4499dcdaa1c6959167099889` |
| `defensive-neural-prepare-v1.mjs` | `556b404c97ef9a15c21635431e7af073f34b923b6f21ba44818b10931b36ae91` |
| `verify-defensive-neural-v1.mjs` | `a5acb16b6f30019194b4b8e1566e12e5dcf12bbe9115ea9fc665bbb264fa777f` |

## 阶段收据摘要

秒数按该 job 的首次 WORKER_START 到 COMPLETE 事件；普通阶段的进度 1 是测试阶段完成标记，direct 阶段的进度 5 才是 2 条准备 + 3 次优化更新。所有单项结果都仅适用于此夹具。

| 阶段 | 状态 | 尝试次数 | 进度 | 秒 |
| --- | --- | ---: | ---: | ---: |
| candidate-seal-corrupt | COMPLETE | 1 | 1 | 17.68 |
| checkpoint-corrupt | COMPLETE | 1 | 1 | 13.08 |
| cuda-clean | COMPLETE | 1 | 1 | 21.89 |
| direct-cpu-compare | COMPLETE | 1 | 1 | 8.21 |
| direct-cpu-kill | COMPLETE | 2 | 5 | 28.45 |
| direct-cuda-compare | COMPLETE | 1 | 1 | 8.44 |
| direct-cuda-kill | COMPLETE | 2 | 5 | 30.64 |
| duplicate | COMPLETE | 1 | 1 | 3.27 |
| encoder-live | COMPLETE | 1 | 1 | 2.99 |
| linear-clean | COMPLETE | 1 | 1 | 3.29 |
| linear-compare | COMPLETE | 1 | 1 | 3.29 |
| linear-resume | COMPLETE | 1 | 1 | 3.29 |
| linear-source-drift | COMPLETE | 1 | 1 | 3.27 |
| linear-start | COMPLETE | 1 | 1 | 3.30 |
| neural-clean | COMPLETE | 1 | 1 | 18.51 |
| neural-compare | COMPLETE | 1 | 1 | 3.04 |
| neural-needs-resume | COMPLETE | 1 | 1 | 2.73 |
| neural-resume | COMPLETE | 1 | 1 | 20.95 |
| neural-start | COMPLETE | 1 | 1 | 3.30 |
| parity-0 | COMPLETE | 1 | 1 | 8.79 |
| parity-1 | COMPLETE | 1 | 1 | 8.26 |
| pause | COMPLETE | 1 | 1 | 3.28 |
| prepare-corrupt | COMPLETE | 1 | 1 | 3.02 |
| prepare-crash | COMPLETE | 1 | 1 | 3.29 |
| prepare-identity-drift | COMPLETE | 1 | 1 | 3.02 |
| prepare-recover | COMPLETE | 1 | 1 | 3.29 |
| sample-corrupt | COMPLETE | 1 | 1 | 3.27 |
| setup | COMPLETE | 1 | 1 | 3.83 |
| stdio-unicode | COMPLETE | 1 | 1 | 13.93 |

## 尚未验证

未完成合格教师驱动的真实 g11 新候选训练、独立对手与真人盲测、产品浏览器入口、离线包、iPhone 真机或十秒端到端限制。两个样本不支持外推棋力、泛化或吞吐。完整历史只由原生规则及合法性保留，网络输入本身不编码完整历史；本机哈希与封口用于检测意外损坏，不是抵抗能控制本地目录的攻击者的数字签名。本次夹具未验证 consumer 对跨 split 语义等价状态的去重；后续修改及其回归以独立证据为准。
