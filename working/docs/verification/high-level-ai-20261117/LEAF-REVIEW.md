# 最终候选复核（在下方初审之后）

最终源码 `ab0419d7ca214b29394bcf6a1af613d59381fd42feec8a90051d92da248df2dd`、测试 `3cc4fd3a60d76f6f90a450ba7977aa732f782402ce8a5d87c4dfe372f9be4f10` 与 `LEAF-FIX.json` 及磁盘 SHA 一致。最终 diff 仅在原先三处修复基础上删除私有 `applyMinimaxAction` 的多余参数：之前所有新调用均默认 false，改为显式不传仍保持该行为。未改 Greedy、MCTS、其他路由或 GameEngine。就声明范围内的该补丁，**静态审查无阻断发现**；没有因此证明整体棋力、性能或其他路由正确。

作者根据初审补充的测试确实覆盖固定 086 中根/递归各自终局 `getWinner()` 和 10:2 缓存刷新，再分别对正常返回与计分后抛错比较 `_captureReplayState`、territory 两个 revision、缓存及 replay flag；自动跳过抛错也比较完整 replay 快照。这消除了下文初审中“尚未比较缓存/根计分异常”的具体证据缺口。它仍是固定反例而不是所有引擎内部状态证明，确定性 deadline 注入与真实浏览器/手机仍不在该新增测试中。`candidate-cache-final.txt` 和报告记录绿色，旧版两入口红测与六项回归由作者执行并记录；本审查未重复运行。

最终源码同状态 8s 单次测试 3142.8103ms、完成深度 2、12 搜索根，同选 `[2,7]`、分数 `-396.5`；基线 2828.512ms 为之前运行，不能作为严格配对统计或据此评估普遍开销。下文 e4ea 的 2910.8903ms 和 1000ms 数据均是清理前候选的原始观察，不是最终 hash 的复测。所有时间/样本与源码 identity 分开留存。

以下保留初审原文作为当时状态的记录；凡提及“建议补缓存回归”及“异常只测试递归”，由本节新增证据更新，不应再作为最终状态。其他限定仍然成立。

---
# 普通 Minimax 原生叶转换：独立静态审查

审查日 2026-11-17；基线 `6739adbc`，被审 `web/web前端/AIEngine.js` SHA-256 `e4ea793c5e3b279e30eee5ce8fcdf6ee024f6848b20a9321791394ba61e4d594`。本审查仅静态读 diff、测试、原始收据和性能脚本，复核 SHA 与基线副本，未重复跑测试、计时或训练。验证结果以工程作者的实际运行收据为依据，不宣称本人独立重跑。

## 审查结论

没有发现此次小范围补丁引入的确定性正确性缺陷；就所审代码而言，可限定称“普通 `AIEngine.js` Minimax 根及递归叶落子不再禁用原生自动跳过，固定例的序列化状态和叶值回归通过”。这不是所有 AI、所有 Minimax 路由、全部内部状态或总体棋力的证明。建议补充 cache/replay 状态的正常、异常和预算中断回归，再把恢复验证写得更强；这属于当前证据缺口，不能据此断言已有实际损坏。

**Greedy 不必先修才可作上述限定声明**。不过它仍通过 `applyMoveForAI(..., true)` 抑制原生自动跳过并直接使用通用启发式 `evaluate`；因此不能宣称全 AI 叶状态/终局处理修复。未来 Greedy 单独修时应同时检验终局价值语义，而不是仅恢复自动跳过便假定其会使用 Minimax 的真实胜负分。RootModeSearch 的 root-v2、双人菱形，以及从它继承的 `BudgetedMinimaxAI` 也不是本次改动范围；不能称所有名为 Minimax 的实现已修复。

## 改动及调用者

`AIEngine.js` 的三个变化分别是根 `searchAtDepth`、递归 MAX 和递归 MIN 调用 `applyMinimaxAction(engine, point)` 时不再给出叶层 shortcut 标志；它的默认值为 false，因此 placement 调用真实 `playMove`、PASS 仍调用 `skipTurn`。深度、20 个 placement 候选截断、根风险与战术重排、默认时间预算均未因本 diff 改动。递归按当前实际行动方决定 MAX/MIN，因此自动跳过后同一玩家连走可正确按实际 actor 分类。`applyMoveForAI` 函数仍供 Greedy 使用 `true`，MCTS 使用 `false`，这两个调用的逻辑未变。`AIWorker` 仍通过公开入口调用，未在本次静态审查中独立验证浏览器运行效果。

根和递归每一步原有 `try/finally` 调 `restoreState`，快照覆盖棋盘、逻辑边、完整历史、行动方、PASS 数、终局、位置 revision、territory revision 和 cachedTerritories；`searchAtDepth` 外层 finally 恢复调用者 `_isReplayingBatch` 和 `_checkDeadline`。现在更多 placement 真的调用 `_checkAndAutoSkip`，成本及终局状态可以变化，这是修复的预期行为而非等效提速。同步原生调用中不能抢占计时；超时时部分完成的根仍按既有 partial 语义处理，额外工作可能改变最终动作。静态上没有发现新代码绕过上述 finally，但这不是对所有引擎内部缓存、并发或异常的形式化证明。

## 测试审查与证据限度

`verify-native-leaf-transition-20261117.mjs` 原生重放 g5 前缀，对每个搜索候选/PASS 分别用原生动作构造期望叶、比较搜索时序列化状态与估值：覆盖 `[2,2]` 后 BLACK 同行动方、`[0,4]` 自动终局，以及根入口、递归入口、非终局、PASS 终局、v1/v2/v3；对 `[0,4]` 另断言 BLACK 胜、离散面积 10:2。保存的旧版红测记录分别显示递归 WHITE/0 对比 BLACK/1、根 WHITE/0 对比 BLACK/2；候选绿测日志及作者记录表明通过。正常及注入叶值异常、原生自动跳过异常后，测试检查 `serializeEngineState` 和 `_checkAndAutoSkip` 是否恢复。

限定：`serializeEngineState` 包含规则、格点、边、历史、根集、行动方与计数，但不含 `cachedTerritories`、`_territoryStateRevision`、`_territoryCacheRevision` 和 `_isReplayingBatch`。测试的期望与实际使用相同 `saveState/restoreState`，对共享快照缺陷不是独立 oracle；异常注入直接调用递归 `minimax`，不覆盖根 `searchAtDepth` 异常或 deadline 中断及其最外层 finally。故当前测试足以支持所比较的序列化状态、固定叶分与相应异常恢复，不能称“所有内部状态已验证恢复”。后续建议固定可导致 `getWinner()` 重算缓存的终局例，分别对根和递归的正常/抛错/确定性 deadline 分支，用独立读取的缓存深拷贝、territory revisions、replay flag、deadline callback、历史/根等对照，同时重算下一次合法动作/终局分以发现 stale cache；并明确快照实际适用的引擎范围。现有其他 root-v2/多起点回归只能说明对应测试通过，不是此补丁路径的 root-v2 普遍证明。

已读取红测和绿测文本，但未重跑。作者报告另列既有 6 项退出码 0；每项原始 `.out` 是控制台输出，精确退出码依报告记录，不能将其扩写为所有平台或所有规则组合通过。

## 固定 g11 预算对照审查

`cost.mjs` 读取同一冻结输入、按实际 actor 与原生动作重放、重新计算序列化状态 hash；作者四个收据输入 SHA 都为 `c327531abaecc8affb882942da3e32a8ce2df59dbce51d970343ff77f0fd3653`，状态 hash 都为 `86823133d848f7b1411dfc3bdf053434ea7635ea31cab8a95d686acb455cab71`。独立文件哈希复核输入及 candidate/GameEngine/test 均与报告一致。8s 基线 `base.js` 的 SHA 为 `2f052908e911e02d9bc7f247e85804521926ba7291693bcb4d6087166b3f9cb1`，与真实基线 SHA 不同；静态逐行比对 `6739adbc` 源和该文件，第 6 行起完全一致，前两项 import 使用相同 checkout 的 file URL。脚本用各自源路径/同一 GameEngine 构造并输出 hash，不是把改写副本误记为原源码。使用同一先后条件仅观察一次，无法排除 CPU 频率、预热及运行顺序影响。

- 8s：每边深度 2、各完成 12 个搜索根、同选 `[2,7]` 和分数 `-396.5`；候选 2910.8903ms，基线 2828.512ms，单例相差约 82.38ms。动作和首位分相同不表示所有根分数或更广棋力相同；`exactRoots` 是该搜索记录名，搜索仍存在 placement cap/启发式非终局，不能理解为完整游戏终局真值。
- 1s：两边均 partial、深度未完成；基线完成 4 根选 `[3,5]`，候选完成 3 根选 `[3,4]`。说明在该次时间限制下可见不同部分结果；不能归因于补丁的稳定耗时效应，也不能断言动作谁强。不能只报 8s 等值而忽略这项有意义的质量权衡。
- 均为直接 Node Minimax 单次 CPU 测试，不是浏览器 Worker 全链路或 iPhone 实测；输入 hash 相同亦不是足量、随机化的性能基准。无法由此给出尾延时、10 秒硬上限、手机功耗或总体胜率。

作者已保留 004 的旧结论：此前单因素对照表明其错误在该对照中不是由叶自动跳过导致；086 的直接动作曾改变但两个动作均为参考胜局。它们不可互换因果或视为本补丁赢棋证明。
