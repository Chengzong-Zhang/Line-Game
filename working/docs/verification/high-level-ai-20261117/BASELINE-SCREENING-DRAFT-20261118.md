# 现有 AI 对 Minimax3 的有界筛选草案

状态：**草案，尚未放行、未启动真实对局**。使用现有 Web Worker 与规则执行路径；目的仅为在共同资源上限内筛选后续值得深入验证的候选，绝不据此认定最强或产品准入。所有候选是既有权重，不训练、不推广、不修改教师。

## 设计

- 范围：g11、两席、triangle、territory-v3、classic；五个 model-free 资产 DQN、SAC、PPO、GAIL、GAN 各对 Minimax depth 3。权重与声明哈希一一对应，五者均已核查实际文件。前轮 GAIL 在同一初始盘交换座位的两局胜出，只是有限兼容和成本 pilot，不能与新的不同开局结果混同。
- 固定两个人工选择的 2 手开局 A：BLACK (1,0)、WHITE (9,0)；B：BLACK (2,0)、WHITE (8,0)。原生短 fixture 验证动作合法、均非终局；状态哈希分别 `016c2da3bc2cde1df023a5a4e1f253820351baa10a76bcf5eb7ac7f6da2a032d`、`60ec9030e710cc9c35cf5cd5bed1eca410e5097a156d7c3863258ce210aca4e9`，状态均含完整 historyHashes。每个模型在每个开局与 Minimax 换座一对；两个前缀不是独立抽样，存在选择偏差，不能推断泛化。
- 单个受监督 run 内用显式 20 局 schedule 交错模型和两种开局，每对先模型执黑再执白，使用完全相同的前缀及历史；完整初稿为 `web/tools/configs/baseline-screening-arena-v3-draft-20261118.json`，尚未完成最终审查/冻结。
- 至多 60 分钟墙钟、全局只允许一个受监督 job。共同绝对截止在首次启动时冻结，暂停、重启和继续运行均不能续期。每步 10 秒为响应上限，含每步冷 Worker/模型加载；两个 profile 都设 5 秒内部预算，当前 worker 将其限制到 5 秒，不能说两类算法花费相同算力。同步验收和画面渲染不在硬响应中断范围；记录完整时间和是否超出。每局最多 200 个前缀后动作；超过上限标记截断。
- 因原 GAIL 两局耗时约 202 秒，十对未必在 60 分钟内完成。必须呈现每模型计划/完成的配对、自然终局、超时、非法、身份错误、worker 错误、无结果、截断和未开始；只有双方自然终局的一整对用于成对分析，其他如实列出，不把 timeout winner 混入规则胜负，不因预算结束假定结果或宣布冠军。保留请求、加载 hash、进度/最终消息、公共战术与 PASS 覆盖及每步耗时，不能把进度候选当最终采用。

## 实施与门槛

新的 arena schema `lifeline-baseline-arena-v3-openings` 扩展原 runner：单 run 可提供一或两个显式前缀、二至六个 profile 和显式赛程，ID 包含开局与双方 profile 索引；配置、源及模型 hash 进入身份。每局把开局独立保存为含逐步状态承诺、完整原生最终状态与历史的 proof，Worker 后续动作单独计数；恢复从开局和已记录动作重放，发现状态、历史、身份或结果矛盾即停。原 v1/v2 调用路径和冻结旧证据不重写；任何源码变化仍会导致旧 run 不能在新代码身份下恢复，应保留旧版本与证据。

`node web/tools/verify-ai-baseline-arena-20261117.mjs` 本次退出 0（7.37 秒，旧确定性 PASS fixture）；`node web/tools/verify-ai-baseline-openings-20261118.mjs` 本次退出 0（3.28 秒），覆盖合法/非法、不同/重复/已终局开局、交换座位、yield 后恢复，以及重封口的前缀状态、哈希和 game ID 篡改。短 fixture 不是实际 AI 对局、性能比较或完整无人值守恢复证据。新增 `web/tools/verify-ai-baseline-screening-20261118.mjs` 已在确定性显式赛程 fixture 中覆盖，尚未对真实模型 checkpoint 独立回放。

启动前必须：对最终 runner、开局、identity closure 与 verifier 进行独立审查；在最终代码上执行带监督器的中断/恢复测试与已有回归；以现有监督入口独立管理包含完整赛程的单一 job，保证统一绝对截止，并验收停止/预算耗尽。冻结每个 config、job、源、Node、监督器/guardian 及对应模型 hash；分别记录终局、失败、截断、恢复及独立复核。上述任一门槛未完成不得启动长筛选。

更新：最终 runner 的显式赛程/开局/独立 verifier 确定性短 fixture 退出 0（5.08 秒）；旧 v1 恢复 fixture 退出 0（7.43 秒），旧 v2 真实 Worker 恢复 fixture 退出 0（3.26 秒）。v3 真实 DQN/Minimax2 的短监督强杀恢复 fixture 退出 0（8.33 秒），在合法开局下持久化动作并核实进程身份后强杀，2 次 attempt 保持前缀、已完成动作与原绝对截止；8 步后两局均是截断，不能称自然终局或棋力比较。该真实模型 checkpoint 尚未用独立 verifier 重放。所有结果以当前源码哈希为界；源码或依赖改变后应重验。
