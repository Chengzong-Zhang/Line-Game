# 匿名试玩与恢复、电源保持交接 — 2026-11-22

## 试玩证据

- 验收入口是本机 `http://127.0.0.1:8918/`。只读监听检查显示该端口仅在 `127.0.0.1` 上监听，进程命令匹配匿名比较服务；该服务按清单白名单路由。`node working/tools/test-anonymous-native-pv-comparison-20261122.mjs` 本次通过，覆盖路由、白名单、匿名页面及 worker 版本适配；它不打开浏览器或运行模型。
- `working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000/anonymous-live-check-20261122/report.json` 记录新 Chrome 无头上下文的两 slot 自动 UI fixture 通过：各执行一次 AI 行动，离线重载后均 ready，无页面错误。报告绑定的服务源码 SHA-256 为 `a10e6099d340a83305102682861bc5e7151c388260d5f68b9009cb80bd634159`，本次核对一致。两次 `paint_opportunity_ms` 分别约 7597.8 和 7618.8 ms，是各一次行动到绘制机会的测量，不是真人完整局、盲测结论、手机验收或棋力准入。本次没有重新打开浏览器或运行模型。
- 旧 `8917` HTTP 检查没有覆盖离线 ready，旧链接不作为可玩入口；只读检查发现它的原 Python 静态服务仍在 `127.0.0.1:8917` 监听（PID 45096），本次未关闭。此前停止该旧服务的自动审批被拒绝；不要把停用旧链接说成进程已停止。
- 监听检查首次 PowerShell 查询因管道语法错误退出，修正后得到上述结果；该错误不作为成功验证。两种端口的进程及监听情况可能随时间变化。

## 恢复与电源保持

- 原 Final V3 登录任务的实际登记和只读回执见 `FINAL-V3-LOGIN-RECOVERY-20261122.md`。它不代表真实登录中断与恢复已演练。
- Parent 补充评测当前未启动，其独立登录任务也未登记。脚本 `working/tools/register-parent-d0-supplement-login-20261122.ps1` 默认执行只读 CheckOnly，必须提供 binding、A job、B job 三个 SHA-256；只有显式加 `-Register` 才登记。当前冻结值的只读命令如下，运行目录为本工作树根：

```powershell
powershell -NoProfile -NonInteractive -File 'working/tools/register-parent-d0-supplement-login-20261122.ps1' -ExpectedBindingSha256 '1a8c0a7bd42a8c18efaadd4cc79e36e97ecc9cbc2f724b0e1d55068e8b54f9ac' -ExpectedJobASha256 'bdff123c8ccdf911c971142408a1f5587caa218fc488ca4f617651d55ece20b7' -ExpectedJobBSha256 'cef8b7f2a7294fc73b54c4ed0cd4a717f2496f882bd292dc7fd961dd925ab03e'
```

  此命令不会登记或启动评测。只有原 32 局两批干净完成、parent 首次合规启动后，并核实仍在本轮既有授权窗口内时，才可对同一命令追加 `-Register`；先复核三个哈希及实际启动状态。登录动作包括两批恢复检查及独立电源检查；guard 不传 `--resume`，不启动未开始的批次，也不复活终态。
- 电源登录检查先核固定源码、窗口和 binding；须经恢复 guard 确认合规在途且监督进程存活，并检查 `ALLOW-SLEEP`、master、训练循环、原终评及其两批、parent 及其两批的 `STOP`/`PAUSE`。有效的同路径、同窗口 ACTIVE helper 会跳过重复启动；身份模糊时拒绝。
- `hold-native-parent-display-20261122.ps1` 对原窗口和冻结 parent plan 校验后，持有临时电源请求；到原截止 11 月 23 日 00:30、出现 `ALLOW-SLEEP`、其检查范围内出现 STOP/PAUSE、两批均 COMPLETE，或出现不可读/身份不符及列出的异常终态时释放。helper 本体的标记检查范围是 master、训练循环、原终评根、parent 根和 parent A/B；登录前检查额外涵盖原终评 A/B。进程退出时也执行清理。源码纯状态测试及登录命令合成测试不等于实际电源请求或登录恢复演练。
