# Model-free 独立编码契约静态审计（2026-11-18）

范围：只读检查 `5048c6598322241dbe40ab205042feb476df67a9` 的 Python/Web 源码、manifest 和可达 Git 历史；未运行模型、棋局或编码对照，未修改筛选运行及其 66 项冻结依赖。当前固定初局 GAIL 的两胜与新开局 A 的两负仅是条件敏感性线索，不能据此认定编码错误或任何因果机制。

## 可从源码确认的契约

| 项目 | 当前 Python 与 Web 对照 |
| --- | --- |
| 棋盘顺序 | `research/iclr2027/lifeline_rl/core.py:117` 先 y 后 x 枚举 `0 <= x < n-y`；`web/web前端/GameEngine.js:203` 同样先 y 后 x 且保留 `x+y<=n-1`。g11 三角棋盘 66 点，顺序定义一致；其他形状不属于此结论。 |
| 状态与视角 | 两侧 0/1/2/3/4 分别为空、黑节点/黑线、白节点/白线；`model_free/dqn.py:107` 与 `ModelFreeAI.js:40` 均按当前行动方映射 empty、自节点、自线、敌节点、敌线，接 x/(n-1)、y/(n-1)。WHITE 不做空间镜像/旋转；它只交换自敌通道。 |
| 补零与标量 | 最大 n=15，120 点×7=840；真实棋盘行优先逐点填入，其余 54 个 g11 位置的 7 维全零；末两维 n/15 与 min(连续 PASS,2)/2，合计 842。Python float32 tensor 与 Web Float32Array 是预期形式，具体数值舍入差仍需独立实测。 |
| 动作与 PASS | 两侧头部固定 121 维，但 PASS **不是固定索引 120**：Python `mask[game.num_points]`、Web `legal.push(engine.validPositions.length)`，g11 均为索引 66，合法落点索引 0–65；67–120 对该尺寸未启用。n=15 时才为 120。PPO/SAC 和当前 GAIL/GAN 源码复用 `encode_game`；Python 执行侧把 `num_points` 映射至 skip。 |
| 合法掩码与历史 | Python 对非终局调用 `legal_moves`、Web 调用 `getLegalMoves`，随后各自追加 native PASS。两个引擎各自按己方完整历史/规则计算合法根；神经输入的 842 维并不含历史、逻辑边、根身份或行动顺序。语义相同的局面+合法根时源码设计对齐，不能仅凭阅读断言所有可达轨迹的 mask 一致。Web 编码器本身无终局 guard，总是追加 PASS；Python 对 `game_over` 全 mask 为 false。这是 API 层真实差异，只有若终局仍调用 Web 模型才会触发，不能据此认定此轮发生。 |
| 推理头 | 当前 DQN/SAC 用 ReLU，PPO/GAIL/GAN 用 Tanh，分别匹配当前 Python 网络结构。网页将合法 logits 做 softmax，DQN 的排序仍与合法 Q 值排序一致；正式 Worker 还可能采用原生终局 PASS、公共战术覆盖或进度回退，最终动作不必等于裸模型最高分。已有同输入 25/25 对照仅证明给定 Web 输入下的当前 F32 前向与 PyTorch 接近，不证明独立 encoder 一致。 |

审计快照为提交 `5048c6598322241dbe40ab205042feb476df67a9`。产品 UI 的具体入口为 `web/web前端/GameController.js:257–260`，裸引擎缺省值为 `web/web前端/GameEngine.js:520`，行为判断为 `GameEngine.js:1110–1125`；本次筛选 runner `web/tools/run-ai-baseline-arena-20261117.mjs:20–30` 将不含 protectionRule 的固定设置传给裸引擎。`AIStateProtocol.js:32` 为兼容历史，对 symmetric-v1 故意省略字段；`AIWorker.js:189` 将缺省值交还裸引擎，`AIStateProtocol.js:94,114–136` 在身份校验时也把缺失解释为 symmetric-v1。因此此次规则由冻结源码与缺省约定确认，**不能说每个序列化状态显式携带该字段**；不对正在运行的记录补写。对比 Python 评分证据：`research/iclr2027/lifeline_rl/core.py:965–973,1082–1098` 的无闭轮廓零面积，与 `web/web前端/GameEngine.js:2457` 的 v3 自有点/墙面积规则不同，Python `core.py:618–632` 基于该缓存计算胜负/奖励。这个差异是规则目标层面的静态证据，不将输局归因于它。

当前 `LifelineGame` 的两个根固定 BLACK (0,0)、WHITE (n-1,0)，`GameEngine` 的双人 triangle classic 默认也相同；均可选先手，筛选 config 使用默认 BLACK。Web 当前本地双人 triangle 经 `GameController._createEngine` 默认 `duel-first-unprotected-v1`，但筛选 runner 直接 `new GameEngine(settings)`、未显式指定 protectionRule，裸引擎默认为 `symmetric-v1`；当前 Python 对双方起点邻域均保护。因此本次 arena 与当前 Python 保护设置表面相近，却与当前本地产品默认不同。不能由此推出整套合法性一致，也不应把该筛选直接称为产品 UI 相同规则。自定义初始位置或多根使根身份影响合法性而不进入 842 维；产品路径对非 classic root mode 已禁用旧模型，但 classic 的自定义根仍须单列适用性。`AIWorker.js:222–226` 限制非 native 形状及非 classic 根模式。

当前 Python 的 `LifelineGame` 不带 Web `territory-v3` 版本参数，其 `_compute_territory` 在外轮廓少于三个点时返回面积 0（`core.py:965–973`）；Web v3 把自身节点/线也计入面积。当前 Python DQN/PPO/SAC 自对弈终局奖励调用该 Python 引擎的 `rewards()`；这构成当前训练源码与 Web v3 终局目标的明确语义差异，但不构成同一 board 编码必然不同，也不证明本轮输局原因。当前 GAIL/GAN 脚本从 Greedy expert 收集状态动作，其生成器训练时直接对全部 121 logits 采样/softmax，未将采集的 mask 传入训练；网页推理会按当前规则过滤合法动作。这是当前脚本的训练/推理处理差异，尚不能确认历史 checkpoint 由该字节生成。

## 来源与历史证据边界

`export_web_model_free.py` 指向本工作树 `local_artifacts/model_free/...` 下 DQN/PPO/SAC 的 `episode_002000.pt` 以及 GAIL/GAN 的 `generator.pt`，读取 tensor 并写入 F32 与 checkpoint SHA-256；manifest 记录导出 checkpoint 哈希和资产哈希，但本工作树上述五个预设原 checkpoint 路径当前均不存在。GAIL manifest 声称 checkpoint SHA-256 `fbd053d916355d17f22845f421b7eebd25995c04f21ffb790f906ca83701d860`、F32 SHA-256 `5951e4e3f057893275df6f44543f3747cd4275a616d52a5b8355e51760faea71`；这不是本次对原 checkpoint 的验证。

可达历史中，`aca7ba3475923c815fd9b0af499617bc1e4d041b`（2026-10-13 11:51:55 +08）已保存当前 `core.py`、`dqn.py`、`train_imitation_adversarial.py` 和导出器；相应 Git blob 在该提交与本次 HEAD 一致。该事实说明这些源码至少当时已被保存，**不能**证明 checkpoint 生成时使用的源码、实际参数或运行环境：代码进入 Git 的时间不等于训练时间，checkpoint 本身和绑定其完整训练代码版本的收据未在上述默认位置查得。manifest 中 `trained_board_sizes` 是导出脚本写入的声明，不能仅凭该字段证明每个尺寸都获得足够训练。

当前 GAIL/GAN 脚本 `train_imitation_adversarial.py` 使用 `encode_game`、`ActorCritic` 和 greedy expert；PPO/SAC 直接从 DQN 模块导入同一个 encoder。DQN 当前类默认尺寸是 (5,7,9)，可传其他训练配置；不能由当前默认值覆盖 manifest 的 all-sizes 声明，也不能由 manifest 独立证明训练实况。

## 后续对照，等待筛选结束

选择黑/白双方行动、两条已冻结 opening、若干包含 own/enemy 线、切断、PASS 和 history 不同但棋盘相同的固定见证；分别在 Python 和 Web 自己的原生规则引擎中按同一完整动作历史构建状态，先对照网格顺序/值、行动方、起点/规则及每一动作可达性，再独立调用两端编码得到 842 维与 121 位 mask，比对所有通道、浮点误差、每个合法点和 native PASS。对比时明确两端保护规则取 symmetric，先比较能一一复现的路径；Web 产品默认 duel-first-unprotected 另立一组，不默认为 Python 可表示。若原生转移/合法动作集合不同，先报告规则或历史状态差异，不能把不同状态的 encoder 差异当作 encoder bug。额外检查 Web 终局是否被正常调用路径阻止；手工构造不含在协议内的不可达状态要单列。

这项独立对照当前未运行。它也不能消除模型不观察完整历史/逻辑边这一表示限制，更不能回溯证明历史训练数据或 checkpoint 生成版本。

## 审计来源哈希（SHA-256）

- `research/iclr2027/lifeline_rl/core.py`: `a3219c931608ab76f466cf5278e6297ddfdf128b19d721a16fab895eb81e05e7`
- `research/iclr2027/lifeline_rl/model_free/dqn.py`: `9044ddbc78128c0f61050817c14665958cd0e90cca8ae885ec37c251a99357b4`
- `research/iclr2027/lifeline_rl/model_free/ppo.py`: `b04a63ded1216df793cb87dc39ae2d0feba695a0fbf6fe9f1c823b7dc1b4ac6f`
- `research/iclr2027/lifeline_rl/model_free/sac.py`: `be341c1f78eb673307b59dd2cdb500322048002d538f5f75f9d34502455c3af7`
- `research/iclr2027/scripts/train_imitation_adversarial.py`: `cbac5a125324a1d472c4fc1912601f06faf5b4619e5040c41a1260bd2502ff49`
- `research/iclr2027/scripts/export_web_model_free.py`: `7dac7cebd14e7af3fe3fa0f8bbf15f456a1ccc03d16355cbb4790c4f660bba3b`
- `web/web前端/ModelFreeAI.js`: `3c4789f55912a240ff0174c58567d479ca1e1b953b371639a3ba7665a3141a92`
- `web/web前端/GameEngine.js`: `ef2cba5ab7abad06d895ef0b243249cb1ecfb41c670c27dd0baa914f1707aeb4`
- `web/web前端/assets/research-ai/model-free-manifest.json`: `4a2dc25e4d2c1a70823c5f6280355c5af5a0e751ebba96845530cb84d316be6c`
