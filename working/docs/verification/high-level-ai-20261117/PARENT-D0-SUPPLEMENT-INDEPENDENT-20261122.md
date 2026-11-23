# 父模型补充赛：8局独立规则重放（2026-11-22）

固定候选bfc对固定父d0，在预先冻结的四个前缀各换座。8/8自然终局，候选3胜0平5负，0超时/错误/截断；A/B各4局，均正常退出，283手逐步原生规则重放通过。黑方1胜3负、白方2胜2负。该样本不支持新模型稳定超过父模型；8局也不足以证明一般意义上更弱，不做产品晋升。

| 开局 | 候选座位 | 状态 | 黑:白面积 | 候选结果 |
|---|---|---|---:|---|
| final-transfer-1 | BLACK | natural | 5:42 | losses |
| final-transfer-1 | WHITE | natural | 30:8 | losses |
| final-transfer-2 | BLACK | natural | 9:40 | losses |
| final-transfer-2 | WHITE | natural | 15:29 | wins |
| final-transfer-3 | BLACK | natural | 52:5 | wins |
| final-transfer-3 | WHITE | natural | 25:4 | losses |
| final-transfer-4 | BLACK | natural | 2:61 | losses |
| final-transfer-4 | WHITE | natural | 2:54 | wins |

首启收据证明北京时间23:06:45启动，严格早于23:20；B在A四局干净完成后接续，全部仍在原11月23日00:30绝对截止内。原32局与本补充赛均未因胜负增删赛程。登录恢复任务已登记并读回Ready，未演练真实登录中断恢复。

候选SHA bfc28d6156cc3fc835ed2fc6f18050104061cd42f30c36fd353ac9d8137f0e7a；父SHA d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15。计划、binding、两份配置/job、首启、checkpoint、summary、进度、末次退出与源码身份见JSON。报告器SHA 51e1a3998561d138e15736086c928979e63ee3260bcebffc3aba5b1f70c1be5d。

核验命令：node working/tools/report-parent-d0-supplement-20261122.mjs --complete。该命令只读输出，不写报告、不运行模型或搜索；重放使用同一规则引擎，并非独立研究者复现。四个开局的换座局相关，不能把它们或逐手数当成独立训练样本。开发阶段bfc被选为internal best的历史决定仍保留；本结果不把该标记转为产品准入或稳定更强证明。
