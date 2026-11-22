# Generalization v3：短期修复亮屏与原始失败证据

本记录为原窗口内修复期间的一次临时请求，不启动、恢复或改变训练任务。`working/tools/hold-native-generalization-repair-display-20261122.ps1` SHA-256 `f48603ad99c6a81f6fd04862492f031a9d39f086a5c9c6748b47666a9e9cde17`；窗口仍绑定 SHA-256 `787d0e259b1e43754798d3935b6b7c451642f0db311b00a226b0fa0734ba2a0b`。固定本次短时截止为北京时间 **18:20:00**，早于从 17:51:33 发起时起的 30 分钟和原窗口 00:30 截止；重复启动不能延长该截止。master 的 `ALLOW-SLEEP`、master 或旧 loop 根的人工 STOP/PAUSE 也会释放。此修复守卫刻意不因旧 loop 的已知 FATAL 退出，不操作或重启旧任务。

17:52:22 隐藏启动 PID 37844；进程命令行、PID 和状态核验为 ACTIVE，display/system/execution 的 PowerSetRequest 与线程 display+system 的 SetThreadExecutionState 均返回 true。17:54:12 再次核对进程存活、ACTIVE，启动后 System 的 Kernel-Power 506/507 查询无记录。该短时观察不是对未来待机行为的保证；未改电源计划或注册表，不阻止主动睡眠、关机或合盖。`-SelfTest` 截止与 ALLOW-SLEEP 三例通过，另取实际停止判断函数对 STOP、PAUSE 和已知 FATAL 三个合成目录测试通过；合成测试不创建电源请求。

原 fit 的 stderr 为 `Python rejected run: ValueError: Search decision identity mismatch`。原现场未修改；22 个父 loop 和 fit 的原始日志、退出收据、配置、计划、状态、prepare checkpoint 与索引另存于 `working/local_artifacts/high-level-ai-20261117/fit-fatal-raw-20261122-1753/`，复制时逐文件比较 SHA-256 均一致。fit 原 stderr SHA-256 `27164b10605f57d370dcb114f5009e3765c46a225c147f7cd733287690dcffaf`，fit supervisor-state SHA-256 `8679d47c8cc86e31b479c2a7576253c831c80b1a90ccbef17b1ed1308925ce0b`，原 cycle-checkpoint SHA-256 `5574cfacb778473bba3bda0f719e0e33aa006e00944a4b639908543cc95ebde8`。大量 prepared 数据仍保留在原运行目录；此快照不冒称复制了整个运行树。
