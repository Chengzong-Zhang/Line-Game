# 现有 AI 路径静态核对（2026-11-17）

范围：当前 checkout，g11 三角 66 点、双人、territory-v3、classic；只读源码与清单，未运行对局、加载推理或性能测试。路径和文件 SHA-256、逐模型预期与实存散列见同目录 JSON。各清单的二进制只检查声明的网页运行路径，不推断其他工作树或冻结研究树不存在。

## 产品入口与保护

- 普通新局双人菜单只列 human/minimax（`web/web前端/LocalAIModes.js:5-10,50-60`）；新草稿规范化为 minimax，深度 2/3/4，默认 3（`:75-94,105-115,130-144`）。旧存档及明确实验室选择可保留其他模型（`:23-55`），不是普通菜单已准入。双人请求通过 `OnlineApp.js:4011-4013,4081-4083,4297-4316` 序列化状态并创建普通 Worker（`LocalAIWorkerFactory.js:3-5,7-26`），由 `AIWorker.js:229-280` 分派 Greedy/Minimax/MCTS/Neural PUCT/model-free 等。

- 普通请求没有提供 timeLimitMs，Worker 内部默认为 3000ms、夹在 25–5000ms（`AIWorker.js:296`）；READY 后前端 3300ms 看门狗，首次总加载 15000ms（`OnlineApp.js:4093-4104,4303-4315`；Worker 的 READY 对 enableProgress 生效 `AIWorker.js:282-294`）。这不是端到端或设备硬保证。Worker 若启用 progress，可先提交已验合法的首点作为 emergency，标注非模型预测/未完成（`AIWorker.js:299-336`）；页面验证请求身份与动作，超时只在已验进度存在时使用，否则暂停（`OnlineApp.js:4049-4075,4106-4115,4133-4157`）。实验模型错误可降级为 minimax 并提示；终极多人模型受另行门禁（`LocalAIModes.js:12-16`），不适用本双人局。

- Worker 有精确即时获胜 PASS 前置、非 root-v2 局面的公共战术覆盖（最多额外剩余预算中的 200ms）及可选小盘精确终局（`AIWorker.js:6-54,338-355`）；所以在 Worker 中对手不是裸策略。页面对显式 `{type: pass, point: null}` 走真实 `skipTurn()`，落点先查合法（`OnlineApp.js:4173-4206`）。研究模型 PASS 依其 action_contract 或无合法点（`ResearchAI.js:369-381`）；model-free 显式包含 PASS（`ModelFreeAI.js:45-57,74-78`）。有限预算、进度 fallback 与覆盖层均应在结果中区分。

## 候选及边界

- 保持冻结 pilot 不变：Greedy 与 Minimax d2 双方有公共战术覆盖，仅两局换座用于筛流程，不可排名。现有 arena 的配置校验只接受 Greedy、Minimax d2/3/4、MCTS（`web/tools/run-ai-baseline-arena-20261117.mjs:201-230`）；候选后续最小池可先用同 Worker 的 Greedy、Minimax d2/d3/d4 与固定种子、固定 simulations/rolloutDepth 的 MCTS；是候选集合而非已证明强度顺序。需新冻结配置、同条件换座/开局、固定实际预算、记录完整度/fallback/overlay/超时并有足够独立局、置信区间及留出评估；当前配置不修改。配置允许 10s 但内部计算最多 5s（arena :213-216,546-547；Worker :296）。

- Neural PUCT：三种结构 padded CNN/grid GNN/topology GNN，各三 transfer seed 与各一个旧版；清单列出 transfer 训练尺寸 5–15，旧版仅 5/7/9、g11 为外推。推理条件双人、非 diamond/custom、非 root-v2 且尺寸范围内，代码允许 v2 模型试运行 v3，明确不代表 v3 棋力或校准（`ResearchAI.js:25-39`）；transfer 是 v2 trial/pilot，动态 66 点加 PASS 索引 66，具体清单 action contract 为准。模型默认 PUCT 16 次、c=1.5（`ResearchAIOptions.js:1-14`, `AIWorker.js:242-254`）。当前 12 个研究模型权重均存在且哈希匹配；验证 v3 完整历史/合法 PASS/数值兼容、对局和成本后可作实验候选；不能因名称或结构选最强，也不能在当前 arena 配置里直接运行。

- DQN/PPO/SAC/GAIL/GAN：双人 model-free，清单标称训练尺寸 5–15；842 输入、121 输出，g11 合法落点索引 0–65、PASS 为 66，输出再按合法动作筛选（`ModelFreeAI.js:4-6,45-78`）。清单不声明 v3 推理兼容与棋力；注意编码未显式提供完整历史/逻辑边，合法性仍由引擎判断，须检验同盘不同历史的策略信息损失和规则迁移。当前五个 model-free 权重均存在且哈希匹配；完成独立 arena 适配后可直接评估，无须先重训；不能由训练尺寸推断胜率或产品准入。

- 多人 easy/ultimate 及 three-player/hex 路由不是首期双人基线；多人 runtime 本身限制 3–15 人（`MultiplayerRuntime.js:112-119`），ultimate 菜单门关闭且 manifest 声明 3–6 人 v2 trial。不可把多人训练样本含 2 人误当双人产品可用。

## 网页运行路径资产

以下只列清单指定路径存在情况；JSON 包含全部 19 个神经模型条目与其预期散列。
- `padded-cnn-d14-s20260825-g200`：`padded-cnn-d14-s20260825-g200.f32`；存在，SHA-256 cea913f58d1694926fb6710ca355bf6d41e5a6c49b991af87b836ae26d43bf1f
- `grid-gnn-d14-s20260825-g200`：`grid-gnn-d14-s20260825-g200.f32`；存在，SHA-256 92cc45bb2a3a6a56c896098c1e843a136587a9aaf07381fbf1d00ebb4fd02dfa
- `topology-gnn-d14-s20260825-g200`：`topology-gnn-d14-s20260825-g200.f32`；存在，SHA-256 de7f1a4c9c204d0f88598f5d7d92e180e291060b11cc711c8f9e786207cf34d0
- `padded-cnn-transfer-v1-seed2026092201`：`transfer-v1/padded-cnn-transfer-v1-seed2026092201.f32`；存在，SHA-256 416ee1a88f092ab514dd40c8a22604a761a20b223409eaaef64f61c691108242
- `padded-cnn-transfer-v1-seed2026092202`：`transfer-v1/padded-cnn-transfer-v1-seed2026092202.f32`；存在，SHA-256 cd36fdd3a96e78066475fb67056fa179bf7765028fbf9e4db7a172857b134af3
- `padded-cnn-transfer-v1-seed2026092203`：`transfer-v1/padded-cnn-transfer-v1-seed2026092203.f32`；存在，SHA-256 ee60f6d279941c78af999c6d051d514bf90f09b9478272d8557d482bb24dd07c
- `grid-gnn-transfer-v1-seed2026092201`：`transfer-v1/grid-gnn-transfer-v1-seed2026092201.f32`；存在，SHA-256 e0b82a1736521fb967afb7861ba1fcc697b505990d5b6391abb8318dbef42a0b
- `grid-gnn-transfer-v1-seed2026092202`：`transfer-v1/grid-gnn-transfer-v1-seed2026092202.f32`；存在，SHA-256 5db4b00462d8e30d2d293adf554da3e0e6b4cde6d40d3f82b590b23fa267000b
- `grid-gnn-transfer-v1-seed2026092203`：`transfer-v1/grid-gnn-transfer-v1-seed2026092203.f32`；存在，SHA-256 67079d1d6108732cddfeecf74840ae63505488af052e068ab1a83bf96c56bf87
- `topology-gnn-transfer-v1-seed2026092201`：`transfer-v1/topology-gnn-transfer-v1-seed2026092201.f32`；存在，SHA-256 0235947ee5a3eb6aa36627da06270e0854f3ece5c2b509d6a4f85d830a54f5ba
- `topology-gnn-transfer-v1-seed2026092202`：`transfer-v1/topology-gnn-transfer-v1-seed2026092202.f32`；存在，SHA-256 4c424c0f0ac19724d7fa51741d199bd780781d7063b325671fe9197f6b6abc9b
- `topology-gnn-transfer-v1-seed2026092203`：`transfer-v1/topology-gnn-transfer-v1-seed2026092203.f32`；存在，SHA-256 5a8f6f4ed6954c5dda131c16403f2f2c680edefffc050d19f2cab25850dcc84b
- `dqn-all-sizes-e2000`：`dqn-all-sizes-e2000.f32`；存在，SHA-256 16f50c330ad7cc239cfb0b2334538817c7c0d6cf4c01f6048b05c9ee4a9466eb
- `ppo-all-sizes-e2000`：`ppo-all-sizes-e2000.f32`；存在，SHA-256 af41359ca0ee00b3be86a2f5b9363a513af942f6cfa0c50f31cb0f252c86de85
- `sac-all-sizes-e2000`：`sac-all-sizes-e2000.f32`；存在，SHA-256 63a1b80b456427a2545a31ff9af209fdde1f9cf8d41ae6984f36c09c116932bd
- `gail-all-sizes`：`gail-all-sizes.f32`；存在，SHA-256 5951e4e3f057893275df6f44543f3747cd4275a616d52a5b8355e51760faea71
- `gan-all-sizes`：`gan-all-sizes.f32`；存在，SHA-256 63629d0027afb8ff2fdbc3e773be420c062361b315741d8371e47818c4ec30e5
- `multiplayer-easy-v1`：`(内嵌/无二进制声明)`；无外置 asset 字段，须另核具体格式
- `multiplayer-ultimate-v1`：`multiplayer-ultimate-v1.f32`；声明二进制在此运行路径不存在

## 后续解锁与简化建议

双人 17 个神经模型的网页路径文件均存在且与清单散列一致；再针对动态导入、模型身份/哈希、序列化、PASS、完整历史、恢复及计时扩展并独立验证 arena；先在隔离短 fixture 测中断恢复，冻结新协议后才做独立对局。已有搜索源码和清单指定匹配权重一旦可用即能复用，无须为连接而重训；多人 ultimate 的声明文件在此网页路径缺失，不能等同本机其他目录均不存在。旧模型/旧数据也不是符合当前 defensive teacher 要求的新训练标签。

认知成本上可考虑将前端 15s 加载/3300ms READY 及 Worker 3000ms 默认/5000ms 上限的共同预算定义抽成单一具名契约，同时保留不同时间起点与失败处理；这只是静态建议，不能未经对等验证把两个计时器合并。本次没有改动运行代码。

所有观察只证明当前源码和所列清单字节，不证明网页浏览器操作、模型可加载、实际棋力、设备延迟或上线状态。
