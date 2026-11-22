# V4 全流程亮屏与登录恢复

V4 使用同一 master 原截止 2026-11-23 00:30（北京时间），独立 power helper 检查 `generalization-loop-v4-recovery`，不读取或复活 V3 的 FATAL 状态。终评检查路径为 `final-transfer-v3-20261122/batch-a` 和 `batch-b`。主循环 COMPLETE 后继续持有；两批监督器均 COMPLETE 且各自进度 COMPLETE/身份一致后释放，或在授权截止、ALLOW-SLEEP、父子/终评 STOP/PAUSE、FATAL/RETRY 等异常时释放。没有终评任务时仍受原截止约束。

18:06:03 实际启动 V4 display PID 37524，系统、执行、显示 PowerSetRequest 与线程 display+system 均返回成功；18:06:52 核验进程仍 ACTIVE，此时 V4 fit 报告 train、84 updates，且自该 guard 启动后尚无 Kernel-Power 506/507。此为短时现场观察，不保证后续不待机。此前修复专用 PID 37844 可自然在 18:20 释放；未修改旧 power 脚本、旧电源计划或注册表。

新任务 `LIFELINE-NativeGeneralizationV4-1795329000000-LoginResume` 已登记并读回 Ready、AtLogOn、Interactive/Limited、00:30 结束；与旧任务分开。其单 action 先验证 wrapper SHA，再调用独立 V4 恢复 guard，然后仅在 live supervisor 或已密封的父 supervisor/cycle 均 COMPLETE、且停止/终评状态允许时启动 V4 power guard；不传 `--resume`。真实 V4 恢复 guard 的 `-CheckOnly` 返回 `BLOCKED_SUPERVISOR_LIVE` 且 supervisor/progress 均 RUNNING，未触发或演练真实登录。

合成验证：`node web/tools/verify-generalization-v4-display-workflow-v1.mjs` 22 项通过；`powershell.exe -NoProfile -File working/tools/verify-native-generalization-v4-power-login-20261122.ps1` 8 项通过；V4 power guard `-SelfTest` 3 项通过。覆盖 V3 旧 FATAL 不阻断 V4、主循环完成与两批评测状态、STOP/PAUSE、FATAL/RETRY、截止判断与登录状态决策。这些不是实际登录或睡眠恢复演练。

冻结身份：V4 job `e25888183c0eb5e12c2411d4db3a9e89828c3ae2ef1dabce79817bfedafddeba`；V4 recovery guard `61440bcdc120a7c1d2891d05fb53e10438bb4392a0287a04ab8eea0a95c5e3b3`；power helper `0569feb0d0886467b4affe3ebc52a6848080c952fff793470af865af3aa7ba2a`；power guard `fbb76bf73e79330e43ca639d96b6c37b12c13703ab365620baa224260b769e11`；登录 wrapper `84e0bb756c5bab3d6e8ebf576f3d69639288b0350ef07a4127b6d460fc02e050`；注册器 `6f0df261c8b2b701da1d0ebedd487488fa04d2bb16e5b06633ff0185a8500806`。
