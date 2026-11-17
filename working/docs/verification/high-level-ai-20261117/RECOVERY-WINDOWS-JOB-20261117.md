# Windows 进程树监督后续验证（2026-11-17）

**尚不通过长任务准入。** 第三轮短时 fixture 的 24 项检查通过，但独立审查指出：guardian 查询继承父 PID 后、打开 host 进程句柄前，若 host 死亡且 PID 被复用为另一个同镜像 Node，现有父 PID、镜像与 nonce 校验不能保证打开的是原 host。当前源码未校验该句柄的进程创建时间。必须修复并复验，不能以本收据启动实际长任务。

历史 host 强杀红测（worker 进度 2→7）与原 [RECOVERY.json](RECOVERY.json) 均保留。旧的 Windows 入口与 host 临时禁用已移除；新守护程序建立过程出错仍以 78 停止。现设计以规范化 run root 派生命名互斥和 Job Object；新 guardian 持锁后清理同名旧 Job 并查询成员数为零，再通过 `STARTUPINFOEX` 的进程创建属性将挂起 worker **原子绑定**到启用 kill-on-close 的 Job，成功后恢复线程。正常取消、worker 退出或 host 退出时终止 Job 并等待清空；guardian 被强杀时系统关闭句柄并终止 Job。隔离测试覆盖了这些路径，但不替代对上述创建身份缺口的修补。

最终一次测试命令 `node web/web前端/tests/verify-ai-experiment-recovery-20261117.mjs` 退出 0，约 65 秒，外限 115 秒未触发；机器为 Windows、Node v22.22.3。原始本地收据为 `working/tmp/high-level-ai-20261117/recovery/1794927721284/recovery-summary.json`，本报告同目录 [RECOVERY-WINDOWS-JOB-20261117.json](RECOVERY-WINDOWS-JOB-20261117.json) 包含实际源码和可执行文件哈希与全部 24 项结果。24 项包括 Node worker、host、guardian 强杀，实际孙进程清理及恢复时旧 worker 不得仍存活，启动时 host/guardian 强杀，Python guardian 强杀及孙进程，STOP 与运行中硬截止后的进程树清理，固定绝对 deadline 的显式恢复不延长，PAUSE、损坏、源漂移、有界重试与去重。

按收据共核对 136 个 PID：检查时 135 个不存在，1 个数字 PID 已复用为短暂 `conhost.exe`，该进程随后也消失；未操作其他进程。PID 的数值复用本身不构成同一进程的证据。此核对不证明所有可能的启动竞态都已覆盖。首次扩展演练因测试夹具保持孙进程引用而失败，证据在 `working/tmp/high-level-ai-20261117/recovery/1794927061663/`；第二轮 23 项通过，证据在 `working/tmp/high-level-ai-20261117/recovery/1794927332050/`，随后新增 STOP/截止时孙进程与旧 worker 重叠断言。三轮原始记录均保留。

## 冻结与边界

- Job 身份绑定原始 job、监督器、guardian 脚本、Node.exe、PowerShell.exe 及 job 明列的文件。源码/配置在监督循环中逐次复核；Node/PowerShell 可执行文件在每次 attempt 前和运行中约每 10 秒复核，存在相应漂移检测窗口。
- `Add-Type` 实际使用的 .NET/C# 编译器、程序集、Windows 组件及 Python 解释器和模块等不会自动构成完整闭包。实际 job 须按其协议固定并核验需要的环境依赖；本次不宣称环境已完整冻结。
- job 可设置 `absolute_deadline_epoch_ms`；首次 deadline 取它与初始墙钟预算的较早者，显式 `--resume` 不重置已存在的固定 deadline。不设此字段的旧 job 保留原有显式恢复重设预算行为。操作系统调度与终止清理存在延迟，本演练不证明严格实时上限。
- 本报告仅是通用监督器的短 fixture 与审查发现，不证明实际 arena 或训练的 checkpoint、半写隔离、动作去重、恢复、登录后恢复、强度或产品准入。实际集成仍须有针对性的独立演练与审查；本任务未启动真实训练或正式对局。
