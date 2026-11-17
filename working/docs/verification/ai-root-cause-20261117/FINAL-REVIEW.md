# AI 局部修复独立审查

## 结论

对本次限定的源码候选与已提供证据，**未发现剩余阻断项**：004 的双人低分支终局参考与实际选择差异有交叉证据；三人立即获胜 PASS 的软时限原因有单因素与确定性回归；最终源码、配对样本、浏览器和回归收据身份相符。结论只适用于本地源码及下述覆盖，不能扩大为所有对局棋力提升、全平台发布或任意设备的时延保证。

本次为独立静态审查和收据核对，审查者未重跑对局或测试。核对源码 SHA-256：`AIWorker.js` `136bdef4baeb777bf4daa27f9212b197635dfe0403c0a1c2e45139c12ecb1045`；`ExactEndgame.js` `9bfe63ec115f235ffadfb8d14d305d2862cfaff107b6144ad1ffc1283479022a`；`LocalAIWorkerFactory.js` `edbe13ab74c0a98369c3a26ac9879f351f5e8eb123e779de0bab689c152f259e`。这三个身份与最终回归及浏览器收据一致，配对收据绑定前两者。

## 代码与参考值

- 终局搜索仅接收双人、非拓扑、三角、`territory-v3`、classic/root-v1、无认输、当前玩家行动且最多 55 点的状态；全合法落点与 PASS 总数最多 4。原生克隆和回放快照保留棋盘、逻辑边、根集、完整历史、行动方和连续跳过；分支使用原生 `playMove` / `skipTurn`，依据真实行动方求极大或极小，并在 `finally` 恢复。终局显式重算原生离散 area，平局值为 0。
- 每根子树独立使用无穷全窗 alpha-beta；全部根均完整才返回完整排名。内部截断产生的界不直接作为另一个根的精确值。节点耗尽、协作时限、栈上限或其他错误不发布部分根排名。同步原生操作不能被软时限抢占；克隆和原生合法动作枚举计入模块本身 100ms 预算，动态加载计入共享请求期限。
- Worker 先完成原有 policy 和 tactical overlay；exact 阶段未完成或报错保留这份最终基线排序。全根完成才按胜、平、负重新排序，同值优先保留基线顺序；完成后不再执行浅层 overlay 覆盖。PASS 在胜选时通过 `{type: "pass", point: null}` 输出；未胜选的 PASS 按已有备选列表契约省略。
- `oracle-crosscheck-results.json` 的无剪枝 DFS 对 004、012、086 按前缀逐步核对行动者、合法性和完整状态，比较每个根值；004 的 160 节点无剪枝结果与 59 节点 alpha-beta 都得到 `[2,1]` 为平、PASS 为胜。算法独立但共享 GameEngine 合法性和面积实现，不是对原生规则的独立实现证明。004 三次历史 Node Worker 请求的完整输入和 oracle 状态一致，均 depth 2 完成且选 `[2,1]`。数值为双方最优应对的 WDL，非实际后续必然结果；不能推广到另外 85 个探索 solved 局面。
- 三人固定例中，旧版在原生唯一胜面积已算完后因软时限丢弃 PASS；候选只移除计分完成后的丢弃，保留开始计分前的检查和非唯一胜的回退。叶层自动跳过问题另行存在，但规范化它没有修复 004，不应作为此例已证根因。

## 最终运行证据与先前问题

- `paired-validation-summary-v2.compact.json` 与 `paired-validation-report-v2.md`：48 个固定 g5 留出状态中，41 个参考完整求解，候选对基线 WDL 均相同，7 个未知单列。候选 exact 阶段 24 完成、11 时间中断、13 不适用；11 个中断例的最终动作和输出顺序与基线一致。24 局从六个近终局状态及其颜色交换版本开始的配对对局均自然终局，对应结果相同；另两局 004 为基线 7:7、候选 7:5。深度 3/4 的六对中两对由立即获胜 PASS 直达，余下四对完成对应搜索，范围很小。
- Node Worker 创建到最终消息的本机样本均值为基线 122.62ms、候选 165.57ms；最大分别 190.04ms、284.84ms。这批 48 个局面均为 g5 低分支，不能作为所有普通局或设备的性能分布，也不能将 100ms 协作时限写成硬上限。
- `native-browser-results.compact.json` 记录隔离 Chrome 原生 Worker 和真实 GameController 对 004、三人 Hard 显式和隐式顺序三例均通过；004 的 PASS 后尚未终局，三人例原生计分 21:11:1。`native-browser-results-ui.compact.json` 记录 Vue 页四个受控结果和两个真实 AI 动作通过；这六项不是在完整 Vue 页重放上述三个固定反例。
- `regressions-final-v3.json` 绑定最终三个源码哈希，31/31 退出 0、无超时、无运行期间源码漂移，包括 g7/g9 双人和 5/6 人 Hard 的有界请求。v1 的 26/27 因既有 model-free 测试硬编码旧版本而停止，v2 的四个新增探针因测试 Worker 继承不合适的 Node 参数而失败；两份旧失败保留，修正测试/探针后 v3 实际通过，不把旧失败擦除。
- 审查中提出的两个问题均已处理：exact 阶段已置于 overlay 之后，消除中断时抢占原 tactical 时间的顺序问题；默认隐式 Hard 不再继续使用旧冻结 Worker，且当前隐式与显式 native Hard 均通过 adapter，避免切换后意外增加通用 PASS 包装器。原 bundle 构建验收的收据及 SHA 检查被恢复，当前源码路由测试独立保存。旧包继续作为冻结工件，未声称其已更新。
- 新增有界探针发现五、六人 g5 开局 Hard 均主动 PASS；`hard-opening-route-comparison.json` 记录同一序列化开局、各一次 Node Worker 请求下，旧冻结包与新源码均选择相同 PASS，完成来源均为 next-opponent resilience。两套代码及依赖可能不同，该对照并非严格单因素，也不能证明开局 PASS 合理或其普遍发生；它是需要后续棋力审查的现象，不据此判成本次局部修复引入的变化。

## 证据边界

抽核 `paired-validation-summary-v2`、`paired-validation-depths-v2`、`native-browser-results` 与 `native-tactics-results-round2` 四份 compact 记录时，其 `originalSha256` 均与对应 `working/tmp/ai-root-cause-20261117/evidence-raw/` 原始文件的实际 SHA-256 一致；这验证来源字节身份，未逐字段证明全部压缩转换。原始完整状态、轨迹和消息保留在忽略的本地 scratch；紧凑报告与固定输入应以仓库最终提交清单为准。

留出与完整对局都是小盘近终局样本；没有新训练模型，也没有全局胜率或其他人数强度证明。一般三至六人 Hard 的源码模块加载与旧单文件 bundle 在冷启动、网络条件下的性能差异未作系统配对，浏览器本地有限样本不能给出设备尾延迟。跨端同步、线上部署、渠道上传及真机体验均不属于本审查已证范围。

## 最终 Git 字节复核（LF）

上文 `136b…` / `9bfe…` 与 v2、v3 回归和浏览器记录是**归一化前的历史版本**。最终待提交的核心 SHA-256 为 `AIWorker.js` **`cb0589c6f1eeb49814ed00a5cd439c12d00a2282cfb76050f0795f17c3e58d61`**、`ExactEndgame.js` **`aec4f7444bed85d3b0612adbf158416ed044df4b50aba27febf56acff5507463`**、`LocalAIWorkerFactory.js` **`edbe13ab74c0a98369c3a26ac9879f351f5e8eb123e779de0bab689c152f259e`**。

独立读取 `source-line-endings.json` 所列原始快照及当前文件、分别复算 SHA 并逐字节比较：AIWorker 原有 420 个 CRLF、Exact 原有 1 个 CRLF，替换为 LF 后分别与当前文件完全一致；factory 未变化。该事件另外记录的 7 个文件在检查时也只改变了 CRLF。比较脚本则在归一化之后又增加了 v3 独立输出命名空间，当前不再等于事件当时的 LF SHA；其新身份 `1ce5bd540a97e7eb18b78b13ff1ca38b860b8d068df341edcdbd274b9a62b3dd` 与 v3 收据一致，不能把该脚本的当前变化描述为只有行尾转换。

最终 LF 身份重新验证的结果：

- `paired-validation-summary-v3.compact.json`：48 个 g5 状态中 41 个参考已完成且 WDL 相同，7 个未知；exact 25 完成、10 时间中断、13 不适用；24 个留出近终局配对对局和额外 004 两局均到终局。Node Worker 从创建到最终消息的本机均值基线 135.80ms、候选 178.99ms，最大 189.53ms / 286.55ms。`paired-validation-depths-v3.compact.json` 的六对深度 3/4 检查中，两对走立即 PASS，另外四对实际完成对应 Minimax 深度；结果与基线 WDL 一致。
- `regressions-final-v4.json` 记录最终三个核心哈希，31/31 退出 0、无超时、无源码漂移，耗时 40.204 秒。回归 runner 现检查基线是当前 HEAD 祖先并校验三个候选哈希；静态核对该门禁不再要求 HEAD 必须等于基线。
- `native-browser-results-final.json` 绑定并实际提供最终三个核心文件，记录 004 双人及三人显式/隐式顺序共三项真实 Chrome Worker + GameController 检查通过。`native-browser-results-final-ui.json` 绑定最终 Worker 和 factory，记录四个受控结果和两个真实 AI 动作的 Vue 页面检查通过；固定反例不因此变为完整 Vue 重放。
- 对 v3 配对摘要和深度摘要，分别抽核 compact 中的原始 SHA 与本地 `evidence-raw` 原件 SHA，均一致；未逐字段审核整个压缩转换。两项历史独立性与适用范围限制仍有效，五、六人开局 PASS 的质量仍未知。

基于最终 LF 源码、更新后的回归及有限样本证据，维持上述**局部修复无剩余阻断**结论；此前关于非抢占预算、原生规则共享、样本范围、多人启动和跨端的限制不变。

## 提交与工具格式整理复核

产品提交 `1a88186d` 中的 AIWorker、ExactEndgame 和 LocalAIWorkerFactory 字节与最终 v4 回归收据所绑定的 `cb0589…`、`aec4f7…`、`edbe13…` 三个 SHA 完全一致，当前工作树相同。工具提交 `d15a2cb6` 的七个格式整理后脚本，其提交字节和工作树 SHA 均与 `tool-formatting.json` 一致；七份本地归档原执行源码也均与记录的原 SHA 一致。测量收据仍指向整理前执行版本，不把整理后脚本冒充当次实测字节；这些原执行源码位于本机忽略目录，离开该目录需另行保留。此次复核没有重跑测量，也未独立证明格式化前后所有行为等价。
