# Hard early comparison V1：完整有限 suite 协议

2026-10-24。协议版本 `lifeline-hard-early-comparison-suite-v1`。
**本文件为单次有限 suite 的准入协议；协议与 manifest 不代表执行已完成。**
旧 protocol-draft、全部旧输入、数学证书和静态审查原字节保留。
最终 true manifest 的完整字节经独立绑定审查、冻结，并完成计算窗口交接前，
不得调用任何 helper、文本变换、生成模块、游戏方法或 AI 请求；这些条件完成后仅允许本协议的单次 suite。
预热、pilot、旧实验或训练不在本协议授权范围内。

## 1. 唯一问题、唯一运行和结论范围

比较插桩参考 `[12,24]` 与候选 `[0,12,24]` 在相同650ms内部截止下的完整比较工作量。
候选 h0 执行一个根动作及原生自动跳过，然后评价现有叶；它没有策略响应，不是一轮多人博弈。
这是算法及时间分配改变，有限收益通过也不等于棋力不降或任意局面一秒保证。

唯一拟定 runId 为 `hard-early-comparison-v1-r1`，唯一输出根为
`local_artifacts/multiplayer-20261024/hard-early-comparison-v1-r1`，
retryPolicy 必须为 `NOT_RETRY`。不得按结果换状态、换人数、换顺序、删检查、改门、加预算、
重跑、续跑、拆成选择性成功片段或换运行ID。错误、停止、超时和部分输出均保留并关闭此run。

全部必要检查按第4节固定顺序组成一个总限内的suite。任何失败可以立即拒绝并停止；
停止后的部分记录不能称完整通过，也不能补跑剩余部分后拼接。不得跳过失败单元继续取得通过资格。
通过只能来自同一完整运行、全部固定单元和完整父子关闭收据。

## 2. 允许来源及来源身份

最终manifest必须逐一绑定每个来源的仓库相对路径或固定绝对路径、字节数、SHA256及roles。
现有96项静态库存 `hard-early-comparison-v1-greedy-custom-inputs.json` 是来源证据，
不是执行manifest。既有库存项全部保留为绑定证据；其中旧size9战术、V4/V2模型、产品包、
旧回执和旧清单只是历史或上下文，不能因出现在sources就成为本suite的执行输入。

允许的游戏执行闭包恰好是以下11个 `web/web前端/` 源模块：

1. MultiplayerHardRuntime.js
2. MultiplayerHardRollout.js
3. MultiplayerHardFallback.js
4. MultiplayerHardValue.js
5. MultiplayerSearch.js
6. MultiplayerNativeGeometry.js
7. GameEngine.js
8. AIEngine.js
9. ThreePlayerSearchAI.js
10. ThreePlayerAI.js
11. AIStateProtocol.js

两侧均使用当前原生V3规则。GameEngine来源必须是
`3b70b69c4c480117a4952b06c279054ec535268b4293b04b4d63f960ac4b0fca`。
参考不使用旧产品bundle或旧生成目录。各侧静态导入统一为同侧唯一basename.mjs，去除query；
禁止闭包外依赖、同一源的第二模块身份或另一份GameEngine。其余九个非Runtime/Rollout模块
在双方的相同规范化之后必须逐字节一致。原始源码前后不变。

唯一允许的八个执行辅助源码均位于 `web/tools/experiments/`：

| manifest键 | 精确文件 |
|---|---|
| candidate | hard-early-comparison-v1-candidate.mjs |
| baselineObserver | hard-early-comparison-v1-baseline-observer.mjs |
| publication | hard-early-comparison-v1-publication-adapter.mjs |
| numeric | hard-early-comparison-v1-numeric-adapter.mjs |
| rules | hard-early-comparison-v1-rule-checker.mjs |
| forcedCut | hard-early-comparison-v1-forced-cut-checker.mjs |
| greedyCustom | hard-early-comparison-v1-greedy-custom-checker.mjs |
| screenAnalysis | hard-early-comparison-v1-screen-analysis.mjs |

唯一五份可执行case文档均位于 `docs/verification/multiplayer-20261022/`：

| manifest键 | 精确文件 |
|---|---|
| rules | hard-early-comparison-v1-fixtures.json |
| publication | hard-early-comparison-v1-publication-cases.json |
| numeric | hard-early-comparison-v1-numeric-cases.json |
| forcedCut | hard-early-comparison-v1-tactical-forced-cut-draft.json |
| greedyCustom | hard-early-comparison-v1-tactical-greedy-custom-draft.json |

源文档名保留draft，表示来源类别；本协议不改其数学、状态或预期。所有case按原数组或checker固定顺序全部执行，
不得从候选输出生成expected，也不能用两侧一致代替独立预期。

策略只读取以下固定资产：

- size15三人以及size6/8战术：`web/web前端/assets/research-ai/three-player-policy-v1.json`，
  SHA256 `8cd1a2f36267f96b1e32b7749a9cdc785f489ea7ec12e31aee0beb0a72901794`。
- size15四至六人：`web/web前端/assets/research-ai/hex-player-policy-v1.json`，
  SHA256 `74aa7f945c3ea7ff5ca3edc9e7bdc431dc0ec5ad56d2563ce6d6d24c0494162b`。

size6/8/15三人均走V1及 `interruptible-original-linear`；V4只覆盖size5/7/9。
旧size9的V4/V2路由材料仅保留为历史边界，不在本suite中调用。不得加载训练checkpoint、
重新训练模型或以双人Minimax替代本次多人策略。

允许在获准的唯一运行中按已绑定变换生成25个隔离文件：
参考11模块、候选11模块、两个不导入游戏的synthetic适配模块，以及候选侧native-root桥接模块。
native-root只复用候选同侧11模块身份；两个synthetic模块的发布/数值mock不得混入原生screen。
生成身份由精确绑定输入和变换派生，当次记录写出后的字节与hash、导入前及结束时重核；
准备阶段不得调用变换来伪造“已验证生成身份”。

固定Node路径为 `C:/Program Files/nodejs/node.exe`；
固定PowerShell路径为
`C:/Users/zcz/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/powershell/pwsh.exe`。
两份可执行文件也必须在sources绑定字节与hash。产品bundle及build manifest仅作漂移和上下文读回，
不得导入或发布；不写共享游戏源、产品设置、网络服务、模型资产或长任务配置。

## 3. 插桩参考必须明示

参考Rollout除同侧导入规范化，还应用已经绑定的
`prepareHardEarlyBaselineObserver`。它在原参考的实际published赋值处同步记录phase，
结束时读取实际published数组。原参考普通深层anchor覆盖旧published的行为保留。

**该观察会增加参考执行开销。** 赋值观察随已完成anchor/challenger重复执行，结束时还构造记录。
评分、根顺序和继续搜索条件不变，不代表共同650ms截止下的返回值和完成量必然等同未插桩产品。
所有报告、对照表和收益措辞必须称“插桩参考”，并保留referenceInstrumented=true。
有限通过不能外推为未插桩产品提速。不能从最后anchor、usedFallback或累计比较数猜测参考的实际发布包。

## 4. 不可裁剪的固定阶段

manifest.phaseOrder精确为
`["rules","publication","numeric","forcedCut","greedyCustom","screen"]`。

| 阶段 | 固定必要记录 | 覆盖与限制 |
|---|---:|---|
| rules | 14 | 原fixtures的4组合成计分、9自然前缀/PASS终局、1 Superko；原生规则与独立预期 |
| publication | 46 | 原case顺序的发布、prefix、proof、DEADLINE及非DEADLINE错误控制；mock不冒充原生几何 |
| numeric | 18 | 9非法leaf、6非法area、3合法边界；真实候选防线触发，不由checker手抛预期错误 |
| forcedCut | 5 | size6的D/G/PASS三条完整原生分支，加参考/候选两个真实默认factory请求 |
| greedyCustom | 7 | size8的D40/D50/G/PASS四条完整分支、1真实特征/线性argmax复算、2默认factory请求 |
| screen | 32 | 原8状态各AB与BA各一对，16对32请求，附完整固定门分析 |

共90条正确性单元记录及32条screen请求记录，即122条必要记录。正确性中含4次战术factory请求，
这4次已经包括在5/7中。还包含规则阶段13次native-root受控getTopMoves，以及46+18次mock控制流调用；
不能把32个screen加4个factory称作全部调用。各层性质分开记录，不用mock或受控单根补充screen样本。
筛查对数16是聚合，不是额外请求。模块生成、来源核对、恢复、检查、记录及分析也全部占同一suite总预算，
不是可以在计时外增加的试跑。case未完成、缺行、重复或顺序不符均拒绝完整通过。

规则阶段的合成状态不声称自然可达；自然前缀只证明其明确动作链。发布/数值控制案例明示mock来源。
size6为正向防守例：完整h0已经选择D，不能冒称贪心失败。
size8为自定义起点贪心失败例：完整h0选择G，真实后续D胜、G/PASS败；P40/P50两个合法分支都保留。
size8主V1回复选择P40的特征复算是独立选择验证，不是Runtime内部动作trace。
它不替代原8份size15状态或默认起点教师校准，也不暗示长对战/长训练准入。

每个原生战术checker保留完整网格、显式边、根、history顺序、修订、自动跳过、行动方及原生终局比较。
远端座位不等于实际rollout步数；合法PASS存在，但真实策略有MOVE时不选择PASS。
所有horizon值与独立预期、完整domain及factory默认路径均按冻结checker核对。

## 5. 原八份size15物理状态与32请求

仅使用fixtures.json内的 `historicalPhysicalSnapshots`、`historicalPhysicalSourceFiles`、
`historicalPhysicalSourceDefaults` 和 `restoreContract`。manifest不维护第二套selector/状态hash。
文件根固定为 `local_artifacts/multiplayer-20261023/metrics-loop-v3-fixtures-v2-r1/`。

A=插桩参考baseline，B=候选candidate。索引从0开始。

| 顺序cell | 原始文件 | JSON pointer | requestIndex及固定side |
|---|---|---|---|
| p3t96 | p3-native-v3-complete-prefix-replay.json | /1/state | 0 A, 1 B, 2 B, 3 A |
| p3t128 | 同p3文件 | /2/state | 4 A, 5 B, 6 B, 7 A |
| p4t96 | p4-native-v3-complete-prefix-replay.json | /1/state | 8 A, 9 B, 10 B, 11 A |
| p4t128 | 同p4文件 | /2/state | 12 A, 13 B, 14 B, 15 A |
| p5t96 | p5-native-v3-complete-prefix-replay.json | /1/state | 16 A, 17 B, 18 B, 19 A |
| p5t128 | 同p5文件 | /2/state | 20 A, 21 B, 22 B, 23 A |
| p6t96 | p6-native-v3-complete-prefix-replay.json | /1/state | 24 A, 25 B, 26 B, 27 A |
| p6t128 | 同p6文件 | /2/state | 28 A, 29 B, 30 B, 31 A |

每cell先AB(round0)、再BA(round1)；pairIndex=floor(requestIndex/2)，orderIndex为本对的0/1。
具体原始文件bytes/hash、8个stateSha256、sourceV2StateSha256、actionsSha256、actionsLength、
行selector及完整恢复metadata必须逐项使用原fixture，不由抽样或候选结果决定。
stateSha256是对选中原row.state按其属性/数组顺序做UTF-8 JSON.stringify、无换行后的SHA256。

旧快照的历史重放引擎是3351258b794ec9af4c09579eeb8be127900e7a7da07ed030c15aac19e4e46627。
它们只提供物理输入。原V2 fixture和历史回执只核身份；actions仅核来源hash，不重放、不重新生成。
必须由当前V3原生方法fresh恢复全部网格、所有玩家边、根、规则、history顺序、修订、turn、skip、
认输、行动方和gameOver，并核expectedRestoredMetadata及完整roundtrip。
保留新鲜原生territory cache对象、令cacheRevision=-1，不继承旧area、winner、训练label、
historical passed字段或任何验证资格。缺失完整物理状态不降级为简化恢复。

每请求独立fresh source和独立runtime，caller的_isReplayingBatch=false；
固定topN5、650ms、minimumImprovement=.02、candidateCap=null、allowPass=true、rootPriors=null。
响应策略与fallback排序来源不变。650ms由真实getTopMoves共享绝对截止覆盖其fallback和rollout。
elapsedMs只包围真实getTopMoves调用，包含策略内部工作；恢复/外部检查不冒充请求思考时间，
但仍在45秒suite及父总时间内。此边界不包含浏览器渲染、网络或设备端到端延迟。

每次调用前后核caller深值、原引用、属性descriptor、prototype及完整序列化hash；
核原生落点合法性及Superko，PASS按live-state原生契约核查，不额外执行PASS探测。
完整fallback完成时保存全排序；同一pair双方完成时比较同序全排序。
固定size15路径fallback-only输出必须等于完整线性排序前5项，不把V4例外套进来。
算法不同允许选点不同，禁止以选点相等、谁赢或谁更快过滤可比请求。

## 6. 发布与数值契约

参考horizon=[12,24]、候选=[0,12,24]；Runtime声明、构造结果和统计须一致。
保持全部根、PASS、fallback顺序、原评分、.02、原生独赢证明和同一绝对截止。
本horizon的全部根和全部response-prefix完成后才进入下一horizon。

C只计同horizon、同完整response-prefix中已完成anchor与challenger的比较，anchor不计C。
分别记录C0/C12/C24及每prefix明细，不能跨层合并成一个唯一根覆盖。
普通anchor-only保留前一packet；无packet时保留fallback。第一个完整比较后原子发布本层packet，
即使首选仍是fallback也是真比较。单合法根完成可发布single-root但C=0；合法立即独赢proof-only亦C=0。

proof要求当前完整prefix的全部原生计分及post-check完成，V3、根动作立即gameOver、
value1、margin>0、至少两名存活。晚到终局、平局、heuristic1、单存活、未完成计分不授予proof。
已证明根立即胜不能被后续未证明packet覆盖。不同层分数、旧TopN不得混入当前packet。

只有私有DEADLINE sentinel可中断未完成根并返回既有packet。非法动作、非有限评分、错身份及其他异常拒绝；
同名“DEADLINE”错误对象不是sentinel。usedFallback仅表示首选坐标相同，不代表来源。
必须核active/published stage、publication kind、覆盖、比较数、完整层、first comparison时间及层、
partialPhasePublished与原始事件一致；累计已做工作不能冒充最后packet覆盖。
参考无法观察的first-comparison字段明确为null/未观察，不用猜值填充。

原始证据严格JSON复制。真实raw记录中只允许PASS项的baseScore=-Infinity按明确JSON pointer编码为
字符串"-Infinity"，原内存比较仍使用真实数值。其他意外非有限值拒绝；不能静默转null。
数值mock文档既有$number编码仅用于声明的非法测试输入，不能扩展为真实输出豁免。

## 7. 所有原收益门同时保留

1. p4、p5、p6各自4次候选请求中，至少2次最终发布packet含至少1个完整比较。
   累计浅比较后最终proof-only不计这2次；proof单列。
2. 总体零完整比较请求数严格减少，且p3/4/5/6各自不增加。零数由实际C0+C12+C24计算，
   另列最终packet是否含比较。
3. C12与C24分别在总体和每个人数累计值上不低于同场插桩参考；C0不能抵消深层退化。
4. 双方每次请求<=1000ms；总体和每个人数候选响应中位数
   <=1.05*max(650,对应参考中位数)。
5. 全部正确性/战术单元、32请求隔离及合法性、完整来源前后核对、原退出码和45/48/49.5/50秒关闭均通过。

披露所有8 cell、16 pair、AB/BA组、每人数和总体；包含每层比较、完整层、首次比较、实际packet覆盖、
fallback-only、proof-only、source/policy身份及时间包络。双零ratio=null，不称改善。

正确性和关闭均完整而任一收益门不满足，结论为NO_GAIN，不是崩溃，也不是采用资格。
收益门全部通过仅是有限固定输入的实验收益。任何缺失、错误、漂移、外层强停、
停止/暂停或超限均为拒绝/不完整；不能靠后续命令成功覆盖真实失败退出码。

## 8. 固定时间、独立父进程和证据

budgets精确为requestMs650、innerMs45000、outerExecutionMs48000、
outerReapMs49500、outerMaximumMs50000。子45秒从子入口开始；父48/49.5/50从父入口开始。
子总工作受更早的父截止约束，启动开销不延长父总预算。哈希、构造、生成、导入、正确性、
32请求、记录、分析都不得移至未计时的执行窗口。全部做不完即关闭，不追加预算。

父入口 `web/tools/experiments/run-hard-early-comparison-v1.ps1` 独立于子Node。
它持有固定mutex，以CreateNew写parent.claim；固定run目录已存在即拒绝重试。
子要求parent.claim和精确manifest hash匹配，CreateNew写child.claim，并拒绝已有单元/请求/summary/modules输出。
每完成一个必要单元或请求就持久化并flush，保留不完整尾写及其原始失败，不伪造完成记录。

启动前独立查冲突进程，只能豁免outer中固定PID/FILETIME/精确命令共同匹配的既有server41680。
不按进程名杀任何进程。父保留自己的Node Process对象/handle、PID及creation FILETIME，
48秒到或观察到输出目录STOP/PAUSE即终止这个精确子进程；49.5秒前必须证明held进程已退出，
50秒前完成必要关闭。此短run的STOP/PAUSE均关闭run，无resume、自动重启或恢复运行。

记录source-before/source-after、生成模块身份、原始stdout/stderr、子原退出码、终止原因、held退出观察、
summary hash、父receipt及写后观察。receipt写后时刻来自同一父时钟，明确independentLogger=false，
不是独立logger。任何50秒关闭不能被证明、输出管道未能有界排空或精确子退出不能被证明均拒绝完整通过。
不新增后台监督、登录恢复、长教师/训练worker或新进程树。

## 9. manifest、独审冻结与唯一CLI

manifest路径固定
`docs/verification/multiplayer-20261022/hard-early-comparison-v1-suite-manifest.json`。
schema精确 `lifeline-hard-early-comparison-suite-v1`；必须含runId、executionAdmitted、retryPolicy、
nodePath、powershellPath、budgets、options、expectedUnits、phaseOrder、modulePaths、policies、helpers、
documents、protocolPath、runnerPath、outerPath、outputRoot、productBuildManifestPath、bundlePath、sources。
原8 selectors只从documents.rules读取；32顺序由固定runner实现并由已有screen-analysis逐项验证，
不维护第二个可任意替换的schedule。

准备manifest必须executionAdmitted=false，缺失runner/outer最终身份时必须明确未完成。
最终sources绑定现有96项来源、该库存本身及新protocol/runner/outer，不绑定自身。
从executionAdmitted=false准备态改成true可执行态会产生新的manifest身份；必须对true态的完整字节
再次独立绑定审查并冻结，不能在false态审查后默改标志还声称沿用同一准入审查。
新的联合独审在外部绑定最终manifest及全部执行源码，不能把其自身hash反向塞进manifest形成循环。
最后独立冻结的manifest SHA256作为父入口唯一外部参数；父自身字节由manifest绑定。

独审冻结和计算窗口交接完成后唯一允许的父命令形状（此前不执行；占位hash不是执行身份）：

```text
"C:/Users/zcz/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/powershell/pwsh.exe" -NoProfile -File "C:/coding/py/line game/web/tools/experiments/run-hard-early-comparison-v1.ps1" -ManifestSha256 <independently-frozen-64hex>
```

父不接受Manifest/Output/RunId重定向参数；三者均硬编码并对manifest逐项核对。
父内部唯一子命令形状：

```text
"C:/Program Files/nodejs/node.exe" "C:/coding/py/line game/web/tools/experiments/hard-early-comparison-v1-suite.mjs" --manifest "C:/coding/py/line game/docs/verification/multiplayer-20261022/hard-early-comparison-v1-suite-manifest.json" --output "C:/coding/py/line game/local_artifacts/multiplayer-20261024/hard-early-comparison-v1-r1" --run-id hard-early-comparison-v1-r1
```

禁止绕父入口直接运行子checker。代码语法检查、metadata匹配、静态审查和启动成功都不等于原生suite通过。
runner/outer/manifest任一修改须重新独审及冻结；不修改旧冻结期望，不根据未来结果调整门。
本协议不给产品采用、部署、浏览器/设备验收、长对战、教师cost或训练授权。
