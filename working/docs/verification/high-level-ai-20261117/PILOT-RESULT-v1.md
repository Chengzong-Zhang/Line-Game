# g11 两局 pilot 筛错结果与独立重放（2026-11-17）

**两局均自然终局，已保存的 58 个行动通过正常 GameEngine 的逐步重放核验。** 监督器为 `COMPLETE`，共 60 个持久单元（58 行动 + 2 结果），1 次 attempt、0 次异常退出。没有 timeout、truncated、error、identity-error、no-result 或 illegal；58 次接受耗时均未超过 10 秒响应预算。本次是管道筛错，不是正式棋力或训练结论。

| 对局 | 黑方 | 白方 | 行动数 | 离散 area（黑 : 白） | 胜方 |
| --- | --- | --- | ---: | ---: | --- |
| paired-0 | Worker Minimax depth 2 | Worker Greedy | 12 | 54 : 3 | 黑方 Minimax |
| paired-1 | Worker Greedy | Worker Minimax depth 2 | 46 | 22 : 13 | 黑方 Greedy |

双方使用当前 Worker 路由及公共战术覆盖；两局使用确定性开局并交换座位，一胜一负不能说明最强、棋力提升或排除先手/局面因素。没有开展新训练、手机真机测试或产品强度准入。

## 时间与范围

监督事件中 `WORKER_START` 为 15:22:05.140 UTC，`COMPLETE` 为 15:22:45.182 UTC，间隔 **40.042 秒**；包含 host/guardian 启动和完成处理，不包含监督器启动前的准备。单次 worker 的 launch 到 exit 收据间隔 37.795 秒。截止时间是 16:23:49.084 UTC，本次完成早于截止。

58 次行动分别统计如下，分位数采用 nearest-rank（排序后取第 `ceil(p × 58)` 个）：

| 测量 | p50 | p95 | 最大值 |
| --- | ---: | ---: | ---: |
| 准备开始至 Worker 响应 | 256.420 ms | 2060.458 ms | 2588.149 ms |
| 准备开始至行动接受和状态摘要完成 | 285.708 ms | 2072.865 ms | 2602.795 ms |

10 秒预算的可中断约束是 Worker 响应；接受工作计时但不能强制中断，以上均是本机记录，不含真实界面渲染，不证明端到端或手机 10 秒硬上限。

## 独立核验

执行命令：`node web/tools/verify-ai-baseline-pilot-20261117.mjs`，首次退出码 0；验证器内部计时 919.492 ms，外部观察约 1.9 秒。调整验证器可读性后同命令再次退出 0，墙钟 1.210 秒，5 秒上限未触发；新旧逐步结果和证据散列一致。它只读取原结果，不启动 AI 或重跑对局。在普通 `GameEngine` 模式下，从初始局面逐步核验行动方、合法落子与 PASS、座位映射及前后状态摘要；摘要覆盖序列化的历史哈希。56 次 move、2 次 PASS 均通过；随后重新计算终局离散 area，核对两局结果、单位数、进度、summary、supervisor、事件、源/配置/运行时身份，并独立重算 checkpoint 和 supervisor 的完整性封口。[结构化收据](PILOT-RESULT-v1.json)仅保留聚合结果；逐步明细在本地忽略目录 `working/tmp/high-level-ai-20261117/arena/g11-pilot-20261117-v1/independent-replay-v1.json`，SHA-256 `41bed9a3b82055f53bdbcb33efb23f1e3507b56e576de337d1719db442e98f34`。该校验使用同一游戏引擎与状态序列化协议，因此验证记录自洽与原生重放，不构成规则实现的独立形式证明。

验证器首次 SHA-256 `6e5784d38f9772015011fe7ab5496c4d4c50348a9787886fcd77625b214750f9`，最终 SHA-256 `9774d56ccc8057afd8869ae72a7dd2df67df27dfb74e5a3056cabcba80a4c498`；原始 checkpoint SHA-256 `00c3843158293db2347827b5bdfe94b04070403c7174302c0e4d2ea4e9f00c51`；原始 summary SHA-256 `90f3b1a577c5b1812d41d7e38c54c0dd3de6a13896aae07a60396d66cbdea9fe`。更多证据散列见聚合 JSON。源文件、配置及运行环境身份与冻结协议一致；该身份不代表完整冻结 Windows 与 .NET 等系统依赖。

15:26:39 UTC 检查 pilot 与本次 Windows 恢复测试目录中 240 份 JSON 的 140 个已记录唯一 PID，并检查相应试运行/测试命令行。没有发现对应原进程残留或匹配的运行中命令。两个 PID 已被浏览器复用：41192 的 Edge 创建时间为 15:25:51 UTC，晚于原 guardian 15:10:22 退出；58772 的 Chrome 创建时间为 15:26:13 UTC，晚于原 host 15:10:37 退出。核查限于已记录 PID 和相应命令行，不能推断任意未记录进程的完整血缘。
