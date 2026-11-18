# AlphaGo / AlphaGo Zero 与当前训练链的算法审查

审查时间：2026-11-18。本文针对 `native-search-joint-10h-1794998400277` 的隔离研究链，不改变运行中的配置或源码，不以训练 loss 代替棋力结果。目标是程序自主生成训练数据、训练并通过对局改进棋力，而不是由总控逐步手工选棋。当前累计计算窗口仍到 `1795034400277` 为止。

## 原论文实际做了什么

1. **AlphaGo Fan，2016**：Silver 等，*Mastering the game of Go with deep neural networks and tree search*，Nature 529, 484–489，[论文 DOI](https://doi.org/10.1038/nature16961)，[DeepMind 原文 PDF](https://storage.googleapis.com/deepmind-media/alphago/AlphaGoNaturePaper.pdf)。先用人类棋谱监督训练 policy，再通过与历史版本自博弈的 policy gradient 改进 policy；另用自博弈终局训练 value。实际 MCTS 使用网络先验与 value，并结合快速 rollout 结果。论文中的 SL policy 和 RL policy 扮演不同角色，不能简化成「一个双头网络照着 MCTS 访问数训练」。
2. **AlphaGo Zero，2017**：Silver 等，*Mastering the game of Go without human knowledge*，Nature 550, 354–359，[论文 DOI](https://doi.org/10.1038/nature24270)，[UCL 作者存档全文 PDF](https://discovery.ucl.ac.uk/id/eprint/10045895/1/agz_unformatted_nature.pdf)。从随机初始化、仅使用规则开始，用一个共享网络输出 policy 与 value；以当前最佳网络引导 MCTS，自博弈采样动作，生成 `(s, π, z)`，使网络拟合搜索访问分布及终局胜负，并循环迭代。网络和搜索在训练闭环中互相改进；这不是搜索必然优于网络的数学保证，也不意味着少量对局足以达到论文棋力。
3. Zero 的论文具体流程在近期 50 万局中均匀采样状态，训练和生成并行；新模型与最佳模型进行 400 局比较、胜率超过 55% 才替换。自博弈每步 1600 次模拟，前 30 手按访问分布采样、之后接近贪心；根先验加入 Dirichlet 噪声（论文 Go 参数 ε=0.25、α=0.03）。使用合法旋转、反射增强。论文还使用 64 GPU workers 等大规模资源；这些数值是原论文事实，不是对本项目、三角棋盘或本机预算的默认参数。

## 当前现场对照

| 机制 | 当前状态与证据 | 不应误认成 |
|---|---|---|
| 双头 NN | `native_policy_value_core_v1.py`、`native-policy-value-trained-inference-v1.mjs` 有 policy/value；`train_native_policy_value_v1.py` 支持 policy CE、value MSE 及 head_only/joint。第一轮 joint 300 次更新后参数确实改变，第二轮拟合依各自完成收据认定。 | 仅有双头结构不等于 Zero 的残差网络、训练规模或高棋力；head_only 固定旧 policy 与 shared。 |
| MCTS 改进 policy | `native-policy-value-search-v1.mjs` 用网络 prior/value 做 PUCT；`native-search-sampling-v1.mjs` 将合格访问数按 τ=1 采样，`native-search-dataset-from-arena-v1.mjs`/`qualify-native-search-policy-v1.mjs` 保存搜索分布。原生规则和历史含 PASS；搜索全根覆盖是数据资格条件。 | 访问分布是有限预算的近似搜索目标，不是经过严格 Minimax 验证的最优标签；root 强制先覆盖不同于原论文完全照搬。 |
| 终局 z 与行动方 | `native-mixed-dataset-from-arena-v2.mjs` 对自然终局将 C 搜索状态及其余双方自主行动分别纳入，按各行动方产生终局值；非自然终局不伪造 z。 | 混合对手产生的 z 是该行为分布下的终局样本，不是当前纯自博弈策略或最优对手的真实胜率；固定 setup 动作不当自主决策。 |
| 程序自动对弈 | v7 arena 按冻结赛程自行搜索、走子、持久化和恢复，无须人逐手下棋；第二轮数据有 44ae 对 27db 的双向比赛，也有 C 对 Minimax3/GAIL。 | 两个不同冻结 C 互相下棋是自主模型对弈，但不是 Zero 论文的同一当前 best 模型对自身持续生成整批数据；不能把总控分阶段手工准备称作已经实现自主训练闭环。 |
| 对手池 | 第二轮明确含两个历史 C、Minimax3、GAIL，先采 6 局空前缀，再 24 局前缀赛；多对手有利于发现自博弈盲区，尚待实测。 | 不是论文 Zero 的纯 best-vs-best 分布；混合值样本也会改变拟合目标。 |
| 周期迭代/晋升 | 已有人控制的多阶段 data→fit→eval，并具备候选/状态持久化、绝对截止、恢复基础。 | 本链尚未发现自动、反复的 best→自博弈→训练→独立评测→有条件替换循环；本轮8局参考只作开发选候选，不是可靠的自动晋升证明。 |
| 长期 replay | 当前 trainer `torch.randint` 从本次冻结训练集的 eligible rows 有放回采样；mixed manifest 保留追溯和 split。 | 不是跨多代、可控容量的新旧数据长期 replay 窗口；不得把相关状态或同一开局换座视为独立棋局。 |
| 探索 | 当前 PUCT `priorMix=0.05` 是固定均匀先验混合；v7 对合格搜索全程 τ=1 采样。 | 均匀混合不是 Dirichlet 随机噪声；当前未见自博弈根 Dirichlet 或按棋步变化的温度日程。不能直接搬围棋参数。 |
| 对称增强 | 本链所查 trainer 和采样器未见训练时旋转/反射增强。 | 三角棋盘、初始根、历史与先手保护规则可能破坏某些几何或换色对称；仅在规则状态、actor、历史、合法行动、结果及动作映射均证明保持后使用。 |
| 推理吞吐 | `native-pv-arena-adapter-v1.mjs` 每一步启动 Worker，worker 冷读并加载候选，`native-policy-value-search-v1.mjs` 的叶节点使用同步 evaluator。已见内部搜索 deadline 占满；当前搜索本身不是 GPU 批量推理。 | 训练时使用 CUDA 不等于对局推理使用 GPU；不能凭模拟上限宣称达到相应搜索量，也不能仅凭推理快宣称棋力提高。 |

现场示例：在本次读取的 26 局已完成数据中，557 次 C 搜索中位数 89 次模拟，541/557 根覆盖完整，532 次触及内部搜索 deadline；这些是中途数据、非最终完整汇总。此前同样内部 7.5 秒的两局强档 screen，13 次 C 搜索中位数 350 次模拟，均触及内部 deadline；两局仍都负 Minimax3。内部 deadline 后合法返回不等于 10 秒外限超时。当前实验结果不能证明加长搜索就能改进棋力。

## 最小下一项：让程序产生针对短战术败局的改进目标，再做配对对照

先让现有 data 与两种 fit 和冻结评测继续，不插队、不修改 identity。若参考局显示仍被快速击败，最小可证伪实验是**隔离式自动败局诊断与根部一手威胁筛查**：程序从自然终局和对应完整状态自动筛选败方决策，在原生规则下比较 PUCT 原选与其他高访问候选，枚举下一实际行动方可行的直接切断及 PASS，记录行动前后实际状态与有限时间的完成状态；使用同一批固定败局及从未用于筛选的后续对局验证。现成 `RootTacticalOverlay.js` 已提供仅前两名候选、下一行动方直接切断与 PASS 的保守筛查，不覆盖全部战术，也不证明强制胜；本任务不运行该实验。

保留 NN 学习为核心：只有实验证明筛查改善后，才在隔离研究链中把经过完整原生重放和明确资格校验的搜索结果作为后续训练实验的候选数据，再进行自动 self-play → 新数据 → fit → 同预算换座对照的一个完整可恢复迭代；设持久 checkpoint、避免重复 worker、保留可恢复的失败、截止与停止控制。是否真的加入该目标、以及数据质量，应由该轮冻结实验结果决定，而非人工替代落子。多代 replay、根噪声/温度日程和吞吐优化随后单独做消融：先建立可重复的改进信号，避免同时改变全部变量无法归因。

现有 adapter `native-pv-arena-adapter-v1.mjs` 强制验证 PUCT 访问最大根为所选动作；直接在原 worker 输出后改选点会得到 identity-error。任何战术层须新建隔离的 decision schema/worker/验证与来源绑定，原始网络输出、搜索访问、干预原因及行动不得混记；战术检查时间须从同一 7.5 秒内部预算扣除，整体含加载与校验不得越过外部 10 秒。额外筛查可能挤占搜索、漏过非前两名或错失长远利益；反例是 NN 原动作已避免更深陷阱而一手安全指标选择了短视动作，因此必须保留无干预对照并统计未完成、覆盖与运行耗时。稳定化推理可提高单位时间搜索数，但也可能因搜索误差放大或访问分布变化而降棋力，同样需对局验证。

**产品边界**：本会话用户已批准当前高级 AI 目标中单独版本化的原生终局价值学习与近似搜索自对弈路线，可以用于训练隔离的未来产品候选，与 v1 教师对照并行；协议草案本身不代表实现或验证已经完成。搜索访问仍是近似目标，终局结果仍是终局样本，不能冒称 v1 精确教师标签或重标既有冻结证据。候选是否达到目标棋力、能否在设备上运行并获得产品准入，仍须分别验证；其他训练任务继续遵守 v1 教师规则，长任务仍须满足恢复和原截止要求。
