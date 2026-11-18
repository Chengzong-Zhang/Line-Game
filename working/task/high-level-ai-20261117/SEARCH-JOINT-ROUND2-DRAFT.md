# 搜索策略联合训练：第二轮扩大方案（草案，未启动）

2026-11-18。此文是当前十小时窗口内的条件方案，不是已冻结的实验协议或启动命令。第一轮八局结果现已由总控报告；本草案没有独立重跑棋谱。只有用户授权的原固定截止 `1795034400277` 前仍有时间，且下述来源、恢复及结果门满足时才执行；不延长或重置截止时间。

## 现有基线与分支决策

- 本轮数据由总控记录为 8 局、225 个 arena 行动、176 个合格 search policy 目标；joint 300 更新候选文件当前 SHA-256 为 `27db6a6e2d32f3efda4d6e2c2b9112717871813f1f1050de8525af86e7cce8a6`，其 fit receipt SHA-256 `86d42f16bd768510e129cdd8beeff3215c0755effd0fdfeafbe11003f36a0597`。旧父候选 `44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9`。现阶段只核过两份文件字节，不在此声称独立重算训练结果。
- 总控报告 **8/8 局均自然终局，260 个行动**：新 C 对 `44ae…` 为 2 胜 2 负（原生起点两胜、留出四手开局两负），对 Minimax-3 为 0 胜 4 负。每个对手仅四局，这些结果既未证明新 C 整体增强，也显示其在该小样本中未胜过 Minimax-3；本草案尚未独立复核对局。按开局、换座、对手分别保留结果，不合并不同条件。原生 genesis 已被观察，单独列出，不当新鲜验证开局。
- 总控在同一 176 个 prepared 输入上的正常 JS 前向对照报告：validation 122 个，父 C soft cross-entropy `2.76978`、MSE `0.96770`、visit-mode 命中 `113/122`；joint 分别为 `2.39264`、`0.79224`、`63/122`。train 54 个 joint CE `2.033`、父 C `3.7607`，anchor drift `10.7`；JS/Python 数值约 `2e-8`。这是总控的阶段记录，需以对应输入及计算收据复核；同一验证集的 loss 不等于棋力，visit 众数多数沿父 prior、强制首访尾部可能主要软化旧 policy 属于待验证解释，不是已经证明的因果机制。
- 保留 `44ae…` 与 `27db…` 两个候选作为独立 teacher 和对照，不指定唯一冠军。对真实败局先进行下一节强搜索校准，确定后续 teacher/预算和实际可用数据；已观察结果、超时及失败均保留，不能自动以单项软 loss 或一局胜负选择。
- 第二轮模型是从协议固定的父模型权重初始化的新隔离实验，记录其候选、fit receipt、原配置及原 manifest 哈希；optimizer、scheduler 和 RNG 按新实验初始化，不把 weights-only 迁移称为原 checkpoint 的 resume。旧候选与历史冻结记录不改写。

## 先做有界强搜索校准，再决定数据 teacher

总控已对 `27db…` 两个真实败局状态试用内部 7.5 秒、外限 10 秒、最多 1024 模拟、256 节点、深度 16：分别实际 446/360 次模拟、根全覆盖 16/16 与 21/21，节点均达 256，`nodeLimited` 分别 170/104，accepted 7729/7679 ms；原 `[5,4]` 改为实际对手切断点 `[8,2]`，原 `[2,8]` 改为 `[0,7]`。这些是已记录的状态级建议，尚未验证后续对局或证成两个新着法都更优。

下一步校准可将节点上限提高到 1024，保持内部 7.5 秒、外限 10 秒、最多 1024 次模拟、最大深度 16及其余设置固定，先对相同败局状态重做可复核对照，再让 `27db…` 与 Minimax-3 在相同开局换座完成两局。对手拟用内部 `timeLimitMs:7500`、深度 3、外限 10 秒；必须记录实际完成深度，既有 2.5 秒设置可能只完成深度 2，不能把请求深度当结果。若时间允许，再以 `44ae…` 在相同两个座位和开局重复，记录数据和预算差异。报告根覆盖、实际模拟/节点、nodeLimited、超时、动作和完整终局；这两局不足以确认稳定优势。只有结合已保存数据与校准决定可用 teacher/预算后再启动 24 局；不自动复制弱自对弈。

## 数据：12 个新四手开局 × 换座，24 局

使用 v7 `lifeline-baseline-arena-v7-native-selfplay`，g11 双人三角、`territory-v3`、classic `root-v1`、`duel-first-unprotected-v1`。选择 12 个互不相同的合法四手前缀，来自 **6 个新首手，每个首手两个不同后续前缀**；另以另外 4 个新首手生成 4 个独立评估前缀。每个数据前缀换座，opening ID 使用新前缀 `r2-data-01` 至 `r2-data-12`，数据 `dataPolicy` 为 `root-visits-temperature-1`、新 seed `20261120`；实际 game ID 由 opening 和双方 profile index 组成。每步按真实 actor 和完整 state/history 合法执行；固定开局步骤不伪造搜索目标。冻结实际开局四手动作、每步前后状态 hash、最终完整状态 hash、赛程、seed 和来源后再启动。

| 划分 | opening | 对手 | 两座位合计 |
|---|---|---|---:|
| train | 01–02 | 同一 C 的独立对座 profile | 4 |
| train | 03 / 04 | self / Minimax-3 | 4 |
| train | 05–06 | Minimax-3 | 4 |
| train | 07–08 | GAIL | 4 |
| validation | 09 / 10 | self / Minimax-3 | 4 |
| validation | 11–12 | GAIL | 4 |

合计 self、Minimax-3、GAIL 各 8 局；01/02、03/04、05/06、07/08 分别共享一个首手并归 train，09/10、11/12 分别共享一个首手并归 validation。同开局、换座及**共同首手的所有早期前缀**必须归同一 split，避免将全 actor value 泄漏到验证集。12 个四手前缀是 **6 个独立首手组**，不能称为 12 个独立首手。

若强搜索校准允许，最小 league 可按开局在 `44ae…` 与 `27db…` 间预先平衡：self 的 01/03 用旧 C、02/09 用新 C；Minimax 的 04/06 用旧 C、05/10 用新 C；GAIL 的 07/11 用旧 C、08/12 用新 C。每个 teacher 在三类对手上各有两个 opening、四局，但 teacher 与 opening 不完全交叉，此设计不直接给出两教师因果胜率比较。v7 的六个独立 profile index 可为旧 C 的两个相同副本、新 C 的两个相同副本、Minimax-3、GAIL；对于 self，用当前 teacher 对应的两个 index 执行换座，赛程明确列出 `opening-<id>-black-<index>-white-<index>`。如果校准发现某 teacher 无法按固定预算可靠产出合格目标，先记录并重新冻结方案，不冒称按原 league 完成。

数据 C 的最终预算待前述强档校准后冻结；若选择强档，按内部 7500 ms/外限 10000 ms、最多 1024 模拟/1024 节点、最大深度 16 实施，不把第一轮的 2500 ms/256 节点直接当作更强 teacher。Minimax-3 与 GAIL 的内部时间及统一外层上限也须随该协议固定；各算法机制不同，统一外层响应上限不代表计算量等同。必须记录真实完成深度/模拟数、超时、fallback、即时证明和每类结果，而非仅写请求预算。

仅有完整合法根（含 PASS）且每根至少一次真实访问的 PUCT 输出生成 τ=1 分布，实际动作的确定性随机抽样、root actor/state、mask、原始搜索证据和独立 selection 随记录持久化；proof/fallback/不完整覆盖不伪造成 visits 标签。自然终局按真实 actor 给 value；截断/超时等保留完成的合格 policy，但不制造终局 value。24 项赛程全部有结果不等于 24 局自然终局；应分别报告已完成自然终局、截断、超时和错误。训练前每个 split 需非空合格 policy 和自然终局 value。按 opening/完整对局分 split，并检查非共享状态不跨 split；共同初始 genesis 只按既有显式例外记录与统计，主验证排除其共享项。

当前 search converter 只保留有合格搜索证据的 C 决策；对手获胜时，Minimax/GAIL 获胜者的 actor 状态没有进入这批 value 训练，弱 C 的自身失利状态可能使样本偏负。第二轮应并行从**所有自然终局局面中双方真实 actor 的每个决策**提取 `native_terminal_value`：原生重放轨迹、以真实终局和 actor 赋值，包含 Minimax/GAIL 的获胜状态；对手实际行为动作不作为 policy 标签。截断、超时和错误对局不生成终局 value，但其先前合格 search policy 可单独保留。

最小实施路径是在现有 value converter 的**新版本**中增加 v7 输入与已完成赛程中的自然终局筛选及非终局计数，再与现有 search converter 的结果组成新的混合 manifest；两个独立来源按同一个 game/opening 保持同一 split，使用不冲突的 record ID 并保留各自原始 trajectory/sidecar hash。既有 preparation 对两种 kind 分别重新做原生资格验证；同一 C 决策在 search 记录和全 actor value 记录中可能重复出现，且当前 search 单元也可能自带自然终局 value，因此必须明确报告这些重复 C value 样本及共享 genesis 数量和实际训练权重，不能把重复当新增独立样本。是否去重或调整权重须在冻结第二轮协议时确定并验证，不能静默改变既有标签。混合转换、汇总和训练链须先做有界回归，旧标签/收据不改。

**新开局生成仍待实施和验收。** 总控报告原生 genesis 非 PASS 合法首手共 18 个；本轮 data 首手 `[1,0]` 至 `[4,0]`，保留首手 `[5,0]`、`[6,0]`，以及历史使用的 `[0,1]`、`[0,2]` 合计排除 8 个，因此仅剩 10 个。按当前原生引擎和已记录前缀重新核实这些集合，以其中 6 个生成 12 个数据四手前缀（每个首手两种不同后续），另 4 个首手留给评估；保证 16 个四手完整状态 hash 互不相同，并确保不同 split 不共享首手后的早期前缀。实际 actor 驱动补足四手，不能假定交替行动；若不足则停止，不能重复旧 deterministic 开局充数。相同 genesis 不可避免，需如上明确处理；该检查不声称覆盖所有历史游戏。

## 拟合与质量控制

保留第一轮的可比较超参作为起点：`mode:'joint'`、`policyWeight:1`、`valueWeight:1`、`learningRate:0.0001`、`batchSize:32`、`totalUpdates:300`、`device:'cuda'`，另设新 seed 并在独立 config 冻结。先核验来源、数据资格和训练/验证两个 split，再按实际 checkpoint 恢复；不把增加数据量或更新数当作天然改进。若数据不完整、无合格 policy/value 或接近截止，不启动不合格拟合，也不降低完整根覆盖要求。

最小受控对照是在**同一固定父权重、同一合格混合数据与 split、同一更新数和 batch 序列**下，分别运行 `head_only`（policy 参数冻结、`policyWeight:0,valueWeight:1`）和 `joint`（`policyWeight:1,valueWeight:1`），分别保留 optimizer/RNG/checkpoint 和两个候选，再按相同原生开局、对手、座位及搜索预算配对评估。若 trainer 的两个模式对 policy-only 样本的可用集合不同，单纯使用同 seed **不能保证 batch 相同**；需事先用共同可用样本固定 minibatch 序列或明确增加受控输入能力，否则只能称不完全对照。head-only 检查 policy 参数逐位不变；joint 检查实际 policy 更新次数。两个分支增加时间和算力成本，仅在数据质量、真实恢复测试与剩余预算允许时启动，不因接近截止而虚报完成。

记录合格/总搜索、拒绝原因、每根 visits 中位/最小值、额外 visits、policy 熵、先前策略与新策略分歧、policy/value 各自更新次数、各 split loss 和异常。强制覆盖后搜索很弱的反例：60 个合法根只得到 64 次访问，则至少 56 个根各仅 1 次，分布接近均匀；反复学习这种自生成目标可能损害已有策略。上述质量统计及对照对局都需要真实结果，不能由数据集大小或 loss 代替。

## 评估：4 个新开局 × 双座位 × 4 对手，32 局

生成并冻结 4 个使用独立保留首手、与第二轮 12 个数据前缀及目前评估前缀不同的四手开局；全部用于 held-out 的成对比较。四个对手是旧 C `44ae…` 的真实搜索、Minimax-3、Minimax-4、已核验 GAIL；第二轮候选为 profile 0，4 个对手各独立 index。每个开局对每个对手交换黑白，各 8 局/对手，总计 32 局。当前 genesis 只作另行标注的已观察参考，不混入这 32 局的新开局统计。

候选与旧 C 的基准评估可固定外层 5000 ms、内部 2500 ms、最多 64 模拟/64 节点、最大深度 12、`cPuct=1.4`、`priorMix=0.05`、proof 75 ms；Minimax-3/4 均明确 depth 和内部 `timeLimitMs:2500`；GAIL 用下述模型 profile。这是与上述 7.5 秒强 teacher 校准不同的评估配置，必须分别报告，不把两者合并。每一策略共享 5000 ms 外层响应上限，但算法及实际工作量不同。分别汇总自然胜平负、candidate 和对手的超时/错误、合法落子、决策来源、搜索覆盖、真实完成深度与响应耗时，不把不完整深度称为完成 Minimax-4。若第二轮父为 `27db…` 而旧 C 对照仍为 `44ae…`，此 32 局不直接测第二轮候选对其最近父 `27db…`；需另做相同开局/预算换座对照才可讨论边际变化，不替换四个约定对手。

现有 v6 arena 对单个配置最多允许两个开局。**无需改变冻结 v6 的 argmax 语义**：把 4 个评估开局分成两个独立 v6 job，各含 2 开局 × 2 座位 × 4 对手 = 16 局；各自使用不同 run root、独立冻结 config/job 和持久 checkpoint。只有两组来源、算法预算、候选及时间口径一致时才合并展示，并保留各组原生 replay 和失败收据。

## GAIL 的实际模型身份

现有可用对手 profile：`{"strategy":"model-free","modelId":"gail-all-sizes","timeLimitMs":2500}`；外层 arena `timeoutMs` 为 5000。当前本地 manifest `web/web前端/assets/research-ai/model-free-manifest.json` SHA-256 为 `4a2dc25e4d2c1a70823c5f6280355c5af5a0e751ebba96845530cb84d316be6c`；其中 `gail-all-sizes.f32` 的声明与当前文件 SHA-256 同为 `5951e4e3f057893275df6f44543f3747cd4275a616d52a5b8355e51760faea71`，文件 3,027,432 字节。manifest 声称原 checkpoint SHA `fbd053d916355d17f22845f421b7eebd25995c04f21ffb790f906ca83701d860`，本次没有独立读取该 checkpoint。

已有当前架构与导出权重的局部数值对照及 Worker 工程记录；实际对手经既有 Worker 与战术/PASS 路径，不等于纯网络 argmax，也不证明其是所有神经模型中最强。新 job 应让现有 arena 的 `sources()` 将 manifest、权重和完整 Worker 源依赖纳入 identity；启动前复核实际哈希及适用规则、报告模型载入失败，不静默替换模型。

## 最小实现与可靠运行门

当前 `prepare-native-search-pilot-v1.mjs` 固定父 `44ae…`、seed `20261119`、4 数据开局、2 评估开局和第一轮计划格式；不能将参数改动覆盖到运行中已冻结源码。待所有使用该源码的 job 结束后，新增版本化的第二轮准备器或明确版本的独立配置生成入口：接收并固定两个候选/receipt、拟合父候选、seed 和 6 个数据首手组/4 个评估首手组；保留旧 v1 与其历史哈希，复用现有 v7 arena、search converter、joint controller、现有 supervisor 和 replay，不新增训练/监督框架。v7 支持最多 16 个开局，足够 12 个数据四手前缀；评估按上述两个 v6 job 处理。

此前第一轮 fit 曾因 Windows 文件 IO 发生两次 FATAL 并从已完成进度恢复；当前轮尚有评估运行。未来对 atomic IO 的修复属于新源码版本，在受其影响的现有 job 结束后实施；长任务前须用实际版本通过受监督进程中断、checkpoint/optimizer/CPU-GPU RNG 恢复、重复 worker 排斥、PAUSE/STOP、损坏停止与已完成单元不重跑的有界演练。源、config、父模型、manifest、开局、sidecar、seed、job 与固定绝对 deadline 均进入冻结 identity；中断只恢复经验证进度，不重置总时限。

拟执行顺序：① 复核当前八局及已有状态级对照；② 按预算做上述强搜索状态对照及两局 Minimax-3 换座校准，再冻结两个 teacher 的采集协议；③ 生成、检查并冻结第二轮开局、v7 数据 config/split/job，再用现有 `supervise-ai-experiment-20261117.mjs --job <绝对job路径> --detach` 启动数据阶段；④ 完成赛程后用现有 `native-search-dataset-from-arena-v1.mjs --config <绝对路径> --checkpoint <绝对路径> --split-map <绝对路径> --output-root <新目录>` 转 search 数据，同时使用经回归的新版本 value converter 和合并器处理自然终局 actor 数据；⑤ 验证混合 manifest、身份、split 和标签数量后，视剩余预算做 head-only/joint 受控拟合；⑥ 依次准备两份冻结的 v6 评估 job 并用原生 replay 核查。这里的尖括号是尚待校准结果和第二轮准备器生成的路径占位，不是当前可直接执行的命令。失败和截止分别记录，禁止用 partial、timeout 或中断后重启本身冒充完成。

## 费用与时间：区间而非保证

本轮 data 的现有 `worker-1.launch.json` 和 `worker-1.exit.json` 记录一次 8 局运行约 **605.190 秒**；若按总控报告的 225 个 arena 行动粗算约 2.69 秒/行动、75.65 秒/局。仅把这个小样本当吞吐参考，线性外推 24 局约 30 分钟、32 局约 40 分钟，合计约 71 分钟，**不含**准备、转换、拟合、恢复、额外对照与验证；新开局、GAIL、Minimax-4、终局长度和超时可能使实际时间明显不同。

简单保守参考：若数据强档采用每次外限 10 秒、每局最多 200 个 worker 决策，24 局约 13 小时 20 分；32 局评估若维持 5 秒外限，同口径约 8 小时 53 分，合计约 22 小时 13 分，还不含强档校准、准备、双拟合、验证、进程清理和 IO。响应上限不是整个任务的严格墙钟上界；工程准备、超时清理、原生运算、同步持久化都可能增加开销。既然当前余量有限，**不能承诺全部 56 局与拟合完成**；这不是因理论最坏情形擅自缩小既定 24/32 赛程的理由。按固定截止和真实剩余进度推进，到截止时保留每一步 checkpoint 与未完成原因，禁止事后延时或把部分数据/对局描述为完整实验。
