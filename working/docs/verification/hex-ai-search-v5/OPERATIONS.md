# 本地 4–6 人 AI v5：执行与恢复

本轮仅针对本地网页。v5 继承 v1 权重，新增两候选、最多一轮对手响应搜索，
新增梯度更新为 0。开发集、独立验收、全部策略复算和浏览器验证分别留证，
晋级条件以冻结的 `PROTOCOL.md` 为准。

本地执行目录为 `local_artifacts/hex-search-v5-20261021/`。四个阶段分别是
`development`、`development-verification`、`final`、`final-verification`。
每阶段的 `job.json` 绑定来源及预算；`supervisor-state.json` 记录监督状态、
原绝对截止时间和异常退出次数。`checkpoint.json` 记录已完成局/证明，
`active-game.json` 或 `active-proof.json` 保留当前动作进度。原始轨迹与日志不提交。

在某一运行阶段目录创建空文件 `PAUSE` 或 `STOP` 可安全暂停/停止该阶段。
监督器先允许当前动作落盘，最多等待 5 秒后结束子进程；标记保留，登录恢复
不会删除标记或擅自重启暂停的任务。暂停/停止不会自动放宽冻结预算。

意外退出的恢复入口（例为 FINAL；仅在该阶段已经启动且原截止时间内使用）：

```powershell
powershell.exe -NoProfile -NonInteractive -File "web/tools/recover-supervised-job-at-login.ps1" -JobPath "C:\coding\py\line game\local_artifacts\hex-search-v5-20261021\final\job.json" -CheckOnly
```

去掉 `-CheckOnly` 后，由原监督器核对来源、进程租约和已提交进度再恢复。
登录恢复快捷方式只覆盖上述四个已创建阶段，不会首次启动新阶段，也不传
`--resume`。该开关会重置部分监督截止时间，因此不能用于本轮自动恢复。
全部工作完成或明确终止后删除本任务的登录快捷方式，保留安装/清理收据。

开发阶段和其复算各限 1,800 秒；FINAL 和其复算各限 5,400 秒。
工作进程每 120 秒让出，单进程硬上限 150 秒，异常重启与无进展重试均最多 3 次。
身份、配置或证据损坏时停止，不能修改哈希后继续。已完成对局/证明不得重跑。

开发评估耗时 374.225 秒；按各棋盘/人数单元扩展到 90 局，FINAL 估计约
31 分钟，完整复算预计另需相近时间。这是基于开发轨迹的可行性估计，
新开局的长度和搜索频率可能不同，实际状态以各阶段收据为准。
