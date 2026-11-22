# 父模型 d0 补充对局：冻结计划与启动缺口（2026-11-22）

本计划单独回答候选 bfc 对训练父模型 d0 的有限对局表现，不改变原终评 32 局，不选择或替换开局，不以开发赛或终评胜负决定是否启动，不进行训练或产品准入。

- 对局：R2 冻结的四个终评前缀各换座，A 批前缀 1–2 四局，B 批前缀 3–4 四局，合计最多 8 局。
- 候选 `bfc28d6156cc3fc835ed2fc6f18050104061cd42f30c36fd353ac9d8137f0e7a`，父 `d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15`；沿用 V8 `7500ms/1024 simulations/2048 nodes/16 depth/10000ms timeout` 及终评规则、200 plies 截断。
- 启动门：原终评两批各 16 结果，封印 checkpoint、summary、progress、supervisor 身份一致，最后一次 worker 正常退出；仅以完成证据判定，不查看胜负作为启动条件。补充赛首次启动必须严格早于北京时间 11 月 22 日 23:20，即 epoch `1795360800000`。全任务绝对截止 11 月 23 日 00:30，即 `1795365000000`；截止强制停止，保留已完成单元。
- 本计划首启时间限制不应阻止已经合规启动的任务在截止前恢复，必须由不可变、绑定补充计划和原终评完成证据的首启收据证明。无收据或收据无效时，不得在 23:20 后补造收据或开启任务。B 批仅在 A 批干净结束后运行，无论 A 胜负如何。

独立计划及两份配置位于 `working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000/parent-d0-supplement-20261122/`。计划 SHA-256 `7d9d576134f81468f4f2fe5baf18ab8d45a767562541b14c8105b47d3d5046c2`；A 配置 `71639ee49ed23fd376bd2f161c5fbbde368134cddd954b428884f731e9ecb63e`；B 配置 `092e2cd9ebe9ffebae579cf84affe6f5e56a34ad07ecfc881ade80a4899bc40a`。该计划有意标记 `PREPARED_NO_LAUNCH_WIRING`，不是执行许可或恢复演练通过证明。

## 已有能力与尚缺接线

`run-native-pv-arena-v8.mjs` 原生支持两个模型、两个开局和明确的换座赛程；保存单位级 checkpoint、逐手状态及增量结果，重启验证身份并继续。`supervise-ai-experiment-20261122.mjs` 和 `supervise-three-player-job-v2.mjs` 提供独立监督、运行目录互斥、截止、PAUSE/STOP 和有界重试。

原终评 checked runner 和登录恢复 guard 将计划、两批各 16 局、路径及原对手写死；不能用它们直接执行本计划。直接把 V8 命令放进 generic supervisor job 也不能自动验证原终评完成、23:20 首启上限、跨批串行与登录恢复，因此当前没有生成可直接启动的 job。

最小可行实现是新增独立 checked gate 和两个监督 job，gate 绑定本计划、两配置、原终评计划与来源哈希，验证原终评两批干净完成和全部相关 STOP/PAUSE；以不可变首启收据区分首次启动和续跑。另需独立守护/登录恢复接线，在 A 干净完成后仅启动 B、保持单一活动 supervisor、校验收据与最新 checkpoint 并在截止后拒绝恢复；不得使用会删除 STOP/PAUSE 的 `--resume`。源和配置不符、封印错误、终态故障或无进展重试耗尽必须停止。

启动前应在隔离低成本 fixture 演练 worker 中断与续跑、重复启动互斥、监督者退出与恢复、A/B 接续、STOP/PAUSE、首启时间边界、截止、损坏和来源变更拒绝，并确认完成单元未重复。上述自动串行、登录恢复及演练当前均未完成，不得将本计划称为可安全执行或已运行。

完成后对 8 个计划单元分自然终局、超时、错误、截断、未完成逐一记录，按座位给胜平负，以原生规则重放 before/after 哈希、最终面积及赢家；样本最多 8 局，不能据此宣称稳定超过旧模型。

## 补充接线更新

已新增 `working/tools/run-PARENT-D0-SUPPLEMENT-20261122-checked.mjs` 与 `working/tools/prepare-PARENT-D0-SUPPLEMENT-20261122.mjs`，并在原补充计划和配置原字节不变的前提下准备独立 binding 及 A/B job。binding SHA-256 `1a8c0a7bd42a8c18efaadd4cc79e36e97ecc9cbc2f724b0e1d55068e8b54f9ac`；A job `bdff123c8ccdf911c971142408a1f5587caa218fc488ca4f617651d55ece20b7`；B job `cef8b7f2a7294fc73b54c4ed0cd4a717f2496f882bd292dc7fd961dd925ab03e`。

checked runner 调用原终评只读审计器，要求 32 局均有结果且两批最后一次 worker 退出正常；首个 worker 在 23:20 前独占创建首启收据并绑定原终评证据与执行绑定，后续恢复须验证收据；B 批还核验 A 四局、摘要及最后一次干净退出。实际对局仍由 V8 和通用 supervisor 负责。手动串行启动时，在当前仓库根目录分别使用以下命令；只有原终评满足条件且恢复 guard 验证和演练完成后才启动 A，A 干净完成后才启动 B，两个命令不带 `--resume`：

```powershell
$parentRoot = (Resolve-Path 'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000/parent-d0-supplement-20261122').Path
node web/tools/supervise-ai-experiment-20261122.mjs --job (Join-Path $parentRoot 'batch-a/job.json') --detach
# A 完整且退出干净后：
node web/tools/supervise-ai-experiment-20261122.mjs --job (Join-Path $parentRoot 'batch-b/job.json') --detach
```

已验证实际原终评未完成时拒绝、截止/错误绑定/无效 batch 拒绝；V8 的 G5 假搜索中断恢复测试通过。此时未启动补充赛，guard 的独立检查和全链路演练状态仍应以其报告为准。上述“未生成可直接启动 job”描述适用于此前准备阶段，不再反映本次新增接线。
