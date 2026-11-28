# Hard early comparison V1：有限验证协议草案

2026-10-24。**IMPLEMENTATION_PREPARATION / NOT_ADMITTED / NOT_RUN**。
本文件落实 `hard-early-comparison-v1-design.md` 的单一候选。它不是已冻结的执行协议；
缺失的战术独立预期、可执行 checker 和完整执行身份不能用本文代替。没有执行 ID。
本轮禁止游戏模块导入、游戏模块生成、AI 请求、pilot、预热、旧实验重跑和产品写入。

## 目的和决策

在相同 650ms 截止下，检验新增根动作后立即评价层能否减少完全没有比较的请求，
同时不损失原 12/24 步的完整比较。新增浅层改变算法及时间分配；成功也不证明棋力不降。
已失败的边 JSON 候选不包含在此次实现中。不得看到结果后修改门槛、换 fixture、
只挑人数或顺序、改运行 ID 重试。

## 来源与当前产品边界

双方均从当前源码的同一 11 模块闭包构造，含 Runtime、Rollout、Fallback、Value、
Search、NativeGeometry、GameEngine、AIEngine、ThreePlayerSearchAI、ThreePlayerAI、AIStateProtocol。
参考 Runtime/Rollout 保持原字节算法；候选仅由 `hard-early-comparison-v1-candidate.mjs`
的精确输入变换产生。各侧内部导入规范化为同侧唯一 basename.mjs，不保留 query，
拒绝闭包外依赖和重复模块身份。其余九模块两侧必须逐字节相同。

新计分 GameEngine 为 `3b70b69c4c480117a4952b06c279054ec535268b4293b04b4d63f960ac4b0fca`。
读取旧快照时保留其旧引擎来源，重新恢复完整物理状态、逻辑边、历史、跳过、认输和行动方，
令旧领土缓存缺失；不继承旧 score、winner、训练标签或验证资格，不重放旧轨迹。
双方都绑定同一新规则，不能用旧包/旧生成目录代替参考。

本轮现场已发现其他工作更新了本地包：`bea2a7c9587a8697e71a981a4e5f3cb92ff7bd92d8ad107b845ba6ba004e6911`，
240388B，入口 tag `20261024-v3-pocket1`。构建清单与本地 sourceMap 的 GameEngine 内容均为 3b70。
此前 v7/b9a05c8d 是历史身份；旧设计关于“当前包仍旧引擎”的时间点观察不能继续当现在状态。
新包的既有 Node 回执单独记录，本实验不重复执行它们，也不把它们当本候选的准入或棋力证明。

## 算法及发布契约

参考 `[12,24]`；候选 `[0,12,24]`。Runtime 的声明和实际构造须一致。
h0 只执行一个根动作及原生 auto-skip 后的现有 leaf，没有策略响应，不是一轮多人博弈。
完整完成本层所有 response-prefix/全部根后才进入下一 horizon。
保留全根、PASS、fallback 排序、响应策略、原评分、`.02`、原终局独赢证明和共同绝对截止。

同 horizon、同完整 response-prefix 的已完成 anchor 和 challenger 才算一个比较。
anchor 不计入 C。C0、C12、C24 逐项列出；每个 prefix 另有明细，不混为同一批唯一根。
当前已完成分数只能在本层比较，不能把不同层分数或旧 TopN 混入新 packet。

普通 anchor-only 保留上次 packet；首层没有 packet 时返回 fallback。
完成首个比较后原子发布当前层 packet，即使首选仍等于 fallback 也属于真实比较来源。
唯一合法根完整评价后可发布 single-root，C=0；原生唯一立即胜 proof 可以发布 proof-only，C=0。
proof 必须通过当前完整 prefix 的所有原生计分和 post-check，符合 V3、根动作立即 gameOver、
value=1、margin>0、至少两名存活；晚到终局/平局/启发值1/单存活/不完整评分均不能授予。
任何后续未证明 packet 都不能覆盖已证明当前根立即胜利。

仅私有 DEADLINE 中断可丢弃未完成根并返回旧 packet。
非法动作、非有限评分、错误身份和其他异常必须拒绝，不能静默变成 fallback。
`usedFallback` 只说明首选点相同；来源以显式 packet 为准。
须记录 active/published stage、publication kind、已评估根、比较数、完整覆盖、首个比较时刻及层。
`partialPhasePublished` 表示未完成活动层已实际发布，不能以选点是否变化推断。

## 固定正确性输入与独立预期

`hard-early-comparison-v1-fixtures.json` 负责规则数据；
`hard-early-comparison-v1-publication-cases.json` 负责发布控制事件及常量预期。
后续 checker 必须直接绑定其全部 case ID、输入和预期，任一缺失/跳过为拒绝。
不能从候选输出计算 expected，不能仅用参考实现一致替代独立预期。

必须区分三类：

1. 手工几何的多空腔/含敌整片排除/较大空腔/开链：坐标、连通片、面积和赢家预期独立列出。
   合成物理状态不宣称从初态自然可达；在它上面调用真实 PASS 终止也不能改变该来源类别。
2. fresh 开局及有限明确合法动作后的真实 PASS 终局：记录每个动作/auto-skip，独立 area/winner/margin。
   它只能证明所列自然前缀，不能替代自然空腔形成过程或复杂战术。
3. 发布/中断注入：覆盖完整 prefix、普通 anchor、同点比较、proof 保留、根/leaf/post-check DEADLINE、
   非 DEADLINE 错误拒绝、空 packet、单根以及 C0/C12/C24。抽象事件表不能冒称实际执行了原生计分内部。

自然空腔的单独静态输入现已补齐：size9 三人，B(4,0)、W PASS、P PASS、B(0,4)、
W PASS、P PASS 后以 B PASS 为 rootAction。三边12个友点加内部3点，独立预期 B/W/P=15/1/1，
margin=14/45。两位代理按源码独立静查合法性、无 auto-skip 见证及计数；没有执行引擎。
它补齐一份自然空腔输入规格，不表示原生恢复/终局回归通过，也不覆盖自然多空腔轨迹。

**尚未准入的缺口：** 贪心/切断/远端玩家威胁反例还没有独立确定的动作及赢家预期。
不得用合成面积例、mock 排名或与参考一致替代“已知必胜/防败判断不退”。
须先完成覆盖贪心和切断/远端玩家威胁的明确有限战术输入与独立预期审查，
再冻结完整 suite；当前不允许先跑一部分称 pilot，也不放宽此门。

## 固定成对筛查

原八份物理状态：size15，p3/p4/p5/p6 各 turn96、turn128。
具体文件/JSON selector/原始 hash 与恢复期望见 fixtures 文件。
每格 AB、BA 各一对，共 16 对、32 请求；A 是新规则参考，B 是候选。
精确顺序为 p3t96、p3t128、p4t96、p4t128、p5t96、p5t128、p6t96、p6t128，
每格先 AB 再 BA。不得额外预热、试跑、重试或置换顺序。

每请求 fresh 恢复及独立 runtime，topN=5，650ms，minimumImprovement=.02，candidateCap=null，
allowPass=true，rootPriors=null。size15 p3 使用 three-player-policy-v1，p4–6 使用 hex-player-policy-v1。
不导入训练模型，不用普通双人 Minimax 代替多人教师。

双方 caller 的 `_isReplayingBatch=false`，检查深值/原引用/descriptor、完整 fallback 排序一致、
原生落点合法性和 Superko。PASS 按 live-state 原生契约核查，不额外执行 PASS 探测。
算法不同允许选点不同；不要求完整输出相等，也不能以选点相同来过滤可比样本。
旧参考中的 completedRootComparisons 只计 challenge；published 来源需从真实记录解析，
不能简单用最后 anchor 反推。候选必须检查显式 packet 自洽、原始事件和聚合计数一致。

收益门同时满足才为有限收益通过：

- p4、p5、p6 各自四次候选请求中，至少两次最终发布 packet 含至少一次完整比较。
  已做浅比较但最终只发布 proof-only 不计入这两次；证明胜利单独报告。
- 总体零完整比较请求数严格减少，各人数不增加。此数基于实际完成 C0+C12+C24，
  并另列最终 packet 含比较与否，不能把累计工作冒充最终覆盖。
- C12 和 C24 各自总体及每个人数累计值均不低于同场参考；不能用 C0 抵消。
- 每个请求<=1000ms，整体及各人数响应中位数<=1.05*max(650,参考中位数)。
- 所有正确性单元通过，32 请求源隔离及输出合法、完整回执闭合、无外层强停/错误/漂移。

双零不计算 ratio，不宣称改善。必须披露全部 8 cell、16 pair、AB/BA 组和每人数结果，
每层比较/完整层/首次比较/实际发布覆盖、fallback-only/proof-only，以及时间包络。
未通过收益门为 NO_GAIN，不是崩溃；正确性通过不能替代收益门。

## 有界执行和冻结要求

沿用短有限验证边界：inner45s，父入口起 outer执行48s、held退出49.5s、全部关闭50s。
该总限包括正确性和成对筛查；若清单无法在限内完成即关闭，不延时、不拆成重试挑选。
父进程保留精确 Node handle/PID/FILETIME，禁止按进程名终止；仅既有 server41680 的精确身份可豁免。
派发前独立进程冲突检查；STOP/PAUSE 关闭此短 run，不恢复。CreateNew 防重复，增量 flush 每个已完成单元。
收据写后时间用同父时钟单列，不称独立 logger。必须保留原始退出码及 source-before/after。
不能用 shell 后续成功命令遮盖 checker 失败。原长任务准入和历史预算完全不变。

当前没有 checker、outer、执行 ID 或可执行准入 manifest。准备来源清单仅作静态审查；
未来必须另行完整绑定协议、候选、fixtures、checker、outer、全部11模块、策略、原始来源、运行时身份，
经独立审查和冻结后才能一次执行。准备文件修改必须重新审查，已冻结历史不改 expected。
无需为此扩建 V4e、长任务监督框架或恢复教师 cost/训练。

通过有限门也仍是实验候选；产品、棋力对战、浏览器以及发布各需独立证据。本协议没有推广授权。
