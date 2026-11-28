# LIFELINE 全目录与文件内容索引

本文件是[Claude 全项目交接文档](CLAUDE_HANDOFF_2026-11-23.md)的组成部分，应一起交给 Claude。范围为 `C:/coding/py/line game` 的全部物理内容，以及目录链接所指平台工程的入口关系。主文档解释产品与研究，这里解释每类文件承担什么职责、应从哪里继续阅读。

清点包含隐藏项、Git 忽略项、实验产物、依赖、数据库和 Git 元数据。对目录链接记录真实目标和可达性，不递归穿越，避免循环和重复统计。逐文件清单仅含路径、类型、大小、类别和归属等元数据，没有读取或复制数据库、私钥、凭据的内容。目录扫描是一个时间区间内的观察，不是对活跃文件系统的原子快照。

## 1. 如何使用这份交接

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

## 2. 根目录全部入口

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

## 3. Web 产品与服务逐层说明

### 3.1 `web/web前端/`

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

### 3.2 `web/web后端/`

主目录当前有 `server.py`、`game_router.py`、`database.py`、`models.py`、`board_validation.py`、`online_bots.py`、`training_contributions.py`、`contribution_asgi.py`、敏感词过滤文件与依赖清单。账号 / JWT、房间、动作和恢复属于服务职责；独立 collector 使棋谱收件与主游戏服务可以分开部署。

较新整合树另有 `wechat_online.py`、`wechat_ladder.py`、`wechat_ladder_v1.py`、`wechat_glicko2.py` 等共享服务与天梯实现。排位 AI 在服务器执行并验证结果，配置和源码身份会参与对手身份；普通离线练习不能自行伪装为排位结果。

主目录还保存恢复版或测试数据库及 journal。它们是本地状态，不能纳入普通 Git 提交或公开交接正文，也不能因文件名含 test 就直接覆盖。服务启动前查实际配置、数据文件和端口。

### 3.3 `web/tools/`、`web/tests/` 与 `web/start/`

- `tools/` 是产品工程工具集合：造数、训练、arena、模型导出、Worker 打包、数据验证、恢复监督、网页候选组装、发布和资源核验等。工具名带 run / deploy / supervise 时先读参数与副作用。
- `tools/configs/` 固定各轮训练、对手池、采样、搜索和预算配置。很多是历史或草稿，不能随意拿日期最新的配置启动长任务。
- `tools/experiments/` 保存搜索、启发式、Worker、几何和推理候选及 manifest。隔离候选与生产依赖分开，采用前要验证真实入口和强度。
- `tools/tests/` 是工程工具本身的检查；`web/tests/` 是 Python 服务、房间、设置、贡献、拓扑与协议测试。
- `start/` 中有 PowerShell / BAT 启动入口；`web/README.md` 提供最短启动与模型资源说明，但其较早双人 / 三人表述不能代替新人数范围。
- `web/备案/` 包含站点 / 备案相关材料，部分子目录存放 TLS 证书束与私钥。索引只列元数据，私钥内容不读取、不复制、不提交。

## 4. Python 原型与规则实现

`core algorithm/` 保存游戏由早期实现发展而来的来源，也保留后续 Python 修复和跨语言测试。

- `triangular_game.py`：Pygame 原型、规则和显示。当前文件已有领土、起点与拓扑相关演进，仍需对照其自身合同。
- `algorithm-requirements.md`：明确限定 Python / Pygame legacy lineage 的算法说明；包含逻辑图 / 物理占点分离、攻击清理和领土算法。它不是当前全部 Web 规则的统一规范。
- `board_topology.py`：本入口目录存在的 Python 拓扑实现，上一版较新整合工作树未见同名文件；移植前核对归属。
- 根部 `test_*.py`：拓扑、跨语言合同、起点保护、最近落子和领土显示等检查。
- `AI/ai_engine.py`：Minimax、Alpha-Beta、排序和启发式；`ai_game.py` 管理 AI 回合与候选，`main_ai.py` 启动示例，`test_ai_headless.py` 做无窗口检查。
- `AI/README.md`、`AI_CODING_SUMMARY.md`、`minimax_ai_plan.md`：启动、历史实现与原计划。旧深度和候选截断不是最新教师合同。
- `research` 是指向根 `research/` 的链接；`__pycache__` 是 Python 缓存。

## 5. 研究、论文与科学证据逐层说明

### 5.1 `research/iclr2027/` 中的代码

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

### 5.2 协议、证据与结果

- 根 `D1_...` 至 D20 相关文档不是按日期命名的普通教程，而是研究阶段、合同、门槛、结果和后续修订。先找到目标实验的协议、manifest、source identity，再查同身份的结果。
- `ENVIRONMENT.md`、`BASELINES.md`：状态、动作、奖励、观察、搜索与比较接口。
- `state_aliasing/`：可达状态配对、自然 Superko witness 和搜索报告；同占点、同 mask-free 表示、同完整观察是不同命题。
- `results/formal/`：正式协议的 task bundle、执行台账、聚合表与对应本地产物。只有满足该协议验证条件的结果才能称相应正式结论。
- `results/validation/`：验证器输出、来源绑定、校验和审计。历史 PASS 绑定其输入和版本，不自动覆盖新状态。
- `results/smoke/` 与 `results/pilot/`：流程 / 小规模实验输出，不能混入正式统计。
- `reviews/`：内部审阅、反方检查、逐 seed / 轨迹审计等；独立程序或 agent 检查不等于外部同行评审。
- `requirements-*.lock.txt`、环境收据：冻结软件身份，不能据此保证新机器已成功安装或完整复现实验。

科研接手必读 `D1_research_contract.md`、`ENVIRONMENT.md`、目标阶段协议、`results/README.md`、对应 `CLAIM_EVIDENCE_LIMITATION` 和最新补充台账。保留 negative / inconclusive / fail-closed 结果，未验证的 D20 或泛化数据不补进论文。

### 5.3 论文与补充材料

- `paper/main.tex`、`references.bib`、`figures/` 与样式文件：ICLR 格式论文来源；PDF、QA 和审查由准确哈希绑定，编译成功不等于可投稿。
- `paper/CLAIM_EVIDENCE_LIMITATION_V*.md`：各代主张与证据边界，旧版本保留。已看到 v6 和后续 post-D20 收尾计划；不能停留在 README 指向的旧 v3。
- `paper/aaai2027/`：AAAI 方向的内容重构稿。其 README 将重点转向可审计规则—状态 benchmark 与诊断协议，并明确当时尚非正式 AAAI 模板投稿成品。
- `submission_checks/`：匿名性、PDF、来源、审阅与提交门槛资料；其存在不是已提交的证明。
- `supplement/`、`supplement_tools/`：补充材料变更说明、白名单构建与验证工具；候选包、作者批准和正式提交分开。
- `paper/local_artifacts/`、`paper/tmp/`、研究根下 `tmp*`、日志和检查点：本地输出、审查或测试执行树。逐项按来源识别，不批量覆盖或清除。

## 6. 平台工程、宿主和发行入口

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

## 7. `working/` 的全部类别

### 7.1 文档与任务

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

### 7.2 工具、宿主、产物与技能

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

## 8. 本地产物、历史副本与链接的阅读方式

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

## 9. 自动清点结果

下方内容由本次只读目录枚举生成。目录大小按文件逻辑长度相加，链接不展开；生成清单自身的三个输出排除在扫描计数之外，脚本与当时已存在的交接文件仍作为普通条目记录。

<!-- INVENTORY_RESULTS_START -->
扫描区间：**2026-11-23 13:49:56–13:57:47，America/New_York**。

扫描到 **537,711 个文件、87,637 个子目录、65 个链接，读取错误 0**。文件逻辑长度合计 119,820,007,247 字节（111.59 GiB），不等同去重后的磁盘占用。

逐文件 CSV 经再次流式核对，文件数、目录数、链接数与字节和均和扫描摘要一致。目录 JSON 有根目录及全部子目录记录。该核对只验证清单内部一致性，不是游戏功能、科研结论或每个文件内容的审计。

本次后续生成的目录说明、紧凑收据与生成脚本，以及扫描后继续修改的交接正文，属于本次交付增量，不反写成扫描时已经存在的内容。原始扫描清单保持固定。

### 9.1 顶层实体目录汇总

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

### 9.2 产品、研究、宿主与资料的目录分解

#### `core algorithm/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `core algorithm/AI/` | 7 | 0 | 0 | 54.93 KiB |
| `core algorithm/__pycache__/` | 14 | 0 | 0 | 487.42 KiB |

#### `web/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `web/start/` | 2 | 0 | 0 | 2.67 KiB |
| `web/tests/` | 26 | 1 | 0 | 328.58 KiB |
| `web/tools/` | 700 | 3 | 0 | 7.11 MiB |
| `web/web前端/` | 560 | 19 | 0 | 25.39 MiB |
| `web/web后端/` | 26 | 1 | 0 | 597.13 KiB |
| `web/备案/` | 8 | 1 | 0 | 3.25 MiB |

#### `web/web前端/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `web/web前端/assets/` | 34 | 3 | 0 | 17.74 MiB |
| `web/web前端/guide/` | 26 | 3 | 0 | 1.41 MiB |
| `web/web前端/tests/` | 405 | 10 | 0 | 4.02 MiB |

#### `web/web前端/assets/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `web/web前端/assets/research-ai/` | 33 | 2 | 0 | 17.74 MiB |

#### `web/web前端/guide/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `web/web前端/guide/guide-images/` | 6 | 0 | 0 | 842.67 KiB |
| `web/web前端/guide/interesting/` | 14 | 0 | 0 | 502.51 KiB |
| `web/web前端/guide/rule/` | 4 | 0 | 0 | 93.06 KiB |

#### `web/tools/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `web/tools/configs/` | 62 | 0 | 0 | 89.03 KiB |
| `web/tools/experiments/` | 342 | 0 | 0 | 4.01 MiB |
| `web/tools/tests/` | 1 | 0 | 0 | 6.17 KiB |

#### `mobile/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `mobile/android/` | 1 | 0 | 1 | 179 B |
| `mobile/harmonyos/` | 1 | 0 | 1 | 192 B |
| `mobile/ios/` | 1 | 0 | 1 | 224 B |
| `mobile/local_artifacts/` | 1 | 2 | 0 | 6.61 KiB |

#### `platform/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `platform/itch/` | 1 | 0 | 1 | 156 B |
| `platform/steam/` | 1 | 0 | 1 | 206 B |
| `platform/taptap/` | 1 | 0 | 1 | 172 B |

#### `research/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `research/iclr2027/` | 28,389 | 6,726 | 0 | 45.90 GiB |

#### `research/iclr2027/`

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

#### `research/iclr2027/lifeline_rl/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `research/iclr2027/lifeline_rl/agents/` | 9 | 0 | 0 | 37.44 KiB |
| `research/iclr2027/lifeline_rl/alphazero/` | 11 | 0 | 0 | 202.32 KiB |
| `research/iclr2027/lifeline_rl/model_free/` | 4 | 0 | 0 | 34.58 KiB |

#### `research/iclr2027/results/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `research/iclr2027/results/..d19-v2-runner-test-c663e13106f9402ca2e3a72ca8fd81f0.zr1kzbh4/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/results/formal/` | 8,832 | 6,370 | 0 | 3.24 GiB |
| `research/iclr2027/results/pilot/` | 18,821 | 95 | 0 | 42.58 GiB |
| `research/iclr2027/results/smoke/` | 150 | 73 | 0 | 7.10 MiB |
| `research/iclr2027/results/validation/` | 38 | 0 | 0 | 34.08 MiB |

#### `research/iclr2027/results/formal/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `research/iclr2027/results/formal/d13/` | 6 | 1 | 0 | 905.28 KiB |
| `research/iclr2027/results/formal/d14_d16/` | 2,146 | 1,085 | 0 | 745.89 MiB |
| `research/iclr2027/results/formal/d17_d19/` | 1,080 | 613 | 0 | 836.19 MiB |
| `research/iclr2027/results/formal/d18_v3/` | 5,600 | 4,667 | 0 | 1.69 GiB |

#### `research/iclr2027/paper/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `research/iclr2027/paper/aaai2027/` | 4 | 0 | 0 | 492.36 KiB |
| `research/iclr2027/paper/figures/` | 7 | 0 | 0 | 565.70 KiB |
| `research/iclr2027/paper/local_artifacts/` | 0 | 0 | 0 | 0 B |
| `research/iclr2027/paper/tmp/` | 165 | 16 | 0 | 37.37 MiB |

#### `working/`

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

#### `working/docs/`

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

#### `working/docs/archive/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/docs/archive/course-demo/` | 4 | 0 | 0 | 58.92 KiB |
| `working/docs/archive/engineering/` | 1 | 0 | 0 | 31.52 KiB |
| `working/docs/archive/web/` | 3 | 0 | 0 | 40.59 KiB |

#### `working/docs/maintenance/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/docs/maintenance/alignment-20261031/` | 81 | 0 | 0 | 2.34 MiB |

#### `working/docs/plans/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/docs/plans/board-topology-20261026/` | 1 | 0 | 0 | 23.10 KiB |
| `working/docs/plans/ultimate-ai-20261025/` | 2 | 0 | 0 | 34.78 KiB |

#### `working/docs/verification/`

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

#### `working/task/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/task/alignment-20261031/` | 3 | 0 | 0 | 29.81 KiB |
| `working/task/board-topology-20261026/` | 21 | 0 | 0 | 221.21 KiB |
| `working/task/multi-start/` | 2 | 0 | 0 | 31.10 KiB |
| `working/task/wechat-topology-fix-20261030/` | 1 | 0 | 0 | 9.68 KiB |

#### `working/platform-hosts/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/platform-hosts/desktop/` | 65 | 10 | 0 | 745.85 KiB |
| `working/platform-hosts/itch/` | 19 | 4 | 0 | 94.92 KiB |
| `working/platform-hosts/mobile/` | 236 | 82 | 0 | 2.61 MiB |

#### `working/ios/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/ios/alignment-20261031/` | 19 | 12 | 0 | 28.60 KiB |

#### `working/output/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/output/pdf/` | 1 | 0 | 0 | 726.44 KiB |

#### `working/skills/`

| 目录 | 文件总数 | 子目录总数 | 链接数 | 逻辑大小 |
| --- | ---: | ---: | ---: | ---: |
| `working/skills/lifeline-dev/` | 9 | 2 | 0 | 60.08 KiB |

### 9.3 本地产物的全部一级子目录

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

### 9.4 临时工作目录的全部一级子目录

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

### 9.5 全部链接与真实目标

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

### 9.6 检测到的嵌套 Git 入口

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

### 9.7 清单分类口径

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
