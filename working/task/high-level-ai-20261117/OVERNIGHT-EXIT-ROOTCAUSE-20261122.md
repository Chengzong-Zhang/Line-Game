# Overnight 退出根因调查（2026-11-22）

## 结论与证据边界

这次中断与 Windows 正在关机高度吻合；快速重试在关机期间耗尽，是代码和事件共同支持的直接故障链。不能仅凭退出码证明进程内部哪个 API 出错，也不能证明检查点损坏。以下均为北京时间（UTC+8）。

| 时间 | 本机只读证据 |
| --- | --- |
| 11-20 02:37:21 | System / Power-Troubleshooter 事件 1：从低功耗状态恢复，唤醒源 Unknown。此前睡眠自约 00:57:34 开始，期间墙钟预算仍在流逝。 |
| 02:37:41 | `g001/data/progress.json` 最后写入：5/24 局、73 progress units；外层累计 73 units。此处是持久进度记录，不等于完成全量评估或通过独立完整性验证。 |
| 02:37:42 | System / User32 事件 1074：开始菜单进程发起关机，类型为关闭电源。该事件描述系统所记录的发起方式，不推断个人意图。 |
| 02:37:48.296 | 子任务 attempt 1 的 exit receipt 记录 `1073807364`，无 cancellation；stderr 为空。 |
| 02:37:49.144–02:37:51.916 | 子监督者记录 3 次退出：`1073807364`、`3221225794`、`3221225794`；第 2、3 次分别 1 秒左右结束，没有进展。2、3 没有对应的 guardian、launch 或 exit receipt；因此日志中的码可能来自 worker-host 而非实际 worker，不能称为已确认的 worker 初始化错误。 |
| 02:37:51.923 | 子监督者 `RETRY_EXHAUSTED`，计数 abnormal=3、no-progress=2；配置阈值分别为 max_restarts=2、max_no_progress_exits=2。 |
| 02:37:53 | 外层 worker stderr 明确为 `Stage stopped: RETRY_EXHAUSTED`；外层以 78 退出，通用监督者错误归因成 `Worker rejected corrupt or changed evidence.` |
| 02:38:19 / 02:38:24 | System / EventLog 6006 日志服务停止；Kernel-General 13 记录 OS 关闭。 |

已授权的固定截止为 11-20 08:17:53.219；现在已过期，不能为恢复而延长。报告没有启动任何 worker、训练或对局，也没有验证该部分进度的全部语义。系统日志是时间关联证据，尚无进程级堆栈或 attempt 2/3 的启动诊断能排除关机同时发生的独立程序故障。

## 可证伪的解释和代码链

1. **首要解释：关机使进程退出，而系统正在退出时的立即重启失败。** `web/tools/windows-job-guardian-20261117.ps1:75-80` 创建受 Job Object 管理的 worker，获取其实际退出码；只有 attempt 1 有 guardian/worker 收据。`web/tools/supervise-three-player-job.mjs:394-402,422-432` 对缺少 outcome 的情况退回使用 host exit code。应在新版本区分 host、guardian、worker 三层及是否实际 STARTED，保留原始代码与启动阶段；不能只按数值映射原因。
2. **确定的放大机制：** `supervise-three-player-job.mjs:450-459` 将这些异常都立即计入同一重试/无进度预算，间隔最多 1 秒；`369-373` 对失联中的 attempt 恢复也计数。即使首个 attempt 有 73 单位进展，abnormal 仍为累计值，后续两个无进度很快触顶。缺少“系统正在结束会话”的有证据状态和冷却。
3. **确定的外层诊断误报：** `run-native-selfplay-loop-v2.mjs:274-275,389-396` 把子任务 `RETRY_EXHAUSTED` 抛错并以 78 退出；`supervise-three-player-job.mjs:444` 将所有 78 标作损坏证据。78 实际是泛化的异常出口，不能用来推导损坏。应传播结构化的子状态和因果链，并保留证据损坏专用类型及校验结果。
4. **反例/可推翻证据：** 若新增生命周期记录证明关机前 worker 已因自身错误退出，或同一退出模式在稳定系统、同一验证通过的输入上可重复出现，则需将程序或资源故障作为主要原因。若能找到第 2/3 次的可靠 host/guardian 启动证据，与“未进入实际 worker”冲突，应修订分层判断。事件 1074 对时间关联很强，不能单独证明某个退出码来自何处。

## 最小修复设计（新版本；不修改冻结运行源）

- 将退出分为已验证的配置/身份/检查点损坏、人工 STOP/PAUSE、预算到期、明确的系统会话终止、未知异常。可信的关机/会话终止信号应有来源、boot/session ID、时间和原始尝试信息，持久化为 `WAITING_FOR_LOGIN` 一类非计算状态；无需因 OS 中断立即连发重试。仅退出码不能单独触发无限豁免。系统信号不可用时按未知异常处理，持久化指数退避及上限、总截止和无进度预算；反复失败仍终止，避免掩盖稳定系统中的真实故障。所有非计算等待也受原始绝对截止约束。
- 新登录恢复器在独占锁下验证冻结 job、源码/配置及 checkpoint/完成单元身份和完整性；核对所有父子 STOP/PAUSE、当前状态、有效进程与授权截止，最后在启动前再次检查，保持原截止、已完成单元及单调 attempt/审计记录，不删除 marker，不把已完成对局重新跑一遍；重启后仍经 worker 的完整校验。明确的损坏、身份变化和非生命周期的连续无进度仍 fail closed。生命周期恢复和跨 boot 次数也需持久上限，防止不停重启绕过上限。
- 引入结构化错误类别/receipt，将 `CHILD_RETRY_EXHAUSTED` 与真实 `EVIDENCE_INVALID` 区分；父层保留子路径、状态与原因，不将所有 78 解释为损坏。父子退出与恢复需要各自的终态合同，不能在父层自行把子任务的终态改成可恢复。
- 同时审查 `working/tools/resume-native-pv-generalization-login-20261119.ps1:18-25,109-144`：现有版本仅接受 RUNNING/PREPARED，明确拒绝 RETRY_EXHAUSTED/FATAL，且二次核查截止和 marker；`supervise-three-player-job.mjs:343-350` 的 `--resume` 会删除 STOP/PAUSE。登录自动恢复不得使用该清标志路径。新增状态必须经版本化兼容设计与恢复测试，不能重写或清除旧失败现场。

## 窄回归设计（只用独立临时目录和合成 worker）

1. 在受控时钟/模拟生命周期事件下，先提交若干稳定 ID 单元，再模拟系统终止及两次启动失败：落盘待恢复状态，不秒级耗尽；新 boot 登录后只补剩余单元；最终集合和 hash 与干净运行一致。检查每层 receipt 标记真实发起层，缺失 launch 绝不记为 worker 已启动。
2. 模拟无可信系统事件但连续无进度：持久退避、跨监督重启后预算不重置，达到上限停止；伪造/过期生命周期证据也不能豁免。模拟 checkpoint、身份、配置篡改和不完整尾写：损坏阻断，尾写按协议隔离，已提交单元不重复。
3. 在登录决定前、启动前、恢复进行中分别放置父/子 STOP 或 PAUSE，禁止复活；并发两次恢复只能有一个独占者。模拟截止前后及系统时钟跳变，不能延长原始截止或在截止后启动；系统时间回拨需额外可信时间策略，不能假设普通墙钟自动满足硬截止。
4. 注入子 `RETRY_EXHAUSTED`、真实校验失败、guardian 启动失败，断言父层保留不同类别与原始证据；模拟 supervisor 在提交前后退出，恢复无重复、无遗漏。生命周期事件真实性还需在隔离测试机单独验证；合成测试不能证明 Windows 实际关机行为。

只读核对：System 日志在 11-20 02:25–02:50 限定窗口内按事件 ID 读取；现场状态读取自 `generalization-loop-v2` 下的 progress、state、events 和 exit/launch 文件。未修改原始运行证据，未执行恢复演练。
