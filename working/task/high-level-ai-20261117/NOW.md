# 当前执行入口（2026-11-19）

Goal active，未达到AlphaGo/最高棋力。实际工作树 C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game，branch codex/high-level-ai-20261117。原入口只读。保护用户旧C44ae tab7、存档、旧包和预览服务。无push/部署/付费算力/自动产品晋升授权。

原10小时窗口：start1794998400277，deadline1795034400277（北京时间04:40:00.277）；所有恢复、评测与浏览器验证共用，不重新计时。

## 当前运行与下一步

总根 working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277。

最终固定d0：round-2/joint/candidate.json，SHA d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15。32局=4个固定四手前缀×4对手×黑白换座，两批串行。spec SHA21afa4d9b122322c72d9a6389c2a1e8b3fa0dca034d68600fa161c6da01f5da6，不按中途结果切模型。

第一批 auto-loop-1/g001/final-eval-1 已COMPLETE，16自然、9胜7负，0超时/错误/截断。job SHA21dd647a9df92c8bbbed68ce43b3b522aca713eb6f6de3a0bd22fd2b8b569e7a；CP SHA3b130815be2b7bbfabd2beac71b9ba44317cb2119533335eafc6d2ed453a1403。原监督器59720和worker57780已退出；zero-new-units原生重放exit0。90个job identity文件实际hash独立核验匹配。cut诊断实际1.213s，核64 setup+479自主动作，7败中6有多次失子/覆盖下降；49个下降事件的前一C动作均日志报告完整根覆盖、实际179–1024模拟，仍不能证明替代走法/可避免/根因。新报告FINAL-EVALUATION-BATCH1-REVIEW及FINAL-EVALUATION-BATCH1-NATIVE-REPLAY-CUTS-20261119。

第二批 auto-loop-1/g001/final-eval-2 已启动16局，job SHA1a31d2a6589702c8bae9292d0d620fda1147e32163a9b73a1953debeb258970b。supervisor57248须核命令行/持久进展，不重启；AtLogOn任务已切final2并CheckOnly确认无重复，截止/principal/trigger不变。另有可选后续pilot正静态准备，尚未启动，见后段。

每批完成后零新增unit原生重放、紧凑统计。原deadline前排空，不能凑32局或延预算。建议04:39:50发当前job STOP。浏览器真实search验收留到批量评测结束，避免CPU竞争污染延迟。

只读汇总器 working/task/high-level-ai-20261117/report-final-evaluation-20261119.mjs，--spec ABS_g001/final-evaluation-spec-v1.json --output NEW_ABS_SCRATCH；未完成默认仅stdout PRELIMINARY，不能写最终结果；纯metadata回归已通过。原生cut诊断 diagnose-final-cut-losses-20261119.mjs SHAfd0ab088750c43c56909f08b1c311bcfb218a4d94b756dc298a57825ebeb8370，CLI --config ABS --config-sha256 HEX --checkpoint ABS --checkpoint-sha256 HEX --output NEW_ABS_SCRATCH --deadline-epoch-ms 1795034400277 --max-seconds 60。只重放实际动作/核完整状态和实际失子事件，不搜索/推理/出标签；使用action.searchStats.source/budget。first batch已实际完成，raw cut-loss-diagnosis-v1.json SHA bc3c7c65fd322acb15018ad14e6b3be503fc2149dab92714755fd4b8b868601e。后续final2同样在模型计算结束后做zero-unit与短cut诊断，再做完整32汇总；不要重跑first诊断。

## 第二批之后的空档与条件训练

1746已准备观测JSON-only检查已完成：同value输入但当前mask不同0对；同输入同mask但history集合不同6对，其中1对跨train/validation。报告AUTO-LOOP1-VALUE-INPUT-ALIAS-CHECK-20261119.json SHA bd784f05a047c73c516eb3c2dfb0e99cd117180628a4db0724f89dfd3fa951ef。尚无原生后继差异或败因证明。

32局结束后可先跑 verify-value-history-successors-20261119.mjs（SHA67a933adebdb4356883c4ac7c6a617af98777c23670f5c1bb9756a59951967cc）：--fit-root ABS_auto-loop1/g001/fit --pairs-report ABS上述JSON --pairs-report-sha256 bd784... --output-root ABS总根/value-history-successors-20261119 --deadline-epoch-ms 1795034400277 --max-seconds 20。只核至多3对的原生前缀/共同合法单步后继；无模型或最优搜索；输出report.json/schema lifeline-native-history-one-step-audit-v1，COMPLETE_SINGLE_STEP_SCOPE或PARTIAL_UNKNOWN，不得提前写通过。原始witness留scratch。之后执行已准备的v2 supervised browser job（须尚余2分钟，见下段），再考虑新pilot。

DEFENSE-QUALITY-PILOT-1已静态准备、未启动：只有32局/浏览器/alias短核查结束且原deadline尚余≥75分钟才启动，否则留待后续预算。复用现有自动loop，parent仍d0；10局数据=4个已暴露final四手prefix各C-vs-M3换座8局train+旧模板validation prefix best自弈2局val；C造数7.5s/1024/2048/16，τ1不变，replay旧round2 30+新10、joint300、seed20261122，再canonical8开发。配置/来源和成本须在启动前冻结；不改当前final2任何输入。新候选一旦学习这些prefix，旧32基准对它成为开发数据，不能再声称独立泛化；d0旧证据仍保留。更多模拟不能保证解决已实见完整根覆盖后的切断失败。新pilot登录恢复须用精确loop入口的新守卫，不能用只允许arena的当前守卫或旧硬编码auto-loop-1守卫；当前final2任务不提前改动。无新增算力/发布/自动产品准入授权。

该pilot现已静态准备完毕（尚无job/模型计算）：协议DEFENSE-QUALITY-PILOT-1-PROTOCOL-20261119.md，模板CONFIG SHA d4f1bcdd791aae55977de26b018019569d52c583ea28653dd4b128bb8f7b8ac5。`node working/tools/prepare-defense-quality-pilot-20261119.mjs --check-static` 通过；前序结束且≥75分钟时用`--prepare`独占生成总根/defense-quality-pilot-1/{config,job,plan}.json，不自动启动，再安装其独立AtLogOn入口并立即`--check-ready`/核时钟后启动现有supervisor。准备器SHA fefe4f5361dd533812a67e4626a3dd234b9b730b1e943e7d30671aba003b423c；96源闭包已由root用现有nativeSelfplayLoopSourcePins实际只读重算匹配，missing/extra/changed=0（无走子、前向、训练、子进程），真实loop启动仍会再核，不匹配必须查证而非改hash蒙混。新guard working/tools/resume-native-loop-job-20261119.ps1 SHA43908cb101e7db4c2322d12ef6564793c92deac1e59c312cdc0af70297c3871a，SelfTest19项通过、旧FATAL只读拒绝通过；尚未实际登录重启测试。guard不传--resume、不清用户marker，只恢复旧状态RUNNING且无当前监督器；INTERRUPTED等需明确处理。预算粗估56–69分钟+转换/核验/恢复，75分钟不保证完成，原04:40硬截止不变。

## 已完成，不能重复或混淆

- round2=30自然局，842value/600policy；同父head和joint各300次CUDA。canonical参考head5胜3负、joint7胜1负，按固定规则选d0。只是同起点开发比较。
- 程序auto-loop1完成新30自然局904自主动作，replay两批60局1746value/1191policy，自动500次CUDA joint更新产8877，24张参数均变化；数据/fit独立限定核验PASS。
- 原dev为6自然+2timeout，controller decision FATAL，completed_generations仍0；不能resume原auto-loop。系统待机事件与异常时长相关，不证明唯一因果，原失败保留。
- 两隔离续局均自然完成且候选输：白8877对d0为17:34，黑8877对M3为6:51。保留原9/2步；派生复制原6自然并在新identity原生重放8局，得4/8、incumbent1/2，未达6/8+2/2，保留d0。derived-best SHA132351a32a01f05704240edca1e4797f34bb14a0f04784093511d7ad587129ef。
- 两代38条不同轨迹完整前缀审计0命中，但有更早非native祖先未检边界，不称完全未见/真人盲测。报告AUTO-LOOP1-DERIVED-DEV-FINAL-PREP-20261119。
- 纯metadata恢复回归20例可重复运行 node web/tools/verify-native-dev-continuation-v1.mjs；不含真实search/训练。
- 不能把真实程序data/replay/fit已完成说成自动整代/晋升成功；原loop终止于decision，续局只产生派生开发分析。

## 防待机与恢复

working/tools/hold-native-ai-awake-20261119.ps1 SHA599e61ad4831eea4972659f17263dd62972bf8ccd885e92b3535f52aee9278b8，PID51820须核。System1+Execution3 API成功、Display=false，不改电源方案不挡主动休眠；powercfg全局清单权限不足，未做整机睡眠实测。总根ALLOW-SLEEP可释放，到deadline自动结束。

原AtLogOn任务LIFELINE-NativeAI-Loop-1794998400277-LoginResume使用working/tools/resume-native-arena-login-20261119.ps1 -JobPath ABS -ExpectedJobSha256 SHA。CheckOnly不启第二进程；未实际重启登录测试；不动旧D20任务。

## 人机包与分工

旧v1仅2.5s/64sim，不能承接本轮arena强度。新v2已构建：working/tmp/high-level-ai-20261117/native-pv-play-lab-v2/580a710637ce3a6efe74f32ffb847419e9fd3509be7f6146fa20651a04da3d94，共139资源静态全检通过。7500ms/1024sim/2048nodes/depth16、外10秒，v2 session verifier及同步晚落子回滚，真实GameController/合成时钟反例通过，恢复失败则锁定并保留先前存档。源码及工程收据已提交7b4ef05f。不动v1/旧包/tab7/服务；teacher正在准备独立Playwright验收脚本，批量评测结束前不要运行真实模型浏览器测试。更早2b7...为中间包，不能交付。

预算补核：native双方同配置内部最多7500ms，Minimax虽请求7500但旧Worker内部截为5000；GAIL正常一次前推/排序，并非5s搜索。joint参考请求深4的28动作均partial，不能声称每手完成深4或跨算法等内部预算。见AUTO-LOOP1-BUDGET-DEPTH-REVIEW-20261119。OBSERVATION审查另证实value只读nodes/relations、不读legal/actionfeatures；但尚无可达别名见证、未证明是本轮败因，不能直接以增加历史hash代替验证。

v2真实浏览器验收job已准备未运行：总根的同级 working/tmp/high-level-ai-20261117/native-pv-v2-browser-supervised-20261119/job.json，SHA4e14d3dc3507adfd9a230aa842a414d68eb069683a44e7c8ce9ff15af27c052d。现有supervise-ai-experiment入口启动，外层120s、worker115s、不重试、总deadline不变；runner SHA47e107eb1de0fd67a4a47d88273ca0a266cdf9d5714c835b1e05011d9b2b2d77，要求supervisor绑定，不能直接standalone跑。只有两批评估均终止、尚余至少2分钟时才执行；最终需supervisor COMPLETE+exit0+browser-report PASS，cleanup完成才PASS。

三个Terra：standard_corpus负责派生/前缀/final准备与v2复核；offline_budget_adversary负责算法审核/电源/登录hook；teacher_reply_coverage负责v2源码/fixture/构建。已完成全Git/577提示词/PR梳理，不重扫。

算法回答见PROGRAM-TRAINING-STATUS-20261119.md。新增恢复工具/脚本/紧凑报告、NOW与v2等待分组提交；原始模型/轨迹/执行树保持本地ignored。冻结源码字节不能改；stage前后核相同。
