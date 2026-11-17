# 最终源码同预算配对验证 v2

本轮复用 v1 原封不动的 48 个冻结局面与参考，不重扫；每次真实 Worker 对照和原生对局均重新执行。最终 AIWorker SHA-256 `136bdef4baeb777bf4daa27f9212b197635dfe0403c0a1c2e45139c12ecb1045`，ExactEndgame SHA-256 `9bfe63ec115f235ffadfb8d14d305d2862cfaff107b6144ad1ffc1283479022a`。相比 v1 的核心改动针对多人 Hard 路由条件；本报告重新绑定最终源码实测双人 Minimax。

基线 `c83d177dd38f262363a4c1c9347776a91a173b5e` 的 Worker 原始 SHA-256 `a63a4d8e2fd7e4adbcd12ee09dbc965ceda9afe6d38adf0b06543b00249f5299`；仅转换相对模块导入到当前前端，转换后 `8be3cb75d51e89a24b91d0b71971845f8f77385b4b43fe6b4578cb4c76d626b6`。AIEngine、GameEngine、AIStateProtocol、RootTacticalOverlay 与基线逐字节一致。v1 原脚本保存在本地 `working/tmp/ai-root-cause-20261117/paired/compare-ai-root-cause-v1-source.txt`；v1 的证据未覆盖。

## 留出样本

- 双人 triangle g5，territory-v3、classic root-v1，两个独立扫描种子各 24 个局面；前缀长度 5–16，含 PASS 的根分支最多 4。冻结参考使用每状态 200ms、100000 节点，共 41 完整、7 未知；逐步核对行动者、完整序列化及哈希。
- 真实 Node Worker，深度 2、3000ms、topN 5、enableProgress，无模型；按照局面索引交替执行先后。48/48 对照完成，最终动作均合法、行动方匹配，外部源状态未变；41 个完整参考中 WDL 改善 0、相同 41、降级 0，7 个未知另列。全部 48 个最终动作相同。结果只依据最终 RESULT 的元数据，进度消息不算实际采用的 fallback。
- Minimax depth 2 已完成 35/48，另外 13/48 是原生获胜 PASS 快速路径，不把它们计为完成深度 2。候选精确阶段 24 完成、11 因时间未完成、13 不适用、0 异常。未完成的 11 次，最终动作及完整输出动作顺序均与基线一致，tactical 状态逐项一致。
- Worker 创建到最终消息的含启动及通信时间：基线平均 122.62ms、中位 119.15ms、最大 190.04ms；候选平均 165.57ms、中位 157.08ms、最大 284.84ms。平均差约 42.94ms；仅代表本机这一批样本。100ms 精确阶段为协作软预算，无法抢占正在执行的同步原生调用。

## 精确阶段未完成的逐项结果

| seed | index | 基线 / 候选最终动作 | 基线 / 候选 tactical 状态 | 输出动作顺序相同 |
|---:|---:|---|---|---|
| 20261118 | 10 | [2, 2] / [2, 2] | preserved-budget-or-unsupported-position / preserved-budget-or-unsupported-position | 是 |
| 20261118 | 15 | [1, 3] / [1, 3] | preserved-no-dominance / preserved-no-dominance | 是 |
| 20261118 | 19 | [1, 0] / [1, 0] | selected-verified-improvement / selected-verified-improvement | 是 |
| 20261119 | 3 | [1, 3] / [1, 3] | preserved-no-dominance / preserved-no-dominance | 是 |
| 20261119 | 8 | PASS / PASS | not-applicable / not-applicable | 是 |
| 20261119 | 11 | [2, 1] / [2, 1] | preserved-budget-or-unsupported-position / preserved-budget-or-unsupported-position | 是 |
| 20261119 | 13 | PASS / PASS | not-applicable / not-applicable | 是 |
| 20261119 | 14 | [2, 2] / [2, 2] | preserved-no-dominance / preserved-no-dominance | 是 |
| 20261119 | 17 | [1, 2] / [1, 2] | preserved-no-dominance / preserved-no-dominance | 是 |
| 20261119 | 20 | [2, 2] / [2, 2] | preserved-no-dominance / preserved-no-dominance | 是 |
| 20261119 | 23 | [2, 0] / [2, 0] | preserved-no-dominance / preserved-no-dominance | 是 |

## 配对原生对局与固定反例

前 6 个完成参考状态，分别使用原色和交换双方起点、首行动者、行动顺序及前缀行动者的版本；交换状态重新求解且 WDL 与原始状态对称一致。每个版本由 baseline/candidate 各控制原局面的当前实际行动方，对手每轮用独立原生终局 oracle 的最佳 WDL（1000ms、100000 节点），超限标未完成。24 局全部自然终局：两种控制器各 6 胜 0 平 6 负，对应结果一致。这里的样本均是接近终局的局面，不是总体胜率。

004 是另列的非留出反例：基线 depth 2 完成后选 `[2,1]`，原生对局以 7:7 平；候选 depth 2 完成后 exact 对全部两个根含 PASS 完成，59 节点、约 78.6ms，最终 RESULT 实际选 PASS（baselineOutcome=0、selectedOutcome=1、decisionChanged=true），对局以 7:5 胜。额外两局也均自然终局，不计入 24 局留出。

每步真实行动方、合法动作、状态哈希和完整 Worker 或 oracle 结果增量保存在 `working/tmp/ai-root-cause-20261117/paired/v2/games/`；记录在每局上限 10 秒、40 动作内，原始前缀及步骤可重建完整历史。

## 深度 3 / 4 范围检查

固定留出前 3 个已解状态各测深度 3 和 4、每状态同样预算，以动作的原生完整参考 WDL 比较。6 对最终动作均相同，参考值均为胜；其中第 2 个状态由立即获胜 PASS 快速路径处理，并未实际完成 Minimax 3 或 4。其余两个状态的两个深度均由基线与候选完成。逐项收据见 `paired-validation-depths-v2.json`。这是小样本范围检查。

## 命令与限制

```powershell
node web/tools/compare-ai-root-cause-20261117.mjs compare v2
node web/tools/compare-ai-root-cause-20261117.mjs games v2
node web/tools/compare-ai-root-cause-20261117.mjs depths v2
node web/tools/compare-ai-root-cause-20261117.mjs summarize v2
```

compare、games、depths 实际由外层子进程设置共 115 秒超时，合计约 24.2 秒；每单元身份绑定、增量保存并拒绝覆盖，`working/tmp/ai-root-cause-20261117/paired/v2/STOP` 可停止后续单元。扫描命令及全部冻结输入见 v1 报告和 `paired-validation-holdout-v1.json`；以墙钟为预算的重扫不一定复现原完成状态。完整摘要及身份见 `paired-validation-summary-v2.json`。独立训练种子数 0；结果不能推广到其他棋盘、设备、人数或浏览器，也不能证明总体棋力提升。
