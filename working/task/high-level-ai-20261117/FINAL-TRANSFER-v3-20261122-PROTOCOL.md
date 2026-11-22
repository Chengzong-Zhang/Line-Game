# FINAL-TRANSFER v3：V4续跑的同窗口终评

本版本只把 v2 的两批终评接到 `generalization-loop-v4-recovery`，不改变开局、对手、预算、换座和统计口径。v2及其代码保留为旧v3训练循环的证据。本版本不证明模型更强，也不授权产品晋升或发布。

四个开局仍为 `FINAL-TRANSFER-v1-20261122-OPENINGS-R2.json`，原字节 SHA-256 `06169fa9df941ad83eacd9083e0272de44fb1297b3ee05903302d10f60b17493`。该文件绑定旧v3配置；R4准备器通过V4 recovery receipt的原配置哈希和原replay批次进行显式连接，不能把文件中的旧配置哈希改成V4哈希。仍须重新对照最终全部replay的真实首动作和完整状态；发生重叠就停止，不重新挑选开局。

唯一共同截止为 `1795365000000`，北京时间2026-11-23 00:30。批A、B各16局，依次使用冻结prefix 1/2、3/4；每个prefix对44ae、请求Minimax深度3、请求深度4、GAIL各双座。两批最多32局。native保持7500 ms搜索、1024模拟、2048节点、深度16，外限10秒；其他设置沿v2。未完成、超时和截断单列，不充当自然胜负或终局标签，计划分母保持32。

候选默认采用本轮最新完成代的固定fit：若g2有完整fit收据则用g2，否则用g1，不按终评分数挑选。必须至少完成一代开发决策，cycle为静止的COMPLETE/PAUSED/STOPPED且无active_job；如果这些条件未满足，保留已有训练进度，不伪造终评。`--best-checkpoint`只供明确报告内部best的另行诊断，不能静默代替本次最新fit选择。

只准备入口是 `working/tools/prepare-FINAL-TRANSFER-v1-20261122-r4.mjs --candidate ABS --candidate-sha256 HEX --receipt ABS`。它新增不可覆盖的 `final-transfer-v3-20261122` 执行树、plan和两份job，不启动搜索。新plan/schema明确为v3，cycle/schema为v4。启动入口是 `run-FINAL-TRANSFER-v3-20261122-checked.mjs`；模型加载前后验证全部源、窗口、候选、收据、cycle及两批配置的固定身份。批B仍要求批A干净完成的最终attempt与16局进度一致。训练、终评共用时间，剩余时间不足则如实保留部分结果。

`verify-FINAL-TRANSFER-v3-20261122.mjs`只验证G5配置及合成启动门禁，不执行真实模型或棋力测试。实际统计另需读取自然终局的原生area/赢家、按对手和席位重算，并报告失败及未完成数量。开局方向相关、同一模型重复对战与缺少真人盲测等局限沿v2保留。

准备文件使用同目录temp写入并同步后，以独占hardlink发布；已存在文件必须逐字节相同才可复用，不覆盖不同或损坏的已有文件。目录可重复准备且须realpath一致。文件级合成检查覆盖孤立临时写、同值并发、重复准备和不同值拒绝；没有实际断电或完整preparer进程中断的实测保证。启动wrapper两次校验完成后均再读真实时钟，过截止不调用arena。独立审查发现的旧目录错配与非最新候选缺口已在冻结前修正，原审查报告保留。
