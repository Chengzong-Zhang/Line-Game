# 通用实验监督与恢复（2026-11-17）

> 进程创建身份修复与新版 25 项短测见 [Windows 进程创建身份修复与复验](RECOVERY-WINDOWS-FILETIME-20261117.md)，当前仍待独立审查和实际任务集成验证。

> 后续 Windows 修复、短测和仍未解决的 PID 创建身份风险见 [Windows 进程树监督后续验证](RECOVERY-WINDOWS-JOB-20261117.md)。以下为历史记录；当前仍未通过长任务准入。

> **未通过长任务恢复准入。** 后续 Windows 强杀 host 红测发现 worker 在 host 结束后仍从 2 推进到 7；下述旧 fixture 通过结论不覆盖 host 强杀。修复及真实进程树清理验证未完成，禁止依此启动长任务。红测收据位于本地 `tmp/high-level-ai-20261117/recovery/host-red/`。

这里记录的是短时确定性 fixture 演练，不是训练、正式评估、棋力结论或产品准入。未启动长任务，也未注册登录任务。结果与哈希见 [RECOVERY.json](RECOVERY.json)。

## 接口与责任

入口 `web/tools/supervise-ai-experiment-20261117.mjs` 复用 `supervise-three-player-job.mjs` 的真实监督器和独立 worker host；命令可为 Node 或 Python 可执行文件及其参数。实验前准备绝对路径 job JSON，schema 为 `lifeline-supervised-job-v1`：

```json
{
  "schema": "lifeline-supervised-job-v1",
  "run_root": "ABSOLUTE_RUN_ROOT",
  "cwd": "ABSOLUTE_WORKING_DIRECTORY",
  "command": ["ABSOLUTE_EXECUTABLE", "ABSOLUTE_WORKER", "WORKER_ARGS"],
  "identity_files": ["web/tools/supervise-ai-experiment-20261117.mjs", "WORKER_SOURCE", "CONFIG", "OTHER_DEPENDENCIES"],
  "max_wall_seconds": 28800,
  "worker_wall_seconds": 600,
  "stop_grace_seconds": 3,
  "poll_ms": 200,
  "max_restarts": 3,
  "max_no_progress_exits": 3
}
```

上面的占位符必须替换，`command` 的每个参数均为数组独立元素。将会影响实验的全部源码、配置、依赖和必要的可执行文件列入 identity_files；监督器自身自动哈希，job 原始字节也纳入身份。该机制不会自动发现导入依赖、Python 环境、环境变量、GPU 驱动或模型来源，必须由具体协议固定并核验。实验的绝对路径、命令和配置经首次启动后不可变；漂移或损坏须停下调查，不能通过覆盖证据继续。

worker 在 run_root 原子写 `progress.json`，含稳定 `identity`、非负单调整数 `progress_units` 和 `status`：`RUNNING`、`YIELDED`、`PAUSED`、`STOPPED`、`COMPLETE`、`FAILED`、`FATAL`。成功须退出 0 且状态 COMPLETE；损坏或身份错误须退出 78。安全让出时退出 75 且状态 YIELDED。worker 必须自己校验所有 checkpoint 和单元、隔离半写文件、保证稳定单元 ID 与幂等恢复，并在 PAUSE/STOP 边界保存；监督器只检查 progress 契约及 checkpoint JSON 语法，不能替代科学状态验证。训练器还要保存模型、优化器、随机状态等恢复所需全部状态。

前台运行：`node web/tools/supervise-ai-experiment-20261117.mjs --job ABSOLUTE_JOB_JSON`。独立启动加 `--detach`，Windows 窗口隐藏；启动输出 `STARTED_UNVERIFIED` 和 supervisor PID，只代表进程已创建。随后查 run_root 中 `supervisor-state.json`、`worker-*.launch.json`、`worker-*.exit.json` 和增量证据。OS lease 排除同一 run_root 的并发监督；host 和 worker 分离，监督器失联时 host 终止 worker。不同 run_root 不构成相同实验的全局互斥。

在 run_root 创建空文件 `PAUSE` 或 `STOP` 可请求保存后停止；文件保留时普通启动不会恢复。明确决定继续后加 `--resume`；它删除两个标记并给 PAUSED、STOPPED、BUDGET_EXHAUSTED 或 INTERRUPTED 创建新的墙钟预算，故不得把它视为仍受原始 8 小时总限额约束。监督器意外重启不自动重置原 deadline。退出状态 COMPLETE、PAUSED、STOPPED、BUDGET_EXHAUSTED、RETRY_EXHAUSTED 和 FATAL 分别表示完成、暂停、停止、预算耗尽、重试耗尽和错误停止；后两者需调查，新 run_root 也不能掩盖旧证据。worker 超时和 deadline 可强制终止，因此 worker 必须在每个可恢复单位持久化。

## 本次检查边界

命令 `node web/web前端/tests/verify-ai-experiment-recovery-20261117.mjs` 退出 0：覆盖 worker 与 supervisor 杀死后恢复、重复监督拒绝、暂停保持与显式继续、停止、源漂移和 checkpoint 损坏拒绝、无进展重试上限、墙钟期限、独立启动、完成后复核和清洁运行一致性。派生 fixture 对半写文件的隔离进行演示；它不能证明其他 worker 具有同样能力。PID、启动收据、进度和完成状态均属于操作证据，不证明实验结论正确。

实际 arena 或训练接入后，仍须针对其自己的完整状态、半写隔离、单元去重和监督恢复做独立短演练；正式运行前还须校准时间与资源、确认全部源和环境身份以及明确授权的总预算。现有神经数据 v2 入口已被训练策略禁用，本次仅借鉴其原子写、lease 和已完成单元收据模式，没有调用该退役训练路径。
