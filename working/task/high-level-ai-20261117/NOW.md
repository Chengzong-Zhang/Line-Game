# 当前执行入口（2026-11-19）

Goal active，未达到AlphaGo/最高棋力或稳定胜现有强AI。实际工作树 C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game，branch codex/high-level-ai-20261117。原入口只读。保护用户旧C44ae tab7、存档、旧包和旧服务。无push/部署/付费算力/自动产品晋升授权。全Git/可获取PR/577提示词梳理已做，不重复扫描。

原10小时窗口 start1794998400277、deadline1795034400277（北京时间04:40:00.277），所有训练/恢复/评估共用，不重计时。建议04:39:50向当前实验STOP排空，绝对截止后不新开模型计算。

## 当前唯一模型任务：防守数据质量pilot

总根 working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277。

当前总根/defense-quality-pilot-1 正在自动运行，03:02:33.380 worker启动，supervisor35764、outer worker31672（都须CIM核命令行和持久进展，不能只信PID）。外层job SHA9645f5ee8a61a8e37be0522e1993c181b670fad65fd47bb46e2a1a68afb2ce0f；config SHA d4f1bcdd791aae55977de26b018019569d52c583ea28653dd4b128bb8f7b8ac5；loop identity bfed767db1d94e7f9f122123927791e8ce5f07aec98d9cc4f5627ad8208017ff。03:19现场phase=data，9/10、174单位；当前状态会继续变化，必须读cycle-checkpoint/supervisor-state/active_job的progress。只读monitor session82387可poll，监视器观察超时不等于模型任务停止，禁止据此重启。

程序会自动 DATA10→convert→旧round2 30+新10 replay≤40→joint CUDA300→canonical dev8→decision。parent固定d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15。4个已暴露r2-eval前缀各C-vs-M3换座8train，旧r2-data-09 best自弈2val，C造数7.5s/1024/2048/16、τ1、seed20261122；M3请求7500但实际旧Worker内部最多5000。新候选训练过旧4prefix后，这32基准对它属于开发数据，不能再称独立泛化。dev门为8自然、≥6/8且incumbent2/2，仅隔离best；M3防守是否改善另看分项，门通过不代表目标达成。非自然data先前合格π可留但无z，不假称10局皆自然。GPU拟合/模型改善仍须真实receipt，不能把当前数据采集当fit完成。

本pilot已真正通过 --prepare/--check-ready 并启动，别再调用准备/初始检查（它们会因已有状态拒绝）。source96用nativeSelfplayLoopSourcePins真实只读重算一致，缺失/额外/变更均0；不改source/hash掩盖漂移。运行源run-native-selfplay-loop-v1 SHA8f2445fd1bce88ebcd53aca8bddde3fec9ad1e860b17bc618f9ea4f68a78f42a未改，复用既有Windows监督/guardian及恢复演练。outer job独立终端、内层增量CP，不重训已完成model/重下已完成game。原始执行树/模型/轨迹保持本地ignored。

当前AtLogOn任务 LIFELINE-NativeAI-Loop-1794998400277-LoginResume 已切新 working/tools/resume-native-loop-job-20261119.ps1，SHA43908cb101e7db4c2322d12ef6564793c92deac1e59c312cdc0af70297c3871a，参数JobPath当前pilot/job.json及ExpectedJobSha256上述9645...。原User/Interactive/Limited/04:40 trigger保留；SelfTest19通过、实际CheckOnly BLOCKED_SUPERVISOR_LIVE，未启重复。新guard不传--resume、不清marker，只恢复旧RUNNING且无活监督器；INTERRUPTED/PAUSED/STOPPED/FATAL先查证，未做实际登录重启测试。注册raw收据在pilot/login-hook-registration.json，启动紧凑收据DEFENSE-QUALITY-PILOT-1-LAUNCH-20261119.json。

offline_budget_adversary目前只读等data/convert/replay并核来源/分组，不能阻挡core自动fit或另跑模型。fit完成可请其独立验完成计数、source、parent、24张张量变化及optimizer/RNG容器范围；本次若没有真实中断，不能称发生过真实模型恢复。

## 已完成的d0最终32与诊断

auto-loop-1/g001/final-eval-1和2均COMPLETE、各16自然、各9胜7负。两批旧supervisor59720/57248和worker均已退出，禁止再启动这些job。两批zero-new-units原生重放exit0，全部setup/自主动作、完整状态历史及终局area核过，没有重下。

固定d0全32 =18胜0平14负、0超时/错误/非法/截断。oldC3/8、Minimax请求3为3/8、请求4为5/8、GAIL7/8；黑白各9/16。四前缀分别3/8、6/8、4/8、5/8。不是稳定击败旧C/M3，不叫最高或产品准入。两C同内部最多7.5s，classic上限实际5s；GAIL正常一次前推，M4大多partial，请求深度不等于完成深度。450个C动作accepted最大8374.125ms；432个PUCT根覆盖完整，18个0模拟是即时自然胜proof快捷，不是搜索失败。这里只是当前Node主机样本，不是手机/浏览器全场景保证。

final spec SHA21afa4d9b122322c72d9a6389c2a1e8b3fa0dca034d68600fa161c6da01f5da6，summary在g001/final-evaluation-summary-v1.json SHA56efc8b67b03895ccd99365bfc0e43ee6a2e2f36dc358ef4b00635b5b0a95187。两批各90个job身份文件和arena78来源实际hash独立核验相符；报告FINAL-EVALUATION-RESULT-20261119.md/json。全祖先未见仍有更早B边界，4prefix不是32独立起点/真人盲测。

cut诊断first raw SHA bc3c7c65fd322acb15018ad14e6b3be503fc2149dab92714755fd4b8b868601e，second a4d069ee92ae59ca789ab3ee01fae3b4ae26f2090928268fa3efdd66ec254fa8。14败中13局出现多次实际对手动作后的节点/占点覆盖下降，总122事件，前一C动作日志均根覆盖完整；不能据此证明可避免、最优替代或训练根因。完整根覆盖不证明后续应手/多步威胁覆盖。raw事件留scratch，紧凑报告已/待提交。

## value/history短核查与v2真实浏览器均完成，不重复运行

1746 prepared观测JSON分组：同value输入但当前mask不同0对；同输入同mask但history集合不同6对，其中跨train/val至少1对。初始报告AUTO-LOOP1-VALUE-INPUT-ALIAS-CHECK-20261119.json SHA bd784f05a047c73c516eb3c2dfb0e99cd117180628a4db0724f89dfd3fa951ef。

原生后继短核查已运行exit0，总根/value-history-successors-20261119/report.json SHA ac72c60ba0fa5a09f25342b29e1b558d718996d51907d9b24258b8c988ef7cf2，3对/56共同单步/0差异、COMPLETE_SINGLE_STEP_SCOPE。不是一般未来等价或败因证明。来源/6个prepared与trajectory链只读独立核查相符，报告VALUE-HISTORY-SUCCESSOR-RESULT-20261119。

v2 human-play bundle working/tmp/high-level-ai-20261117/native-pv-play-lab-v2/580a710637ce3a6efe74f32ffb847419e9fd3509be7f6146fa20651a04da3d94，139资源，candidate还是d0。旧2b7...为中间版，别交付。v1旧C44ae预算2.5s/64sim，不承接arena强度，用户旧tab7保持原样。

v2 supervised真实Chrome已COMPLETE/exit0/1attempt，无错误，22.785s，两个脚本触发的实际AI回合PUCT464/433模拟，绘制机会7618.5/7610.7ms；新context/随机独占origin、离线刷新同状态、两座位、PASS、pause/resume、undo、v2导出原生重放覆盖。内部7.5s合作预算实际略越约4ms，不是硬抢占；只是有限桌面样本，非真人/iPhone/全部局面10秒。

browser root working/tmp/high-level-ai-20261117/native-pv-v2-browser-supervised-20261119，job SHA4e14d3dc3507adfd9a230aa842a414d68eb069683a44e7c8ce9ff15af27c052d，source47e107eb1de0fd67a4a47d88273ca0a266cdf9d5714c835b1e05011d9b2b2d77。supervisor50056已完成且worker=null，包/11来源/guardian+exit收据独立只读匹配；未全局枚举Chrome PID。报告NATIVE-PV-PLAY-LAB-V2-BROWSER-RESULT-20261119。不要再对这一次性job启动/--resume，否则会改已冻结的pilot gate输入。当前暂无新用户origin预览服务；可在不触发AI的情况下起新的纯包loopback服务，别复用旧服务/开用户tab7。

## pilot完成后：预先定义的新前缀screen

standard_corpus已准备但尚未root复审/执行：working/task/high-level-ai-20261117/prepare-defense-quality-transfer-screen-20261119.mjs SHAaee6514f0148a4c07e36e2621155f533c940dea94baea8af141ea530db6eed5f；report-defense-quality-transfer-screen-20261119.mjs最新SHA7de8c88f2851ce3001e859aba7a13fc1910b656237cb72c0c21f7fd0d06a7ba9（旧946e...作废）；协议DEFENSE-QUALITY-TRANSFER-SCREEN-PROTOCOL-20261119.md。

这项仅在pilot外层COMPLETE、训练receipt完整、无活动子任务且原deadline尚余≥15分钟后运行准备器 --prepare。程序seed20261123生成2个合法4动作前缀（含PASS，拒绝提前终局），按新candidate/d0/44ae可追溯native祖先全部trajectory完整状态哈希排重，更早B未知；不是从未见首手/真人盲测。固定pilot g001/fit/candidate，无论canonical dev是否替换best都评它；vs d0 parent及M3，各prefix换座=8局。现有arena v6/supervisor/guardian/增量cp，native双方7.5s、classic实际5s、外10s，到原截止保存部分不凑数，15分钟不保证8局完。新scratch总根/defense-quality-transfer-screen-1，准备只打印start_command不自动启动；实际新prefix生成/新task恢复尚未执行。

若启动screen，先root复审小脚本并验证真实生成/来源，之后用已有supervisor启动，AtLogOn换回通用arena guard e178aa366c67781969f647286eda1bb119f1e1a9efa17fb47d7f7dfeee8528e3/新job hash，保留原trigger/principal；别让当前loop guard去恢复arena。只读report --output ABS_NEW_JSON，partial如实报告。不能将小样本当最高/稳定/手机准入。全部原始state/checkpoint留本地，紧凑协议/结果/脚本Git。

## 其他已完成历史与剩余边界

round2已30自然、842value/600policy，同父head/joint各300CUDA，canonical head5/8、joint7/8，按既定规则选d0。auto-loop1已新30自然904动作、replay60/1746value/1191policy、500CUDA joint产8877，参数24张均变；但原dev6自然+2睡眠相关超时导致decision FATAL/completed_generations=0，不resume原auto-loop。两续局保留原9/2步自然均负，派生4/8、incumbent1/2，保留d0；原2超时不混入新32分母。

持续防自动待机守卫 working/tools/hold-native-ai-awake-20261119.ps1 SHA599e61ad4831eea4972659f17263dd62972bf8ccd885e92b3535f52aee9278b8，PID51820需CIM核。System1+Execution3 API成功、Display=false，不改电源计划、不挡主动休眠；全局powercfg清单非提升不可读，不冒称整机睡眠验证。总根ALLOW-SLEEP可释放，deadline自动结束。

还未通过：稳定击败用户/独立对手和盲测、iPhone18 Pro Max实机离线十秒、其他棋盘/多人/多起点/拓扑、普通产品准入和发布。训练数据源C例外已明确批准，不再重复问方法授权；本轮总10小时结束后新模型计算必须有新增预算，不能重置旧截止。Goal不缩小、不假完结。
