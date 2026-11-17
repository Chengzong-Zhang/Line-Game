# 高水平 AI 提示词与需求证据清点

## 范围和方法

2026-11-17。任务现场 `C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game`，基线 `6739adbc`，分支 `codex/high-level-ai-20261117`；用户指定入口 `C:/coding/py/line game` 只读。入口目录运行 `rg --files` 与 `rg -l`，对 Markdown/TXT 的路径中 prompt、提示词、需求、requirements、任务、instruction，以及正文中提示词、执行提示、execution prompt、用户需求、原始需求、需求说明、任务指令、prompt for、AlphaGo 做检索；补入点名的规则、AI 说明和多起点计划。默认忽略规则生效，未使用 `--follow`；排除 `.git`、`node_modules`、`working/tmp`、`working/local_artifacts`、`local_artifacts`、构建产物、虚拟环境及缓存。`research/` 中非链接且未被忽略的文件随普通树扫描；未穿越 junction、平台独立工作树或冻结研究的链接，也没有改写冻结材料。输出完整路径与内容 SHA-256，按路径去重后统计内容重复。原始路径列表和内容命中列表在 `working/tmp/high-level-ai-20261117/prompts/`，紧凑条目见同目录 [prompt-inventory.json](prompt-inventory.json)。

共枚举 577 个 Markdown/TXT，首轮正文标记命中 26 个文件；对全部候选追加用户指令标记全文检索，另命中 26 个文件，合并后共 47 条、47 个内容 SHA，无重复、无指定目标缺失。合并后的 47 条均逐篇全文阅读，阅读状态和逐项 SHA 记录在 JSON；包括追加命中的 12 条。`AGENTS.md`、已安装技能及其 `user-intent.md` 也全文阅读，因不在上述候选集合统计内。文件名/正则启发式可能遗漏无显式标记的需求；非 Markdown/TXT、忽略文件、独立工作树、聊天、完整 Git 历史和可获取 PR 历史均未系统扫描。**用户要求覆盖全部 Git 与可获取 PR 历史，该部分待总控继续，不可把本清点称为全量历史完成。** 未运行训练、评测、性能或对局。

## 证据优先级与限制

1. 本轮用户新指令和实际回答优先，以下按总控转达记录，尚需与当前聊天原话核对：首阶段双人三角标准盘边长 11（66 点），目标稳定击败本人和现有最强 AI，并通过独立对手及盲测；本机 RTX 4060，首夜上限 8 小时并先校准；电脑更强，手机优先本地离线，目标设备 iPhone 18 Pro Max；PC 和手机每步最多 10 秒。后续依次扩展双人菱形/六边形、多人三角/六边形/菱形、随机多起点三种普通棋盘、双人拓扑、随机多起点拓扑。借鉴 AlphaGo；梳理问题、深入计划、总结尽可能详细执行提示词并实际调用 Luna 或 Terra 子 agent 按难度解决；全部 Git 和可获取 PR 历史纳入调查。胜率阈值、盲测样本和计时口径等细节待冻结。总控已选 Terra high 做清点、xhigh 做第一性原理反方，属于本轮调度选择。
2. 本轮 `AGENTS.md` 是持续适用的仓库协议；产品教师契约与长任务可靠性约束见其 `Future product AI training` 和 `Long-running experiment reliability`；按当前具体任务范围执行，不推导外部发布、付费或其他任务授权。
3. 上轮 `working/task/ai-root-cause-20261117/EXECUTION-PROMPT.md:3-9,19-35` 是 assistant 编写的单次执行任务，不是原始用户命令或永久预算。`working/docs/verification/ai-root-cause-20261117/FINAL.md:3-5,9-24,27-65` 是有界历史结果及作者报告，当前源码、基线和验收必须现场再验证。
4. 历史提示词、任务计划和归档是彼时目标或实现建议；`C:/Users/zcz/.codex/skills/lifeline-dev/references/user-intent.md:1-21` 是历史用户要求的二手提炼，可用于寻原文但不是新的授权或完成证明。任务计划里的推荐不能未经确认变成用户明确决定。

## 可追溯需求矩阵

| 主题 | 证据及性质 | 对后续工作的影响与待定项 |
| --- | --- | --- |
| 首阶段和成功标准 | 本轮用户回答，经总控转达，见上文第 1 条 | 先明确标准盘棋盘大小、先后手、规则版本、目标本人及最强 AI 的实际身份；冻结独立对手、盲测和统计门槛。不得以自博弈胜率直接声称击败真人。 |
| 自我提升 / 持续训练 / AlphaGo | 本轮用户明确提出借鉴 AlphaGo；旧 `working/docs/plans/ultimate-ai-20261025/plan.md:5-16,35-55,73-99,102-145` 记录用户的终局奖励、gamma=1 与持续利用匿名真人棋谱；其 AlphaZero 风格策略/价值、搜索及联赛是方案建议。`AGENTS.md` 的教师与长期任务条款适用产品训练 | 以本轮 AlphaGo 为研究方向，比较具体自博弈、网络和搜索设计，不能预先宣称某架构必胜；持续利用数据与自动线上更新是不同选择，权限、数据来源与更新频率需明确。旧计划记载中途奖励 0、gamma=1，除非当前用户明确改变或解决冲突，不应悄悄替换。 |
| 产品训练数据与模型准入 | `AGENTS.md` 的 Future product AI training；近期提示 `working/task/ai-root-cause-20261117/EXECUTION-PROMPT.md:33-35` | 新产品标签经指定版本教师和数据入口，已完成实际深度至少 3 且至少两轮对手实际行动、含 PASS 全合法根与精确根值；预算不足无标签。拟合候选隔离，实力测试和产品准入分开。此条不能从旧冻结数据推断已达标，也不预先断言其他研究路径可用于产品。 |
| 防守、连续切断与结构 | `AGENTS.md` 产品训练条款；`user-intent.md:14-17` 历史用户反馈；`working/task/board-topology-20261026/ROUND5-PROMPT-20261029.md:20,65-73` 为旧任务指令 | 建立攻防对照，包括反复被切、主动切断、必要牺牲与连根结构；根证书只在证明适用条件内使用。长期布局、三连长城和多方获利，近期 FINAL 第 64 行仍缺原始棋谱/分层参考。 |
| PASS 与真实完整状态 | alignment 工作树 `core algorithm/AI/README.md:28-39,60` 为旧说明；近期 EXECUTION 第 7–9、19–24 行；近期 FINAL 第 9–24、54 行 | PASS 应是合法策略动作而非只在无棋可走时出现；搜索和评估保留行动者、顺序、规则、根、边与历史；近期两例发现错过获胜 PASS，但不说明全局战术已解决。五六人两个开局主动 PASS 的战略价值未知。 |
| 人数与拓扑 | `user-intent.md:11,16`；历史 `working/task/alignment-20261031/EXECUTION-PROMPT.md:24-27,54` 提醒不同入口常规 2–15、拓扑 2–6 之间的来源差异；`working/task/board-topology-20261026/ROUND2-PROMPT-20261029.md:19` 与 `ROUND5-PROMPT-20261029.md:20,67-73` 为旧任务要求 | 本轮先双人标准盘，后续再逐人数、棋盘、起点和规则扩展，逐入口核实，拓扑不可冒用固定棋盘模型；2–6 是历史需求范围而不是当前所有入口人数上限的现场证明。 |
| 根与多起点 | `working/task/multi-start/plan.md:67-80,108-118,134-140` 是计划；`core algorithm/algorithm-requirements.md:55-69,106-110` 为历史规则说明 | 区分永久根集合、动态根提案与当前真正已支持模式；根、历史、行动和数据契约影响搜索合法性；该计划并不证明动态模式已完成。 |
| 响应预算与平台 | 本轮用户回答 PC/手机最多 10 秒；`user-intent.md:17` 历史期望任何情况下最好一秒；`ROUND5-PROMPT-20261029.md:20,71` 历史特定任务约三秒 | 本轮不超过 10 秒覆盖历史一秒和三秒预算。分别量冷/热启动、端到端及尾延迟；目标为 iPhone 18 Pro Max，手机本地离线优先；实际算力、运行位置与冷启动计时细节须验证。 |
| 棋力与证据 | 近期 FINAL 第 27–43 行有 41/48 已解留出状态持平、24 局各 6 胜 6 负，固定 004 反例改善；第 47–54 行为有限浏览器和回归证据 | 当前材料未证明总体棋力提升，更未证明能稳定胜真人。独立对手、真人盲测、分层先后手、样本和不确定性须预先冻结；不以合法动作、训练损失、运行进度或单例代替棋力。 |
| 可靠运行 | `AGENTS.md` Long-running experiment reliability；近期 EXECUTION 第 26–31 行 | 任何长期训练/评估前必须可持久检查点、增量评估、恢复、独立监督、防重、暂停/停止，先演练中断恢复；样本/证据损坏应停并保留，不把启动或重启当完成。 |
| 平台与上线 | `user-intent.md:23-30` 限定渠道选择范围；历史 `ROUND5-PROMPT-20261029.md:92-94`；近期 FINAL 第 47–65 行 | 本地源码、Web、手机宿主、构建、真机、服务、上传与公开分开验证。当前 10 秒手机目标不等于已在手机完成，过去发布授权不延续。 |
| 旧实现方法 | `working/docs/archive/web/AI功能实现提示词.md:15-18,73-95` 是早期迁移任务，含固定启发式权重与最多 20 候选；`core algorithm/AI/minimax_ai_plan.md:51,86,155,259` 为旧分步提示 | 旧候选截断、权重和 2–3 人假设是历史设计，不是当前教师的全根要求或新模型必须采用的算法。它们可用作来源，不能代替当前源码和合格标签契约。 |
| 旧性能提示 | `working/docs/archive/web/新的需求.md:1-33` 明确要求的是 15×15 移动端渲染优化和规则只读，并非 AI 思考时间或训练方案 | 当时瓶颈归因与特定双 Canvas 优化是历史提示，不能直接据此认定现今设备性能或要求当前 AI 改渲染架构。 |

## 关键冲突和未决事项

- **先确认标准盘定义与目标对手。** 旧任务的 2–6、常规 2–15、拓扑 2–6 和本轮先双人的表述描述不同层次；依本轮顺序做规划，现场核实而非取最大并集承诺。
- **标签计算瓶颈与高水平训练路线。** 早期截断候选和启发式迁移方案与当前产品教师全根精确值要求不能混为一谈。近期 FINAL 第 66 行只记录瓶颈观察，没有给出当前完整训练成本；方案需要测量可行性，不能悄悄放宽教师合同。
- **时延体验目标分层。** 旧一秒及约三秒由本轮最多十秒覆盖；需以本轮指标和真实设备冻结验收，不用超时开关证明成功。一次同步原生调用可能越过软截止，见近期 FINAL 第 22 行。
- **长期策略和未解问题。** 上轮改动有固定反例证据，但留出样本没有胜率增益，placement shortcut 对自动跳过的终局差异待审计，见近期 FINAL 第 14–16、27–43 行。不能把修复外推成高水平对战。
- **全历史还未清点。** 本次只扫描入口目录可见文本及两份近期目标；按用户新要求还需只读查 Git 历史和所有可获取 PR 历史，记录访问失败与去重，查找相关用户原话；本轮 AlphaGo 已明确提出，不依赖找到旧词。缺失的聊天、其他工作树和忽略文件需有界说明。
- **历史外部授权不延续。** 如 `working/task/board-topology-20261026/UNIFIED-RELEASE-PROMPT-20261029.md:7` 曾有特定发布授权，不能用于当前部署、推送、付费或上传。当前评估/训练与服务运行范围仍按本轮授权。

## 第二轮逐篇归类

下表逐项对应 JSON 首 35 条。四列中的“用户”是文件内标示或转述的历史用户要求，未见原话时标“未证明”；“提案”是作者方法或计划；“覆盖”只描述能从材料确定的后续变化；“适用”是本轮应保留的证据边界，不把旧方法自动升级成当前要求。文件编码/读取无阻断；此表不代表独立验证其事实。

| # | 来源 | 用户要求 | 作者提案或报告 | 后续覆盖与本轮适用 |
| --- | --- | --- | --- | --- |
| 1 | `core algorithm/AI/README.md` | 未证明新的用户指令 | Python legacy 启动、三档与测试入口 | 只作为旧入口定位，不证明当前 Web 棋力。 |
| 2 | `core algorithm/AI/minimax_ai_plan.md` | 文内未建立权威原话 | Python 课程 AI 多份实施提示；20 候选、静态权重与三档深度 | 属旧方案，现行教师全根及完整状态优先；防攻可作案例，旧路径和默认值不可照搬。 |
| 3 | `core algorithm/algorithm-requirements.md` | 记录规则，不证明新增用户指令 | 双人固定 9 点 Pygame 规则、逻辑边与离散计分说明 | 自述非 Web 逐状态规范；g11 产品规则须查当前引擎。 |
| 4 | `research/iclr2027/autodl/d18_v3_runtime_requirements.lock.txt` | 无 | 旧依赖锁 | 冻结环境证据，不作为本轮依赖或训练许可。 |
| 5 | `research/iclr2027/experiments/size_transfer_v1/AI_EXECUTION_PROMPT.md` | 该任务为跨尺寸研究 | A/B/C/D 同预算比较、完整恢复、分组统计、规则分离 | 独立旧研究方案和授权，不是产品协议；采用防重、统计和可恢复方法须适配当前范围。 |
| 6 | `research/iclr2027/requirements-d14-d16-win-cu118.lock.txt` | 无 | 历史 CUDA 环境依赖 | 固定重现材料，不要求改当前环境。 |
| 7 | `web/web前端/guide/Thanks.md` | 无任务指令 | 项目贡献鸣谢 | 非训练规范或事实验收。 |
| 8 | `web/web后端/requirements.txt` | 无 | 后端依赖 | 非提示词，文件名误命中；不影响本轮方案。 |
| 9 | `working/docs/README.md` | 无 | 文档导航和历史范围提示 | 仅供发现来源，旧发布不能推断今天状态。 |
| 10 | `working/docs/archive/web/AI功能实现提示词.md` | 当时要求本地人机、提示和国际化，原作者归属未证明 | JS 移植、固定权重、20 候选、空结果按跳过 | 当前完整状态、主动 PASS、无结果不伪造 PASS 和教师全根要求覆盖相关旧实现。 |
| 11 | `working/docs/archive/web/新的需求.md` | 文内表达移动 15×15 渲染优化、不改规则 | 双层画布、减少分配及图形简化 | 属历史渲染任务，不作为本轮 AI 硬件结论或改视觉授权。 |
| 12 | `working/docs/maintenance/REPOSITORY_LAYOUT_20261014.md` | 无新增用户原话 | 目录归并及当时的检查报告 | 原字节和冻结研究保留；位置和当前状态另核实。 |
| 13 | `working/docs/plans/LIFELINE_LANDING_PLAYBOOK_20261022.md` | 文内给出商业和试玩偏好，未证明本轮要求 | 七条经营路径及各类 AI 草稿提示、假设预算与盲测 | 价格、回款和发布为历史假设，不扩展本轮；真人盲测不把模拟者当样本可借鉴。 |
| 14 | `working/docs/web/architecture.md` | 无新增用户原话 | 旧 Web 模块、v2、对局与后端说明 | 明示旧版本；规则默认值、人数须查实际 checkout。 |
| 15 | `working/skills/lifeline-dev/SKILL.md` | 概括用户工作偏好 | 项目技能维护副本，规定源码和证据边界 | 用户当前请求、AGENTS 和现场优先；已读取本机安装版。 |
| 16 | `working/skills/lifeline-dev/references/research-workflow.md` | 无独立新授权 | 研究、统计、模型桥接、完整恢复及污染控制 | 在当前研究/训练计划中采用并以仓库协议为准；不自动批准旧预算。 |
| 17 | `working/skills/lifeline-dev/references/user-intent.md` | 引述攻防、PASS、多人数、四档与历史一秒期望 | 对历史原话二次归纳 | 本轮 10 秒覆盖旧响应预算；历史摘句不是当前运行/发布授权。 |
| 18 | `working/task/alignment-20261031/DELIVERY.md` | 无本轮新要求 | 七项旧整合成果与测试报告 | 小型教师回归不是生产训练或棋力；渠道与设备状态需另核。 |
| 19 | `working/task/alignment-20261031/EXECUTION-PROMPT.md` | 旧七项整合、按难度分派 | 多平台候选、证据和实施顺序 | 旧任务限新训练，非当前永久禁训；保留来源与状态分离。 |
| 20 | `working/task/alignment-20261031/PLAN.md` | 无新增用户原话 | 旧整合状态和分工 | 旧状态并非当前产物验收。 |
| 21 | `working/task/board-topology-20261026/REPAIR-PROMPT-20261029.md` | 历史七项拓扑可玩反馈 | 通用 AI 全状态和显式 PASS、有界搜索 | 棋盘身份/规则及过期响应原则仍相关；禁止旧固定模型冒充拓扑棋力。 |
| 22 | `working/task/board-topology-20261026/REPAIR-RESULT-20261029.md` | 无新原话 | 本地拓扑 AI 能完成对局，棋力未评估 | 这是旧版本本地功能证据，不是当前拓扑强度。 |
| 23 | `working/task/board-topology-20261026/ROUND2-PROMPT-20261029.md` | 旧用户七项含 2–6 人、起点、AI 与完整生态 | 多根状态及通用拓扑不冒用旧模型 | 本轮后续扩展需核对真实功能，训练适配与评分分开。 |
| 24 | `working/task/board-topology-20261026/ROUND2-RESULT-20261029.md` | 无新原话 | 当时本地多根、拓扑及运行检查 | 报告边界明确拓扑棋力未评估、设备未验。 |
| 25 | `working/task/board-topology-20261026/ROUND3-PROMPT-20261029.md` | 历史五项图形、极点和布局反馈 | 对凹口提出显示允许盘外 | 随后 ROUND4 明确覆盖盘外着色，仅裁真实棋盘；正式 area 不变。 |
| 26 | `working/task/board-topology-20261026/ROUND4-PROMPT-20261029.md` | 九项反馈；双人三角实际先手免保护、其余规则区分 | 修复路径、榜单、显示与兼容 | 覆盖 ROUND3 盘外着色；版本和实际保护规则要核验 g11 入口。 |
| 27 | `working/task/board-topology-20261026/ROUND4-RESULT-20261029.md` | 无新原话 | 旧 Worker Max-n 和验证结果 | 当时深度 2、拓扑 AI 未评棋力；不能当当前配置事实。 |
| 28 | `working/task/board-topology-20261026/ROUND5-PROMPT-20261029.md` | 旧全棋盘/档位、抗切连根、约三秒 | 稳定根充分证书、完整根+PASS 迭代搜索 | 旧三秒由本轮 10 秒覆盖；证书仅充分、深度仅报真实完成。 |
| 29 | `working/task/board-topology-20261026/START-HERE.md` | 可复制的旧启动请求，不证明本轮选择 | 旧 P0–P5 与子 agent 执行边界 | 旧排除球面/3D 后续已改变；按本轮范围与现有源码。 |
| 30 | `working/task/board-topology-20261026/UNIFIED-RELEASE-PROMPT-20261029.md` | 文内记载当轮 Web/微信发布授权 | 统一候选、服务迁移、依赖和验收 | 是限定旧任务的外部授权；当前不自动继承。 |
| 31 | `working/task/board-topology-20261026/plan.md` | 旧确认简单粘边、离散计分、特殊顶点 | P0–P5 及可选后续规划 | 部分范围后来改变；仅查拓扑规则和兼容，首阶段不扩范围。 |
| 32 | `working/task/multi-start/plan.md` | 用户只选计划存放目录，参数未全部确认 | 双根、迁移、增设和保护区为待审建议 | 不等于本轮启用动态根；随机多起点在当前扩展顺序中。 |
| 33 | `working/task/wechat-topology-fix-20261030/REPAIR-PROMPT.md` | 微信拓扑、3D、起点及上传为旧任务 | 真实入口与状态、设备和构建验收 | 旧上传授权不延续；以后扩手机时按当前宿主现场核实。 |
| 34 | `working/docs/verification/ai-root-cause-20261117/FINAL.md`（alignment 工作树） | 无新增用户原话 | 两例 PASS 根因及有限留出/浏览器报告，训练 0 | 留出没显示胜率提升；五六人开局 PASS 和 placement shortcut 待独立研究。 |
| 35 | `working/task/ai-root-cause-20261117/EXECUTION-PROMPT.md`（alignment 工作树） | 由总控为上轮任务编写 | 小盘参考、单因素诊断、独立反证及短预算 | 旧 8 分钟诊断限额非本轮首夜 8 小时；教师、证据和恢复边界仍适用。 |

### 第二轮新增命中与未读范围

`working/docs/plans/ultimate-ai-20261025/plan.md` 已全文阅读。它的“已确定要求”写明双人先行、终局奖励、gamma=1、连续受切、连根攻击和持续利用匿名真人棋谱；不足 1000 条只是当时用户估计且来源单位未知。该文的图网络、搜索联赛、数据比例和验收数值属于建议；中间 reward=0 的历史明确目标需要与当前要求共同处理。旧 7/9 先行、1–3 秒和旧训练预算由当前 g11、10 秒及首夜 8 小时目标覆盖。真实收集需按实际自愿授权、规则和来源审计，不能把所有真人招式自动视为专家标签。

补充命中的另外 11 条也已全文阅读，逐项归类如下。目录层按默认不跟随链接，故 `project/` 平台 worktree、`working/tmp`、`local_artifacts` 及经兼容链接指向的冻结重复副本未递归进入；不是声称这些路径中的独有提示词已清点。完整 Git 与可获取 PR 历史由另一独立审查负责，其结论须另行核验并汇入总控报告。

| # | 来源 | 用户要求 | 作者提案或报告 | 后续覆盖与本轮适用 |
| --- | --- | --- | --- | --- |
| 36 | `working/skills/lifeline-dev/references/ai-performance.md` | 引述四档、2–6 人、双方连续切断与主动 PASS 等旧目标 | 完整状态、同预算对照、明确实际深度及端到端计时方法 | 本轮 10 秒覆盖旧一秒目标；四档与后续多人按范围扩展，不能伪称现已校准。 |
| 37 | `working/skills/lifeline-dev/references/platform-sync.md` | 解释旧“多平台同步”范围 | 宿主差异、资源依赖与设备/上传分层 | 用户本轮手机离线目标适用，但不自动授权多渠道发布。 |
| 38 | `working/task/board-topology-20261026/ROUND5-RESULT-20261029.md` | 无新增用户原话 | 旧拓扑 AI 有界战术检查、两局一负一平；最后两项浏览器复验未完 | 未有总体棋力提升；拓扑后续扩展需重核当前版本。 |
| 39 | `working/docs/platforms/LIFELINE_ANDROID_HARMONYOS_PLAN_20261013.md` | 历史首版免费、无广告内购及 Android/Harmony 正式上架方向 | 旧混合架构、离线资源与真机验收计划 | 老 v2 和估时不作为现状；本轮手机 iOS 优先路径需专门验证，旧上架许可不延续。 |
| 40 | `working/docs/plans/ultimate-ai-20261025/plan.md` | 文内标记终局胜负、中途 0、gamma=1、匿名真人棋谱持续利用、防反复切及连根攻击 | 图网络、AlphaZero 风格训练/搜索、对手联赛、数据比例、验收数值 | 旧 7/9、1–3 秒预算由当前 g11 和 10 秒覆盖；终局奖励本身未被本轮显式更改；只读计划未实施。 |
| 41 | `working/docs/platforms/LIFELINE_STEAM_PLAN_20261013.md` | 历史 Windows 买断制方向 | Electron、离线包与首发计划 | 为旧计划非当前产品和渠道现状，离线/保存和设备验收方法可参考。 |
| 42 | `research/iclr2027/D17_D19_PROTOCOL.md` | 无本轮指令 | 冻结尺寸泛化、换色开局、分层统计、正式验证和只追加证据 | 独立旧研究协议；不得更改、重启或把其 gate/预算强加给本次产品目标。 |
| 43 | `research/iclr2027/D19_V2_SAME_OBSERVATION_MASK_AUDIT_20260907.md` | 曾按用户要求提前终止一项搜索 | 旧同观察与历史差异审计：限定预算内未找到，部分运行中止 | 不得说不存在 witness、历史必然无影响或已解决；保留冻结结果。 |
| 44 | `working/docs/product/LIFELINE_TUTORIAL_SPEC.md` | 无本轮新要求 | 旧交互教学规格和真实引擎前缀、无障碍、PASS 与 area 例 | 静态规格不证明现状；素材须按当前规则重放，不能以教学 fixture 推断高棋力。 |
| 45 | `working/docs/verification/ai-improvement-round2-20261021/NEURAL_CONFIRMATION_PROTOCOL.md` | 旧任务仅本地 Web | 7 候选、全新配对开局、固定门槛/多重比较、完整恢复的冻结确认协议 | 旧 v2、5/7/9 和统计门不直接沿用到 g11；可借鉴预冻结与簇级统计，保留原协议。 |
| 46 | `working/docs/verification/hex-ai-posttrain-v2-continuation/BUDGET_EXTENSION.md` | 旧用户要求继续改进 | 对旧 FINAL 扩预算并保留 77 完成局、中断尾部及科学身份 | 不是独立新测试集或新任务的授权；恢复不重跑及不改冻结证据适用。 |
| 47 | `working/docs/verification/topology-round4-20261029/paths-review.md` | 截图对应旧问题，原棋谱缺失 | v2 到 v3 的接缝方向、路径去重与兼容回归报告 | 证明范围仅旧测试；拓扑扩展应保留完整路径、版本与旧谱，截图不是精确原棋谱。 |
