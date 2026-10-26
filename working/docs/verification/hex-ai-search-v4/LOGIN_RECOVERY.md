# 登录恢复入口

工具：`web/tools/recover-supervised-job-at-login.ps1`。这是显式传入已有 `job.json` 的通用入口，不安装登录项，不包含实验路径或额外预算。

只读判定：

```powershell
powershell.exe -NoProfile -NonInteractive -File "web/tools/recover-supervised-job-at-login.ps1" -JobPath "<absolute-job.json>" -CheckOnly
```

去掉 `-CheckOnly` 后，仅在原监督状态为 `PREPARED` 或 `RUNNING`、状态 seal 和冻结 job identity 匹配、原绝对截止尚未到达且没有 `PAUSE`/`STOP` 标记时，隐藏启动原监督器。可以用 `-NodePath` 指定 Node 可执行文件。

没有 `supervisor-state.json` 时拒绝首次启动。`PAUSED`、`STOPPED`、`INTERRUPTED`、`COMPLETE`、`FATAL`、`RETRY_EXHAUSTED`、`BUDGET_EXHAUSTED` 及过期预算均不会自动恢复。入口不删除标记、不传 `--resume`、不修改检查点或预算。重复启动由原监督器的租约拒绝；返回 `launched=true` 只表示已创建监督进程，其后仍由原监督器核对身份、租约、标记与截止时间。

本次有界测试 16 项通过，退出码 0，总计 42.877 秒，源码和收据哈希见 `LOGIN_RECOVERY.json` 与 `login-recovery.execution.json`。包含只读判定、两个标记不移除、损坏 deadline/source 拒绝，以及实际杀死 fixture 监督器后通过入口恢复：复用原 2 个已提交单元，完成总计 12 个单元，监督尝试为 2，原/恢复截止同为 `1792559997657`。重复入口实际被调用，未增加工作尝试；完成态不再启动。

所有 fixture 进程均已退出。没有安装登录项，没有启动正式 Hex 任务，没有修改旧监督器。独立审计代理完成入口静态审计；上述实际恢复测试由实现代理执行，不声称审计代理独立重跑。
