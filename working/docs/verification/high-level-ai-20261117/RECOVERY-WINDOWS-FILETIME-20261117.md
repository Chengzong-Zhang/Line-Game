# Windows 进程创建身份修复与复验（2026-11-17）

**通用短 fixture 通过，当前源码仍待独立审查和实际任务集成验证。** 先前 [Windows 进程树监督后续验证](RECOVERY-WINDOWS-JOB-20261117.md) 的 PID 复用缺口针对旧散列；其 24 项通过记录和未通过准入的结论原样保留。

新版本中，host 存活时通过本机 PowerShell 查询自己的精确进程创建 `FILETIME`，以十进制字符串传给 guardian，未经过 JavaScript 数值转换。guardian 打开 host 句柄后使用 `GetProcessTimes` 读取该句柄的创建时间，以 64 位无符号整数精确比较；不一致时在创建 Job 或 worker 之前以 78 拒绝。原有父 PID、进程镜像和 nonce 检查仍在。该设计及测试结果须按本次源码散列独立复审，不能仅凭测试通过判为正式准入。

命令 `node web/web前端/tests/verify-ai-experiment-recovery-20261117.mjs` 退出 0，约 72 秒，115 秒外限未触发；Windows / Node v22.22.3，25 项全部通过。新增伪造创建时间测试观察到 78，且没有 worker 启动；host/guardian 启动期间强杀、Node 与 Python 的进程树故障、STOP、deadline、固定 deadline 的 `--resume`、暂停、损坏、漂移、重试与去重等测试继续通过。该伪造输入测试没有强制操作系统在精确竞态窗口复用原 PID。根据收据核查的 136 个唯一 PID 均不存在；检查不等于覆盖全部时序。

原始本地结果 `working/tmp/high-level-ai-20261117/recovery/1794928218832/recovery-summary.json`；[紧凑收据](RECOVERY-WINDOWS-FILETIME-20261117.json) 记录完整测试项与各文件散列。主要散列：

- supervisor `web/tools/supervise-three-player-job.mjs`: `177db73fdb778f2e25589a0f98d6e70b6b7bee7b4a070451518306b039f1d325`
- guardian `web/tools/windows-job-guardian-20261117.ps1`: `22d5070a7a106772768a5ea8ee231563f7b1d8b5206094d1d3ef93e9d3a3dd82`
- 测试 `web/web前端/tests/verify-ai-experiment-recovery-20261117.mjs`: `312b573b42eaf1110c35b7e8bfe151016598a511e7fbe5d50182a74a995c5ac2`

旧临时禁用已移除；不能取得或验证创建身份、不能创建或绑定 Job 等失败以 78 停止。Node.exe 和 PowerShell.exe 在每次 attempt 前及运行中约每 10 秒复核，源码/配置每次监督轮询复核。PowerShell 的 `Add-Type` 编译器、.NET 程序集、系统组件以及 Python 或其他 job 的传递依赖未自动完整冻结；须由实际 job 的环境协议补齐。固定 deadline 不会被 `--resume` 自动延长，但操作系统调度与清理需要时间，本测试不证明严格实时上限。Unix 路径没有接入 Windows Job Object，其原有进程树生命周期边界不由本次 Windows 测试证明。

本结果不证明实际 arena/训练自身的 checkpoint、去重、恢复、登录后自动恢复、训练效果或产品准入。本次未启动真实长训练或正式对局；实际任务须按自己的源与环境身份、恢复演练、预算及独立审查结果判断能否启动。
