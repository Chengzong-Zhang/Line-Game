# 真实败局驱动的搜索改进

本轮 C 先实际采集 8 局新 g11 自然终局（351 value-only 决策），再做 100 次 CUDA head-only 更新。模型 SHA `44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9`。独立只读检查确认策略侧 20 张张量的 48,514 个 float32 标量逐位不变；value 四张张量有 2,492 个标量改变。排除共享 genesis 的验证 MSE 为 0.952734689，不能据此声称棋力提升。

最初 8 局实际开发对照为自然终局 1 胜 5 负，另 2 次 C 自身超时；原生重放通过。109/110 个有 prior 的 C 行动仍选择 prior 最大项。一个真实败局的 PASS 先验混合后约 0.9613，64 次模拟全部访问 PASS，其余三个合法根均未访问。该分支仅用网络叶估值，未发现对手下一次 PASS 可立即获胜。

## 局部改变

1. 可选 `forceRootCoverage`：根节点先依先验顺序访问每个未访问合法动作，再使用原 PUCT。只有已完成并提交的模拟计数；预算不足时如实报告不完整覆盖。
2. 可选 `proveLeafPassWins`：网络估值前在完整独立原生 clone 试一次 PASS；仅当 leaf 的真实 actor 立即自然终局并严格获胜时，回传其必胜值 ±1。平局或该 actor 失败不作最优值证明。`proven_leaves` 与网络叶、实际终局叶分别统计。

两选项默认关闭，隔离 C arena 的正模拟搜索启用；零模拟裸策略关闭。未改变普通产品 AI，也未将近似 visits 当教师训练标签。没有因本修复重训模型。

## 同模型、同实际输入的旧新对照

从 `1dd2cf7d` 读取旧搜索源码，仅把相对 import 重接到同一依赖；保留原始与重接 SHA。三条真实败局前缀均按原生完整历史重放并匹配原 action.before；固定同一候选、64 次模拟、4000ms 合作预算、同参数。

| 原局/decision index | 旧 PASS Q / 根覆盖 | 修后 PASS Q / 根覆盖 | 修后动作 |
| --- | --- | --- | --- |
| eval-2，BLACK2/WHITE0，13 | +0.05652，1/4 | −1，4/4 | move [9,0] |
| eval-1，BLACK0/WHITE1，28 | +0.05473，1/3 | −1，3/3 | PASS |
| eval-2，BLACK0/WHITE1，32 | +0.04411，2/2 | −1，2/2 | PASS |

修后这三条 PASS 的备份分别来自 18、44、63 次原生获胜续着证明，均无网络叶混入。后两条仍选 PASS，不代表有更好动作可挽回；根 Q 是有界搜索统计，不能据此宣布整局已被独立证明必败。第一条改走也不证明最终能赢。

原始紧凑对照在 `C-G11-OBSERVED-PASS-COMPARISON-20261118.json`。实际命令 `node working/tmp/high-level-ai-20261117/compare-native-pv-pass-fix-20261118.mjs`，exit0。该本地执行器与完整原始棋谱留在 local，持久回归已把真实 15 手前缀写入版本化 fixture。

## 实际验证

以下三项均 exit0：`verify-native-policy-value-search-v1.mjs`、`verify-native-policy-value-search-tree-v1.mjs`（均在 web/web前端/tests），以及 `web/tools/verify-native-pv-arena-adapter-v1.mjs`（旧 g5 合成候选）。覆盖强 PASS 先验下的全部根访问、真实 opponent PASS 胜的 −1、auto-skip 同 actor、证明晚于截止不提交、状态恢复及裸策略来源。

随后四局实际开发回归均自然终局，2 胜 2 负、无超时；同源原生重放 exit0。全部 67 次 PUCT 行动访问过全部根，另两次原生根立即胜。4275 visits 分为网络 3169、实际终局 33、证明 1073。内层仍为 2500ms、64 模拟，外层响应上限由 3 秒改为 5 秒；因此旧首四局 1 胜 2 负+1 超时到新 2 胜 2 负的差异不能全部归因于搜索改动。详见 C-G11-SEARCH-FIX-EVAL-REVIEW。

所有新增计算仍在用户批准的同一小时（16:09:36.574–17:09:36.574）内。原 8 局和两次超时保留。该结果不是稳定优于现有 AI、真人盲测或 iPhone 十秒验收，候选仍未准入。
