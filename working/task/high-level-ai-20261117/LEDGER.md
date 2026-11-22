# 持续 Goal 任务表

## 2026-11-19 22时：十小时已授权并实际运行

用户“追加10小时”，新窗口1795097873219→1795133873219（明早08:17:53.219），只扩已具体说明的工程对照与固定b76八局验证，不新训练/发布。root真实执行三个g11状态的V1/V2前向与各16sim对照，exit0；记录数值相等、保存的根统计/选点相等，wall单次1.61→0.80/1.26→0.55/1.04→0.41秒，独立Terra只读核验不等于数值重算。新八局经独立launch-review已启动，supervisor28320/worker43304，第一局5:49负父d0，余局照固定赛程继续，不摘胜局。

root注册新登录guard/核活监督，临时awake初次Get-FileHash不可用而退出，保留日志；新外围guard改.NET SHA后实测CheckOnly阻止重复、awake System/Execution=true，旧arena/原窗口未改。明早截止共用且不重计，完成后在同窗零新增单元原生重放与独立终态核验。完整入口NOW、FOLLOWUP-10H-LAUNCH-RESULT；整体Goal仍active。

## 2026-11-19夜间：常驻推理V2实际实现与新包

Terra xhigh terra_fast_reference_v2实现一次校验的私有推理引用与真实检查CLI，Terra xhigh terra_persistent_session_v2实现惰性常驻worker/session及新窗口screen准备器，Terra high terra_v2_independent_review完成反方审查并推动deadline竞争/BUSY修复；root实现adapter、mock重放检查、真实输入模板、单一1h后续协议并实际执行构造/mock/过期拒绝回归。旧V1与普通产品入口保持原源；未跑任何新前向、原生搜索、训练或对局，不把mock当真实parity/收益。

root另复用原builder构建b76离线包c1d8c626…，139资源独立哈希核验通过，BUILT_NOT_BROWSER_VERIFIED；不替换d0或C44ae旧包/会话。九源SHA、命令/退出码和局限见PERSISTENT-INFERENCE-V2-ENGINEERING-RESULT-20261119。后续单一最多1h方案已具体可运行，新时长尚待明确，未创建有效窗口；Goal active。

## 2026-11-19晚间最新：完整程序一代与后续详细提示词

防守pilot已经03:53:38.689 COMPLETE：新10自然局/201自主行动，replay40局1043value/727policy，300次CUDA joint，canonical8自然8胜，对父d0/M3/M4/GAIL均双座胜，程序满足固定门槛并只更新内部best为b76e4e05…。原10小时04:40已结束；新开局screen未生成运行，不补跑。独立强度、真人、iPhone与扩展域未完成，Goal active。

本次实际Terra分工：terra_pilot_results/high完成dev结果/来源/完成时间核验和实际请求/完成深度分项；terra_algorithm_plan/xhigh完成具体V2模型复用、应手覆盖、探索的反方设计，并复核主提示词；terra_transfer_tool_fix/high修复评测来源绑定、Windows路径/进程身份和自然/失败分母，并通过纯元数据检查。root整合约25KB详细[C-NEXT-ACTION-PROMPT-v6](C-NEXT-ACTION-PROMPT-v6.md)、精简NOW入口并归档紧凑报告。没有新增引擎/模型/搜索/训练/对局或外部发布。

归档操作记录：dev报告曾误在原入口新建，已移回指定工作树；root确认原入口对应MD/JSON路径均不存在，没有覆盖原有文件。

后续整体先冻结新best验证泛化；实质工程优先测每次forward的validateWeights与逐手Worker冷启动，确认热点后用隔离V2已验证不可变引用/常驻Worker并做固定模拟等价及同预算棋力对照。具体方案不是已实现/实测收益。以下较早状态不覆盖本节。

## 浏览器可试玩后续

Terra xhigh实现浏览器SHA/快照比较原语及对照fixture；Terra high接C worker/决策与共享宿主，并独立重放八份UI导出；root完成C构建、三状态Node/浏览器改接数值/根统计对照和真实浏览器在线/停源离线测试，修复画布定位。最终fa269a93…包已留作本机试玩，候选仍44ae79ca…，未新训练或做棋力批量。报告NATIVE-C-BROWSER-PLAY-RESULT-20261118；真人盲测、iPhone和整体Goal仍未完成。

## 最新已执行：C 真实训练、失败定位与搜索改善

新增一小时固定1794989376574→1794992976574。新8局/351 value、C100次CUDA head_only训练完成；native/CUDA两更新中断检查另列。旧8局1胜5负+2超时保留，Terra xhigh负责fit只读核查和真实PASS垄断的搜索修复；root完成同状态旧新对照、接入和串行执行；Terra high独立核数据及各组对局。修后4局2胜2负，原生起点4局3胜1负，两组无超时且重放通过。源码b4de226b/22b43c29与C-G11紧凑证据已归档，44ae79ca…仍未准入。后续C-NEXT-ACTION-PROMPT-v4，整体Goal active。

## 当前优先项：实质棋力改进

后续已完成两名 Terra 的 C 数据/对局入口与 root 的最小 arena v6/统一重放整合，五项最终 Node 回归 exit0，另实际生成未启动的 data 配置。具体下一轮为 C-G11-PILOT-v1：新一小时、8局数据、100次 CUDA value-head 更新、8局对照；计算时间仍待新增答复，不恢复两旧窗口。源与实测见 NATIVE-C-PILOT-INTEGRATION-20261118。

C 最小监督启动修复已通过三项 Node 开发回归及真实 worker 中断恢复，结果见 C-MINIMAL-STARTUP-RESULT-20261118。原始监督层保持不变。根据用户“不要过度防御”，接下来只处理真实阻断，完成新终局数据→value 训练→PUCT→完整对局。Terra high standard_corpus 负责 arena→value dataset，Terra xhigh teacher_reply_coverage 负责 C learned-value worker/adapter，root 负责 arena 主入口、整合与可运行小试训配置。两旧计算窗口均已关闭，不启动新生产计算。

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


当前 Goal 为推进完整高水平 AI 与真人对战目标，状态保持 active。基线 `6739adbc`，分支 `codex/high-level-ai-20261117`。阶段完成不能代替整体完成。

后续补齐 `native-policy-value-target-unit-v1.mjs` 内存消费：原字节pin、完整原生重放和编码/actor/mask交叉核验，终局value-only与即时胜policy/value严格分型；截断或无证明不出单元。root最终字节短测exit0/853ms，Terra xhigh最终只读审查另列；source/split认证、durable准备与trainer仍缺。结果见NATIVE-TARGET-UNIT-RESULT-20261118.md，现有开发记录未回灌。

## 已对齐

- 首期双人三角边长 11，66 点，RTX 4060 Laptop 本地训练。
- 先校准，再首夜最多约八小时，手机离线优先，电脑提供更强档位，每步最多十秒。
- 主要手机为 iPhone 18 Pro Max。
- 验收方向为稳定击败用户和现有最强 AI，独立对手与盲测。
- 扩展顺序在 EXECUTION-PROMPT.md，全部 Git 与可获取 PR 纳入审查。

## 阶段快照与后续更新（2026-11-18，第二轮终态）

第二轮data/fit/eval均COMPLETE：120=96/24，原40采纳+188新搜索80合格/108无标签；CUDA1000更新，独立封套/来源审查、124组同输入parity、16局原生重放通过。开发7胜9负，首轮4胜12负，未准入。已知错误PASS变[8,1]而非最佳[8,0]。原总截止13:53:08.343不变，不重启旧活动PID。

隔离lab已构建并真实验证桌面停源恢复/对战/PASS/悔棋/导入导出，最终包f30ea250…，普通四档未变。发现并修复旧计时残留和终局继续提示；新宿主全部故障注入、真人与iPhone验收仍待做。

用户明确允许C新增终局与搜索自对弈来源，已记局部AGENTS例外及v3草案。Terra xhigh teacher_reply_coverage负责协议、lab小修与浏览器证据核验器；Terra high standard_corpus负责terminal提取器/短fixture、终局文案与独立适配审查；Terra xhigh offline_budget_adversary负责eval独立聚合、terminal静态反方与开发轨迹适配。root统一串行执行、源冻结、真实浏览器和提交，无递归派生。

terminal最终fixture exit0，16次实际CLI将既有16局转为697开发value记录，非新游戏/训练/盲测，未产search-policy。下一阶段按EXECUTION-PROMPT完成独立采样/消费、双头/恢复与成本校准。后续追加：root红绿及三回归通过后，9dc0cd62提交缓存克隆修复；teacher_reply_coverage xhigh实现终局搜索原型，standard_corpus high独立指出活动probe Map恢复边界，作者收窄入口并补负例，root最终字节fixture通过。standard_corpus high实现5状态×2预算校准器，root实际执行10/10，offline_budget_adversary xhigh只读核原始源/协议/10报告/计数；117尝试/108完成/9未知。root据新局覆盖不足及可赢PASS未访问反例，拒绝扩大terminal-only训练，写C-NEXT-PHASE-DECISION，继续即时终局证明＋学习value主线。所有原始结果留local，普通模型未准入，原截止不变。下面实际派工表及前期依赖按历史时态阅读，不覆盖本快照。

## 实际派工

| 任务 | agent 与实际调度参数 | 独占范围 | 状态 |
| --- | --- | --- | --- |
| 全部提示词及需求 | all_prompt_inventory，gpt-6.1-terra/high | PROMPTS.md、prompt-inventory.json | 577 文件扫描，47 份入选来源均全文阅读，链接/忽略范围明示 |
| Git/PR 与架构 | full_history_architecture，gpt-6.1-terra/high | HISTORY-ARCHITECTURE.md、history-summary.json | 760 个本地可达提交、全部一个可获取 PR 已清点 |
| 第一性原理和反方 | training_first_principles，gpt-6.1-terra/xhigh | FIRST-PRINCIPLES.md、training-evidence.json | 已完成静态审查 |
| g11 校准 | full_history_architecture，gpt-6.1-terra/high | 新校准脚本、CALIBRATION.md、calibration.json | 25.54 秒完成，11 次非终局教师调用仅一例近终局在一秒预算完成 |
| 方案独立反方 | three_options_adversary，gpt-6.1-terra/xhigh | PLAN-REVIEW.md | 完成并推动修正共享初始状态、授权边界、失败计分和推荐证据级别 |
| 原生叶修复 | native_leaf_fix，gpt-6.1-terra/high | AIEngine.js、新回归及 LEAF-FIX 报告 | 根/递归红绿、完整缓存正常/异常恢复、六项回归完成，提交 787db4d3 |
| 叶修复独立复核 | training_first_principles，gpt-6.1-terra/xhigh | LEAF-REVIEW.md | 最终 ab0419 源码及测试身份复核，限定范围无阻断 |
| Greedy 转移审计 | greedy_transition_audit，gpt-6.1-terra/high | 新诊断回归、GREEDY-AUDIT | 六组、三十候选无截止评分与排序一致，撤回已证实缺陷判断，提交 98899225 |
| 训练状态与适用域 | training_state_contract，gpt-6.1-terra/xhigh | 教师域检查、数据状态恢复及新回归 | 修复动态根/配额恢复及错域标签消费，提交 535018a2 |
| 消费完整性 | training_consumer_integrity，gpt-6.1-terra/high | 拟合器数据加载、新回归、CONSUMER-INTEGRITY | 完整加载器红绿、来源/路径/split 校验与微型恢复通过，提交 535018a2 |
| 训练边界独立审查 | training_boundary_review，gpt-6.1-terra/xhigh | TRAINING-STATE-REVIEW、CONSUMER-REVIEW | 限定修复无阻断，保留 manifest、来源闭包及实际轮次限制 |
| 监督基础适配 | experiment_supervision，gpt-6.1-terra/high | 通用监督入口、恢复测试和初始报告 | 初始十六项漏测 host 死亡，后续独立反例发现活动孤儿 worker，旧证据保留 |
| Windows 进程树修复 | windows_job_lifecycle，gpt-6.1-terra/xhigh | supervisor、guardian、生命周期回归 | Job Object、精确 FILETIME 及固定预算恢复二十五项通过，提交 3ef62657 |
| g11 对局管道 | arena_baselines，gpt-6.1-terra/high | arena、配置、直接与监督集成回归 | 逐行动提交、原生恢复、缺 checkpoint 拒绝及计时，提交 9d4d5032 |
| 对局恢复反方 | arena_recovery_review，gpt-6.1-terra/xhigh | ARENA-RECOVERY-REVIEW | 指出六项阻断，推动缺进度、host、预算、计时、失败语义及身份修复 |
| 最终对局集成 | arena_final_integration，gpt-6.1-terra/high | arena timeout 边界与最终集成收据 | 最终 direct 8.040 秒、supervisor 9.212 秒均退出 0，二次尝试保留六个完成单元 |
| 最终独立复审 | final_arena_supervision_review，gpt-6.1-terra/xhigh | FINAL-ARENA-SUPERVISION-REVIEW、启动 job 审查 | 精确进程创建身份及 timeout 收据再次反方修正，两局筛错源码门有条件通过 |
| 教师实际轮次 | teacher_actual_rounds_audit，gpt-6.1-terra/xhigh | ACTUAL-ROUNDS-AUDIT 及本地最小诊断 | 原生前缀与内部插桩确认非终局四 ply 仅一次对手行动却出完成标签，未修改现行协议 |
| 现有对手路由 | existing_ai_route_audit，gpt-6.1-terra/high | EXISTING-AI-ROUTES.md/json | 已核对正常 UI/Worker 入口和十七个现存神经权重来源，兼容和棋力待验 |
| 真实 pilot 与独立重放 | Sol 启动监督，final_arena_supervision_review，gpt-6.1-terra/xhigh | 冻结协议、PILOT-RESULT、原生逐行动 verifier | 两局自然终局，五十八行动核验通过，六十持久单元，一次启动零异常，双方各执黑胜一局 |
| 神经模型兼容与数值对照 | neural_compatibility_probes，gpt-6.1-terra/high | 兼容 probe、Python/F32 对照与归档源码 | 十七模型五状态检查，发现三个家族激活差异，修后25/25最高动作一致，efdc4385 |
| 激活函数修复 | Sol 总控 | ModelFreeAI、新解析回归和五项入口回归 | 按当前Python家族定义选择Tanh/ReLU，未知家族拒绝，efdc4385 |
| 神经 arena v2 | neural_arena_extension，gpt-6.1-terra/high | v2 runner、受限加载、证据校验和恢复测试 | LF最终直接/真实强杀恢复均通过，2attempt/16actions/18units，ea07e693 |
| 神经评估反方 | neural_evaluation_review，gpt-6.1-terra/xhigh | 两版独立复审、具体pilot启动审查、正常引擎重放 | 四局自然终局、一百八十行动独立核验通过，串行与来源通过，结果限校准 |
| 提示词、三版方案和整合 | Sol 总控 | 本表、EXECUTION-PROMPT.md、THREE-OPTIONS.md、硬件与摘要 | 详细版本已写，已向用户呈交三方案选择及 v2 具体资格差异 |
| 真人路径与绝对截止 | human_play_route_latency，gpt-6.1-terra/high | LocalAITiming、OnlineApp、会话回归和 HUMAN-PLAY-ROUTE | 自动重试共享十秒总截止、模拟时钟与三项回归通过，4e6b69ec |
| 离线预览构建 | offline_browser_path，gpt-6.1-terra/high | 独立 builder、worker/status 模板、缓存回归及构建收据 | 安装原子提交与缓存校验，v1/v2 不可变包已生成，33bb5978 |
| 日志可读性修复 | Sol 总控 | OnlineApp JSON 诊断、会话回归 | 真实浏览器发现 Object 展示，修成 JSON 并通过三项回归，61d677ba |
| 停源真人路径实测 | Sol 总控独占 CUA | 本地浏览器、原始导出、截图及 OFFLINE-BROWSER-RESULT-v1 | 停源刷新/新标签恢复、继续落子、悔棋、双 PASS 原生终局完成 |
| 原生棋谱独立核验 | offline_browser_path，gpt-6.1-terra/high | 独立 verifier、OFFLINE-BROWSER-REPLAY-VERIFY | 五份棋谱公开解析/原生重放通过，三份恢复字节一致，终局 area4:8 |
| 截止/离线独立反方 | offline_budget_adversary，gpt-6.1-terra/xhigh | OFFLINE-BUDGET-REVIEW、REVIEW-NEXT-STEPS、OFFLINE-BROWSER-REVIEW | 复核缓存、时间、教师缺口和浏览器证据边界，保留手机与完整上屏验收 |
| 教师实际轮次修复 | teacher_reply_coverage，gpt-6.1-terra/xhigh | 新coverage模块、教师、生成消费入口与回归 | 非终局延伸、自定义根、根值/特征/收据重算与来源闭包，四项最终回归通过 |
| 教师正确性与证明成本反方 | offline_budget_adversary，gpt-6.1-terra/xhigh | TEACHER-REPLY-FIX-REVIEW、PROOF-AND-COST-REVIEW | 找出并推动三个实际完整性缺口修复，撤回终局审批和生产强制完整遍历的过强解释 |
| 修后 g11 教师校准 | 总控 | calibrate-defensive-replies、REPLY-CALIBRATION-v1 | 四固定状态各五秒，0/4标签，均覆盖阶段预算耗尽，继续评估证明成本 |
| 显式赛程与独立筛选 | offline_browser_path，gpt-6.1-terra/high | arena v3、开局/强杀/独立重放测试、冻结20局配置 | 真模型强杀恢复8.33秒、独立重放0.91秒通过，5048c659；单run监督筛选已启动 |
| 模型输入和训练域审计 | offline_browser_path，gpt-6.1-terra/high | ENCODER-CONTRACT-AUDIT、v4保护规则设计 | 找到arena与产品默认保护规则差异、Python与Web v3计分差异，独立编码数值待测 |

实际最多三个子 agent 活动，无递归派生。共享核心当前只读，原入口目录只读保护。原始扫描、PR 元数据和校准状态放本地 ignored scratch。

## 前期依赖记录（历史时态，以当前快照为准）

2026-11-18 最新执行：总控已完成 v4 产品 duel 二十局及原生重放，Terra xhigh `offline_budget_adversary` 从 raw 独立聚合；20 自然终局、420 行动，四登记进程退出。Terra xhigh `neural_distillation_b` 独占六文件，完成 B 关系策略及源码/数据准备/模型/Adam/RNG 的恢复实现；总控实测 29 阶段通过，含 CPU 与 4060 两次尝试的更新后真实进程树中断恢复、Unicode 与封口负例。首次 gbk 解码失败保留，新目录重跑通过。Terra xhigh `teacher_reply_coverage` 独占 campaign 两文件，独立反方推动证据写入边界、保护域、deadline、属性排序去重及验证成本修正；总控 suite 已退出 0，三输入结果为合格/无标签/合格，clean/recovered 对照、manifest/progress 缺口、损坏/缺失拒绝通过。以上均无新 g11 产品训练或棋力准入。

当前真实数据为旧校准一条及新八状态pilot三条合格g11 shard，均没有完整生产数据集。新pilot已8/8尝试、3合格/5无标签、train1/4/validation2/4，正确终止为部分结果，无拟合。真实在途STOP/PAUSE/绝对deadline演练已通过，登记进程退出。A/B继续执行，C新目标的待答选择不阻塞B。过程测试、训练、棋力、手机、真人和发布分别出证据。

后续定向补证：总控复现一般consumer仅对象key重排便可跨split泄漏，`7ab9b15c`修复，最终入口九阶段准备/CPU真实恢复及campaign全重跑（49.742秒）通过；旧29阶段仍绑定a0065ab2。Terra xhigh新增独立状态比较器，总控在三组已保存CPU/CUDA/最终CPU checkpoint上直接比较模型、Adam、所有适用RNG和计数器，全字段相等；Adam tensor与generator字节内存负例均拒绝，`f67670a6`。八状态提取/pilot和在途控制的后续实测分别见`713c1f07`。CPU profile与前缀诊断为`316e1979`，隔离计分候选与四局unknown为`0c4628d9`；完整g11几何诊断与真实教师接入单独按新字节验收。

本波继续实际使用三个Terra：`teacher_reply_coverage` xhigh负责受限教师几何缓存及回归，后续负责隔离v5关系候选评估；`offline_budget_adversary` xhigh独立审查几何语义、corpus、首夜启动和评估；`standard_corpus` high负责389状态池、单campaign及fit准备器。root独占CPU/GPU窗口、来源冻结、提交和实际执行。教师完整g11+七项相关回归通过，提交`7a544a8c`；候选池实际准备完成，首夜v2数据已开始交错32/8。v1路径身份差异已停止并由`f84f419a`修复，v2独立前后身份核对通过，统一start1794952388343及4/6/8h截止未延长。最新状态读实际进度，不把启动当训练结果。

全提示词覆盖、g11 初校准和三方案反方审查已完成。用户正在选择路线，选择 C 时一次明确未来产品候选的 v2 目标资格、深度/轮次及生成/拟合入口差异，随后落实适用约定和实现。授权内纯非产品研究和所有路线共用工程可先推进，不能借研究命名绕开产品用途约束。

训练、强度、手机实机与准入分别验收，当前尚未启动真实新候选训练。两步微型拟合属于回归 fixture。目标尚未完成。

总控在最终叶修复字节上复跑前轮完整 31 项 Node 回归，全部通过，42.453 秒，收据 `regressions-after-leaf-v1.json`。另有新增叶转换测试通过。桌面候选已完成上述停源浏览器功能验证，真实手机与总体棋力尚待验收。

总控另串行复跑 Greedy、根状态、消费者完整性和现有教师四项回归，全部退出 0，见 `TARGETED-REGRESSIONS-v1.json`。Greedy 测试的初次执行使用 CRLF 工作字节，提交规范化为 LF，随后已在与 Git blob 完全一致的 LF 字节上复跑通过，见 `GREEDY-COMMITTED-BYTES.json`。旧测试源码和结果均留本地。

## 2026-11-18 搜索策略联合学习增量

| 工作 | 实际执行者 | 结果与范围 |
| --- | --- | --- |
| 搜索近似目标、target/prepare/controller与父域 | root总控 | native_search_policy-v1、搜索字节/π/actor完整绑定、非终局不赋value、trained父C metadata域与24权重入口，短检查通过 |
| Python kind/parent/resume计数与纯校验 | teacher_reply_coverage，Terra xhigh | 旧两类目标兼容，新search计数和原始证据消费；标准库4项通过，真实Torch未执行 |
| 原生arena搜索数据转换与混合终局回归 | standard_corpus，Terra high | 新独立converter，完整/截断/超时value分开，质量指标、种子绑定及prepare故障后resume合成通过 |
| 自对弈多样性和新pilot准备 | offline_budget_adversary，Terra xhigh | v7 visits温度1确定性采样和恢复接线、v6评估保持、8/300/8新配置入口；合成采样通过，真实Worker未跑 |
| 交叉审查与修正 | 上述三Terra及root | 修seed合同差异、非终局转换拒绝、v7开局限额、旧训练器拒绝trained父C，保留近均匀π/弱搜索自我强化反例 |
| 最终有界核验与下一阶段提示词 | root | 三项Node+Python纯校验+AST+父域正负例exit0；SEARCH-JOINT-ENGINEERING收据、SEARCH-JOINT-PILOT-PROTOCOL-v1、C-NEXT-ACTION-PROMPT-v5 |

本段没有新Torch导入、神经推理、真实采样或棋力对局，旧计算窗口全部关闭。未来joint训练恢复fixture源码仅AST，首次执行须在新授权窗口内；之后才跑新g11数据、joint更新与固定父模型对照。当前试玩包/tab7/存档未触碰，无push或发布，整体Goal未完成。

## 2026-11-22 接续：真实失败与已实施改变

- 现场核对上次泛化批次实际为2自然、3超时、第6在途，73持久单元；没有fit。11月20日02:37关机期间连续退出，不能把外层78误报为已证实数据损坏。独立审计和系统事件来源见GENERALIZATION-PARTIAL、OVERNIGHT-EXIT-ROOTCAUSE-20261122。
- 实际调用三个Terra：退出与恢复xhigh、败局与搜索xhigh、结果与数据闭环high。已新增可关闭的对手回复覆盖、新监督持久退避、v3数据质量门和新的授权/迁移入口；原冻结源码与结果保留。
- 原V8/mixed转换/选代门轻量回归本次分别退出0；已提交基线及既有筛查证据0559a3e3。新版本各自的合成回归、真实待执行对照、登录与迁移边界在20261122报告中单列。没有新增真实模型计算或发布。
- 训练方法已授权，不再重复确认方法；原十小时绝对截止已过去，新的实际计算需要新的时段。Goal保留全部真人、手机和扩展模式目标，不将本次工程修复当作达成。

## 2026-11-22 真人对战路径及恢复接缝增量

- 新play-lab-v3浏览器worker接已存在的私有权重推理V2工厂，模型/搜索v1/预算不变，复用成熟app与事务；b76独立包de6e4757…已构建，139资源及33模块静态核验通过。实际scores/浏览器/手机和棋力未验，不覆盖旧包和存储。
- guard完整CheckOnly参数链37项合成通过，原guard源码SHA未变；迁移静态独立复核确认仅config+checkpoint可恢复、在途抽样一致、config重写后字节不变，仍未实际启动新训练。
- 新浏览器与v3棋谱验收入口去除旧具体预算截止依赖，准备命令绑定未来新窗口，单作业最多120秒、不自动重试。计算时段问题保留，不重复询问已授权的训练路线。


## 11月22日新十小时实际接续

用户明确追加最多10小时直接执行，统一窗口1795329000000→1795365000000（北京时间14:30至次日00:30，保守向下取整），不重置截止。本轮4真实反击probe已完成，两个OFF均已访问实际反击，不支持简单漏访解释；v3离线包首次真实Chromium两场景通过、两AI动作约7.61秒绘制机会，导出独立原生重放通过，非手机/真人棋力。

原73units原字节迁移后，唯一v3闭环已实际启动（supervisor39524/worker19240），此刻276units/16结果、10自然/6timeout，phase data。新3次长超时伴随Modern Standby；原API布尔未阻止待机，已加临时display保持及三动作登录任务。所有新原始输出保持local，紧凑来源/结果与修复收据在verification目录。

## 11月22日18:30：真实第一代已完成训练

- 原v3最终完成24局（18自然、6超时、589 units），540新合格策略目标；与旧30自然局混合后101份prepared、1403行。Python旧消费者拒绝V8新增transport而FATAL，保留原目录及22份原字节失败快照，没有重下24局或删证据。
- 三个Terra分别完成严格V2消费修复、V4可靠续跑、电源/终评独立复核。真实101/1403只读验收和25类篡改拒绝通过；root另实际完成CPU/CUDA微型训练恢复6测试、四中断点完整optimizer/RNG/张量及candidate一致。V4监督合成恢复分次通过，首次总体超时与测试器错误的原始失败记录保留，详见各自报告。
- 新V4同截止根独占启动，99项source pins独立比对；101份prepared复用newRecords=0。g1已400/400 CUDA更新、策略/价值各400步，候选8a20937f…、24组参数改变。同604行留出对照父d0：CE 1.985143499→1.859841512，value MSE 0.962829149→0.951789590。误差改善不等于新对手棋力提升，尤其价值误差仍大。
- 18:28开发12局已4自然（父d0 1胜1负、M3 1胜1负），余局继续，不按部分结果选代。最多两代与00:30硬截止不变；g2和终评尚未开始。
- 新g1隔离离线包28b960de…真实Chromium两场景、24.173秒、errors0；黑/白两AI绘制机会7656.5/7603.2ms。两导出独立原生重放通过，不是手机、完整局或真人盲测。旧包、旧页面、存档和服务未替换。
- 新V4 display PID37524与独立登录恢复入口已接入；短期repair guard于18:20按时释放。终评R4/checked v3已准备代码与冻结开局，独立审查修复目录/候选选择并补原子幂等与末尾截止检查；尚无真实终评结果。未push、未晋升、未发布，完整Goal仍未达成。

Goal工具现场仍显示旧blocked状态，且当前API没有设active入口；用户已明确恢复并追加本轮计算，实际工作持续以本轮授权和master状态为准，不能借旧UI状态停工或把工程进展标成总目标完成。
