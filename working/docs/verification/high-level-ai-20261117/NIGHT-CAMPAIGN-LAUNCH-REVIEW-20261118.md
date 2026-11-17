# 首夜数据 campaign 启动身份：独立复核

观察时间：2026-11-17 21:58:03 UTC。只读核验既有文件的封口、哈希、路径、输入和监督状态；本次没有启动教师或模型。机器可读证据见 [独立复核 JSON](NIGHT-CAMPAIGN-LAUNCH-REVIEW-20261118.json)。

v1 的冻结期望身份 `65ff1f897e61e2d6d0a3fe7c5953939123f73830dc51cc0e7cdb6918e1015ff8` 与实际监督身份 `b64694cd7c06c6c4f9da5203ced04b9584b063755d5a1ae0dfc12c415d504508` 不一致。以 launch 收据中保存的原始文件摘要，分别按冻结器的对象键和 supervisor 的 `resolve(job.cwd, path)` 顺序独立重算，准确得到上述两值；唯一的键差异是同一 config 路径的 `C:/...` 与 `C:\...`。归一化后两者路径相同，文件摘要一致；ready、input、plan、job 和 preparation 的绑定及封口有效。v1 已 STOPPED、0 个单元提交，index 0 的第一次尝试曾启动；四个登记 PID 在 21:57:13 UTC 的查询中均不存在。旧 run 保留为证据。

修复后的冻结器 `40110f4107830dc9e1e71ba0de5a3dc11d9b6558596ff321bbe98a53dd4ec4dc` 在构造预期身份时，对 job.identity_files 使用与 supervisor 相同的路径解析及字段顺序；ready 的预计算保持在最后写入的无循环方案中。

v2 的实际 supervisor-state 与独立重算及 launch 期望身份均为 `6586712134c952a856d5e1cfad6eb41e44fbf10873e46448676f993ea963b7a1`。preparation、launch、supervisor-state 封口有效；ready 与 input、plan、job、preparation 的 hash 均匹配。38 项准备来源均列入 job，复核时文件哈希相符。输入 389 条，其中 329 train、60 validation；逐条规范化状态 hash、split、actor 和来源映射均一致，389 条也与四个原始 cohort 中对应行一致。前 25 项按 `TTTTV` 轮转；最终合格标签分布仍取决于搜索结果。

原定开始时间保持 `1794952388343`：数据截止 `1794966788343`（start+4h），拟合目标截止 `1794973988343`（start+6h），总截止 `1794981188343`（start+8h），没有因 v1 停止而延长。计划为 32 train / 8 validation 的合格标签，单次搜索 30 秒/100 万节点，复核 45 秒/100 万节点。

观察时 v2 状态为 RUNNING、attempt 1，launch 记录 supervisor 相关 worker `54428`、host `48028`、guardian `33872`，且无 STOP/PAUSE 标记。这只说明该时刻启动身份与状态匹配，**不表示数据配额、训练或评估完成**；6/8 小时后续阶段仍需各自受监督并按绝对截止执行。
