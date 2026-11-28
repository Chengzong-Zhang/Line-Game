# 自定义、随机与拓扑棋盘任务清单

关联：[计划](plan.md) · [调研](../../docs/plans/board-topology-20261026/research.md)。日期：2026-10-26。本文件起初是实施检查单；2026-10-27 的现场状态见下文，未完成的环境验收不因代码通过而勾除。

v2 优先规则：使用 [多智能体执行手册](parallel-execution.md) 的并行派工依赖；本清单中的“依赖”默认指**集成／验收依赖**，不禁止子模块依据冻结接口及 fixtures 提前开发。用户已确认任意边界单位小边带方向配对、分量计分与简单附着，不重新逐阶段求确认。R01–R04 全部休眠，本轮不执行。

每项以一个可独立审查的切片为单位，优先控制在 1–5 个实现／测试文件。若实际超过一次专注会话，实施前继续拆分，不把“适配所有平台”作为一个提交。新模块和 `verify-*-v1.mjs` 文件名均为拟定名称，并非现有成果。

## 2026-10-27 实施状态说明

P0 已完成。P1–P4 已达到 Web 核心和 Node 集成验证，并补有有限的真实 Chrome 证据；P5 完成了可执行代码、Node/Python 契约层和基础双浏览器 Torus 路径。所有尚缺的完整局、复盘、联机投票/长断线和微信设备证据仍按对应任务保留，不因代码通过而勾除。P6/P7 继续休眠。详见 [执行状态](EXECUTION-STATUS.md) 与 [最终验证记录](FINAL-VERIFICATION.md)。

### 当前任务账本（源码状态 + 最终证据）

这里的 `integrated` 表示源码和相应 Node/Python 契约已通过，不等于浏览器或设备验收；原任务条目保留 `[ ]` 是为了保留其完整验收条件。

| 任务 | 当前状态 | 已有证据与保留缺口 |
| --- | --- | --- |
| T01–T02 | verified | 规则、格式、资源界限、固定样例和错误契约已冻结。 |
| T03–T10 | integrated | 旧板适配、凹盘、路径、领地、编辑器、起点、状态/回放均有入口和契约回归；T11 的真实完整自定义局仍待。 |
| T11 | browser-partial | 自定义凹边界已在 Chrome 录入、撤销、闭合、编译、开局；盘外拒绝通过。合法候选浏览器点击与完整终局/复盘/导出/恢复/悔棋尚未作为闭环确认。 |
| T12–T13 | integrated | `random-board-v1` 的确定性、约束、失败预算、起点和 frozen seeds 通过。 |
| T14 | browser-partial | 固定 seed 已在 Chrome 生成、开局、实际落子并导出棋谱；随机设置、完整定义和状态编码已接入。导入/复盘闭环仍待，文件选择器中断不计作导入失败。 |
| T15–T21 | integrated | 任意方向单位边配对、商点/流形拒绝、有限射线、多路径、跨缝绘制和完整状态恢复通过。 |
| T22 | browser-partial | Cylinder/Möbius 均有开局、合法规范点和盘外拒绝；完整终局、导出/恢复仍待。 |
| T23–T25 | integrated | Torus/Klein 无真实边界、定向性、离散闭曲面计分与切口独立性均有回归。 |
| T26 | browser-partial | Klein 两次 PASS 终局、悔棋和刷新恢复已实测；不可推断四种曲面均有完整局/复盘。 |
| T27 | integrated | AI 请求的 boardHash/revision/player/合法步防护和 `topology-generic` 路由通过。 |
| T28 | verified boundary | Hint 使用 canonical ID 并拒绝过期结果；拓扑局故意取消旧矩阵领土 Worker、同步精确计分，不声称有独立 topology TerritoryWorker。 |
| T29 | integrated | 通用 AI 的合法行动、PASS、取消/恢复与固定形状模型拒绝通过；未做强度结论。 |
| T30–T31 | integrated | 服务端 canonical 定义/哈希校验、capability 协商、vertexId 与重连前置检查通过。 |
| T32 | browser-partial | 双浏览器 Torus 已验建房、加入、canonical 落子、刷新重连；悔棋投票、完整终局/复盘、长断线未验。 |
| T33–T34 | limited parity | Python 对定义/哈希/领地/`seamPathWitness`/恢复的 30 项组合测试通过；未独立镜像攻击、切断或三点限制。 |
| T35 | device-pending | 微信独立工作树未同步拓扑输入；未构建、开发者工具或真机验收。 |
| T36 | verified | 双语教学与规则/操作文案检查通过。 |
| T37 | automated-verified | 指南同步检查和内容检查通过；因 T32/T35 的环境缺口，P5 不能称为全平台完成。 |

目录缩写只用于本清单：`FE = web/web前端/`，`TEST = web/web前端/tests/`，`BE = web/web后端/`，`PY = core algorithm/`。相对路径从仓库根目录执行。

## 复用的验证命令

| 编号 | 完整命令 | 状态 |
|---|---|---|
| V0 | `node web/web前端/tests/verify-board-shapes.mjs` | 2026-10-27 通过 |
| V1 | `node web/web前端/tests/verify-board-definition-v1.mjs` | 2026-10-27 通过 |
| V2 | `node web/web前端/tests/verify-custom-board-v1.mjs` | 2026-10-27 通过 |
| V3 | `node web/web前端/tests/verify-board-editor-v1.mjs` | 2026-10-27 通过 |
| V4 | `node web/web前端/tests/verify-random-board-v1.mjs` | 2026-10-27 通过 |
| V5 | `node web/web前端/tests/verify-board-topology-v1.mjs` | 2026-10-27 通过 |
| V6 | `node web/web前端/tests/verify-board-paths-v1.mjs` | 2026-10-27 通过 |
| V7 | `node web/web前端/tests/verify-surface-territory-v1.mjs` | 2026-10-27 通过 |
| V8 | `node web/web前端/tests/verify-topology-state-v1.mjs` | 2026-10-27 通过 |
| V9 | `node web/web前端/tests/verify-topology-ai-v1.mjs` | 2026-10-27 通过 |
| V10 | `node web/web前端/tests/verify-topology-online-v1.mjs` | 2026-10-27 通过（Node/mock 协议层） |
| V11 | `C:\Users\zcz\anaconda3\python.exe -m pytest web/tests/test_topology_settings.py -q` | 2026-10-27 通过（12 passed，同步层） |
| V12 | `C:\Users\zcz\anaconda3\python.exe -m pytest "core algorithm/test_board_topology.py" -q` | 2026-10-27 通过；跨语言合同另有 29 项组合证据 |

不得创建只有导入成功或镜像实现的空验收脚本；每个新脚本使用手算样例或独立参考模型验证行为。后续命令新增 flags 或拆分文件时同步本表。

## P0：规则与例子

### T01 — 固定新棋盘的玩法样例

- [x] 定义凹板、圆柱、莫比乌斯、环面单绕圈／双绕圈、同端点双路径等最小样例，写出手工期望。
- [x] 确定真实边界、盘外中断、射线停止、自动多连接、认输后的计分候选；记录尚未接受的备选方案。
- 验证：逐样例人工复核；不得把示意图当运行结果。
- 依赖：无。涉及：新增 `working/docs/product/topology/RULES-DRAFT.md`、`EXAMPLES.md`、本计划（3 文件）。

### T02 — 固定表示契约与资源边界

- [x] 写清点／边／面出现、商类、方向运输、样本权重、路径 ID、boardHash 与版本协商。
- [x] 区分产品曲面模式与有限二维 CW 实验室格式；记录规模／解析／生成预算和目标设备。
- 验证：例子可以无歧义地表达；同端点多路径和非定向粘合没有被数据格式丢掉。
- 依赖：T01。涉及：新增 `working/docs/product/topology/BOARD-FORMAT.md`、`ACCEPTANCE.md`（2 文件）。

**检查点 C0：** 主智能体按已确认需求核对规则样例、接口与边界，再放行并行切片；不修改旧 v3 解释，不设置重复用户批准门槛。

## P1：一个完整的自定义平面对局

### T03 — 加入棋盘定义与旧板适配

- [ ] 现有 triangle／hexagon 编译出稳定点 ID、邻接与真实边界；保留旧坐标与规则解释。
- 验证：V1、V0；逐点比较旧板结果，检查非法定义明确拒绝。
- 依赖：T02。涉及：`FE/BoardDefinition.js`、`FE/BoardCompiler.js`、`TEST/verify-board-definition-v1.mjs`（3 文件）。

### T04 — 引擎接受一个固定凹棋盘

- [ ] 从定义生成状态和索引，非连续行不误用行偏移；起点有效且规范 ID 不重合。
- 验证：V2；固定凹板可创建对局，非法输入失败后不影响原引擎。
- 依赖：T03。涉及：`FE/GameEngine.js`、`FE/BoardCompiler.js`、`TEST/verify-custom-board-v1.mjs`（3 文件）。

### T05 — 阻止直线穿出棋盘再进入

- [ ] 连线必须包含完整连续格路；盘外段／孔洞不可被过滤后跳过；阻挡保持原语义。
- 验证：V2；至少含一个旧凸板合法、凹板中间缺格时非法的配对反例。
- 依赖：T04。涉及：`FE/BoardPaths.js`、`FE/GameEngine.js`、`TEST/verify-custom-board-v1.mjs`（3 文件）。

**检查点 C1：** 旧板不变；固定凹板合法步可信；还不开放编辑器入口。

### T06 — 自定义板正式计分与旧展示分离

- [ ] 新板不进入三角／六角专用对称变换；正式离散分数与旧板 v3 分量语义一致。
- 验证：V2，以及 `node web/web前端/tests/verify-territory-v2.mjs`、`node web/web前端/tests/verify-territory-v3.mjs`。
- 依赖：T05。涉及：`FE/SurfaceTerritory.js`、`FE/GameEngine.js`、`TEST/verify-custom-board-v1.mjs`（3 文件）。

### T07 — 显示与点击固定凹棋盘

- [ ] 按实际点集与边界计算视图；盘外点击无动作，放大／缩小后的点选一致。
- 验证：V3；Chrome 实际落子，手机尺寸检查边界和按钮。
- 依赖：T06。涉及：`FE/BoardView.js`、`FE/Renderer.js`、`TEST/verify-board-editor-v1.mjs`（3 文件）。

### T08 — 画边界、撤销和闭合预览

- [ ] 沿格线绘制单一简单闭曲线，允许凹形；自交、重复接触、退化有具体反馈；生成规范定义。
- 验证：V3；实际拖画、撤销、取消和重新编辑；开局前可见吸附结果。
- 依赖：T07。涉及：`FE/BoardEditor.js`、`FE/OnlineApp.js`、`FE/index.html`、`FE/styles.css`、`TEST/verify-board-editor-v1.mjs`（5 文件）。

**检查点 C2：** 可以画出并游玩一个凹板；此时只算本地开发闭环，尚未声称可恢复交付。

### T09 — 编辑器起点与设置归一化

- [ ] 起点依地图验证、支持 2–6 席；没有可用布局时拒绝开局；重开不继承上一张板的失效起点。
- 验证：V3，以及 `node web/web前端/tests/verify-starting-points.mjs`。
- 依赖：T08。涉及：`FE/StartingPoints.js`、`FE/OnlineAppState.js`、`FE/GameController.js`、`TEST/verify-board-editor-v1.mjs`（4 文件）。

### T10 — 自定义板存档与棋谱

- [ ] 存完整地图和哈希，导入在隔离引擎验证；旧谱仍使用原版本；失败导入保留当前局。
- 验证：V8，以及 `node web/web前端/tests/verify-local-game-session.mjs`、`node web/web前端/tests/verify-replay-codec.mjs`。
- 依赖：T09。涉及：`FE/LocalGameSession.js`、`FE/ReplayCodec.js`、`FE/GameController.js`、`TEST/verify-topology-state-v1.mjs`（4 文件）。

### T11 — 自定义平面板完整人工验收

- [ ] 完成开局→完整对局→终局→复盘／导出→关闭恢复→悔棋；分别确认正式分数与填色。
- 验证：Chrome 实际操作；`node web/web前端/tests/verify-local-undo.mjs`；记录来源哈希、命令和未验收环境。
- 依赖：T10。涉及：对应小型缺陷文件、紧凑验收记录；每个修复单独切片，不混入其他改动。

**检查点 C3／P1：** 自定义平面板可独立交付；新图暂不冒用旧模型的强度档位。

## P2：有种子的随机格线闭曲线

### T12 — 确定性边界生成

- [ ] 明确 PRNG 与生成器版本；局部边界变化保持简单闭曲线；同 seed／参数生成相同规范结果。
- 验证：V4；冻结若干 seed 的期望哈希，覆盖失败预算和不同 seed；不声称均匀采样。
- 依赖：T03、T11。涉及：`FE/RandomBoard.js`、`TEST/verify-random-board-v1.mjs`（2 文件）。

### T13 — 形状与起点约束

- [ ] 面积、最窄通道、可达性、可选对称性及有效起点筛选；失败有上限和原因。
- 验证：V4；固定边界案例与限定数量的种子批次，记录接受／拒绝分布而非公平性结论。
- 依赖：T12。涉及：`FE/RandomBoard.js`、`FE/StartingPoints.js`、`TEST/verify-random-board-v1.mjs`（3 文件）。

### T14 — 随机设置与分享闭环

- [ ] 玩家可改参数、重抽并预览；导出完整地图；只有开局草稿被修改。
- 验证：V4、V8；Chrome 生成→游玩→导出→导入后一致。
- 依赖：T13、T10。涉及：`FE/BoardEditor.js`、`FE/OnlineAppI18n.js`、`FE/index.html`、`FE/styles.css`（4 文件）。

**检查点 C4／P2：** 自定义与随机棋盘共同使用一套地图格式，旧保存数据仍可用。

## P3：边界粘合、圆柱与莫比乌斯带

### T15 — 任意单位边配对与批量链验证

- [ ] 允许任意位置／方向的两条边界单位格边配对，箭头确定端点对应；链批量展开为单位边对。
- 验证：V5；非相邻、非平行、同一边界环上的合法配对；重复配对、自粘同一边、不等长链、非法端点与方向各有拒绝反例。
- 依赖：T02、T14。涉及：`FE/BoardDefinition.js`、`FE/BoardTopology.js`、`TEST/verify-board-topology-v1.mjs`（3 文件）。

### T16 — 商点、面关联与真实边界

- [ ] 建立规范点等价类与面／边出现；曲面模式检查顶点 link、边界分量、χ、可定向性。
- 验证：V5；圆柱 b=2、莫比乌斯 b=1；三片共边与蝴蝶顶点拒绝；χ 正确但非流形的例子仍拒绝。
- 依赖：T15。涉及：`FE/BoardTopology.js`、`FE/BoardCompiler.js`、`TEST/verify-board-topology-v1.mjs`（3 文件）。

### T17 — 过缝方向与有限射线

- [ ] 六方向转移可逆且保持合法局部格边；反射、旋转与终止条件可追踪；没有无限绕行。
- [ ] 对合法曲率顶点保留其身份；没有唯一延续时停止追线，允许作为符合普通合法性的端点；不按编号择向、不自动分叉。
- 验证：V6；往返方向一致；莫比乌斯标架一周翻转、两周恢复；禁止错误轴坐标反射。
- 依赖：T16、T05。涉及：`FE/BoardPaths.js`、`FE/BoardTopology.js`、`TEST/verify-board-paths-v1.mjs`（3 文件）。

**检查点 C5：** 数学表示与路径可用；只验证了内核，尚未算跨缝玩法完成。

### T18 — 多路径逻辑边与断联

- [ ] 同端点不同路径有独立 ID；逆路径去重；起点连通沿完好逻辑路径计算。
- 验证：V6；切断一条绕行不影响另一条；仅视觉接触不恢复断联。
- 依赖：T17。涉及：`FE/GameEngine.js`、`FE/BoardPaths.js`、`TEST/verify-board-paths-v1.mjs`（3 文件）。

### T19 — 攻击、共享覆盖与自动连接

- [ ] 保留连接所有满足条件己方节点的约定；共享线点、连锁断联、攻击后再连接不丢失路径。
- 验证：V6；路径反例＋现有防守／切断相关回归；每一攻击比较规范点与逻辑路径状态。
- 依赖：T18。涉及：`FE/GameEngine.js`、`FE/BoardPaths.js`、`TEST/verify-board-paths-v1.mjs`（3 文件）。

### T20 — 可操作的粘合与跨缝预览

- [ ] 选择任意两条边界小边或批量链、指定对应方向，展示箭头／编号、特殊顶点与同点副本；路径跨缝分段绘制。
- 验证：V3、V5；Chrome 画边界→配对→落子→跨缝切断；手机触控与色觉辅助。
- 依赖：T19、T08。涉及：`FE/BoardEditor.js`、`FE/BoardView.js`、`FE/Renderer.js`、`FE/OnlineAppI18n.js`、`TEST/verify-board-editor-v1.mjs`（5 文件）。

**检查点 C6：** 圆柱／莫比乌斯本地操作可见；不靠屏幕边缘误判出界。

### T21 — 拓扑路径存档与历史

- [ ] 棋谱、存档与 Superko 所需状态保留路径和地图身份；新旧格式按版本恢复，展示切口不改变棋局。
- 验证：V8；同盘面不同历史不误合并；跨缝攻击后保存、悔棋、重放一致。
- 依赖：T20、T10。涉及：`FE/ReplayCodec.js`、`FE/LocalGameSession.js`、`FE/GameEngine.js`、`TEST/verify-topology-state-v1.mjs`（4 文件）。

### T22 — 有边界曲面完整验收

- [ ] 莫比乌斯与圆柱均能完整终局、导出和恢复；真实边界泛洪与接缝图像分别验收。
- 验证：V5–V8、实际两人本地对局；保存紧凑手序与来源哈希。
- 依赖：T21。涉及：验收 fixture、验收报告（2 文件）；发现缺陷另拆修复。

**检查点 C7／P3：** 交付一个真正可玩的非定向曲面棋盘。

## P4：环面与克莱因瓶

### T23 — 闭曲面预设与校验

- [ ] 环面、克莱因瓶是无真实边界的合法商网格；起点和最低非退化规模经校验。
- 验证：V5；两者 χ=0、b=0，但可定向性不同；小尺寸造成自环／重合时不静默接受。
- 依赖：T22。涉及：`FE/BoardPresets.js`、`FE/BoardTopology.js`、`TEST/verify-board-topology-v1.mjs`（3 文件）。

### T24 — 闭曲面的新计分候选

- [ ] 先审计并复用现有环状／多空腔分量实现和固定回归，再适配闭曲面；己方点始终计数，无敌方的大分量与认输情形有明确答案。
- 验证：V7；独立参考分量遍历、单非分离环、双环带状区域、多人不同分量，正式分数与样本集合一致。
- 依赖：T23、T01、T06。涉及：`FE/SurfaceTerritory.js`、`FE/GameEngine.js`、`TEST/verify-surface-territory-v1.mjs`（3 文件）。

### T25 — 改变展开切口的对照

- [ ] 同一带方向结构的地图允许不同展开视图，点／路径副本可辨认，规则不随画面切口变化。
- 验证：V3、V6、V7；对照 fixture 逐步比较状态、分数、赢家，点击副本只执行一次。
- 依赖：T24、T20。涉及：`FE/BoardView.js`、`FE/Renderer.js`、`TEST/verify-board-editor-v1.mjs`、`TEST/verify-board-paths-v1.mjs`（4 文件）。

**检查点 C8：** 环面与克莱因瓶内核及展示达标，再进行完整玩法验收。

### T26 — 闭曲面完整玩法与说明

- [ ] PASS、认输、终局、悔棋、存档和导入适配；解释为何绕一圈不必然围地。
- 验证：V7、V8；完整试玩核对已认可的大分量计分原则。只有实际发现需要改变玩法的矛盾时才提出具体例子，正常通过不重复要求用户批准。
- 依赖：T25、T21。涉及：`FE/GameController.js`、`FE/LocalUndo.js`、`TEST/verify-topology-state-v1.mjs`、对应规则说明（4 文件）。

**检查点 C9／P4：** 四种主要曲面均具备 Web 本地完整对局证据；3D 模型不是必需条件。

## P5：AI、联机与平台

### T27 — AI Worker 绑定棋盘身份

- [ ] 序列化拓扑、路径与历史；boardHash 参与请求有效性；换图／重开拒绝旧结果。
- 验证：V8，以及 `node web/web前端/tests/verify-ai-control-flow.mjs`；不同图相同 revision 的反例必须拒绝。
- 依赖：T26。涉及：`FE/AIStateProtocol.js`、`FE/AIWorker.js`、`FE/LocalAIWorkerFactory.js`、`TEST/verify-topology-state-v1.mjs`（4 文件）。

### T28 — 提示与领土 Worker 适配

- [ ] 提示和领土任务读取同一地图，取消／超时／旧结果不污染新局；缓存不会跨图误命中。
- 验证：V8；主动切换地图、悔棋、重新导入时制造延迟返回。
- 依赖：T27。涉及：`FE/HintWorkerSession.js`、`FE/TerritoryWorker.js`、`FE/TerritoryWorkerSession.js`、`FE/TerritoryWorkerPool.js`、`TEST/verify-topology-state-v1.mjs`（5 文件）。

### T29 — 通用 AI 准入与合法搜索

- [ ] 新板显式路由至已验证的通用策略；距离／连通启发式适配图，搜索保存完整路径与历史；旧模型不自动入场。
- 验证：V9；新板合法落子、攻击防守、PASS、取消与恢复；强度另做有预算的验证，不用合法率代替胜率。
- 依赖：T27、T24。涉及：`FE/LocalAIModes.js`、`FE/AIEngine.js`、`FE/MultiplayerRuntime.js`、`TEST/verify-topology-ai-v1.mjs`（4 文件）。

**检查点 C10：** AI 与提示结果属于当前棋盘；没有新训练或强度升级声明。

### T30 — 服务端固定地图与限制输入

- [ ] 房主提交规范定义，服务端验证版本、规模和完整性后固定 room boardHash；随机只生成一次。
- 验证：V11；非法大小、坏配对、同 seed 不同版本、非房主改图均有测试。
- 依赖：T26、T02。涉及：`BE/server.py`、新增 `BE/board_validation.py`、`web/tests/test_topology_settings.py`（3 文件）。

### T31 — 客户端房间同步与能力协商

- [ ] 加入／重连使用房间完整地图；不支持版本明确拒绝，不回落成默认三角板。
- 验证：V10、`node web/web前端/tests/verify-online-recovery.mjs`；两客户端显示不同切口仍保持相同棋局。
- 依赖：T30、T27。涉及：`FE/NetworkManager.js`、`FE/OnlineRoomSync.js`、`FE/OnlineApp.js`、`TEST/verify-topology-online-v1.mjs`（4 文件）。

### T32 — 联机完整链路验收

- [ ] 真人加入、跨缝攻击、悔棋同意／拒绝、掉线重连、终局重放一致；既有房间不被清空。
- 验证：V10、V11 和实际 HTTP/WebSocket 两客户端会话；服务端是否裁决行动按实际能力单列。
- 依赖：T31。涉及：联机 fixtures 与紧凑验收记录（2 文件）；每个发现的缺陷另拆。

**检查点 C11：** 联机有实际交互证据，不能用静态 JSON 相等替代。

### T33 — Python 棋盘与路径对照

- [ ] Python 产品实现接受相同规范棋盘和路径；原研究环境不改；逐手节点／逻辑连接与 JS 对齐。
- 验证：V12；同一固定输入与手序比较，不只比较终局分数。
- 依赖：T26。涉及：新增 `PY/board_topology.py`、`PY/triangular_game.py`、`PY/test_board_topology.py`、对照 fixture（4 文件）。

### T34 — Python 计分与恢复对照

- [ ] Python 实现相同的正式离散计分、认输和恢复语义；显示面积不替代分数。
- 验证：V12；P3/P4 关键反例与完整轨迹逐步对照，记录尚未支持的平台交互。
- 依赖：T33、T24。涉及：`PY/board_topology.py`、`PY/triangular_game.py`、`PY/test_board_topology.py`（3 文件）。

### T35 — 微信构建输入与实际运行验收

- [ ] 先定位 `project/` 链接的所属独立工作树；新模块／Worker 纳入实际构建清单，资源与输入可用。
- 验证：所属工作树的现有构建命令、静态清单、微信运行环境与真机完整对局；具体命令在定位后填入，不猜测。
- 依赖：T28、T29、T32。涉及：所属工作树中构建入口、资源清单、适配入口和验收记录（至多 4 个主文件；超出另拆）。

**检查点 C12：** Web、Python、微信分别记录实际完成层次；代码同步与设备验收分开。

### T36 — 双语规则与操作教学

- [ ] 用可操作示例说明真实边界、接缝副本、方向翻转和非分离环；术语不挤进普通落子界面。
- 验证：中英文语义对照；新玩家从编辑器成功进入一局拓扑棋盘。
- 依赖：T26。涉及：规则中英文源、`FE/OnlineAppI18n.js`、教学场景配置（4 文件）。

### T37 — 指南生成与最终证据索引

- [ ] 按现有生成器同步受影响指南；列来源哈希、规则与格式版本、平台能力及未验证部分。
- 验证：`node web/tools/sync-implementation-guides.mjs --check`、`node web/web前端/tests/verify-guide-content.mjs`；核对实际入口。更新多个指南时分批提交，不混入无关文件。
- 依赖：T32、T34、T35、T36。涉及：受影响指南源／生成文件与紧凑报告，按每批至多 5 文件拆分。

**检查点 C13／P5：** 本计划范围内的各模式分别验收；是否上传、部署和公开发布另按会话授权及项目流程执行。

## P6/P7：休眠的后续研究任务（本轮不执行）

用户已收敛到简单单位边配对附着；以下仅保留旧路线记录，不能自动派工或把它们计作本轮未完成项。只有用户另行要求扩展时才激活。

### R01 — 一般曲面上的直线定义

- [ ] 对球面、射影平面、双环面的小型剖分列特殊顶点，比较“停止”“显式端口配对”“度量下延续”的玩法。
- 验证：每个候选有可逆性、终止性与歧义说明，选定后更新规则版本和反例。
- 依赖：T26。涉及：一般曲面规则草案、固定模板、样例说明（3 文件）。

### R02 — 有限二维胞腔／CW 输入子集

- [ ] 定义有限图＋有限附着边词的格式；保留面内结构、方向、重复与次序；三片共边和点粘合明确标为非流形。
- 验证：不能仅靠邻接图／边界矩阵混同不同附着；列支持、拒绝、可显式细分的输入。
- 依赖：R01、T02。涉及：CW 格式草案、合法／非法 fixtures（3 文件）。

### R03 — 连续胞腔分区与离散计分的关系

- [ ] 比较删点图规则与切开面关联后的区域规则，列二者不一致的最小例子，选择实验室计分策略。
- 验证：定义样本如何归区、权重和自交／非流形的行为；明确哪些变换保持游戏，不能以同伦等价代替。
- 依赖：R02、T24。涉及：计分草案、对照例子（2 文件）。

### R04 — 选型与下一阶段重估

- [ ] 以真实例子比较自有小型内核、CGAL／GUDHI 等离线参考的适用范围与许可证；决定是否增加三维预览。
- 验证：成功与失败输入、依赖成本和新任务表可复核；未读取或未运行的工具不写成验证通过。
- 依赖：R03。涉及：选型记录、P6/P7 更新计划（2 文件）。
