# 真实规则结构诊断（2026-11-22）

这是既有已观察局面的诊断，不是强度测评或最佳走法证明；未运行模型、搜索或训练。规则与重放使用同一原生引擎。每次 probe 单独使用 1000 ms 合作式预算，单次原生操作可能越限；未完成时最大值和均值只覆盖已处理回复。

## G9 已记录连通性局面

前缀 SHA-256 `0496b4b0adc7937b13385383acb711e65995b9c4537c836bca79237528d97c99`，局面 SHA-256 `57505c3b491daf40101e1fe8bffc08b487289f17a9561c6bf65e9bcfa4966ffc`。候选后对真实下一行动方全部已处理合法回复（含 PASS）统计白方损失：

| 白方候选 | 状态 | 回复完成/合法 | 节点最大/平均损失 | 根连通节点最大/平均损失 | 毫秒 |
|---|---|---:|---:|---:|---:|
| [0,5] | COMPLETE | 8/8 | 2/0.250 | 2/0.250 | 18.8 |
| [5,2] | COMPLETE | 16/16 | 0/0.000 | 0/0.000 | 30.2 |

候选 [0,5] 后的 [3,1] 实际规则反击：白方失去节点 ["1,2","1,3"]。 [5,2] 是同一历史测试的防守对照，不证明该着法最优或必胜。

## 共用切点与冗余

- shared_cut：动作 [5,3]，COMPLETE，已检查 25/25；白方完整边删除 ["0,8|4,4","0,8|8,0","4,4|8,0"]，白方节点删除 ["0,8","4,4"]，根连通节点删除 ["0,8","4,4"]。前缀 SHA `86aef11a18ac4133f027378ef35a6d07e01f4291e931907bf75962f6dc6c804e`。
- redundant_cut：动作 [3,3]，COMPLETE，已检查 12/12；白方完整边删除 ["3,2|3,4","3,2|3,5"]，白方节点删除 []，根连通节点删除 []。前缀 SHA `4c2a8d866355bf78a40d7cf5f5615598a21180488351e75f9c8ea785567b3bf6`。

## 冻结终评败局局部

opening-final-transfer-4-black-0-white-2，前缀4手后已重放16手；第17手前 SHA `6879236861616184d9e860032150fed5d99a3151b11529eb47c5da71d4c58343`，选择 {"type":"move","point":[0,3]} 后 SHA `ff25e6c12f3436bc4ac8f94ebfa65936b1059399a19555aefe7f08fdb406bb92`。已逐手核对 actor 和 before/after，真实下一手 {"type":"move","point":[0,5]}（WHITE），其后 SHA `02e5137646f845ea83863abb8a40a8a8a82033d7ea1b31f20dbf8b42084a13d0`。

记录动作后的回复检查：COMPLETE，31/31；黑方节点最大/平均损失 0/0.000，根连通节点最大/平均损失 0/0.000；观察到的最大根连通节点损失动作 均为0，全部已检查回复并列。真实下一手是否在观察到的最大集合：true（找到：true）；最大值为0时这一并列不表示实际下一手造成切断。原始回复枚举状态 COMPLETE，11/11。根结构假设分析 {"BLACK":{"rootConnectedNodes":5,"maxHypotheticalPointLost":4,"criticalPoints":["0,0"],"rootBridgeCount":2},"WHITE":{"rootConnectedNodes":10,"maxHypotheticalPointLost":9,"criticalPoints":["10,0"],"rootBridgeCount":1}}：假设移除点不代表合法切断，且假设点本身为节点时其自身不计入失根数；完整材料统计、来源 SHA 和限制见同名 JSON。

复现：`node working/tools/report-native-structure-feedback-20261122.mjs`。冻结快照 SHA `9baf86914a610df38ac16e70aad224cc47f3043bb253be73938c2cd83c0ea9b2`；完整原始轨迹保留本机。
