# g11 两局 pilot 启动配置复核（2026-11-17）

**只读核验通过，可在其他短诊断结束且启动前状态仍一致时启动。** 本报告只检查指定 job 与冻结协议，不代表 pilot 已启动或完成。

- job `working/tmp/high-level-ai-20261117/arena/g11-pilot-20261117-v1/job.json` 的 SHA-256 为 `a61985878b449aadb0cee52b550c2d358ca7e1434e262420eab930d1481cfd19`，与 `PILOT-PROTOCOL-v1.json` 一致；实际 job 字段与协议内嵌 job 一致。
- 使用 Node 直接解析协议原始 UTC 字符串：准备时间 `2026-11-17T15:18:49.084Z`，截止 `2026-11-17T16:23:49.084Z`，相差 3,900 秒；job 的 `absolute_deadline_epoch_ms=1794932629084` 与截止时刻一致。核验约 15:21Z 时尚未到截止；启动越晚，剩余预算越少。监管依系统时间轮询并需清理时间，不能称零延迟硬实时截止。
- 当前运行目录仅含 `job.json`。命令指向本机绝对路径 Node、指定 arena、相同运行目录和指定配置，没有 fixture 标志。配置为 g11 双人换座两局，Worker Minimax depth 2 对 Greedy；有公共战术覆盖，不是纯策略棋力结论。
- 16 个 identity 文件覆盖 arena `sources()` 返回的全部 14 个路径，以及监管包装入口和配置；协议列出的来源文件及配置散列均与当前字节一致。包装、监管核心与 Windows guardian 散列与 [最终审查](FINAL-ARENA-SUPERVISION-REVIEW.md) 中已验证版本一致。当前 HEAD 为 `9d4d50320aa166ce5720f4707c5a889f53fcfc26`，与协议来源提交前缀一致；已有其他文件的工作区改动不在此 job 的身份路径中。
- 当前 Node 为 `C:\Program Files\nodejs\node.exe`、v22.22.3，`NODE_OPTIONS` 和 `NODE_PATH` 均为空。实际启动进程必须继承相同允许环境；应在启动时再次确认文件、job 与目录未变化。此身份范围不涵盖全部 Windows、.NET 及编译器环境。

时间核验使用 Node 对 JSON 原始字符串进行 `Date.parse`；PowerShell 对 JSON 时间的自动类型转换经本地时区显示，不能将该显示结果再按无时区字符串解析为 UTC。此前发现的进程树、恢复与计时边界见最终审查；两局只用于管道筛错，不证明完整设备延迟、棋力或产品准入。
