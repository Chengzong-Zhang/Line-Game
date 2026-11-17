# 教师成本与隔离优化诊断

真实八状态产品 pilot 在 290.027 秒 worker 墙钟内得到 3 条合格标签、5 次时间不足，未达 4+4 配额；这提供本批成本证据，没有完整数据集或模型。随后全部登记进程退出，所有下述计算串行执行。

单个开发早局做一次 5 秒 V8 CPU 采样，实际教师调用 5006.136 ms、11890 节点、0 个完整根，无标签落盘。总采样约5124.556 ms。估计的 self time：`_getState` 12.33%、`_evaluateMove` 6.29%、`_getOpponentConnectedPieces` 5.99%、`_connectAllCrawl` 5.26%、`isValidPosition` 4.98%、状态 hash 4.81%、坐标解析 4.79%、GC 4.17%、pieces 3.99%。包含子调用的 `_evaluateMove` 约29.94%、连通计算17.59%、pieces14.23%；inclusive 部分重叠，不可求和。这里只有一个状态及 profiler 开销，不是代表性产率。

隔离派生教师随后只在正常 classic 单根、根等于初始点的副本上安装既有边坐标缓存。八个 g11 状态固定200节点按ABBA计时；状态、除耗时外全部访问/剪枝收据相等，所有 g11 搜索仍未完整。另一个 g5 完整例的109节点、全根值/target相等；多根守卫和边占用/集合改变后的恢复检查通过。观察274508次命中。八局这段小前缀的基线/候选平均耗时比为1.048至1.452，仅用于选择后续大工作量验证，不能据此声称完整标签产率或棋力提升。总执行5.978秒，无120秒外部超时。原生教师、producer和来源集合未改。

另一个独立问题是标准盘66点被55点末局门槛排除。只放宽门槛的四个真实局面各100ms/5000节点仍全部 incomplete；500ms/15000节点无剪枝参考也全 unknown。直接复用官方v3离散计分、避免绘制几何的另一个隔离候选已通过所测area及状态保持检查，但同四例仍4/4 incomplete，未证实完整求解收益，继续隔离。

源程序：`profile-defensive-teacher-20261118.mjs`、`calibrate-defensive-geometry-20261118.mjs`、`calibrate-exact-endgame-g11-20261118.mjs`。机器可读摘要分别为 `TEACHER-CPU-PROFILE-20261118.json`、`DEFENSIVE-GEOMETRY-PREFIX-RESULT-20261118.json`、`EXACT-G11-ELIGIBILITY-RESULT-20261118.json`；raw profile、所有状态和执行树留在本地。NativeV3Score 另有独立设计与验证报告。后续优先验证至少一个完整g11树的稳定根值和更大工作量；通过并独立审查后才考虑修改真实教师，不能把派生诊断当训练标签。
