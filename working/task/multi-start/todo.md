# 多起点实施任务清单

关联：[plan.md](plan.md)。日期：2026-10-26。状态：全部实施项未执行。本轮完成了源码定位与计划编写，未运行下列游戏验证。

任务依赖按编号给出。执行主线为 T01 → T02 → T03 / T16 → T04–T06 → T07–T09 → T10–T15；T17–T19 随对应模式交付推进。T16 是试玩前置条件，单列在配套工作中便于查找。每个实施小步优先限制在 3–5 个文件，超过范围则继续拆分；新增测试名称均为拟定。路径默认相对仓库根，前端简称指 web/web前端/。

## A. 规则与固定双起点基础

### T01：确认规则草案与最小反例（S）

- [ ] 确认能力划分、每人两个起点、保护圈、初始无赠送边和布局限制；明确试验模式范围。
- [ ] 明确状态字段、版本兼容和行动原子性，按模块形成短规范和复用夹具。
- 验证：人工推演计划第 7 节中的切断、计分、迁移和恢复例子，每例具有唯一结果。
- 依赖：无。文件：本目录 plan.md、todo.md、拟新增 rules-fixtures.json；模块规范按批准顺序另列小任务。

### T02：固定双起点规则与开局布局（M）

- [ ] 归一化每方起点列表；全部起点存活；按完整逻辑边从多根计算可达并集，计分正确。
- [ ] 验证布局和随机生成上限；单起点旧规则和哈希保持兼容。
- 验证：verify-multi-start-rules.mjs（新）、verify-starting-points.mjs、verify-board-shapes.mjs、verify-territory-v2.mjs、verify-territory-v3.mjs。
- 依赖：T01。文件：前端 GameEngine.js、StartingPoints.js、新规则测试及必要 fixture，最多 5 个。

### T03：多根快照与 Worker 请求一致性（M）

- [ ] AI / 领土快照包含完整起点规则身份，序列化不与活局共享可变数组。
- [ ] 旧请求不能覆盖新的起点状态，缓存按根状态失效；普通单根路径仍可用。
- 验证：verify-multi-start-worker.mjs（新），包含延迟回复与重新开局反例；受影响的既有 Worker 回归。
- 依赖：T02。文件：前端 AIStateProtocol.js、AIWorker.js、TerritoryWorker.js、TerritoryWorkerPool.js、新 Worker 测试。

检查点 A：新规则反例与旧规则回归通过，固定双起点尚未因此被标为可玩交付。

## B. 固定双起点本地闭环

### T04：保存、恢复、棋谱与悔棋（M）

- [ ] 新 schema 保存具体双根坐标和完整历史；导出 / 导入 / 悔棋逐步同状态。
- [ ] 旧 schema 继续原样验证；非法导入或恢复失败不替换当前对局。
- 验证：verify-multi-start-session.mjs（新）、verify-local-game-session.mjs、verify-replay-codec.mjs、verify-local-undo.mjs。
- 依赖：T02。文件：前端 LocalGameSession.js、ReplayCodec.js、GameController.js、LocalUndo.js、新 session 测试。

### T05：双起点设置与预览（M）

- [ ] 能选择经典或固定双起点并完成两个位置的预览；实际开局与预览一致。
- [ ] 更换人数 / 形状 / 尺寸后重新校验；无布局的组合明确不可选；重开不混入旧房配置。
- 验证：verify-starting-point-session.mjs、verify-multi-start-ui.mjs（新）；真实浏览器创建和重开。
- 依赖：T02、T04。文件：前端 StartingPointSetup.js、OnlineAppState.js、OnlineApp.js、两个起点 UI 测试（最多 5 个）。

### T06：起点标记与完整对局验收（M）

- [ ] 两个起点及其保护范围清楚可辨；短规则说明表达“连到任意己方起点即可存活”。
- [ ] 桌面和触屏完成开局、切断、结算、恢复、复盘；中英文提示一致。
- 验证：真实浏览器完整流程；UI 测试包含两个根的绘制与命中，逐步核对分数。
- 依赖：T03、T04、T05、T16。文件：前端 Renderer.js、OnlineAppI18n.js、GuideContent.js、verify-multi-start-ui.mjs、验证摘要。

检查点 B：首个可玩交付为固定双起点本地双人版。明确列出尚未开放的 AI 档位、多人组合和联机入口。

## C. 固定双起点 AI 与联机

### T07：通用搜索和提示支持（M）

- [ ] 合法性判断、试走和评估使用完整多根状态，搜索前后活局不变。
- [ ] 支持的 AI / 提示有实际合法性证据；未适配模型不会被自动选择。
- 验证：verify-multi-start-ai.mjs（新）、verify-ai-control-flow.mjs、verify-local-ai-session.mjs。
- 依赖：T03、T06。文件：前端 AIEngine.js、AIWorker.js、LocalAIModes.js、GameController.js、新 AI 测试。

### T08：多人优化路径逐项审查（M）

- [ ] 多人保护区、根距离特征和原生几何路径消除单根假设，与通用规则同一夹具结果一致。
- [ ] 区分合法可运行与模型强度验证；未适配档位仍保持禁用。
- 验证：verify-multi-start-ai.mjs 扩充固定反例和有界状态对照，不启动长期训练或评估。
- 依赖：T07。文件：前端 MultiplayerSearch.js、MultiplayerNativeGeometry.js、MultiplayerModel.js、HexPlayerAI.js、AI 测试。

### T09：固定双起点联机与版本协商（M）

- [ ] 服务端校验并固化根列表；客户端共同使用同一布局，旧协议明确拒绝。
- [ ] 加入、重连、退出重开及联机悔棋逐步同状态；不支持的房间 AI 不能进入。
- 验证：verify-multi-start-online.mjs（新）、verify-online-start-undo.mjs、verify-online-recovery.mjs；python -m unittest discover -s web/tests -p test_online_start_undo.py；真实双端重连。
- 依赖：T04、T05；联机 AI 另依赖 T07 / T08 对应能力。文件：后端 server.py、前端 NetworkManager.js、OnlineRoomSync.js、新 online 测试、web/tests/test_online_start_undo.py。

检查点 C：本地、AI、联机分别报告支持范围。完成静态多根后，再进入动态根操作。

## D. 局中迁移与增设（分别开关）

### T10：动态行动规则和自动跳过（M）

- [ ] 分别实现一次迁移 / 一次增设的正式行动、目标限制、额度和原子回滚；旧根身份正确撤销。
- [ ] 根和剩余额度进入新模式状态身份；全部非 PASS 行动共同决定能否自动跳过。
- 验证：verify-root-actions.mjs（新），覆盖无普通落点、保护区冲突、耗尽额度、重复状态和异常回滚。
- 依赖：T01、T02、检查点 C。文件：前端 GameEngine.js、拟新增 RootActions.js、动态规则测试、fixture（最多 4 个）。

### T11：动态状态、行动记录与撤回（M）

- [ ] 存档 / 棋谱记录动作与当前根、额度；悔棋后可按规则恢复使用次数。
- [ ] 刷新、隔离回放和失败恢复保留全部根状态，历史不可遗漏。
- 验证：verify-root-action-session.mjs（新）、verify-replay-codec.mjs、verify-local-undo.mjs。
- 依赖：T04、T10。文件：前端 LocalGameSession.js、ReplayCodec.js、GameController.js、LocalUndo.js、新 session 测试。

### T12：动态操作界面（M）

- [ ] 自己回合能选择迁移 / 增设、查看合法目标与剩余次数、预览原保护圈和新保护圈并取消。
- [ ] 提示明确占一回合；失败不消耗额度或推进计时；手机可完成操作。
- 验证：verify-root-action-ui.mjs（新）及真实浏览器完整操作、取消、悔棋和刷新。
- 依赖：T10、T11。文件：拟新增前端 RootActionControls.js、GameController.js、OnlineApp.js、OnlineAppI18n.js、新 UI 测试。

检查点 D1：迁移和增设各自完成本地完整对局，先记录平衡观察；不默认同时开启。

### T13：动态 Worker 状态与 AI 行动（M）

- [ ] 快照携带动态根和剩余额度；身份改变但占点不变时旧结果仍被拒绝。
- [ ] 通用 AI 能枚举和试走新行动，未支持的优化 / 模型路径明确禁用。
- 验证：verify-root-action-ai.mjs（新）与 verify-multi-start-worker.mjs；覆盖 AI 选择根操作以及搜索不污染活局。
- 依赖：T03、T07、T10、T11。文件：前端 AIStateProtocol.js、AIWorker.js、AIEngine.js、LocalAIModes.js、新动态 AI 测试。

### T14：动态联机规则裁决可行性（S）

- [ ] 只读确认现有房间裁决 / 路由能否复用同版本规则，对目标连通和额度做真实校验。
- [ ] 列出服务器适配小任务和测试入口；无法同源验证时保留动态本地范围。
- 验证：以迁移非法目标和重复增设为具体例子检查服务端拒绝路径，不能以转发成功作为通过。
- 依赖：T09、T10。文件：本目录联机裁决短设计或 plan.md、todo.md；本任务不顺带重构整个后端。

### T15：动态动作同步与掉线恢复（M，裁决基础齐备后）

- [ ] 服务端接入 T14 确定的规则裁决，并校验回合 / 额度 / 目标；重复与过期事件不重复生效。
- [ ] 双端悔棋、掉线重试、重连和观战恢复根状态一致；失败保护原对局。
- 验证：verify-root-action-online.mjs（新）、后端起点测试扩展、真实双端并发 / 重连；需要新增裁决模块时先完成 T14 拆出的独立小任务。
- 依赖：T11、T14 及裁决基础任务；联机 AI 另依赖 T13。文件：后端 server.py、前端 NetworkManager.js、OnlineRoomSync.js、新动态 online 测试、后端起点测试。

检查点 D2：每种模式分别报告本地、人机、联机是否验收；没有服务端规则验证的动态模式保持本地可玩状态。

## E. 训练隔离、指南、平台与试玩

### T16：新模式训练入口隔离（S）

- [ ] 普通训练贡献、教师标签生成和拟合入口拒收未批准的多根 / 动态根契约。
- [ ] 固定旧数据和模型保持原样，不把旧标签改写为多根合规标签。
- 验证：有界的拒收回归，输入新模式应明确失败；不产生训练数据、不启动训练任务。
- 依赖：T01、T02；须在 T06 开放新模式试玩前完成。文件：前端 TrainingContribution.js、DefensiveTrainingTeacher.js、web/tools/defensive-training-data-v1.mjs、web/tools/train-defensive-policy-v1.mjs、新隔离测试（最多 5 个）。

### T17：规则与双语指南分批更新（每小步 S / M）

- [ ] 设置短说明、玩法规则、棋谱规范明确当前根、免伤、保护区和行动代价；旧规则描述保留版本范围。
- [ ] 数学说明改为根集合，动态状态计数和终局说明另核验，不能机械复用固定根证明。
- 验证：verify-guide-content.mjs；实现文章通过既有生成器及 --check，人工核对中英文语义。
- 依赖：对应玩法完成。文件按每篇指南的源文件 + 生成输出 + 对应测试拆分，每次不超过约 5 个；产品文档位于 working/docs/product/。

### T18：平台功能矩阵和逐端适配（先盘点，再拆小任务）

- [ ] 检查微信、移动、桌面 owning worktree 的当前源和构建入口，列每端与每模式的差异。
- [ ] Python 产品入口单独迁移固定角点逻辑；使用同一版本夹具逐步比较节点、边、根、历史、分数和赢家。
- 验证：盘点阶段只形成矩阵；实现时按各端拆成不超过约 5 文件的小步，执行对应构建与实际设备流程，命令现场核实后补录。
- 依赖：对应共享玩法通过。文件：working/docs/verification/ 下的新覆盖矩阵和本任务清单；平台源码改动另列子任务。冻结研究实现不在适配范围。

### T19：有界试玩与发布准备（S / M）

- [ ] 交换席位 / 先后手对照经典、固定双起点、迁移和增设，分别记录对局长度、切断效果和僵持现象。
- [ ] 汇总候选来源、通过项目、未支持组合、设备缺口及回退入口；决定是否扩大模式开放范围。
- 验证：有限对局记录和人工复盘，样本及局限明确；长期评估另设可靠恢复协议。
- 依赖：首轮静态试玩可在 T06 后，AI / 联机 / 动态 / 平台按各自完成情况追加。文件：新的紧凑验证摘要与汇总表，原始轨迹留 working/local_artifacts/。

最终检查点：逐项核对计划第 7 节反例、旧数据兼容、真实完整对局和各端功能矩阵。当前请求只授权计划编写；源码实施、外部上传和公开发布尚未在本轮执行。
