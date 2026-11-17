# 搜索路径与可证伪根因审查（静态，2026-11-17）

基线 `c83d177dd38f262363a4c1c9347776a91a173b5e`，仅源码审查，未运行造局、搜索或测试；以下所有坏棋机制均**未复现**，不是棋力结论。既有空结果/relocate 修复不证明策略强度。

## 实际路径和边界

- Worker `web/web前端/AIWorker.js:177-213,228-235,260-265,284-342` 从完整序列化状态重建引擎；双人普通三角 `strategy=minimax` 进入 `AIEngine.js` 的经典 Minimax；只有 `root-v2` 或双人 diamond 才转 `RootModeSearch.js`（`AIEngine.js:792-802`）。两者相似但不可将某一路证据当成另一路结果。显式 `turnOrder`、三人原生 triangle、Hard ID 走 `MultiplayerHardWorkerRuntime.js:5-8` → `MultiplayerHardResources.js:7-11,21-27,45-52` → `MultiplayerHardRuntime.js:298-350`，实际是基线策略、逐对手回复比较和 rollout，不是通用 paranoid `MultiplayerSearch.js:441`。
- 双人经典的 `orderMinimaxMoves` 将根和递归节点的合法 placement 按战术层排序后截前 20（`AIEngine.js:682-695,743-745,859-869`）；`RootModeSearch.js:739-752,853-857,1070-1092` 同样有 20 placement 上限。PASS 在排序后独立加入递归与根，只有排名第一才返回 PASS（`AIEngine.js:869,918-924`）。Worker 会先选择可证明立即独赢的 PASS（`AIWorker.js:8-15,284,327`）；通用 overlay 遇首/次候选为 PASS 会保留原顺序（`RootTacticalOverlay.js:13-16`）。
- 双人收到 deadline 时经典路径直接跑指定深度，可能返回已完成根的部分排序；`completedDepth=0, partial=true`（`AIEngine.js:803-805,869-917`），`exactRoots` 只是已算根计数，**不等于完整合法根或完整树**。diamond/RootMode deadline 超时则回首个合法动作并报告 `legal-fallback`（`RootModeSearch.js:923-937`）。实际递归仍是 20 候选选择性搜索；完成深度不是原生全动作的证明。
- Hard 的 `candidateCap:null` 不代表所有动作都有完成比较：fallback 的线性排序可超时变 `partial-linear` 或 `deadline-pass`，v4 仅对 `rootWidth` 子集比较（`MultiplayerHardFallback.js:91-103,127-145`）；如有余时，Hard 使用完成的基线做回复比较或 rollout，选择来源分别记录（`MultiplayerHardRuntime.js:316-367`）。Worker 的首个合法 PROGRESS 是应急动作，后续才可能更新为策略候选；空结果可回用该 progress（`AIWorker.js:298-332,355-357`）。外层 deadline 与 Hard 内部 650ms 有别，结果和 progress 不能混成“完成搜索”。

## 五项可证伪预测与单因素接缝

1. **叶落子漏判自动终局**：经典 `AIEngine.js:86-115,735-757,869-873` 在最后一层 placement 禁用 `_checkAndAutoSkip`；原生 `GameEngine.js:3008-3013,2725-2746` 可能由全部存活玩家无非 PASS 动作设置 `gameOver`，但叶 `evaluate` 仅在 `gameOver` 为真时用原生赢家 ±1,000,000（`AIEngine.js:721-732`）。RootMode 对应 `RootModeSearch.js:85-102,133-144,831-850,883-885`。预测：存在合法前缀，其某个叶 placement 后双方均无非 PASS 动作，原生结束而快捷分支不结束，因此同一根值可不同、甚至改选。最小 seam 为同完整快照/动作仅切换该叶快捷开关，记录两引擎逐玩家合法性、`gameOver`、原生面积/赢家、叶值及根排名；再用真实 Worker 复验。当前未证明这样的合法状态可达，也未证明排名逆转。已查 `verify-classic-minimax-complete-iterations.mjs` 与 `verify-ai-result-compatibility-20261117.mjs`，未见该具体叶 placement 边界断言；不代表全仓无覆盖。
2. **唯一防守或反击排在 20 名之后**：预测同一完整状态中 oracle 唯一不败根或唯一对手反击被上述排序截去，从而误选；该截断同时作用根和递归，因此需分别只放开根 cap 或只放开特定对手节点 cap，保持排序、深度、其余策略固定，记录全合法动作数、被排除动作与其排序、实际访问集合、同一完整终局参考值。g5 若合法数不超过 20，此机制在该节点不可成立；先检查覆盖，不可把顶层 `candidateCap:null` 套到双人。
3. **根风险与战术偏好逆转更好的终局**：经典 `AIEngine.js:878-890` 从搜索值减 1.5 倍即时风险，即使搜索子树含终局也无依据值类别豁免；风险对根动作本身已终局为零（`AIEngine.js:638-645`）。双人 cut-chain 用前四个 placement 的攻防支配直接调整次序而保留原 score，不检查 score 差（`AIEngine.js:553-625`，RootMode 对应 `RootModeSearch.js:609-683,1102-1114`）；Worker `RootTacticalOverlay.js:61-75` 同样可不比较搜索分数交换前两项，但碰到立即终局或 PASS 会保留。预测根搜索已证明不同终局胜负的两步可被惩罚或较浅防守偏好交换；对同局分别只令风险系数为 0、只禁 cut-chain、只禁 Worker overlay，其他条件不变，记录改动前后原始根值、风险、overlay receipt、完成深度与原生终局证明。要区分终局搜索值和启发式值；仅打分数差并不证明完整胜负。
4. **Hard fallback/局部比较导致差动作**：预测同一局、同预算下早期线性排序尚未完成时选 `partial-linear`/`deadline-pass` 或 Worker progress，较完整基线不同且参考胜负较差；或 complete-next-opponent resilience 选出比完整原生参考差的动作。固定源状态与单调模拟时钟，仅调中断点，分别捕获 `decisionSource`、`fallbackSearch`、`baselineComplete`、tactical receipt、PROGRESS 与 RESULT；比较完整基线及独立终局 oracle，禁止将只完成部分候选的对照称全量搜索。Hard 回退策略和通用 Worker 首个合法进度是不同来源。
5. **终局缓存或状态边界影响评分**：Worker 恢复缺失领土缓存时把 cache revision 默认置 -1（`AIWorker.js:192-213`）；经典 save/restore 复制棋盘、边、历史、行动方、跳过、版本修订及缓存（`AIEngine.js:37-83`）。Hard rollout `canonicalAreas` 独立调用原生 `_updateTerritories`，按完整棋盘/边/行动方 hash 缓存面积（`MultiplayerHardRollout.js:98-124`；`GameEngine.js:2523-2541`），所以不能仅凭缓存存在断言污染。预测同一合法状态在缓存冷/热或分支访问顺序不同下原生面积或动作不同。固定完整状态与历史，只切缓存有效性或前序分支访问顺序，比较直接原生面积与每个终局叶，复核状态恢复 hash、跳过数和缓存 revision。历史影响合法性，不能拿同盘不同历史差异直接称缓存 bug；如果直接原生面积一致且顺序变化不改结果，该假设在此样本被否定。

测试须固定 `territory-v3`、classic roots、显式 turnOrder、完整历史和规则，保留独立原生终局参考的求解范围；未完成、截断和启发式叶均不得称为精确终局 oracle。以上测试方案均未执行，计算成本为零。
