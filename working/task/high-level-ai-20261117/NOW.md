# 当前执行入口（2026-11-19 01:26更新）

Goal active，未达到AlphaGo/最高棋力。实际工作树 C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game，branch codex/high-level-ai-20261117。原入口只读。保护用户旧C44ae tab7、存档、旧包和预览服务。无push/部署/付费算力/自动产品晋升授权。

原10小时窗口：start1794998400277，deadline1795034400277（北京时间04:40:00.277）；所有恢复、评测与浏览器验证共用，不重新计时。

## 当前运行与下一步

总根 working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277。

最终固定d0：round-2/joint/candidate.json，SHA d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15。32局=4个固定四手前缀×4对手×黑白换座，两批串行。spec SHA21afa4d9b122322c72d9a6389c2a1e8b3fa0dca034d68600fa161c6da01f5da6，不按中途结果切模型。

第一批 auto-loop-1/g001/final-eval-1 已启动16局，job SHA21dd647a9df92c8bbbed68ce43b3b522aca713eb6f6de3a0bd22fd2b8b569e7a。现场supervisor59720/worker57780只定位，须核命令行与持久进展。AtLogOn任务已切final1并只读核实无重复，收据NATIVE-ARENA-LOGIN-RESUME-FINAL1-20261119.json。

第二批 auto-loop-1/g001/final-eval-2 已准备未启动16局，job SHA1a31d2a6589702c8bae9292d0d620fda1147e32163a9b73a1953debeb258970b。第一批COMPLETE后用现有入口 node web/tools/supervise-ai-experiment-20261117.mjs --job ABS_JOB --detach 启动；严禁并发。随后更新原AtLogOn任务job/hash，保持截止/principal/trigger。没有新训练排队。

每批完成后零新增unit原生重放、紧凑统计。原deadline前排空，不能凑32局或延预算。建议04:39:50发当前job STOP。浏览器真实search验收留到批量评测结束，避免CPU竞争污染延迟。

新只读汇总器 working/task/high-level-ai-20261117/report-final-evaluation-20261119.mjs，--spec ABS_g001/final-evaluation-spec-v1.json --output NEW_ABS_SCRATCH；未完成默认仅stdout PRELIMINARY，不能写最终结果；纯metadata回归已通过。原生cut诊断 diagnose-final-cut-losses-20261119.mjs SHAfd0ab088750c43c56909f08b1c311bcfb218a4d94b756dc298a57825ebeb8370，CLI --config ABS --config-sha256 HEX --checkpoint ABS --checkpoint-sha256 HEX --output NEW_ABS_SCRATCH --deadline-epoch-ms 1795034400277 --max-seconds 60。只重放实际动作/核完整状态和实际失子事件，不搜索/推理/出标签；已修正action.searchStats.source/budget映射。等final1 COMPLETE且监督器进程退出，在final2启动前执行zero-unit与cut诊断，核原生离散area及反复切断观察，再串行启动2。当前只语法通过，尚未运行此诊断。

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
