# 10 小时 generalization v3：防待机与登录恢复收据

2026-11-22 14:38 北京时间核验；本次授权固定窗口为 11-22 14:30 至 11-23 00:30。窗口 SHA-256 `787d0e259b1e43754798d3935b6b7c451642f0db311b00a226b0fa0734ba2a0b`，授权 SHA-256 `1b5ad45ca3719dd2e820d1c08a4eada94235c967dbd8ca03dde173b27ae72483`，loop job SHA-256 `0d76d1c4d3d506fafeebe9b2a0c145ee7dfe16e85225fed8252d4b2d9b03a274`。

## 当前防待机

- 进程 PID 13604 的命令行绑定本窗口与新脚本，`awake-guard-status.json` 为 `ACTIVE`；系统与执行 PowerSetRequest 返回 true，不请求屏幕常亮。`master/ALLOW-SLEEP` 不存在；创建该文件可让防待机请求释放，或在 00:30 自动释放。不会改电源计划，也不阻止用户主动关机或睡眠。
- `powercfg /requests` 在当前权限下要求管理员，无法独立读取系统请求列表；上面的 API 状态来自进程调用返回值、状态文件及 PID/命令行核对，不代表已用系统列表二次确认。
- `powershell.exe -NoLogo -NoProfile -NonInteractive -File working/tools/hold-native-generalization-awake-v3-20261122.ps1 -SelfTest` 返回 `SELF_TEST_PASS`，3 项。脚本 SHA-256 `93189f93706264e224675e87818543a01f856567093c7bc936c9ff643d1f41f6`。

## 登录恢复任务

Windows 任务 `LIFELINE-NativeGeneralizationV3-1795329000000-LoginResume` 已登记并读回 `Ready`，触发器为当前用户 AtLogOn，`Interactive` / `Limited`，EndBoundary `2026-11-23T00:30:00`；两个顺序操作都使用隐藏的 Windows PowerShell 和上述三份身份 hash，均不传 `--resume`：

1. `resume-native-generalization-login-v3-20261122.ps1` 检查父子状态并在允许时后台启动监督器；不清除 STOP/PAUSE。
2. `hold-native-generalization-awake-login-v3-20261122.ps1` 经同一 guard 的 `-CheckOnly` 确认监督器存活，识别已活跃的同窗口防待机进程，必要时持有防待机请求直到同一截止或 ALLOW-SLEEP。若 guard 因停止、暂停、终态、截止等阻止恢复，不主动保持防待机。

第 2 项在已有合成 STOP fixture 中验证：退出码 0、STOP 保留、没有创建防待机状态文件。登录 wrapper SHA-256 `9cae038483846c9c3280d5edfecc5749aafa667082d99c3a8ce9898f2c132a0c`，恢复 guard SHA-256 `000b55db057da0ae081d9df724c673fa5bc8deb6a41b8550cc56c2aff9cdd7ce`。历史计划任务未修改。

在 loop 实际运行后，对真实三份固定文件执行恢复 guard 的 `-CheckOnly`：退出码 0，返回 `BLOCKED_SUPERVISOR_LIVE`、`live_supervisor=true`，supervisor 和 progress 状态均为 RUNNING，两个截止均为 `1795365000000`。此检查只确认现场防重复；没有触发或模拟登录，不能称实际登录恢复演练已通过。任务注册、启动和后续棋力评估应分别认定。
