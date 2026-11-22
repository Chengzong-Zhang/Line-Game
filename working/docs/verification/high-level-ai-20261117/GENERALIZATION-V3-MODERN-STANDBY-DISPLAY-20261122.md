# Generalization v3：新型待机纠正与亮屏请求

## 原请求的实际结果

14:33:25 启动的原 guard 尽管报告 system/execution 请求成功，Windows System / Kernel-Power 仍记录 14:33:35 因 `Idle Timeout` 进入新型待机、14:40:42 `Austerity Battery Drain Budget Exceeded`、15:03:01 `AC/DC Display Burst` 进入新型待机，并于 15:43:15 因电源键退出。此前 [防待机与登录恢复收据](GENERALIZATION-V3-AWAKE-LOGIN-20261122.md) 只证明 API 调用成功，不证明阻止了待机；不能据此称原方案有效。此后数据实际出现长时间 timeout，不能将其当成正常连续运行。

15:46 只读电源检查：`Win32_Battery.BatteryStatus=2`、电量 100%；`root/WMI BatteryStatus.PowerOnline=true`、Charging/Discharging 均为 false。当前计划显示为 Silent，仅做读取，没有更改计划或注册表。

## 新增 display companion

- `working/tools/hold-native-generalization-display-v3-20261122.ps1`：沿冻结 awake guard 独立新增 companion，不改旧文件。15:48:03 启动 PID 42568，命令行绑定同一授权窗口 SHA 与截止 `1795365000000`。状态 `ACTIVE`；Display/System/Execution 的 `PowerSetRequest` 和同时含 DISPLAY+SYSTEM 的 `SetThreadExecutionState` 均返回 true。屏幕因此被请求保持点亮。
- companion 检查 master `ALLOW-SLEEP`、loop 或 active child 的 STOP/PAUSE、父循环/监督器的 COMPLETE/FATAL/RETRY_EXHAUSTED 等终态和截止后释放请求；遇到状态不可读也释放。它不阻止主动关机、主动睡眠或合盖，亦不修改电源计划。原 guard PID 13604 保留。
- 合成核验：原窗口/截止/释放条件 `-SelfTest` 3 项通过；从新脚本提取实际 `Get-LoopStopReason` 对独立合成目录测试 9 项（父子 STOP/PAUSE、父 COMPLETE/FATAL/RETRY_EXHAUSTED 和子 FATAL/RETRY_EXHAUSTED），均通过，测试未创建电源请求。新增 companion SHA-256 `220ef0fb53d4c8c438d7aef1c88b7e5ce67bf77234527db113cc150924fb3505`。

## 登录恢复任务更新

同一 `LIFELINE-NativeGeneralizationV3-1795329000000-LoginResume` 任务读回 `Ready`、Interactive/Limited、AtLogOn 到 11-23 00:30；原两个操作与原脚本保留，新 companion 登录 wrapper 插在中间：先恢复 guard，再检查现场并后台拉起 display companion，最后原 system/execution awake wrapper。中间 wrapper 后台启动并确认 ACTIVE 后返回，避免阻塞下一个操作；同窗口已有活跃 companion 时不会重复拉起。三个操作都固定同一窗口、授权、job 的 hash，不传 `--resume`。

新 `working/tools/hold-native-generalization-display-login-v3-20261122.ps1` SHA-256 `846061773e610275554a2097b5ee162dfe6caa6df30a8153be968925f9f6e844`。已在独立 STOP fixture 验证退出且不清标记、不启动 display guard；未触发或模拟真实登录。此处更新替代旧收据中“两个操作”的任务现状，旧收据保留历史。

## 短时观察及限制

15:50:30（display 启动后）data 进度为 163 units / 10 结果；15:51:59 为 177 units / 11 结果。15:48:03 至 15:51:59 的 System / Kernel-Power 506/507 查询无新事件，companion 进程仍 ACTIVE。这支持该约 4 分钟内有持续进度、没有记录新的待机进入/退出；并不保证设备此后不会进入待机，也不证明模型强度或数据质量。`powercfg /requests` 仍因非管理员权限无法读取系统请求列表，API 真假由进程状态和调用返回值报告。截止仍为 11-23 00:30，不得延长。
