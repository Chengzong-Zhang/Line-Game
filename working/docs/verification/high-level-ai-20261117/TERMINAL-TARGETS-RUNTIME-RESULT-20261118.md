# 终局目标首版实际验证

用户已明确允许新增终局价值学习和搜索自对弈路线。当前已完成的代码只负责原生完整轨迹重放与终局value提取，不生成搜索policy、不拟合模型，也不改变v1教师或普通产品路由。

最终提取器SHA `1732b8f657ab4d628d15bf0c138c5987c3ce71448aae5d78816f74acde973402`，fixture SHA `baab10dead82d1b2a7dce368690cf3af9d05f27ce34d874dabe0faf9f9fee7f8`。`node web/web前端/tests/verify-terminal-selfplay-targets-v1.mjs` 在最终字节上实际exit0，8组场景覆盖双向胜负、平局、连续PASS、自动skip后同人行动、四种非自然终止，以及actor/动作/history/终态结果篡改拒绝。原生最小棋盘为5，g3明确拒绝，没有制造假g3规则。原始fixture输出SHA `08c1f66e8cdbc150f016e53700e4c2b90946c14c50246be19cb1f3dd869707a0`。旧字节也曾通过，后续新增断言后已重跑最终版本，旧结果没有转移给新hash。

`node working/task/high-level-ai-20261117/extract-terminal-development-records-20261118.mjs` 实际exit0，11:21:33.674至11:21:46.436约12.762秒。它调用16次真实提取CLI，将同一既有开发arena从fresh genesis逐步重放，并核CP前后状态、合法mask、真实actor、自然终局area/leaders和每步z。总16局、697决策记录=32开局前缀+665 arena行动；58显式PASS、112相邻同actor对、120原生自动skip事件、158决策前skip1。未新增对局或修改训练split；尤其不能用这158个已观察开发状态填补现有96train的skip覆盖缺口。

原始目录 `working/tmp/high-level-ai-20261117/terminal-development-b94b9f10-43fe-4ce7-bba8-a39e2cbf24f4/`，输入与完整value记录留本地。紧凑报告原始SHA `943848a1b819c0b5e558b0e08bf62e5e725076ddedc6bd915d787e58f787863e`，Git副本为 `TERMINAL-DEVELOPMENT-RESULT-20261118.json`。适配器SHA `cd82d1904cd64f6cdad33cf2c047e267165aa07918a6f5f0170b8a8f04d7f49d`。

非终局中间reward为0、gamma=1；每个决策按其真实actor映射最终+1/0/-1，不按动作编号奇偶换号。自然终局必须原生确认且无认输；截断/error/timeout/cancelled前缀value_mask=false、target=null。首版只接受g5/g11双人三角classic/root-v1、territory-v3、产品duel保护域，从原生新局开始；不接受无前缀证明的任意中局快照。

提取器与适配器共享同一原生引擎，不独立证明规则正确。原始generator/config hash仅为来源声明；适配器额外绑定本次固定config/CP与源字节，不认证任意第三方来源。没有训练恢复、搜索backup或policy/value双头训练结果；这些仍是下一阶段必要工作。弱对手或已败局的真实value不使其行动自动成为好policy，也不能由此宣称C已产生更强模型。
