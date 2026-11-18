# 可选防守覆盖与搜索目标小试验：草案 v1

2026-11-19。本方案尚未启动。共用原窗口 `start=1794998400277`、`deadline=1795034400277`（北京时间 04:40:00.277），不新增时间。先完成本轮 32 局、v2 浏览器验收及 value/history 后继短核查；只有启动时距原截止**至少 75 分钟**才考虑启动，否则不启动并保留此方案。75 分钟是启动门槛，不保证试验能够完成。与当前评估、浏览器或其他模型任务不并行。

## 问题与最强反方

以 d0 `d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15` 为共同父模型，探索使用较高搜索上限收集的目标和已暴露开局的 Minimax3 交互，是否改变后续防守与遗忘表现。这里同时改变搜索预算、对手、起始分布和新采样数据，**不能归因为单一因素**；更高预算只是提高上限，不保证目标更准确。

第一批最终评估记录49个对手动作后的节点/占点覆盖下降事件，其前一 C 动作均记录 `rootCoverageComplete=true`，实际模拟179–1024，部分达到上限，依然出现反复切断。因此不能把缺口归结为“根动作未被访问”；完整根覆盖不证明看到了对手多步威胁。冻结父模型生成的搜索访问分布仍可能反复强化错误选择；自然终局价值、Minimax3 行动方所对应的价值覆盖只是可能的新信号，也可能被少量相关样本和对手偏差淹没。没有任何设计能预先证明这会修好根因。新输出按已授权的C路线保持隔离，后续仍须单独棋力和产品准入，不自动进入普通产品档位。

## 固定新数据：10 局

| 前缀 / split | 双方及座位 | 局数 |
|---|---|---:|
| `r2-eval-1`、`r2-eval-2`、`r2-eval-3`、`r2-eval-4` / train | d0 与请求深度 3 的 Minimax 各换座 | 8 |
| 旧 `r2-data-09` / validation | d0 对 d0，各换座 | 2 |

所有走法由程序产生；四手固定 setup 完整重放，不回灌成自主行动。原轮次中的 30 个 physical game 和其分组保持不动。静态检查已核对旧30个轨迹哈希，`r2-data-09` 首手 `[0,5]` 在旧 validation 分组，未见于该 30 局中 train 轨迹的实际首手。该检查不证明其他祖先从未见过这些位置，也不能排除未来生成轨迹跨 split 状态碰撞；合并时仍以完整记录、状态与历史检查为准，碰撞则停止而非放宽校验。

本试验直接使用四个已暴露最终评估前缀作为训练设置；**如果新候选完成训练，该候选的这 32 局基准已被训练使用，不可重新测量后声称独立泛化或无偏提升**。现有 d0 的 32 局记录不变。验证仅一个旧 prefix 的两局自对弈，且被重复使用，是相关的开发监测，不是独立泛化评估。任何后续泛化结论需要事先固定的新前缀/对手及独立评估资源。

C 两个 profile 都用 d0，外部 10000 ms，内部上限 7500 ms、1024 次模拟、2048 节点、深度 16、`cPuct=1.4`、`priorMix=0.05`、`proofTimeMs=75`。Minimax3 配置请求 7500 ms，但现有 Worker 实际截为最多 5000 ms；请求深 3 并不证明深 3 已完整完成。v7 自主动作按根 visits 的温度 1 抽样，seed 20261122；实际模拟数、完整根覆盖、fallback、响应、自然终局与截断逐项报告。两个 C profile 和少量 validation self-play 满足现有 preparer 要求；静态配置保留未参赛的 GAIL profile 以复用来源闭包，10 局赛程并不调用 GAIL。

延续 `native-mixed-dataset-from-arena-v2` 和当前循环：data `COMPLETE` 表示 10 条结果齐全，**不意味着全部自然终局**。合格且实际完成的全合法根（含 PASS）访问可形成 π；非自然局先前已合格的 π 可保留但不生成 z，自然终局才提供各真实行动方的 value；不得把截断、外部超时、heuristic fallback 或请求深度冒充终局/合格目标。分别记录每类结果、π/value 行数、actor、分组与去重；如目标不足或碰撞而既有检查拒绝，停止并保留证据。

## replay、拟合与内部开发检查

从第二轮原始 30 局 mixed manifest `2053d529ec424da2a5fccc165cea3b0a34d94537fec5604434dc5c2d1e1ab726` 出发，按现有整局 replay 合并新批，最多最近 2 批、40 局；不截断单局。joint 从 d0 权重重新初始化，CUDA、300 更新、seed 20261122、batch 32、lr 0.0001，policy/value 权重各 1；这是新优化器与 RNG，不是延续父优化器。sample counts 与实际有效梯度和 source pins 在收据中另核。

开发比较沿现有 8 局 canonical：对 incumbent d0、Minimax3、Minimax4、GAIL 各换座，双方 C 用相同 7500/1024/2048/depth16 配置。只有全部 8 局自然终局且无超时/非法/截断、总分 ≥6/8 且 incumbent 2/2，才可改变该试验隔离目录内的 best 指针。这只是小样本、已观察开局的开发/遗忘检查；不回写 d0 已有真人包、不改变现有基准、普通档位或任何平台发布。

## 资源与停止

仅作粗估：旧轮 30 局、2.5 秒上限的 data 用时 36.0 分钟；另一批 30 局约 39.4 分钟。当前 7.5 秒上限的 final batch1 实际 16 局约 49.54 分钟，但对手混合与本试验不同，线性折算 10 局约 31 分钟只是成本线索。joint 500 更新实例约 8.24 分钟，粗略折算 300 约 5 分钟，不含新的数据准备/转换；已有 canonical 8 局参考约 20.32 分钟，另一代 dev 原批耗时约 33.43 分钟并含异常，不能当 8 局自然完成保证。相加约 56–69 分钟，未含转换、合并、核验、恢复及新策略长局；75 分钟很可能不足，不能以此保证完成。若剩余不足 75 分钟，不启动；一旦启动任何阶段仍守同一绝对截止，记录实际完成与未完成，不能越时凑数或调低预算。

## 冻结材料和准备、启动顺序

- 配置草案 `DEFENSE-QUALITY-PILOT-1-CONFIG-20261119.json` SHA-256 `d4f1bcdd791aae55977de26b018019569d52c583ea28653dd4b128bb8f7b8ac5`。复制既有 97 源 pin，仅将两个旧候选路径 pin 替换为同一 d0 pin，结果 96 项；此处是静态闭包推导。实际 loop 在开始时仍以当前实现重算闭包并拒绝不一致，不应把静态推导冒充已实测匹配。
- `node working/tools/prepare-defense-quality-pilot-20261119.mjs --check-static` 只读核对协议、赛程、30 个旧轨迹的哈希及第一手冲突，不调用引擎、模型或产生对局；当前 exit 0。新轨迹出现后的状态冲突依赖真实 merge。
- 在两批 final supervisor 都 COMPLETE、各记录齐 16 局，v2 浏览器验收进入已记录终态，且 value/history 后继短核查为 `COMPLETE_SINGLE_STEP_SCOPE` 或仅因合作式截止的 `PARTIAL_UNKNOWN` 后，才可运行同一脚本 `--prepare`。别的 `PARTIAL_UNKNOWN`、缺失或无效证据均停止查证。脚本还检查原窗口及剩余 ≥75 分钟、父模型/收据和96项来源哈希，独占创建 `defense-quality-pilot-1/` 下 config/job/plan；本次没有运行 `--prepare`。
- job 使用现有 `run-native-selfplay-loop-v1.mjs` 和独立 supervisor/Windows guardian，沿既有 DATA→CONVERT→REPLAY→FIT→DEV→DECISION/checkpoint/STOP/PAUSE。通用登录恢复入口 `working/tools/resume-native-loop-job-20261119.ps1 -JobPath ABS_JOB -ExpectedJobSha256 HEX` 仅接受当前窗口内绑定 loop 的 job；校验 sealed supervisor/cycle、PID与标记，不自动清除外层 STOP/PAUSE。19 项状态判定自测 exit 0；对原 auto-loop-1 的只读 `-CheckOnly` 正确报告 `BLOCKED_SUPERVISOR_STATUS`（FATAL），未启动任何进程。**尚未实际安装登录任务或进行此新 guard 的登录/进程重启演练**。若阶段被显式 INTERRUPTED、PAUSED 或 STOPPED，须人工确认后按对应控制路径处理；对子任务标记只做启动前复核，不能据此宣称已证明并发设置标记时无竞争。
- root 在全部前序终态及自己决定启动后，才为这一个 job 配置独立 AtLogOn 入口，不修改当前 final2 的守卫/任务；实际启动前再次运行 `--check-ready` 并核对应 job hash、登录任务路径/参数、源文件与当前进程，确保仍 ≥75 分钟，再用既有 supervisor 一次性启动。`--check-ready` 只读、不启动；启动时刻与校验时刻有间隔，须立即复核时钟，不能把前一次剩余时间当启动时剩余时间。原始 source pins 与10项Windows恢复演练只能覆盖其实际范围，不证明新 guard 已完成登录重启测试。

本方案与 static/config 检查不调用 native 引擎或模型，不执行拟合、对局或 UI，也不修改旧任务、现有存档、基准与产品状态。

追加准备核查（启动前）：root 已通过现有 `nativeSelfplayLoopSourcePins(config)` 实际重算依赖，96项与模板逐项相符，missing/extra/changed均为0。该函数只读文件、解析元数据并校验来源，没有原生走子、网络前向、训练或子进程；这补足静态闭包推导，不代替启动时再次核对和真实训练收据。
