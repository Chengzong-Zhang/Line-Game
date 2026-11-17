# 合格教师数据未完成时的监督器处理

原运行 `working/tmp/high-level-ai-20261117/teacher-product-calibration/qualified-data-LhaJfI` 中，一个已完成标签已持久化，第二个标签用尽搜索时间未完成；生产器正确输出 `NO_LABEL_INCOMPLETE_SEARCH` / 退出码 78，旧监督器却把未知 progress 状态判为 `FATAL`。这个旧运行及其故障证据保持不变；未对它续跑或改写。

修复只针对与当前仓库版本化 `defensive-training-data-v1.mjs`、Node 可执行文件、冻结输入和指定 run root 绑定的监督作业。该生产器**实际退出 78** 且有本 attempt 新写的 progress 和 incomplete 证据时，监督器复核状态、identity、checkpoint 封签、完成数和下一样本、已完成样本文件摘要以及未完成原因，记录 `DATA_INCOMPLETE`、worker 原状态/退出码/样本/原因，返回非成功退出码 78。标签未完成，不能报告 `COMPLETE`。

有完成 worker 退出收据的监督器中断恢复会采纳该结果，重复启动或 `--resume` 仍返回未完成，不重跑受限样本，也不延长截止时间。缺少匹配退出/新鲜证据、identity 漂移、checkpoint/已保存样本损坏、其他 worker 冒用状态、未知状态及一般 78 仍拒绝，不能借同一退出码自动放行。检查只在该终止分支发生，正常进度轮询不重复运行教师或遍历样本。

## 本地有界验证

- `node web/tools/verify-defensive-supervisor-incomplete-20261118.mjs`：退出码 0；进程跨过首个 10 秒工具等待点后完成，约 10 秒。真实数据入口先保存一个小盘合格样本，第二个 g11 局面遇到 200 节点预算后返回未完成；监督器输出 `DATA_INCOMPLETE` / 78，保留 1 个完成单位，恢复与重复 resume 均为 1 次 attempt，截止时间及 checkpoint/样本字节不变。陈旧 incomplete 文件叠加损坏 checkpoint、一般 78、冒充状态及未知状态均为 `FATAL`。该样本是短测试 fixture，不是产品模型训练。
- `node web/tools/verify-ai-baseline-supervisor-20261117.mjs`：退出码 0，9.24 秒。既有 arena 确定性 fixture 中，worker 强杀后监督器在第 2 次 attempt 恢复并隔离不完整临时文件；不是正式棋力评估。
- 对新回归的五个案例，读取各自退出收据后检查 host、guardian、worker 共 15 个 PID，检查时均无对应存活进程；这是该次 Windows 有界样例的观察，不是对 PID 永不复用的保证。
- 只读检查旧真实运行的 `samples/train-left-root.json`：SHA-256 仍为 `cbefd88543d2b9e252cb2b2baea6194d7856ae97496bf44a7b482de600d96340`。没有重新计算该样本。

测试数据根：`working/tmp/defensive-supervisor-incomplete-SePbfi`；旧 baseline fixture：`working/tmp/high-level-ai-20261117/arena/arena-kill-V9miV2`。完整 Windows 生命周期与所有外部工作负载未在本次重跑；实际运行结果不能推断教师产率或训练进度。

## 源码哈希

```text
b786735c9b8e4d87900116fe17f75f18b8e946c3aaaa0233576b9e2ae65452b6  web/tools/supervise-three-player-job.mjs
c7f09db2e02e63405af59afecf1dd7a040351e12f55df6a983724cca4e6f6c97  web/tools/verify-defensive-supervisor-incomplete-20261118.mjs
```
