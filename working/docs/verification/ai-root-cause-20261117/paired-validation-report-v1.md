# 同预算配对验证 v1

## 范围和身份

- 基线 `c83d177dd38f262363a4c1c9347776a91a173b5e`；基线 AIWorker 原始 SHA-256 `a63a4d8e2fd7e4adbcd12ee09dbc965ceda9afe6d38adf0b06543b00249f5299`，仅将其相对导入改为当前前端文件 URL，转换后 SHA-256 `8be3cb75d51e89a24b91d0b71971845f8f77385b4b43fe6b4578cb4c76d626b6`。AIEngine、GameEngine、AIStateProtocol、RootTacticalOverlay 均与基线逐字节一致。
- 候选 AIWorker SHA-256 `aaea878821ad4ce4504a1bee2231ff6d8a62aa9002c50dbfd042a54ae3beb2d1`；ExactEndgame SHA-256 `9bfe63ec115f235ffadfb8d14d305d2862cfaff107b6144ad1ffc1283479022a`。本证据只适用于此源码身份；后续变化需另存续验。
- 原生双人三角 g5、territory-v3、classic root-v1，种子 20261118 和 20261119 各 24，前缀 5–16、合法根含 PASS 最多 4；参考每状态 200ms / 100000 节点。每个前缀逐步核对实际行动者与原序列化状态/哈希。冻结收据见 `paired-validation-holdout-v1.json`，原始文件在 `working/tmp/ai-root-cause-20261117/oracle/holdout-20261118-v1/` 及 `holdout-20261119-v1/`。
- 真实 Node Worker：深度 2、3000ms、topN 5、enableProgress，按局面索引交替执行顺序；没有加载学得模型，独立训练种子数为 0。只依据最终 RESULT 和元数据判断动作来源，PROGRESS 不作为采用的 fallback。

## 留出结果

- 48/48 完成请求、动作合法、行动方匹配，源状态不变；41 个参考全部求解，7 个未知。41 个已知中候选相对基线改善 0、降级 0、相同 41；未知 7 不能视为通过。48 个最终动作全部相同。
- 两组各 35 次完成 Minimax 深度 2；另 13 次直接走原生终局获胜 PASS 分支，不应记为深度 2 已完成。候选精确阶段完整 23、未完成 12、不适用 13、异常 0；12 次未完成均因时间，其最终动作及输出动作顺序与基线逐项一致，战术排序状态也一致。
- Worker 从创建到最终消息含启动/通信：基线平均 124.55ms、中位 122.55ms、最大 183.63ms；候选平均 168.48ms、中位 160.38ms、最大 292.50ms。样本均值增加约 43.93ms；此为本机短样本，不证明设备尾部或硬时限。同步原生调用使 100ms 精确阶段软界可有轻微越界。

## 未完成精确阶段逐项核验

| seed | index | 基线与候选最终动作 | 基线与候选 tactical 状态 | 输出动作顺序一致 |
|---:|---:|---|---|---|
| 20261118 | 10 | [2, 2] / [2, 2] | preserved-budget-or-unsupported-position / preserved-budget-or-unsupported-position | 是 |
| 20261118 | 15 | [1, 3] / [1, 3] | preserved-no-dominance / preserved-no-dominance | 是 |
| 20261118 | 19 | [1, 0] / [1, 0] | selected-verified-improvement / selected-verified-improvement | 是 |
| 20261119 | 3 | [1, 3] / [1, 3] | preserved-no-dominance / preserved-no-dominance | 是 |
| 20261119 | 6 | [2, 1] / [2, 1] | preserved-no-dominance / preserved-no-dominance | 是 |
| 20261119 | 7 | [1, 1] / [1, 1] | preserved-no-dominance / preserved-no-dominance | 是 |
| 20261119 | 8 | PASS / PASS | not-applicable / not-applicable | 是 |
| 20261119 | 13 | PASS / PASS | not-applicable / not-applicable | 是 |
| 20261119 | 14 | [2, 2] / [2, 2] | preserved-no-dominance / preserved-no-dominance | 是 |
| 20261119 | 17 | [1, 2] / [1, 2] | preserved-no-dominance / preserved-no-dominance | 是 |
| 20261119 | 20 | [2, 2] / [2, 2] | preserved-no-dominance / preserved-no-dominance | 是 |
| 20261119 | 23 | [2, 0] / [2, 0] | preserved-no-dominance / preserved-no-dominance | 是 |

## 原生完整对局

- 留出前 6 个完成参考局面分别按原色和颜色交换重放（交换初始位置、首行动者、行动顺序及前缀行动者，并重新完整求解且核对对称值），各以基线和候选控制起始实际行动者，共 24 局。对手每步用独立原生终局 oracle，1000ms / 100000 节点，只选完整求出的最佳 WDL；不使用启发式替代。24/24 自然终局、0 截断或未知；每种控制器均 6 胜 0 平 6 负，且对应局相同。这只是六个近终局状态的配对结果，不是总体胜率估计。
- 额外固定反例 004 单独统计：基线选择 `[2,1]`，对最佳终局对手以 7:7 平；候选完成深度 2 后精确求解全部两个合法根（含 PASS，59 节点，约 80ms），选 PASS，baselineOutcome=0、selectedOutcome=1，最终 7:5 胜。
- 每步真实行动者、合法动作、前后状态哈希及 oracle 或 Worker 结果增量保存在 `working/tmp/ai-root-cause-20261117/paired/games/`；完整历史可由冻结前缀和各步骤重建。单局限 40 动作、10 秒，本批最大单局约 546ms；外限与时间检查不能抢占同步原生调用。

## 执行与限制

固定扫描命令（每个目录必须不存在）：

```powershell
node web/tools/native-terminal-oracle-20261117.mjs scan --out working/tmp/ai-root-cause-20261117/oracle/holdout-20261118-v1 --seed 20261118 --states 24 --time-ms 200 --max-nodes 100000 --min-ply 5 --max-ply 16 --max-branches 4
node web/tools/native-terminal-oracle-20261117.mjs scan --out working/tmp/ai-root-cause-20261117/oracle/holdout-20261119-v1 --seed 20261119 --states 24 --time-ms 200 --max-nodes 100000 --min-ply 5 --max-ply 16 --max-branches 4
node web/tools/compare-ai-root-cause-20261117.mjs freeze
node web/tools/compare-ai-root-cause-20261117.mjs compare
node web/tools/compare-ai-root-cause-20261117.mjs games
node web/tools/compare-ai-root-cause-20261117.mjs summarize
```

原执行用外部进程总超时 115 秒，compare 与 games 共约 22.7 秒。逐单元拒绝覆盖；身份或冻结输入变化则拒绝续跑，可用 `working/tmp/ai-root-cause-20261117/paired/STOP` 停止下一单元。扫描参考使用墙钟预算，重新扫描可能产生不同求解完成状态，不能替代本次冻结原始数据。深度 3/4 样本未运行，未据此声称覆盖。其他规则、棋盘、设备、多人人数及跨浏览器效果不由本收据证明。
