# LIFELINE / 生命线策略棋：Claude 全项目交接文档

整理日期：2026-11-23（America/New_York）。历史文件名和记录中的日期保留原样；计算窗口另写明时区。

用途：交给 Claude / Claude Code，结合用户历次提示词理解并接手整个 `C:/coding/py/line game` 项目。本版按用户追加要求扩展到整个文件夹：游戏玩法、产品架构、跨平台工程、AI、科研与论文、任务资料、历史源码、发布材料、实验产物和目录链接均纳入说明。接手后以用户当次要求、适用 AGENTS.md 和现场证据更新工作范围。

本文件末尾的**附录 A 已完整收录全目录说明与清点表**，把这份主文档交给 Claude 即可先理解全项目。另有同源的[独立目录索引](PROJECT_CONTENTS_2026-11-23.md)供快速查阅，并链接本地逐文件 CSV、目录统计 JSON 和链接目标清单。正文解释“项目在干什么、各部分为什么存在、怎样协同”，文件清单负责精确定位；敏感文件只记录位置和类别，不复制其内容。

## 1. 先理解整个项目在做什么

### 1.1 一句话定位

**LIFELINE / 生命线是一款以“连接生存、切断对手、争夺领土”为核心的原创策略棋，同时也是一个展示规则、复盘和 AI 决策的可玩产品，以及研究动态连接与历史依赖自博弈的实验平台。**

用户希望陌生玩家能学会并完整游玩，自己能与有竞争力的 AI 对战，项目还可以展示原创机制、数学与算法思考、跨平台工程和研究过程。产品文档将整体体验概括为：打开游戏 → 交互教学 → 玩一局 → 理解输赢 → 复盘关键一步 → 阅读相关规则 / AI 分析 → 导出或继续对局。

因此接手要理解三个相互关联、各自有验收标准的部分：

| 部分 | 在解决什么问题 | 主要成果与成功标准 |
| --- | --- | --- |
| 游戏产品 | 怎样把原创规则做成清楚、可靠、好玩的真实体验 | 网页 / 小游戏 / 移动与桌面宿主；真实玩家能完整对局、保存、恢复、复盘和联机 |
| 产品 AI | 怎样在实际设备和思考时限内作出有竞争力的行动 | 搜索、策略价值网络、训练与对手评估；同预算对局、真人和目标设备达标 |
| LIFELINE-RL 研究 | 动态逻辑连接与历史约束对状态表示、自博弈和尺寸迁移有什么影响 | 冻结环境、对照实验、反例、论文与可复核证据；结论严格限于对应协议 |

目录中大量配置、验证报告和历史快照服务于这些目标：保存实验与产品演进的来源，复现错误，避免发布错版本，保留中断后继续执行的能力。

### 1.2 游戏到底怎么玩

以下是现行普通棋盘规则的入门解释，具体限制仍以所选规则版本和引擎为准；拓扑棋盘另有其路径与计分合同。

1. **棋盘和起点。** 玩家在网格上从自己的初始节点 / 根开始。常规形状包括三角形、菱形和六边形，另有拓扑预设、编辑器与随机生成。人数、尺寸、起点和行动顺序可配置，实际支持范围按入口核实。
2. **节点与线不是一回事。** 主动落下的是节点；同方向可见且符合阻挡、交叉等规则的己方节点之间会自动形成连接，连接可以跨过多个格点。
3. **连接是生命线。** 一片结构必须经实际存在的逻辑边连到己方有效根；画面上的邻近或看似接触不能代替规则连接。
4. **切断会引起连锁清除。** 在允许的位置落到敌方线点上可以切断连接。敌方部分结构若因此失去所有到根的通路，会被清除；有其他完好通路的结构则可能保留。攻击的关键常是共同切点、薄弱桥和冗余连接。
5. **领土按离散点集计分。** 在普通 v3 中，己方节点和线点直接计分，再加没有敌方元素的安全封闭空腔；单线和开链也有分。画面面积不直接决定比分。
6. **合法性包含局面和历史。** 起点保护、三点限制、阻挡 / 交叉和 Superko 同形禁手等共同决定能否落子。当前规则短文说明，三点限制包括相邻链或簇，不能只理解为小三角形；实际切断敌线时才有相应豁免。双人普通三角先手的保护例外按保存版本处理。
7. **PASS 与认输也属于行动。** PASS 可能具有主动战略意义，涉及连续跳过与终局；不能把它仅作为程序失败后的默认选择。终局按正式分数和对应模式的规则结算。

一个直观例子：甲方从根连出很长一条链，面积可能已经不少；如果整条链只依赖一个可被乙方合法切入的桥点，乙方的一手可能使链后方大片结构同时失根。甲方要考虑冗余通路、对手连续反击和进攻时机。单纯多占点、把线画长或短期吃子都不必然是好策略。

完整玩家说明从 `web/web前端/guide/rule/essential rule.md`、数学规则与 `guide/interesting/why-code.zh.md` 进入；这些文章也有历史版本，修改前按对应工作树和实际引擎核对。

### 1.3 四种容易混淆的“图 / 拓扑”

| 名称 | 在这里具体指什么 | 不应混淆的地方 |
| --- | --- | --- |
| 物理棋盘图 | 有哪些合法格点、邻接、真实边界与接缝 | 决定可走位置和空间关系 |
| 玩家逻辑连接图 | 某玩家哪些节点之间已有完好的实际连接 | 决定连根存活和切断后的清除；并非单看占点就能随意重建 |
| 拓扑曲面棋盘 | 环面、圆柱、球面相关表示、扭转接缝等当前实现支持的地图 | 接缝会改变路径；不是把平面画成 3D 就得到新规则 |
| 研究中的 Topology-GNN | 给策略价值网络提供物理关系及玩家逻辑边等关系类型的一类模型 | 模型名本身不证明适配所有曲面、理解全部历史或优于其他架构 |

二维 / 三维是呈现方式。同一个规则局面切换相机和渲染方式后，行动者、合法性、逻辑边、历史、分数和赢家必须保持一致。

### 1.4 面向玩家的完整产品范围

| 功能群 | 已有工程承担的职责 | 重点入口 |
| --- | --- | --- |
| 开局与对局 | 棋盘、人数、起点、先手 / 顺序、棋手配置、落子、计时、提示、PASS、认输、结算 | Web 应用状态、Controller、Engine；Mini 原生 App / input |
| 教学与规则 | 用真实引擎执行教学，解释合法性、连线、切断和计分；提供中英文完整指南 | TutorialRunner、Guide 系列、guide 原文 |
| 保存与复盘 | 自动保存、刷新恢复、有限悔棋、导入导出、时间轴、逐步播放和局面检查 | LocalGameSession、LocalUndo、ReplayCodec |
| AI 与实验室 | 难度 / 模型选择、Worker 搜索、候选比较、研究样例和隔离候选试玩 | AI / ModelFree / Research / Multiplayer 模块与 tools |
| 联机与账号 | 账号、房间、设置同步、行动确认、重连、协商悔棋、Web / 微信身份关联 | Python 服务、SharedRoomClient 与旧房协议 |
| 排位与天梯 | 真人和 AI 的独立榜、服务器执行的计分对局、评级与配置身份 | 较新工作树的 wechat_online、wechat_ladder、wechat_glicko2 及 Mini ladder |
| 自愿棋谱贡献 | 匿名完整对局收件、规则重放校验、独立筛选和来源记录 | TrainingContribution、training_contributions、contribution_asgi 与验证工具 |
| 跨端宿主与发行 | 微信原生 Canvas，Android / Harmony，iOS 桥，Electron 桌面和 HTML5 渠道 | wechat、mobile、platform、working/platform-hosts 与 working/ios |

这张表说明项目的功能构成，不表示所有入口都已同步或所有平台都通过真机验收。第一局尽量不依赖注册；联网身份、排位和棋谱贡献有各自的数据与同意边界，登录不等于自动上传本地棋谱。

### 1.5 程序如何协同

```mermaid
flowchart TD
    P[玩家：Web / 微信 / 移动 / 桌面] --> UI[界面、输入与平台宿主]
    UI --> C[对局控制与完整状态]
    C --> R[版本化规则引擎]
    C --> W[AI / 提示 / 领土 Worker]
    W --> R
    R --> V[正式比分与棋盘渲染]
    C --> S[保存、棋谱与复盘]
    C <--> N[账号、房间、共享服务与排位]
    S --> D[用户自愿贡献与严格校验]
    D --> A[隔离的产品 AI 数据与评估]
    R -.版本边界与差分校验.-> E[冻结研究环境 LIFELINE-RL]
    E --> X[表示、自博弈、历史与尺寸实验]
    X --> Q[论文、协议、聚合结果与验证证据]
    A --> G[独立棋力与产品准入]
    G --> W
```

Web 的主要装配是 `index.html → main.js → OnlineApp.js → GameController.js → GameEngine.js`。Vue 负责界面编排，Canvas / 空间模块负责棋盘呈现；AI、提示和领土计算通过 Worker / session 协调。Python FastAPI 服务承担账号、房间、收件等职责；较新共享服务还有服务器执行 AI 与排位结果验证。不能把早期“后端只转发动作”的架构说明套用到所有新服务，也不能反向假定全部旧房间都已具备新服务的裁决能力。

前端并非一套可以对所有平台直接运行的网页：微信使用原生小游戏宿主与 Canvas / API 适配，移动和桌面有存档、凭据、文件、生命周期等原生桥。正确的同步单位是共同规则 / 功能加各端适配和资源闭包。

### 1.6 研究线具体研究什么

`research/iclr2027/` 保存 LIFELINE-RL 的研究环境、基线、协议、实验、论文和审查材料。目录名是历史组织方式，内部同时有 `paper/aaai2027/` 等不同写作版本，不能由目录名推出已投稿或已录用。

核心研究问题是：在具有动态逻辑连接、切断后的级联删除和历史重复限制的博弈中，什么状态表示有助于自博弈学习，是否能推广到更大棋盘？研究比较过占点 / 网格表示、物理邻接图与带玩家逻辑关系的图表示，并实现搜索、AlphaZero 风格及 model-free 路线。研究环境保留完整真状态，网络实际收到的 observation 是另一个需要明确的合同。

现有材料包含三类重要证据：

- **机制与反例。** 小棋盘完整枚举、相同占点但逻辑边不同的可达局面、Superko 触发和双历史见证。side-5 的限定审计有严格负结果，不能写成所有尺寸都不存在差异；较后 v6 记录 side-6 相同 mask-free topology 而合法性不同的双历史，但合法 mask 已不同，不能冒称“完整已实现观察与 mask 都相同”的决策反例。
- **表示与训练比较。** D14–D16 记录三种表示、五训练 seed、15 项训练和 315 项评估等冻结证据。大量 game record 存在确定性重复，不能当作等量独立棋局；没有全局模型排名、样本效率或未见尺寸泛化的充分结论。
- **后续扩展与准入门槛。** D17–D20、历史特征、搜索控制和尺寸迁移有各自协议、失败关闭状态、恢复与审查材料。执行完成不等于科学验收；后续结果只按对应最新 verifier 和台账接纳，不能凭文件名或较早 README 判定。

具体论文结论需从 `paper/main.tex`、对应 `CLAIM_EVIDENCE_LIMITATION_V*.md`、后续补充记录和哈希绑定的 review / gate 共同核对。科研演示可以进入游戏实验室，但必须标注规则和证据范围；研究权重进入产品另做动作、编码、规则、设备和棋力验证。

### 1.7 为什么文件夹这么多

它同时保存开发源码、独立工作树、冻结实验、训练 / 评估进度、发布候选、原生宿主、文档和历史课程材料。大部分空间来自可复现或恢复所需的本地产物、依赖与副本，不能以文件名含 tmp / archive / local_artifacts 就判定可删。

根 `working/` 是资料与工具的规范入口；根 `local_artifacts/` 是大量本地执行树的实际位置。`docs`、`tasks`、`tmp`、`output`、`softcopyright` 和 `working/local_artifacts` 等多处是链接。平台的 `project/` 又可能连接到仓库根之外的独立 checkout。完整关系和文件级索引见配套《全目录与文件内容索引》。

本次物理目录清点记录 **537,711 个文件、87,637 个子目录、65 个链接，读取错误 0**，包括隐藏和 Git 忽略内容；链接没有递归展开。入口文件夹里的 Android、HarmonyOS、iOS、Steam 和 itch 五个旧 `project/` 链接目标本次不可达，应优先查受控宿主与较新整合树，不能把这些旧入口视为已恢复的工程。扫描时间、完整链接表和统计限制见配套索引。

### 1.8 当前优先级和首次接手顺序

**目前最重要的欠项是 AI 的实际棋力。上一轮确实完成了训练，但没有做出已经达到用户要求、能稳定与真人有效对战的强 AI。** 用户最新试玩反馈是先后手均能赢，AI 容易被连续切断，不会主动构造多个节点相互连接的长墙；用户也认为有一定提升。不能用代码量、训练步数、文档或测试数量替代这个验收结果。

接手时先做好四件事：

1. 找对工作目录。用户入口目录保留大量未提交工作；较新产品与 AI 工程在独立整合工作树。
2. 先用本章和配套目录索引理解全项目，再按具体任务阅读 NOW、产品规范、研究合同或平台记录，避免把旧计划当现状。
3. 用户未另改优先级时，选一个能用实测判定成败的 AI 改进切口，优先解决价值学习、连续切断、持续进攻和完整响应时间，同时保护其他产品能力。
4. 交付可玩的候选、明确对照结果和剩余问题；没有达到棋力目标就直说。

本文中的标记：**用户要求**表示原提示词或明确选择；**记录结果**表示已有报告中的结果；**本次核验**表示交接时实际读取或检查；**接续建议**是工程判断，可被新证据推翻。

## 2. 用户真正想要什么

### 2.1 做事方式

以下短句来自项目提示词和可读取的用户消息，省略处不改变其意思：

> “请实际完成……不要只给计划。”
>
> “不，应该选择一个最全的全部同步。”
>
> “不能改算法逻辑，也不能改算法实现效果。”
>
> “别在这过度防御了，你的唯一目标就是尽快提升 ai 能力，让他能和人有效对战！！！”
>
> “感觉你有点太拉了，有没有一个最终的结果。”

对应的工作要求：

- 在明确范围内自主处理合理工程选择，已经确定的方法和偏好不反复询问。只有缺失信息确实改变目标、规则、资源预算或必要外部操作时才澄清。
- 持续推进到具体交付。不要让调查、反方分析和报告无限增长，迟迟没有可玩的改进结果。
- 提炼少量决定性问题，先复用已有实现和验证。已有模块不等于效果达标，但也不能在未核对前重写。
- 先给结果，再解释证据与局限。分别说明“修好了什么”“棋力是否提高”“在哪里可以玩”“哪些还没过”。
- 对用户观察认真复现，对用户提出的原因保持科学判断。例如“短视”是真实体验反馈，“折现因子导致短视”仍需查实现。
- 以简明中文交流；技术细节进入文档、复盘和实验入口，普通玩家界面只展示有助于操作的信息。

### 2.2 AI 的成功标准和扩展顺序

**用户已确定的近期方向：**程序自行造数、训练和评估，借鉴 AlphaGo / AlphaZero 等路线，但最终看真实对战表现；不让聊天大模型逐手代下。

首阶段为双人三角边长 11，66 个格点，`territory-v3`、classic 根、`duel-first-unprotected-v1`。目标是稳定对抗用户本人和经过识别的现有强 AI，并通过独立对手与真人检验。当前候选尚未达到此目标。

后续顺序保留：

1. 双人三角标准盘。
2. 双人菱形、六边形。
3. 多人三角、菱形、六边形。
4. 上述普通棋盘的随机多起点。
5. 双人拓扑棋盘。
6. 随机多起点拓扑棋盘。

各阶段分别确认规则、编码、合法动作、根、行动顺序、终局效用、设备和对手。双人零和的回传不能机械用于多人；标准起点模型不能直接宣称支持随机根或拓扑。

设备目标是手机本地离线优先，目标手机记录为 iPhone 18 Pro Max，电脑可以有更强档。最近明确指标是**一次行动从触发、排队、加载、计算、执行到上屏不超过 10 秒**。更早的“一秒最好”“约三秒”是历史目标，不能不加区分地套到这一阶段。当前没有目标手机全路径达标证据。

### 2.3 已确定的视觉与交互方向

用户已选择“几何制图为主，局部全息光效”，无需重新推翻设计方向：

| 参考 | 应保留的具体特征 |
| --- | --- |
| Geist | 严格分区、对齐、细边框、十字定位、文字层级 |
| Spline | 中央空间棋盘、体积感、围绕主体组织辅助操作 |
| Spell Strike Universe | 回合、状态与操作的战术信息层级 |
| Bolt | 深色底、电蓝强调、局部流光反馈 |
| Per Aspera | 空间骨架、轨道、细刻度 |
| 戴森球编辑器 | 多边形球壳、角度环、边缘工具区 |

主体为深蓝黑、细网格、三角面、环形刻度和受控切角。电蓝集中在当前选择、活动连接和主操作，不能盖过玩家身份色、危险和胜负提示。保留清晰的二维落子，并支持相应模式的三维视图；切换视图不能改变规则状态。

优化覆盖大厅、设置、对局、编辑器、结算、复盘、规则指南与致谢。手机关注点击准确性、安全区域、滚动和前后台恢复。光效需要节制，支持减少动态效果；装饰降级不能降低规则、AI 或计分能力。

指南要自然易懂，但保留完整规则、数学假设、实现主干、图片、引用和中英文。致谢保留原姓名、顺序、贡献、链接和许可，采用自然连续阅读，减少无意义翻页。

### 2.4 跨端与产品范围

用户多次要求以网页和小游戏已完成且可验证能力的并集进行整合，保留目标平台原有宿主能力。不能仅选日期最新的压缩包，也不能以目录整理代替代码整合。

常规 2–15 人、拓扑 2–6 人的引擎范围已在较新工作树源码中看到；这只是引擎构造范围，不保证所有棋盘、起点、AI 档位、联机入口和平台都覆盖这些人数。每次按实际入口列矩阵。

历史渠道选择供接续参考：微信采用原生小游戏；TapTap 普通联网、免费开放试玩，广告内购后置；itch.io 优先免费 HTML5 试玩，桌面沿已有 Electron 工程；其他移动和桌面端复用成熟共同能力。具体发行资格、定价和当前渠道状态需按对应任务核实，不因本文自动开始上架。

## 3. 工作目录、版本与接手风险

### 3.1 本次现场快照

| 项目 | 本次核验 |
| --- | --- |
| 用户入口目录 | `C:/coding/py/line game` |
| 入口分支与本次扩展前 HEAD | `codex/project-alignment-20261031`；`776a02062eb4fae5132f877e828d92c3a8523a0e`，其中包含首版交接文档 |
| 入口原有未提交状态 | 本次扩展前 98 个已跟踪文件有修改，2236 个未跟踪文件；按 `git status --porcelain=v1 -uall` 统计，后续本次文档增量另计 |
| 较新整合 / AI 工作树 | `C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game` |
| 较新工作树分支 | `codex/high-level-ai-20261117` |
| 较新工作树本次观察 HEAD | `f5dc2eb9f8ef388fc5a14563db032b4639eef660`；首版曾记录 AI 收尾提交 `a758cd3c332726b64303360d76a8c582dfd711f5`，接手仍需重查 |
| 已配置远端 | `https://github.com/Chengzong-Zhang/Line-Game.git` |
| 官网入口 | `https://lifelinegame.cn/`；本次没有重新验证线上内容 |

首版交接整理期间，另一个 AI 任务正在写收尾文件并提交；本次扩展又观察到后续 HEAD。本文没有修改其源码、收尾资料、运行状态或模型。后续修改前检查是否仍有并行工作，明确共享文件的写入归属。

**重要：**普通 Git clone 或远端 main 未必包含本机最新源码、最新提交、隔离模型、平台宿主和冻结证据。不要把远端默认分支当作当前产品总集。本文存放于入口目录的 `working/docs/handoff/`，不意味着入口目录成为最新开发基线。

### 3.2 Claude 第一次打开项目时

先读取用户当前提供的仓库协议和目标工作树的 `AGENTS.md`。本机可读 `C:/Users/zcz/.codex/skills/lifeline-dev/SKILL.md`；若在其他环境，使用仓库维护副本 `working/skills/lifeline-dev/SKILL.md` 及所需 references。路径缺失应说明，不假装读取过。

```powershell
Set-Location -LiteralPath 'C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game'
git status --short
git branch --show-current
git rev-parse HEAD
git remote -v
git worktree list --porcelain
```

根据任务检查目标 diff、当前进程和文件归属。优先复用合适 checkout；多步骤或有风险改动按仓库约定使用 `codex/` 分支。不要在正在被其他任务使用的工作树随意切分支。

禁止用 `git reset --hard`、`git clean -fd`、全量覆盖、`git add .` 或递归清理来“整理”现有脏目录。只暂存本任务文件，做小而清楚的提交，不改写共享历史。

正式文档在 `working/docs/`，任务在 `working/task/`，临时运行和大产物在 `working/tmp/` 或 `working/local_artifacts/`。旧 `docs/` 和平台 `project/` 可能是 junction / 独立工作树入口；不要递归移动或删除。`working/tools/setup-layout.ps1 -Check` 用于导航检查，`UNAVAILABLE` 不等于对应平台已经恢复。

## 4. 最近 AI 工作的真实交付

以下主要依据较新工作树的 `working/task/high-level-ai-20261117/NOW.md` 和 `working/docs/verification/high-level-ai-20261117/RUN-CLOSEOUT-20261122.json`。交接时已核对收尾记录引用的六份 JSON 的 SHA-256，均匹配；这项文件核对不等于重新训练或独立重跑所有对局。

### 4.1 已完成什么，没完成什么

| 项目 | 记录结果及解释 |
| --- | --- |
| 真实训练 | G1、G2 各 400 次 CUDA 更新，共 800 次 |
| 新造数 | 48 局结果，42 局自然终局、6 局超时；G2 的 24 局全部自然终局 |
| 代际关系 | G1 未入选，G2 从父模型 d0 权重开始并使用扩充 replay，不是继承 G1 权重 |
| 冻结对手池 32 局 | 20 胜 12 负；对旧 44ae 为 4–4，对 M3 为 3–5，对 M4 为 6–2，对 GAIL 为 7–1 |
| 父模型额外 8 局 | 3 胜 5 负；黑方 1–3，白方 2–2 |
| 对局完整性 | 上述 40 局均自然结束，无超时、错误、截断；两组分别 1029 手和 283 手规则重放通过 |
| 真人 | 用户报告先后手均胜、仍被连续切断、不会主动连成长墙；缺少逐局模型身份绑定，不能硬记成 G2 的正式两局成绩 |
| 产品准入与发布 | 未准入、未发布；`internal best` 仅是开发赛选择结果 |
| 总目标 | 未完成；没有证据证明已经稳定强于父模型、M3 或真人 |

小样本 3–5 不能证明候选一般意义上更弱，但显然不能宣称稳定更强。M3 / M4 是对手标识，不表示每一步都完成请求深度；开发记录曾出现 partial，后续对局必须继续报告真实完成深度和耗时。

模型身份用于核对，完整二进制仍留本地：

- G2：`bfc28d6156cc3fc835ed2fc6f18050104061cd42f30c36fd353ac9d8137f0e7a`。
- 父 d0：`d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15`。

### 4.2 已有诊断，避免重复误判

1. **短视不等于折现配置错误。** 当前原生终局训练链记录为 `gamma=1`，价值标签按实际行动者给自然终局结果，PUCT 回传不逐步折现。不要直接靠“调低折现”宣称解决。两层消息传递也不等于只能规划两步，编码另有全局池化和长逻辑边。
2. **价值学习仍很弱。** 同一 966 行留出集，父→G2 的价值 MSE 为 `0.985760→0.978299`；距终局最近 72 行为 `0.993113→1.024785`，训练均值常数基线为 `0.967351`。对应 144 条训练行也没有拟合好。已有记录排除了梯度全零和明显输出饱和，尚未证明唯一根因。
3. **不能简单说搜索完全没看见反击。** 两个实际反击的 OFF/ON 四请求对照显示，原搜索也访问过对应反击。候选遗漏、价值排序、搜索深度、预算分配、不可挽救局面仍需区分。
4. **不能将探索一概归为坏着。** G2 的 854 个合格 native 动作使用温度 1；单访问根平均质量约 1.93%，不支持“大量明显弱根因覆盖而被抽中”的简单解释。未来可测温度日程，但不能删除败方数据或伪造终局标签。
5. **训练墙钟大头不在参数更新。** 收尾记录中造数 worker 约 3.958 小时，开发和原终评约 2.792 小时；两次 CUDA 拟合进程共 15.26 分钟，含 IO / 验证，不是 GPU busy 时间。优化应看有效自然终局/小时及独立棋力，而非只追求 GPU 更新数。

上述行是相关样本，不是独立棋局；不要用行数制造虚假的统计确定性。

### 4.3 已实现但尚未证明棋力收益的隔离模块

| 文件，均相对较新工作树 | 已有用途与边界 |
| --- | --- |
| `web/tools/native-root-structure-analysis-v1.mjs` | 分析根可达、失根规模、替代路径和共享切点；图分析本身不是合法攻击或永久安全证明 |
| `web/tools/native-cut-response-probe-v1.mjs` | 用完整原生状态、实际 actor、合法行动及 PASS 检查后续损失；一手安全不能代替长期安全 |
| `web/tools/native-anytime-minimax-v1.mjs` | 从浅到深，深层超时保留最近完整层；两例已知 G11 局面同 1000ms 保留深 2；仍有最多 20 落点 + PASS 和子树截断，不是全根精确教师 |
| `web/tools/native-policy-value-trained-inference-v3.mjs` | 已有固定输入等价和推理提速记录；微基准收益不等于整步、手机或棋力同比提升 |

结构分析、切断探针和逐层 Minimax 尚未自动接入当前训练或正式产品。先读对应测试与报告，明确要验证的增益再整合。

跨引擎克隆注意：旧 `saveState()` 是同引擎 mutable 回退用途，不能直接当完整跨引擎克隆。当前隔离修复使用 `_captureReplayState()` / `_restoreReplayState()` 并核对序列化身份；未来仍需按目标引擎的实际合同选择。

### 4.4 计算、恢复和试玩入口

原共同计算窗口为北京时间 2026-11-22 14:30 至 2026-11-23 00:30，即 America/New_York 的 11 月 22 日 01:30–11:30；绝对 deadline 为 `1795365000000`。这个窗口已经结束，恢复聊天、换 Claude 或重新打开终端都不会自动获得新的时长。

记录中训练与两组终评均为 `COMPLETE`，不能重启来凑“持续推进”。模型计算在 `2026-11-22T15:47:47.564Z` 前结束；收尾记录称相关监督进程和电源保持已释放。若确实需要新计算，先准备好具体候选、剩余预算和验收，再仅确认新的资源时段，不重复询问既定训练偏好。

恢复定位入口是 `working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000/`，不是新一轮输出目录。保护 checkpoint、已完成对局、失败分母和中断尾部。

最新记录中的匿名本机试玩入口为 `http://127.0.0.1:8918/`；本次交接未重新打开验证，不保证接手时仍在监听。旧 8917 地址不作为已验证可玩入口。保留匿名 A/B 的私密映射，不读取、输出或提前揭盲。新浏览器单步与离线 ready 记录不等于完整真人盲测或 iPhone 验收。

## 5. 建议 Claude 下一轮优先做什么

这里是**接续建议**，不是已经完成的结果。旧提示词中的大范围路线保留，但首轮应收敛为能得到明确结论的闭环。

| 优先级 | 具体工作 | 必须交回的结果 |
| --- | --- | --- |
| P0 | 核对当前源码、模型、数据和实际对局入口；读 NOW、收尾与 v8；确认其他任务写入归属 | 一页基线表，明确哪一份候选和哪一段实际调用链将被改动 |
| P1 | 先查价值学习可拟合性与短终局判别，再做同数据同预算的仅价值头 / 联合训练、学习率或损失权重单变量对照 | 区分实现错误、优化失败、目标噪声和分布不足；能否改善同集误差及实际根动作排序 |
| P2 | 针对连续切断、共同物理切点、稳固连根和持续进攻建立真实棋谱反例；复用现有分析和探针 | 至少一个可重放问题、一个有对照的修复；允许必要牺牲，不机械按墙长加奖励 |
| P3 | 剖析编码、规则转移、前向、搜索、Worker、执行和绘制；优先复用已验证推理优化，补真实 V8→Python 数据预检 | 同输入等价性、同总墙钟有效搜索或自然终局产量、失败率和整步耗时 |
| P4 | 在新独立开局、固定对手、交换先后手下完整对战，再交真人和目标手机 | 可玩的隔离候选、W/D/L 与不确定性、非法/超时/崩溃、真人记录、设备范围 |
| P5 | 通过当前域验收后按既定顺序扩展；同步必要指南、宿主和工程维护 | 逐域能力矩阵和兼容结果，避免一域成功外推全模式 |

执行要点：

- 第一批小样本试验必须回答下一步要不要继续投入，不能只是“又训练一次”。小集合都拟合不好时先定位；拟合好了但新局无收益时再查目标分布与表示。
- `(state, actor, π, z)` 逐项验证：标签视角、自动跳过、PASS、平局、自然终局。超时或截断缺 z 必须保留，不能冒充输赢。
- 数据按整局和开局族划分 train / dev / 最终 holdout。旧终评局已被看过，可用于诊断，针对它们调参后的候选必须用新独立测试。
- 增加防守、全根覆盖或结构特征时，同时检验是否挤占深度、误删必要牺牲、只学会保守筑墙或降低总体胜率。
- 多人需要玩家身份与效用向量，比较对手假设；不要每层机械取负。实际行动者、存活人数与完整轮转分别记录。
- 先保持 2–3 条有区分力的候选，不堆算法。AlphaZero、KataGo、Gumbel、PPO 或 PSRO 都是可检验的手段，论文结论不能直接当成本项目收益。
- 交付周期围绕“真实问题 → 小改动 → 固定对照 → 可玩候选 → 完整对局结论”。没有收益可以回退，但需留下能减少下一轮试错的结论。

## 6. 不可破坏的规则和状态契约

### 6.1 正式计分与视觉分离

常规 `territory-v3` 的正式分数由离散 `area` 决定：己方节点和线覆盖点始终计分，再加不含任何敌方节点或线点的封闭空腔，去重后计数。单线、开放链、多空腔和甜甜圈不能被“必须闭环才算分”的旧解释覆盖；含敌方元素的空腔是整块排除，不能仅减敌方点数。

`displayArea`、多边形、填色、几何投影与 AI 估值不代替正式比分、赢家和终局。闭合曲面使用其独立拓扑计分契约，不能直接套用平面边界泛洪。

本次查到较新 `GameController.js` 新局默认 v3。裸引擎、旧存档、房间和复盘仍需按实际版本核对；不能靠重放时套用当前默认值来“升级”旧规则。拓扑的 `simple-rays-v6` 是移动策略版本，不能与领土版本或规则 family 混为一谈。

### 6.2 完整状态

至少保留：棋盘形状、尺寸、规范拓扑定义 / 接缝 / 定义哈希、初始起点和永久根集、显式逻辑边及路径、行动顺序、实际行动者、历史哈希 / Superko、PASS、认输、终局和所有相关规则版本。动态根还需其配额、阶段和动作状态。

断联按能否经完好逻辑连接到己方有效根判定，不按画面相邻或旧固定角点。不同历史的同盘面不等价；缓存、搜索、克隆、保存、导入和重连不能只复制占点。

同一格点可能切断多条逻辑路径，图上两条不同边不一定提供独立安全性。区分当前无合法切点、有界搜索未发现破解、在明确前提下的永久稳定证明。证书不成立不等于一定可吃，证书成立也不等于战略最优。

### 6.3 异步、恢复、悔棋和联机

- Worker 结果必须绑定 request ID、引擎身份、position revision、规则版本和 actor。重开、悔棋、重连、设置变化后拒绝旧结果，执行前再验合法性。
- 在截止前保留合法候选，明确完整搜索、部分结果和降级来源。同步运算阻塞事件循环时，同一循环上的计时器不能提供硬中断保证；搜索失败不能默认 PASS。
- 棋谱先在隔离引擎校验，再替换当前局面；分析和导入失败也要恢复当前对局。正常保存、公开棋谱、Worker 快照遵守各自格式。
- 本地悔棋保留“撤回自己上一手及其后回应”的语义、次数、计时与提示额度约定；联机按真实协商协议处理同意、拒绝、掉线和过期确认，不能混用。
- 房间随机起点只生成一次并权威同步；加入和重连不能各自重抽。旧 WebSocket 与共享房间协议都需沿真实入口检查，创建房间成功不代表完整联机闭环。
- 最近修复涉及落子事务回滚、保存失败反馈、旧回调隔离、复盘 checkpoint、拓扑多路径和旧棋谱适配。参考反馈修复报告，避免回退这些能力。

## 7. 训练、评估和长期运行的边界

### 7.1 两类数据协议必须分开

**默认产品教师合同**见当前用户提供的 AGENTS.md：新产品标签来自 `DefensiveTrainingTeacher.js`，经过 `web/tools/defensive-training-data-v1.mjs` 生成和 `web/tools/train-defensive-policy-v1.mjs` 消费。要求实际完成 Minimax 深度至少 3，且满足至少两轮实际对手行动，当前门槛 `max(3, 2 × 存活席位数)`；全合法根包含 PASS，根值精确，预算不足不出标签。所谓精确值是声明的有限深度、叶估值和对手假设下的值，不是整个游戏的真实最优值。

**历史隔离终局自对弈路线**也已存在：较新工作树的 AGENTS.md 记录了 2026-11-18 针对高水平 AI 任务的 owner-approved exception，允许独立版本的原生终局价值学习和近似搜索自对弈；协议入口是 `working/task/high-level-ai-20261117/TRAINING-PROTOCOL-v3-TERMINAL-SELFPLAY-DRAFT.md`。不能因为文件名带 DRAFT 就否认已经发生的用户选择，也不能把近似访问数、自然终局结果称为 v1 精确教师标签。

本次用户提供的仓库协议未包含该例外。本次只交接，不执行训练；接手执行时以最新用户指令及其适用范围处理这项差异，不能静默用旧例外覆盖新要求，或抹去原自对弈路线及其证据。已经确定的方法不机械重问；新计算时段与方法选择分开处理。

冻结旧数据、已接受协议和正式结果保持原样，以新版本增加修订。旧浅标签或 rollout-only 产品路线不能借改名恢复，候选在独立强度和产品准入前保持隔离。

### 7.2 长任务必须可恢复

任何新长期训练或评估启动前，都必须具备并演练：

- 持久 checkpoint，包含实际所需模型、优化器、随机数状态、采样器、已完成单元及配置身份。
- 明确 resume 入口；从最新验证进度继续，不重训已完成模型、不重复已完成棋局。
- 逐单元增量持久化，隔离不完整尾写，保留中断证据和失败分母。
- 独立于当前终端 / Claude 会话的监督；防重复 worker、退出码、进度、暂停和停止机制。
- 有界重试和无进展停止；数据、源码或配置身份不符时停止，不自动改参数继续。
- 固定总 deadline，所有阶段共用；崩溃、休眠、登录恢复和会话重启不延长时限。

已有 supervisor / guardian 工具可以复用，但合成恢复测试不能冒充真实休眠、关机恢复。已经 COMPLETE 的旧任务保持完成状态。停止或收尾只释放本任务的资源，不关闭不相关服务或其他人的运行。

### 7.3 强度验收

冻结候选、源码 / 模型哈希、对手身份、实际预算、开局族、座位交换、主指标和停止条件，再看结果。训练、开发选代、最终评估、事后诊断分开。

报告 W/D/L、自然终局和罚负、非法动作、超时、截断、崩溃及不确定性。对同开局换座和同局多步按相关样本处理；重复同一权重比赛不等于多个独立训练种子。多人同时看名次与克制关系，不只给一个 Elo。

原执行文档提出过“得分率 60%、置信下界超过 50%”的候选验收设想；这不是所有后续任务已冻结的用户硬门槛。按新试验预算与对手强度事先选定标准，不在看到结果后放宽。

实际真人对局与目标手机测试必须由真实运行产生。别把 mock、Node、HTTP 200、资源哈希、浏览器一次落子、独立 agent 审查分别替换成真机、整局棋力或外部同行评审。

## 8. 代码定位地图

以下路径均相对较新整合工作树；路径存在只说明有实现，不证明已被目标入口调用。先追踪“界面选择 → 算法 / 模型 → Worker 或服务 → 搜索 / 回退 → 最终执行”。

| 范围 | 优先入口 |
| --- | --- |
| Web 入口与装配 | `web/web前端/index.html`、`main.js`、`OnlineApp.js` |
| Web 规则与对局编排 | `web/web前端/GameEngine.js`、`GameController.js` |
| 拓扑定义、路径和规则 | `web/web前端/TopologyGameEngine.js`、`BoardPaths.js` |
| 画面、空间与统一视觉 | `web/web前端/Renderer.js`、`BoardView.js`、`TopologySurface3D.js`、`PresentationTokens.js`、`styles.css` |
| 实际 AI 与异步状态 | `web/web前端/AIEngine.js`、`AIWorker.js`、`AIStateProtocol.js`、`LocalAIWorkerFactory.js`、`MultiplayerRuntime.js` |
| 困难档打包 Worker | `web/web前端/MultiplayerHardAIWorker.bundle.mjs` 及 manifest；依赖变化时同步重建并查实际路由 |
| 状态、恢复和复盘 | `web/web前端/LocalGameSession.js`、`LocalUndo.js`、`ReplayCodec.js`、`HintWorkerSession.js`、`TerritoryWorkerSession.js` |
| 共享房 / 旧房同步 | `web/web前端/SharedRoomClient.js`、`NetworkManager.js`、`OnlineRoomSync.js`；后端 `web/web后端/server.py`、`game_router.py` |
| 指南来源与生成 | `web/web前端/GuideContent.js`、`GuideArticleFormat.js`、`GuideImplementation*.js`、`GuideMathChapters.js`、`GuideTopologyChapters.js`、`guide/`；生成器 `web/tools/sync-implementation-guides.mjs` |
| 微信原生宿主 | `wechat/minigame/src/game.js`、`src/app.js`、`src/platform.js`；沿实际 screens / input / help / topology 模块读取 |
| 原生策略价值学习 | `web/tools/native_policy_value_core_v1.py`、`train_native_policy_value_v2.py`、`train-native-policy-value-v2.mjs`、`prepare-native-policy-value-data-v1.mjs` |
| 原生搜索与推理 | `web/tools/native-policy-value-search-v2.mjs`、`native-policy-value-search-evaluator-v1.mjs`、`native-policy-value-trained-inference-v3.mjs` |
| 自对弈与监督 | `web/tools/run-native-selfplay-loop-v4.mjs`、`supervise-ai-experiment-20261122.mjs`、`windows-job-guardian-20261117.ps1`；旧运行源码不要热改 |
| Python / 冻结研究 | `core algorithm/triangular_game.py`、`research/`；入口目录另有未跟踪的 Python 拓扑实现，不默认等于较新工作树内容，产品更新不自动改写研究环境 |

避免继续把全部业务堆进 `OnlineApp.js`。重构的目的应是缩小重复和明确状态契约，删除旧 runtime / bundle 前证明没有旧档、房间、宿主或冻结实验依赖。

## 9. 平台状态：哪些是历史验收，哪些仍待核对

以下按各自**记录日期和候选版本**转述，本次交接没有登录渠道后台、连接服务器或重新构建安装包。

| 范围 | 最近读取到的证据 | 接手时的正确理解 |
| --- | --- | --- |
| Web 几何界面 | 2026-11-14 的 `geometric-space-release-20261114/STATUS.md` 记录官网及配套服务已激活，公网资源和浏览器闭环通过 | 当时的上线结果；不证明 11 月 23 日线上和最新 AI 分支相同 |
| 微信小游戏 | 同记录确认 0.14.4 官方 SDK 上传成功、同候选官方预览生成 | 同号历史包不止一份，要绑定时间、说明与候选 SHA |
| 微信体验 / 真机 / 审核 / 公开 | 状态文档仍列体验版待配置结果、真机 / 云测待验、提审未提交、公开未执行；后来用户回复“已提交”但未指明阶段 | 最新真实状态未核实，不能从那句话推断已经公开发布 |
| Windows / itch.io | 2026-11-01 整合交付记录有 Windows portable 与 HTML5 包，以及限定本机验证 | 不是最新几何界面和 AI 已同步的证明，也不是商店发布证明 |
| Android | 同期记录为 debug APK，真机与覆盖升级未验 | 不当正式发行包 |
| HarmonyOS | 同期记录为未签名 HAP，用户当时接受签名接续材料 | 无签名和设备证据不能称已安装上线 |
| iOS / macOS | 旧整合快照后，`completion-20261101` 已新增 iOS Swift 原生桥和 JS 接线；macOS 保留源码 / 资源接续 | iOS 静态与模拟检查不替代 Swift 编译、XCTest、真机和 IPA；macOS 构建、签名、公证仍按实际证据 |
| 最新 AI | 11 月 23 日收尾记录明确未准入、未发布 | 线上旧模型不能因为本地训练结束就被称为最新模型 |

发布时逐项说明：源码整合、构建、实际设备、服务激活、上传、体验版、审核、公开和用户实际下载 / 游玩。不用其中一个阶段代表全部。

## 10. 启动、验证和交付方式

### 10.1 本地服务

先复用合适的 Python / Node 环境，检查端口是否已被占用，不停止旧试玩服务。Web 的 `web/package.json` 当前只声明 module，没有通用 `npm run build` 脚本。

从所选仓库根目录可参考：

```powershell
python -m pip install -r 'web/web后端/requirements.txt'
python -m uvicorn server:app --app-dir 'web/web后端' --host 127.0.0.1 --port 8000
```

先检查当前配置、数据库和输出位置；隔离测试不要写入真实用户数据。需要离线试玩时复用已有离线构建和版本清单流程，重新生成独立版本，不能只把有 CDN 依赖的页面称为离线可用。

### 10.2 按改动选已有检查

下列是定位与执行参考，**本次编写交接文档没有运行这些游戏测试**。执行前阅读脚本输入、耗时和副作用；已有相关检查通过后，不为凑数量反复全量跑。

| 改动 | 检查入口，相对所选仓库根 |
| --- | --- |
| v3 规则、完整状态、棋谱 | `web/web前端/tests/verify-territory-v3.mjs`、`verify-replay-codec.mjs` |
| 本地悔棋、联机恢复 | `web/web前端/tests/verify-local-undo.mjs`、`verify-online-recovery.mjs`；对应后端测试及实际双客户端 |
| AI 异步与完整结果 | `web/web前端/tests/verify-ai-control-flow.mjs`、`verify-ai-result-contract-20261117.mjs` |
| 防守教师 | `web/web前端/tests/verify-defensive-training-v1.mjs`；只证明其有界检查范围 |
| 新结构与逐层搜索 | `web/web前端/tests/verify-native-root-structure-analysis-v1.mjs`、`verify-native-cut-response-probe-v1.mjs`、`verify-native-anytime-minimax-v1.mjs` |
| 指南 | `node web/tools/sync-implementation-guides.mjs --check`；`web/web前端/tests/verify-guide-content.mjs`、`verify-guide-reading.mjs`、`verify-guide-asset-fallback.mjs` |
| 拓扑连线 / 空间显示 | `web/web前端/tests/verify-topology-autoconnect-v6.mjs`、`verify-topology-controller-render-v1.mjs`、`verify-topology-surface-visual-v1.mjs` |
| 微信产物 | 在 `wechat/minigame` 核对 scripts 后按需 `npm run build`、`npm test`、`npm run release:prepare`、`npm run release:verify` |

指南正文改动需先运行生成器，再检查生成结果。规则、渲染、手机输入或联机改动需走实际用户路径：开局 → 完整对局 → 结算 → 复盘 / 导出 → 恢复。双语和窄屏同时检查。微信 Node 测试不等于微信运行环境或真机验收。

历史用户在 UI / 发布任务中明确要求不要接管桌面使用 Computer Using，相关提示词指定命令行、官方 API / CLI 和隔离浏览器验证。后续优先沿这些方式，不将旧许可或后台登录状态当成持续可用的权限。

### 10.3 服务器和外部操作

授权范围内的服务器工作使用现有密码免交互 SSH：

```powershell
ssh -o BatchMode=yes -o ConnectTimeout=15 lifeline-cloud "echo LIFELINE_PASSWORDLESS_OK"
```

连接失败先查本地配置与连通性，保持 host-key 校验，不要求用户反复提供密码，不把凭据或私钥写入聊天、仓库、日志和报告。具体别名、目标和本机配置位置见适用 AGENTS.md。

本次请求仅编写交接文档，未授权新的 push、部署、微信上传、服务重启、付费算力或上架。未来用户已明确授权的步骤直接做；未授权的必要外部操作，先完成可审阅候选、验证与回滚准备，再说明具体动作和需要的决定。不要把普通本地修复也变成逐步审批。

### 10.4 每轮交付的最小清单

1. 一句话结果：具体行为改善了什么，棋力有没有达到本轮标准。
2. 可玩的入口或明确产物，注明版本、规则、棋盘、设备与适用范围。
3. 改动文件和小提交，以及必要的复现步骤。
4. 同条件对照、真实耗时与失败数；没有测的项目明确留空或写未验。
5. 剩余阻塞、最值得继续的一步及必要资源决定。

提交源码、测试、配置、文档和紧凑证据；原始轨迹、模型权重、日志、数据库、环境文件、SDK 和大包留本地。推送前审阅暂存差量、凭据和异常大文件，运行相关检查；不 force-push。

## 11. 资料阅读顺序与证据入口

除明确标注外，下列路径均以
`C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game/`
为根。这是本机路径；给网页 Claude 上传本文不会让它自动取得本地文件访问能力。Claude Code 可在本机按路径读取，其他环境需按当前子任务提供必要文件。

### 第一组：全项目接手先读

1. 本交接第一章和配套 `PROJECT_CONTENTS_2026-11-23.md`：玩法、产品 / AI / 科研关系、根目录与所有内容类别。
2. 所选工作树的 `README.md`、`AGENTS.md` 和 `web/web前端/guide/rule/essential rule.md`，对照用户当前仓库协议。
3. 按任务阅读 `working/docs/product/LIFELINE_LAB_PLAN.md`、`research/iclr2027/D1_research_contract.md`、研究环境合同和 `working/platform-hosts/README.md`，区分旧计划与实际实现。
4. 继续最近 AI 任务时读 `working/task/high-level-ai-20261117/NOW.md`。
5. `working/docs/verification/high-level-ai-20261117/RUN-CLOSEOUT-20261122.md` 与 `.json`。
6. `working/task/high-level-ai-20261117/C-NEXT-EXECUTION-PROMPT-v8-20261122.md`。前部仍保留旧窗口中的收尾安排，已被后部实际收尾和 NOW 覆盖；不要重新执行已完成 P0。
7. `working/task/high-level-ai-20261117/CURRENT-PROBLEMS.md`、`EXECUTION-PROMPT.md`。这两份是持续任务资料，具体完成度以最新收尾为准。

### 第二组：需要核对某个 AI 结论时

均在 `working/docs/verification/high-level-ai-20261117/`：

- `FINAL-TRANSFER-v3-INDEPENDENT-20261122.json`：32 局冻结评估。
- `PARENT-D0-SUPPLEMENT-INDEPENDENT-20261122.json`：父模型补充对照。
- `G2-VALUE-HORIZON-DIAGNOSTIC-20261122.json`：价值学习分层诊断。
- `ANYTIME-MINIMAX-KNOWN-STATES-20261122.json`：已知局面的逐层搜索检查。
- `NATIVE-STRUCTURE-FEEDBACK-20261122.json`：结构与合法回复探针。
- `NATIVE-EXPLORATION-G2-20261122.json`：探索采样统计。
- `COMPUTE-AND-MAINTENANCE-NEXT-20261122.md`：计算成本与维护接续。
- `PROMPTS.md`、`prompt-inventory.json`：此前提示词清点，包含来源性质与覆盖局限，不是全历史已读证明。

### 第三组：产品、视觉和平台

- `working/task/geometric-ui-20261114/EXECUTION-PROMPT.md`：完整几何空间 UI 选择与双端要求。
- `working/docs/verification/geometric-space-release-20261114/STATUS.md`：11 月 14 日 Web / 微信阶段收据。
- `working/task/topology-reading-20261113/EXECUTION-PROMPT.md`：拓扑自动连线、均匀领土、阅读和致谢。
- `working/task/player-feedback-20261112/README.md` 和 `working/docs/verification/player-feedback-20261112/DELIVERY.md`：十项玩家反馈、修复和未验范围。
- `working/task/alignment-20261031/DELIVERY.md`、`EXECUTION-PROMPT.md`：跨工作树整合、宿主和历史来源。
- `working/docs/maintenance/alignment-20261031/PLATFORM-DELIVERY.md`、`GITHUB-INTEGRATION.md`：历史安装候选与 Git 整合。
- `working/docs/product/LIFELINE_REPLAY_SPEC.md`、`LIFELINE_TUTORIAL_SPEC.md`、`LIFELINE_AI_COMPATIBILITY.md`、`LIFELINE_RELEASE_GATE.md`：按实际改动读取，注意旧版本适用范围。
- `working/skills/lifeline-dev/references/user-intent.md`：历次要求摘要；更早约定不能覆盖用户后来的明确选择。

之前 Git / PR 清点有约 760 commits、122 refs 和一个可获取 PR 的历史快照，仍有“完整可取历史与架构维护”的欠项。不能称本次交接完整审查了全部历史。首版核对了相关用户消息、AI 原提示词、几何 UI 原提示词、项目资料、目录与源码入口，并验证六份收尾证据的哈希；聊天接口另有超大历史页无法返回的范围。本次扩展增加了整个入口文件夹的物理元数据清点、玩法与架构解释、平台 / 研究 / 论文 / 文档 / 产物说明；全量路径清点不等于逐文件语义审计，也没有逐个重验历史实验或发布状态。

## 12. 可直接粘贴给 Claude 的启动提示词

下面这段用于用户正式启动后续开发时发送；具体新增计算时段仍由用户当次指定。

> 你接手整个 LIFELINE / 生命线策略棋项目，继续把它做成真正好玩、AI 能与真人有效对战、可以复盘并探索规则与 AI 的产品。请先完整阅读《CLAUDE_HANDOFF_2026-11-23.md》（含附录 A 的全目录说明），理解原创玩法、产品 / AI / 冻结科研三部分的目标与关系，以及这个文件夹里所有目录的用途。需要快速定位时可使用同源的独立目录索引。再读适用 AGENTS.md、相关产品 / 研究 / 平台入口，以及较新工作树里的 NOW.md、RUN-CLOSEOUT-20261122 和 C-NEXT-EXECUTION-PROMPT-v8-20261122，沿实际源码确认状态。
>
> 我的入口目录是 `C:/coding/py/line game`，但较新的产品和 AI 工程目前在 `C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game`。先核对分支、HEAD、未提交内容和其他任务的文件归属。保护原目录、所有旧存档、实验和平台能力，不要覆盖或清空。
>
> 最近的核心问题是：AI 先后手都被我击败，容易连续被切断，不会主动构造稳固连接并持续进攻，虽然有一定提升。上一轮 800 次更新不代表棋力达标，新候选对父模型和 M3 都只有 3 胜 5 负。请给我实际改进和可玩的结果，不要继续用训练进度、测试数量或长报告替代棋力。
>
> 首阶段继续双人三角边长 11；手机离线优先，电脑可以更强，每步从触发到上屏最多 10 秒。先查弱价值学习、近终局判别和连续切断的具体反例，复用现有结构分析、合法回复探针、逐层 Minimax 和推理优化。每次只改变少量主要因素，做同规则、同模型来源、同总预算的对照，再用新独立开局、固定强对手、交换先后手和真人检验。当前 gamma 已为 1，不要把“调折现”当作查明的根因；也不要仅按长墙长度加奖励而损害争胜或必要牺牲。
>
> 保留完整历史、逻辑边、根、行动者、PASS、规则版本与旧棋谱兼容。保留已选定的几何制图风格、二维 / 三维一致性、中英文指南和微信原生小游戏能力；同步时按真实功能来源整合，不用旧包覆盖新功能。
>
> 合理的本地工程选择自行决定，已经明确的方法和偏好不要重复询问。先完成能够独立推进的诊断、代码和有界工程验证；旧计算窗口已结束，不恢复已 COMPLETE 的运行。确需新模型计算时，先把具体方案、候选、验收和总时长准备好，只向我确认尚未给出的新资源时段。新长任务必须先通过检查点、恢复、防重复和停止演练。推送、部署、上传和发布按我当次授权执行。
>
> 若本次环境和我的要求允许多 agent，按数据 / 价值、搜索 / 性能、产品 / 设备及独立审查分工，明确唯一写入者和接口。原 Codex 提示词中的 Sol / Terra / Luna 是历史工具配置，不要求 Claude 冒称这些模型；不支持的能力如实说明。不要让并行实验抢占资源，导致对手变弱或计时失真。
>
> 先简短说明你理解的游戏玩法、产品架构、科研目标、目录与工作树关系，再给出现状判断和最值得做的改进切口，然后持续完成当前授权范围内的实现、验证和可玩交付。最后明确回答：本轮改善了什么，AI 是否实际更强，哪些问题仍没解决，我到哪里玩，哪些设备和模式尚未验收。

<!-- FULL_PROJECT_APPENDIX_START -->

## 附录 A：全目录、全部内容类别与文件清点

以下完整收录独立目录索引的用法、逐层说明与自动清点表。扫描包含隐藏和 Git 忽略项，只读文件元数据；目录链接记录目标而不递归展开。这个附录与正文一起构成本次全项目交接，文件级 CSV 在本地附件路径中。

### A.1. 如何使用这份交接

1. 先读主文档第一章，理解“连接策略游戏 + 可玩产品 / AI + 冻结研究”的整体关系。
2. 查本索引第 2–8 节，找到当前工作属于哪一部分。
3. 精确文件名使用本地逐文件清单；源码理解从该模块入口和 README 开始，再沿调用链展开。
4. 修改前识别实际物理路径与 Git 工作树，不能在链接入口和目标路径各做一遍，也不能混用原目录和较新整合工作树。
5. 需要提交、发行或科研结论时，回到对应版本的协议、manifest 和收据；本索引不重新认证历史结果。

本地完整清单位置：

- [逐文件 CSV](../../local_artifacts/claude-handoff-20261123/full-file-inventory.csv)：每个物理文件、目录、链接一行，适合按路径前缀、文件名或类别检索。
- [全部目录统计 JSON](../../local_artifacts/claude-handoff-20261123/directory-inventory.json)：每个目录的直接及递归文件数、逻辑字节数、目录数和链接数。
- [扫描摘要 JSON](../../local_artifacts/claude-handoff-20261123/inventory-summary.json)：总数、时间、链接目标、嵌套 checkout、错误和自生成输出排除范围。
- [紧凑清点收据](PROJECT_INVENTORY_RECEIPT_2026-11-23.json)：进入版本控制的扫描口径、汇总与完整清单哈希。

这些大清单保存在本机产物目录，仓库中保留本说明和紧凑收据。把交接迁移到另一台电脑时，应同时提供必要清单与相应源码；仅有本文并不等于已经搬走模型、依赖和本地实验。

### A.2. 根目录全部入口

以下覆盖本次观察到的所有根级目录、链接和文件，包含资源管理器中隐藏的条目。

| 入口 | 类型与作用 | 接手时的判断 |
| --- | --- | --- |
| `web/` | 浏览器产品、Python 服务、AI / 发布工具、前后端测试、备案资料 | 核心产品工程入口；主目录与较新整合树版本不同 |
| `core algorithm/` | Python / Pygame 早期规则、桌面示例、Minimax、后来加入的拓扑及回归 | 保留来源与独立实现，不默认等于当前 Web / 研究规则 |
| `research/` | 隐藏的真实研究目录，包含 LIFELINE-RL 与论文 / 实验 | 冻结环境和科学证据，产品修复不能直接改写 |
| `wechat/` | 平台说明及 `project/` 链接 | 本入口本身不含较新整合树全部小游戏源码 |
| `mobile/` | iOS、Android、HarmonyOS 入口与本地资料 | 多个入口可能指向同一移动工程，避免重复改动 |
| `platform/` | Steam / Electron、itch.io、TapTap 渠道入口 | 宿主源码、构建和商店发行各是不同阶段 |
| `working/` | 规范文档、任务、技能、受控宿主、iOS、工具、输出和临时资料 | 文档与接手工作的主要导航入口 |
| `local_artifacts/` | 隐藏的真实本地产物树，含旧工作树、实验、模型、候选、验证和安装依赖 | 大量文件不是当前运行代码；按来源与协议选择，不能全量上传或清空 |
| `line-game-ai-search-publish-20260910/` | 隐藏的历史 AI 发布工作资料实体 | 通过 `working/archives/ai-search-publish` 也可到达；不是自动可删缓存 |
| `499d14367b62b8c19f7a6bd77d135358/` | 本次观察为空目录 | 成因未核实，记录存在，不猜测用途或擅删 |
| `bab2966dcd12528dad6e7ee341797cdf/` | 本次观察为空目录 | 同上 |
| `.git/` | 本仓库 Git 对象、索引、引用、日志及工作树管理信息 | 内部元数据；不要当游戏资源或手工改对象文件 |
| `docs` | 指向 `working/docs` 的兼容链接 | 正文和新资料写规范路径 |
| `tasks` | 指向 `working/task` 的兼容链接 | 同一份任务资料，不是另一套任务 |
| `tmp` | 指向 `working/tmp` 的兼容链接 | 含实验和独立工作副本，需逐项确认归属 |
| `output` | 指向 `working/output` 的兼容链接 | PDF 等输出，不是源码真源 |
| `softcopyright` | 指向 `working/softcopyright` 的兼容链接 | 软著申请草案，不等于已获证 |
| `README.md` | 玩家 / 开发者入口、启动、规则和版本差异提示 | 先读，但历史段落要用新源码和收据校正 |
| `AGENTS.md` | 仓库工作协议、SSH、Git、产物、教师与恢复要求 | 按用户当次指令与适用范围执行 |
| `.gitignore` | 本地模型、数据库、实验轨迹、密钥目录、缓存等的 Git 排除规则 | 被忽略不等于无价值或可删除 |
| `.gitattributes` | Git 文件字节 / 文本处理约定 | 哈希绑定源码与产物对换行敏感，遵守现有策略 |
| `pytest.ini` | Python 测试配置 | 缓存等行为以实际配置为准 |

### A.3. Web 产品与服务逐层说明

#### 3.1 `web/web前端/`

该目录根部是模块化 JavaScript 前端。不要仅按文件名把它理解成一页棋盘：界面、规则、AI、网络、存储、复盘、教学和空间显示在此协作。

| 文件族 / 子目录 | 内容与用途 | 读代码的起点 |
| --- | --- | --- |
| 页面与启动 | HTML 入口、Vue 装配、全局样式、启动错误与资源加载 | `index.html`、`main.js`、`styles.css` |
| 应用与设置 | 模式、房间、棋手配置、读秒与提示、双语、弹窗和页面状态 | `OnlineApp*`、`LocalPlayerSetup`、`LocalAIModes` |
| 普通规则 | 节点、线、显式边、攻击、断联、历史、计分、PASS、终局 | `GameEngine.js`、棋盘 / 起点 / 根相关模块 |
| 拓扑与编辑器 | 规范棋盘、接缝、路径、方向、极点、地图编辑、随机生成与版本兼容 | `Topology*`、`Board*`；先查实际导入闭包 |
| 控制与渲染 | 输入到行动事务、Canvas、命中、二维 / 三维、领土和最近行动 | `GameController.js`、`Renderer.js`、空间视图模块 |
| AI 搜索与档位 | Minimax、多人、六边形、神经搜索、模型策略、PASS 和防守模块 | `AIEngine`、`AIWorker`、`Multiplayer*`、`Hex*`、`ThreePlayer*`、`ResearchAI`、`ModelFreeAI` |
| Worker 协议 | 完整搜索状态、请求归属、取消、超时、提示和领土分工 | `AIStateProtocol`、WorkerFactory、各类 WorkerSession / Pool |
| 保存和复盘 | 本地状态、有限悔棋、严格棋谱校验、检查点和时间轴 | `LocalGameSession`、`LocalUndo`、`ReplayCodec` |
| 联机与贡献 | 旧网络房间、共享服务、重连、棋谱贡献和用户同意 | `NetworkManager`、`OnlineRoomSync`、`SharedRoomClient`、`TrainingContribution`；具体模块以工作树为准 |
| 教学和指南 | 真实规则教学、中英内容、数学 / 算法 / AI / 拓扑章节、文章解析和阅读 | `TutorialRunner`、`Guide*`、`guide/` |
| `assets/research-ai/` | 浏览器模型 manifest、二进制 `.f32`、训练收据与策略参数 | 先读 manifest 的规则 / 动作 / 尺寸 / SHA，再加载匹配资源 |
| `guide/rule/` | 简版、数学版与战争 / 策略类规则文档 | 规则文字随产品版本校验，不自动作为研究环境规范 |
| `guide/interesting/` | Theory / Code 等长篇技术解释及中英文生成文章 | 从唯一生成源维护，不只改生成结果 |
| `guide/guide-images/` | 规则示例图 | 按实际规则复核图中示例及显示路径 |
| `guide/Thanks*` | 致谢与贡献内容 | 保留署名、顺序、贡献、许可与链接 |
| `tests/` | 规则、状态、AI、网络、教学、指南、渲染、拓扑与回放回归 | 按改动找对应反例，不用测试数代替实际体验 |

模型目录包含旧研究 CNN / GNN、DQN / PPO / SAC / GAIL / GAN 等浏览器资产，以及 `transfer-v1`、`multiplayer-v1`、三人和六边形策略。它们来自不同规则、协议和适用域；目录中存在不意味着全部正在菜单中使用，也不证明已完成当前产品准入。

#### 3.2 `web/web后端/`

主目录当前有 `server.py`、`game_router.py`、`database.py`、`models.py`、`board_validation.py`、`online_bots.py`、`training_contributions.py`、`contribution_asgi.py`、敏感词过滤文件与依赖清单。账号 / JWT、房间、动作和恢复属于服务职责；独立 collector 使棋谱收件与主游戏服务可以分开部署。

较新整合树另有 `wechat_online.py`、`wechat_ladder.py`、`wechat_ladder_v1.py`、`wechat_glicko2.py` 等共享服务与天梯实现。排位 AI 在服务器执行并验证结果，配置和源码身份会参与对手身份；普通离线练习不能自行伪装为排位结果。

主目录还保存恢复版或测试数据库及 journal。它们是本地状态，不能纳入普通 Git 提交或公开交接正文，也不能因文件名含 test 就直接覆盖。服务启动前查实际配置、数据文件和端口。

#### 3.3 `web/tools/`、`web/tests/` 与 `web/start/`

- `tools/` 是产品工程工具集合：造数、训练、arena、模型导出、Worker 打包、数据验证、恢复监督、网页候选组装、发布和资源核验等。工具名带 run / deploy / supervise 时先读参数与副作用。
- `tools/configs/` 固定各轮训练、对手池、采样、搜索和预算配置。很多是历史或草稿，不能随意拿日期最新的配置启动长任务。
- `tools/experiments/` 保存搜索、启发式、Worker、几何和推理候选及 manifest。隔离候选与生产依赖分开，采用前要验证真实入口和强度。
- `tools/tests/` 是工程工具本身的检查；`web/tests/` 是 Python 服务、房间、设置、贡献、拓扑与协议测试。
- `start/` 中有 PowerShell / BAT 启动入口；`web/README.md` 提供最短启动与模型资源说明，但其较早双人 / 三人表述不能代替新人数范围。
- `web/备案/` 包含站点 / 备案相关材料，部分子目录存放 TLS 证书束与私钥。索引只列元数据，私钥内容不读取、不复制、不提交。

### A.4. Python 原型与规则实现

`core algorithm/` 保存游戏由早期实现发展而来的来源，也保留后续 Python 修复和跨语言测试。

- `triangular_game.py`：Pygame 原型、规则和显示。当前文件已有领土、起点与拓扑相关演进，仍需对照其自身合同。
- `algorithm-requirements.md`：明确限定 Python / Pygame legacy lineage 的算法说明；包含逻辑图 / 物理占点分离、攻击清理和领土算法。它不是当前全部 Web 规则的统一规范。
- `board_topology.py`：本入口目录存在的 Python 拓扑实现，上一版较新整合工作树未见同名文件；移植前核对归属。
- 根部 `test_*.py`：拓扑、跨语言合同、起点保护、最近落子和领土显示等检查。
- `AI/ai_engine.py`：Minimax、Alpha-Beta、排序和启发式；`ai_game.py` 管理 AI 回合与候选，`main_ai.py` 启动示例，`test_ai_headless.py` 做无窗口检查。
- `AI/README.md`、`AI_CODING_SUMMARY.md`、`minimax_ai_plan.md`：启动、历史实现与原计划。旧深度和候选截断不是最新教师合同。
- `research` 是指向根 `research/` 的链接；`__pycache__` 是 Python 缓存。

### A.5. 研究、论文与科学证据逐层说明

#### 5.1 `research/iclr2027/` 中的代码

| 路径 | 职责 |
| --- | --- |
| `lifeline_rl/core.py` | 无界面的冻结规则实现与完整状态 |
| `lifeline_rl/env.py`、`encoding.py` | 环境包装、行动 / reward / observation 合同与编码 |
| `lifeline_rl/arena.py`、`agents/` | 搜索和基线 agent、对局执行与比较 |
| `lifeline_rl/alphazero/` | network、PUCT、自对弈、replay、trainer、evaluation、学习健康和 checkpoint |
| `lifeline_rl/model_free/` | DQN、PPO、SAC 等研究实现；不凭名称推定与最新产品契约一致 |
| `lifeline_rl_autodl/` | 独立版本的批量网络 / PUCT、多 actor 和训练器，源身份与旧冻结训练不同 |
| `scripts/` | 规则差分、穷举、反例搜索、消融、训练 / 评估、聚合、验证和导出 |
| `tests/` | 环境、历史、表示、求解、训练、恢复和协议等检查 |
| `configs/` | 各轮实验矩阵、配对开局、模型参数和 manifest |
| `experiments/size_transfer_v1/` | 从既有小尺寸模型向 5–15 的迁移、从零训练、课程与零样本对照方案及接续记录 |
| `autodl/` | 作业 / 策略配置、ops、运行覆盖和恢复资料；旧计费上限不是当前资源授权 |
| `pyproject.toml` | `lifeline-rl` Python 包；基础规则无额外运行依赖，神经训练通过可选 PyTorch 依赖 |

#### 5.2 协议、证据与结果

- 根 `D1_...` 至 D20 相关文档不是按日期命名的普通教程，而是研究阶段、合同、门槛、结果和后续修订。先找到目标实验的协议、manifest、source identity，再查同身份的结果。
- `ENVIRONMENT.md`、`BASELINES.md`：状态、动作、奖励、观察、搜索与比较接口。
- `state_aliasing/`：可达状态配对、自然 Superko witness 和搜索报告；同占点、同 mask-free 表示、同完整观察是不同命题。
- `results/formal/`：正式协议的 task bundle、执行台账、聚合表与对应本地产物。只有满足该协议验证条件的结果才能称相应正式结论。
- `results/validation/`：验证器输出、来源绑定、校验和审计。历史 PASS 绑定其输入和版本，不自动覆盖新状态。
- `results/smoke/` 与 `results/pilot/`：流程 / 小规模实验输出，不能混入正式统计。
- `reviews/`：内部审阅、反方检查、逐 seed / 轨迹审计等；独立程序或 agent 检查不等于外部同行评审。
- `requirements-*.lock.txt`、环境收据：冻结软件身份，不能据此保证新机器已成功安装或完整复现实验。

科研接手必读 `D1_research_contract.md`、`ENVIRONMENT.md`、目标阶段协议、`results/README.md`、对应 `CLAIM_EVIDENCE_LIMITATION` 和最新补充台账。保留 negative / inconclusive / fail-closed 结果，未验证的 D20 或泛化数据不补进论文。

#### 5.3 论文与补充材料

- `paper/main.tex`、`references.bib`、`figures/` 与样式文件：ICLR 格式论文来源；PDF、QA 和审查由准确哈希绑定，编译成功不等于可投稿。
- `paper/CLAIM_EVIDENCE_LIMITATION_V*.md`：各代主张与证据边界，旧版本保留。已看到 v6 和后续 post-D20 收尾计划；不能停留在 README 指向的旧 v3。
- `paper/aaai2027/`：AAAI 方向的内容重构稿。其 README 将重点转向可审计规则—状态 benchmark 与诊断协议，并明确当时尚非正式 AAAI 模板投稿成品。
- `submission_checks/`：匿名性、PDF、来源、审阅与提交门槛资料；其存在不是已提交的证明。
- `supplement/`、`supplement_tools/`：补充材料变更说明、白名单构建与验证工具；候选包、作者批准和正式提交分开。
- `paper/local_artifacts/`、`paper/tmp/`、研究根下 `tmp*`、日志和检查点：本地输出、审查或测试执行树。逐项按来源识别，不批量覆盖或清除。

### A.6. 平台工程、宿主和发行入口

| 入口 | 它是什么 | 与共同工程的关系 |
| --- | --- | --- |
| `wechat/project/` | 链接至独立 `wechat-minigame` 工作树的微信目录 | 包含原生小游戏、tools、CI 和发布资料；较新整合树也有直接的 `wechat/minigame/`，不能误认同源同版本 |
| `mobile/android/project/` | Android / Capacitor 移动工程入口 | 与 Harmony 入口可能共享同一实体，需要保留 native bridges |
| `mobile/harmonyos/project/` | HarmonyOS 移动工程入口 | 签名、构建、设备和 Android 分别验收 |
| `mobile/ios/` | iOS 工程说明及可能可用的 project 导航 | 可选旧链接目标可能不可用；较新 iOS 接续以 `working/ios/` 为重点 |
| `platform/steam/project/` | Steam / Electron 桌面工作树入口 | 通用 Windows / macOS 宿主与 Steam 发行层分开 |
| `platform/taptap/project/` | TapTap Android 渠道工作树入口 | 登录、防沉迷、更新、包名、签名和渠道资格是专门任务 |
| `platform/itch/project/` | itch.io HTML5 / 发行工程入口 | 保留 iframe、离线资源、Worker、存档与下载行为 |
| `working/platform-hosts/desktop/` | 受控桌面宿主源码快照与 manifest | 可审阅的重建输入，不依赖假定外部工作树永远可获取 |
| `working/platform-hosts/itch/` | 受控 itch 宿主源码快照 | 与共同 Web 和必要差量组合构建 |
| `working/platform-hosts/mobile/` | 受控 Android / Harmony 宿主快照 | 维护原生存档、凭据、触觉、文件、生命周期和教程；完整重建还需共同层与外部资源 |
| `working/ios/alignment-20261031/` | 原 iOS 工程快照 | 冻结保留；不能覆盖后续新桥 |
| 较新树 `working/ios/native-v1/`、`web-native-v1/` | Swift 原生桥、Xcode / SwiftPM 和 JS 接线 | 已有源与部分静态 / 模拟验证；Mac 编译、XCTest、设备和签名仍需实际证据 |

宿主和共同前端组装工具在 `working/tools/prepare-aligned-*`、`build-aligned-*`、`platform_host_snapshot.py` 等。完整来源、补丁顺序、哈希和外部资源见 `working/docs/maintenance/` 下的 REBUILD、PLATFORM-DELIVERY、MOBILE-BUILD、IOS 等记录。不要将 `HOST-SNAPSHOT.json` 指定的冻结集合当普通目录任意加减文件。

### A.7. `working/` 的全部类别

#### 7.1 文档与任务

| 路径 | 用途 |
| --- | --- |
| `docs/product/` | Lab 定位、路线台账、教学、棋谱、AI 兼容、研究展品和发布门槛；较新树另有天梯规范 |
| `docs/web/` | Web 架构与工程说明；旧 v2 / 双三人叙述需核对新源码 |
| `docs/plans/` | 拓扑、多起点、终极 AI 等阶段性设计；计划不是完成状态 |
| `docs/platforms/` | Android / Harmony、iOS、Steam、微信等平台迁移与发行规划 |
| `docs/releases/` | 日期化发布记录；按具体候选和阶段理解 |
| `docs/verification/` | AI、多人 / 六边形、领土、性能、教学、联机、拓扑、平台与训练恢复等验证证据 |
| `docs/maintenance/` | 整合、目录治理、Git 历史、受控宿主、构建与安装交付材料 |
| `docs/archive/course-demo/` | 早期课程项目、演示与讲稿资料 |
| `docs/archive/engineering/`、`archive/web/` | 原架构、迁移文档和历史提示词；保留来源，不作为最新规范 |
| `docs/assets/` | 文档图像等静态素材 |
| `docs/handoff/` | 本次全项目交接、目录索引和紧凑清点收据 |
| `docs/` 根部专文 | 棋盘形状、起点、三人 AI 多代、全 AI 后训练、移动发行等专题文档 |
| `task/` | 每项任务的需求、计划、执行提示词、状态和交付；和 verification 的实际证据配合使用 |

原入口目录的任务包括 `alignment-20261031`、`board-topology-20261026`、`multi-start`、`wechat-topology-fix-20261030`，以及渠道 `plan.md` / `todo.md`。较新整合树还包含 `completion-20261101`、`publication-20261101`、`player-feedback-20261112`、`topology-reading-20261113`、`geometric-ui-20261114`、`ai-root-cause-20261117`、`ai-reliability-20261117`、`high-level-ai-20261117` 和微信棋盘流程任务。最新任务不能仅在旧入口 `working/task/` 里找。

验证目录中的 `hex-*`、`three-player-*`、`multiplayer-*`、`territory-*`、`topology-*`、`guide-*`、`replay-*`、`alignment-*` 等是领域 / 轮次标识。下面的自动清点区逐项列出实际目录，未知条目只能先定位再阅读，不凭名字宣称已经通过或已经废弃。

#### 7.2 工具、宿主、产物与技能

- `tools/`：目录链接建立、工作树 / 平台审计、共同源码组装、宿主快照、移动 / 桌面 / 微信 / itch 构建、iOS 接续和技能同步。
- `skills/lifeline-dev/`：项目工作方法的仓库维护副本及 references。与本机已安装副本有来源关系，更新要按同步收据核对。
- `platform-hosts/`、`ios/`：可重建的平台工程输入，详见上一节。
- `output/pdf/`：保留的成品输出；源文档和输出要分开定位。
- `softcopyright/`：申请表草案、软件说明书大纲、代码材料清单。资料准备不等于软著授权或渠道资格。
- `archives/ai-search-publish`：历史发布工作资料导航链接。
- `local_artifacts`：链接至根实际产物树，不是第二份副本。
- `tmp/`：临时复现、候选构建、截图、脚本、浏览器测试和部分工作树。部分内容绑定恢复或历史证据，不能全目录清理。
- `.pytest_cache/`：pytest 缓存，与研究正式结果和 checkpoint 不同。
- `README.md`：上述规范布局、兼容入口和新机器 setup 说明。

### A.8. 本地产物、历史副本与链接的阅读方式

`local_artifacts/` 不宜作为当前源代码目录整体打开后盲改。里面可能并排存在：

| 常见目录族 | 通常用于 | 如何确认 |
| --- | --- | --- |
| `*-worktree`、`multi-start-*`、`all-platform-sync-*`、`submissionv*_subject_*` | 独立 Git checkout、集成来源或冻结验证对象 | 查 `.git` 指向、worktree 列表、HEAD、来源 manifest 与 dirty 状态 |
| `hex-*`、`three-player-*`、`multiplayer-*`、`defensive-*`、`neural-*` | 不同域和代次的造数、训练、搜索、恢复或评估 | 读具体协议、控制文件、checkpoint 与完成台账 |
| `release-*`、`web-*`、`wechat-*`、`alignment-*`、`ui-*` | 发布候选、部署来源、界面 / 性能与平台验证 | 分清源码、构建物、哈希收据、设备证据和外部动作 |
| `paper-*`、`supplement-*`、`r*_fresh_install*`、`d20-*` | 论文 QA、匿名补充材料、安装 / 恢复审计和研究运行 | 查严格 allowlist 与冻结身份，不混入当前产品发布 |
| `node_modules`、vendor、SDK、浏览器 profile、编译产物 | 依赖或本机工具链 / 测试资源 | 可重建性、版本与授权分别确认；profile 可能含私密状态 |

上表是导航分类，不是逐项目完成判定。完整逐文件 CSV 保留实际路径；自动汇总列出每个直接子目录和其规模。逻辑字节统计可能重复计算硬链接或不同副本，不能等同磁盘实际占用，也不能据此决定删除。

链接目标落在根目录内部时，物理扫描已在其真实路径统计，不重复进入。链接目标在根目录外时，本清点仅记录入口、真实目标与可达性，外部整个目录树未包含在“本文件夹物理文件总数”里；后续需要该平台时再按其自身工作协议读取。此范围边界在收据中明确记录。

### A.9. 自动清点结果

下方内容由本次只读目录枚举生成。目录大小按文件逻辑长度相加，链接不展开；生成清单自身的三个输出排除在扫描计数之外，脚本与当时已存在的交接文件仍作为普通条目记录。

<!-- INVENTORY_RESULTS_START -->
扫描区间：**2026-11-23 13:49:56–13:57:47，America/New_York**。

扫描到 **537,711 个文件、87,637 个子目录、65 个链接，读取错误 0**。文件逻辑长度合计 119,820,007,247 字节（111.59 GiB），不等同去重后的磁盘占用。

逐文件 CSV 经再次流式核对，文件数、目录数、链接数与字节和均和扫描摘要一致。目录 JSON 有根目录及全部子目录记录。该核对只验证清单内部一致性，不是游戏功能、科研结论或每个文件内容的审计。

本次后续生成的目录说明、紧凑收据与生成脚本，以及扫描后继续修改的交接正文，属于本次交付增量，不反写成扫描时已经存在的内容。原始扫描清单保持固定。

#### 9.1 顶层实体目录汇总

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `.git/` | 7,044 | 504 | 0 | 102.65 MiB |
| `499d14367b62b8c19f7a6bd77d135358/` | 0 | 0 | 0 | 0 B |
| `bab2966dcd12528dad6e7ee341797cdf/` | 0 | 0 | 0 | 0 B |
| `core algorithm/` | 33 | 2 | 1 | 770.86 KiB |
| `line-game-ai-search-publish-20260910/` | 302 | 52 | 0 | 11.67 MiB |
| `local_artifacts/` | 453,497 | 70,451 | 45 | 62.94 GiB |
| `mobile/` | 5 | 6 | 3 | 7.61 KiB |
| `platform/` | 4 | 3 | 3 | 817 B |
| `research/` | 28,390 | 6,727 | 0 | 45.90 GiB |
| `web/` | 1,323 | 31 | 0 | 36.66 MiB |
| `wechat/` | 1 | 0 | 1 | 427 B |
| `working/` | 47,107 | 9,849 | 7 | 2.60 GiB |

根目录另有 5 个普通文件和 5 个兼容链接，见前面的根入口表。

#### 9.2 产品、研究、宿主与资料的目录分解

##### `core algorithm/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `core algorithm/AI/` | 7 | 0 | 0 | 54.93 KiB |
| `core algorithm/__pycache__/` | 14 | 0 | 0 | 487.42 KiB |

##### `web/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `web/start/` | 2 | 0 | 0 | 2.67 KiB |
| `web/tests/` | 26 | 1 | 0 | 328.58 KiB |
| `web/tools/` | 700 | 3 | 0 | 7.11 MiB |
| `web/web前端/` | 560 | 19 | 0 | 25.39 MiB |
| `web/web后端/` | 26 | 1 | 0 | 597.13 KiB |
| `web/备案/` | 8 | 1 | 0 | 3.25 MiB |

##### `web/web前端/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `web/web前端/assets/` | 34 | 3 | 0 | 17.74 MiB |
| `web/web前端/guide/` | 26 | 3 | 0 | 1.41 MiB |
| `web/web前端/tests/` | 405 | 10 | 0 | 4.02 MiB |

##### `web/web前端/assets/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `web/web前端/assets/research-ai/` | 33 | 2 | 0 | 17.74 MiB |

##### `web/web前端/guide/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `web/web前端/guide/guide-images/` | 6 | 0 | 0 | 842.67 KiB |
| `web/web前端/guide/interesting/` | 14 | 0 | 0 | 502.51 KiB |
| `web/web前端/guide/rule/` | 4 | 0 | 0 | 93.06 KiB |

##### `web/tools/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `web/tools/configs/` | 62 | 0 | 0 | 89.03 KiB |
| `web/tools/experiments/` | 342 | 0 | 0 | 4.01 MiB |
| `web/tools/tests/` | 1 | 0 | 0 | 6.17 KiB |

##### `mobile/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `mobile/android/` | 1 | 0 | 1 | 179 B |
| `mobile/harmonyos/` | 1 | 0 | 1 | 192 B |
| `mobile/ios/` | 1 | 0 | 1 | 224 B |
| `mobile/local_artifacts/` | 1 | 2 | 0 | 6.61 KiB |

##### `platform/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `platform/itch/` | 1 | 0 | 1 | 156 B |
| `platform/steam/` | 1 | 0 | 1 | 206 B |
| `platform/taptap/` | 1 | 0 | 1 | 172 B |

##### `research/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `research/iclr2027/` | 28,389 | 6,726 | 0 | 45.90 GiB |

##### `research/iclr2027/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `research/iclr2027/autodl/` | 18 | 3 | 0 | 45.33 KiB |
| `research/iclr2027/configs/` | 23 | 0 | 0 | 582.62 KiB |
| `research/iclr2027/experiments/` | 7 | 1 | 0 | 33.35 KiB |
| `research/iclr2027/lifeline_rl/` | 29 | 3 | 0 | 344.22 KiB |
| `research/iclr2027/lifeline_rl_autodl/` | 5 | 0 | 0 | 30.31 KiB |
| `research/iclr2027/paper/` | 215 | 20 | 0 | 39.41 MiB |
| `research/iclr2027/results/` | 27,842 | 6,543 | 0 | 45.86 GiB |
| `research/iclr2027/reviews/` | 17 | 0 | 0 | 718.03 KiB |
| `research/iclr2027/scripts/` | 72 | 85 | 0 | 2.12 MiB |
| `research/iclr2027/state_aliasing/` | 3 | 0 | 0 | 20.51 KiB |
| `research/iclr2027/submission_checks/` | 45 | 8 | 0 | 1.44 MiB |
| `research/iclr2027/supplement/` | 1 | 0 | 0 | 3.96 KiB |
| `research/iclr2027/supplement_tools/` | 16 | 0 | 0 | 692.31 KiB |
| `research/iclr2027/tests/` | 51 | 1 | 0 | 645.23 KiB |
| `research/iclr2027/tmp/` | 0 | 12 | 0 | 0 B |
| `research/iclr2027/tmp0b2f64s4/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmp2250indw/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmp2dyx_db5/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmp3gx1ku92/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmp3kfijkof/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmp5eb2b334/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmp5r7q1ehe/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmp643pih00/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmp7pw6qmsu/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmp9sbarnkg/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpa28qrd55/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpbwh88qg6/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpcq_14ssl/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpdu6_n4a8/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpe7z_cw2z/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpfpt7fgru/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmphvgcrk95/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpjh6wxqje/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpjheoxk55/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpk2zx0qie/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpkijkbiy4/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpmj5qoha3/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpobmzp23u/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpotlgf4nw/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmppy4k43a_/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpq6c6jch1/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpqu4c04gw/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmprbtq26kj/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmps5pqatxg/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpugm_y3nu/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpwjw7dj0t/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpxjm74s87/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpywm35r28/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpz1_g4vli/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/tmpzkucljy1/` | 0 | 0 | 0 | 0 B |

##### `research/iclr2027/lifeline_rl/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `research/iclr2027/lifeline_rl/agents/` | 9 | 0 | 0 | 37.44 KiB |
| `research/iclr2027/lifeline_rl/alphazero/` | 11 | 0 | 0 | 202.32 KiB |
| `research/iclr2027/lifeline_rl/model_free/` | 4 | 0 | 0 | 34.58 KiB |

##### `research/iclr2027/results/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `research/iclr2027/results/..d19-v2-runner-test-c663e13106f9402ca2e3a72ca8fd81f0.zr1kzbh4/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/results/formal/` | 8,832 | 6,370 | 0 | 3.24 GiB |
| `research/iclr2027/results/pilot/` | 18,821 | 95 | 0 | 42.58 GiB |
| `research/iclr2027/results/smoke/` | 150 | 73 | 0 | 7.10 MiB |
| `research/iclr2027/results/validation/` | 38 | 0 | 0 | 34.08 MiB |

##### `research/iclr2027/results/formal/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `research/iclr2027/results/formal/d13/` | 6 | 1 | 0 | 905.28 KiB |
| `research/iclr2027/results/formal/d14_d16/` | 2,146 | 1,085 | 0 | 745.89 MiB |
| `research/iclr2027/results/formal/d17_d19/` | 1,080 | 613 | 0 | 836.19 MiB |
| `research/iclr2027/results/formal/d18_v3/` | 5,600 | 4,667 | 0 | 1.69 GiB |

##### `research/iclr2027/paper/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `research/iclr2027/paper/aaai2027/` | 4 | 0 | 0 | 492.36 KiB |
| `research/iclr2027/paper/figures/` | 7 | 0 | 0 | 565.70 KiB |
| `research/iclr2027/paper/local_artifacts/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/paper/tmp/` | 165 | 16 | 0 | 37.37 MiB |

##### `working/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/.pytest_cache/` | 6 | 2 | 0 | 52.78 KiB |
| `working/archives/` | 0 | 0 | 1 | 0 B |
| `working/docs/` | 1,709 | 106 | 0 | 27.40 MiB |
| `working/ios/` | 19 | 13 | 0 | 28.60 KiB |
| `working/output/` | 1 | 1 | 0 | 726.44 KiB |
| `working/platform-hosts/` | 321 | 99 | 0 | 3.43 MiB |
| `working/skills/` | 9 | 3 | 0 | 60.08 KiB |
| `working/softcopyright/` | 3 | 0 | 0 | 18.29 KiB |
| `working/task/` | 29 | 4 | 0 | 321.20 KiB |
| `working/tmp/` | 44,979 | 9,608 | 5 | 2.57 GiB |
| `working/tools/` | 30 | 2 | 0 | 205.37 KiB |

##### `working/docs/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/docs/archive/` | 8 | 3 | 0 | 131.03 KiB |
| `working/docs/assets/` | 1 | 0 | 0 | 26.35 KiB |
| `working/docs/handoff/` | 1 | 0 | 0 | 39.59 KiB |
| `working/docs/maintenance/` | 84 | 1 | 0 | 2.35 MiB |
| `working/docs/plans/` | 5 | 2 | 0 | 124.61 KiB |
| `working/docs/platforms/` | 4 | 0 | 0 | 106.77 KiB |
| `working/docs/product/` | 16 | 1 | 0 | 182.50 KiB |
| `working/docs/releases/` | 15 | 0 | 0 | 60.18 KiB |
| `working/docs/verification/` | 1,564 | 89 | 0 | 24.35 MiB |
| `working/docs/web/` | 1 | 0 | 0 | 4.06 KiB |

##### `working/docs/archive/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/docs/archive/course-demo/` | 4 | 0 | 0 | 58.92 KiB |
| `working/docs/archive/engineering/` | 1 | 0 | 0 | 31.52 KiB |
| `working/docs/archive/web/` | 3 | 0 | 0 | 40.59 KiB |

##### `working/docs/maintenance/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/docs/maintenance/alignment-20261031/` | 81 | 0 | 0 | 2.34 MiB |

##### `working/docs/plans/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/docs/plans/board-topology-20261026/` | 1 | 0 | 0 | 23.10 KiB |
| `working/docs/plans/ultimate-ai-20261025/` | 2 | 0 | 0 | 34.78 KiB |

##### `working/docs/verification/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/docs/verification/ai-improvement-round2-20261021/` | 30 | 0 | 0 | 311.37 KiB |
| `working/docs/verification/ai-inventory-20261026/` | 1 | 0 | 0 | 12.53 KiB |
| `working/docs/verification/all-ai-posttraining-20261021/` | 27 | 0 | 0 | 121.96 KiB |
| `working/docs/verification/board-icons-feedback-20261013/` | 10 | 0 | 0 | 23.58 KiB |
| `working/docs/verification/current-sync-20261013/` | 8 | 0 | 0 | 43.29 KiB |
| `working/docs/verification/current-sync-20261023/` | 79 | 6 | 0 | 1.89 MiB |
| `working/docs/verification/frame-latency-20261021/` | 5 | 0 | 0 | 19.13 KiB |
| `working/docs/verification/frame-latency-release-20261021/` | 16 | 0 | 0 | 154.00 KiB |
| `working/docs/verification/full-features-release-20261013/` | 9 | 0 | 0 | 32.84 KiB |
| `working/docs/verification/guide-implementation-20261022/` | 6 | 0 | 0 | 151.85 KiB |
| `working/docs/verification/guide-three-chapters-20261023/` | 7 | 0 | 0 | 253.16 KiB |
| `working/docs/verification/hex-ai-20261021/` | 2 | 0 | 0 | 10.12 KiB |
| `working/docs/verification/hex-ai-distill-v3/` | 29 | 0 | 0 | 83.58 KiB |
| `working/docs/verification/hex-ai-posttrain-v2/` | 20 | 0 | 0 | 34.83 KiB |
| `working/docs/verification/hex-ai-posttrain-v2-continuation/` | 11 | 0 | 0 | 37.30 KiB |
| `working/docs/verification/hex-ai-search-v4/` | 16 | 0 | 0 | 36.25 KiB |
| `working/docs/verification/hex-ai-search-v5/` | 42 | 0 | 0 | 183.43 KiB |
| `working/docs/verification/hex-board-20261020/` | 1 | 0 | 0 | 3.93 KiB |
| `working/docs/verification/hex-search-v4/` | 2 | 0 | 0 | 2.74 KiB |
| `working/docs/verification/high-level-ai-20261117/` | 0 | 0 | 0 | 0 B |
| `working/docs/verification/latest-moves-20261025/` | 10 | 0 | 0 | 44.29 KiB |
| `working/docs/verification/layout-production-20261013/` | 1 | 0 | 0 | 2.66 KiB |
| `working/docs/verification/local-board-shapes-20261021/` | 2 | 0 | 0 | 15.36 KiB |
| `working/docs/verification/local-player-setup-20261013/` | 1 | 0 | 0 | 5.52 KiB |
| `working/docs/verification/local-starting-points-20261021/` | 2 | 0 | 0 | 7.74 KiB |
| `working/docs/verification/local-undo-release-20261021/` | 11 | 0 | 0 | 91.27 KiB |
| `working/docs/verification/minimax-defense-20261023/` | 6 | 0 | 0 | 56.97 KiB |
| `working/docs/verification/multiplayer-20261022/` | 774 | 0 | 0 | 18.59 MiB |
| `working/docs/verification/multiplayer-reconnection-release-20261022/` | 17 | 0 | 0 | 72.05 KiB |
| `working/docs/verification/multiplayer-reconnection-release-20261022-r2/` | 16 | 0 | 0 | 70.27 KiB |
| `working/docs/verification/multiplayer-reconnection-release-20261022-r3/` | 22 | 0 | 0 | 86.15 KiB |
| `working/docs/verification/neural-terminal-headonly-r3/` | 34 | 0 | 0 | 132.30 KiB |
| `working/docs/verification/parallel-performance-20261022/` | 23 | 3 | 0 | 75.89 KiB |
| `working/docs/verification/parallel-performance-20261022-r2/` | 25 | 3 | 0 | 127.94 KiB |
| `working/docs/verification/replay-ai-contribution-20261013/` | 1 | 0 | 0 | 1.44 KiB |
| `working/docs/verification/repository-cleanup-20261014/` | 1 | 0 | 0 | 1.18 KiB |
| `working/docs/verification/repository-layout-20261014/` | 4 | 0 | 0 | 17.67 KiB |
| `working/docs/verification/territory-performance-20261022-r3/` | 60 | 21 | 0 | 292.94 KiB |
| `working/docs/verification/territory-render-latency-20261021/` | 6 | 0 | 0 | 18.65 KiB |
| `working/docs/verification/three-player-ai-20261020/` | 1 | 0 | 0 | 2.84 KiB |
| `working/docs/verification/three-player-ai-posttrain-20261021/` | 1 | 0 | 0 | 2.83 KiB |
| `working/docs/verification/three-player-ai-v2/` | 16 | 0 | 0 | 53.12 KiB |
| `working/docs/verification/three-player-ai-v3/` | 20 | 0 | 0 | 36.48 KiB |
| `working/docs/verification/three-player-ai-v4/` | 80 | 0 | 0 | 156.31 KiB |
| `working/docs/verification/topology-repair-20261029/` | 1 | 0 | 0 | 6.54 KiB |
| `working/docs/verification/topology-round2-20261029/` | 11 | 0 | 0 | 136.21 KiB |
| `working/docs/verification/topology-round3-20261029/` | 6 | 0 | 0 | 38.54 KiB |
| `working/docs/verification/topology-round4-20261029/` | 14 | 0 | 0 | 74.93 KiB |
| `working/docs/verification/topology-round5-20261029/` | 11 | 0 | 0 | 243.54 KiB |
| `working/docs/verification/tutorial-always-open-20261013/` | 1 | 0 | 0 | 3.95 KiB |
| `working/docs/verification/tutorial-deploy-20261013/` | 7 | 0 | 0 | 55.30 KiB |
| `working/docs/verification/ui-layout-20261013/` | 2 | 0 | 0 | 7.32 KiB |
| `working/docs/verification/unified-release-20261029/` | 2 | 0 | 0 | 19.37 KiB |
| `working/docs/verification/web-board-shapes-release-20261021/` | 15 | 0 | 0 | 208.23 KiB |
| `working/docs/verification/web-multiplayer-release-20261021/` | 6 | 0 | 0 | 45.23 KiB |
| `working/docs/verification/web-size-transfer-v1-20261012/` | 2 | 0 | 0 | 24.84 KiB |

##### `working/task/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/task/alignment-20261031/` | 3 | 0 | 0 | 29.81 KiB |
| `working/task/board-topology-20261026/` | 21 | 0 | 0 | 221.21 KiB |
| `working/task/multi-start/` | 2 | 0 | 0 | 31.10 KiB |
| `working/task/wechat-topology-fix-20261030/` | 1 | 0 | 0 | 9.68 KiB |

##### `working/platform-hosts/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/platform-hosts/desktop/` | 65 | 10 | 0 | 745.85 KiB |
| `working/platform-hosts/itch/` | 19 | 4 | 0 | 94.92 KiB |
| `working/platform-hosts/mobile/` | 236 | 82 | 0 | 2.61 MiB |

##### `working/ios/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/ios/alignment-20261031/` | 19 | 12 | 0 | 28.60 KiB |

##### `working/output/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/output/pdf/` | 1 | 0 | 0 | 726.44 KiB |

##### `working/skills/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/skills/lifeline-dev/` | 9 | 2 | 0 | 60.08 KiB |

#### 9.3 本地产物的全部一级子目录

以下逐项列出 `local_artifacts/` 的直接实体子目录，没有按名称跳过历史候选。更深层的每个文件和目录在完整清单中。

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `local_artifacts/ai-improvement-round2-20261021/` | 459 | 3 | 0 | 1.20 MiB |
| `local_artifacts/ai-inventory-20261026/` | 15 | 0 | 0 | 493.16 KiB |
| `local_artifacts/ai-speed-strength-delivery-20261026-r1/` | 1,606 | 136 | 0 | 62.31 MiB |
| `local_artifacts/ai-speed-strength-delivery-20261026-r1-publication-supplement/` | 2 | 0 | 0 | 7.71 KiB |
| `local_artifacts/alignment-20261031/` | 199,918 | 36,032 | 10 | 21.50 GiB |
| `local_artifacts/all-ai-posttraining-20261021/` | 442 | 28 | 0 | 156.73 MiB |
| `local_artifacts/all-platform-sync-20261026/` | 9,146 | 1,876 | 16 | 1.59 GiB |
| `local_artifacts/base-search-worktree/` | 332 | 57 | 0 | 33.20 MiB |
| `local_artifacts/board-icons-release-20261013/` | 123 | 11 | 0 | 19.87 MiB |
| `local_artifacts/board-shapes-release-20261021/` | 580 | 58 | 0 | 80.68 MiB |
| `local_artifacts/board-sizing-20261013/` | 17 | 2 | 0 | 799.94 KiB |
| `local_artifacts/cc-supp-20260830-01/` | 290 | 59 | 0 | 11.54 MiB |
| `local_artifacts/claim_complete_archive_submissionv4_20260831_a/` | 2 | 0 | 0 | 3.11 MiB |
| `local_artifacts/claim_complete_archive_submissionv4_20260831_b/` | 2 | 0 | 0 | 3.11 MiB |
| `local_artifacts/claim_complete_archive_submissionv5_20260831_a/` | 2 | 0 | 0 | 3.15 MiB |
| `local_artifacts/claim_complete_archive_submissionv5_20260831_b/` | 2 | 0 | 0 | 3.15 MiB |
| `local_artifacts/claim_complete_bootstrap_20260831_a1c7e9/` | 121 | 20 | 0 | 3.12 MiB |
| `local_artifacts/claim_complete_bootstrap_20260831_b7f2c4/` | 121 | 20 | 0 | 3.12 MiB |
| `local_artifacts/claim_complete_candidate_posthardening_20260831/` | 119 | 20 | 0 | 2.97 MiB |
| `local_artifacts/claim_complete_candidate_rc1_461c419/` | 119 | 20 | 0 | 2.97 MiB |
| `local_artifacts/claim_complete_candidate_rootcheck_20260831/` | 119 | 20 | 0 | 2.97 MiB |
| `local_artifacts/claim_complete_candidate_scannerv3_probe2_root_20260831/` | 119 | 20 | 0 | 3.07 MiB |
| `local_artifacts/claim_complete_candidate_scannerv3_probe3_root_20260831/` | 119 | 20 | 0 | 3.07 MiB |
| `local_artifacts/claim_complete_candidate_scannerv3_probe4_root_20260831/` | 119 | 20 | 0 | 3.07 MiB |
| `local_artifacts/claim_complete_candidate_scannerv3_probe_root_20260831/` | 119 | 20 | 0 | 3.07 MiB |
| `local_artifacts/claim_complete_candidate_strictp1_root_20260831_a/` | 119 | 20 | 0 | 2.98 MiB |
| `local_artifacts/claim_complete_candidate_strictv2_root_20260831_a/` | 119 | 20 | 0 | 3.07 MiB |
| `local_artifacts/claim_complete_candidate_strictv2_root_20260831_b/` | 119 | 20 | 0 | 3.07 MiB |
| `local_artifacts/claim_complete_candidate_strictv3_root_20260831_a/` | 119 | 20 | 0 | 3.07 MiB |
| `local_artifacts/claim_complete_candidate_strictv3_root_20260831_b/` | 119 | 20 | 0 | 3.07 MiB |
| `local_artifacts/claim_complete_candidate_submissionv4_20260831_a/` | 119 | 20 | 0 | 3.07 MiB |
| `local_artifacts/claim_complete_candidate_submissionv4_20260831_b/` | 119 | 20 | 0 | 3.07 MiB |
| `local_artifacts/claim_complete_candidate_submissionv5_20260831_a/` | 124 | 20 | 0 | 3.12 MiB |
| `local_artifacts/claim_complete_candidate_submissionv5_20260831_b/` | 124 | 20 | 0 | 3.12 MiB |
| `local_artifacts/claim_complete_extract_submissionv4_20260831_a/` | 120 | 21 | 0 | 3.08 MiB |
| `local_artifacts/claim_complete_extract_submissionv5_20260831_a/` | 125 | 21 | 0 | 3.12 MiB |
| `local_artifacts/claim_complete_extract_submissionv5_20260831_b/` | 125 | 21 | 0 | 3.12 MiB |
| `local_artifacts/claim_complete_independent_20260831_a/` | 235 | 45 | 0 | 5.91 MiB |
| `local_artifacts/claim_complete_stage_bootstrap_461c419/` | 115 | 19 | 0 | 2.94 MiB |
| `local_artifacts/claim_complete_stage_checked_461c419/` | 115 | 19 | 0 | 2.94 MiB |
| `local_artifacts/claim_complete_stage_checked_461c419_v2/` | 115 | 19 | 0 | 2.94 MiB |
| `local_artifacts/claim_complete_stage_hashpathbootstrap_root_20260831/` | 115 | 19 | 0 | 3.04 MiB |
| `local_artifacts/claim_complete_stage_posthardening_20260831/` | 115 | 19 | 0 | 2.94 MiB |
| `local_artifacts/claim_complete_stage_rootcheck_20260831/` | 115 | 19 | 0 | 2.94 MiB |
| `local_artifacts/claim_complete_stage_strictbootstrap_root_20260831/` | 115 | 19 | 0 | 2.94 MiB |
| `local_artifacts/claim_complete_stage_strictp1_root_20260831_a/` | 115 | 19 | 0 | 2.94 MiB |
| `local_artifacts/claim_complete_stage_strictv2_root_20260831_a/` | 115 | 19 | 0 | 3.04 MiB |
| `local_artifacts/claim_complete_stage_strictv2_root_20260831_b/` | 115 | 19 | 0 | 3.04 MiB |
| `local_artifacts/claim_complete_stage_strictv3_root_20260831_a/` | 115 | 19 | 0 | 3.04 MiB |
| `local_artifacts/claim_complete_stage_strictv3_root_20260831_b/` | 115 | 19 | 0 | 3.04 MiB |
| `local_artifacts/claim_complete_stage_submissionv4_20260831_a/` | 115 | 19 | 0 | 3.04 MiB |
| `local_artifacts/claim_complete_stage_submissionv4_20260831_b/` | 115 | 19 | 0 | 3.04 MiB |
| `local_artifacts/claim_complete_stage_submissionv5_20260831_a/` | 120 | 19 | 0 | 3.08 MiB |
| `local_artifacts/claim_complete_stage_submissionv5_20260831_b/` | 120 | 19 | 0 | 3.08 MiB |
| `local_artifacts/claude-handoff-20261123/` | 0 | 0 | 0 | 0 B |
| `local_artifacts/current-sync-20261023/` | 978 | 93 | 0 | 89.42 MiB |
| `local_artifacts/d17_d19_canonical_recovery_tests/` | 0 | 157 | 0 | 0 B |
| `local_artifacts/d20-recovery-worktree/` | 414 | 56 | 0 | 15.69 MiB |
| `local_artifacts/d20_matched_ablation/` | 166 | 12 | 0 | 209.55 MiB |
| `local_artifacts/d20_strong_opponent_calibration/` | 7 | 1 | 0 | 301.89 KiB |
| `local_artifacts/defense15-source-sync/` | 55 | 19 | 0 | 645.07 KiB |
| `local_artifacts/defensive-trained-candidates-20261025-r1/` | 50 | 22 | 0 | 17.77 MiB |
| `local_artifacts/docs/` | 2 | 2 | 0 | 1.51 KiB |
| `local_artifacts/frame-latency-20261021/` | 1 | 0 | 0 | 10.00 KiB |
| `local_artifacts/frame-latency-release-20261021/` | 273 | 14 | 0 | 21.19 MiB |
| `local_artifacts/fresh-integrate-pytest-20260901-a/` | 0 | 0 | 0 | 0 B |
| `local_artifacts/guide-three-chapters-20261023/` | 2 | 0 | 0 | 65.56 KiB |
| `local_artifacts/hard-budget-pass-supplement-20261026-r1/` | 23 | 2 | 0 | 205.34 KiB |
| `local_artifacts/hard-budget-pipeline-independent-20261026-r2/` | 40 | 2 | 0 | 323.17 KiB |
| `local_artifacts/hex-ai-calibration-20261021/` | 4 | 0 | 0 | 40.81 KiB |
| `local_artifacts/hex-ai-local-20261021/` | 6 | 0 | 0 | 193.59 KiB |
| `local_artifacts/hex-ai-recovery-grYs3a/` | 25 | 8 | 0 | 143.06 KiB |
| `local_artifacts/hex-ai-recovery-h78Qav/` | 23 | 7 | 0 | 94.52 KiB |
| `local_artifacts/hex-board-20261020/` | 6 | 0 | 0 | 130.61 KiB |
| `local_artifacts/hex-boundary-audit-fixture-1792519165237/` | 7 | 3 | 0 | 26.35 KiB |
| `local_artifacts/hex-partial-audit-fixture-1792518833420/` | 13 | 5 | 0 | 28.68 KiB |
| `local_artifacts/hex-player-ai-v1-20261021/` | 6 | 0 | 0 | 367.59 KiB |
| `local_artifacts/hex-player-ai-v1b-20261021/` | 5 | 0 | 0 | 798.00 KiB |
| `local_artifacts/hex-player-distill-v3/` | 958 | 205 | 0 | 6.18 MiB |
| `local_artifacts/hex-player-posttrain-v2/` | 681 | 18 | 0 | 12.42 MiB |
| `local_artifacts/hex-posttrain-v2-calibration/` | 2 | 0 | 0 | 1.30 KiB |
| `local_artifacts/hex-posttrain-v2-fixture-calibration/` | 11 | 3 | 0 | 166.75 KiB |
| `local_artifacts/hex-posttrain-v2-recovery-1792516574642/` | 84 | 28 | 0 | 1.16 MiB |
| `local_artifacts/hex-search-v4-20261021/` | 77 | 4 | 0 | 792.76 KiB |
| `local_artifacts/hex-search-v5-20261021/` | 447 | 11 | 0 | 4.00 MiB |
| `local_artifacts/hex-ui-baseline-20261020/` | 6 | 0 | 0 | 359.20 KiB |
| `local_artifacts/hex-v4-recovery-1792559496743/` | 221 | 38 | 0 | 1.07 MiB |
| `local_artifacts/hex-v4-recovery-1792559575827/` | 275 | 49 | 0 | 1.21 MiB |
| `local_artifacts/hex-v4-recovery-1792559722124/` | 350 | 63 | 1 | 1.65 MiB |
| `local_artifacts/hex-v4-recovery-1792559841296/` | 366 | 67 | 1 | 1.76 MiB |
| `local_artifacts/hex-v5-final-source-scope/` | 2 | 0 | 0 | 141.35 KiB |
| `local_artifacts/hex-v5-recovery-1792561360146/` | 439 | 77 | 1 | 2.24 MiB |
| `local_artifacts/hex-v5-rule-compatibility-sources/` | 3 | 0 | 0 | 24.87 KiB |
| `local_artifacts/hex-v5-short-checks/` | 8 | 2 | 0 | 206.87 KiB |
| `local_artifacts/ios-app-completion-20261019/` | 27,025 | 4,434 | 0 | 1.17 GiB |
| `local_artifacts/ios-app-development-20261022/` | 8,219 | 1,312 | 0 | 300.96 MiB |
| `local_artifacts/ios-app-local-ai-session-20261023/` | 1 | 0 | 0 | 518 B |
| `local_artifacts/ios-app-local-multiplayer-ai-20261023/` | 1 | 0 | 0 | 1.29 KiB |
| `local_artifacts/ios-app-next-20261018/` | 14,324 | 2,303 | 0 | 290.93 MiB |
| `local_artifacts/ios-app-two-player-ai-compare-20261023/` | 1 | 0 | 0 | 490 B |
| `local_artifacts/ios-app-web-sync-20261023/` | 7,947 | 1,247 | 0 | 235.39 MiB |
| `local_artifacts/ios-release-assistant-20261020/` | 2,490 | 503 | 0 | 372.23 MiB |
| `local_artifacts/ios-softcopyright-preparation-20261013/` | 393 | 133 | 0 | 27.08 MiB |
| `local_artifacts/ios-ui-acceptance-20261023/` | 1 | 0 | 0 | 7.00 KiB |
| `local_artifacts/ios-v3-audit-20261020/` | 7,312 | 1,156 | 0 | 149.14 MiB |
| `local_artifacts/ios-v4-audit-20261020/` | 7,312 | 1,156 | 0 | 149.14 MiB |
| `local_artifacts/ios-web-sync-audit-20261023/` | 2 | 0 | 0 | 15.72 KiB |
| `local_artifacts/layout-release-verify-20261013/` | 5 | 0 | 0 | 51.69 KiB |
| `local_artifacts/lifeline-claim-complete-a354j54p/` | 0 | 0 | 0 | 0 B |
| `local_artifacts/local-player-setup-20261013/` | 3 | 0 | 0 | 90.57 KiB |
| `local_artifacts/local-undo-release-20261021/` | 286 | 18 | 0 | 40.09 MiB |
| `local_artifacts/login recovery-1792559923490/` | 4 | 1 | 0 | 4.15 KiB |
| `local_artifacts/login recovery-1792559939855/` | 80 | 16 | 0 | 68.14 KiB |
| `local_artifacts/mechanism-diagnostics-worktree/` | 628 | 106 | 0 | 114.41 MiB |
| `local_artifacts/media/` | 1 | 0 | 0 | 201.61 MiB |
| `local_artifacts/minimax-defense-20261023/` | 103 | 13 | 0 | 595.98 KiB |
| `local_artifacts/mobile-native-geometry-20261023/` | 1 | 0 | 0 | 14.28 KiB |
| `local_artifacts/model_free/` | 124 | 21 | 0 | 15.97 GiB |
| `local_artifacts/multi-start-integrated-base/` | 1,633 | 120 | 0 | 28.38 MiB |
| `local_artifacts/multi-start-itch/` | 2,727 | 299 | 0 | 167.14 MiB |
| `local_artifacts/multi-start-merge-base/` | 496 | 60 | 0 | 17.34 MiB |
| `local_artifacts/multi-start-mobile/` | 2,256 | 287 | 1 | 178.40 MiB |
| `local_artifacts/multi-start-steam/` | 1,076 | 107 | 1 | 501.60 MiB |
| `local_artifacts/multi-start-wechat/` | 1,408 | 143 | 0 | 85.43 MiB |
| `local_artifacts/multi-start-worktree/` | 1,699 | 133 | 0 | 31.64 MiB |
| `local_artifacts/multiplayer-20261022/` | 16,721 | 672 | 0 | 1.36 GiB |
| `local_artifacts/multiplayer-20261023/` | 46,410 | 6,481 | 3 | 2.28 GiB |
| `local_artifacts/multiplayer-20261024/` | 206 | 21 | 0 | 7.11 MiB |
| `local_artifacts/multiplayer-reconnection-release-20261022/` | 216 | 10 | 0 | 20.69 MiB |
| `local_artifacts/multiplayer-reconnection-release-20261022-preparation-attempt1/` | 89 | 8 | 0 | 19.48 MiB |
| `local_artifacts/multiplayer-reconnection-release-20261022-r2/` | 215 | 10 | 0 | 20.83 MiB |
| `local_artifacts/multiplayer-reconnection-release-20261022-r3/` | 216 | 10 | 0 | 20.84 MiB |
| `local_artifacts/neural-arena-recovery-1792516395694/` | 20 | 4 | 0 | 25.32 KiB |
| `local_artifacts/neural-arena-recovery-1792516597334/` | 20 | 4 | 0 | 25.30 KiB |
| `local_artifacts/neural-arena-v2-recovery-1792517887310/` | 40 | 10 | 0 | 162.66 KiB |
| `local_artifacts/neural-confirmation-assessment-tests-1792550254607/` | 429 | 2 | 0 | 1.02 MiB |
| `local_artifacts/neural-confirmation-assessment-tests-1792550487430/` | 429 | 2 | 0 | 1.02 MiB |
| `local_artifacts/neural-confirmation-assessment-tests-1792550598908/` | 429 | 2 | 0 | 1.02 MiB |
| `local_artifacts/neural-confirmation-assessment-tests-1792550708154/` | 429 | 2 | 0 | 1.02 MiB |
| `local_artifacts/neural-confirmation-assessment-tests-1792551980585/` | 429 | 2 | 0 | 980.82 KiB |
| `local_artifacts/neural-confirmation-assessment-tests-1792552038044/` | 429 | 2 | 0 | 980.82 KiB |
| `local_artifacts/neural-confirmation-assessment-tests-1792554024539/` | 429 | 2 | 0 | 980.83 KiB |
| `local_artifacts/neural-confirmation-assessment-tests-1792554135074/` | 429 | 2 | 0 | 980.83 KiB |
| `local_artifacts/neural-data-recovery-1792516094486/` | 41 | 5 | 0 | 440.00 KiB |
| `local_artifacts/neural-data-v2-recovery-1792518018157/` | 25 | 8 | 0 | 179.44 KiB |
| `local_artifacts/neural-deadline-test-1792556503297/` | 13 | 5 | 0 | 18.81 KiB |
| `local_artifacts/neural-headonly-assessment-tests-1792556778893/` | 130 | 2 | 0 | 349.34 KiB |
| `local_artifacts/neural-improvement-diagnosis-20261021/` | 2 | 0 | 0 | 5.07 KiB |
| `local_artifacts/neural-posttraining-recovery-1792516350629399100/` | 151 | 40 | 0 | 242.05 MiB |
| `local_artifacts/neural-posttraining-recovery-1792516505733502700/` | 156 | 41 | 0 | 242.36 MiB |
| `local_artifacts/neural-terminal-headonly-r3-20261021/` | 883 | 21 | 0 | 73.96 MiB |
| `local_artifacts/neural-verification-adapter-fixture-1792518418903/` | 10 | 0 | 0 | 4.51 KiB |
| `local_artifacts/neural-verifier-adapter-recovery-1792518776021/` | 19 | 1 | 1 | 7.77 KiB |
| `local_artifacts/paper_clean_copy_df29fe0_20260831/` | 28 | 4 | 0 | 890.49 KiB |
| `local_artifacts/parallel-performance-20261022/` | 56 | 3 | 0 | 1.31 MiB |
| `local_artifacts/parallel-performance-20261022-r2/` | 63 | 4 | 0 | 2.12 MiB |
| `local_artifacts/preview-server/` | 4 | 0 | 0 | 92.17 KiB |
| `local_artifacts/project-layout-20261026/` | 9 | 11 | 7 | 547.78 KiB |
| `local_artifacts/pytest-basetemp-fresh-profile-normal-20260901-01/` | 2 | 2 | 0 | 14 B |
| `local_artifacts/pytest-basetemp-fresh-profile-normal-20260901-02/` | 65 | 42 | 0 | 18.65 KiB |
| `local_artifacts/pytest-basetemp-fresh-profile-root-20260901-01/` | 0 | 0 | 0 | 0 B |
| `local_artifacts/pytest-d18-v12-normal-a/` | 181 | 72 | 0 | 29.21 MiB |
| `local_artifacts/pytest-d18-v12-normal-focused-b/` | 183 | 73 | 0 | 29.51 MiB |
| `local_artifacts/pytest-d18-v12-normal-four-a/` | 908 | 518 | 0 | 33.56 MiB |
| `local_artifacts/pytest-d18-v12-normal-four-b/` | 912 | 520 | 0 | 34.16 MiB |
| `local_artifacts/pytest-d18-v12-normal-full-a/` | 908 | 518 | 0 | 33.56 MiB |
| `local_artifacts/pytest-d18-v12-normal-worker-a/` | 18 | 9 | 0 | 2.71 MiB |
| `local_artifacts/pytest-d18-v12-smoke/` | 0 | 0 | 0 | 0 B |
| `local_artifacts/pytest-fresh-stdout-fix-20260901-a/` | 0 | 0 | 0 | 0 B |
| `local_artifacts/pytest-fresh-stdout-fix-20260901-normal-a/` | 8 | 20 | 0 | 257 B |
| `local_artifacts/pytest-v3-projection-focused-a/` | 0 | 0 | 0 | 0 B |
| `local_artifacts/pytest-v3-projection-focused-normal/` | 47 | 19 | 0 | 23.99 MiB |
| `local_artifacts/pytest_d18_candidate_v11_final_normal_47c8a9d2/` | 308 | 241 | 0 | 156.56 MiB |
| `local_artifacts/pytest_d18_candidate_v11_normal_9b4f2d1c/` | 266 | 225 | 0 | 75.24 MiB |
| `local_artifacts/pytest_d18_candidate_v11_root_6dcb3a2f/` | 0 | 0 | 0 | 0 B |
| `local_artifacts/pytest_d18_runner_impl_01a051fd/` | 0 | 0 | 0 | 0 B |
| `local_artifacts/pytest_d18_runner_impl_normal_01a051fd/` | 217 | 203 | 0 | 57.05 KiB |
| `local_artifacts/pytest_d18_runner_impl_normal_final_01a051fd/` | 217 | 203 | 0 | 57.05 KiB |
| `local_artifacts/r4_fresh_install_20260910_agent_b/` | 7,274 | 778 | 1 | 2.78 GiB |
| `local_artifacts/r4_fresh_install_20260910_c/` | 24,480 | 2,034 | 0 | 5.29 GiB |
| `local_artifacts/r4_fresh_install_20260910_d/` | 24,750 | 2,067 | 0 | 5.30 GiB |
| `local_artifacts/reconnection-ssh-session/` | 28 | 0 | 0 | 1.27 MiB |
| `local_artifacts/recovered-reports/` | 1 | 0 | 0 | 3.32 KiB |
| `local_artifacts/replay-ai-contribution-release-20261013/` | 22 | 2 | 0 | 243.92 KiB |
| `local_artifacts/replay-ai-contribution-release-20261013-attempt2/` | 14 | 0 | 0 | 40.12 MiB |
| `local_artifacts/replay-ai-contribution-release-20261013-v2/` | 0 | 0 | 0 | 0 B |
| `local_artifacts/replay-ai-contribution-release-20261013-v3/` | 4 | 0 | 0 | 40.10 MiB |
| `local_artifacts/replay-ai-contribution-release-20261013-v4/` | 18 | 1 | 0 | 40.46 MiB |
| `local_artifacts/replay-undo-20261026/` | 30 | 23 | 0 | 1.52 MiB |
| `local_artifacts/replay6-verification-20261013/` | 3 | 0 | 0 | 129.37 KiB |
| `local_artifacts/repository-cleanup-20261014/` | 7 | 3 | 0 | 764.57 KiB |
| `local_artifacts/repository-layout-docs-20261014/` | 34 | 3 | 0 | 41.28 MiB |
| `local_artifacts/round5-hard-bundle-20261029-r1/` | 8 | 0 | 0 | 1.62 MiB |
| `local_artifacts/round5-hard-bundle-20261029-r2/` | 8 | 0 | 0 | 1.64 MiB |
| `local_artifacts/round5-hard-bundle-20261029-r3/` | 8 | 0 | 0 | 1.64 MiB |
| `local_artifacts/round5-hard-bundle-20261029-r4/` | 8 | 0 | 0 | 1.64 MiB |
| `local_artifacts/softcopyright-confirmed-20261022/` | 218 | 16 | 0 | 60.93 MiB |
| `local_artifacts/submissionv5_paper_build_0970f367/` | 40 | 9 | 0 | 8.38 MiB |
| `local_artifacts/submissionv5_paper_repro_a_0970f367/` | 19 | 2 | 0 | 1.27 MiB |
| `local_artifacts/submissionv5_paper_repro_a_0dabd557/` | 19 | 2 | 0 | 1.27 MiB |
| `local_artifacts/submissionv5_paper_repro_a_ba92ee77/` | 19 | 2 | 0 | 1.27 MiB |
| `local_artifacts/submissionv5_paper_repro_b_0970f367/` | 19 | 2 | 0 | 1.27 MiB |
| `local_artifacts/submissionv5_paper_repro_b_0dabd557/` | 19 | 2 | 0 | 1.27 MiB |
| `local_artifacts/submissionv5_paper_repro_b_ba92ee77/` | 19 | 2 | 0 | 1.27 MiB |
| `local_artifacts/submissionv5_paper_visual_0970f367/` | 33 | 5 | 0 | 12.91 MiB |
| `local_artifacts/submissionv5_subject_0970f367/` | 384 | 56 | 0 | 14.67 MiB |
| `local_artifacts/submissionv5_subject_ba92ee77/` | 389 | 59 | 0 | 14.74 MiB |
| `local_artifacts/submissionv6_subject_2f4872c/` | 442 | 67 | 0 | 18.07 MiB |
| `local_artifacts/supplement-clean-copy-worktree/` | 962 | 218 | 0 | 50.36 MiB |
| `local_artifacts/sync-all-20261013/` | 87 | 4 | 0 | 80.56 MiB |
| `local_artifacts/targeted-history-witness-worktree/` | 430 | 61 | 0 | 15.84 MiB |
| `local_artifacts/terminal-data-r3-verifier-recovery-1792555266633/` | 0 | 1 | 0 | 0 B |
| `local_artifacts/terminal-data-r3-verifier-recovery-1792555281618/` | 9 | 4 | 0 | 9.36 KiB |
| `local_artifacts/terminal-data-r3-verifier-recovery-1792555284133/` | 0 | 1 | 0 | 0 B |
| `local_artifacts/terminal-data-r3-verifier-recovery-1792555315153/` | 9 | 4 | 0 | 9.36 KiB |
| `local_artifacts/terminal-head-r3-recovery-1792555124562955900/` | 1 | 1 | 0 | 976 B |
| `local_artifacts/terminal-head-r3-recovery-1792555184565182100/` | 99 | 43 | 0 | 13.13 MiB |
| `local_artifacts/terminal-head-r3-recovery-1792555386952902200/` | 101 | 43 | 0 | 13.13 MiB |
| `local_artifacts/terminal-policy-delivery-20261026-v5/` | 1,598 | 134 | 0 | 62.30 MiB |
| `local_artifacts/terminal-r3-data-recovery-1792554347491/` | 26 | 9 | 0 | 52.59 KiB |
| `local_artifacts/terminal-r3-data-recovery-1792554439121/` | 26 | 9 | 0 | 52.59 KiB |
| `local_artifacts/terminal-r3-data-recovery-1792554493354/` | 28 | 9 | 0 | 56.66 KiB |
| `local_artifacts/terminal-r3-data-recovery-1792554842203/` | 24 | 8 | 0 | 52.45 KiB |
| `local_artifacts/terminal-r3-data-recovery-1792554872712/` | 24 | 8 | 0 | 52.45 KiB |
| `local_artifacts/terminal-r3-data-recovery-1792554924141/` | 24 | 8 | 0 | 52.46 KiB |
| `local_artifacts/terminal-r3-data-recovery-1792554941793/` | 28 | 9 | 0 | 59.91 KiB |
| `local_artifacts/terminal-r3-data-recovery-1792555012871/` | 27 | 9 | 0 | 56.53 KiB |
| `local_artifacts/terminal-r3-data-recovery-1792555168651/` | 30 | 11 | 0 | 57.64 KiB |
| `local_artifacts/territory-performance-20261022-r3/` | 79 | 22 | 0 | 2.03 MiB |
| `local_artifacts/territory-render-latency-20261021/` | 3 | 0 | 0 | 65.40 KiB |
| `local_artifacts/territory-v3-guide-closure-20261024/` | 5 | 6 | 0 | 48.25 KiB |
| `local_artifacts/territory-v3-hard-worker-20261024/` | 25 | 12 | 0 | 10.78 MiB |
| `local_artifacts/territory-v3-hard-worker-build-20261024-r1/` | 8 | 0 | 0 | 785.90 KiB |
| `local_artifacts/territory-v3-render-20261025-hard-worker-r1/` | 6 | 0 | 0 | 812.56 KiB |
| `local_artifacts/three-player-ai-final-v1/` | 1 | 0 | 0 | 764.65 KiB |
| `local_artifacts/three-player-ai-posttrain-v2-20261021/` | 93 | 2 | 0 | 3.13 MiB |
| `local_artifacts/three-player-ai-posttrain-v3-20261021/` | 233 | 2 | 0 | 5.27 MiB |
| `local_artifacts/three-player-ai-v1/` | 1 | 0 | 0 | 762.05 KiB |
| `local_artifacts/three-player-ai-v2-arena/` | 333 | 49 | 0 | 2.10 MiB |
| `local_artifacts/three-player-local-20261020/` | 8 | 0 | 0 | 245.96 KiB |
| `local_artifacts/three-player-output-verifier-1792513326404/` | 38 | 12 | 0 | 107.71 KiB |
| `local_artifacts/three-player-posttraining-recovery-1792512808701/` | 10 | 3 | 0 | 26.36 KiB |
| `local_artifacts/three-player-posttraining-recovery-1792512849203/` | 20 | 7 | 0 | 48.95 KiB |
| `local_artifacts/three-player-posttraining-recovery-1792512873338/` | 20 | 7 | 0 | 48.95 KiB |
| `local_artifacts/three-player-posttraining-recovery-1792512976314/` | 21 | 7 | 0 | 52.37 KiB |
| `local_artifacts/three-player-recovery-1792506640518/` | 3 | 2 | 0 | 69.38 KiB |
| `local_artifacts/three-player-recovery-1792506822463/` | 3 | 2 | 0 | 69.69 KiB |
| `local_artifacts/three-player-release-20261020/` | 0 | 0 | 0 | 0 B |
| `local_artifacts/three-player-supervisor-recovery-1792512597718/` | 25 | 2 | 0 | 10.88 KiB |
| `local_artifacts/three-player-supervisor-recovery-1792512709515/` | 29 | 2 | 0 | 12.15 KiB |
| `local_artifacts/three-player-supervisor-recovery-1792512794698/` | 171 | 12 | 0 | 76.38 KiB |
| `local_artifacts/three-player-supervisor-recovery-1792516602823/` | 171 | 12 | 0 | 76.37 KiB |
| `local_artifacts/three-player-supervisor-recovery-1792559575777/` | 171 | 12 | 0 | 76.36 KiB |
| `local_artifacts/three-player-v2-calibration/` | 1 | 0 | 0 | 1.30 KiB |
| `local_artifacts/three-player-v3-calibration/` | 1 | 0 | 0 | 3.57 KiB |
| `local_artifacts/three-player-v3-final-vs-v1-20261021/` | 147 | 2 | 0 | 675.69 KiB |
| `local_artifacts/three-player-v3-final-vs-v2-20261021/` | 147 | 2 | 0 | 690.48 KiB |
| `local_artifacts/three-player-v3-recovery-1792516160262/` | 14 | 3 | 0 | 35.71 KiB |
| `local_artifacts/three-player-v3-recovery-1792516325721/` | 15 | 3 | 0 | 36.12 KiB |
| `local_artifacts/three-player-v3-recovery-1792516377153/` | 14 | 3 | 0 | 32.76 KiB |
| `local_artifacts/three-player-v3-recovery-1792516425951/` | 14 | 3 | 0 | 35.71 KiB |
| `local_artifacts/three-player-v3-recovery-1792516464062/` | 49 | 7 | 0 | 143.96 KiB |
| `local_artifacts/three-player-v4-20261021/` | 1,428 | 35 | 0 | 3.04 MiB |
| `local_artifacts/three-player-v4-main-ui/` | 12 | 0 | 0 | 165.68 KiB |
| `local_artifacts/three-player-v4-recovery-1792550329539/` | 113 | 20 | 0 | 690.05 KiB |
| `local_artifacts/three-player-v4-recovery-1792550723285/` | 52 | 9 | 0 | 338.56 KiB |
| `local_artifacts/three-player-v4-recovery-1792550730520/` | 113 | 20 | 0 | 690.11 KiB |
| `local_artifacts/three-player-v4-recovery-1792550791540/` | 113 | 20 | 0 | 690.49 KiB |
| `local_artifacts/three-player-v4-recovery-1792550881628/` | 113 | 20 | 0 | 690.76 KiB |
| `local_artifacts/three-player-v4-recovery-1792551224770/` | 113 | 20 | 0 | 690.76 KiB |
| `local_artifacts/three-player-v4-recovery-1792551305201/` | 113 | 20 | 0 | 692.14 KiB |
| `local_artifacts/three-player-v4-recovery-1792551576977/` | 113 | 20 | 0 | 692.14 KiB |
| `local_artifacts/three-player-v4-runtime-1792555833029/` | 6 | 0 | 0 | 72.65 KiB |
| `local_artifacts/three-player-v4-runtime-1792555902005/` | 6 | 0 | 0 | 72.65 KiB |
| `local_artifacts/three-player-v4-runtime-1792556694383/` | 6 | 0 | 0 | 72.65 KiB |
| `local_artifacts/three-v4-incremental-verifier-recovery-1792552323532/` | 32 | 7 | 0 | 12.94 KiB |
| `local_artifacts/three-v4-incremental-verifier-recovery-1792552587486/` | 32 | 7 | 0 | 12.94 KiB |
| `local_artifacts/three-v4-incremental-verifier-recovery-1792552973241/` | 32 | 7 | 0 | 12.82 KiB |
| `local_artifacts/three-v4-incremental-verifier-recovery-1792553072926/` | 90 | 17 | 0 | 254.78 KiB |
| `local_artifacts/three-v4-incremental-verifier-recovery-1792553127934/` | 23 | 6 | 0 | 9.20 KiB |
| `local_artifacts/three-v4-incremental-verifier-recovery-1792553738790/` | 90 | 17 | 0 | 254.78 KiB |
| `local_artifacts/three-v4-verifier-adapter-recovery-1792551421135/` | 19 | 1 | 1 | 7.35 KiB |
| `local_artifacts/three-v4-verifier-adapter-recovery-1792554654451/` | 9 | 1 | 0 | 3.08 KiB |
| `local_artifacts/three-v4-verifier-adapter-recovery-1792554769786/` | 19 | 1 | 1 | 7.35 KiB |
| `local_artifacts/topology-repair-20261029/` | 3 | 0 | 0 | 111.21 KiB |
| `local_artifacts/topology-round2-20261029/` | 11 | 0 | 0 | 483.56 KiB |
| `local_artifacts/topology-round3-20261029/` | 12 | 0 | 0 | 502.71 KiB |
| `local_artifacts/topology-round4-20261029/` | 28 | 2 | 0 | 3.85 MiB |
| `local_artifacts/topology-round5-tests/` | 64 | 0 | 0 | 39.22 KiB |
| `local_artifacts/topology-wechat-release/` | 1,321 | 187 | 0 | 124.04 MiB |
| `local_artifacts/training-inbox-flags-20261013-e51472/` | 5 | 0 | 0 | 11.06 KiB |
| `local_artifacts/training-inbox-readonly-20261013-c9d84f/` | 6 | 0 | 0 | 234.92 KiB |
| `local_artifacts/tutorial-20261013/` | 6 | 0 | 0 | 184.95 KiB |
| `local_artifacts/tutorial-always-open-20261013/` | 6 | 1 | 0 | 370.17 KiB |
| `local_artifacts/tutorial-release-20261013/` | 209 | 21 | 0 | 40.12 MiB |
| `local_artifacts/tutorial-three-point-20261013/` | 5 | 0 | 0 | 325.50 KiB |
| `local_artifacts/ui-adaptation-20261026/` | 15 | 0 | 0 | 1.25 MiB |
| `local_artifacts/ui-layout-20261013/` | 4 | 0 | 0 | 168.81 KiB |
| `local_artifacts/web-ai-correctness-worktree/` | 292 | 52 | 0 | 11.55 MiB |
| `local_artifacts/web-ai-release-20261013/` | 28 | 2 | 0 | 33.75 MiB |
| `local_artifacts/web-full-current-20261013/` | 9 | 1 | 0 | 85.91 MiB |
| `local_artifacts/web-invalid-feedback-center-20261013/` | 103 | 11 | 0 | 19.79 MiB |
| `local_artifacts/web-multiplayer-ai-20261021/` | 75 | 3 | 0 | 40.31 MiB |
| `local_artifacts/web-security-hardening-worktree/` | 303 | 53 | 0 | 11.70 MiB |
| `local_artifacts/web-transfer-v1-20261012/` | 7 | 1 | 0 | 529.18 KiB |
| `local_artifacts/wechat-developer-tools-upload-0.12.13/` | 36 | 11 | 0 | 18.97 MiB |
| `local_artifacts/wechat-testcloud/` | 1 | 0 | 0 | 12.78 KiB |

#### 9.4 临时工作目录的全部一级子目录

此处“临时”描述存放位置，不代表全部可删。正式恢复路径、冻结测试对象和已生成候选需按其记录处理。

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/tmp/alignment-20261031/` | 35,621 | 8,568 | 0 | 1.95 GiB |
| `working/tmp/backend-p1-6wjgz5yo/` | 0 | 0 | 0 | 0 B |
| `working/tmp/backend-p1-esf7nkf2/` | 18 | 15 | 0 | 3.52 KiB |
| `working/tmp/backend-release-audit-30foxdp4/` | 18 | 15 | 0 | 3.81 KiB |
| `working/tmp/backend-release-audit-5xsuuez2/` | 18 | 15 | 0 | 4.17 KiB |
| `working/tmp/backend-release-audit-lfwcq_ev/` | 19 | 15 | 0 | 4.30 KiB |
| `working/tmp/backend-release-audit-pu4ftw2y/` | 18 | 15 | 0 | 4.14 KiB |
| `working/tmp/board-topology-browser/` | 4 | 0 | 0 | 7.17 KiB |
| `working/tmp/board-topology-web-sync-20261027/` | 989 | 84 | 3 | 129.01 MiB |
| `working/tmp/claude-handoff-20261123/` | 1 | 0 | 0 | 6.36 KiB |
| `working/tmp/hsperfdata_zcz/` | 0 | 0 | 0 | 0 B |
| `working/tmp/pdfs/` | 4 | 1 | 0 | 30.76 KiB |
| `working/tmp/player-feedback-20261112-replay/` | 1 | 0 | 0 | 2.78 KiB |
| `working/tmp/r3-baseline-test/` | 956 | 97 | 0 | 22.73 MiB |
| `working/tmp/r3-browser-baseline/` | 3 | 3 | 0 | 308 B |
| `working/tmp/r3-browser-baseline-2/` | 74 | 52 | 0 | 742.23 KiB |
| `working/tmp/r3-browser-baseline-chrome/` | 4 | 3 | 0 | 1.18 MiB |
| `working/tmp/r3-closure-isolated/` | 997 | 101 | 0 | 25.07 MiB |
| `working/tmp/rename-strategy-20261026/` | 18 | 2 | 0 | 821.60 KiB |
| `working/tmp/round4-baseline/` | 11 | 2 | 0 | 285.33 KiB |
| `working/tmp/round4-preview/` | 4 | 0 | 0 | 24.66 KiB |
| `working/tmp/topology-multistart-wechat-source/` | 321 | 20 | 0 | 6.77 MiB |
| `working/tmp/topology-web-r3/` | 995 | 99 | 0 | 23.45 MiB |
| `working/tmp/topology-web-r3-full/` | 995 | 99 | 0 | 23.45 MiB |
| `working/tmp/topology-wechat-model-source-20261027/` | 17 | 1 | 0 | 17.31 MiB |
| `working/tmp/unified-server-baseline-20261029/` | 1,585 | 123 | 0 | 126.86 MiB |
| `working/tmp/web-topology-multistart-20261029-r3/` | 3 | 0 | 0 | 1.62 MiB |
| `working/tmp/web-topology-multistart-20261029-r3-final/` | 5 | 0 | 0 | 1.67 MiB |
| `working/tmp/wechat-fix-20261030/` | 2,124 | 189 | 2 | 227.84 MiB |
| `working/tmp/wx-regression-20261027/` | 118 | 59 | 0 | 8.94 MiB |

#### 9.5 全部链接与真实目标

“目标不可达”指扫描时无法跟随目标；目录链接本身仍可能被 PowerShell Test-Path 判为存在。五个旧平台入口另以目标路径检查和实际枚举复核，不能用链接外壳存在代替目标可用。

| 链接入口 | 真实目标 | 扫描时状态 |
| --- | --- | --- |
| `core algorithm/research` | `C:/coding/py/line game/research` | 目标可达 |
| `docs` | `C:/coding/py/line game/working/docs` | 目标可达 |
| `local_artifacts/alignment-20261031/mobile/mobile/harmony/node_modules/@ohos/hvigor` | `C:/Users/zcz/.codex/worktrees/lifeline-mobile/line game/mobile/local_artifacts/harmony-native-20261022-01/tools/command-line-tools/hvigor/hvigor` | 目标不可达 |
| `local_artifacts/alignment-20261031/mobile/mobile/harmony/node_modules/@ohos/hvigor-ohos-plugin` | `C:/Users/zcz/.codex/worktrees/lifeline-mobile/line game/mobile/local_artifacts/harmony-native-20261022-01/tools/command-line-tools/hvigor/hvigor-ohos-plugin` | 目标不可达 |
| `local_artifacts/alignment-20261031/wechat-final-01/working/tmp/wechat-service-package-test-xZzW9g/linked-package/service` | `C:/coding/py/line game/local_artifacts/alignment-20261031/wechat-final-01/working/tmp/wechat-service-package-test-xZzW9g/candidate/service` | 目标可达 |
| `local_artifacts/alignment-20261031/wechat-final-01/working/tmp/wechat-service-package-test-xZzW9g/linked-parent` | `C:/coding/py/line game/local_artifacts/alignment-20261031/wechat-final-01/working/tmp/wechat-service-package-test-xZzW9g/candidate` | 目标可达 |
| `local_artifacts/alignment-20261031/wechat-final-source-20261101-r2/working/tmp/wechat-service-package-test-pFjUGv/linked-package/service` | `C:/coding/py/line game/local_artifacts/alignment-20261031/wechat-final-source-20261101-r2/working/tmp/wechat-service-package-test-pFjUGv/candidate/service` | 目标可达 |
| `local_artifacts/alignment-20261031/wechat-final-source-20261101-r2/working/tmp/wechat-service-package-test-pFjUGv/linked-parent` | `C:/coding/py/line game/local_artifacts/alignment-20261031/wechat-final-source-20261101-r2/working/tmp/wechat-service-package-test-pFjUGv/candidate` | 目标可达 |
| `local_artifacts/alignment-20261031/wechat-final-source-20261101/working/tmp/wechat-service-package-test-WFJnIK/linked-package/service` | `C:/coding/py/line game/local_artifacts/alignment-20261031/wechat-final-source-20261101/working/tmp/wechat-service-package-test-WFJnIK/candidate/service` | 目标可达 |
| `local_artifacts/alignment-20261031/wechat-final-source-20261101/working/tmp/wechat-service-package-test-WFJnIK/linked-parent` | `C:/coding/py/line game/local_artifacts/alignment-20261031/wechat-final-source-20261101/working/tmp/wechat-service-package-test-WFJnIK/candidate` | 目标可达 |
| `local_artifacts/alignment-20261031/wechat-v3-final-01/working/tmp/wechat-service-package-test-wFd50m/linked-package/service` | `C:/coding/py/line game/local_artifacts/alignment-20261031/wechat-v3-final-01/working/tmp/wechat-service-package-test-wFd50m/candidate/service` | 目标可达 |
| `local_artifacts/alignment-20261031/wechat-v3-final-01/working/tmp/wechat-service-package-test-wFd50m/linked-parent` | `C:/coding/py/line game/local_artifacts/alignment-20261031/wechat-v3-final-01/working/tmp/wechat-service-package-test-wFd50m/candidate` | 目标可达 |
| `local_artifacts/all-platform-sync-20261026/itch/node_modules` | `C:/Users/zcz/.codex/worktrees/lifeline-itch-release/line game/itch/node_modules` | 目标不可达 |
| `local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-drGiiN/linked-package/service` | `C:/coding/py/line game/local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-drGiiN/candidate/service` | 目标可达 |
| `local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-drGiiN/linked-parent` | `C:/coding/py/line game/local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-drGiiN/candidate` | 目标可达 |
| `local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-gIJfzO/linked-package/service` | `C:/coding/py/line game/local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-gIJfzO/candidate/service` | 目标可达 |
| `local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-gIJfzO/linked-parent` | `C:/coding/py/line game/local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-gIJfzO/candidate` | 目标可达 |
| `local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-k9S0bJ/linked-package/service` | `C:/coding/py/line game/local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-k9S0bJ/candidate/service` | 目标可达 |
| `local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-k9S0bJ/linked-parent` | `C:/coding/py/line game/local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-k9S0bJ/candidate` | 目标可达 |
| `local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-wg7w2N/linked-package/service` | `C:/coding/py/line game/local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-wg7w2N/candidate/service` | 目标可达 |
| `local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-wg7w2N/linked-parent` | `C:/coding/py/line game/local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-wg7w2N/candidate` | 目标可达 |
| `local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-yvf8LZ/linked-package/service` | `C:/coding/py/line game/local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-yvf8LZ/candidate/service` | 目标可达 |
| `local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-yvf8LZ/linked-parent` | `C:/coding/py/line game/local_artifacts/all-platform-sync-20261026/local_artifacts/wechat-service-package-test-yvf8LZ/candidate` | 目标可达 |
| `local_artifacts/all-platform-sync-20261026/mobile/harmony/node_modules/@ohos/hvigor` | `C:/Users/zcz/.codex/worktrees/lifeline-mobile/line game/mobile/local_artifacts/harmony-native-20261022-01/tools/command-line-tools/hvigor/hvigor` | 目标不可达 |
| `local_artifacts/all-platform-sync-20261026/mobile/harmony/node_modules/@ohos/hvigor-ohos-plugin` | `C:/Users/zcz/.codex/worktrees/lifeline-mobile/line game/mobile/local_artifacts/harmony-native-20261022-01/tools/command-line-tools/hvigor/hvigor-ohos-plugin` | 目标不可达 |
| `local_artifacts/all-platform-sync-20261026/mobile/ios-candidate/node_modules` | `C:/Users/zcz/.codex/worktrees/ios-softcopyright-prep/line game/mobile/ios-app-current-web-sync-20261023/node_modules` | 目标不可达 |
| `local_artifacts/all-platform-sync-20261026/mobile/node_modules` | `C:/Users/zcz/.codex/worktrees/lifeline-mobile/line game/mobile/node_modules` | 目标不可达 |
| `local_artifacts/all-platform-sync-20261026/node_modules` | `C:/Users/zcz/.codex/worktrees/lifeline-steam-m1/line game/node_modules` | 目标不可达 |
| `local_artifacts/hex-v4-recovery-1792559722124/killed-arena-alias` | `C:/coding/py/line game/local_artifacts/hex-v4-recovery-1792559722124/arenas/killed` | 目标可达 |
| `local_artifacts/hex-v4-recovery-1792559841296/killed-arena-alias` | `C:/coding/py/line game/local_artifacts/hex-v4-recovery-1792559841296/arenas/killed` | 目标可达 |
| `local_artifacts/hex-v5-recovery-1792561360146/killed-arena-alias` | `C:/coding/py/line game/local_artifacts/hex-v5-recovery-1792561360146/arenas/killed` | 目标可达 |
| `local_artifacts/multi-start-mobile/mobile/node_modules` | `C:/Users/zcz/.codex/worktrees/lifeline-mobile/line game/mobile/node_modules` | 目标不可达 |
| `local_artifacts/multi-start-steam/node_modules` | `C:/Users/zcz/.codex/worktrees/lifeline-steam-m1/line game/node_modules` | 目标不可达 |
| `local_artifacts/multiplayer-20261023/heuristic-assembly-fixture-v1-r2/physical-alias/junction` | `C:/coding/py/line game/local_artifacts/multiplayer-20261023/heuristic-assembly-fixture-v1-r2/physical-alias/original` | 目标可达 |
| `local_artifacts/multiplayer-20261023/heuristic-assembly-fixture-v2-r2/physical-alias/junction` | `C:/coding/py/line game/local_artifacts/multiplayer-20261023/heuristic-assembly-fixture-v2-r2/physical-alias/original` | 目标可达 |
| `local_artifacts/multiplayer-20261023/heuristic-assembly-fixture-v2-r3/physical-alias/junction` | `C:/coding/py/line game/local_artifacts/multiplayer-20261023/heuristic-assembly-fixture-v2-r3/physical-alias/original` | 目标可达 |
| `local_artifacts/neural-verifier-adapter-recovery-1792518776021/arena-alias` | `C:/coding/py/line game/local_artifacts/neural-arena-v2-recovery-1792517887310/clean` | 目标可达 |
| `local_artifacts/project-layout-20261026/fresh-layout-smoke/core algorithm/research` | `C:/coding/py/line game/local_artifacts/project-layout-20261026/fresh-layout-smoke/research` | 目标可达 |
| `local_artifacts/project-layout-20261026/fresh-layout-smoke/docs` | `C:/coding/py/line game/local_artifacts/project-layout-20261026/fresh-layout-smoke/working/docs` | 目标可达 |
| `local_artifacts/project-layout-20261026/fresh-layout-smoke/output` | `C:/coding/py/line game/local_artifacts/project-layout-20261026/fresh-layout-smoke/working/output` | 目标可达 |
| `local_artifacts/project-layout-20261026/fresh-layout-smoke/softcopyright` | `C:/coding/py/line game/local_artifacts/project-layout-20261026/fresh-layout-smoke/working/softcopyright` | 目标可达 |
| `local_artifacts/project-layout-20261026/fresh-layout-smoke/tasks` | `C:/coding/py/line game/local_artifacts/project-layout-20261026/fresh-layout-smoke/working/task` | 目标可达 |
| `local_artifacts/project-layout-20261026/fresh-layout-smoke/tmp` | `C:/coding/py/line game/local_artifacts/project-layout-20261026/fresh-layout-smoke/working/tmp` | 目标可达 |
| `local_artifacts/project-layout-20261026/fresh-layout-smoke/working/local_artifacts` | `C:/coding/py/line game/local_artifacts/project-layout-20261026/fresh-layout-smoke/local_artifacts` | 目标可达 |
| `local_artifacts/r4_fresh_install_20260910_agent_b/python/cpython-3.10-windows-x86_64-none` | `C:/coding/py/line game/local_artifacts/r4_fresh_install_20260910_agent_b/python/cpython-3.10.20-windows-x86_64-none` | 目标可达 |
| `local_artifacts/three-v4-verifier-adapter-recovery-1792551421135/arena-alias` | `C:/coding/py/line game/local_artifacts/three-player-v4-recovery-1792551305201/clean` | 目标可达 |
| `local_artifacts/three-v4-verifier-adapter-recovery-1792554769786/arena-alias` | `C:/coding/py/line game/local_artifacts/three-player-v4-recovery-1792551576977/clean` | 目标可达 |
| `mobile/android/project` | `C:/Users/zcz/.codex/worktrees/lifeline-mobile/line game/mobile` | 目标不可达 |
| `mobile/harmonyos/project` | `C:/Users/zcz/.codex/worktrees/lifeline-mobile/line game/mobile` | 目标不可达 |
| `mobile/ios/project` | `C:/Users/zcz/.codex/worktrees/ios-softcopyright-prep/line game/mobile` | 目标不可达 |
| `output` | `C:/coding/py/line game/working/output` | 目标可达 |
| `platform/itch/project` | `C:/Users/zcz/.codex/worktrees/lifeline-itch-release/line game/itch` | 目标不可达 |
| `platform/steam/project` | `C:/Users/zcz/.codex/worktrees/lifeline-steam-m1/line game` | 目标不可达 |
| `platform/taptap/project` | `C:/Users/zcz/.codex/worktrees/lifeline-taptap/line game/mobile` | 目标可达 |
| `softcopyright` | `C:/coding/py/line game/working/softcopyright` | 目标可达 |
| `tasks` | `C:/coding/py/line game/working/task` | 目标可达 |
| `tmp` | `C:/coding/py/line game/working/tmp` | 目标可达 |
| `wechat/project` | `C:/Users/zcz/.codex/worktrees/wechat-minigame/line game/wechat` | 目标可达 |
| `working/archives/ai-search-publish` | `C:/coding/py/line game/line-game-ai-search-publish-20260910` | 目标可达 |
| `working/local_artifacts` | `C:/coding/py/line game/local_artifacts` | 目标可达 |
| `working/tmp/board-topology-web-sync-20261027/bridge-stage/tools` | `C:/coding/py/line game/working/tmp/board-topology-web-sync-20261027/tools` | 目标可达 |
| `working/tmp/board-topology-web-sync-20261027/bridge-stage/web前端` | `C:/coding/py/line game/working/tmp/board-topology-web-sync-20261027/candidate-frontend` | 目标可达 |
| `working/tmp/board-topology-web-sync-20261027/web前端` | `C:/coding/py/line game/working/tmp/board-topology-web-sync-20261027/candidate-frontend` | 目标可达 |
| `working/tmp/wechat-fix-20261030/wechat/ci/node_modules` | `C:/Users/zcz/.codex/worktrees/unified-web-mini-20261029/line game/wechat/ci/node_modules` | 目标可达 |
| `working/tmp/wechat-fix-20261030/wechat/minigame/node_modules` | `C:/Users/zcz/.codex/worktrees/unified-web-mini-20261029/line game/wechat/minigame/node_modules` | 目标可达 |

#### 9.6 检测到的嵌套 Git 入口

下表依据物理目录中存在 `.git` 入口识别，不等于每个 checkout 当前已能被 Git 正常使用，也不是删除或合并建议。

| 嵌套入口 | 文件总数 | 逻辑大小 |
| --- | ---: | ---: |
| `line-game-ai-search-publish-20260910/` | 302 | 11.67 MiB |
| `local_artifacts/all-platform-sync-20261026/` | 9,146 | 1.59 GiB |
| `local_artifacts/all-platform-sync-20261026/working/local_artifacts/replay-undo-reconstructed/` | 93 | 2.37 MiB |
| `local_artifacts/base-search-worktree/` | 332 | 33.20 MiB |
| `local_artifacts/board-shapes-release-20261021/patch-reconstruction/` | 105 | 19.48 MiB |
| `local_artifacts/board-shapes-release-20261021/patch-reconstruction-lf/` | 105 | 19.46 MiB |
| `local_artifacts/d20-recovery-worktree/` | 414 | 15.69 MiB |
| `local_artifacts/mechanism-diagnostics-worktree/` | 628 | 114.41 MiB |
| `local_artifacts/multi-start-integrated-base/` | 1,633 | 28.38 MiB |
| `local_artifacts/multi-start-itch/` | 2,727 | 167.14 MiB |
| `local_artifacts/multi-start-merge-base/` | 496 | 17.34 MiB |
| `local_artifacts/multi-start-mobile/` | 2,256 | 178.40 MiB |
| `local_artifacts/multi-start-steam/` | 1,076 | 501.60 MiB |
| `local_artifacts/multi-start-wechat/` | 1,408 | 85.43 MiB |
| `local_artifacts/multi-start-worktree/` | 1,699 | 31.64 MiB |
| `local_artifacts/r4_fresh_install_20260910_agent_b/subject/` | 403 | 15.62 MiB |
| `local_artifacts/submissionv5_subject_0970f367/` | 384 | 14.67 MiB |
| `local_artifacts/submissionv5_subject_ba92ee77/` | 389 | 14.74 MiB |
| `local_artifacts/submissionv6_subject_2f4872c/` | 442 | 18.07 MiB |
| `local_artifacts/supplement-clean-copy-worktree/` | 962 | 50.36 MiB |
| `local_artifacts/targeted-history-witness-worktree/` | 430 | 15.84 MiB |
| `local_artifacts/topology-wechat-release/` | 1,321 | 124.04 MiB |
| `local_artifacts/web-ai-correctness-worktree/` | 292 | 11.55 MiB |
| `local_artifacts/web-security-hardening-worktree/` | 303 | 11.70 MiB |
| `working/tmp/r3-baseline-test/` | 956 | 22.73 MiB |
| `working/tmp/r3-closure-isolated/` | 997 | 25.07 MiB |
| `working/tmp/topology-web-r3/` | 995 | 23.45 MiB |
| `working/tmp/topology-web-r3-full/` | 995 | 23.45 MiB |
| `working/tmp/wechat-fix-20261030/` | 2,124 | 227.84 MiB |

#### 9.7 清单分类口径

CSV 的类别用于检索，不是完成度或重要性评分。被识别为依赖 / 缓存的项仍可能属于候选资源闭包；nested checkout 的逐项 Git 归属还要在其自身仓库核对。

| 文件类别 | 文件数 |
| --- | ---: |
| 依赖或缓存目录 | 250,721 |
| 本地产物或工作副本 | 247,732 |
| 研究代码或材料 | 28,389 |
| Git 内部元数据 | 7,124 |
| 其他源码或文件 | 1,998 |
| 文档、任务或技能 | 1,747 |

完整清单包含实际文件名，未读取任何文件正文；核心用途说明来自另行阅读的入口、规范、源码和报告。
<!-- INVENTORY_RESULTS_END -->
