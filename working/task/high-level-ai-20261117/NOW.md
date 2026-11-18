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

## 当前唯一长任务：程序自主跨代loop1（真实模型）

总根下`auto-loop-1`已启动，外supervisor56680/worker49740、子data supervisor37244/worker10732均为历史现场PID，继续须核真实命令行/状态不凭PID重启。外identity04fd63c559e3f988e018522dbe4df069e784544eaf549b5fd7652ee2d83125ac，子data identity3587bc74d741f231a46d963f039c9adcb9bacb004f07ac2f85b0ceaf181f35f3。最近4/30数据完成、164units、均RUNNING/1attempt/0异常；程序会自行CONVERT→REPLAY→FIT500→DEV8→DECISION，无需总控逐手下棋或逐阶段手动开训。

config为总根`auto-loop-1-config.json`，SHA facc0e0afed8f2ab8bd953530dfd0467d945a6d6bff84165adba7e38bb847f7f；outer job为auto-loop-1/job.json，SHA34c08c05f88ec366542875830859b9e152c748f33828b800416122c4a50aa079。maxGenerations1、30新局、data seed20261121、initialBatch为已验round2 mixed、replay最近2批/最多60局、joint500 seed20261121、dev8门槛6/8且incumbent2/2。初始best d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15。

root已将配置原字节、选择原字节与启动收据复制到verification下AUTO-LOOP1-FROZEN-CONFIG-20261118.json、ROUND2-REFERENCE-SELECTION-20261118.json、AUTO-LOOP1-LAUNCH-20261118.json（待提交）。只用Node fs短读，切勿改97个冻结source pins或job identity输入。

当前job另已安装当前用户AtLogOn任务LIFELINE-NativeAI-Loop-1794998400277-LoginResume，EndBoundary北京时间04:40；脚本working/tools/resume-native-ai-login-20261118.ps1 SHA4baa8e8c6cd147386d560cd6d6a8aca9e6f994685854222013bd23e2617f75b6，pin当前outer job SHA。18条件检查PASS，CheckOnly识别同job supervisor活着而未重复启动；未实测整机重启。PAUSE/STOP/终态与deadline阻止自动启动；停用可Disable-ScheduledTask -TaskName同名。旧D20-AutoResume保持Disabled。此hook只覆盖auto-loop-1，后续final arena需要时另外配置，不能把旧hook当全队列已恢复。

最终32须用新`prepare-native-final-evaluation-v1.mjs`（旧round2 builder拒绝新代任意parent），API及spec见后述。最新源提交ee96df2d（选择器/通用final prepare），3f7dab57（先loop后32队列）。新增只读audit-native-final-prefix-overlap-v1.mjs（未提交）可沿实际candidate/fit祖先审计4完整前缀；d0可追溯2代38轨迹无命中，但B非原生更早来源路径未知，不能声称全祖先无污染。

总根 `working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277`。

spec `round2-data-fit-spec.json`，window `compute-window.json`，data `round-2/data`。

data已30/30 COMPLETE、872单元，supervisor COMPLETE/1 attempt/0异常。config SHA db3cf925fd18cab65e4262d180da2d0797dc152216c0ead913a45f316b316fa1；job SHA e6b815026c52c1d530a2a4858cbd6821eeba601e297824fc5f771d39ddf81a4d。mixed转换成功：dataset/manifest.json SHA2053d529ec424da2a5fccc165cea3b0a34d94537fec5604434dc5c2d1e1ab726，600个search policy、842个自然终局value（242个补充），两色各421个value，shared_initial_states=0。standard_corpus独立复核中。

head-only与joint均300/300 COMPLETE，独立只读核验通过。candidate分别3572eb0e254c7c19a8292f8a425538c2280db04dc0b717837a403d50cefe4f16与d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15。两者60个prepared文件逐字节相同，head冻结20张policy/shared，仅4张value改变；joint全部24张改变，policy/value有效更新各300；均1attempt/0异常。完整报告SEARCH-JOINT-ROUND2-FIT-REVIEW-20261118，不再重训。

三个模型同282验证输入比较完成：parent/head/joint value MSE .968618/.929566/.893507；200个policy CE3.460987/3.460987/2.192452，众数命中168/168/163。root round-2/fit-same-observations-v1.json；不是棋力。

head-reference已8/8 COMPLETE、5胜3负（对旧C1/2、M3 1/2、M4 2/2、GAIL1/2），395单元、387行动。监督COMPLETE/1attempt/0异常，旧PID39644/30396现场已退出。standard_corpus正在对副本独立原生重放；当前结果不是最终冠军或最高水平。config SHA4d740045af3815e04fd62b103c98f370234435b6cf59fb53870b01636d080957；job0104efec7c86bece2c0d93beba1e2986926ab21a1e2c96a6bcb743dea010d22d。

joint-reference已经8/8 COMPLETE，7胜1负（旧C2/2、M3 1/2、M4 2/2、GAIL2/2，唯一负M3白方），199行动/207units、1attempt/0异常；独立原生副本重放PASS，外10秒0超限，最大accepted8097.2ms。JOINT-REFERENCE-ROUND2-REVIEW-20261118.md/json。spec为总根round2-joint-eval-spec.json，config SHAa9309451ca871dc86de7d43e75fb9b2aa5b79eb3116eecc9517490468d8d44c9、job SHA9d354ce9e54d98b5124ce9764f34adfdb9eda04a29700d2218cf15859e56a2f5。程序select-native-reference-candidate-v1已核两批身份并按固定规则选joint；selection文件round-2/reference-selection-v1.json，未准入。

用户再次强调参考AlphaGo、程序训练而非总控逐手下棋。已读2016/2017原论文，审查ALPHAGO-ALGORITHM-AUDIT-20261118。新增merge-native-pv-replay-v1、prepare-native-generation-v1、run-native-selfplay-loop-v1及恢复fixture，实现跨代经验池与DATA→CONVERT→REPLAY→FIT→DEV→DECISION自动循环。loop必须独立outer supervisor守本窗口；已补partial写、已提交artifact pin、owned marker显式resume意图、子监督重连、实际停机与截止状态等缺口。协议NATIVE-SELFPLAY-LOOP-PROTOCOL-v1，纯选择/合并/准备器和完整替身loop恢复验证已通过，真实长代仍未执行。

10项真实Windows supervisor/guardian+合成阶段中断恢复fixture已全部PASS_SCOPED、exit0，无模型或真实prepare。生产loop SHA8f2445fd1bce88ebcd53aca8bddde3fec9ad1e860b17bc618f9ea4f68a78f42a，fixture808cbc1b323991c9de3ea11fd0c2aea7a5df0eda559ea603cbecdfe93f74f3c9。完整原始收据working/tmp/native-loop-recovery-fLM5fm/recovery-report.json，compact NATIVE-SELFPLAY-LOOP-ENGINEERING-20261118.md/json；真实组件端到端一代仍未跑。全部新增源/选择fixture/合并fixture/工程收据/协议已提交6eec836a，并加gitattributes保存实测字节。此前de53a0b8 fit核验，9584ed45数据复核。

最新顺序见COMPUTE-QUEUE-v2-20261118：根据用户新强调AlphaGo程序训练，在joint8与head8完整选择后先跑1代自动loop（30新局+最近2批最多60局replay+joint500+dev8固定门槛），之后固定唯一final best再跑32局。所有阶段原deadline不变，未完按真实分母报告。选择前不读32结果，最后核完整四手前缀/实际训练状态重叠；不能声称保留首手从未出现。无需再问本窗口或终局路线授权。

前6局完整标准起点(train)，然后12个四手前缀各换座24局；6个first组分4train/2validation，另4first组保留评估。两C为44ae/27db，不设冠军。三类对手各10局（两C互战、Minimax3、GAIL）。C外10000/内2500/256模拟/512节点/深度16；对手内部7500；seed20261120。原始τ1采样与argmax分存，完整history/actor。详见SEARCH-JOINT-ROUND2-PROTOCOL-v1。

## 下一步严格顺序

1. 只用Node fs短读auto-loop-1及其active_job状态，监看增量单元；持久状态短暂读不到不算停。没有第二个GPU/自对弈批次并发，修复源码前先核active job.identity_files，不能使冻结运行漂移。
2. round-2/data与mixed及独立复核已经完成，不重复生成；auto-loop-1/g001/data为正在新采的下一批，勿混淆。保留原棋谱与收据。
3. 两fit、head8、joint8、same-input、选择与新增loop恢复fixture均已完成，不重复。现在等真实auto-loop-1自动阶段推进；数据、replay、fit、dev完成时用Terra独立只读验收，不重复执行已完成单元。
4. loop已经按COMPUTE-QUEUE-v2启动，不再创建/启动第二个loop。进度根auto-loop-1/progress.json、cycle-checkpoint.json；当前阶段job路径在active_job。恢复依已有supervisor/owner marker，STOP/PAUSE放外根。全部绝对截止1795034400277，父子都已独立监督。
5. loop完成或到可用边界后核状态，固定唯一最终best；如loop未完成/失败仅沿用原完整参考best。新final spec schema native-search-final-evaluation-v1，字段start/deadline、roots.eval_1/eval_2、old_c为44ae pin、openings=selectRound2Openings().evaluation、eval.candidate为最终best、eval.search同既定7500/1024/2048、opponentTimeMs7500/opponents四类。调用`node web/tools/prepare-native-final-evaluation-v1.mjs --spec ABS --window ABS --batch 1|2`各16局，共32。先用audit-native-final-prefix-overlap-v1按最终candidate全已知祖先审计，报告未检B边界；不因32结果换候选。每组原生重放、源/模型/clock/失败与实际深度另核，截止未完报真实分母。
6. 截止保存停止；不要为凑数降低根覆盖、把timeout当value或延时。普通档位/人类/手机/发布继续独立验收。源、配置、紧凑结果入Git，原棋谱/权重/checkpoint/执行树本地ignored。

C-ACTIVE-10H-CONTINUATION-20261118.md保存更早时间线；本页为当前入口。CURRENT-PROBLEMS/LEDGER的旧时态按各自证据日期解读，不重复已完成全Git/提示词扫描。
