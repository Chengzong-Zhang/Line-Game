# 多人 AI 开发结果核对清单

当前结论：首轮 v1 棋力门槛失败；第二轮 v2 通过其预先规定的旧门槛，
但困难档仍不足以证明高于中等档。v3 困难档单独 8 局筛选通过；最终 32 局
中困难对中等和终极对中等均为 43.75%，但终极对困难仅 18.75%，因此强化
门槛失败。v4 的 32 局也已完成：困难对中等 37.5%，终极对中等 50%，
终极对困难 22.9167%，仍低于 23.75% 固定参考门槛。追加训练、组合资产
审计和本轮回放完成；四档严格梯度及成熟终极档尚未得到对战证据支持，
条件式 7/9 路和 15 路扩展均未启动。浏览器成功与失败记录均在下文保留。
这些都是本地开发证据，不能表述成成熟的全尺寸冠军或四档严格单调的强度保证。

## 已完成的数据、选模与训练

- [x] **数据**：110 条轨迹、3,323 个策略标签，覆盖 2–6 人及每个整数尺寸
  5–15；17 条自然终局、93 条在 32 步截断。截断轨迹没有伪造终局奖励。
  所有动作经标准规则回放，另有 220 次完整合法着集合探针。
  证据：[data-summary.json](data-summary.json)、[data-protocol.md](data-protocol.md)。
- [x] **双人选模**：17 个现有模型共 108 局自然终局，其中共同 minimax 对手
  筛选 68 局、五强循环赛 40 局。范围仅尺寸 5/7、双方座位；研究神经网络
  使用 PUCT 4 次模拟，MLP 使用原产品贪心推理，不能称为等算力架构比较。
  SAC 在五强赛中得 11.5/16 分，是本次有界开发筛选的领先者。
  可迁移 GNN 初始化仍为 Topology transfer seed 2026092202；SAC 通过教师
  标签蒸馏传递知识，并未把 MLP 参数冒充为 GNN 参数。
  证据：[all-model-parent-selection.json](all-model-parent-selection.json)。
- [x] **旧候选训练**：简单策略 300 次更新；终极 GNN 先 300 次，再接受 SAC
  辅助标签训练 100 次。两阶段 CUDA 恢复验证、导出数值检查及各 88 个真实
  多人状态上的 JS 推理对齐通过。旧权重 SHA-256 为
  `5bddac4bc411a01d263bb7deda410946c99bf24faa635578ec0db6bbcfc49508`。
  训练以完整轨迹划分集合，但有 177 个相同序列化状态跨集合出现；这不等于
  完全独立的状态验证。训练损失下降和数值对齐均不等于棋力提升。
  证据：[training-summary.json](training-summary.json)。

## 四轮已完成的实战验证

每轮 32 局，均为尺寸 5、3–6 人、挑战者首位/末位，其余座位使用对手档。
并列赢家平分一个胜利份额；相应平均 `1 / 人数` 参考值为 **23.75%**。

| 对战组合 | v1 平均胜利份额 | v2 平均胜利份额 | v3 平均胜利份额 | v4 平均胜利份额 |
| --- | ---: | ---: | ---: | ---: |
| 简单 / 中等 | 6.25% | 6.25% | 6.25% | 6.25% |
| 困难 / 中等 | 18.75% | 18.75% | 43.75% | 37.50% |
| 终极 / 中等 | 4.17% | 50.00% | 43.75% | 50.00% |
| 终极 / 困难 | 16.67% | 31.25% | 18.75% | 22.9167% |

- [x] **v1：失败**。32 局全部自然终局，2,314 动作与模型身份、标准终局比分
  独立回放通过；三项强度条件均失败。原结果保留。
  [runtime-pilot.json](runtime-pilot.json)。
- [x] **v2：旧门槛通过，困难档仍不足**。32 局全部自然终局，2,246 动作全部
  回放通过。终极对中等及困难的份额满足旧门槛，但困难对中等仍低于参考值。
  因此尚不据此宣称四档梯度成立，也没有启动准备中的 7/9 路 48 局扩展评估。
  [runtime-pilot-v2.json](runtime-pilot-v2.json)。
- [x] **v3：强化门槛失败**。32 局全部自然终局，2,196 步（含 48 次 PASS）
  合法性、模型身份和标准终局比分独立回放通过。困难对中等达 43.75%，
  终极对中等达 43.75%，但终极对困难仅 1.5/8（18.75%），低于 23.75%
  参考值，唯一失败项是 `ultimateVsHardAtLeastBaseline`。不改门槛，
  不把这一候选升级为成熟最高档，未启动依赖通过结果的 7/9 路 48 局。
  [runtime-pilot-v3.json](runtime-pilot-v3.json)。
- [x] **长任务恢复**：首轮十分钟分段暴露了信号退出码被错误替换的问题，已
  窄修并通过四次强制分段中断恢复验证。保留全部失败收据，原 31 局与 2,301
  步不重跑；仅监督器身份经严格迁移，棋局工作身份与原总时限保持不变。
  [runtime-pilot-supervisor-recovery.json](runtime-pilot-supervisor-recovery.json)。

## 速度已验证的范围与大盘限制

- [x] **v2 真实桌面 Chrome Worker**：112 个请求，最大 **838.8 ms**；选择的
  模型身份、请求版本、落子合法性与原局面不变均核验通过。覆盖四档、3–6 人、
  5/9/15 路初局、15 路中后盘和真实连续 PASS 终局威胁。
  [browser-runtime-v2.json](browser-runtime-v2.json)。
- [x] **原始浏览器记录复算**：困难仅 **3/28** 个状态完成至少一轮全部根候选
  比较，终极为 **4/28**；与中等动作相同分别为 **27/28、26/28**。每档的
  20 个 15 路状态均未完成整轮比较。四个终局威胁中，两高级档的终局叶计分
  次数均为零。因此快速返回主要依靠预先取得的中等策略后备着，不能解释为
  复杂大盘上同等深度搜索已无损提速或强度优势已经成立。
  [browser-v2-search-coverage.json](browser-v2-search-coverage.json)。
- [x] **专项反例**：原 4 人 15 路复杂终局计分超时已成为紧凑可回放测试；
  验证计分内部限时中断、小棋盘精确比分不变、候选合法与源状态不变。
  三人中等 v4 在 7/9 路六个中后盘的最大完整决策耗时为 413.68 ms。
  [terminal-deadline.json](terminal-deadline.json)、[medium-v4-stress.json](medium-v4-stress.json)。

以上时间属于已测机器、版本与局面，不是任意设备、任意状态的一秒上界。
限时结束未完成的搜索阶段属于明确的质量/时间取舍；不能统称为等价剪枝。

## v3 与追加训练

- [x] **v3 困难档单独筛选**：尺寸 5、3–6 人、首/末座 8 局全部自然终局，
  617 步标准规则回放和模型身份验证通过。困难对中等得 3.5/8 胜利份额
  （**43.75%**，3 胜、1 并列、4 负），高于 23.75% 参考值；分人数为
  3 人 25%、4 人 0%、5 人 50%、6 人 100%，每人数只有两局，不能视为
  各人数都有优势。139 次困难决策中 121 次完成 12 步阶段，70 次完成
  24 步阶段（50.36%），其中 23 次与 12 步阶段选点不同；18 次没有完成阶段。
  困难耗时 p95 651.42 ms、最大 664.90 ms；这组筛选独立于最终 32 局，
  不作为其已完成对局复用，也不代表新终极权重或大盘强度通过。
  [v3-hard-screen.json](v3-hard-screen.json)、
  [v3-hard-screen-phases.json](v3-hard-screen-phases.json)。
- [x] **追加教师标签**：既有 88 条多人轨迹的 176 个唯一状态已完成；
  28 个目标来自完整 24 步 rollout 阶段，148 个来自中等策略后备。
  新增 1,408 个加权样本是 176 个目标各 8 倍权重，不是额外独立观察。
  原 3,323 个样本保留，22 条双人轨迹逐字节不变。独立审计重算合法集合、
  softmax、PASS 质量均一致；148 个后备目标还与实际中等运行时重算一致。
  一个教师首选 PASS，而本次训练仅拟合放置位置的条件分布，这一限制保留。
  [rollout-overlay-summary-v1.json](rollout-overlay-summary-v1.json)、
  [rollout-overlay-independent-v1.json](rollout-overlay-independent-v1.json)、
  [rollout-overlay-medium-runtime-v1.json](rollout-overlay-medium-runtime-v1.json)。
- [x] **第三阶段后训练与数值核验**：已执行 100 次更新，按预定验证交叉熵
  选中第 75 步；同目标分布上的交叉熵从 2.15542 降至 2.13747。继承更新链
  为 300 + 100 + 75 = 475，与本阶段实际执行 100 次是不同口径。真实 CUDA
  恢复验证和 88 个多人状态的 JS 数值对齐通过；新权重 SHA-256 为
  `34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a`。
  组合资产独立审计和最终实战结果另计，不由损失下降推断棋力改善。
  [training-rollout-notes.md](training-rollout-notes.md)、
  [rollout-refinement-numerical-verification-v1.json](rollout-refinement-numerical-verification-v1.json)。
- [x] **三阶段组合资产独立审计**：核对父权重链、111 个数据文件、数值报告、
  实际恢复测试依赖与最终推理源码；简单策略保持首阶段 300 次更新结果，
  终极选中更新链 475 次与实际共执行 500 次分开记录。此审计核对本地组合
  输出，不等于应用已加载它或实战已经通过。
  [assembly-independent-v3.json](assembly-independent-v3.json)。
- [x] **v3 32 局评估及审计完成，强度门失败**：独立冻结版本完成全部对局；
  监督器首次尝试正常完成，无异常重启。困难 419 次决策中 402 次完成 12 步、
  272 次完成 24 步阶段；终极 197 次中分别 183 次、96 次，另有 73 次完成
  36 步阶段。困难和终极的最大决策耗时分别 661.27 ms、659.64 ms。阶段完成
  和速度均不替代本轮失败的棋力门槛。
  [runtime-pilot-v3-phases.json](runtime-pilot-v3-phases.json)。
- [ ] **后续 7/9 路 48 局未运行**：v3 的强化门槛未通过，保留预注册协议和
  条件配置，不能以旧 v2 的门槛通过绕开此次失败。最终浏览器记录见下文。

新结果到达后在此追加明确版本与证据，不将待验项改写成历史通过。

## 追加：GNN 推理的等价提速

- [x] 省略空邻接行无偏置投影的全零乘法。104 个状态（88 个原始数值探针
  加 16 个 15 路局面，其中 12 个有 631 节点）上的最终隐藏层、落点分数、
  PASS/value 分数与合法着概率均逐位相同，原规则状态不变。
- [x] 相同 16 个局面交替测试 7 轮，整组推理中位耗时由 1,967.4 ms 降至
  1,413.5 ms，减少 **28.15%**；每个局面的中位加速为 1.16–1.78 倍。
  这里只测 Node 完整模型推理，不包括加载、Worker 往返和搜索。
- [x] 新推理源码的最终浏览器端到端复验已完成，见下文最终 v3 记录；
  上文旧版 112 请求记录仍仅作为原版本历史证据。

证据：[model-empty-relations-v1.json](model-empty-relations-v1.json)。这项改动
保留已验证输入上的逐位输出，未删除合法动作或非空邻接关系；它与前文
未完成搜索时使用后备着的时间/质量取舍是不同的验证结论。

## 追加：复用完整根候选排名

- [x] 仅在线性后备策略明确提供完整排名、且与搜索基础策略为同一规格时复用
  已算好的全部合法候选。三人 v4 短名单不复用，PASS 与阶段深度保持不变。
  12 个固定局面的完整阶段评分、排序和走法逐位相同；源局面不变，三人
  5/7/9 路短表和不同规格不会误用。
- [x] 7 个 15 路局面预热、交替测量 5 轮，根候选准备时间各局面中位数之和
  从 2,415.6 ms 减到 1,991.6 ms（**17.55%**）。这里包含后备策略、合法性
  验证、根枚举和排序，但不含之后推演，不能等同于端到端耗时下降 17.55%。

证据：[root-ranking-reuse-v1.json](root-ranking-reuse-v1.json)、
[independent-final-candidate-review-v4.md](independent-final-candidate-review-v4.md)。
最终 32 局和浏览器复验使用这一版源码；此前 8 局筛选仍绑定其原源码。

## 最终 v3 浏览器速度与搜索覆盖

- [x] **普通 Worker 112 请求**：四档、3–6 人、5/9/15 路及 15 路复杂局面，
  最大 **823.3 ms**，无超过一秒；实际模型、请求身份、合法性、原状态保留
  与 21 个源码/资产 hash 均核验。困难完整阶段 5/28，其中 15 路 1/20；
  终极为 4/28，其中 15 路 0/20。与中等动作相同分别 24/28、25/28。
  [browser-runtime-v3-r2.json](browser-runtime-v3-r2.json)。
- [x] **每请求新建 Worker 的 24 请求**：12 个 15 路局面分别测试困难/终极，
  含 Worker 构造、模块和权重加载、推理，最大 **843.9 ms**。两档各 12 次
  均使用后备着且没有完成全根阶段。浏览器缓存未清除，也未覆盖三人 v4
  在 5/7/9 路的冷启动，不能称为全部平台、全部缓存状态的冷启动保证。
  [browser-cold-runtime-v3.json](browser-cold-runtime-v3.json)。

普通请求的有效审计是 `-r2` 版本：旧 `browser-runtime-v3.json` 的失败来自
初版汇总器误把 PASS 当作增加 turnCount；实际增加的是 positionRevision。
按规则修正汇总器后，对同一原始浏览器记录重验通过，原失败文件保留。

这组证据支持已测桌面浏览器的响应速度与运行正确性；大盘上高级档仍多数
依靠中等后备着，不能据此断言大盘棋力优势或等深度无损的一秒保证。

## v3 失败诊断与 v4 实施

六人终极对困难的两局均负，但记录显示终极推理仅均值 9.98 ms（总预算
1.53%），19 次决策全部完成 12 步，11 次完成 24 步。19 个相同输入的
困难策略配对探针中，给足 650 ms 与扣除原推理时间两条路径均返回相同
动作和完成阶段。全 8 局终极对困难的 35 次完整 36 步阶段也没有改变
24 步选点。因此目前不支持简单增大思考时间就能修复最高档的推断。
[runtime-pilot-v3-diagnosis.md](runtime-pilot-v3-diagnosis.md)。

v4 已在集成与独立隔离检查通过后冻结并启动 32 局：允许在相同深度/响应
模型下完成的候选与固定阶段入口选点比较及时发布，保持全部合法根与既有
改善阈值，不发布未完成叶值。终极档直接采用 GNN 合法落点概率最大的位置
作为初始后备着，无合法落点才 PASS；不使用未校准的 value/PASS 输出。
GNN 推理仍计入原 650 ms 总预算，困难档保持完整全根阶段的算法。
这是新算法，继续使用原强化门槛，不能宣称与 v3 走法等价。v4 还将使用
经过有界独立等价检查的新引擎 `469b9c…`；它与后续 Worker 生命周期修复
都不回写 v3 冻结目录。上文浏览器收据仅绑定其已测旧源码，新组合需重验。
[runtime-pilot-v4-protocol.md](runtime-pilot-v4-protocol.md)。

v4 使用最终 v3 权重 `34f7129…`，manifest 更新为 `d7560d…` 仅修正多人
几何的运行接口元数据。44 个人数/尺寸组合核验通过；权重、训练数据、简单
策略和选中训练链未变。这不是第四轮训练。
[runtime-metadata-v4.json](runtime-metadata-v4.json)。

集成检查覆盖 48 种调度配置和 12 个后备着场景；独立检查覆盖 3–6 人的
原生计分超时、计分异常和策略异常。它们验证同后备着条件下的完整阶段
等价、未完成比较不发布及原局面保留，不代替实战强度。
[anytime-live-integration-v1.json](anytime-live-integration-v1.json)、
[anytime-live-isolation-independent-v1.json](anytime-live-isolation-independent-v1.json)。

v4 全部 32 局自然终局，2,343 步含 71 次 PASS；模型身份、每步合法性和
标准终局比分回放通过。强化门仍失败，唯一未满足项为终极对困难胜利份额
1.8333/8 = 22.9167% 低于 23.75%。终极对困难分人数为三人 41.6667%、
四人 0%、五人 0%、六人 50%；每人数仅两局，不能据此宣称稳定优势。
失败保留，不启动依赖通过门槛的 15 路评估。
[runtime-pilot-v4.json](runtime-pilot-v4.json)。

终极 234 次决策全部有完整候选比较，合计 2,373 次；224 次完成至少一轮
全根阶段。53 次在未完成全部根时发布已完成的比较改进，其中 7 次没有
任何完整全根阶段。99 次在完成评分后保留 GNN 后备着，135 次改点，
纯 GNN 未评分返回为零。困难 475 次中 448 次完成 12 步、258 次完成
24 步；终极分别 224、117 次，另有 79 次完成 36 步。上述数据只说明
算法实际生效，不能抵销失败的棋力门。困难最大 699.55 ms，终极最大
653.10 ms，本轮没有超过一秒的决策。
[runtime-pilot-v4-phases.json](runtime-pilot-v4-phases.json)、
[runtime-pilot-v4-anytime.json](runtime-pilot-v4-anytime.json)。

运行在 10 局、686 步时为浏览器独占主动暂停，恢复沿用相同身份与检查点，
未重复完成单元，异常退出为零。通用监督器显式恢复会重置自身 deadline；
本轮另加独立原截止看门进程，并在原 30 分钟绝对截止之前完成，未实际
增加预算。看门程序通过完成、到期 STOP、损坏关闭和防重复四项验证。
[original-deadline-guard-v1.json](original-deadline-guard-v1.json)。

## 保留：新引擎与 READY 的首轮浏览器失败

`browser-runtime-v4-fail-r1.json` 记录新引擎 `469b9c…` 和 READY 生命周期
改动后的首轮浏览器检查失败：计划 112 请求，完成 90 请求后遇到六人困难
档超过 3 秒；已完成请求最大 2,694.7 ms，多项超过一秒。这轮失败不是前述
v3 汇总器的计数错误，必须保留。独立 Node 的较快结果不能抵销真实浏览器
失败；并行负载等可能因素尚未被因果验证。后续控制本任务 CPU 窗口的重测
将另存新收据，不删除或覆盖该记录，也不沿用旧 v3 的速度通过状态。

## v4 最终候选的浏览器复验

最终候选普通 Worker 112 请求通过，最大 674.5 ms，合法性、请求身份、
原局面和源码 hash 核验通过。每次新建 Worker 的首轮在第一个请求超过
3 秒，完成 0/24，保留为真实失败；刷新同源测试页后第二轮 24 请求通过，
最大 851.9 ms。此处没有清除浏览器缓存，不能将后一次成功解释为所有
启动状态都有一秒保证。
[browser-runtime-v4-final-r1.json](browser-runtime-v4-final-r1.json)、
[browser-cold-runtime-v4-fail-r1.json](browser-cold-runtime-v4-fail-r1.json)、
[browser-cold-runtime-v4-r2.json](browser-cold-runtime-v4-r2.json)。

24 个新 Worker 大盘请求均未完成全根阶段；终极 12 次中 9 次纯 GNN
后备，3 次有完整候选比较但仍保留 GNN，困难 12 次均使用中等后备。
这组速度结果不支持大盘等深度无损提速或大盘胜率已通过。

## 独立大盘晚期数据：校准通过，固定采集已启动

新流程从全新 size-15 初局生成 3–6 人局面，使用固定 v4 的 FastMedium、
GNN 落点和均匀随机混合策略。它不复用竞技局前缀，不计算训练终局奖励，
不把本次数据采集当成棋力通过。规则状态与实际 Float32 模型观察双重排重，
观察排重保守地忽略合法掩码，禁止同观察仅靠不同 history 跨集合重复。

第一版校准在启动阶段失败，零动作、没有实际数据 worker。原因是监督器
worker-host 的散列端口 52749 已被现有 Ollama 应用占用。未停止该应用，
原目录与原预算保留。新 launcher 先检查所有角色端口，碰撞时在创建预算
之前拒绝；新 worker 自行绑定 config/job 的原绝对截止，并在每动作前检查。
[late-data-calibration-v1-startup-failure.json](late-data-calibration-v1-startup-failure.json)。

修订版校准完成 4/4 条、448/448 动作和 12/12 样本，全部在 112 动作截断，
自然终局为零。实际 worker 用时 73.392 秒，约 6.104 动作/秒；监督器仅
一次 attempt、零异常，原十分钟内完成。6144 动作线性估算 16.78 分钟仅为
计划依据，113–256 动作并未测量。随后标准引擎完整回放 448 动作、核验
12 份完整合法集和 11 维实际输入、关系、RNG/prefix 与排重，全部通过。
独立核验不重算每步策略 argmax 或 CandidateFeatures16 的数值。
[late-data-calibration-v2.json](late-data-calibration-v2.json)、
[late-data-calibration-v2-canonical.json](late-data-calibration-v2-canonical.json)。

最新可靠性检查覆盖三处崩溃逐字节恢复、孤立写入隔离、PAUSE/STOP、防重、
配置/检查点损坏拒绝、真实监督器恢复、端口占用前置拒绝、无 guard 时 worker
到原截止停止和过期重启拒绝。canonical 审计按完整轨迹持久化，注入第一条
完成后的退出后，监督器从第二条恢复并在原截止前完成。
[late-data-recovery-v2.json](late-data-recovery-v2.json)、
[late-data-launch-recovery-v2.json](late-data-launch-recovery-v2.json)、
[late-data-audit-recovery-v2.json](late-data-audit-recovery-v2.json)、
[late-data-audit-launch-recovery-v1.json](late-data-audit-launch-recovery-v1.json)。

经预算复核批准，完整采集固定为每人数 train4/validation1/heldout1，共
24 个独立 seed、至多 6144 动作和 144 样本槽，60 分钟绝对预算。校准
base seed 2026102391 与正式 2026102301 加 replica0–5 完全不重合。
校准的 12 样本和额外 4 个 final state 已加入盲排重；最终排除 3303 个
规则状态、3299 个模型观察。校准 split 不用于拟合或当前教师成本协议。
完整采集已启动，原截止北京时间 2026-10-23 02:51:19；这条启动记录不代表
采集完成、教师标签、拟合或强化门通过。后续完成/暂停结果另行追加。
[late-data-v1-launch-addendum.md](late-data-v1-launch-addendum.md)、
[late-data-v1-launch.json](late-data-v1-launch.json)。

采集在 1125 个持久动作、5 条完成轨迹时为短性能窗口主动暂停，实际暂停
至新 worker 启动 174.994 秒；调度等待超过预计后恢复，未补充预算。恢复
从 1125 动作继续，原 budget 文件逐字节相同，原 guard 和 worker 截止未变。
两次 attempt 是主动暂停恢复，异常退出仍为零。首次 resume 收据只是分发
时快照，随后另存新 PID 与推进动作的验证收据，不能把旧 PID 快照当重启完成。
[late-data-v1-pause-profile-r1.json](late-data-v1-pause-profile-r1.json)、
[late-data-v1-resume-profile-r1-verified.json](late-data-v1-resume-profile-r1-verified.json)。

最终全量 canonical 审计将使用补齐不完整临时写入隔离的版本；其五项恢复
检查通过。这一修订未改变活动生成器或其冻结身份，也不回写前述校准收据。
[late-data-audit-recovery-v3.json](late-data-audit-recovery-v3.json)。

## 固定晚期数据采集与完整 canonical 审计完成

固定 24 条轨迹已全部完成，共 5810 个动作、137 份无标签样本；自然终局
3 条、256 动作截断 21 条。137 份样本按 train/validation/heldout 分为
89/24/24；三人 train 为 17 份，4–6 人 train 各 24 份，验证与保留集各人数
均 6 份。32/64/96/128/160/192 六个固定槽分别接受 24/23/23/23/22/22 份，
其余 7 槽均未到自然终局后的动作，没有补 seed、改 split 或伪造结果。

采集含三次主动暂停共 255.969 秒，总墙时 1530.814 秒；四次 worker attempt
无异常退出，原 60 分钟截止前完成，余量 2069.186 秒。第二、第三次性能
窗口暂停分别为 46.674 和 34.301 秒，原 budget 文件始终逐字节相同。
[late-data-v1-collection-complete.json](late-data-v1-collection-complete.json)、
[late-data-v1-resume-profile-r2.json](late-data-v1-resume-profile-r2.json)、
[late-data-v1-resume-profile-r3.json](late-data-v1-resume-profile-r3.json)。

随后独立监督的完整 canonical 审计通过：回放全部 5810 动作，核验 137 份
全合法集、实际 11 通道模型输入与关系、完整 history/RNG/prefix、split 与
盲排重；全部 accepted 样本之间模型观察无重复，也不命中过去数据、评估
或校准排除输入。审计用时 121.009 秒，一次 attempt、零异常，原十分钟内
完成，worker 已退出。数据 manifest SHA256 为
`408301889d59183c8ffcf2e74aa74e82f16e64dda5ba3d2da777836a751c2298`。
[late-data-v1-canonical.json](late-data-v1-canonical.json)、
[late-data-v1-complete.json](late-data-v1-complete.json)。

这仍是至多 24 个轨迹单位，不能把 137 个相关局面当独立对局。此处没有
教师标签、模型拟合或棋力提升结论；heldout 仅做完整性核验。审计也不独立
重算每步策略 argmax 或 CandidateFeatures16 数值。教师成本协议预留的四个
r0 train/ply96 样本必须按独立排除清单从后续拟合中剔除，不能修改原始数据。

## 固定教师成本结果与资格名单

独立原 job 核验后的成本收据为
[fixed-teacher-cost-v1-summary.json](fixed-teacher-cost-v1-summary.json)。四个
train/ply96 状态的 proposal 均完成，耗时分别为 0.834、2.764、2.064、2.349 秒。
这次每状态只评一个 GNN 首步，在 12/24 步和 medium/simple 两种响应下形成
16 个成本格；其中 11 完成，5 在累计 30 秒预算耗尽。五个失败全部已提交
完整根步和续局动作，发生在其后的原生领土面积计分；四人四格全部未完成，
另一个是六人 12 步 medium。最后动作提交耗时最高 3.314 秒。此处没有完整
候选集比较，没有可用标签，也没有新拟合；不能用较短 horizon、近似计分
或 medium 回填来把这些失败变成成功。成本四状态按 sampleId 和模型观察
hash 永久排除后续拟合，原始收据保留。

只读取其余 train 轨迹后，已预先封存
[teacher-qualification-selection-v1.json](teacher-qualification-selection-v1.json)：
16 个试标状态来自 15 条轨迹，其中固定 8 个资格状态来自 8 条不同轨迹、
每人数 2 个。名单按 replica 和 ply 确定，不看标签或胜负，不因缺失/PASS
替换。未来须先有至少 12 个完整可用试标且每人数至少 2 个，并要求固定
8 个资格状态全部是可用 placement 标签，才可以准备 48 个配对续局。

资格 runner 的第一版小型恢复验证通过
[teacher-qualification-recovery-v1.json](teacher-qualification-recovery-v1.json)：
合成 size5 状态上完成 48 单位、96 动作和 48 次原生回放，用时 35.476 秒；
5 次 attempt 含动作、结果、审计持久化后的 3 次有意退出。16 项检查覆盖
原预算不变的暂停恢复、实际新进程确认、防重、端口预检、临时写入隔离、
与不中断结果逐字节一致及损坏拒绝。初次 fixture 遗漏 territory-v2 后被
严格拒绝，其 FATAL 和退出记录保留在本地独立目录；随后只修了合成配置。
此恢复验证不读取真实样本，不产生教师标签，也不是实际 48 续局资格通过。

加严后的当前 runner 另通过
[teacher-qualification-recovery-v2.json](teacher-qualification-recovery-v2.json)：
39.374 秒完成同样的合成 48 单位/96 动作/48 回放，19 项检查全部通过。
新增检查拒绝重新封存但 actor 错误的动作、冻结 runtime index 与 protocol
不一致，并验证即使没有 deadline guard，worker 也会在原绝对截止时已推进
部分动作后自行 STOP。此前 v1 收据及
[初次 fixture 配置失败](teacher-qualification-recovery-initial-failure.json)均保留，
没有将恢复检查写成真实资格或棋力结果。所有监督 fixture 都已退出。

已静态对齐的
[teacher-qualification-contract-v1.md](teacher-qualification-contract-v1.md)
明确区分了原始数据、固定 16 试标 job、8 状态资格、未来 full-label job 和
装配数据身份。16 试标全部是 train/ply96+，即使资格 PASS 也不足以启动当前
训练器；之后还须单独冻结覆盖 ply32/64、ply96+ train 和独立 validation
的完整标注协议，不读 heldout，也不能用 validation 改教师或 horizon。
当前尚无该完整标注、真实资格、装配或新模型拟合，训练入口保持关闭。

## TopN=5 浏览器候选池与冷启动边界

真实浏览器完整候选池复核见
[browser-topn5-resident-v1.json](browser-topn5-resident-v1.json)。常驻 Worker
112 次请求返回 487 个候选，全部通过合法性和模型身份核验，全部低于 1 秒；
中位耗时 199.8 ms，最大 678.6 ms。其中 50 次为 fallback，15 次完整结束
候选比较。请求 TopN=5 时允许不足 5 个合法候选，核验覆盖全部返回候选。
这些响应时间结果不能把 fallback 写成完成搜索，也不代表棋力晋升。

独立的
[browser-topn5-cold-v1.json](browser-topn5-cold-v1.json)冷启动仍未通过 1 秒门：
48 次请求、198 个候选的合法性/身份通过，但有 4 次达到或超过 1 秒，最大
1519.1 ms，中位 753 ms。慢请求分布在三人 size15 终极、六人 size15 中等、
四人复杂 ply128 困难、六人终局威胁中等。故目前只能声明上述常驻 Worker
样本通过，不能声称首次加载或“任何情况下”均在 1 秒内。

这里的冷启动指为请求新建 Worker，没有清除浏览器或网络缓存；常驻测试也会
在批次边界重建 Worker。因此上述结果不覆盖无缓存的首次资源下载。

## Row flood v2 的隔离检查

旧 row 实验的几何门只核邻接/边界，未覆盖行索引与 `_pointToIndex` 一致性；
它及原始收据保留。新 `RowTerritoryFloodV2.mjs` 增加标准完整点集、全部 Map
entries、有效/无效坐标索引、行偏移、邻接/边界及 scratch 一致性检查，失败
不启用实验路径。它保持外部 live Map.get 的 deadline 检查，几何检查不捕获
控制异常，逐行传播也触发计时钩子；外部 Worker 硬截止仍必须保留。

[row-territory-geometry-v2.json](row-territory-geometry-v2.json) 的 33 项小型
检查通过，包括几何不一致拒绝、deadline sentinel 原样传播、每 64 次读取
的中止及早退后恢复；
[row-territory-scalar-v2.json](row-territory-scalar-v2.json) 的 3000 个确定 seed
标量对照全部与原生一致，覆盖 2–6 人、size5/9/15，2572 个 null 和 428 个
数值结果。helper SHA256 为
`ba8b16eab5aa99047dada951b75ab697fb9abdfecd43e20b4d7d023115b8b868`。
这不包含完整复杂终叶通过、端到端提速、教师标签或生产接入结论。

## 独立 teacher-v2 接线草稿

新版协议、任务、启动器及两个恢复 fixture 已另立文件，见
[teacher-v2-contract-draft-v1.md](teacher-v2-contract-draft-v1.md)。非终局启发
估值与原生自然终局计分使用明确不同的字段；真实成本样本仍固定为四个永久
排除状态，试标/资格仍固定 16/8，48 续局门不变。当前状态是静态草稿：
未运行恢复检查、未冻结真实 v2 成本配置、未生成真实 v2 标签或资格结果。

该初始草稿之后的恢复进展：
[fixed-teacher-v2-recovery-v1.json](fixed-teacher-v2-recovery-v1.json) 先通过
17 项；独立审查随后指出单 cell 尚未持久化的耗时会在恢复时返还，以及首个
proposal 较慢时启动身份可能迟报。修订后的
[fixed-teacher-v2-recovery-v2.json](fixed-teacher-v2-recovery-v2.json) 20 项通过，
总计 68.904 秒。每 cell 现在有首次 attempt 固定的绝对截止时间，包含暂停、
退出、回放和检查点 I/O；500 ms fixture 在检查点后暂停和强制终止后恢复，
均只保留原 1 个动作并记录 `BUDGET_EXHAUSTED`，预算字节不变。11 秒首个
proposal fixture 能及时报告已验证身份并正常完成。旧收据保留，不覆盖。

[teacher-qualification-v2-recovery-v1.json](teacher-qualification-v2-recovery-v1.json)
的 19 项通过，总计 38.266 秒：48 个合成单位、96 个动作、48 次原生回放；
动作、结果及审计持久化后各有一次预期崩溃，恢复结果与不中断对照逐字节相同。
这些均为 size5 恢复检查，仍不是真实 48 续局资格结果。

## 实际界面预热和跨请求回放

[multiplayer-warmup-game-v1.json](multiplayer-warmup-game-v1.json) 覆盖三人及
六人 size15 的实际界面请求。五次请求返回 25 个候选，均通过原生合法性回放，
并核对三个跨请求实际落子后的状态；请求前后源码身份一致，同一 Worker 完成
预热和推理。六人简单/中等/困难分别为 75.1/359.3/672.1 ms，三人中等/困难
分别为 22.3/653.5 ms。这只证明这些已观测的预热场景，未覆盖无缓存首次
下载、所有人数/复杂度/难度组合，也不证明通用的一秒上限或更强棋力。

## Teacher-v2 四状态成本结果

[fixed-teacher-cost-v2-summary.json](fixed-teacher-cost-v2-summary.json) 完成
16/16 格、0 超时；监督器两段正常执行、0 异常退出，总耗时 41.173 秒。四次
proposal 总计 7.764 秒。以下是每格绝对 wall 耗时（ms），包含检查点 I/O：

| 人数 | proposal | h12 medium | h12 simple | h24 medium | h24 simple |
| --- | ---: | ---: | ---: | ---: | ---: |
| 3 | 842.0 | 397 | 350 | 2701 | 771 |
| 4 | 2504.7 | 1910 | 1423 | 1925 | 3646 |
| 5 | 2108.4 | 2411 | 851 | 1604 | 3327 |
| 6 | 2308.8 | 2276 | 859 | 3346 | 1515 |

这 16 格全部为非终局 `heuristic-nonterminal`，原生终局格数为 0。每个状态
只测 GNN 首步，虽各有两个去重候选，却尚未完成任何完整候选比较或产出标签。
这次改变了非终局估值算法，不能把它描述为保持原生面积语义的纯提速。

[fixed-teacher-v2-trial-budget-v1.json](fixed-teacher-v2-trial-budget-v1.json)
据此保留原定 h12+h24 和 medium/simple、1200-node minimax，冻结固定 16
试标、每格 30 秒绝对上限、总计 1800 秒、60 秒 worker 分段。按每状态 2–4
去重候选粗略外推约 4.43–8.33 分钟；只用 h24 约 3.03–5.54 分钟。估算不是
完成保证，没有按标签分数调整样本；最多 256 格，仍须通过既定 12/16 标签
覆盖和固定 8 状态的全部 48 次自然终局资格门。

## Teacher-v2 固定试标完成但资格覆盖未通过

[fixed-teacher-trial-v2-summary.json](fixed-teacher-trial-v2-summary.json)
完成 160/160 格，0 超时、16 个完整比较、14 个 eligible 标签；总耗时
447.926 秒，15 个正常 worker 分段，0 异常退出。至少 12/16 及每人数至少 2
个 eligible 的条件通过，但固定 8 个资格状态并非全部 eligible，因此没有
启动真实 48 次资格续局，也没有解锁完整标签或新模型拟合。

两个不合格状态均只有一个去重 placement。其中固定资格成员
`late-p5-s15-r0-train-ply128` 有 40 个合法落点，GNN、中等、简单和
minimax1200 的首选却均为 `[18,18]`。这是候选覆盖不足；没有替换样本、
按结果调整资格名单或把单候选记录视作比较标签。

## Teacher-v3 候选扩展与验证

v3 使用独立源码和协议，保留 v1/v2 的所有证据与冻结源码。各来源原始首选
保留，并追加各来源排序中的第 2 个 placement，去重后最多 8 个候选。
minimax 只执行一次约定预算的搜索，从同一 completed ranking 取候选，记录
`scoreBound` 和 `completedDepth`；有上界分数的第 2 候选不称严格次优。
PASS 只允许来自原始首选，少于两个合法 placement 不生成替代标签。
固定 16/8 名单、双 horizon/response、永久成本排除与 v2 叶估值合同不变。

[fixed-teacher-v3-core-unit-v1.json](fixed-teacher-v3-core-unit-v1.json)
通过 48 非终局格、4 个原生终局、4 个恢复、64 个篡改/排序拒绝，以及
3–6 人各一个原生可达单合法落点边界。小图上原四首选、minimax 节点数和
完成深度均与 v2 相同。这是核心契约单测，真实 v3 试标、48 资格续局和拟合
尚未运行；任务级恢复检查仍单独执行。

随后 [fixed-teacher-v3-core-unit-v2.json](fixed-teacher-v3-core-unit-v2.json)
补充了合成排名 `PASS, placement1, placement2-upper`：只构造/调用一次
1200-node 搜索接口，首选 PASS 保持，新增第二 placement 的完整结果排名为
3、placement 排名为 2，且保留 upper 标记。核心源码未因此改变。

[fixed-teacher-v3-recovery-v1.json](fixed-teacher-v3-recovery-v1.json) 的
20 项恢复检查通过，耗时 76.796 秒；资格恢复先有
[teacher-qualification-v3-recovery-v1.json](teacher-qualification-v3-recovery-v1.json)
的 19 项通过，随后显式增加旧 schema 拒绝，形成
[teacher-qualification-v3-recovery-v2.json](teacher-qualification-v3-recovery-v2.json)
的 21 项通过，耗时 41.223 秒。三份最终收据及其当前源码身份经独立静态
审查核对。旧收据均保留。

[fixed-teacher-v3-trial-budget-v1.json](fixed-teacher-v3-trial-budget-v1.json)
记录最多 512 格、总绝对上限 1800 秒、每格 30 秒、worker 分段 60 秒，沿用
原 16/8 名单和四个永久成本排除状态。按 v2 实际 160 格/447.926 秒粗略线性
推算极端 512 格约 1433 秒，仅用于预算规划，不是完成保证。
[fixed-teacher-v3-trial-source-check-v1.json](fixed-teacher-v3-trial-source-check-v1.json)
核对最终恢复与核心收据的源码身份后，已准备并启动独立
`fixed-teacher-trial-v3`，得到实际 worker 身份确认；这段记录只证明启动，
完整试标、真实资格与训练状态仍待后续收据。

## Teacher-v3 固定试标已通过覆盖门

[fixed-teacher-trial-v3-summary.json](fixed-teacher-trial-v3-summary.json)
确认 296/296 格完成、0 超时，16/16 状态完整且 eligible，固定 8 个资格状态
全部 eligible。总耗时 570.783 秒，19 次正常 worker 分段、0 异常退出，
16 次提案总计 33.215 秒。driver 的完整比较重验与汇总均通过；监督器、
截止守卫和提案守卫已正常退出，任务专属进程现场检查无残留。

296 格均为非终局启发估值，原生终局格数为 0；覆盖门通过不等于真实终局
收益通过。下一阶段仍是原固定 8 状态 × 3 首步变体 × 2 应答策略的 48 次
自然终局续局及原生重放。预算继续固定为总绝对 1800 秒、worker 60 秒、
最多延续 256 ply；不得以估值替代终局、换状态或续加原始预算。

## Teacher-v3 原 48 资格续局完整结束，资格失败

[teacher-qualification-v3-summary.json](teacher-qualification-v3-summary.json)
确认原 48 个 result 和 48 个原生审计全部完成：10888 动作、1456.497 秒、
26 个正常 worker 分段、0 异常退出。原绝对 1800 秒预算内结束，监督器和
截止守卫已经退出，现场进程检查无该任务残留。资格结果明确为
`FAIL_DEVELOPMENT_TEACHER_QUALIFICATION`，不解锁完整标签或拟合。

| 人数 | 单位 | 自然终局 | 截断 | 自然终局 continued ply 最小/中位/最大 |
| --- | ---: | ---: | ---: | --- |
| 3 | 12 | 10 | 2 | 86 / 106.5 / 139 |
| 4 | 12 | 0 | 12 | 无 |
| 5 | 12 | 0 | 12 | 无 |
| 6 | 12 | 0 | 12 | 无 |

38 个截断记录的 `outcome` 全为 null。摘要附有其完整合法着数、节点数、
物理占据点覆盖和历史长度诊断，均只从已验证末态读取，不额外搜索。四人
截断末态仍有 51–158 个合法落点、五人 14–152、六人 23–137，不能把它们
当作都已接近自然结束；原 256 ply 门保持失败。

[teacher-qualification-append-v1-design.md](teacher-qualification-append-v1-design.md)
是独立追加方案：原 10 个自然终局证据直接继承，其余 38 个只从已原生审计
的末态追加，原协议和失败证据不动。最多追加 512 ply/单位即 19456 新动作。
用当前 10888/1456.497 ≈ 7.475 动作/秒作线性成本规划约 2603 秒，增加 30%
余量约 3384 秒；拟用新协议单独冻结最多 3600 秒和总 continued ply 768。
这些是下一阶段预算建议，不能保证自然终局或资格通过。新 driver/launcher/
恢复 fixture 已静态实现并正在独审，尚未运行恢复验证或真实追加；新绝对
预算尚未创建。

独立 [teacher-qualification-append-v1-budget-v1.json](teacher-qualification-append-v1-budget-v1.json)
现已绑定父协议、父验证、父摘要与新配置的 SHA256，冻结额外 512 ply、总
768 ply、新绝对 3600 秒、worker 60 秒；最大新增 19456 动作。精确线性规划
值为 2602.646 秒，加 30% 余量为 3383.439 秒。上述旧设计与建议文字保留为
过程记录，以此新配置和预算收据为最终启动参数。该收据不创建绝对时钟。
新的恢复验证与同源独审通过、且计算资源归还后，才能 prepare 与 launch；
截至该预算收据写入时，二者均尚未执行。

[teacher-qualification-append-v1-recovery-v3.json](teacher-qualification-append-v1-recovery-v3.json)
现已通过独立追加的 25 项恢复检查：89.861 秒、24 个继承终局、24 个追加
单位、192 个新增动作，三次预期持久化后故障；恢复与干净运行的结果和审计
字节一致，父协议/结果/审计字节不变，11 份源码首尾哈希不变。PAUSE/resume、
防重复、端口占用、半写隔离、旧 schema/错误 actor/错误审计拒绝、父来源
漂移拒绝、绝对预算、STOP、丢 PID 回执后的 fail-closed 和监督者硬杀恢复
均包含在收据中。当前 fixture 及先前失败 fixture 已现场核无残留进程。

先前两次恢复尝试失败均保留本地源码快照与日志：首次假设 size5 在 200 步内
自然耗尽不成立；size7 的 64 步追加随后超过局部 45 秒 fixture 等待上限。
最终恢复 fixture 使用 size7、合法 12 步前缀，第一组首落子后按原生规则
连续 PASS 到 gameOver，第二组原策略延续 6 步后截断，再仅追加 8 步。该
人工 PASS 终局只验证继承与原生计分，不能称为真实策略自然耗尽。真实追加
配置仍是额外 512、总 768、绝对 3600 秒；driver/launcher 未因 fixture
成本修复而改变。恢复 PASS 不代表真实追加或资格 PASS；真实启动仍待同源
独审和启动确认。

[teacher-qualification-append-v1-recovery-v3-independent-audit.json](teacher-qualification-append-v1-recovery-v3-independent-audit.json)
随后通过当前源码、25 项检查、父 48 结果/48 审计和最终配置的独立文件审计。
[teacher-qualification-append-v1-prelaunch-v1.json](teacher-qualification-append-v1-prelaunch-v1.json)
绑定该独审、恢复收据和新协议。经本次授权，新 `teacher-qualification-append-v1`
已于北京时间 05:07:55 启动，绝对截止固定为 06:07:55.686；
[teacher-qualification-append-v1-launch-v1.json](teacher-qualification-append-v1-launch-v1.json)
记录实际监督器/worker/守卫身份和从 ACK 进度 8 增长到 85 新动作、12 结果的
持久进展。这里只证明已启动并推进，不代表完整续局或教师资格通过。

新追加随后出现两个四人单位再次截断：均为
`late-p4-s15-r0-train-ply128`、medium 应答下的 teacher/medium 首步，分别追加
512 步、总 continued ply 768，`outcome=null`。固定 `all48NaturalTerminals`
门因此已不可能通过。按本次明确停止决定写入 STOP 后，监督器已 STOPPED、
worker=null、守卫 TERMINAL_SUPERVISOR，现场 CIM 检查无该任务进程残留。
[teacher-qualification-append-v1-stop-v1.json](teacher-qualification-append-v1-stop-v1.json)
记录最终 1527 新动作、14/48 结果、0 次完整流程原生审计、4 次正常分段、
0 异常；10 继承、2 个新增终局标志、2 再截断，另 437 动作的在途 checkpoint
原样保留且没有结果。新增结果仍待独立 partial 原生后缀审计；不能把这个
提前停止的追加称为全 48 完成。原截止和 absolute-budget SHA256 保持不变，
完整标签和模型拟合没有解锁。

[teacher-qualification-append-v1-partial-native-v1.json](teacher-qualification-append-v1-partial-native-v1.json)
随后仅对这 14 个已完成结果通过原生部分审计：10 个继承结果保持原父证据，
4 个新增后缀共 1090 动作重放一致；确认 2 个新增自然终局、2 个再次截断。
两个截断末态各有 126 个合法落点，不能计为终局或胜局。在途 437 步仅核 hash、
没有赋予结果。该 PASS 不改变原资格 FAIL，也不是全 48 单位审计。

本次另行授权 `UNQUALIFIED_HEURISTIC_DISTILLATION_DEVELOPMENT` 候选路线，
使用相同冻结 v3 教师学习有限深度启发偏好，永久携带 teacherQualified=false、
strengthVerified=false、productionPromoted=false、candidateOnly=true。
[heuristic-unqualified-recovery-v2.json](heuristic-unqualified-recovery-v2.json)
在 63.167 秒内完成 22 项恢复检查，13 个源码首尾 hash 相同；
[heuristic-unqualified-recovery-v2-independent-audit.json](heuristic-unqualified-recovery-v2-independent-audit.json)
独立复核了原 v3 字节继承、固定清单、成本双排、heldout 隔离、恢复语义及预算。
首轮 fixture 因 2.5 秒测试 cell 预算包含监督重启开销而合法超时，失败树与源码
保留在本地；第二轮采用新的 20 秒测试 cell 预算，未改真实任务 30 秒 cell 预算。
[heuristic-unqualified-selection-v1.json](heuristic-unqualified-selection-v1.json)
穷举冻结原 train/validation 扣除 4 个成本状态后的 109 状态，其中原 16 个标签
按原字节继承，仅新增 93 状态，不打开 heldout body。
[heuristic-unqualified-budget-v1.json](heuristic-unqualified-budget-v1.json)
固定新任务 7200 秒总预算、60 秒 worker 和 30 秒 cell，恢复与暂停均不退款。
这条新路线不打开原 qualified v2 门；候选训练仍须真实装配独审、原 32 局强度门、
size15 实局、数值一致性及浏览器性能验收，才能考虑晋升。

[heuristic-unqualified-selection-v1-independent-audit.json](heuristic-unqualified-selection-v1-independent-audit.json)
独立复核真实 109 清单、85 train/24 validation、16 继承/93 新增、296 个旧 cell、
624 个旧工件引用及 653 个输入 hash，未打开 heldout body。
[heuristic-unqualified-prelaunch-v1.json](heuristic-unqualified-prelaunch-v1.json)
绑定恢复与两份独审后，新任务于北京时间 05:42:41.465 启动，固定截止为
07:42:41.465；[heuristic-unqualified-launch-v1.json](heuristic-unqualified-launch-v1.json)
记录真实监督者、worker、原截止守卫及提案超时监视器 ACK，并确认首个新增标签、
23 个 COMPLETE cell 和 0 个超时。原 16 个继承标签始终另列，不计为新增吞吐。
此处只证明启动与持久进展，不是 109 清单完成、训练完成或强度通过。
