# 原生战术首轮排查，2026-11-17

## 已观察到的局部失败候选

三人、三角形 g15、`territory-v3`、classic roots、显式顺序 BLACK → WHITE → PURPLE。输入来自既有 `multiplayer-cut-chain-defense-v1.json` 的 `reinforced-loop-retains-a-second-cut`，完整合法前缀、序列化输入、根状态和历史、源码哈希、Worker RESULT 收在 `native-tactics-results.json` 的 `witness`，原始记录在 `working/tmp/ai-root-cause-20261117/native-tactics/02.json`。序列化状态 SHA-256：`26a611140eaa1f0234be57530274581e6ae5c1057db168971643549467332aff`。这是已有前缀，不声称已经证明最小。

实际 source Worker 请求 `multiplayer-hard-v1`、`topN=3`、`timeLimitMs=1000`，返回 BLACK `[14,0]`。随后 WHITE 的 `[0,6]` 合法，BLACK 节点从 9 降至 2、节点加线覆盖从 26 降至 5，WHITE 从 3 节点变 4 节点；在该根动作之后直接吃掉的 WHITE 节点数为 0。用于比较的备选：

| BLACK 根动作 | 立即吃掉 WHITE 节点 | 下一位 WHITE 的合法直接切线回复中最大 BLACK 节点损失 | 最大覆盖损失 |
|---|---:|---:|---:|
| Worker `[14,0]` | 0 | 7，回复 `[0,6]` | 21 |
| `[4,6]` | 1 | 0 | 3 |
| `[6,4]` | 2 | 0 | 3 |

这里只穷举了下一位 WHITE 对 BLACK 当前线点的合法直接切断。PURPLE 的后续行动、非直接切断、全部对抗策略及落点后的终局胜负不在上述比较域内。不能把这张表当作全局胜负支配或胜率证据；两个备选也不是预设 oracle。初次 probe 没有计算 PASS；下方补做了原生 PASS 终局检查。另一项需要查验的是叶节点落子触发原生自动终局但搜索路径可能未触发的边界；本次诊断本身没有证明这种状态影响选择。

## 后续核验：立即获胜的 PASS 与完全求解小盘

在上面的三人根状态，BLACK 的 PASS 合法且立即使游戏结束。原生 `territory-v3` 离散面积为 BLACK 21、WHITE 11、PURPLE 1，BLACK 唯一获胜。对同一完整状态，请求 source Hard Worker 分别运行 1000 ms 和 3000 ms、`topN=5`，两次都选择 `[14,0]`；两个结果的前五项相同：`[14,0]`、`[12,0]`、`[13,1]`、`[9,0]`、`[12,2]`，没有 PASS、`[4,6]` 或 `[6,4]`。两次搜索均为 partial，内部 Hard 搜索时间约 650 ms；请求 3000 ms 并未使内部阶段延长到 3000 ms。PASS 是确定的立即获胜动作；`[14,0]` 之后的完整终局值尚未求出，所以不能声称选它必然输或不会获胜。详见 `native-tactics-results-round2.json`。

独立小盘参考求解的 `004` 局面（g5、双人、`territory-v3`、classic）中，合法前缀为 BLACK `[0,3]`、WHITE `[0,4]`、BLACK `[0,2]`、WHITE `[3,0]`、BLACK `[2,2]`、WHITE `[1,2]`、BLACK `[2,0]`、WHITE `[1,1]`；此时 BLACK 行动。参考求解完整根动作含 PASS、逐根全窗口搜索至原生终局，PASS 在双方最优应对下确保胜，而 `[2,1]` 对应和。实际 Worker 请求 depth 2、3000 ms、`topN=5`，三次均选 `[2,1]`，均报告 `completedDepth=2`、`partial=false`。这是该已求解状态上的明确胜负等级差异；PASS 在此例并非立即终局，不应与三人例混为一谈。参考求解正确性仍应独立复核；未在此处声称所有后续应对都和，也未据此推断其他棋盘或深度的表现。达到首个差异后按计划停止扫描，012 与其余状态尚未进行本轮 Worker 比较。

本次实际运行的是 `node web/tools/diagnose-native-tactics-20261117.mjs`，每单元独立子进程、外限 8 秒，依次逐单元保存原始输入与输出。该轮聚合写入因目标目录不存在失败，25 个原始单元保留，使用 `node web/tools/diagnose-native-tactics-20261117.mjs --summarize` 补写本收据；第 22 单元失败详情在聚合时已丢失，列为未知，不计入通过。所有数字来自本次实际结果，不重跑补造。新增 `node web/tools/diagnose-native-tactics-20261117.mjs --check-chain` 可重放该单例并对上述局部风险返回失败退出码，外限 8 秒；该入口在本次观测后新增，尚未重跑验证。由于策略按时钟截断，复跑可能选择不同动作，不能保证复现特定排序。该命令并不证明全局胜负。固定 seed 为 20261117，且时间预算和源码应一并固定。

## 决策过程及精确范围

- 第一基础排序的 `[6,2]` 是本轮 entry incumbent；原始基础策略分数未输出。基础排序中 `[6,4]`、`[4,6]` 分列第 3、4，PASS 第 64（均从 1 计数）；首轮请求并返回 3 项，第二轮两个预算请求 `topN=5` 的结果如上。
- 战术预检记录 64 根、146 probe，遇到终局 PASS 后返回 `terminal-requires-native-score`；`attemptedRoots`、`completedRoots` 均为空，`accepted=false`。这与局部直接切断结果不是同一个完整域的证明。
- 第一个 rollout 阶段计划 64 根、单一回复策略、12 rollout plies；记录评价 9 根、8 次完成比较、1 次接受改善。该阶段未完成，`partialRootDiscarded=true`，但已完成比较所带来的局部改善被发布：`partialPhasePublished=true`。内部 Hard 搜索报告 650.12 ms、`timedOut=true`。
- `[14,0]` 的 score 约 0.793、baseScore 约 2.171；共 9 个 heuristic leaf、0 个 terminal leaf、0 次 canonical score。它们属于有限回复和启发式搜索，既不是精确根 minimax 值，也不是原生终局结果。entry incumbent 的 0.350 是对应阶段值，不是基础排序的原始分数。
- Worker 的 RootTacticalOverlay 仅检查最终前两个候选，二者 `worstNodes=2`，输出 `preserved-no-dominance`。该现象不足以单独证明 overlay 是根因；需要同输入、同预算只关闭此项的对照。

## 其余观察与范围

25 个有完整输出：三个多人战术前缀、五个三人 PASS real-state 前缀、六个双人防守前缀各请求深度 2、3，以及其中五个请求深度 4。深度 2 中 5/6 完成，深度 3 中 4/6 完成，深度 4 的 5 个均为 partial；未完成深度不能称为完成搜索。三个多人战术例中前两个实际选择原夹具中的防守动作，第三个产生上述局部风险；五个 PASS real-state 均选合法落点，但不能据此判定一般主动 PASS 的优劣。各结果与合法下一手直接切断明细见 JSON。

25 个已保存单元记录的 Worker 加诊断 wall time 合计约 17.0 秒，不包括启动和聚合开销；单次外限 8 秒、总探索守门 105 秒。局面使用固定前缀与固定 seed；不同机器与负载可能改变按时截止的动作。未进行长训练、长自博弈、跨平台或浏览器体验验证。
