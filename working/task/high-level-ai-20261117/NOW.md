# 当前执行入口（2026-11-22）

Goal active。目标仍是程序自对弈、GPU学习与搜索形成能和真人有效对战的AI；手机离线优先、双人三角边长11起步、每步最多10秒。没有达到最高棋力、稳定胜真人、iPhone或扩展模式验收。

实际工作树 C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game，分支 codex/high-level-ai-20261117；原 C:/coding/py/line game 只读。保护原C44ae页面、存档、旧包和服务。先检查Git与适用AGENTS/lifeline-dev；不重扫已完成的历史清单。

## 当前事实

- 11月22日现场核对：本任务没有存活的模型worker或监督进程。旧progress里的RUNNING是过期快照。
- master为 working/tmp/high-level-ai-20261117/native-pv-followup-10h-1795097873219。窗口11月19日22:17:53.219至20日08:17:53.219，已经结束，不能按剩余计算量重置截止。
- 用户后续明确要求直接继续提升AI，已经允许在该窗口内自对弈、训练和评估；此前助手写的“只验证、不训练”限制已被覆盖。授权追加文件为master/owner-training-direction.json，SHA e74a3e911664fadc1ec6ef71aba86979fba81d58512f6401e450a8e4c719d644。不要再次询问是否允许这条训练方法。
- screen完成8/8自然终局：b76 3胜5负，对d0为2/4，对M3为1/4；开局1全负、开局2为3/4。此前canonical八连胜不能代表泛化。
- generalization-loop-v2在第一代DATA停止：24局中2局自然、3局超时、第6局在途；保存68动作+5结果=73 units。没有该代fit目录，没有新增GPU更新或新模型。
- 子监督在11月20日02:37:51成为RETRY_EXHAUSTED，外层随后FATAL；直接原因是子阶段耗尽，不是已证实检查点损坏。系统02:37:42关机事件与退出吻合。此前Modern Standby/休眠与长超时高度相关，逐动作绝对时间缺失，不能逐一确认因果。
- 原v2要求24局全自然；已有三个超时意味着简单继续剩余局也不能进入拟合。不得重写结果、填假z、删失败局或重启旧终态目录。

## 已落实的工程改变（未执行新的真实训练）

1. Terra实现隔离搜索v2：优先检查已展开的对手节点中未访问回复，记录每个回复的访问和叶来源；开关默认关闭、总搜索预算不增加。g5真实规则+合成估值中，同3次模拟旧版漏掉低prior回复、新版访问；这只证明机制，不证明真实棋力提升。
2. 新监督版本加入持久、有界重试退避，避免关机期间秒级耗尽；不靠退出码无限豁免，不延长截止、不复活人工STOP/PAUSE。原监督源码冻结。
3. 新数据闭环另建v3：保留失败分母与无终局样本的真实性质，按自然局和合格目标的预先门槛决定能否训练；开发对战选拔门不降低。实现、合成验证与真实运行分别记录。
4. 准备两处已看过的真实失败局面上的固定权重、同预算OFF/ON对照入口。它们是诊断集；不能当独立留出或用合成测试代替实际对照。新的模型计算须落在新的明确计算窗口内，工程实现与轻量回归继续。

新监督9项合成检查、v3嵌套恢复quick（PASS_SCOPED）、登录guard两种PowerShell各24项自检，以及旧进度只读身份核对已通过。真实新probe为0请求、GPU更新0次。汇总及精确SHA见working/docs/verification/high-level-ai-20261117/REPAIR-AND-NEXT-RUN-20261122.md/json；最终probe计划为opponent-reply-probe-20261122-v3，SHA 04956c64dee0e95710167dc888c8f921b95d9b3bd353e9a0fc6def4ec7ce05bd，旧v1/v2准备目录不执行。

结果入口：working/docs/verification/high-level-ai-20261117/GENERALIZATION-PARTIAL-20261122.md；退出原因与棋力证据：本目录OVERNIGHT-EXIT-ROOTCAUSE-20261122.md、STRENGTH-ROOTCAUSE-20261122.md。详细历史提示词仍见v6，当前优先遵循本入口及v7增量。

## 保留的候选和交付

d0 SHA d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15，b76 SHA b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637，44ae SHA 44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9。路径和来源见原冻结配置；不按单组胜率假定谁最强。

b76离线包c1d8c626…仅构建及139资源哈希通过，未浏览器验收；旧d0包有有限桌面验证，不能转移到新包。没有产品晋升、push或发布。手机、真人、独立盲测、其他棋盘/多人/多起点/拓扑及全目标完成仍缺证据。

11月22日后续工程增量：新增独立play-lab-v3，把已验证的私有权重推理V2工厂接入浏览器worker；搜索仍v1、预算相同、沿用旧app/budget/transaction，存储和session格式隔离。b76包de6e4757bf55002594fc208a98332b6b3891ebd6f9f0dbae591ba8fa685d3665已构建，139资源/33模块静态核验通过，BUILT_NOT_BROWSER_VERIFIED；无真实scores、浏览器AI、训练或手机验收。构建及命令见PLAY-LAB-V3-BUILD-20261122.md/json。

登录guard完整CheckOnly参数/来源/进程/路径合成回归37/37通过，guard原SHA不变；新增的迁移静态交叉复核未发现必然启动失败反例。这些不是实际登录恢复或真实训练结果。未来浏览器验收使用verify-native-pv-play-lab-v3-browser.mjs的独立120秒作业，读取同一新授权窗口，不沿用旧硬编码截止；棋谱用独立v3 verifier，不重标旧导出。新计算时段问题已挂起，未重复询问方法。
