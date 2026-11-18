# 高水平 AI Goal 当前阶段成果

## 当前：新 C 已可在浏览器本地试玩

已在隔离宿主接通正常trained C与已修复搜索，最终包fa269a93…（137资源）；真实浏览器验证先后手、停服务后刷新和继续、PASS终局、悔棋、导入导出及取消恢复。八份重叠工程导出17行动原生重放通过。短样例约1.2–1.5秒；430×932仅布局检查，iPhone与真人棋力仍缺。代码与紧凑证据见NATIVE-C-BROWSER-PLAY-RESULT-20261118。没有新训练/批量对局，普通产品未切换；后文“缺C真人入口”为旧快照，整体Goal active。

## 最新：C 真实训练和实际搜索改进

追加一小时已执行：新8局/351 value-only样本，C CUDA head_only100更新完成，候选44ae79ca…，20张policy参数逐位未变。原8局自然1胜5负+2超时促成根全覆盖与叶PASS严格胜证明；修后已看开局4局2胜2负，完全原生起点4局3胜1负（裸policy2胜、Minimax3一胜一负），两组无超时且原生重放通过。C标准起点最大接受2858ms，仅本机Node范围。各组条件不同，不作合并稳定棋力结论。源修复b4de226b/22b43c29，证据C-G11-OBSERVED-SEARCH-FIX、STANDARD-START-REVIEW及data/fit/eval系列；续作C-NEXT-ACTION-PROMPT-v4。整体Goal active，真人、手机、独立盲测和扩展域未完成。

## 当前推进重点：真实 C 棋力闭环

已完成新自然终局数据→C manifest→现有训练控制器与正常 trained C→原生 PUCT→arena v6 的代码接缝，既有 verifier 支持 v6。五项 Node 回归通过，配置演练未启动 worker；见 NATIVE-C-PILOT-INTEGRATION-20261118。新一小时具体小试训计划为8局数据、100次 value-head CUDA 更新、8局完整对照（C-G11-PILOT-v1.md），待新增计算时间答复。当前无新的 g11 训练/棋力结果。

用户要求避免过度防御、推动实质改变。C supervisor 首次启动 EEXIST 已最小修复；三项 Node 回归通过，真实监督下 worker 自杀后恢复两个 record，已提交 record 字节与 mtime 不变。见 C-MINIMAL-STARTUP-RESULT-20261118。没有新 Torch 或棋力结果。下一步接新终局数据与 learned-value PUCT 的真实对局入口，准备具体小试训；旧八小时和追加十分钟计算窗口均已关闭。后文“EEXIST 待修”为先前快照。

## 新增工程窗口已完成并关闭（2026-11-18最新）

用户明确追加最多10分钟工程验证，固定14:54:52.103–15:04:52.103；原首夜截止不改。6项Python合成恢复测试exit0，外层53.516秒，覆盖CPU/CUDA×head-only/joint、四函数故障恢复分支、模型/Adam/RNG/计数、暂停互斥、完成态零预算过期只读与字节不变。四个两步合成g5候选×三输入×CPU/CUDA共24前向对正常JS入口通过1e-4容差；max logits1.18724e-8、prob3.60905e-8、value7.94565e-10。最后数值完成15:01:22.912，15:04:51相关worker0，窗口已关闭，无新Torch/生产任务。C-ENGINEERING-WINDOW-RESULT与原始紧凑收据已归档，合成原模型/状态/请求/响应留local。

同时新增隔离原生PUCT与纯trained-JS evaluator适配器；mock与真实g5特征桥fixture退出0（393/262ms），四模拟对手节点选择fixture退出0；把实际actor符号故意改错的副本退出1，原始源保持通过。policy_mask始终false，不把近似visits直接用于产品标签；没有g11真实模型搜索成本/棋力或手机结论。

已知下一步接口阻断：supervisor预创建runRoot，而fresh preparer独占mkdir同路径会EEXIST，需修复并用Node反例及真实监督集成验证。合成恢复/数值通过不等于native prepare→Python完整链、进程强杀或长期可靠性。当前无新g11产品AI或棋力结果；B开发4胜12负/7胜9负不变，目标iPhone、真人盲测与所有扩展域继续未完，Goal active。


## C可靠数据与训练工程实现快照（新增窗口前）

本轮新增持久准备器、Node控制器、Python trainer/恢复fixture、正常trained非零value推理和精确Python嵌入body字节完整性检查。g5持久准备工程fixture已实际exit0/18.600s；Node封套运输、正常非零value手算、prepare-only/合成完成态只读复核分别exit0/154ms、227ms、4.786s。后者未调用Python/Torch，使用合成非Torch checkpoint，不能当实际恢复证明。Python两源只有AST与独立静态复核，尚未导入Torch或运行。C仍没有正式训练后的候选、新对局或棋力结果。

Terra high负责durable准备与测试，Terra xhigh负责Python训练器与未跑恢复fixture，另一Terra xhigh独立复核；root负责控制器、正常加载、串行Node开发回归、整合和提交。静态审查推动修复同split兼容、value更新状态、完成验收重写checkpoint及内外锁碰撞。原首夜截止1794981188343不延长，登记实验无活动worker；这些是新低成本开发回归，没有第三轮生产训练。

主结果NATIVE-C-TRAINER-IMPLEMENTATION-RESULT-20261118.md区分已实现和实测。下一步具体工程检查见C-ENGINEERING-VERIFICATION-PROTOCOL-v1-DRAFT.md，追加小窗口待用户决定；绝不能把该草案或AST当C恢复/监督门通过。随后还需真实原生prepare→Python→trained JS数值链、C自身独立监督/进程强杀，再冻结生产数据和规模。policy/value搜索、独立棋力、iPhone、真人与全部扩展域继续在Goal中，整体active。


## 2026-11-18 C工程后续快照

即时根证明/资格的两项fixture退出0；五固定状态的250ms合作式成本检查完成，两个PASS立即48:6/19:2胜，其余UNKNOWN保留。两开发prefix经fresh-genesis重放、资格、67×17编码，CPU/CUDA真实目标loss/梯度均通过，无optimizer更新。双头数值核心复制旧20张policy参数并新增4张value参数，六输入JS/CPU/CUDA误差通过1e-4门；当前value仍未训练。两步人为目标诊断中joint会使policy logits漂移约1.83531，head-only冻结20张参数保持exact/logit漂移0；这不是新候选或棋力结果。

新增raw-byte pin的数值包装已实际短回归214ms退出0；只从已核同一字节解析body，仍不认证Python seal、来源/fit或准入，假设受信realm/纯数据。Terra high负责proof/资格/桥接与pin包装，Terra xhigh负责数值与损失验证及C训练契约，另一个Terra xhigh独立只读审查；root串行实际执行、归档和提交。完整源码/命令/原始SHA与局限见NATIVE-IMMEDIATE-WIN-CHAIN-RESULT、NATIVE-POLICY-VALUE-CORE-RESULT、PINNED-NATIVE-REFERENCE-RESULT，紧凑原报告精确归档native-core-20261118，不提交权重/原轨迹。

CURRENT-PROBLEMS现36项，新增共享主干漂移与数据/候选来源边界。C-TRAINER-IMPLEMENTATION-CONTRACT只是具体设计：下一步冻结来源与逐单元资格重验，再做可靠trainer/完整checkpoint与中断监督、trained loader及policy/value搜索。697开发记录和两条已见fixture不回灌。两轮B开发4/12、7/9不变；C没有正式训练/新对局/强度结果。原截止1794981188343（13:53:08.343）不延长，不自动第三轮长训。Goal active，iPhone、真人、盲测及各扩展域仍未完成。


后续补齐 `native-policy-value-target-unit-v1.mjs` 内存消费：原字节pin、完整原生重放和编码/actor/mask交叉核验，终局value-only与即时胜policy/value严格分型；截断或无证明不出单元。root最终字节短测exit0/853ms，Terra xhigh最终只读审查另列；source/split认证、durable准备与trainer仍缺。结果见NATIVE-TARGET-UNIT-RESULT-20261118.md，现有开发记录未回灌。

## 前阶段记录（以顶部后续快照为准）

Goal 保持 active。已交付问题清单、详细执行提示词和三版方案，完成局部修复、可靠性工程、早期经典/神经 pilot、两轮各二十局的规则分开筛选，以及桌面隔离预览的停源恢复与对战功能验证。当时问题清单为34项。当前尚无本 Goal 训练并通过棋力验收的新模型，手机真机和真人盲测仍待完成。

本次产品 duel 筛选已完整结束，20/20 原生终局、420 行动、440 持久单元，独立原生重放通过，四个登记进程均退出；响应/接受最大约 5230/5254 ms，属于本机 Node Worker 范围。DQN、SAC、PPO、GAIL、GAN 各对 Minimax3 四局的胜/平/负为 0/0/4、0/0/4、1/0/3、2/0/2、0/0/4。两个手选开局不能认定总体最强。完整来源及结果见 `BASELINE-SCREENING-PROTOCOL-v2-DUEL.json`、`BASELINE-SCREENING-RESULT-v2-DUEL.json` 和独立报告。

产品规则合格教师校准实际保存一条 g11 标签，第二条预算不足，没有完整数据集或拟合；旧监督错误现场保留，后续 `28eef343` 已修其状态识别。B 关系神经候选已完成 29 个 g5 基础阶段、最终消费者入口九阶段准备/恢复，以及三组实际 checkpoint 逐字段对照；模型、Adam、CPU/CUDA/独立采样 RNG 和 step/identity 均相等，内存负例正确拒绝。continuous campaign 已提交 `143f2a5d`，最终源码 suite 49.742 秒通过。一般消费者对象键重排的跨 split 泄漏已在 `7ab9b15c` 修复；它改变源码身份，旧缓存保留在旧版本，未跨身份恢复。

新证据分别为 `NEURAL-B-VALIDATION-20261118.md/json`、`CONSUMER-CANONICAL-FINAL-VALIDATION-20261118.md/json`、`NEURAL-CHECKPOINT-STATE-PARITY-20261118.md/json`、`DATA-CAMPAIGN-VALIDATION-20261118.md/json`。这些是小盘工程核验。随后真实活动 g11 的 STOP/PAUSE、resume 和绝对 deadline 已实际通过，见 `DATA-CAMPAIGN-INFLIGHT-VALIDATION-20261118.md/json`，登记进程全部退出。

八个产品 g11 前缀已经提取并完成真实采样：8/8 尝试、3 合格、5 TIME_BUDGET/NO_LABEL，train 1/4、validation 2/4，正确结束为 `PLAN_EXHAUSTED_PARTIAL`，无完整数据集或拟合。worker 290.027 秒、冻结至退出 377.815 秒，原始完成与失败分母均保留，详见 `PRODUCT-TEACHER-PILOT-RESULT-v1-20261118.md/json`。旧校准一条和本轮三条不可合称已完成生产数据集。

CPU profile 已定位原生读取、估值及连通遍历的成本。边几何缓存完整 g11 隔离 ABBA 对照四遍全根/target/稳定收据相等，11702 节点、35 根、depth4；只有一个完整局面，不能推出普遍产率或棋力收益。原始失败 signed-zero 比较与修正保留，详见 `DEFENSIVE-GEOMETRY-FULL-G11-RESULT-20261118.md/json`。真实教师受限安装仍单独验收。末局放宽 55→66 及直接官方 v3 计分候选均未使四真实 g11 局面完成求解，`NativeV3Score` 未接入产品。

较大无标签池的原生提取回归通过且已实际准备：460 前缀、71 排除、389 唯一完整状态，train329/validation60，固定开发验证组 a-4/b-4。它不是盲测或标签集。受限教师几何缓存已经接入并通过完整g11及七项相关生成/消费/恢复检查，见`GEOMETRY-INTEGRATION-VALIDATION-20261118.md/json`，提交`7a544a8c`。

首轮数据、真实拟合和16局均已COMPLETE。数据65次实际搜索=40合格+25无标签，另10配额跳过、314未处理；完整32/8均来自开局a，PASS目标及来源连续跳过计数均为0。合格来源和复核证据见NIGHT-DATA-COVERAGE及独立报告。拟合40/40消费复核+CUDA1000更新，worker811.214秒；训练CE.46748、验证7.58560，显著泛化缺口，候选1,002,479字节，保持runtime_admitted=false。

首轮开发16局全部自然终局，633动作、649单位，4胜0平12负，对Minimax3为0/4。原生重放通过、无非法/超时/截断。44组编码/同输入F32前向、实际评估worker强杀恢复和旧v2兼容通过。Node低延迟不代表手机完整上屏。详见FIRST-REAL-G11-FIT与FIRST-G11-RAW-POLICY-EVAL报告。

错误PASS已定位为d开局、WHITE第6行动。官方depth4/78198节点排除PASS（首维-1），唯一best[8,0]为非终局首维0；不能据此宣称全局能赢，其他败局原因仍需区分。RAW-POLICY-FAILURE-DIAGNOSIS保存两首步与完整PASS取证边界。

第二轮data-v1已经COMPLETE并独立终态核验通过：原40逐字节采纳，188次新搜索得到80合格/108无标签；另5配额跳过、131未处理，总120（96/24）。worker08:07:18至09:43:25，一次attempt、exit0，manifest SHA `e8fcd56d1ee0c42c44a67ebecf11d5624b56b63c5e7d41ad606f4f89a39dece6`。完整来源、分层、PASS及信息量见CONTINUATION-DATA-INDEPENDENT-EVIDENCE-20261118.md/json。新80中a25/b55，比首轮覆盖扩展，但仍是顺序筛选的开发数据。

续轮fit-v1已COMPLETE，120消费复核+CUDA1000更新，worker10:23:03.552 exit0，一次attempt/零异常，候选fb8dc0fd…未准入。124组同输入parity PASS。第二轮同c/d16局开发对照7胜9负，665行动/681单位、全自然终局，原生重放通过。Minimax3/GAIL/Greedy/MCTS胜负2/2、2/2、1/3、2/2。训练/验证CE约.73707/4.75300，best集合85/96与9/24；不与旧不同验证集均值作因果比较。已知PASS改走[8,1]而非teacher唯一best[8,0]。见CONTINUATION-G11-COMPLETED-RESULT及独立审查。总截止13:53:08.343不变，旧data/fit/eval不重启。

新数据的96train仍全为skip0，3个skip1状态全在validation且PASS target1；训练的两个正PASS目标均全根并列。静态源码分析说明该skip输入列在正常零动量训练下没有数据梯度，但未读取或验证本次模型的实际权重/输出，不能解释首轮skip0错误PASS。详见CONTINUATION-PASS-COVERAGE-STATIC-ANALYSIS-20261118.md。新隔离真人试玩代码与有界Node比较器已静态审查，实际构建、120状态Node比较和桌面停源浏览器验证已完成，修复旧计时残留/终局继续提示，最终lab包f30ea250…；普通AI档位未变，新宿主全部故障路径与真机仍未验收。

## 调查与提示词

扫描入口目录 577 个 Markdown/TXT，47 份入选来源逐篇全文阅读并保存 SHA。链接工作树、忽略产物及不可获取历史的覆盖边界已记录。清点本地可达 760 个提交、122 个 refs 和当前唯一可获取 PR #1，其 1722 条文件清单已分页读取，缺少可计算 CI 时长的记录。

已核实 RTX 4060 Laptop 约 8GB、32GB 系统内存及 rl310 的 PyTorch/CUDA。首期双人三角边长 11，手机为 iPhone 18 Pro Max，离线优先，电脑更强档，单步十秒，先校准后首夜最多约八小时。

`working/task/high-level-ai-20261117/EXECUTION-PROMPT.md` 为持续执行提示词，`CURRENT-PROBLEMS.md` 逐项列36项问题、根因证据和执行依赖。最新条目包含评估保护规则、旧Python训练计分域、困难输入阻塞采样、真实神经恢复、g11标签成本及末局门限诊断。`THREE-OPTIONS.md` 与 `TRAINING-PROTOCOL-v2-DRAFT.md` 保存三版方案、反方及协议差异。

双人的十二个 research 和五个 model-free 已完成五种 g11/v3 状态的兼容试验，七十项通过，十五项为三个旧 Research 模型缺一般 PASS 的既有能力限制。五个 model-free 另做同权重、同输入的 Python/Web 对照，识别并修复三个家族的激活差异。各报告分别记录兼容、数值和对局证据。

## 已提交修复与验证

- `787db4d3` 修复普通 Minimax 叶的原生自动跳过、同人连走和终局，覆盖完整状态、缓存及异常恢复。
- `535018a2` 修复训练状态的动态根/配额恢复，统一 v1 生成消费的 classic/root-v1 域，并校验来源、元数据、规范路径和跨 split 完整状态重复。正常生成、加载、两步微型拟合与恢复通过。
- `98899225` 保存 Greedy 审计。六组 g5、三十个候选的无截止评分和排序相同，撤回将该捷径列为已证实缺陷的判断。LF 提交字节另行复验通过，见 `GREEDY-COMMITTED-BYTES.json`。
- `3ef62657` 修复 Windows host 死亡遗留 worker，使用 Job Object、原子绑定和精确创建 FILETIME，固定截止恢复及二十五项演练通过，136 个记录 PID 均退出。
- `9d4d5032` 增加逐行动持久化 g11 arena、完整状态重放、缺 checkpoint 拒绝、来源绑定和分段计时。最终直接 fixture 8.040 秒、监督恢复 9.212 秒均退出 0，独立 Terra 对原六项问题复审。
- `efdc4385` 将 Web PPO/GAIL/GAN 的两层激活按当前 Python 定义改为 Tanh，DQN/SAC 按其 ReLU 定义执行。修后 25/25 个样本的最高合法先验动作与当前 Python 参考一致，最大先验误差约 3.81e-7。五项正常入口回归通过。
- `ea07e693` 接入神经 arena v2，绑定动态依赖、清单、选定权重及实际加载证据。最终 LF 配置上的直接恢复与真实神经进程强杀恢复均通过，后者两次尝试完成十六个行动及十八个单元，完整持久前缀保持一致。

前阶段三十一项 Node 回归及本轮四项针对性回归均通过。微型拟合和确定性恢复 fixture 的范围保留在各自报告中。

## 首次真实标准盘试验

冻结协议为 `PILOT-PROTOCOL-v1.json`，启动审查为 `PILOT-START-REVIEW.md`。使用双人三角 g11、v3、classic，Worker Minimax depth 2 对 Worker Greedy，交换座位，总绝对窗口最多六十五分钟。

两局均自然终局，共五十八个行动和两个结果单元，监督 COMPLETE，一次启动，零异常退出。第一局 Minimax 执黑，离散 area 54 比 3 获胜，第二局 Greedy 执黑，22 比 13 获胜。无超时、非法动作、错误或动作数截断，未记录接受耗时超过本次响应预算。独立原生重放和最终收据见 `PILOT-RESULT-v1.md/json`。

这是一对确定性起点，双方都含公共战术覆盖。后续最强基线和棋力结论需要更多独立对手与开局。

## 2026-11-18 四局神经模型校准

新协议为 `NEURAL-PILOT-PROTOCOL-v1.json`，在同一十五分钟绝对窗口内串行执行 GAIL 对 Minimax depth 3、指定默认种子的 topology GNN transfer 对 Minimax depth 3，各交换座位两局。

四局均自然终局，共一百八十个行动和四个结果单元。GAIL 分别以黑方 36 比 8、白方 43 比 5 获胜。topology GNN 两局均负于 Minimax depth 3，比分按黑白分别为 5 比 44、32 比 19。两组各一次运行、零异常退出，八个登记进程均已退出。

独立复核器在正常 GameEngine 路径上重放全部行动，核验来源、历史、模型加载、结果和串行时序通过。最终聚合、分段计时与执行命令见 `NEURAL-PILOT-RESULT-v1.md/json`。这些是已看过的确定性起点，样本不足以确定最强、解释修复的胜率因果效应或支持产品准入。

激活修复按当前训练/导出代码定义执行，九月原 checkpoint 的训练源码版本尚未证实。同输入数值对照未检验 Python/Web 独立编码器等价，本轮验证范围为当前 Web 入口。

## 新确认的教师资格缺口

`ACTUAL-ROUNDS-AUDIT.md/json` 用真实合法前缀与内部插桩确认，非终局四 ply 分支中对手只实际行动一次，教师仍返回 COMPLETE_LABEL。原教师与只读派生教师的动作值、合法根和除耗时外搜索字段一致。固定完成深度不足以证明逐路径两轮真实对手行动。

此前将所有提前原生终局也要求发生后续两轮、并视为必须额外审批的解释过严，已在重新核对用户约定后纠正。标准搜索语义允许真实终局立即用原生结果计值，实际行动次数如实记录。原反例描述修复前源码，历史数据是否受影响仍需各自证据。

2026-11-18 已在指定教师与生成/拟合入口完成实际行动延伸修复。全合法根含 PASS、逐根精确值和实际深度门保留，消费端重算源状态下的根值、目标、特征和稳定搜索收据。独立审查另推动自定义根克隆与十四项相对导入来源闭包修复。最终四项回归均退出 0，详见 `REPLY-COVERAGE-20261118.md` 与独立源码审查。

修复后的完整覆盖先行版复用四个 g11 固定状态，各五秒/二十万节点，0/4 产出标签，均在覆盖阶段耗尽，观测最大延伸二十二 ply。`REPLY-CALIBRATION-20261118-v1.md/json` 保存成本。生产已用逐根全窗口 alpha-beta 与真实停叶不变量移除额外无剪枝前置遍历，v2 同四状态同预算仍 0/4 完整标签，仅部分根取得进展；不能宣称完整标签吞吐已提升。两版与 `PROOF-AND-COST-REVIEW-20261118.md` 原样保留。

## 2026-11-18 真人入口、截止与停源验证

`4e6b69ec` 修复状态回调之后的绝对十秒截止，同局面自动降级沿用剩余预算，迟到动作与进度拒绝后暂停。手动继续、新局和悔棋开始新尝试。三项相关回归及离线缓存回归均通过，收据在 `OFFLINE-BUDGET-REGRESSIONS.json`。`61d677ba` 修复浏览器日志把计时对象显示成 Object 的可读性问题，追加回归通过。

`33bb5978` 构建独立内容寻址离线预览，包含固定 Vue、完整 MathJax、模型、Worker、指南和许可证，以全部资源校验完成后提交缓存指针。最终 v2 来源为 `61d677ba`，359 个预缓存资源共 48,813,591 字节，十七个双人和一个多人模型资产均存在且匹配。旧 v1 和全部构建收据保留。

总控通过正常 UI 验证 v2 缓存就绪，停止独占 8898 源服务后刷新、关闭并新建相同 URL 标签页。三份四事件恢复棋谱逐字节相同。随后实际落子并得到白方回应，悔棋撤回这对行动，再通过黑/白两次 PASS 达到原生终局，area 4 比 8。独立 Terra 使用公开棋谱验证入口重放五份导出，核验文档、事件、状态、历史及终局通过。原始导出内 `terminal.verified=false` 保留，独立结果另存。

停源新标签页的落子请求在状态回调后 196 ms 采用，后续两次 animation frame 为 208 ms。随后胜利 PASS 对应 113/164 ms。已检查点的浏览器 warning/error 为空。这些数值和桌面停源路径均有明确范围，完整说明在 `OFFLINE-BROWSER-RESULT-v1.md`、首版独立核验报告、最终字节收据 `OFFLINE-BROWSER-REPLAY-FINAL.json` 与 `OFFLINE-BROWSER-REVIEW.md`。

controller 回调前同步绘制、完整上屏、整机断网、浏览器进程退出重启、存储回收和 iPhone 18 Pro Max 验收继续待做。终局页面仍显示回合及合法点数量的低优先级文案问题已记入清单。普通产品档位和跨端发布继续按各自准入证据处理。

## 训练路线与后续依赖

对称保护二十局已完整自然终局、423 行动，独立重放通过，原始来源与后续工作树差异均在 `BASELINE-SCREENING-RESULT-v1.md/json`。它与普通产品 duel 规则不同，保留为独立对照。显式产品 duel 的 v4 已经短强杀恢复、独立启动身份复核和完整二十局验证；不能将两轮结果合并为同规则结论。

编码契约静态审计确认 g11 输入通道、坐标顺序与 PASS66 设计对齐，同时发现当前 Python 训练计分与 Web v3 的节点/线语义差异，以及原 checkpoint 训练字节缺证据。不能仅凭同输入前向对照确定跨环境等价，详见 `ENCODER-CONTRACT-AUDIT-20261118.md`。

三版为 A 原生搜索与线性蒸馏、B 合格标签神经策略蒸馏、C 独立策略价值目标与搜索自对弈。C 是优先检验的长期方向。现行仓库要求产品训练经 v1 合格教师，用户已明确允许C新增近似搜索policy和真实终局value的产品训练来源，局部AGENTS例外与v3草案已记录，不再等待重复批准。

A/B 的实际轮次资格与消费证据已修，合约内 B 神经蒸馏继续推进；代表性 g11 产率、生产拟合规模与手机推理仍是必要依赖。C已获明确选择，终局目标首版及697开发记录实际转换通过，后续搜索采样、双头训练与C自身恢复仍需版本化实现和验证。旧协议、数据和结果保留原字节。神经拟合的小盘恢复与完整保存状态比较已通过，不能当真实 g11 新模型棋力结果。

一般长期布局、必要牺牲、连续攻防、独立强对手、冻结盲测、用户实战、手机离线到上屏十秒及全部盘型/人数/随机多起点/拓扑扩展均继续保留在 Goal 内。

## 实际调度与边界

实际使用 Terra high 与 xhigh，工程、路由和执行主要用 high，因果、教师资格、Windows 生命周期及独立反方用 xhigh。同时最多三个子 agent，无递归派生，计算窗口串行，文件责任见 `LEDGER.md`。

Node 计时和原生重放尚不能证明手机端到端十秒。监督预算依赖系统时间与轮询，进程清理需要时间，系统/.NET 等组件未形成完整冻结环境。原始轨迹、检查点、长日志和诊断副本保留本地 ignored scratch，Git 保存源码、紧凑结果、协议与独立报告。


## 2026-11-18 C目标链路与隔离试玩后续

用户明确批准C来源差异后，三个Terra继续实际分工。终局目标首版最终fixture与实际16次CLI均exit0，697开发记录（58PASS/112同人连续对/120自动skip/158决策前skip1）仅用于工程验证，未加入训练；详见TERMINAL-TARGETS-RUNTIME-RESULT、开发报告与独立审查。没有C已训练模型或搜索收益证据。

新lab最终包f30ea250…共133资源，桌面停源刷新/新标签、先后手、回应、PASS、悔棋和fixture终局19:2已真实验证，导出原生重放PASS。修了恢复后旧耗时及终局继续提示，报告RELATION-PLAY-LAB-BROWSER-RESULT。原始包/轨迹/截图留local。真人棋力、iPhone完整十秒和全部扩展阶段仍未通过，Goal保持active。


## 2026-11-18 缓存修复与C搜索成本反例

9dc0cd62修复搜索restore快照领土缓存别名：真实g5恢复state相同却缓存1:1→2:1，旧源新回归红exit1，新源绿exit0；leaf/PASS/完整迭代三回归通过，独立静态review无限定阻断。复制开销未量化，旧来源闭包和模型收据未改。详见AI-SNAPSHOT-CACHE-FIX。

C搜索原型最终29c23ef0…及0451da66…fixture已实际exit0，使用原生完整状态/缓存恢复，拒绝活动probe、全根含PASS、实际actor视角、未知不备份。10项g11固定开发成本校准完成，共117尝试/108完成/9 deadline未知。标准新局1秒仅1/19根完成；已证PASS立即19:2赢的42根状态，1秒19尝试仍未访问PASS。该事实否决直接扩大terminal-only稀疏π训练，不能推翻整个C或声称新棋力。

下一阶段选即时终局证据＋学习value及有界策略改进，按C-NEXT-PHASE-DECISION完成独立采样/消费和双头训练恢复后再定规模。新协议/新模型尚未实施完成；原总截止13:53:08.343不延长。

## 2026-11-18 后续实际 C 结果与搜索策略学习接线

前述未训练时态已由后续独立收据推进：追加一小时内新8局351终局value记录、100次CUDA head_only更新完成，C44ae策略侧20张参数未变、四张value参数改变，主验证175条MSE约0.953。搜索根全覆盖/叶PASS立即胜证明修复后，标准起点四局3胜1负；与先前开发组分别记录，不是稳定优势或盲测。C44ae已交付独立离线浏览器试玩，来源和实测见C-G11-PILOT-WINDOW-CLOSE、C-G11-STANDARD-START-REVIEW、NATIVE-C-BROWSER-PLAY-RESULT。真人、手机和扩展域尚未验收。

最新工程新增native_search_policy-v1、完整原生轨迹与搜索sidecar、π=实际visits归一化、非自然终局policy-only、v7可重放温度1采样及trained C权重继承；复用既有durable prepare/训练器/监督。新准备器生成8局数据、300步joint、8局固定父C/Minimax开发对照，不自动启动。

三个Terra实际分工并交叉审查，修了seed域不一致、非终局转换拒绝、四开局数量限制和trained parent拒绝。最终三项Node短检查、Python四项标准库纯校验、AST及父manifest域正负例均退出0；详见SEARCH-JOINT-ENGINEERING-20261118.json。合成fixture含prepare故障后resume和采样选择重算，无模型推理或Torch。真实joint更新、Worker采样/恢复和新棋力仍待新窗口；写好的Torch恢复脚本仅AST通过，不能当运行结果。

原8小时/10分钟/1小时均关闭，最后deadline1794992976574未延长；本段新训练/采样/棋力均0。下一执行依据SEARCH-JOINT-PILOT-PROTOCOL-v1与C-NEXT-ACTION-PROMPT-v5，试玩包与用户存档保持不动。整体Goal继续active。
