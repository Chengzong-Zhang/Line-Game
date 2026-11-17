# 神经模型评估独立静态审查（2026-11-17）

结论：**当前快照不放行真实旧模型对局或长评估**。评估入口的有界双模型接入已有短测收据，但 model-free 推理实现与当前训练源码存在激活函数不一致；须先核实原模型来源、修复并对修复后的代码重新冻结和验证。本次为只读静态审查，未自行运行对局、训练、计时或测试。

受审入口 SHA-256 `7f76055afb27ca011644efe27872683ece7ff116c2bb24250f4645da6ffc288c`，集成配置 `837f043ad43a12edd7cfc2ec1dc4186a8884aef898fe1cb0b234980d4f69075d`，有界回归 `72109bc1c5e3ab930a04ed1519aaed6217e0a1dadb9298b6d5cd8e983bf7cba1`；判断仅针对该快照。作者报告 v1 直接回归、v1 监督器杀 worker 回归、v2 两模型各一步及主动让出续跑分别退出 0，见 `NEURAL-ARENA.json`；本审查未复跑，也不把旧版监督演练等同新版真实 Worker 中断演练。

## 实际阻断：model-free 激活函数

当前 `ModelFreeAI.js` 的两层隐藏层对所有 family 使用 ReLU；当前 Python `lifeline_rl/model_free/ppo.py` 的 `ActorCritic` 使用两层 Tanh，`train_imitation_adversarial.py` 的 GAIL/GAN generator 直接实例化该类；导出器分别导出 PPO model 及 GAIL/GAN generator 的张量，不将激活函数写入 F32。故若当前 Python 代码确是对应模型的训练定义，Web 的 PPO/GAIL/GAN 前向与训练定义不同。DQN 与 SAC policy 的当前 Python 定义均为 ReLU，不能全部改为 Tanh。原始 checkpoint、历史训练代码与导出身份若不能绑定，应明确该证据边界。

最小修复方向是按已核验 family 在两层选择激活函数并拒绝未知 family，保留原 manifest 和权重；新源码需重新绑定哈希。在相同 F32 张量和固定输入上比较各 family 的 Python 与 Web logits、合法掩码概率及选中动作，并覆盖至少开局和非开局输入。该 parity 只证明所测样本和实现，不自动证明全部状态、规则迁移或历史 checkpoint 训练来源。

## 入口与恢复检查

- 入口调用真实 `AIWorker.js`，实际 `RESULT` 经请求身份和合法性检查；新版记录 READY、最后 PROGRESS、RESULT、搜索和战术字段。终局获胜 PASS、部分搜索、进度 fallback 及公共战术覆盖可能影响决策，评价对象是 Worker 路径而非裸模型。外部响应计时包含每次新 Worker 冷加载；页面 READY 看门狗及进度采用机制不同，不能以此冒充浏览器或设备延迟。
- Neural PUCT 通过 `modelInfo.id` 核验；model-free Worker 不回显身份，入口使用请求 ID、唯一清单条目、选定权重与受限 fetch 实际读取摘要建立加载链证据，不能称 Worker 自报模型身份。新闭包包含字面量动态模块、三个清单、选定权重及 Node；现有静态扫描不是对任意未来动态代码的形式证明。
- 恢复按动作重放并核查 v2 READY/RESULT、动作、请求与神经加载来源；作者短测覆盖自洽封口后缺失 fetch 收据或选定 ID 错误的拒绝。当前有界回归只检查续跑前后 checkpoint 不同，不能据此证明首动作逐字段保留；应补完整首动作比较，及新版真实 Worker 的意外中断、监督恢复、源漂移和损坏拒绝演练。该任务不运行长评估，测试须由主任务串行安排。
- v1 身份含评估入口自身字节，扩展后旧 checkpoint 因来源漂移被拒绝是预期行为；复现或恢复旧任务须使用其原始版本和匹配工件，不能改写旧哈希。新版运行 v1 配置的回归通过不等于旧 checkpoint 可直接恢复。

## 可披露边界

g11 三角棋盘 66 点，当前 Python model-free 编码将 PASS 放在 `game.num_points`，Web 使用 `validPositions.length`，即 66；总输出宽度 121 不意味着此尺寸 PASS 为 120。研究模型按各自 action contract 处理 PASS，旧版模型有主动 PASS 限制。必须以实际模型、状态和调用路径的回归核验，不能只靠此静态对应声称规则全等。

规则引擎传递完整历史用于合法性，与神经网络观察完整是两件事：模型特征并未显式包含完整逻辑边和 Superko 历史，合法 mask 也可能反映部分历史差异。相同开局换座的两局只能筛错；动作不是独立训练 seed，以已观察开局筛选多模型后不能当作未见局面的泛化证据。兼容试验不等于 v3 棋力、产品准入、设备体验或公开发布。
