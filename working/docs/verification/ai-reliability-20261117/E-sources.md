# E 角色：原论文来源与可支持主张

核验范围：按任务给出的论文逐项追踪原始出版页、arXiv 作者稿或 OpenReview 论坛页。以下“全文”指实际读取作者稿正文；“摘要”指只读到摘要/元数据。论文中报告的表现是特定实现、规则、预算和对手下的实证结果，不自动成为本项目上的保证。本表用于来源与适用边界整理，不裁定复杂理论。

## 来源与证据边界

| 论文（题名、年份、作者/方法） | 原始出处与实际可读范围 | 原论文结果成立的实验条件 | 可支持什么 | 不能直接推出本项目什么 |
|---|---|---|---|---|
| **Mastering the game of Go with deep neural networks and tree search** (2016), Silver et al.; supervised policy + policy-gradient RL、value network 与 MCTS 的 AlphaGo | [Nature 原文页](https://www.nature.com/articles/nature16961)（请求被 Nature JavaScript challenge 拦截）；[Europe PMC 书目信息](https://europepmc.org/article/MED/26819042)；DOI `10.1038/nature16961`。Firecrawl 可读书目/摘要，不能读全文；Europe PMC 标为非开放全文。 | 摘要支持的直接结果是 AlphaGo 在 19×19 围棋中以五局对局 5–0 击败欧洲冠军 Fan Hui。该系统使用人类棋谱监督初始化，再用自我对弈强化学习及搜索；不能把此结果表述成无先验、无监督的 tabula rasa 结果。 | 神经策略/价值评估结合树搜索，能在特定围棋程序与比赛协议下达到冠军级表现。 | 不证明本项目的任意盘型、规则版本、多人零和结构或弱化搜索预算具有相同棋力；也不证明单纯的策略网络/训练回路能复现 AlphaGo。全文实验细节本轮未读，未据此做更强断言。 |
| **Mastering the game of Go without human knowledge** (2017), Silver et al.; AlphaGo Zero | [Nature 原文页](https://www.nature.com/articles/nature24270)（请求被 JavaScript challenge 拦截）；[Europe PMC 书目记录](https://europepmc.org/article/MED/29052630)；DOI `10.1038/nature24270`。仅确认 Firecrawl 书目/摘要，未能读取原文全文。 | 摘要支持“从随机初始化、仅规则与自我对弈学习，在围棋中达到超人水平”；系统仍结合神经网络与 MCTS。Nature 正文受阻，本轮不列精确训练硬件、时间或比赛比分作为核验事实。 | 证明特定围棋实现能在不使用人类棋谱的条件下，通过自我对弈及搜索取得强棋力。 | 不证明完全通用、无搜索预算依赖，或能迁移至 Line Game；也不证明本项目的训练数据、模型、恢复/评测流程可靠。 |
| **A general reinforcement learning algorithm that masters chess, shogi, and Go through self-play** (2018), Silver et al.; AlphaZero | [Science 原文页](https://www.science.org/doi/10.1126/science.aar6404)（403）；[作者公开 arXiv 稿](https://arxiv.org/abs/1712.01815) / [HTML 全文](https://arxiv.org/html/1712.01815)，已读取作者稿正文。正式论文 DOI `10.1126/science.aar6404`。 | 论文把同一基本算法用于三种明确规则的两人棋类，分别训练模型并与各游戏的强程序比较；作者稿称从随机参数开始、除规则外不使用领域知识。网络、自我对弈 MCTS、训练量及各游戏基准都属于实验设置。正文也说明每种游戏单独训练，噪声随合法动作数量缩放。 | 支持“同一算法设计可适配若干有限、规则明确的完全信息棋类”，并提供了各自对强专用程序的实证比较。 | “general”不能解释成对任意游戏即插即用；没有测试本项目的特定规则/多人环境或低预算设置。结果不能替代与本项目目标对手、规则、先后手、预算相匹配的评估，也不证明模型推理或服务可靠性。 |
| **Accelerating Self-Play Learning in Go** (2019; arXiv v5 2020), David J. Wu; KataGo | [arXiv 摘要与版本](https://arxiv.org/abs/1902.10565)；[作者稿 HTML 全文](https://arxiv.org/html/1902.10565)，已读取。 | 正文报告：特定 KataGo 训练方案在 Go 自我对弈上以少于 30 块 V100 GPU 训练 19 天，达到/超过 ELF OpenGo 最终模型强度；作者报告相对可比方法约 50 倍计算量缩减。其改进包括通用训练/搜索技术，也包括围棋专用特征和分数目标；论文明确区分两类改进。 | 可支持围棋自我对弈中，搜索目标、数据效率、网络结构等改动值得分别验证；也说明领域专用工程对结果有贡献。 | 50× 是论文定义的比较和硬件/实现下的报告，不是跨任务复杂度定理。KataGo 结果不证明本项目训练预算、模型棋力、跨规则泛化、胜率校准或在线可靠性。 |
| **Gumbel AlphaZero / OpenReview `bERaNdoegnO`**（任务所给标识；题名、年份和作者本轮未能核验） | [OpenReview 论坛链接](https://openreview.net/forum?id=bERaNdoegnO)。论坛页返回浏览器验证页，PDF 与 API 请求被拒（403）；Firecrawl 研究索引也未找到该 ID。**原始页面可追踪，但本轮无法确认其对应文献元数据或读到摘要/全文**。 | 未核验，故不转述任何结果、设置或理论主张。 | 只能说明存在待检查的 OpenReview URL；不据此支持任何方法主张。 | 在确认论坛元数据、版本和正文前，不应把 Gumbel AlphaZero 的任何结果引用为证据。下一步须从 OpenReview 原作者稿/作者公开版本补核。 |
| **Proximal Policy Optimization Algorithms** (2017), Schulman, Wolski, Dhariwal, Radford & Klimov; PPO | [arXiv 原始记录与摘要](https://arxiv.org/abs/1707.06347)；arXiv HTML 构建页无法呈现正文（页面注明 PDF 版本）；仅读到摘要和书目元数据。 | 摘要陈述 PPO 在模拟机器人运动与 Atari 基准上的实验结果，比较对象为在线策略梯度方法；论文称其在样本复杂度（经验结果）、实现简洁性和耗时之间有良好折中。 | 支持 PPO 是一种可用于在线策略优化的经验算法，并支持在论文所列基准范围内的比较结论。 | 摘要不提供足以复核的完整逐项设置/数据；PPO 论文不是安全性、胜率、最优性、可靠恢复或本项目策略强度保证。 |
| **Playing Atari with Deep Reinforcement Learning** (2013; arXiv v1), Mnih et al.; DQN 系列的原始工作 | [arXiv 记录](https://arxiv.org/abs/1312.5602)；[作者稿 HTML 全文](https://arxiv.org/html/1312.5602)，已读取。 | 作者在 Arcade Learning Environment 的七个 Atari 2600 游戏上测试同一卷积网络/学习算法设置；输入为预处理像素帧，学习使用 Q-learning 变体和 experience replay。摘要的具体结论是六个游戏超过先前方法、三个超过人类专家。 | 支持深度 Q 学习在特定视觉控制基准上从像素学习到有效控制行为。 | 不证明 DQN 在本项目的离散/结构化动作、完整规则状态或多人对抗场景上稳定或强；也不证明其在训练分布外、对手变化或游戏规则切换时安全。 |
| **A Unified Game-Theoretic Approach to Multiagent Reinforcement Learning** (2017; arXiv), Lanctot et al.; PSRO | [arXiv 摘要与版本](https://arxiv.org/abs/1711.00832)；[作者稿 HTML 全文](https://arxiv.org/html/1711.00832)，已读取。 | 正文实验用 Reactor 学习近似响应，并在部分可观测网格游戏和扑克设定中测试策略泛化；核心流程是在策略集合上构造经验元博弈、用元求解器选混合策略并迭代近似最佳响应。 | 支持显式对手策略池/经验元博弈可作为研究多智能体过拟合和对手多样性的框架；论文展示了指定任务中的实验可行性。 | PSRO 不自动给本项目均衡、强度或稳健性保证；近似响应质量、策略池覆盖、元求解器与环境评估都影响结果。指定任务结果不能直接外推至本游戏的规则、人数和对手池。 |
| **Safe Reinforcement Learning via Shielding** (2017; arXiv), Alshiekh et al.; temporal-logic shield | [arXiv 摘要](https://arxiv.org/abs/1708.08611)；[作者稿 HTML 全文](https://arxiv.org/html/1708.08611)，已读取。 | 正文将安全/正确性写为时序逻辑规范，基于可用的模型/转移信息综合 shield，并在网格机器人、自动驾驶情景、Seaquest 和水箱例子中实验。论文讨论 shield 对学习器收敛保证的要求；保证依赖规范、模型与 shield 实现满足其假设。 | 支持“若有明确、形式化安全性质并能正确实现约束 shield，可在决策前过滤或在决策后纠正违规动作”的方法框架。 | 不能据此声称本项目现有合法动作掩码或运行时校验已经形式化证明安全；没有绑定本项目状态转移模型、规则版本和全部动作路径时，不能外推论文保证。 |

## 局限与后续核对

- 本次浏览工具的 Firecrawl 额度耗尽，出版商页面的 Nature JavaScript challenge、Science 403 和 OpenReview challenge/403 使若干原始全文不可读。不能将“网页可打开/书目存在”写成“已读全文”。
- AlphaGo (2016)、AlphaGo Zero (2017)、Science AlphaZero (2018) 的出版商版本未能直接读取；其中 AlphaZero 使用作者公开 arXiv 稿核正文，其余只以可追踪原始页面与索引摘要为证。
- PPO 的 arXiv HTML 不含正文，本轮只用 arXiv 原记录摘要，不细化其基准胜负与数字。
- Gumbel OpenReview ID 未确认题名、年份、作者或修订版本。后续可从有 OpenReview 访问权的浏览器读取 forum 页和 PDF，并比对论文标题/作者/年份后再补结果与实验条件。
- 本表只建立文献范围与主张边界；没有独立复现论文实验，也没有裁定复杂理论条件。将论文结论迁移到本项目时，应另行绑定本项目规则版本、目标对手、搜索/训练预算、评测协议及统计单位。

## 引用

Silver, D., et al. (2016). *Mastering the game of Go with deep neural networks and tree search*. Nature, 529, 484–489. https://doi.org/10.1038/nature16961

Silver, D., et al. (2017). *Mastering the game of Go without human knowledge*. Nature, 550, 354–359. https://doi.org/10.1038/nature24270

Silver, D., et al. (2018). *A general reinforcement learning algorithm that masters chess, shogi, and Go through self-play*. Science, 362(6419), 1140–1144. https://doi.org/10.1126/science.aar6404. Author manuscript: https://arxiv.org/abs/1712.01815

Wu, D. J. (2019/2020). *Accelerating Self-Play Learning in Go*. arXiv:1902.10565. https://arxiv.org/abs/1902.10565

Schulman, J., Wolski, F., Dhariwal, P., Radford, A., & Klimov, O. (2017). *Proximal Policy Optimization Algorithms*. arXiv:1707.06347. https://arxiv.org/abs/1707.06347

Mnih, V., et al. (2013). *Playing Atari with Deep Reinforcement Learning*. arXiv:1312.5602. https://arxiv.org/abs/1312.5602

Lanctot, M., et al. (2017). *A Unified Game-Theoretic Approach to Multiagent Reinforcement Learning*. arXiv:1711.00832. https://arxiv.org/abs/1711.00832

Alshiekh, M., et al. (2017). *Safe Reinforcement Learning via Shielding*. arXiv:1708.08611. https://arxiv.org/abs/1708.08611

## 总控补充核验

2026-11-17，总控通过系统证书校验的 `curl.exe` 读取 Google DeepMind 的 Mctx 官方 README。该文件把 OpenReview `bERaNdoegnO` 链接标为 Gumbel MuZero，并明确说明 policy improvement 的保证以行动值被正确评估为条件。它还列出有限模拟预算、prior logits、value、recurrent function 和训练用 action weights 的接口。这份官方实现说明为候选的条件审查补充了来源，原论文的正文、完整命题与实验条件仍待核验。本轮不据此选择或实现 Gumbel 搜索。[Mctx 官方说明](https://github.com/google-deepmind/mctx/blob/main/README.md)

本机直接访问 OpenReview API 也返回 HTTP 403，DeepMind 论文页的 TLS 吊销状态查询未完成。没有关闭证书校验。正文访问缺口保持记录。
