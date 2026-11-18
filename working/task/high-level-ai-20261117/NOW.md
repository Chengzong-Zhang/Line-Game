# 当前执行入口（继续工作先看本页）

Goal未完成。用户已授权本机新增最多10小时；start1794998400277，deadline1795034400277，北京时间11月19日04:40:00.277。所有阶段共用截止，不重置、不自动发布。完整原目标仍含真人/独立盲测、iPhone离线十秒、全部后续棋盘与多人/多起点/拓扑。

工作树 `C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game`，branch `codex/high-level-ai-20261117`。原入口脏工作树只读；用户C44ae试玩tab7/存档及预览服务保持不动。最新实现提交1810e972（all-actor选定终局value与round2准备器），IO修复91245b88；更早源码43231cfb保留第一轮证据。未push/部署。

## 已完成且不要重复

- 第一轮新8局全自然终局，225行动→176近似search targets，train54/validation122；CUDA joint300真正改动全部20张policy/shared与4张value参数。
- 两次Windows progress原子替换失败的原FATAL目录/临时文件完整保留。完整state副本从226→274→300，同training identity、保留Adam/RNG，不是三次各300更新。最终候选27db6a6e2d32f3efda4d6e2c2b9112717871813f1f1050de8525af86e7cce8a6在pilot-1/fit-resume-2/candidate.json。
- 独立原生重放8评估局通过：对44ae 2胜2负（原生起点2胜、四手前缀2负），对Minimax3 0胜4负。260行动，无5秒外限超时。没有整体更强证据，不选27db唯一冠军。
- 相同122验证输入CE2.770→2.393、MSE0.968→0.792，但访问众数命中113→63；两个真实Minimax获胜回合局面，被27db估值约−0.383/−0.406。搜索需要对手actor叶值，旧search-only数据恰漏强对手回合。具体见PILOT1-LOSS-COVERAGE-DIAGNOSTIC。
- 两个真实败局7.5秒probe改了动作；完整双方7.5秒/外10秒的两局仍0胜2负（1:56、5:46），不是延长搜索就已修好。
- IO已加Windows短有界退避、专用77透传。真实无DELETE共享句柄导致77，独立监督器自动第二次恢复完成；完整模型/Adam/RNG/counter与clean相同。当前LF/新目标接口再次进程测试PASS，root native-fit-io-supervisor-f3boyW。
- 新mixed转换默认只取自主决策（固定setup仍完整重放），C合格search保留π/value，其余所有actor补选定terminal value；每个physical decision的value恰好一次。子集prepare/消费、合成native流程、head/joint各两步真实Torch及IO恢复均已通过。见ROUND2-MIXED-ENGINEERING。

## 当前唯一长任务：第二轮head_only拟合

总根 `working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277`。

spec `round2-data-fit-spec.json`，window `compute-window.json`，data `round-2/data`。

data已30/30 COMPLETE、872单元，supervisor COMPLETE/1 attempt/0异常。config SHA db3cf925fd18cab65e4262d180da2d0797dc152216c0ead913a45f316b316fa1；job SHA e6b815026c52c1d530a2a4858cbd6821eeba601e297824fc5f771d39ddf81a4d。mixed转换成功：dataset/manifest.json SHA2053d529ec424da2a5fccc165cea3b0a34d94537fec5604434dc5c2d1e1ab726，600个search policy、842个自然终局value（242个补充），两色各421个value，shared_initial_states=0。standard_corpus独立复核中。

head-only已经独立监督启动，曾核supervisor37436/worker45312，prepare32/60；继续读现场状态，不凭旧PID重启。根round-2/head-only；config SHAfc2af580e37e2983f0925ae307f6aa9487b2a141996a388491c2efebf9411160，job SHA6438613a461e0494de53f67ca0239778327c71d439d6bf01e85d801dfbc12b73。joint尚未生成或启动，必须等head-only结束后依次运行。

前6局完整标准起点(train)，然后12个四手前缀各换座24局；6个first组分4train/2validation，另4first组保留评估。两C为44ae/27db，不设冠军。三类对手各10局（两C互战、Minimax3、GAIL）。C外10000/内2500/256模拟/512节点/深度16；对手内部7500；seed20261120。原始τ1采样与argmax分存，完整history/actor。详见SEARCH-JOINT-ROUND2-PROTOCOL-v1。

## 下一步严格顺序

1. 只用Node fs短读head-only状态，监看prepare或训练单元增长；持久状态短暂读不到不算停。没有第二个GPU/自对弈批次并发，修复源码前先核active job.identity_files，不能使冻结运行漂移。
2. data和mixed已经完成，不重复生成。等独立重放/覆盖报告，保留原棋谱与收据。
3. head-only COMPLETE后生成并启动joint：`node web/tools/prepare-native-search-round-v2.mjs --stage fit --mode joint --spec <绝对round2-data-fit-spec.json> --window <绝对compute-window.json>`。运行返回start_command。相同父44ae、seed、batch32、lr.0001、300更新；head-only冻结20参数。policy-only截断行会使eligible集合不同，不能只因同seed声称完全相同batch。新增compare-native-pv-fit-candidates-v1.mjs可在相同prepared输入上按mask比较父/head/joint，不把loss当棋力。
4. 模型实际COMPLETE后各复制一份新eval spec，保留parents/data/fit/window，填eval.candidate={path,sha256}、eval.search（与旧C同预算）、eval.opponentTimeMs、eval.opponents=['old_c','minimax3','minimax4','gail']，roots.eval_reference分别用head-reference/joint-reference。先各`--stage eval --batch reference`生成8局标准起点参考，按SEARCH-JOINT-ROUND2-EVAL-SELECTION-v1.md的已冻结完整性/计分/平手规则选候选，不自动晋升。双方C外10000/内7500/1024模拟/2048节点/深16，其他对手内7500；内部到时合法返回与外部超时分开。
5. 固定所选候选后，另一冻结spec的roots.eval_1/eval_2用final-eval-1/2，`--batch 1`与`--batch 2`各16局，共32个新四手前缀对局，和参考8局分开。不要先用保留前缀筛选再称独立留出。每组原生重放、源/模型/clock/失败与实际深度另核，真正强度未达就继续在剩余窗口分析/改进。
6. 截止保存停止；不要为凑数降低根覆盖、把timeout当value或延时。普通档位/人类/手机/发布继续独立验收。源、配置、紧凑结果入Git，原棋谱/权重/checkpoint/执行树本地ignored。

C-ACTIVE-10H-CONTINUATION-20261118.md保存更早时间线；本页为当前入口。CURRENT-PROBLEMS/LEDGER的旧时态按各自证据日期解读，不重复已完成全Git/提示词扫描。
