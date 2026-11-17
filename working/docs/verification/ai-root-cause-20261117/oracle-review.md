# 原生终局参考独立静态审查

审查基线 `c83d177dd38f262363a4c1c9347776a91a173b5e`，对象为 `web/tools/native-terminal-oracle-20261117.mjs`，以及同工作树的 `GameEngine.js` 和 `AIStateProtocol.js`。先独立阅读实现与原生规则，再阅读 `oracle-protocol.md`、探索摘要。此次只读源码与现有证据，**没有执行对局、求解、回放、散列核验或测试**。分析前提是调用者提供未篡改、由原生规则产生的合法引擎状态；这不是原生规则本身正确性的独立证明。

## 结论与阻断事项

静态审查未发现使已完成根值被当作精确值的明确搜索错误。该参考适合作为候选反例发现工具；目前**阻断将现有 88 个 solved 声明为独立复核通过的证据**，直到所引用具体局面完成以下检查：

1. 用原始 `settings` 与 `prefix` 独立重建，逐步断言记录行动者、动作成功、`timeline` 和最后 `state` 完全一致，再核对 `inputSha256` 与代码哈希。扫描器在生成时记录这些字段，但不在落盘前或读取时执行回放与一致性验证；纯静态阅读无法排除记录被替换、截断或生成过程与消费状态不一致。尤其不能依据步号轮换行动者。
2. 对至少本轮最终用于根因判断的状态，使用独立的无 alpha-beta 终局遍历（或可人工核验的完整树）比对**每个**根动作的胜/平/负，覆盖 PASS、两次连续 PASS 或自动跳过、同盘不同历史及非终局根。还需核对 Worker 真正收到的状态与该局面一致、返回动作属于完整根集。静态审查不能代替这项实验，现有 88/32 只作为作者报告的探索统计。
3. 将扫描 CLI 限定为短批量探索工具；它没有可继续的扫描恢复功能，不满足长任务的检查点、恢复、独立监督和防重复要求。若要用于长时间评估，必须先另行实现并演练完整恢复，不得把当前逐条写文件视为满足长期任务契约。

以上是**证据准入与长期执行阻断**，不是已经发现的精确值反例。未发现可通过当前只读审查确定的假 solved 局面。`oracle-discovery-results.json` 自身也将统计标为 exploratory，未宣称独立验证。

## 搜索和状态审查

- `checkSource` 只接受非拓扑、双人、`territory-v3`、`classic` / `root-v1`、无认输且当前行动者存活的实例（12–18 行）。因此根移动/追加操作不在本工具定义域内；classic 原生状态下所有位置合法动作取自 `getLegalMoves(currentPlayer)`，并无条件追加 `PASS`（50–56 行）；原生 `skipTurn` 对未终局状态可用。它不验证来源的合法历史或对象身份，调用方仍要做前缀回放与输入校验。
- 每个根使用新的 `visit(-Infinity, Infinity)`，递归依据**实际** `engine.currentPlayer` 相对于根 actor 决定极大或极小，而非固定交替。内部标准 alpha-beta 截断虽可返回界，但全窗口根子树的返回值为该根 minimax 精确值；每根重新开窗，不把上一根的界当作另一根的值（66–83、94–105 行）。这是以原生动作与终局规则为前提的数学结论。
- `playMove`、`skipTurn` 均调用原生实现，未关闭 `_checkAndAutoSkip`；原生可自动跳过、保留同一行动者连续下棋，且可能直接终局。搜索每次先检查 `gameOver`，不会假设固定轮转。诊断用的故意禁用 auto-skip 的 `terminalTransitions` 克隆只用于探针，未参与参考值（159–165 行）。该差异本身不证明策略排序逆转。
- `cloneSource` 重新建造相同棋盘形状、规则、保护规则、起点和显式行动顺序，再复制 `_captureReplayState()`；原生快照包括 grid、逻辑边、完整 `historyHashes`、roots、root 配额、当前行动者、连续跳过、终局、回合与面积缓存（`GameEngine.js:2834–2899`）。每个分支 `finally` 恢复快照。此处没有 oracle 局面转置表或以棋盘代替历史的缓存；原生领土代码有自有依赖缓存，其正确性是所依赖的原生实现，不是本次独立验证的结果。每个终局强制 `_updateTerritories()`，取双方 `cachedTerritories[*].area` 并以差值符号表示胜、平、负（58–65 行），不取 `displayArea`。无认输门槛使双方对比成立。
- 构造由 `native(() => cloneSource(...))` 包围且计入从函数开始计算的协作时限；单次同步原生调用和无时钟包围的恢复操作可能超时，不能视为抢占式硬墙钟。节点上限在进入递归前检查，不将截断当作叶值。根枚举未完成时列表为空且未声明已枚举；完成的根在遍历返回且再次查时后才标 solved，其余为 unknown；整体仅全部根 solved 才给总体值（85–116 行）。已完成的部分根可单独解释，但不得将其和未完成根比较后声称已找到全局最优。

## 持久化和复现边界

扫描每条结果先用独占创建写 `.tmp`，再改名为 `.json`；外层目录必须新建，重复运行相同 `--out` 会因目录已存在而失败，不覆盖前次结果（126–135、172–175 行）。如果进程中断，已改名的完整单元仍在，尾部临时文件不得计入结果；当前没有读取、校验、隔离临时尾部并从下一单元继续的入口。90 秒仅在循环边界检查，非子进程硬超时；其中生成、探针与同步原生调用可越界。空或不完整的扫描目录也不应被当成完成收据。

作者记录的短批量发现命令：

```powershell
node web/tools/native-terminal-oracle-20261117.mjs scan --out working/tmp/ai-root-cause-20261117/oracle/seed-20261117-a --seed 20261117 --states 120 --time-ms 100 --max-nodes 20000 --min-ply 4 --max-ply 18 --max-branches 4
```

这是已使用的目录，原命令再次执行应拒绝覆盖；要重做必须使用新的 scratch 输出目录并由外部进程施加墙钟限制。扫描代码将 `prefix`、逐步 `timeline`、最终序列化 `state` 写在同一记录中，但没有运行一致性检查，输入哈希也不会在扫描后自动重新校验。局面 `004.json` 和 `012.json` 的摘要分别声称 PASS 优于另一根，`086.json` 声称有原生与抑制自动跳过的终局状态差异；这些均可作为优先复核实例，**此处未对其数值、可达性或最终 Worker 动作作出独立认证**。

## 后续复核：三个参考局面

随后只读审查 `verify-native-oracle-20261117.mjs` 和其收据。其无剪枝 DFS 独立于 alpha-beta 搜索流程，逐节点枚举原生合法落点及 PASS、按实际行动者极大/极小、按原生离散面积计胜平负；两种搜索共享 GameEngine 的动作、状态保存恢复及计分，因此这不是独立规则实现。脚本按前缀逐步核对行动者、动作成功、timeline 和最终状态，并对比输入哈希及全部根值。收据记录 004 的 DFS 160 节点、alpha-beta 59 节点，一致得到 `[2,1]` 平、PASS 胜；012 的两个根为负、胜；086 的两个根均为胜。三个索引的值可用于相应的局部诊断，不能据此推及其余探索样本。

还对比现存 003–005 原始 Worker 收据的完整 `state`、`request.serializedState` 与 004 原始状态，均一致；三次请求都是 BLACK、minimax depth 2、3000ms，结果完成 depth 2、`partial=false`，均选 `[2,1]`。这是 Node 环境运行真实 Worker 处理代码的收据，不单凭它证明浏览器 UI 交互。004 中可按双方最优应对将该选择判为从必胜降至可保平局，不能称实际后续必平。

## 最终候选静态审查（待最终收据）

已现场核对候选文件 SHA-256：`AIWorker.js` 为 `aaea878821ad4ce4504a1bee2231ff6d8a62aa9002c50dbfd042a54ae3beb2d1`，`ExactEndgame.js` 为 `9bfe63ec115f235ffadfb8d14d305d2862cfaff107b6144ad1ffc1283479022a`，`LocalAIWorkerFactory.js` 为 `edbe13ab74c0a98369c3a26ac9879f351f5e8eb123e779de0bab689c152f259e`。

源码中 exact 阶段已移到现有 tactical overlay 之后，异常、超时或未完成均保留已得的基线列表；只在完整根求解成功后替换，按 WDL 优先，平分按基线顺序与原生枚举排序。每根独立全窗口；原生落点和 PASS、自动跳过、实际当前行动者、完整历史和分支状态恢复均在搜索路径内；终局重算原生 area。最多 4 个根包含 PASS，准备、克隆及原生枚举算入模块时限，单次同步操作可能超过软时限。静态检查未发现明确的假精确值或源引擎修改；这不代表其他规则形态或无限预算下的效果已获验证。

此前指出的默认隐式 Hard 冻结包未带源码修复的路径问题，候选改为源码入口。但这同时改变了实际运行链：旧 bundle 的构建将通用 `MultiplayerRuntime` 的导入替换成 `MultiplayerHardWorkerRuntime`，native Hard 直接使用原生策略；现在无显式 turnOrder 的源码入口经通用 `MultiplayerRuntime` 返回 `withPassDiscipline(runtime.ai)`，显式 turnOrder 仍经 Hard adapter 直接返回原生策略。这不仅是入口更换，可能改变 PASS 与扩张选择并带来额外证明耗时。路由矩阵和单次合法结果不能证明两个路径的策略及同预算体验等价，需结合相关对照和最终验收判断。

`verify-territory-v3-hard-worker.mjs` 同时由原有构建验收改为源码路由请求：旧构建收据完整性、bundle SHA 和嵌入 GameEngine SHA 的核对不再运行。历史包可直接请求的测试仍在，但不能替代构建工具自身的身份证明；如果保留原构建入口，应恢复独立的构建验证及原调用契约。上述为当前静态审查和待核验事项，最终运行收据尚待审查。

### 修订后状态

上两段记录的是中间版本的问题。随后源码更新，当前 `AIWorker.js` SHA-256 为 `136bdef4baeb777bf4daa27f9212b197635dfe0403c0a1c2e45139c12ecb1045`；静态核对所有 `multiplayer-hard-v1` 请求改经 Hard adapter，支持的原生局面直接进入原 Hard 策略，其他情形由 adapter 交回通用 runtime。隐式与显式原生 Hard 的上述包装器差异因而已消除，仍需以当前哈希的运行收据验收。原构建测试重新保留双参数 CLI、收据完整性、GameEngine 和产物 SHA，以及对实际构建工件的请求；源码路由请求测试独立保存。两项先前发现的具体阻断已解除。

`native-browser-results.json` 记录当前 136b Worker、9bfe exact、edbe factory 下隔离 Chrome 原生 Worker 与 GameController 的三例 PASS：004 双人 PASS、三人 Hard 显式与隐式行动顺序的立即胜 PASS。其自述不覆盖 Vue 应用调度或全应用体验。先前的 `routing-regressions.json` 和 `paired-validation-summary-v1.json` 绑定旧 `aaea…` Worker，不能作为当前 136b 源码已通过的证明，须查看后续新身份收据。
